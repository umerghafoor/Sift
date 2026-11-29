// Injected into the hidden linkedin.com window. Reads posts from the
// logged-in feed (all post types; promoted posts are skipped).
//
// LinkedIn's markup uses scrambled class names, so this keys off its stable
// data-view-name labels: feed-full-update (a post), feed-actor (author),
// feed-actor-image, feed-commentary (text), feed-update-image (images).
(() => {
  if (window.top !== window || window.__ytvInstalled) return;
  window.__ytvInstalled = true;

  const invoke = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const report = (jobId, ok, data) => invoke("bridge_report", { jobId, ok, data });
  const progress = (jobId, message) => invoke("bridge_progress", { jobId, message }).catch(() => {});

  // This hidden window only reads data: never let a video make sound.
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

  window.addEventListener("load", () => setTimeout(() => invoke("bridge_ready"), 1200));

  const POST = '[data-view-name="feed-full-update"]';
  const view = (name) => `[data-view-name="${name}"]`;

  const loggedIn = () =>
    !/\/(login|authwall|checkpoint|uas\/login|signup)/.test(location.pathname) &&
    !!document.querySelector('[data-view-name^="navigation-"]');

  const lines = (el) =>
    (el ? el.innerText || "" : "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

  // Stable id from content (LinkedIn exposes no post id in the feed markup).
  const hashId = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return "li:" + (h >>> 0).toString(16);
  };

  // Largest candidate from an <img>'s srcset (feed images default to tiny ones).
  const bestSrc = (img) => {
    const set = (img.getAttribute("srcset") || "")
      .split(",")
      .map((s) => s.trim().split(/\s+/))
      .filter((p) => p[0])
      .map(([url, w]) => ({ url, w: parseInt(w, 10) || 0 }))
      .sort((a, b) => b.w - a.w);
    return (set[0] && set[0].url) || img.currentSrc || img.src || "";
  };

  const parse = (node) => {
    const head = (node.innerText || "").slice(0, 400);
    if (/\bPromoted\b/.test(head)) return null;

    const actor = node.querySelector(view("feed-actor"));
    const author = lines(actor)[0]?.split("•")[0].trim() || "";
    if (!author) return null;

    // Header block: name, headline, "1d • Follow".
    const all = lines(node);
    const at = all.findIndex((l) => l.startsWith(author));
    const after = at >= 0 ? all.slice(at + 1, at + 5) : [];
    const timeLine = after.find((l) => /^\d+\s*(s|m|h|d|w|mo|yr)\b/i.test(l)) || "";
    const headline = after.find((l) => l !== timeLine && !/^(follow|connect|•)/i.test(l) && !/^•/.test(l)) || "";
    const published = timeLine.split("•")[0].trim();

    // Post text: outermost commentary blocks (hashtags are nested inside).
    const commentaries = [...node.querySelectorAll(view("feed-commentary"))].filter(
      (c) => !c.parentElement || !c.parentElement.closest(view("feed-commentary"))
    );
    const text = commentaries
      .map((c) => (c.innerText || "").replace(/…\s*more\s*$/i, "").trim())
      .filter(Boolean)
      .join("\n\n")
      .replace(/\n{3,}/g, "\n\n");

    // Author picture: person photo or company/group logo (often lazy-loaded,
    // so check srcset too). Skip the viewer's own tiny avatar in the comment box.
    const isPic = (u) => /^https:/.test(u) && /(profile-displayphoto|company-logo|logo|profile-framedphoto)/.test(u);
    const avatarCandidates = [
      ...node.querySelectorAll(view("feed-actor-image") + " img"),
      ...[...node.querySelectorAll("img")].filter((i) => i.closest(view("feed-actor")) || i.closest(view("feed-actor-image"))),
      ...[...node.querySelectorAll("img")].filter((i) => !i.closest('[data-view-name="image"]') && !i.closest(view("feed-header-actor-image"))),
    ];
    const avatar = avatarCandidates.map(bestSrc).find(isPic) || "";
    const images = [...node.querySelectorAll(view("feed-update-image") + " img")]
      .map(bestSrc)
      .filter((u) => /^https:/.test(u));
    const posterImg = [...node.querySelectorAll("img")].find((i) => /videocover/.test(i.src));
    const hasVideo = !!node.querySelector("video") || !!posterImg;
    const profile = actor && actor.closest("a[href]") ? actor.closest("a[href]").href : "";
    const profileLink =
      profile || [...node.querySelectorAll('a[href*="/in/"], a[href*="/company/"]')].map((a) => a.href)[0] || "";

    if (!text && !images.length && !hasVideo) return null;
    return {
      id: hashId(author + "|" + text.slice(0, 200) + "|" + (images[0] || "")),
      author,
      headline,
      avatar,
      text,
      images: [...new Set(images)].slice(0, 6),
      hasVideo,
      poster: posterImg ? posterImg.src : "",
      link: profileLink || "https://www.linkedin.com/feed/",
      published,
    };
  };

  window.__ytvRun = async (jobId, p) => {
    try {
      if (p.kind === "status") {
        await sleep(1500);
        return report(jobId, true, { loggedIn: loggedIn(), detail: location.href });
      }

      for (let i = 0; i < 40 && !document.querySelector(POST); i++) await sleep(250);
      if (!loggedIn()) return report(jobId, true, { posts: [], loggedIn: false });

      const max = p.maxItems || 40;
      const posts = new Map();

      // Expand truncated post text ("… more") before reading it.
      const expandText = () => {
        for (const b of document.querySelectorAll(POST + " button")) {
          if (!b.__ytvClicked && /^…\s*more$/i.test((b.innerText || "").trim())) {
            b.__ytvClicked = true;
            b.click();
          }
        }
      };

      const collect = () => {
        for (const node of document.querySelectorAll(POST)) {
          if (node.__ytvSeen) continue;
          const post = parse(node);
          if (!post) {
            // Re-check later in case it was still rendering.
            if ((node.innerText || "").length > 200) node.__ytvSeen = true;
            continue;
          }
          // Pictures load lazily: re-read a post a few times until it has one.
          node.__ytvTries = (node.__ytvTries || 0) + 1;
          if (post.avatar || node.__ytvTries >= 4) node.__ytvSeen = true;
          const prev = posts.get(post.id);
          if (!prev || (!prev.avatar && post.avatar)) posts.set(post.id, post);
        }
      };

      // LinkedIn scrolls an inner panel, not the document.
      const scroller = () => {
        let el = document.querySelector(POST);
        while (el && el !== document.body) {
          const st = getComputedStyle(el);
          if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 10) return el;
          el = el.parentElement;
        }
        return document.scrollingElement || document.documentElement;
      };

      // The feed's own "Show more" button (outside any post) loads older posts.
      const loadMore = () => {
        const btn = [...document.querySelectorAll("button")].find(
          (b) => /^show more( feed updates)?$/i.test((b.innerText || "").trim()) && !b.closest(POST)
        );
        if (btn) btn.click();
        return !!btn;
      };

      let stagnant = 0;
      let last = -1;
      for (let i = 0; i < 40 && posts.size < max && stagnant < 8; i++) {
        expandText();
        await sleep(300);
        collect();
        const sc = scroller();
        sc.scrollTop = sc.scrollHeight;
        const lastPost = [...document.querySelectorAll(POST)].pop();
        if (lastPost) lastPost.scrollIntoView({ block: "end" });
        loadMore();
        await sleep(1600);
        if (posts.size === last) stagnant++;
        else {
          stagnant = 0;
          last = posts.size;
        }
        progress(jobId, `collected ${posts.size} posts (${document.querySelectorAll(POST).length} on page)`);
      }
      expandText();
      await sleep(300);
      collect();
      scroller().scrollTop = 0;
      report(jobId, true, { posts: [...posts.values()].slice(0, max), loggedIn: true });
    } catch (e) {
      report(jobId, false, String((e && e.message) || e));
    }
  };
})();
