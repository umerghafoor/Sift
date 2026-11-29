# YT Viewr

A touch-first YouTube player for Windows. It reads your own YouTube home feed, asks ChatGPT which videos match your
prompt, and plays them with large custom controls. No official APIs are used.

See [plan.md](plan.md) for the design, roadmap and known risks.

## Requirements

- Windows 10/11 with WebView2 (preinstalled on Windows 11)
- Rust (stable, MSVC toolchain) with the Visual Studio C++ build tools
- Node.js 20 or newer

## Run

```powershell
npm install
npm run tauri dev      # development, with hot reload
npm run tauri build    # installer in src-tauri/target/release/bundle
```

On a machine with little free memory, compile one crate at a time:

```powershell
$env:CARGO_BUILD_JOBS = "1"
```

## First use

1. Open **Connections**, open the YouTube and ChatGPT windows, log in, then tap **Done**.
2. Open **Filters**, pick or write a preset, and tap **Use this preset**.
3. On **Feed**, tap **Sync feed**.

## Player gestures

| Gesture | Action |
|---|---|
| Tap | Play / pause |
| Double tap left / right | Back / forward 10 seconds |
| Drag sideways | Seek |
| Drag up / down | Volume |
| **Skip ad** button | Lets taps reach the YouTube player for 12 seconds |
| **Fullscreen** button / F / F11 | Video fills the screen; controls auto-hide, tap to show |
| Esc | Leave fullscreen |
| Space, ←/→, ↑/↓, M | Play/pause, seek 10 seconds, volume, mute |

YouTube and ChatGPT run in hidden background windows. A window is only shown when you log in from **Connections**.

## Layout

```
src/                     Svelte UI
  lib/                   backend calls, app state, YouTube IFrame API loader
  components/            Feed, Player, Filters, Connections, BigSlider, VideoCard
src-tauri/src/
  lib.rs                 app setup and command registration
  commands.rs            commands callable from the UI
  webjob.rs              hidden-window job engine shared by both sites
  scraper/               YouTube feed scraper (Rust + injected yt.js)
  gpt/                   ChatGPT bridge (Rust + injected gpt.js)
  filter.rs              batching, prompt, reply parsing, verdict cache
  db.rs                  SQLite schema and queries
```

Data is stored in `%APPDATA%\com.ytviewr.app\ytviewr.db`.

## When scraping breaks

YouTube and ChatGPT change their pages often. All page-specific code is in
[yt.js](src-tauri/src/scraper/yt.js) and [gpt.js](src-tauri/src/gpt/gpt.js).

Self-tests run one job, log the result and exit:

```powershell
$env:YTV_SELFTEST = "feed"     # or "status"
npm run tauri dev
Remove-Item Env:YTV_SELFTEST
```

## Adding a feature

- New backend call: add it to `commands.rs`, register it in `lib.rs`, wrap it in `src/lib/api.ts`.
- Database change: add a `version < 2` migration step in `db.rs`; do not edit `SCHEMA_V1`.
- New site to automate: add a `Site` variant in `webjob.rs`, an injected script, and its URL in
  `capabilities/scrapers.json`.

## Tests

```powershell
cargo test --manifest-path src-tauri/Cargo.toml
npm run check
```

## Caveat

Automating YouTube and ChatGPT violates their terms of service and can get accounts limited. Use for personal use at
your own risk.
