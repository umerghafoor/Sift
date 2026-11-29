// Injected into the hidden youtube.com window. Collects feed videos from the
// initial page data plus intercepted "browse" continuation responses.
(() => {
  if (window.top !== window || window.__ytvInstalled) return;
  window.__ytvInstalled = true;

  const invoke = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const DURATION = /^\d{1,2}(?::\d{2}){1,2}$/;
  const videos = new Map();

  const text = (o) => {
    if (!o) return "";
    if (typeof o === "string") return o;
    if (o.simpleText) return o.simpleText;
    if (o.content) return o.content;
    if (Array.isArray(o.runs)) return o.runs.map((r) => r.text).join("");
    return "";
  };

  const toSecs = (s) => s.split(":").map(Number).reduce((a, b) => a * 60 + b, 0);

  const add = (v) => {
    if (!v || !v.id || !v.title || videos.has(v.id)) return;
    v.durationSecs = DURATION.test(v.durationText) ? toSecs(v.durationText) : 0;
    v.thumbnail = `https://i.ytimg.com/vi/${v.id}/hq720.jpg`;
    videos.set(v.id, v);
  };

  const fromRenderer = (r) => ({
    id: r.videoId,
    title: text(r.title),
    channel: text(r.longBylineText || r.ownerText || r.shortBylineText),
    durationText: text(r.lengthText),
    views: text(r.viewCountText || r.shortViewCountText),
    published: text(r.publishedTimeText),
    description: text(r.descriptionSnippet) || text(r.detailedMetadataSnippets?.[0]?.snippetText),
  });

  const fromLockup = (l) => {
    const meta = l.metadata?.lockupMetadataViewModel;
    const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows || [];
    const part = (row, i) => text(rows[row]?.metadataParts?.[i]?.text);
    const dur = JSON.stringify(l.contentImage || {}).match(/"(?:text|content)":"(\d{1,2}(?::\d{2}){1,2})"/);
    return {
      id: l.contentId,
      title: text(meta?.title),
      channel: part(0, 0),
      durationText: dur ? dur[1] : "",
      views: part(1, 0),
      published: part(1, 1),
      description: "",
    };
  };

  // Watch later and other playlists.
  const fromPlaylist = (r) => {
    const info = text(r.videoInfo).split("•").map((x) => x.trim());
    return {
      id: r.videoId,
      title: text(r.title),
      channel: text(r.shortBylineText),
      durationText: text(r.lengthText),
      views: info[0] || "",
      published: info[1] || "",
      description: "",
    };
  };

  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const n of node) walk(n);
      return;
    }
    const renderer = node.videoRenderer || node.gridVideoRenderer;
    if (renderer) {
      add(fromRenderer(renderer));
      return;
    }
    if (node.playlistVideoRenderer) {
      add(fromPlaylist(node.playlistVideoRenderer));
      return;
    }
    if (node.lockupViewModel) {
      if (node.lockupViewModel.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") {
        add(fromLockup(node.lockupViewModel));
      }
      return;
    }
    for (const k in node) walk(node[k]);
  };

  // Topic chips on Home ("All", "Podcasts", ...).
  const CHIP_EL = "yt-chip-cloud-chip-renderer, chip-view-model, chip-shape";
  const chipEls = () => [...document.querySelectorAll(CHIP_EL)].filter((el) => !el.parentElement.closest(CHIP_EL));
  const collectChips = () => {
    const names = [];
    const seen = (t) => t && t.length < 40 && !names.includes(t) && names.push(t);
    const find = (node) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.forEach(find);
      if (node.chipCloudChipRenderer) return seen(text(node.chipCloudChipRenderer.text).trim());
      if (node.chipViewModel) return seen(text(node.chipViewModel.text).trim());
      for (const k in node) find(node[k]);
    };
    find(window.ytInitialData);
    if (!names.length) for (const el of chipEls()) seen((el.innerText || "").trim());
    return names.filter((n) => n.toLowerCase() !== "all");
  };

  // Scroll to load more, collecting what the page fetches.
  const gather = async (jobId, max) => {
    let stagnant = 0;
    let last = -1;
    for (let i = 0; i < 40 && videos.size < max && stagnant < 4; i++) {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(1300);
      if (videos.size === last) stagnant++;
      else {
        stagnant = 0;
        last = videos.size;
      }
      progress(jobId, `collected ${videos.size} videos`);
    }
    if (videos.size === 0) domFallback();
    window.scrollTo(0, 0);
    return [...videos.values()].slice(0, max);
  };

  const domFallback = () => {
    for (const a of document.querySelectorAll('a[href*="/watch?v="]')) {
      const id = new URL(a.href, location.origin).searchParams.get("v");
      const title = (a.getAttribute("title") || a.getAttribute("aria-label") || a.textContent || "").trim();
      if (id && title.length > 3) add({ id, title, channel: "", durationText: "", views: "", published: "", description: "" });
    }
  };


  let transcriptJson = null;

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
      if (url.includes("/youtubei/v1/browse") || url.includes("/youtubei/v1/search")) {
        res.clone().json().then(walk).catch(() => {});
      } else if (url.includes("/youtubei/v1/get_transcript")) {
        res.clone().json().then((j) => (transcriptJson = j)).catch(() => {});
      }
    } catch (_) {}
    return res;
  };


  const waitFor = async (fn, ms) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(200);
    }
  };

  // First value stored under `key` anywhere inside a JSON tree.
  const findKey = (root, key) => {
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;
      if (key in node) return node[key];
      for (const k in node) stack.push(node[k]);
    }
    return undefined;
  };

  const toSeconds = (ts) =>
    String(ts)
      .trim()
      .split(":")
      .map(Number)
      .reduce((a, b) => a * 60 + b, 0);

  // Timed lines from the watch page's transcript panel. Opening the page's own
  // panel makes YouTube's code request the transcript with whatever auth it
  // needs; we read the response it gets (or the rendered rows as a fallback).
  const fetchTranscript = async () => {
    if (!findKey(window.ytInitialData, "getTranscriptEndpoint")) return [];
    transcriptJson = null;
    const panel = await waitFor(
      () =>
        document.querySelector(
          'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]'
        ),
      8000
    );
    if (panel) panel.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
    const btn = document.querySelector("ytd-video-description-transcript-section-renderer button");
    if (btn) btn.click();

    const rows = () => document.querySelectorAll("ytd-transcript-segment-renderer");
    await waitFor(() => transcriptJson || rows().length > 0, 12000);

    if (transcriptJson) {
      const segs = findKey(transcriptJson, "initialSegments") || [];
      const cues = segs
        .map((x) => x.transcriptSegmentRenderer)
        .filter(Boolean)
        .map((t) => ({
          start: Number(t.startMs) / 1000,
          end: Number(t.endMs) / 1000,
          text: text(t.snippet).replace(/\s+/g, " ").trim(),
        }))
        .filter((c) => c.text);
      if (cues.length) return cues;
    }

    const list = Array.from(rows()).map((r) => ({
      start: toSeconds(r.querySelector(".segment-timestamp")?.textContent || "0"),
      text: (r.querySelector(".segment-text")?.textContent || "").replace(/\s+/g, " ").trim(),
    }));
    return list
      .map((c, i) => ({ ...c, end: list[i + 1] ? list[i + 1].start : c.start + 5 }))
      .filter((c) => c.text);
  };

  const loggedIn = () => {
    try {
      return !!window.ytcfg?.get?.("LOGGED_IN");
    } catch (_) {
      return false;
    }
  };

  const report = (jobId, ok, data) => invoke("bridge_report", { jobId, ok, data });
  const progress = (jobId, message) => invoke("bridge_progress", { jobId, message }).catch(() => {});

  // This hidden window only reads data: never let a watch page make sound.
  document.addEventListener(
    "play",
    (e) => {
      const v = e.target;
      if (v instanceof HTMLMediaElement) {
        v.muted = true;
        v.pause();
      }
    },
    true
  );

  window.addEventListener("load", () => setTimeout(() => invoke("bridge_ready"), 800));

  window.__ytvRun = async (jobId, p) => {
    try {
      if (p.kind === "status") {
        return report(jobId, true, { loggedIn: loggedIn(), detail: location.href });
      }

      if (p.kind === "watchLater") {
        // Same request YouTube's own "Save → Watch later" makes, signed with
        // the logged-in session (SAPISIDHASH), from this youtube.com page.
        const cfg = (k) => window.ytcfg && window.ytcfg.get && window.ytcfg.get(k);
        await waitFor(() => cfg("INNERTUBE_CONTEXT"), 10000);
        const m = document.cookie.match(/(?:^|;\s*)(?:SAPISID|__Secure-3PAPISID)=([^;]+)/);
        if (!m) throw new Error("log in to YouTube (Accounts) to use Watch later");
        const ts = Math.floor(Date.now() / 1000);
        const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(`${ts} ${m[1]} https://www.youtube.com`));
        const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
        const action = p.add
          ? { addedVideoId: p.id, action: "ACTION_ADD_VIDEO" }
          : { removedVideoId: p.id, action: "ACTION_REMOVE_VIDEO_BY_VIDEO_ID" };
        const res = await origFetch("/youtubei/v1/browse/edit_playlist?prettyPrint=false", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            Authorization: `SAPISIDHASH ${ts}_${hex}`,
            "X-Origin": "https://www.youtube.com",
            "X-Goog-AuthUser": String(cfg("SESSION_INDEX") || 0),
          },
          body: JSON.stringify({ context: cfg("INNERTUBE_CONTEXT"), playlistId: "WL", actions: [action] }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || (j.status && j.status !== "STATUS_SUCCEEDED")) {
          throw new Error(`YouTube refused (${res.status} ${j.status || (j.error && j.error.message) || ""})`);
        }
        return report(jobId, true, { ok: true });
      }

      if (p.kind === "details") {
        // Runs on the video's watch page (Rust navigates there first).
        const mp = await waitFor(() => {
          const m = document.querySelector("#movie_player");
          return m && m.getPlayerResponse && m.getPlayerResponse() ? m : null;
        }, 20000);
        if (mp && mp.mute) mp.mute();
        const pr = (mp && mp.getPlayerResponse()) || window.ytInitialPlayerResponse;
        if (!pr) throw new Error("video details not found");
        const d = pr.videoDetails || {};
        const mf = (pr.microformat && pr.microformat.playerMicroformatRenderer) || {};

        try {
          if (mp && mp.pauseVideo) mp.pauseVideo();
        } catch (_) {}

        let captions = [];
        let captionLang = "";
        try {
          for (let i = 0; i < 25 && !window.ytInitialData; i++) await sleep(200);
          captions = await fetchTranscript();
          if (captions.length) captionLang = "Transcript";
        } catch (_) {
          captions = [];
        }

        return report(jobId, true, {
          description: d.shortDescription || "",
          channel: d.author || "",
          views: d.viewCount ? Number(d.viewCount).toLocaleString() + " views" : "",
          published: (mf.publishDate || "").slice(0, 10),
          captions,
          captionLang,
        });
      }

      const max = p.maxItems || 60;
      for (let i = 0; i < 50 && !window.ytInitialData; i++) await sleep(200);

      if (p.kind === "chips") {
        await waitFor(() => collectChips().length, 8000);
        return report(jobId, true, { videos: [], loggedIn: loggedIn(), chips: collectChips() });
      }

      if (p.kind === "chip") {
        // Home filtered by one topic chip: click it like a person would.
        const want = String(p.chip).trim().toLowerCase();
        // Innermost element whose text is exactly the chip name, near the top of the page.
        const findChip = () => {
          const hits = [...document.querySelectorAll("ytd-feed-filter-chip-bar-renderer *, #chips *, chip-bar-view-model *, [role=tab]")].filter(
            (el) => (el.textContent || "").trim().toLowerCase() === want && el.getBoundingClientRect().top < 400
          );
          const inner = hits.filter((h) => !hits.some((o) => o !== h && h.contains(o)));
          const el = inner[0];
          return el ? el.closest("button, [role=tab], a, yt-chip-cloud-chip-renderer, chip-view-model") || el : null;
        };
        const el = await waitFor(findChip, 10000);
        // YouTube reshuffles its topics on every load; say so and let Rust fall back to search.
        if (!el) return report(jobId, true, { videos: [], loggedIn: loggedIn(), chips: collectChips(), missing: true });
        window.scrollTo(0, 0);
        videos.clear();
        el.click();
        await sleep(2500);
        const list = await gather(jobId, max);
        return report(jobId, true, { videos: list, loggedIn: loggedIn(), chips: collectChips() });
      }

      videos.clear();
      walk(window.ytInitialData);
      const chips = location.pathname === "/" ? collectChips() : [];
      const list = await gather(jobId, max);
      report(jobId, true, { videos: list, loggedIn: loggedIn(), chips });
    } catch (e) {
      report(jobId, false, String((e && e.message) || e));
    }
  };
})();
