const COMMANDS: &[&str] = &[
    "get_feed",
    "refresh_feed",
    "run_filter",
    "list_presets",
    "save_preset",
    "delete_preset",
    "set_active_preset",
    "active_preset",
    "get_settings",
    "set_setting",
    "site_status",
    "show_site",
    "hide_site",
    "save_progress",
    "get_progress",
    "video_details",
    "search_youtube",
    "set_watch_later",
    "chip_feed",
    "yt_chips",
    "hide_post",
    "get_posts",
    "refresh_linkedin",
    "open_post",
    "bridge_ready",
    "bridge_report",
    "bridge_progress",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
