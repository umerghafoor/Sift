# Touch YouTube Player: Plan

A Windows desktop app, written in Rust, that replaces the YouTube feed with a touch-first UI and an AI-filtered feed. It uses no official APIs: it works through a logged-in browser session and scraping.

## 1. Goals

- Embedded YouTube playback at normal YouTube size, with **my own controls** (big volume, big progress, big play/pause, seek).
- No YouTube sidebar or suggestions. My own suggestion system replaces them.
- Pull my full YouTube home feed, then filter it with ChatGPT using a prompt I set (e.g. "only educational, no clickbait, no politics").
- Designed for touch: large targets, swipe gestures, no hover-only UI.

## 2. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| App shell | **Tauri 2** (Rust) | Native Windows desktop app, uses WebView2, and has multi-webview support |
| Backend logic | Rust (tokio, serde, rusqlite) | Scraping orchestration, filtering pipeline, cache |
| UI | Web frontend in the main webview (Leptos or plain TS + Svelte) | Easiest way to build touch UI around the YouTube iframe |
| Player | YouTube **IFrame Player API** with `controls=0` | Lets me drive play/pause/seek/volume from my own buttons |
| Feed scraping | Hidden Tauri webview logged into youtube.com, injected JS reads `ytInitialData` / DOM | No API key, uses my own session |
| ChatGPT | Hidden Tauri webview logged into chatgpt.com, injected JS types the prompt and reads the reply | Uses my existing ChatGPT account, no API key |
| Storage | SQLite (feed cache, filter results, watch history, saved prompts) | Local only |

Rust owns the orchestration. The UI and the scraper scripts are web tech inside webviews.

## 3. Architecture

```
┌────────────────────────── Tauri app (Rust core) ──────────────────────────┐
│                                                                           │
│  UI webview (visible)            Scraper webviews (hidden, own sessions)  │
│  ├─ Feed grid (touch cards)      ├─ yt-scraper  → youtube.com (logged in) │
│  ├─ Player screen                └─ gpt-bridge  → chatgpt.com (logged in) │
│  │   ├─ YouTube iframe                                                    │
│  │   └─ My big controls overlay                                           │
│  └─ Prompt/filter settings                                                │
│                                                                           │
│  Rust: command bus, SQLite cache, filter pipeline, job scheduler          │
└───────────────────────────────────────────────────────────────────────────┘
```

### Feed and filter flow
1. **yt-scraper** loads the YouTube home feed and scrolls to collect N videos. Each one has an id, title, channel, duration, views, age, thumbnail and (optionally) description.
2. Rust dedupes the videos and stores them in SQLite.
3. Rust batches the videos (e.g. 30 per request) into one compact JSON message with my **filter prompt**.
4. **gpt-bridge** sends the message to ChatGPT. The system prompt forces strict JSON output: `[{id, keep: bool, score: 0-10, reason}]`.
5. Rust parses and validates the reply, retries on malformed output, and stores the result.
6. The UI shows only kept videos, sorted by score.

### Player flow
- Tap a card and the player screen opens with `https://www.youtube.com/embed/<id>?controls=0&modestbranding=1&playsinline=1&rel=0&enablejsapi=1`.
- My controls call the IFrame API: `playVideo`, `pauseVideo`, `seekTo`, `setVolume`, `getCurrentTime`, `getDuration`.
- The "up next" queue comes from my filtered list, not from YouTube.

## 4. UI Design (touch-first)

- **Player screen**
  - Video at standard YouTube proportions (16:9), top and centered.
  - Below it: a **huge progress bar** (at least 56px tall touch target, drag to seek) and a **huge volume slider** (vertical or horizontal, at least 56px).
  - Big play/pause, ±10s skip, next/prev from my queue.
  - Swipe left/right on the video to seek, swipe up/down at the edge for volume.
  - No tiny icons. Minimum target is 48px.
- **Feed screen**: large thumbnail cards in a scrollable grid. Pull down to refresh and re-filter.
- **Filter screen**: edit my prompt, test it, save presets (e.g. "Learning", "Chill", "News-free").
- **Dark theme** by default, with fonts big enough to read from arm's length.

## 5. Milestones

1. **M0 Skeleton**: Tauri 2 project, window opens, Rust to UI command bridge works.
2. **M1 Player**: embed a hardcoded video ID with `controls=0` and build the custom control overlay with big progress and volume bars.
3. **M2 Login and scraper**: hidden webview with a persistent profile, one-time login flow, scrape the home feed into SQLite.
4. **M3 Feed UI**: touch grid of scraped videos, tap to play, my own queue.
5. **M4 ChatGPT bridge**: hidden gpt-bridge webview, send a prompt, read the reply, parse JSON. Handle login, rate limits and "thinking" completion detection.
6. **M5 Filtering**: batch pipeline, prompt presets, caching so the same video is not re-judged.
7. **M6 Polish**: gestures, error states, offline cache of the last feed, installer (MSI via Tauri bundler).

## 6. Risks and Known Problems

- **Terms of service.** Scraping YouTube and automating the ChatGPT web UI both violate their terms. Accounts could be rate-limited or banned. This is acceptable for personal use, but it is a real risk. Use a throwaway or secondary account if that matters.
- **Fragility.** Both sites change their DOM often. Keep every selector and extraction script in one small, replaceable module per site, and add a "scraper health" indicator in the UI.
- **Ads.** The embed will still show ads in many cases, and ad-blocking is not part of this plan. My controls only drive playback. Ads in the iframe may need to play through, and my progress bar must handle ad state.
- **Embedding restrictions.** Some videos disallow embedding (error 101/150). The fallback is to skip them or open them in the scraper webview.
- **Logged-in embeds.** The embed player may not share my YouTube login, which affects the ads, age-gated videos and watch history. To be tested in M1.
- **ChatGPT latency and limits.** A batch takes seconds to tens of seconds, and message caps apply. Mitigation: batch large, cache verdicts and filter in the background.
- **Output reliability.** The reply must be strict JSON. Use a firm system prompt, validate, and retry once on failure.

## 7. Open Questions

1. **Screen**: what is the touch device (resolution, size, Windows tablet or touch monitor)? This drives the control sizes.
2. **Frontend language**: pure Rust UI (Leptos) or plain TypeScript for the UI layer? Recommendation: TypeScript with Svelte, because the iframe and gesture work are much easier there. Rust stays for everything else.
3. **Feed scope**: home feed only, or also subscriptions and Shorts?
4. **Filter style**: hard filter (hide) or soft (rank and dim)? Recommendation: hide, with a "show filtered out" toggle.
5. **Watch history**: should plays be kept locally only, or should the app also try to register them on YouTube?
6. **Playback quality**: any default, such as 1080p?

## 8. First Step

Start with M0 and M1 to confirm that the embed plus custom controls feels right. M2 and M4 carry the most risk, so prove both scrapers with throwaway scripts before building UI around them.
