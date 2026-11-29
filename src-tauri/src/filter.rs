//! Feed filtering pipeline: batch unjudged videos, ask ChatGPT to rate them
//! against the active preset prompt, cache verdicts per prompt hash.

use std::collections::HashSet;

use serde::Deserialize;
use serde_json::json;
use tauri::{AppHandle, Emitter};

use crate::{
    db::Db,
    error::{AppError, Result},
    gpt,
    models::{FilterSummary, Verdict, Video},
    webjob::WebJobs,
};

pub fn prompt_hash(prompt: &str) -> String {
    // FNV-1a 64: stable across Rust versions, which DefaultHasher is not.
    let mut h: u64 = 0xcbf29ce484222325;
    for b in prompt.trim().bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

pub fn build_prompt(rules: &str, batch: &[Video]) -> String {
    let items: Vec<_> = batch
        .iter()
        .map(|v| {
            json!({
                "id": v.id,
                "title": v.title,
                "channel": v.channel,
                "length": v.duration_text,
                "views": v.views,
                "age": v.published,
                "desc": v.description.chars().take(160).collect::<String>(),
            })
        })
        .collect();
    format!(
        "You are a strict filter for my YouTube feed. My rules:\n<<<\n{rules}\n>>>\n\n\
         Below is a JSON array of videos. Judge every video against my rules.\n\
         Reply with ONLY a JSON array (no prose, no code fences), exactly one object per input \
         video, using the same id:\n\
         [{{\"id\":\"<id>\",\"keep\":true,\"score\":0-10,\"reason\":\"max 8 words\"}}]\n\
         keep=true means the video matches my rules; score is how strongly (10 = perfect match).\n\n\
         Videos:\n{}",
        serde_json::to_string(&items).unwrap_or_default()
    )
}

#[derive(Debug, Deserialize)]
struct RawVerdict {
    id: String,
    keep: bool,
    #[serde(default)]
    score: f64,
    #[serde(default)]
    reason: String,
}

pub fn parse_verdicts(reply: &str, batch: &[Video]) -> Result<Vec<Verdict>> {
    let start = reply
        .find('[')
        .ok_or_else(|| AppError::msg("reply contains no JSON array"))?;
    let end = reply
        .rfind(']')
        .ok_or_else(|| AppError::msg("reply contains no JSON array"))?;
    if end < start {
        return Err(AppError::msg("reply contains no JSON array"));
    }
    let raw: Vec<RawVerdict> = serde_json::from_str(&reply[start..=end])?;
    let wanted: HashSet<&str> = batch.iter().map(|v| v.id.as_str()).collect();
    let mut seen = HashSet::new();
    Ok(raw
        .into_iter()
        .filter(|r| wanted.contains(r.id.as_str()) && seen.insert(r.id.clone()))
        .map(|r| Verdict {
            video_id: r.id,
            keep: r.keep,
            score: r.score.round().clamp(0.0, 10.0) as i64,
            reason: r.reason.chars().take(120).collect(),
        })
        .collect())
}

fn emit_progress(app: &AppHandle, done: usize, total: usize) {
    let _ = app.emit("filter-progress", json!({ "done": done, "total": total }));
}

pub async fn run(app: &AppHandle, db: &Db, jobs: &WebJobs) -> Result<FilterSummary> {
    let preset = db.active_preset()?;
    let hash = prompt_hash(&preset.prompt);
    let batch_size = db.setting_i64("judge_batch_size", 25).clamp(1, 60);
    let max_run = db.setting_i64("judge_max_per_run", 150).max(1);

    let total = db.pending(&hash)?.min(max_run) as usize;
    let (mut judged, mut kept, mut failures) = (0usize, 0usize, 0u32);
    emit_progress(app, 0, total);

    while judged < total {
        let take = batch_size.min((total - judged) as i64);
        let batch = db.unjudged(&hash, take)?;
        if batch.is_empty() {
            break;
        }

        let outcome = async {
            let reply = gpt::ask(app, jobs, &build_prompt(&preset.prompt, &batch)).await?;
            parse_verdicts(&reply, &batch)
        }
        .await;

        match outcome {
            Ok(verdicts) if !verdicts.is_empty() => {
                db.save_verdicts(&hash, &verdicts)?;
                judged += verdicts.len();
                kept += verdicts.iter().filter(|v| v.keep).count();
                failures = 0;
                emit_progress(app, judged, total);
            }
            other => {
                failures += 1;
                let why = match other {
                    Err(e) => e.to_string(),
                    _ => "reply matched none of the requested videos".into(),
                };
                log::warn!("filter batch failed ({failures}/2): {why}");
                if failures >= 2 {
                    return Err(AppError::msg(format!(
                        "filtering stopped after repeated failures: {why}"
                    )));
                }
            }
        }
    }

    Ok(FilterSummary {
        judged,
        kept,
        remaining: db.pending(&hash)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vid(id: &str) -> Video {
        Video {
            id: id.into(),
            title: "t".into(),
            channel: String::new(),
            duration_text: String::new(),
            duration_secs: 0,
            views: String::new(),
            published: String::new(),
            thumbnail: String::new(),
            description: String::new(),
        }
    }

    #[test]
    fn hash_is_stable_and_trim_insensitive() {
        assert_eq!(prompt_hash("abc"), prompt_hash("  abc \n"));
        assert_ne!(prompt_hash("abc"), prompt_hash("abd"));
        assert_eq!(prompt_hash("abc"), "e71fa2190541574b");
    }

    #[test]
    fn parses_fenced_reply_and_drops_unknown_or_duplicate_ids() {
        let reply =
            "Sure!\n```json\n[{\"id\":\"a\",\"keep\":true,\"score\":9.6,\"reason\":\"ok\"},\
                     {\"id\":\"zzz\",\"keep\":true},{\"id\":\"a\",\"keep\":false},\
                     {\"id\":\"b\",\"keep\":false,\"score\":-3}]\n```";
        let v = parse_verdicts(reply, &[vid("a"), vid("b")]).unwrap();
        assert_eq!(v.len(), 2);
        assert_eq!(
            (v[0].video_id.as_str(), v[0].keep, v[0].score),
            ("a", true, 10)
        );
        assert_eq!(
            (v[1].video_id.as_str(), v[1].keep, v[1].score),
            ("b", false, 0)
        );
    }

    #[test]
    fn rejects_replies_without_json() {
        assert!(parse_verdicts("I cannot do that", &[vid("a")]).is_err());
    }

    #[test]
    fn prompt_contains_rules_and_ids() {
        let p = build_prompt("only cats", &[vid("abc123")]);
        assert!(p.contains("only cats") && p.contains("abc123"));
    }
}
