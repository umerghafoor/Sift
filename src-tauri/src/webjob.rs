//! Engine that drives hidden, logged-in browser windows ("sites") and
//! exchanges JSON with scripts injected into them.
//!
//! Flow: Rust `eval`s `window.__ytvRun(jobId, payload)` in the site window; the
//! injected script does its work and calls back `bridge_report`.

use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};

use serde_json::{json, Value};
use tauri::{
    webview::PageLoadEvent, AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use tokio::sync::{oneshot, watch};

use crate::error::{AppError, Result};

/// Every webview sharing the profile must use identical browser args.
pub const BROWSER_ARGS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion \
     --disable-renderer-backgrounding --disable-background-timer-throttling \
     --autoplay-policy=no-user-gesture-required \
     --enable-gpu-rasterization --enable-zero-copy --ignore-gpu-blocklist";

const PAGE_LOAD_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Site {
    YouTube,
    Gpt,
    LinkedIn,
}

impl Site {
    pub fn parse(s: &str) -> Result<Site> {
        match s {
            "youtube" => Ok(Site::YouTube),
            "gpt" => Ok(Site::Gpt),
            "linkedin" => Ok(Site::LinkedIn),
            other => Err(AppError::msg(format!("unknown site '{other}'"))),
        }
    }

    pub fn from_label(label: &str) -> Option<Site> {
        [Site::YouTube, Site::Gpt, Site::LinkedIn]
            .into_iter()
            .find(|s| s.label() == label)
    }

    pub fn label(self) -> &'static str {
        match self {
            Site::YouTube => "yt-scraper",
            Site::Gpt => "gpt-bridge",
            Site::LinkedIn => "li-scraper",
        }
    }

    pub fn home_url(self) -> &'static str {
        match self {
            Site::YouTube => "https://www.youtube.com/",
            Site::Gpt => "https://chatgpt.com/?temporary-chat=true",
            Site::LinkedIn => "https://www.linkedin.com/feed/",
        }
    }

    fn title(self) -> &'static str {
        match self {
            Site::YouTube => "Sift - YouTube login",
            Site::Gpt => "Sift - ChatGPT login",
            Site::LinkedIn => "Sift - LinkedIn",
        }
    }

    fn init_script(self) -> &'static str {
        match self {
            Site::YouTube => include_str!("scraper/yt.js"),
            Site::Gpt => include_str!("gpt/gpt.js"),
            Site::LinkedIn => include_str!("scraper/li.js"),
        }
    }
}

type JobResult = std::result::Result<Value, String>;

#[derive(Default)]
pub struct WebJobs {
    next_id: AtomicU64,
    pending: Mutex<HashMap<u64, oneshot::Sender<JobResult>>>,
    ready: Mutex<HashMap<&'static str, Arc<watch::Sender<u64>>>>,
    locks: Mutex<HashMap<&'static str, Arc<tokio::sync::Mutex<()>>>>,
}

impl WebJobs {
    fn ready_tx(&self, label: &'static str) -> Arc<watch::Sender<u64>> {
        let mut map = self.ready.lock().unwrap_or_else(|p| p.into_inner());
        map.entry(label)
            .or_insert_with(|| Arc::new(watch::channel(0).0))
            .clone()
    }

    fn lock_for(&self, label: &'static str) -> Arc<tokio::sync::Mutex<()>> {
        let mut map = self.locks.lock().unwrap_or_else(|p| p.into_inner());
        map.entry(label).or_default().clone()
    }

    fn mark_ready(&self, label: &'static str) {
        self.ready_tx(label).send_modify(|v| *v += 1);
    }

    fn complete(&self, id: u64, result: JobResult) {
        let tx = self
            .pending
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .remove(&id);
        if let Some(tx) = tx {
            let _ = tx.send(result);
        }
    }

    /// Run a job inside the site's window. `navigate` loads that URL first
    /// (fresh state); `None` reuses whatever page is already loaded.
    pub async fn run(
        &self,
        app: &AppHandle,
        site: Site,
        navigate: Option<&str>,
        payload: Value,
        timeout: Duration,
    ) -> Result<Value> {
        let label = site.label();
        let lock = self.lock_for(label);
        let _guard = lock.lock().await;

        let ready = self.ready_tx(label);
        let mut rx = ready.subscribe();

        let wait_loaded = |rx: &mut watch::Receiver<u64>, start: u64| {
            let mut rx = rx.clone();
            async move {
                let loaded = tokio::time::timeout(PAGE_LOAD_TIMEOUT, rx.wait_for(|v| *v > start))
                    .await
                    .map(|r| r.is_ok());
                if matches!(loaded, Ok(true)) {
                    Ok(())
                } else {
                    Err(AppError::msg(format!(
                        "{label} page did not finish loading"
                    )))
                }
            }
        };

        let mut on_home = false;
        let win = match app.get_webview_window(label) {
            Some(win) => {
                if navigate.is_none() && *rx.borrow() == 0 {
                    wait_loaded(&mut rx, 0).await?;
                }
                win
            }
            None => {
                let start = *rx.borrow_and_update();
                let win = create_window(app, site, false)?;
                wait_loaded(&mut rx, start).await?;
                on_home = true;
                win
            }
        };

        if let Some(url) = navigate {
            if !(on_home && url == site.home_url()) {
                let start = *rx.borrow_and_update();
                win.eval(format!("window.location.replace({})", json!(url)))?;
                wait_loaded(&mut rx, start).await?;
            }
        }

        let id = self.next_id.fetch_add(1, Ordering::Relaxed) + 1;
        let (tx, done) = oneshot::channel();
        self.pending
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .insert(id, tx);

        let win = app
            .get_webview_window(label)
            .ok_or_else(|| AppError::msg("site window was closed"))?;
        win.eval(format!("window.__ytvRun({id}, {payload})"))?;

        match tokio::time::timeout(timeout, done).await {
            Ok(Ok(Ok(value))) => Ok(value),
            Ok(Ok(Err(message))) => Err(AppError::msg(message)),
            _ => {
                self.pending
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .remove(&id);
                Err(AppError::msg(format!("{} job timed out", site.label())))
            }
        }
    }
}

fn create_window(app: &AppHandle, site: Site, visible: bool) -> Result<WebviewWindow> {
    let url = site
        .home_url()
        .parse()
        .map_err(|e| AppError::msg(format!("bad url: {e}")))?;
    let mut builder = WebviewWindowBuilder::new(app, site.label(), WebviewUrl::External(url))
        .title(site.title())
        .inner_size(1100.0, 850.0)
        .additional_browser_args(BROWSER_ARGS)
        .initialization_script(site.init_script())
        .on_page_load(move |w, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                log::info!("{} loaded {}", site.label(), payload.url());
                w.app_handle().state::<WebJobs>().mark_ready(site.label());
            }
        });
    if !visible {
        builder = builder.visible(false).skip_taskbar(true).focused(false);
    }
    let win = builder.build()?;

    // Closing the login window only hides it, keeping the session alive.
    let hidden = win.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = hidden.hide();
        }
    });
    Ok(win)
}

pub fn show_site(app: &AppHandle, site: Site) -> Result<()> {
    let win = match app.get_webview_window(site.label()) {
        Some(w) => w,
        None => create_window(app, site, true)?,
    };
    win.set_skip_taskbar(false)?;
    win.center()?;
    win.show()?;
    win.set_focus()?;
    Ok(())
}

/// Show the site's window navigated to a specific URL.
pub fn show_site_at(app: &AppHandle, site: Site, url: &str) -> Result<()> {
    show_site(app, site)?;
    if let Some(win) = app.get_webview_window(site.label()) {
        win.eval(format!("window.location.assign({})", json!(url)))?;
    }
    Ok(())
}

pub fn hide_site(app: &AppHandle, site: Site) -> Result<()> {
    if let Some(win) = app.get_webview_window(site.label()) {
        win.hide()?;
        win.set_skip_taskbar(true)?;
    }
    Ok(())
}

/// Called by injected scripts once their page has loaded.
#[tauri::command]
pub fn bridge_ready(window: WebviewWindow, jobs: State<'_, WebJobs>) {
    if let Some(site) = Site::from_label(window.label()) {
        jobs.mark_ready(site.label());
    }
}

/// Called by injected scripts when a job finishes (or fails).
#[tauri::command]
pub fn bridge_report(
    window: WebviewWindow,
    jobs: State<'_, WebJobs>,
    job_id: u64,
    ok: bool,
    data: Value,
) {
    if Site::from_label(window.label()).is_none() {
        return;
    }
    let result = if ok {
        Ok(data)
    } else {
        Err(data.as_str().unwrap_or("script error").to_string())
    };
    jobs.complete(job_id, result);
}

#[tauri::command]
pub fn bridge_progress(app: AppHandle, window: WebviewWindow, job_id: u64, message: String) {
    if Site::from_label(window.label()).is_none() {
        return;
    }
    log::debug!("job {job_id}: {message}");
    let _ = app.emit(
        "job-progress",
        json!({ "jobId": job_id, "message": message }),
    );
}
