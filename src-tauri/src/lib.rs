mod commands;
mod db;
mod error;
mod filter;
mod gpt;
mod models;
mod scraper;
mod webjob;

use tauri::{Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use crate::{
    commands::FilterLock,
    db::Db,
    webjob::{Site, WebJobs, BROWSER_ARGS},
};

/// `YTV_SELFTEST=feed[:source]` scrapes a list once, logs the result and exits.
fn selftest(app: tauri::AppHandle, mode: String) {
    tauri::async_runtime::spawn(async move {
        let jobs = app.state::<WebJobs>();
        let (mode, arg) = mode.split_once(':').unwrap_or((mode.as_str(), "home"));
        match mode {
            "feed" => {
                let source: models::FeedSource =
                    match serde_json::from_value(serde_json::json!(arg)) {
                        Ok(s) => s,
                        Err(e) => {
                            log::error!("bad source '{arg}': {e}");
                            app.exit(1);
                            return;
                        }
                    };
                match scraper::fetch_feed(&app, &jobs, source, 80).await {
                    Ok(feed) => {
                        log::info!(
                            "selftest: {} videos, logged_in={} chips={:?}",
                            feed.videos.len(),
                            feed.logged_in, feed.chips
                        );
                        for v in feed.videos.iter().take(5) {
                            log::info!(
                                "selftest: {} | {} | {} | {}",
                                v.id,
                                v.title,
                                v.channel,
                                v.duration_text
                            );
                        }
                    }
                    Err(e) => log::error!("selftest feed failed: {e}"),
                }
            }
            "dbinfo" => {
                let db = app.state::<Db>();
                let posts = db.posts(500).map(|p| p.len()).unwrap_or(0);
                let settings = db.settings().unwrap_or_default();
                log::info!(
                    "selftest: posts={} linkedin_enabled={:?} gpt_enabled={:?}",
                    posts,
                    settings.get("linkedin_enabled"),
                    settings.get("gpt_enabled")
                );
            }
            "lisync" => {
                let started = std::time::Instant::now();
                match scraper::fetch_linkedin(&app, &jobs, 60).await {
                    Ok(s) => {
                        let db = app.state::<Db>();
                        let n = db.upsert_posts(&s.posts).unwrap_or(0);
                        log::info!(
                            "selftest: lisync scraped={} saved={} total={} in {:?}",
                            s.posts.len(),
                            n,
                            db.posts(500).map(|p| p.len()).unwrap_or(0),
                            started.elapsed()
                        );
                    }
                    Err(e) => log::error!("selftest lisync failed after {:?}: {e}", started.elapsed()),
                }
            }
            "linkedin" => match scraper::fetch_linkedin(&app, &jobs, 40).await {
                Ok(s) => {
                    log::info!("selftest: {} posts, logged_in={}", s.posts.len(), s.logged_in);
                    for p in s.posts.iter().take(4) {
                        log::info!(
                            "selftest: {} | {} | imgs={} video={} avatar={} | {:?}",
                            p.author,
                            p.published,
                            p.images.len(),
                            p.has_video,
                            p.avatar.chars().take(70).collect::<String>(),
                            p.text.chars().take(60).collect::<String>()
                        );
                    }
                }
                Err(e) => log::error!("selftest linkedin failed: {e}"),
            },
            // wl:<id>: add to Watch later, then remove again (round trip test).
            "chips" => match scraper::chips(&app, &jobs).await {
                Ok(c) => log::info!("selftest: chips={c:?}"),
                Err(e) => log::error!("selftest chips failed: {e}"),
            },
            "chip" => match scraper::chip_feed(&app, &jobs, arg, 30).await {
                Ok(s) => log::info!(
                    "selftest: chip {arg}: {} videos, first={:?}, chips={:?}",
                    s.videos.len(),
                    s.videos.first().map(|v| v.title.clone()),
                    s.chips
                ),
                Err(e) => log::error!("selftest chip failed: {e}"),
            },
            "wl" => {
                let add = scraper::watch_later(&app, &jobs, arg, true).await;
                log::info!("selftest: watch later add {arg}: {add:?}");
                let remove = scraper::watch_later(&app, &jobs, arg, false).await;
                log::info!("selftest: watch later remove {arg}: {remove:?}");
            }
            "details" => match scraper::details(&app, &jobs, arg).await {
                Ok(d) => log::info!(
                    "selftest: channel={} views={} published={} captions={} ({}) first={:?} description={:?}",
                    d.channel,
                    d.views,
                    d.published,
                    d.captions.len(),
                    d.caption_lang,
                    d.captions.first().map(|c| (c.start, c.text.clone())),
                    d.description.chars().take(80).collect::<String>()
                ),
                Err(e) => log::error!("selftest details failed: {e}"),
            },
            "status" => {
                for site in [Site::YouTube, Site::Gpt, Site::LinkedIn] {
                    match scraper::status(&app, &jobs, site).await {
                        Ok(s) => log::info!(
                            "selftest: {:?} logged_in={} ({})",
                            site,
                            s.logged_in,
                            s.detail
                        ),
                        Err(e) => log::error!("selftest status {:?} failed: {e}", site),
                    }
                }
            }
            other => log::error!("unknown selftest '{other}'"),
        }
        app.exit(0);
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    tauri::Builder::default()
        .manage(WebJobs::default())
        .manage(FilterLock::default())
        .invoke_handler(tauri::generate_handler![
            commands::get_feed,
            commands::refresh_feed,
            commands::run_filter,
            commands::list_presets,
            commands::save_preset,
            commands::delete_preset,
            commands::set_active_preset,
            commands::active_preset,
            commands::get_settings,
            commands::set_setting,
            commands::site_status,
            commands::show_site,
            commands::hide_site,
            commands::save_progress,
            commands::get_progress,
            commands::video_details,
            commands::search_youtube,
            commands::set_watch_later,
            commands::chip_feed,
            commands::yt_chips,
            commands::hide_post,
            commands::get_posts,
            commands::refresh_linkedin,
            commands::open_post,
            webjob::bridge_ready,
            webjob::bridge_report,
            webjob::bridge_progress,
        ])
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Db::open(&dir.join("ytviewr.db"))?);

            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Sift")
                .inner_size(1280.0, 800.0)
                .min_inner_size(600.0, 500.0)
                .additional_browser_args(BROWSER_ARGS)
                .build()?;

            if let Ok(mode) = std::env::var("YTV_SELFTEST") {
                selftest(app.handle().clone(), mode);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Sift");
}
