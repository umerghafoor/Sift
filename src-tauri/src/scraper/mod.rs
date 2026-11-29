use std::time::Duration;

use serde::Deserialize;
use serde_json::json;
use tauri::AppHandle;

use crate::{
    error::Result,
    models::{FeedSource, Post, SiteStatus, Video, VideoDetails},
    webjob::{Site, WebJobs},
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedScrape {
    #[serde(default)]
    pub videos: Vec<Video>,
    #[serde(default)]
    pub logged_in: bool,
    #[serde(default)]
    pub chips: Vec<String>,
    /// Chip job only: the topic is no longer on Home.
    #[serde(default)]
    pub missing: bool,
}

pub async fn fetch_feed(
    app: &AppHandle,
    jobs: &WebJobs,
    source: FeedSource,
    max_items: i64,
) -> Result<FeedScrape> {
    let data = jobs
        .run(
            app,
            Site::YouTube,
            Some(source.url()),
            json!({ "kind": "feed", "maxItems": max_items }),
            Duration::from_secs(150),
        )
        .await?;
    Ok(serde_json::from_value(data)?)
}

/// Just the topic chips from YouTube Home (no scrolling).
pub async fn chips(app: &AppHandle, jobs: &WebJobs) -> Result<Vec<String>> {
    let data = jobs
        .run(
            app,
            Site::YouTube,
            Some(Site::YouTube.home_url()),
            json!({ "kind": "chips" }),
            Duration::from_secs(40),
        )
        .await?;
    Ok(serde_json::from_value::<FeedScrape>(data)?.chips)
}

/// Home filtered by one of its topic chips.
pub async fn chip_feed(app: &AppHandle, jobs: &WebJobs, chip: &str, max_items: i64) -> Result<FeedScrape> {
    let data = jobs
        .run(
            app,
            Site::YouTube,
            Some(Site::YouTube.home_url()),
            json!({ "kind": "chip", "chip": chip, "maxItems": max_items }),
            Duration::from_secs(120),
        )
        .await?;
    Ok(serde_json::from_value(data)?)
}

/// YouTube search results (same reader as the feeds, on the results page).
pub async fn search(app: &AppHandle, jobs: &WebJobs, query: &str, max_items: i64) -> Result<FeedScrape> {
    let url = format!(
        "https://www.youtube.com/results?search_query={}",
        query
            .bytes()
            .map(|b| match b {
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
                b' ' => "+".to_string(),
                _ => format!("%{b:02X}"),
            })
            .collect::<String>()
    );
    let data = jobs
        .run(
            app,
            Site::YouTube,
            Some(&url),
            json!({ "kind": "feed", "maxItems": max_items }),
            Duration::from_secs(90),
        )
        .await?;
    Ok(serde_json::from_value(data)?)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkedInScrape {
    #[serde(default)]
    pub posts: Vec<Post>,
    #[serde(default)]
    pub logged_in: bool,
}

pub async fn fetch_linkedin(
    app: &AppHandle,
    jobs: &WebJobs,
    max_items: i64,
) -> Result<LinkedInScrape> {
    let data = jobs
        .run(
            app,
            Site::LinkedIn,
            Some(Site::LinkedIn.home_url()),
            json!({ "kind": "feed", "maxItems": max_items }),
            Duration::from_secs(200),
        )
        .await?;
    Ok(serde_json::from_value(data)?)
}

/// Add or remove a video in the account's Watch later playlist.
pub async fn watch_later(app: &AppHandle, jobs: &WebJobs, id: &str, add: bool) -> Result<()> {
    jobs.run(
        app,
        Site::YouTube,
        None,
        json!({ "kind": "watchLater", "id": id, "add": add }),
        Duration::from_secs(30),
    )
    .await?;
    Ok(())
}

/// Full description and channel for one video, read from its watch page.
pub async fn details(app: &AppHandle, jobs: &WebJobs, id: &str) -> Result<VideoDetails> {
    let url = format!("https://www.youtube.com/watch?v={id}");
    let data = jobs
        .run(
            app,
            Site::YouTube,
            Some(&url),
            json!({ "kind": "details", "id": id }),
            Duration::from_secs(45),
        )
        .await?;
    Ok(serde_json::from_value(data)?)
}

pub async fn status(app: &AppHandle, jobs: &WebJobs, site: Site) -> Result<SiteStatus> {
    let data = jobs
        .run(
            app,
            site,
            None,
            json!({ "kind": "status" }),
            Duration::from_secs(60),
        )
        .await?;
    Ok(SiteStatus {
        logged_in: data["loggedIn"].as_bool().unwrap_or(false),
        detail: data["detail"].as_str().unwrap_or_default().to_string(),
    })
}
