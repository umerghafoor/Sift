use std::time::Duration;

use serde_json::json;
use tauri::AppHandle;

use crate::{
    error::{AppError, Result},
    webjob::{Site, WebJobs},
};

/// Send one prompt in a fresh temporary chat and return the full reply text.
pub async fn ask(app: &AppHandle, jobs: &WebJobs, prompt: &str) -> Result<String> {
    let data = jobs
        .run(
            app,
            Site::Gpt,
            Some(Site::Gpt.home_url()),
            json!({ "kind": "ask", "prompt": prompt, "timeoutMs": 200_000 }),
            Duration::from_secs(300),
        )
        .await?;
    data["text"]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| AppError::msg("ChatGPT returned no text"))
}
