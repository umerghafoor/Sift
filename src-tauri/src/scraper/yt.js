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

  const domFallback = () => {
    for (const a of document.querySelectorAll('a[href*="/watch?v="]')) {
      const id = new URL(a.href, location.origin).searchParams.get("v");
      const title = (a.getAttribute("title") || a.getAttribute("aria-label") || a.textContent || "").trim();
      if (id && title.length > 3) add({ id, title, channel: "", durationText: "", views: "", published: "", description: "" });
    }
  };

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
      if (url.includes("/youtubei/v1/browse")) {
        res.clone().json().then(walk).catch(() => {});
      }
    } catch (_) {}
    return res;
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

  window.addEventListener("load", () => setTimeout(() => invoke("bridge_ready"), 800));

  // Pull the JSON object assigned to `name` out of a watch page's HTML.
  const extractObject = (html, name) => {
    const at = html.indexOf(name);
    if (at < 0) return null;
    const start = html.indexOf("{", at);
    let depth = 0;
    let inStr = false;
    for (let i = start; i < html.length; i++) {
      const c = html[i];
      if (inStr) {
        if (c === "\\") i++;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) return JSON.parse(html.slice(start, i + 1));
    }
    return null;
  };

  window.__ytvRun = async (jobId, p) => {
    try {
      if (p.kind === "status") {
        return report(jobId, true, { loggedIn: loggedIn(), detail: location.href });
      }

      if (p.kind === "details") {
        const res = await origFetch("/watch?v=" + encodeURIComponent(p.id), { credentials: "include" });
        const pr = extractObject(await res.text(), "ytInitialPlayerResponse =");
        if (!pr) throw new Error("video details not found");
        const d = pr.videoDetails || {};
        const mf = (pr.microformat && pr.microformat.playerMicroformatRenderer) || {};
        return report(jobId, true, {
          description: d.shortDescription || "",
          channel: d.author || "",
          views: d.viewCount ? Number(d.viewCount).toLocaleString() + " views" : "",
          published: (mf.publishDate || "").slice(0, 10),
        });
      }

      const max = p.maxItems || 60;
      for (let i = 0; i < 50 && !window.ytInitialData; i++) await sleep(200);
      videos.clear();
      walk(window.ytInitialData);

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
      const list = [...videos.values()].slice(0, max);
      window.scrollTo(0, 0);
      report(jobId, true, { videos: list, loggedIn: loggedIn() });
    } catch (e) {
      report(jobId, false, String((e && e.message) || e));
    }
  };
})();
