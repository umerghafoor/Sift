<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import { isFiltered, SOURCES, store } from "../lib/store.svelte";
  import Icon from "./Icon.svelte";
  import PostCard from "./PostCard.svelte";
  import TopBar from "./TopBar.svelte";
  import { clock } from "../lib/clock.svelte";
  import { pop, scratch, scratchOff } from "../lib/sound";
  import VideoCard from "./VideoCard.svelte";

  const TRIGGER = 60;

  let scroller: HTMLElement;
  let grid: HTMLElement | undefined = $state();
  let stretch = $state(0);
  let springing = $state(false);

  let touching = false;
  let edgeY: number | null = null;
  let edge: "top" | "bottom" | null = null;
  let lastTop = 0;
  let lastTime = 0;
  let velocity = 0;
  let bounceTimer: ReturnType<typeof setTimeout> | undefined;

  const busy = $derived(!!store.busy);
  const pull = $derived(Math.max(0, stretch));
  const armed = $derived(pull >= TRIGGER);
  // Android-style pull indicator: a ring that fills as you pull, then spins.
  const RING = 81.7; // circumference of r=13
  const progress = $derived(Math.min(1, pull / TRIGGER));
  const indicatorY = $derived(busy ? 24 : pull * 0.85 - 44);
  const indicatorScale = $derived(busy ? 1 : 0.55 + 0.45 * progress);
  const arcOffset = $derived(busy ? RING * 0.28 : RING * (1 - progress * 0.82));

  // Lazy rows: each row trails the scroll by an amount that grows with its
  // distance from the finger, then glides back (no overshoot), so the list looks pulled.
  interface Row {
    els: HTMLElement[];
    imgs: HTMLElement[];
    center: number;
    x: number;
    shift: number;
  }
  let rows: Row[] = [];
  // Column edges, used to place static rounded "corner caps" at the viewport
  // edges so cut-off cards look rounded without any per-frame repaint.
  let cols = $state<{ left: number; width: number }[]>([]);
  const CAP = 14; // matches --radius on thumbnails
  let resizing = $state(false);
  let wrapW = $state(0);
  // Grid: minmax(300px, 1fr) columns, 20px gap, 12px right padding.
  const columns = $derived(Math.max(1, Math.floor((wrapW - 12 + 20) / (300 + 20))));
  const entries = $derived(store.entriesFor(columns));
  const colW = $derived(Math.max(200, (wrapW - 12 - (columns - 1) * 20) / columns));
  let wrapH = $state(0);
  // 0 at the top of the list, 1 once scrolled a little: shrinks the clock.
  let collapse = $state(0);

  // Transparency mask with rounded notches at each column's top and bottom
  // corners, so cards cut off by the viewport edge look rounded on any
  // background (gradient, blobs). Static: it never changes while scrolling.
  const mask = $derived.by(() => {
    if (resizing || !cols.length || !wrapW || !wrapH) return "none";
    const R = CAP;
    const W = wrapW;
    const H = wrapH;
    let d = `M0 0H${W}V${H}H0Z`;
    for (const { left: L, width: w } of cols) {
      const r = L + w;
      d +=
        `M${L} 0H${L + R}A${R} ${R} 0 0 0 ${L} ${R}Z` +
        `M${r} 0V${R}A${R} ${R} 0 0 0 ${r - R} 0Z` +
        `M${L} ${H}V${H - R}A${R} ${R} 0 0 0 ${L + R} ${H}Z` +
        `M${r} ${H}H${r - R}A${R} ${R} 0 0 0 ${r} ${H - R}Z`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path fill="#fff" fill-rule="evenodd" d="${d}"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  });
  let fingerY: number | null = null;
  let prevTop = 0;
  let frame = 0;
  let lastFrame = 0;
  let viewTop = 0;
  let viewH = 1;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function buildRows() {
    for (const r of rows) {
      for (const el of r.els) el.style.translate = "";
      for (const img of r.imgs) img.style.translate = "";
    }
    rows = [];
    if (!grid) {
      cols = [];
      return;
    }
    const byTop = new Map<number, HTMLElement[]>();
    for (const el of Array.from(grid.children) as HTMLElement[]) {
      const list = byTop.get(el.offsetTop) ?? [];
      list.push(el);
      byTop.set(el.offsetTop, list);
    }
    for (const [top, els] of byTop) {
      rows.push({
        els,
        imgs: els.map((el) => el.querySelector<HTMLElement>(".thumb img")).filter((i): i is HTMLElement => !!i),
        center: top + els[0].offsetHeight / 2,
        x: 0,
        shift: 0,
      });
    }
    centerThumbs();
    // Column edges from the fullest row (the first may be a label or a post row).
    const first = rows.reduce<HTMLElement[]>((a, r) => (r.els.length > a.length ? r.els : a), []);
    cols = first.map((el) => ({ left: el.offsetLeft, width: el.offsetWidth }));
  }

  function animateRows(now: number) {
    const dt = lastFrame ? Math.min(64, now - lastFrame) : 16.7;
    lastFrame = now;
    const decay = Math.pow(0.8, dt / 16.7);
    const top = scroller.scrollTop - (grid?.offsetTop ?? 0);
    let moving = false;
    for (const r of rows) {
      if (!r.x) continue;
      r.x *= decay;
      if (Math.abs(r.x) < 0.3) r.x = 0;
      else moving = true;
      // Only rows near the viewport are painted; others just reset.
      const near = r.center > top - viewH && r.center < top + 2 * viewH;
      const t = r.x && near ? `0 ${r.x.toFixed(1)}px` : "";
      for (const el of r.els) if (el.style.translate !== t) el.style.translate = t;
    }
    centerThumbs();
    frame = moving ? requestAnimationFrame(animateRows) : 0;
    if (!frame) lastFrame = 0;
  }

  function pullRows(delta: number) {
    if (reduceMotion || !rows.length || !delta) return;
    const h = viewH;
    const top = scroller.scrollTop - grid!.offsetTop;
    const anchor = fingerY !== null ? fingerY - viewTop + top : top + (delta > 0 ? 0 : h);
    for (const r of rows) {
      if (r.center < top - h || r.center > top + 2 * h) continue;
      const lag = Math.min(0.4, (Math.abs(r.center - anchor) / h) * 0.35);
      r.x = Math.max(-40, Math.min(40, r.x + delta * lag));
    }
    if (!frame) frame = requestAnimationFrame(animateRows);
  }

  $effect(() => {
    void entries;
    void grid;
    tick().then(buildRows);
  });

  // A "pop" the moment a pull is far enough to refresh.
  let wasArmed = false;
  $effect(() => {
    if (armed && !wasArmed && !busy) pop();
    wasArmed = armed;
  });

  // After a refresh or search, show the newest items.
  let lastSeq = store.syncSeq;
  $effect(() => {
    const seq = store.syncSeq;
    if (seq === lastSeq) return;
    lastSeq = seq;
    scroller?.scrollTo({ top: 0, behavior: "smooth" });
  });

  onMount(() => {
    const measure = () => {
      viewTop = scroller.getBoundingClientRect().top;
      viewH = scroller.clientHeight || 1;
      wrapW = scroller.offsetWidth;
      wrapH = scroller.offsetHeight;
    };
    measure();
    // Rebuild rows once the resize settles, not on every animation frame.
    let settle: ReturnType<typeof setTimeout> | undefined;
    let first = true;
    const ro = new ResizeObserver(() => {
      measure();
      if (first) {
        first = false;
        return;
      }
      resizing = true;
      clearTimeout(settle);
      settle = setTimeout(() => {
        buildRows();
        resizing = false;
      }, 120);
    });
    ro.observe(scroller);
    // Non-passive, so a pull at the top can stop the browser from also
    // trying to scroll (which made the pull stutter or get cancelled).
    const opts = { passive: false } as const;
    scroller.addEventListener("touchstart", onTouchStart, { passive: true });
    scroller.addEventListener("touchmove", onTouchMove, opts);
    scroller.addEventListener("touchend", onTouchEnd);
    scroller.addEventListener("touchcancel", onTouchEnd);
    scroller.addEventListener("wheel", onWheel, opts);
    return () => {
      clearTimeout(settle);
      clearTimeout(wheelTimer);
      clearTimeout(wheelIdle);
      ro.disconnect();
      scroller.removeEventListener("touchstart", onTouchStart);
      scroller.removeEventListener("touchmove", onTouchMove);
      scroller.removeEventListener("touchend", onTouchEnd);
      scroller.removeEventListener("touchcancel", onTouchEnd);
      scroller.removeEventListener("wheel", onWheel);
    };
  });

  // Rubber band: resistance grows the further you pull (iOS-style curve).
  function rubber(d: number): number {
    const h = viewH * 0.45;
    return h * (1 - 1 / ((d * 0.55) / h + 1));
  }

  const atTop = () => scroller.scrollTop <= 0;
  const atBottom = () => scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;

  function release() {
    springing = true;
    stretch = 0;
  }

  function onTouchStart(e: TouchEvent) {
    touching = true;
    springing = false;
    clearTimeout(bounceTimer);
    edge = null;
    edgeY = e.touches[0].clientY;
    fingerY = edgeY;
  }

  function onTouchMove(e: TouchEvent) {
    const y = e.touches[0].clientY;
    // Sound follows the finger only (not the momentum glide after lifting).
    if (fingerY !== null && Math.abs(y - fingerY) > 0.5) scratch(Math.abs(y - fingerY));
    fingerY = y;
    if (!edge) {
      // Measure from where the finger was, so the first movement counts.
      if (atTop() && y > edgeY!) edge = "top";
      else if (atBottom() && y < edgeY!) edge = "bottom";
      else {
        edgeY = y;
        return;
      }
    }
    const d = edge === "top" ? y - edgeY! : edgeY! - y;
    if (d <= 0) {
      stretch = 0;
      edge = null;
      edgeY = y;
      return;
    }
    // We own this gesture now: keep the browser from scrolling/cancelling it.
    if (e.cancelable) e.preventDefault();
    stretch = edge === "top" ? rubber(d) : -rubber(d);
  }

  // Mouse wheel / touchpad: scrolling up past the top pulls too.
  let wheelPull = 0;
  let wheelTimer: ReturnType<typeof setTimeout> | undefined;
  // A wheel gesture that started while scrolled down (fling momentum hitting
  // the top) must not turn into a pull; wait for a pause first.
  let wheelBlocked = false;
  let wheelIdle: ReturnType<typeof setTimeout> | undefined;
  function onWheel(e: WheelEvent) {
    if (touching) return;
    scratch(Math.abs(e.deltaY));
    clearTimeout(wheelIdle);
    wheelIdle = setTimeout(() => (wheelBlocked = false), 250);
    if (!atTop() && !wheelPull) wheelBlocked = true;
    if (wheelBlocked) return;
    if (e.deltaY >= 0 || !atTop()) {
      if (wheelPull) {
        wheelPull = 0;
        release();
      }
      return;
    }
    e.preventDefault();
    springing = false;
    edge = "top";
    wheelPull += -e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.5;
    stretch = rubber(wheelPull);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => {
      if (armed && !busy) void store.sync();
      wheelPull = 0;
      edge = null;
      release();
    }, 180);
  }

  function onTouchEnd() {
    scratchOff();
    touching = false;
    fingerY = null;
    if (edge === "top" && armed && !busy) void store.sync();
    edge = null;
    release();
  }

  // A fast fling that hits an edge gets a small bounce.
  // A thumbnail cut by the top/bottom edge slides its image by half the hidden
  // amount, so the visible slice shows the middle of the picture.
  let centerQueued = 0;

  function centerThumbs() {
    if (!grid) return;
    // Measure live positions (cached layout goes stale when titles wrap etc.).
    // Only rows roughly near the viewport are read; all reads happen before
    // any writes so this never forces repeated layout.
    const view = scroller.getBoundingClientRect();
    const approxTop = scroller.scrollTop - grid.offsetTop;
    const updates: [Row, number][] = [];
    for (const r of rows) {
      const near = r.center > approxTop - view.height && r.center < approxTop + 2 * view.height;
      let shift = 0;
      if (near) {
        const thumb = r.els.map((el) => el.querySelector<HTMLElement>(".thumb")).find(Boolean);
        if (thumb) {
          const b = thumb.getBoundingClientRect();
          if (b.bottom > view.top && b.top < view.bottom) {
            const cutTop = Math.max(0, view.top - b.top);
            const cutBottom = Math.max(0, b.bottom - view.bottom);
            shift = Math.round((cutTop - cutBottom) / 2);
          }
        }
      }
      if (shift !== r.shift) updates.push([r, shift]);
    }
    for (const [r, shift] of updates) {
      r.shift = shift;
      const t = shift ? `0 ${shift}px` : "";
      for (const img of r.imgs) img.style.translate = t;
    }
  }

  function queueCenter() {
    if (frame || centerQueued) return;
    centerQueued = requestAnimationFrame(() => {
      centerQueued = 0;
      centerThumbs();
    });
  }

  function onScroll() {
    queueCenter();
    const now = performance.now();
    const top = scroller.scrollTop;
    const c = Math.min(1, Math.max(0, (top - 40) / 120));
    if (c !== collapse && (Math.abs(c - collapse) > 0.02 || c === 0 || c === 1)) collapse = c;
    pullRows(top - prevTop);
    prevTop = top;
    const dt = now - lastTime;
    if (dt > 0 && dt < 100) velocity = (top - lastTop) / dt;
    lastTop = top;
    lastTime = now;
    if (touching || Math.abs(velocity) < 0.6) return;
    const hitTop = top <= 0 && velocity < 0;
    const hitBottom = atBottom() && velocity > 0;
    if (!hitTop && !hitBottom) return;
    const amount = Math.min(70, Math.abs(velocity) * 28);
    velocity = 0;
    springing = false;
    stretch = hitTop ? amount : -amount;
    clearTimeout(bounceTimer);
    bounceTimer = setTimeout(release, 90);
  }

  onDestroy(() => {
    clearTimeout(bounceTimer);
    cancelAnimationFrame(frame);
    cancelAnimationFrame(centerQueued);
  });
</script>

<div class="col">
<TopBar {collapse} />
{#if !store.results && store.source === "subscriptions" && store.channels.length > 1}
  <!-- Channel filter. data-noswipe: sideways scrolling here must not resize the bar. -->
  <div class="chips" data-noswipe>
    <button class:on={store.channel === null} onclick={() => (store.channel = null)}>
      All <span class="n">{store.items.length}</span>
    </button>
    {#each store.channels as c (c.name)}
      <button class:on={store.channel === c.name} onclick={() => (store.channel = store.channel === c.name ? null : c.name)}>
        {c.name} <span class="n">{c.count}</span>
      </button>
    {/each}
  </div>
{/if}
<div class="wrap" style="mask-image: {mask}; -webkit-mask-image: {mask}">
  {#if pull > 2 || busy || springing}
    <div
      class="indicator"
      class:armed
      class:busy
      class:springing
      style="transform: translate(-50%, {indicatorY}px) scale({indicatorScale}); opacity: {busy
        ? 1
        : Math.min(1, pull / 28)}"
    >
      <svg class="ring" viewBox="0 0 40 40" style="transform: rotate({busy ? 0 : pull * 2.6 - 90}deg)">
        <circle class="track" cx="20" cy="20" r="13" />
        <circle class="arc" cx="20" cy="20" r="13" style="stroke-dashoffset: {arcOffset}" />
      </svg>
    </div>
  {/if}

  <section
    class="feed"
    role="feed"
    aria-busy={busy}
    bind:this={scroller}
    onscroll={onScroll}
  >
    <div class="content" class:springing style="transform: translateY({stretch}px)">
      <!-- Huge clock at the top of the list; scrolls away with it. -->
      <div class="hero" aria-label="Time">
        <span class="hero-time">{clock.time}</span>
        <span class="hero-date">{clock.date}</span>
      </div>
      {#if entries.length === 0}
        <div class="empty">
          {#if store.busy === "scraping"}
            <Icon name={SOURCES.find((s) => s.id === store.source)?.icon ?? "home"} size={64} />
            <p>Loading {SOURCES.find((s) => s.id === store.source)?.label}...</p>
          {:else if store.busy === "searching"}
            <Icon name="search" size={64} />
            <p>Searching YouTube...</p>
          {:else if store.results || store.query.trim()}
            <Icon name="search" size={64} />
            <p>No matches</p>
          {:else if store.stats.total === 0 && !isFiltered(store.source)}
            <Icon name={SOURCES.find((s) => s.id === store.source)?.icon ?? "home"} size={64} />
            <p>Nothing here. Pull down or tap <Icon name="sync" size={20} /> to refresh</p>
          {:else if store.stats.total === 0}
            <Icon name="sync" size={64} />
            <p>Log in under <Icon name="menu" size={20} /> → Accounts, then pull down or tap <Icon name="sync" size={20} /></p>
          {:else}
            <Icon name="filter" size={64} />
            <p>Nothing passed yet. Tap <Icon name="sparkle" size={20} /> or <Icon name="list" size={20} /></p>
          {/if}
        </div>
      {:else}
        <div class="grid" bind:this={grid} style="--col-w: {colW}px">
          {#each entries as entry, i (entry.kind === "video" ? entry.item.id : entry.kind === "post" ? entry.post.id : "label:" + entry.text)}
            {#if entry.kind === "label"}
              <div class="row-label"><Icon name={entry.icon} size={26} /><span>{entry.text}</span></div>
            {:else if entry.kind === "video"}
              <VideoCard item={entry.item} index={i} rowStart={entry.rowStart} onopen={(it) => store.open(it)} />
            {:else}
              <PostCard
                post={entry.post}
                index={i}
                wide={columns >= 2}
                rowStart={entry.rowStart}
                onopen={(p) => store.openPost(p)}
              />
            {/if}
          {/each}
        </div>
      {/if}
    </div>
  </section>
</div>
</div>

<style>
  /* Rounded viewport: cards cut off at the edges get rounded corners too. */
  .col {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  .chips {
    flex: none;
    display: flex;
    gap: 10px;
    overflow-x: auto;
    touch-action: pan-x;
    overscroll-behavior-x: contain;
    padding: 12px 12px 0;
  }
  .chips button {
    flex: none;
    min-height: 48px;
    padding: 0 18px;
    font-size: 15px;
    white-space: nowrap;
  }
  .chips .n {
    margin-left: 6px;
    font-size: 12px;
    opacity: 0.7;
  }
  .wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    margin: 12px 0 12px 12px;
    overflow: hidden;
    border-radius: var(--radius);
    mask-size: 100% 100%;
    mask-repeat: no-repeat;
  }
  .feed {
    height: 100%;
    overflow-y: auto;
    overflow-anchor: none;
    touch-action: pan-y;
    padding: 0 12px 24px 0;
    overscroll-behavior: none;
  }
  .content {
    will-change: transform;
  }
  /* Own GPU layer per card: lazy-pull moves are compositor-only. */
  .grid > :global(*) {
    will-change: translate;
  }
  .content.springing {
    /* Smooth glide back, no overshoot. */
    transition: transform 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .indicator {
    position: absolute;
    top: 0;
    left: 50%;
    z-index: 5;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: var(--surface-solid);
    border: 2px solid var(--border);
    display: grid;
    place-items: center;
    pointer-events: none;
    will-change: transform, opacity;
  }
  .indicator.springing {
    transition:
      transform 0.42s cubic-bezier(0.22, 0.61, 0.36, 1),
      opacity 0.25s;
  }
  .ring {
    width: 32px;
    height: 32px;
  }
  .track,
  .arc {
    fill: none;
    stroke-width: 4;
  }
  .track {
    stroke: var(--surface);
  }
  .arc {
    stroke: var(--accent);
    stroke-linecap: round;
    stroke-dasharray: 81.7;
    transition: stroke 0.2s;
  }
  .armed .arc,
  .busy .arc {
    stroke: var(--accent-2);
  }
  .busy .ring {
    animation: ring-spin 0.8s linear infinite;
  }
  @keyframes ring-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
  .row-label {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 4px 0 -12px;
    font-size: 20px;
    font-weight: 700;
    color: var(--accent);
  }
  .hero {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 28px;
    padding: 0 6px 18px;
    line-height: 0.95;
  }
  .hero-time {
    font-size: clamp(72px, 11vw, 168px);
    font-weight: 800;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    /* Outline lettering. */
    color: transparent;
    -webkit-text-stroke: clamp(2px, 0.25vw, 4px) var(--accent);
    paint-order: stroke fill;
  }
  .hero-date {
    font-size: clamp(20px, 2.2vw, 34px);
    font-weight: 600;
    color: var(--muted);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 26px 20px;
    align-items: start;
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    margin-top: 18vh;
    color: var(--muted);
  }
  .empty p {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
  }
</style>
