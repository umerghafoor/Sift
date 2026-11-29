use std::{
    collections::HashMap,
    path::Path,
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::{
    error::{AppError, Result},
    models::{FeedItem, FeedSource, Post, Preset, Stats, Verdict, Video},
};

const SCHEMA_V1: &str = r#"
CREATE TABLE videos (
    id            TEXT PRIMARY KEY,
    title         TEXT NOT NULL,
    channel       TEXT NOT NULL DEFAULT '',
    duration_text TEXT NOT NULL DEFAULT '',
    duration_secs INTEGER NOT NULL DEFAULT 0,
    views         TEXT NOT NULL DEFAULT '',
    published     TEXT NOT NULL DEFAULT '',
    thumbnail     TEXT NOT NULL DEFAULT '',
    description   TEXT NOT NULL DEFAULT '',
    first_seen    INTEGER NOT NULL,
    last_seen     INTEGER NOT NULL,
    feed_rank     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_videos_seen ON videos(last_seen DESC, feed_rank ASC);

CREATE TABLE verdicts (
    video_id    TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    prompt_hash TEXT NOT NULL,
    keep        INTEGER NOT NULL,
    score       INTEGER NOT NULL DEFAULT 0,
    reason      TEXT NOT NULL DEFAULT '',
    created_at  INTEGER NOT NULL,
    PRIMARY KEY (video_id, prompt_hash)
);

CREATE TABLE presets (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    prompt     TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE progress (
    video_id      TEXT PRIMARY KEY,
    position_secs REAL NOT NULL DEFAULT 0,
    duration_secs REAL NOT NULL DEFAULT 0,
    watched_at    INTEGER NOT NULL
);

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"#;

// v2: which list (home, subscriptions, history, watch later) each video is in.
const SCHEMA_V2: &str = r#"
CREATE TABLE feed_entries (
    source   TEXT NOT NULL,
    video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    rank     INTEGER NOT NULL,
    seen_at  INTEGER NOT NULL,
    PRIMARY KEY (source, video_id)
);
CREATE INDEX idx_entries_source ON feed_entries(source, seen_at DESC, rank ASC);
INSERT INTO feed_entries (source, video_id, rank, seen_at)
    SELECT 'home', id, feed_rank, last_seen FROM videos;
"#;

// v3: LinkedIn posts.
/// v4: posts the user chose to hide.
const SCHEMA_V4: &str = "ALTER TABLE posts ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;";

const SCHEMA_V3: &str = r#"
CREATE TABLE posts (
    id         TEXT PRIMARY KEY,
    author     TEXT NOT NULL DEFAULT '',
    headline   TEXT NOT NULL DEFAULT '',
    avatar     TEXT NOT NULL DEFAULT '',
    text       TEXT NOT NULL DEFAULT '',
    images     TEXT NOT NULL DEFAULT '[]',
    has_video  INTEGER NOT NULL DEFAULT 0,
    poster     TEXT NOT NULL DEFAULT '',
    link       TEXT NOT NULL DEFAULT '',
    published  TEXT NOT NULL DEFAULT '',
    first_seen INTEGER NOT NULL,
    last_seen  INTEGER NOT NULL,
    feed_rank  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_posts_seen ON posts(last_seen DESC, feed_rank ASC);
"#;

const FILTERED_SOURCES: &str = "('home', 'subscriptions')";

const DEFAULT_PRESETS: &[(&str, &str)] = &[
    (
        "Learning",
        "Keep videos that teach me something useful: programming, science, engineering, math, \
         history, how things work, in-depth tutorials and lectures. Reject clickbait, reaction \
         videos, drama, gossip, gaming highlights, music videos and shorts-style filler.",
    ),
    (
        "No junk",
        "Keep anything that looks genuinely interesting or high effort. Reject obvious clickbait, \
         rage-bait, politics drama, celebrity gossip, prank videos and low-effort compilations.",
    ),
];

pub fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
}

/// Insert or refresh rows in the video table (rank = position in `videos`).
fn write_videos(tx: &rusqlite::Transaction, videos: &[Video], ts: i64) -> Result<()> {
    let mut stmt = tx.prepare(
        "INSERT INTO videos (id, title, channel, duration_text, duration_secs, views, published,
                             thumbnail, description, first_seen, last_seen, feed_rank)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10, ?11)
         ON CONFLICT(id) DO UPDATE SET
            title = excluded.title, channel = excluded.channel,
            duration_text = excluded.duration_text, duration_secs = excluded.duration_secs,
            views = excluded.views, published = excluded.published,
            thumbnail = excluded.thumbnail,
            description = CASE WHEN excluded.description = '' THEN videos.description
                               ELSE excluded.description END,
            last_seen = excluded.last_seen, feed_rank = excluded.feed_rank",
    )?;
    for (rank, v) in videos.iter().enumerate() {
        stmt.execute(params![
            v.id,
            v.title,
            v.channel,
            v.duration_text,
            v.duration_secs,
            v.views,
            v.published,
            v.thumbnail,
            v.description,
            ts,
            rank as i64
        ])?;
    }
    Ok(())
}

fn video_from_row(r: &Row) -> rusqlite::Result<Video> {
    Ok(Video {
        id: r.get(0)?,
        title: r.get(1)?,
        channel: r.get(2)?,
        duration_text: r.get(3)?,
        duration_secs: r.get(4)?,
        views: r.get(5)?,
        published: r.get(6)?,
        thumbnail: r.get(7)?,
        description: r.get(8)?,
    })
}

const VIDEO_COLS: &str =
    "v.id, v.title, v.channel, v.duration_text, v.duration_secs, v.views, v.published, v.thumbnail, v.description";

impl Db {
    pub fn open(path: &Path) -> Result<Self> {
        Self::init(Connection::open(path)?)
    }

    #[cfg(test)]
    pub fn open_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(conn: Connection) -> Result<Self> {
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
        if version < 1 {
            conn.execute_batch(SCHEMA_V1)?;
            for (name, prompt) in DEFAULT_PRESETS {
                conn.execute(
                    "INSERT INTO presets (name, prompt, created_at) VALUES (?1, ?2, ?3)",
                    params![name, prompt, now()],
                )?;
            }
            conn.pragma_update(None, "user_version", 1)?;
        }
        if version < 2 {
            conn.execute_batch(SCHEMA_V2)?;
            conn.pragma_update(None, "user_version", 2)?;
        }
        if version < 3 {
            conn.execute_batch(SCHEMA_V3)?;
            conn.pragma_update(None, "user_version", 3)?;
        }
        if version < 4 {
            conn.execute_batch(SCHEMA_V4)?;
            conn.pragma_update(None, "user_version", 4)?;
        }
        Ok(Db {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Put a video at the top of the local Watch later list.
    pub fn add_watch_later(&self, video: &Video) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        let ts = now();
        write_videos(&tx, std::slice::from_ref(video), ts)?;
        tx.execute(
            "INSERT INTO feed_entries (source, video_id, rank, seen_at)
             VALUES ('watch_later', ?1,
                     (SELECT COALESCE(MIN(rank), 0) - 1 FROM feed_entries WHERE source = 'watch_later'), ?2)
             ON CONFLICT(source, video_id) DO NOTHING",
            params![video.id, ts],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn remove_watch_later(&self, video_id: &str) -> Result<()> {
        self.lock().execute(
            "DELETE FROM feed_entries WHERE source = 'watch_later' AND video_id = ?1",
            params![video_id],
        )?;
        Ok(())
    }

    /// Store videos (e.g. search results) without adding them to any feed.
    pub fn save_videos(&self, videos: &[Video]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        write_videos(&tx, videos, now())?;
        tx.commit()?;
        Ok(())
    }

    pub fn upsert_videos(&self, source: FeedSource, videos: &[Video]) -> Result<usize> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        let ts = now();
        if source.snapshot() {
            tx.execute(
                "DELETE FROM feed_entries WHERE source = ?1",
                params![source.as_str()],
            )?;
        }
        write_videos(&tx, videos, ts)?;
        {
            let mut entry = tx.prepare(
                "INSERT INTO feed_entries (source, video_id, rank, seen_at) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(source, video_id) DO UPDATE SET rank = excluded.rank, seen_at = excluded.seen_at",
            )?;
            for (rank, v) in videos.iter().enumerate() {
                entry.execute(params![source.as_str(), v.id, rank as i64, ts])?;
            }
        }
        tx.commit()?;
        Ok(videos.len())
    }

    pub fn upsert_posts(&self, posts: &[Post]) -> Result<usize> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        let ts = now();
        {
            let mut stmt = tx.prepare(
                "INSERT INTO posts (id, author, headline, avatar, text, images, has_video, poster, link,
                                    published, first_seen, last_seen, feed_rank)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11, ?12)
                 ON CONFLICT(id) DO UPDATE SET
                    author = excluded.author, headline = excluded.headline, avatar = excluded.avatar,
                    text = excluded.text, images = excluded.images, has_video = excluded.has_video,
                    poster = excluded.poster, link = excluded.link, published = excluded.published,
                    last_seen = excluded.last_seen, feed_rank = excluded.feed_rank",
            )?;
            for (rank, p) in posts.iter().enumerate() {
                stmt.execute(params![
                    p.id,
                    p.author,
                    p.headline,
                    p.avatar,
                    p.text,
                    serde_json::to_string(&p.images)?,
                    p.has_video as i64,
                    p.poster,
                    p.link,
                    p.published,
                    ts,
                    rank as i64
                ])?;
            }
        }
        tx.commit()?;
        Ok(posts.len())
    }

    pub fn posts(&self, limit: i64) -> Result<Vec<Post>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(
            "SELECT id, author, headline, avatar, text, images, has_video, poster, link, published
             FROM posts WHERE hidden = 0 ORDER BY last_seen DESC, feed_rank ASC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit], |r| {
            let images: String = r.get(5)?;
            Ok(Post {
                id: r.get(0)?,
                author: r.get(1)?,
                headline: r.get(2)?,
                avatar: r.get(3)?,
                text: r.get(4)?,
                images: serde_json::from_str(&images).unwrap_or_default(),
                has_video: r.get::<_, i64>(6)? != 0,
                poster: r.get(7)?,
                link: r.get(8)?,
                published: r.get(9)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn hide_post(&self, id: &str) -> Result<()> {
        self.lock()
            .execute("UPDATE posts SET hidden = 1 WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn prune_posts(&self, older_than_days: i64) -> Result<usize> {
        let cutoff = now() - older_than_days * 86_400;
        Ok(self
            .lock()
            .execute("DELETE FROM posts WHERE last_seen < ?1", params![cutoff])?)
    }

    pub fn set_description(&self, video_id: &str, description: &str) -> Result<()> {
        self.lock().execute(
            "UPDATE videos SET description = ?2 WHERE id = ?1",
            params![video_id, description],
        )?;
        Ok(())
    }

    pub fn prune(&self, older_than_days: i64) -> Result<usize> {
        let cutoff = now() - older_than_days * 86_400;
        let conn = self.lock();
        conn.execute(
            &format!(
                "DELETE FROM feed_entries WHERE source IN {FILTERED_SOURCES} AND seen_at < ?1"
            ),
            params![cutoff],
        )?;
        Ok(conn.execute(
            "DELETE FROM videos WHERE id NOT IN (SELECT video_id FROM feed_entries)
                                AND id NOT IN (SELECT video_id FROM progress)",
            [],
        )?)
    }

    pub fn feed(
        &self,
        source: FeedSource,
        only_kept: bool,
        prompt_hash: &str,
        limit: i64,
    ) -> Result<Vec<FeedItem>> {
        let only_kept = only_kept && source.filtered();
        let filter = if only_kept { "AND d.keep = 1" } else { "" };
        let order = if source.snapshot() {
            "e.rank ASC"
        } else if only_kept {
            "e.seen_at DESC, d.score DESC, e.rank ASC"
        } else {
            "e.seen_at DESC, e.rank ASC"
        };
        let sql = format!(
            "SELECT {VIDEO_COLS}, d.keep, d.score, d.reason, COALESCE(p.position_secs, 0)
             FROM feed_entries e
             JOIN videos v ON v.id = e.video_id
             LEFT JOIN verdicts d ON d.video_id = v.id AND d.prompt_hash = ?1
             LEFT JOIN progress p ON p.video_id = v.id
             WHERE e.source = ?3 {filter} ORDER BY {order} LIMIT ?2"
        );
        let conn = self.lock();
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params![prompt_hash, limit, source.as_str()], |r| {
            Ok(FeedItem {
                video: video_from_row(r)?,
                keep: r.get::<_, Option<i64>>(9)?.map(|k| k != 0),
                score: r.get(10)?,
                reason: r.get(11)?,
                watched_secs: r.get(12)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn stats(&self, source: FeedSource, prompt_hash: &str) -> Result<Stats> {
        let conn = self.lock();
        let (total, judged, kept): (i64, i64, i64) = conn.query_row(
            "SELECT COUNT(*), COUNT(d.video_id), COALESCE(SUM(d.keep), 0)
             FROM feed_entries e
             LEFT JOIN verdicts d ON d.video_id = e.video_id AND d.prompt_hash = ?1
             WHERE e.source = ?2",
            params![prompt_hash, source.as_str()],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        if !source.filtered() {
            return Ok(Stats {
                total,
                kept: total,
                pending: 0,
            });
        }
        Ok(Stats {
            total,
            kept,
            pending: (total - judged).max(0),
        })
    }

    /// Videos in any filtered list that have no verdict for this prompt yet.
    pub fn pending(&self, prompt_hash: &str) -> Result<i64> {
        Ok(self.lock().query_row(
            &format!(
                "SELECT COUNT(DISTINCT e.video_id) FROM feed_entries e
                 WHERE e.source IN {FILTERED_SOURCES}
                   AND NOT EXISTS (SELECT 1 FROM verdicts d
                                   WHERE d.video_id = e.video_id AND d.prompt_hash = ?1)"
            ),
            params![prompt_hash],
            |r| r.get(0),
        )?)
    }

    pub fn unjudged(&self, prompt_hash: &str, limit: i64) -> Result<Vec<Video>> {
        let conn = self.lock();
        let mut stmt = conn.prepare(&format!(
            "SELECT {VIDEO_COLS} FROM videos v
             WHERE EXISTS (SELECT 1 FROM feed_entries e
                           WHERE e.video_id = v.id AND e.source IN {FILTERED_SOURCES})
               AND NOT EXISTS (SELECT 1 FROM verdicts d WHERE d.video_id = v.id AND d.prompt_hash = ?1)
             ORDER BY v.last_seen DESC, v.feed_rank ASC LIMIT ?2"
        ))?;
        let rows = stmt.query_map(params![prompt_hash, limit], video_from_row)?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn save_verdicts(&self, prompt_hash: &str, verdicts: &[Verdict]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        {
            let mut stmt = tx.prepare(
                "INSERT OR REPLACE INTO verdicts (video_id, prompt_hash, keep, score, reason, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            )?;
            let ts = now();
            for v in verdicts {
                stmt.execute(params![
                    v.video_id,
                    prompt_hash,
                    v.keep as i64,
                    v.score,
                    v.reason,
                    ts
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn list_presets(&self) -> Result<Vec<Preset>> {
        let conn = self.lock();
        let mut stmt = conn.prepare("SELECT id, name, prompt FROM presets ORDER BY id")?;
        let rows = stmt.query_map([], |r| {
            Ok(Preset {
                id: r.get(0)?,
                name: r.get(1)?,
                prompt: r.get(2)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn save_preset(&self, id: Option<i64>, name: &str, prompt: &str) -> Result<Preset> {
        let conn = self.lock();
        let id = match id {
            Some(id) => {
                conn.execute(
                    "UPDATE presets SET name = ?2, prompt = ?3 WHERE id = ?1",
                    params![id, name, prompt],
                )?;
                id
            }
            None => {
                conn.execute(
                    "INSERT INTO presets (name, prompt, created_at) VALUES (?1, ?2, ?3)",
                    params![name, prompt, now()],
                )?;
                conn.last_insert_rowid()
            }
        };
        Ok(Preset {
            id,
            name: name.into(),
            prompt: prompt.into(),
        })
    }

    pub fn delete_preset(&self, id: i64) -> Result<()> {
        let conn = self.lock();
        let count: i64 = conn.query_row("SELECT COUNT(*) FROM presets", [], |r| r.get(0))?;
        if count <= 1 {
            return Err(AppError::msg("at least one preset must remain"));
        }
        conn.execute("DELETE FROM presets WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn active_preset(&self) -> Result<Preset> {
        let wanted = self
            .setting("active_preset_id")?
            .and_then(|s| s.parse::<i64>().ok());
        let presets = self.list_presets()?;
        wanted
            .and_then(|id| presets.iter().find(|p| p.id == id).cloned())
            .or_else(|| presets.into_iter().next())
            .ok_or_else(|| AppError::msg("no presets defined"))
    }

    pub fn setting(&self, key: &str) -> Result<Option<String>> {
        Ok(self
            .lock()
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |r| r.get(0),
            )
            .optional()?)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.lock().execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn settings(&self) -> Result<HashMap<String, String>> {
        let mut map: HashMap<String, String> = [
            ("feed_max_items", "60"),
            ("judge_batch_size", "25"),
            ("judge_max_per_run", "150"),
            ("feed_mode", "kept"),
            ("gpt_enabled", "1"),
            ("linkedin_enabled", "0"),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
        let conn = self.lock();
        let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        for row in rows {
            let (k, v) = row?;
            map.insert(k, v);
        }
        Ok(map)
    }

    pub fn setting_i64(&self, key: &str, default: i64) -> i64 {
        self.settings()
            .ok()
            .and_then(|m| m.get(key).and_then(|v| v.parse().ok()))
            .unwrap_or(default)
    }

    pub fn save_progress(&self, video_id: &str, position: f64, duration: f64) -> Result<()> {
        self.lock().execute(
            "INSERT INTO progress (video_id, position_secs, duration_secs, watched_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(video_id) DO UPDATE SET position_secs = excluded.position_secs,
                duration_secs = excluded.duration_secs, watched_at = excluded.watched_at",
            params![video_id, position, duration, now()],
        )?;
        Ok(())
    }

    pub fn get_progress(&self, video_id: &str) -> Result<f64> {
        Ok(self
            .lock()
            .query_row(
                "SELECT position_secs FROM progress WHERE video_id = ?1",
                params![video_id],
                |r| r.get(0),
            )
            .optional()?
            .unwrap_or(0.0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn video(id: &str) -> Video {
        Video {
            id: id.into(),
            title: format!("title {id}"),
            channel: "ch".into(),
            duration_text: "1:00".into(),
            duration_secs: 60,
            views: String::new(),
            published: String::new(),
            thumbnail: String::new(),
            description: String::new(),
        }
    }

    #[test]
    fn verdict_cache_is_keyed_by_prompt_hash() {
        let db = Db::open_memory().unwrap();
        db.upsert_videos(FeedSource::Home, &[video("a"), video("b")])
            .unwrap();
        assert_eq!(db.unjudged("h1", 10).unwrap().len(), 2);
        db.save_verdicts(
            "h1",
            &[Verdict {
                video_id: "a".into(),
                keep: true,
                score: 9,
                reason: "good".into(),
            }],
        )
        .unwrap();
        assert_eq!(db.unjudged("h1", 10).unwrap().len(), 1);
        assert_eq!(db.unjudged("h2", 10).unwrap().len(), 2);
        assert_eq!(db.feed(FeedSource::Home, true, "h1", 10).unwrap().len(), 1);
        assert_eq!(db.feed(FeedSource::Home, false, "h1", 10).unwrap().len(), 2);
        let s = db.stats(FeedSource::Home, "h1").unwrap();
        assert_eq!((s.total, s.kept, s.pending), (2, 1, 1));
        assert_eq!(db.pending("h1").unwrap(), 1);
    }

    #[test]
    fn posts_roundtrip_newest_first() {
        let db = Db::open_memory().unwrap();
        let post = |id: &str| Post {
            id: id.into(),
            author: "A".into(),
            headline: String::new(),
            avatar: String::new(),
            text: "hello".into(),
            images: vec!["https://x/1.jpg".into()],
            has_video: false,
            poster: String::new(),
            link: String::new(),
            published: "2h".into(),
        };
        db.upsert_posts(&[post("urn:li:activity:1"), post("urn:li:activity:2")])
            .unwrap();
        let got = db.posts(10).unwrap();
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].id, "urn:li:activity:1");
        assert_eq!(got[0].images, vec!["https://x/1.jpg".to_string()]);
    }

    #[test]
    fn snapshot_lists_are_replaced_and_never_judged() {
        let db = Db::open_memory().unwrap();
        db.upsert_videos(FeedSource::History, &[video("a"), video("b")])
            .unwrap();
        db.upsert_videos(FeedSource::History, &[video("b")])
            .unwrap();
        let items = db.feed(FeedSource::History, true, "h", 10).unwrap();
        assert_eq!(
            items
                .iter()
                .map(|i| i.video.id.as_str())
                .collect::<Vec<_>>(),
            ["b"]
        );
        assert_eq!(db.unjudged("h", 10).unwrap().len(), 0);
        assert_eq!(db.stats(FeedSource::History, "h").unwrap().pending, 0);
        db.upsert_videos(FeedSource::Subscriptions, &[video("c")])
            .unwrap();
        assert_eq!(db.unjudged("h", 10).unwrap().len(), 1);
        assert!(db
            .feed(FeedSource::Home, false, "h", 10)
            .unwrap()
            .is_empty());
    }

    #[test]
    fn presets_seeded_and_last_one_protected() {
        let db = Db::open_memory().unwrap();
        let presets = db.list_presets().unwrap();
        assert_eq!(presets.len(), 2);
        db.delete_preset(presets[0].id).unwrap();
        assert!(db.delete_preset(presets[1].id).is_err());
        assert_eq!(db.active_preset().unwrap().id, presets[1].id);
    }

    #[test]
    fn progress_roundtrip() {
        let db = Db::open_memory().unwrap();
        assert_eq!(db.get_progress("x").unwrap(), 0.0);
        db.save_progress("x", 42.5, 100.0).unwrap();
        assert_eq!(db.get_progress("x").unwrap(), 42.5);
    }
}
