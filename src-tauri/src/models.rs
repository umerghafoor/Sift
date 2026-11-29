use serde::{Deserialize, Serialize};

/// Which YouTube list a video was scraped from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FeedSource {
    Home,
    Subscriptions,
    History,
    WatchLater,
}

impl FeedSource {
    pub fn as_str(self) -> &'static str {
        match self {
            FeedSource::Home => "home",
            FeedSource::Subscriptions => "subscriptions",
            FeedSource::History => "history",
            FeedSource::WatchLater => "watch_later",
        }
    }

    pub fn url(self) -> &'static str {
        match self {
            FeedSource::Home => "https://www.youtube.com/",
            FeedSource::Subscriptions => "https://www.youtube.com/feed/subscriptions",
            FeedSource::History => "https://www.youtube.com/feed/history",
            FeedSource::WatchLater => "https://www.youtube.com/playlist?list=WL",
        }
    }

    /// Discovery feeds are run through the ChatGPT filter; personal lists are shown as-is.
    pub fn filtered(self) -> bool {
        matches!(self, FeedSource::Home | FeedSource::Subscriptions)
    }

    /// Personal lists are replaced wholesale on each sync so removed items disappear.
    pub fn snapshot(self) -> bool {
        !self.filtered()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub channel: String,
    #[serde(default)]
    pub duration_text: String,
    #[serde(default)]
    pub duration_secs: i64,
    #[serde(default)]
    pub views: String,
    #[serde(default)]
    pub published: String,
    #[serde(default)]
    pub thumbnail: String,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedItem {
    #[serde(flatten)]
    pub video: Video,
    pub keep: Option<bool>,
    pub score: Option<i64>,
    pub reason: Option<String>,
    pub watched_secs: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub id: i64,
    pub name: String,
    pub prompt: String,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub total: i64,
    pub kept: i64,
    pub pending: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedPayload {
    pub items: Vec<FeedItem>,
    pub stats: Stats,
    pub preset: Preset,
}

#[derive(Debug, Clone)]
pub struct Verdict {
    pub video_id: String,
    pub keep: bool,
    pub score: i64,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RefreshSummary {
    pub fetched: usize,
    pub logged_in: bool,
    /// Home's topic chips ("Podcasts", "Science", ...); empty for other lists.
    pub chips: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FilterSummary {
    pub judged: usize,
    pub kept: usize,
    pub remaining: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoDetails {
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub channel: String,
    #[serde(default)]
    pub views: String,
    #[serde(default)]
    pub published: String,
    #[serde(default)]
    pub captions: Vec<Cue>,
    #[serde(default)]
    pub caption_lang: String,
}

/// A LinkedIn feed post.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Post {
    pub id: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub headline: String,
    #[serde(default)]
    pub avatar: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub images: Vec<String>,
    #[serde(default)]
    pub has_video: bool,
    #[serde(default)]
    pub poster: String,
    #[serde(default)]
    pub link: String,
    #[serde(default)]
    pub published: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Cue {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteStatus {
    pub logged_in: bool,
    pub detail: String,
}
