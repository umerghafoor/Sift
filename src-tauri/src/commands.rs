use std::collections::HashMap;

use tauri::{AppHandle, State};

use crate::{
    db::Db,
    error::{AppError, Result},
    filter,
    models::{FeedItem, 
        FeedPayload, FeedSource, FilterSummary, Post, Preset, RefreshSummary, SiteStatus,
        Video, VideoDetails,
    },
    scraper,
    webjob::{self, Site, WebJobs},
};

#[derive(Default)]
pub struct FilterLock(pub tokio::sync::Mutex<()>);

#[tauri::command]
pub fn get_feed(db: State<'_, Db>, source: FeedSource, only_kept: bool) -> Result<FeedPayload> {
    let preset = db.active_preset()?;
    let hash = filter::prompt_hash(&preset.prompt);
    Ok(FeedPayload {
        items: db.feed(source, only_kept, &hash, 300)?,
        stats: db.stats(source, &hash)?,
        preset,
    })
}

#[tauri::command]
pub async fn refresh_feed(
    app: AppHandle,
    db: State<'_, Db>,
    jobs: State<'_, WebJobs>,
    source: FeedSource,
) -> Result<RefreshSummary> {
    let max = db.setting_i64("feed_max_items", 60).clamp(10, 300);
    let scrape = scraper::fetch_feed(&app, &jobs, source, max).await?;
    if !scrape.logged_in && source != FeedSource::Home {
        return Err(AppError::msg(
            "log in to YouTube (Accounts) to see this list",
        ));
    }
    // An empty personal list is valid (e.g. nothing saved to Watch later).
    if scrape.videos.is_empty() && source == FeedSource::Home {
        return Err(AppError::msg("no videos found on the YouTube page"));
    }
    let fetched = db.upsert_videos(source, &scrape.videos)?;
    db.prune(30)?;
    if !scrape.chips.is_empty() {
        db.set_setting("yt_chips", &serde_json::to_string(&scrape.chips)?)?;
    }
    Ok(RefreshSummary {
        fetched,
        logged_in: scrape.logged_in,
        chips: scrape.chips,
    })
}

#[tauri::command]
pub async fn run_filter(
    app: AppHandle,
    db: State<'_, Db>,
    jobs: State<'_, WebJobs>,
    lock: State<'_, FilterLock>,
) -> Result<FilterSummary> {
    let _guard = lock
        .0
        .try_lock()
        .map_err(|_| AppError::msg("filtering is already running"))?;
    if db.setting_i64("gpt_enabled", 1) == 0 {
        return Err(AppError::msg("ChatGPT filtering is turned off"));
    }
    filter::run(&app, &db, &jobs).await
}

#[tauri::command]
pub fn list_presets(db: State<'_, Db>) -> Result<Vec<Preset>> {
    db.list_presets()
}

#[tauri::command]
pub fn save_preset(
    db: State<'_, Db>,
    id: Option<i64>,
    name: String,
    prompt: String,
) -> Result<Preset> {
    if name.trim().is_empty() || prompt.trim().is_empty() {
        return Err(AppError::msg("preset needs a name and a prompt"));
    }
    db.save_preset(id, name.trim(), prompt.trim())
}

#[tauri::command]
pub fn delete_preset(db: State<'_, Db>, id: i64) -> Result<()> {
    db.delete_preset(id)
}

#[tauri::command]
pub fn set_active_preset(db: State<'_, Db>, id: i64) -> Result<()> {
    db.set_setting("active_preset_id", &id.to_string())
}

#[tauri::command]
pub fn active_preset(db: State<'_, Db>) -> Result<Preset> {
    db.active_preset()
}

#[tauri::command]
pub fn get_settings(db: State<'_, Db>) -> Result<HashMap<String, String>> {
    db.settings()
}

#[tauri::command]
pub fn set_setting(db: State<'_, Db>, key: String, value: String) -> Result<()> {
    const ALLOWED: &[&str] = &[
        "feed_max_items",
        "judge_batch_size",
        "judge_max_per_run",
        "feed_mode",
        "gpt_enabled",
        "linkedin_enabled",
    ];
    if !ALLOWED.contains(&key.as_str()) {
        return Err(AppError::msg(format!("unknown setting '{key}'")));
    }
    db.set_setting(&key, &value)
}

#[tauri::command]
pub async fn site_status(
    app: AppHandle,
    jobs: State<'_, WebJobs>,
    site: String,
) -> Result<SiteStatus> {
    scraper::status(&app, &jobs, Site::parse(&site)?).await
}

#[tauri::command]
pub fn show_site(app: AppHandle, site: String) -> Result<()> {
    webjob::show_site(&app, Site::parse(&site)?)
}

#[tauri::command]
pub fn hide_site(app: AppHandle, site: String) -> Result<()> {
    webjob::hide_site(&app, Site::parse(&site)?)
}

#[tauri::command]
pub fn save_progress(
    db: State<'_, Db>,
    video_id: String,
    position: f64,
    duration: f64,
) -> Result<()> {
    db.save_progress(&video_id, position, duration)
}

#[tauri::command]
pub fn get_progress(db: State<'_, Db>, video_id: String) -> Result<f64> {
    db.get_progress(&video_id)
}

fn valid_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Save a video to (or remove it from) Watch later on YouTube, then mirror it locally.
#[tauri::command]
pub async fn set_watch_later(
    app: AppHandle,
    db: State<'_, Db>,
    jobs: State<'_, WebJobs>,
    video: Video,
    add: bool,
) -> Result<()> {
    if !valid_video_id(&video.id) {
        return Err(AppError::msg("invalid video id"));
    }
    scraper::watch_later(&app, &jobs, &video.id, add).await?;
    if add {
        db.add_watch_later(&video)
    } else {
        db.remove_watch_later(&video.id)
    }
}

#[tauri::command]
pub async fn video_details(
    app: AppHandle,
    db: State<'_, Db>,
    jobs: State<'_, WebJobs>,
    id: String,
) -> Result<VideoDetails> {
    if !valid_video_id(&id) {
        return Err(AppError::msg("invalid video id"));
    }
    let details = scraper::details(&app, &jobs, &id).await?;
    if !details.description.is_empty() {
        db.set_description(&id, &details.description)?;
    }
    Ok(details)
}

/// Hide a LinkedIn post from Sift (it stays hidden if scraped again).
#[tauri::command]
pub fn hide_post(db: State<'_, Db>, id: String) -> Result<()> {
    db.hide_post(&id)
}

/// Home's current topic chips, read from a fresh YouTube Home load.
#[tauri::command]
pub async fn yt_chips(
    app: AppHandle,
    db: State<'_, Db>,
    jobs: State<'_, WebJobs>,
) -> Result<Vec<String>> {
    let chips = scraper::chips(&app, &jobs).await?;
    if !chips.is_empty() {
        db.set_setting("yt_chips", &serde_json::to_string(&chips)?)?;
    }
    Ok(chips)
}

#[tauri::command]
pub fn get_posts(db: State<'_, Db>) -> Result<Vec<Post>> {
    db.posts(150)
}

fn as_items(videos: Vec<Video>) -> Vec<FeedItem> {
    videos
        .into_iter()
        .map(|video| FeedItem {
            video,
            keep: None,
            score: None,
            reason: None,
            watched_secs: 0.0,
        })
        .collect()
}

/// Home narrowed to one topic chip (shown like search results, not stored as a feed).
#[tauri::command]
pub async fn chip_feed(
    app: AppHandle,
    db: State<'_, Db>,
    jobs: State<'_, WebJobs>,
    chip: String,
) -> Result<Vec<FeedItem>> {
    let chip = chip.trim();
    if chip.is_empty() || chip.len() > 60 {
        return Err(AppError::msg("invalid topic"));
    }
    let max = db.setting_i64("feed_max_items", 60).clamp(10, 150);
    let mut scrape = scraper::chip_feed(&app, &jobs, chip, max).await?;
    if !scrape.chips.is_empty() {
        db.set_setting("yt_chips", &serde_json::to_string(&scrape.chips)?)?;
    }
    if scrape.missing {
        // Topics change on every Home load; search for it instead.
        scrape = scraper::search(&app, &jobs, chip, 40).await?;
    }
    db.save_videos(&scrape.videos)?;
    Ok(as_items(scrape.videos))
}

/// Search YouTube. Results are kept in the video table (for watch
/// progress) but not added to any feed.
#[tauri::command]
pub async fn search_youtube(
    app: AppHandle,
    db: State<'_, Db>,
    jobs: State<'_, WebJobs>,
    query: String,
) -> Result<Vec<FeedItem>> {
    let query = query.trim();
    if query.is_empty() || query.len() > 200 {
        return Err(AppError::msg("type something to search"));
    }
    let scrape = scraper::search(&app, &jobs, query, 40).await?;
    db.save_videos(&scrape.videos)?;
    Ok(as_items(scrape.videos))
}

#[tauri::command]
pub async fn refresh_linkedin(
    app: AppHandle,
    db: State<'_, Db>,
    jobs: State<'_, WebJobs>,
) -> Result<usize> {
    let max = db.setting_i64("feed_max_items", 60).clamp(10, 150);
    let scrape = scraper::fetch_linkedin(&app, &jobs, max).await?;
    if !scrape.logged_in {
        return Err(AppError::msg("log in to LinkedIn (Accounts) to see posts"));
    }
    let n = db.upsert_posts(&scrape.posts)?;
    db.prune_posts(30)?;
    Ok(n)
}

/// Show a LinkedIn post page in the (normally hidden) LinkedIn window.
#[tauri::command]
pub fn open_post(app: AppHandle, url: String) -> Result<()> {
    if !url.starts_with("https://www.linkedin.com/") {
        return Err(AppError::msg("not a LinkedIn link"));
    }
    webjob::show_site_at(&app, Site::LinkedIn, &url)
}
