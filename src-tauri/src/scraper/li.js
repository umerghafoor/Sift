// Injected into the hidden linkedin.com window. Reads posts from the
// logged-in feed (all post types; promoted posts are skipped).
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

  const loggedIn = () =>
    !/\/(login|authwall|checkpoint|uas\/login)/.test(location.pathname) &&
    !!document.querySelector("#global-nav, .global-nav, [data-test-global-nav]");

  // First matching element's visible text.
  const pick = (root, selectors) => {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      const t = el && (el.innerText || el.textContent || "").trim();
      if (t) return t;
    }
    return "";
  };

  const clean = (t) => t.replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n").trim();

  const parse = (node) => {
    const urn = node.getAttribute("data-urn") || node.getAttribute("data-id") || "";
    if (!urn.startsWith("urn:li:activity:")) return null;

    const sub = pick(node, [
      '.update-components-actor__sub-description span[aria-hidden="true"]',
      ".update-components-actor__sub-description",
    ]);
    if (/promoted/i.test(sub)) return null;

    const author = pick(node, [
      '.update-components-actor__title span[aria-hidden="true"]',
      '.update-components-actor__name span[aria-hidden="true"]',
      ".update-components-actor__title",
      ".update-components-actor__name",
    ]).split("\n")[0];
    const headline = pick(node, [
      '.update-components-actor__description span[aria-hidden="true"]',
      ".update-components-actor__description",
    ]);
    const avatarEl = node.querySelector(
      ".update-components-actor__avatar img, .update-components-actor__image img, .update-components-actor img"
    );
    const text = clean(
      pick(node, [
        ".update-components-text",
        ".feed-shared-update-v2__description",
        ".feed-shared-inline-show-more-text",
        ".feed-shared-text",
      ]).replace(/…\s*(see )?more\s*$/i, "")
    );

    const images = Array.from(
      node.querySelectorAll(
        ".update-components-image img, .feed-shared-image img, .update-components-article__image img, .update-components-article img"
      )
    )
      .map((i) => i.currentSrc || i.src)
      .filter((src) => /^https:/.test(src));

    const video = node.querySelector("video, .update-components-linkedin-video");
    const poster = (node.querySelector("video") && node.querySelector("video").poster) || "";
    const articleTitle = pick(node, [".update-components-article__title", ".update-components-article__meta"]);

    if (!author && !text && !images.length) return null;
    return {
      id: urn,
      author,
      headline,
      avatar: avatarEl && /^https:/.test(avatarEl.src) ? avatarEl.src : "",
      text: articleTitle && !text.includes(articleTitle) ? clean(text + "\n\n" + articleTitle) : text,
      images: [...new Set(images)].slice(0, 6),
      hasVideo: !!video,
      poster: /^https:/.test(poster) ? poster : "",
      link: "https://www.linkedin.com/feed/update/" + urn + "/",
      published: sub.split("•")[0].trim(),
    };
  };

  window.__ytvRun = async (jobId, p) => {
    try {
      if (p.kind === "status") {
        return report(jobId, true, { loggedIn: loggedIn(), detail: location.href });
      }

      if (!loggedIn()) return report(jobId, true, { posts: [], loggedIn: false });

      const max = p.maxItems || 40;
      const posts = new Map();
      const collect = () => {
        for (const node of document.querySelectorAll(
          '[data-urn^="urn:li:activity:"], [data-id^="urn:li:activity:"]'
        )) {
          const urn = node.getAttribute("data-urn") || node.getAttribute("data-id");
          if (posts.has(urn)) continue;
          const post = parse(node);
          if (post) posts.set(urn, post);
        }
      };

      for (let i = 0; i < 40 && !document.querySelector('[data-urn^="urn:li:activity:"], [data-id^="urn:li:activity:"]'); i++) {
        await sleep(250);
      }

      let stagnant = 0;
      let last = -1;
      for (let i = 0; i < 30 && posts.size < max && stagnant < 4; i++) {
        collect();
        window.scrollTo(0, document.documentElement.scrollHeight);
        await sleep(1500);
        if (posts.size === last) stagnant++;
        else {
          stagnant = 0;
          last = posts.size;
        }
        progress(jobId, `collected ${posts.size} posts`);
      }
      collect();
      window.scrollTo(0, 0);
      report(jobId, true, { posts: [...posts.values()].slice(0, max), loggedIn: true });
    } catch (e) {
      report(jobId, false, String((e && e.message) || e));
    }
  };
})();
