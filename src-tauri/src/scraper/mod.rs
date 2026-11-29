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
            Duration::from_secs(150),
        )
        .await?;
    Ok(serde_json::from_value(data)?)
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
