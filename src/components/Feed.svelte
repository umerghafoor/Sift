<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import { isFiltered, SOURCES, store } from "../lib/store.svelte";
  import Icon from "./Icon.svelte";
  import VideoCard from "./VideoCard.svelte";

  const TRIGGER = 72;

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
  const indicatorY = $derived(busy ? 22 : pull - 50);

  // Lazy rows: each row trails the scroll by an amount that grows with its
  // distance from the finger, then glides back (no overshoot), so the list looks pulled.
  interface Row {
    els: HTMLElement[];
    center: number;
    x: number;
  }
  let rows: Row[] = [];
  // Column edges, used to place static rounded "corner caps" at the viewport
  // edges so cut-off cards look rounded without any per-frame repaint.
  let cols = $state<{ left: number; width: number }[]>([]);
  const CAP = 30;
  let resizing = $state(false); // matches --radius on thumbnails
  let fingerY: number | null = null;
  let prevTop = 0;
  let frame = 0;
  let lastFrame = 0;
  let viewTop = 0;
  let viewH = 1;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function buildRows() {
    for (const r of rows) for (const el of r.els) el.style.translate = "";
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
    for (const [top, els] of byTop) rows.push({ els, center: top + els[0].offsetHeight / 2, x: 0 });
    const first = rows[0]?.els ?? [];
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
    void store.items;
    void grid;
    tick().then(buildRows);
  });

  onMount(() => {
    const measure = () => {
      viewTop = scroller.getBoundingClientRect().top;
      viewH = scroller.clientHeight || 1;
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
    return () => {
      clearTimeout(settle);
      ro.disconnect();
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
    fingerY = y;
    if (!edge) {
      if (atTop() && y > edgeY!) edge = "top";
      else if (atBottom() && y < edgeY!) edge = "bottom";
      else {
        edgeY = y;
        return;
      }
      edgeY = y;
    }
    const d = edge === "top" ? y - edgeY! : edgeY! - y;
    if (d <= 0) {
      stretch = 0;
      edge = null;
      edgeY = y;
      return;
    }
    stretch = edge === "top" ? rubber(d) : -rubber(d);
  }

  function onTouchEnd() {
    touching = false;
    fingerY = null;
    if (edge === "top" && armed && !busy) void store.sync();
    edge = null;
    release();
  }

  // A fast fling that hits an edge gets a small bounce.
  function onScroll() {
    const now = performance.now();
    const top = scroller.scrollTop;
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
  });
</script>

<div class="wrap">
  {#if pull > 4 || busy}
    <div
      class="indicator"
      class:armed
      class:spin={busy}
      class:springing
      style="transform: translate(-50%, {indicatorY}px) rotate({pull * 3}deg); opacity: {busy
        ? 1
        : Math.min(1, pull / TRIGGER)}"
    >
      <Icon name="sync" size={30} />
    </div>
  {/if}

  {#each cols as c, i (i)}
    <span class:hidden={resizing} class="cap tl" style="left: {c.left}px"></span>
    <span class:hidden={resizing} class="cap tr" style="left: {c.left + c.width - CAP}px"></span>
    <span class:hidden={resizing} class="cap bl" style="left: {c.left}px"></span>
    <span class:hidden={resizing} class="cap br" style="left: {c.left + c.width - CAP}px"></span>
  {/each}

  <section
    class="feed"
    role="feed"
    aria-busy={busy}
    bind:this={scroller}
    onscroll={onScroll}
    ontouchstart={onTouchStart}
    ontouchmove={onTouchMove}
    ontouchend={onTouchEnd}
    ontouchcancel={onTouchEnd}
  >
    <div class="content" class:springing style="transform: translateY({stretch}px)">
      {#if store.items.length === 0}
        <div class="empty">
          {#if store.busy === "scraping"}
            <Icon name={SOURCES.find((s) => s.id === store.source)?.icon ?? "home"} size={64} />
            <p>Loading {SOURCES.find((s) => s.id === store.source)?.label}...</p>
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
        <div class="grid" bind:this={grid}>
          {#each store.items as item, i (item.id)}
            <VideoCard {item} index={i} onopen={(it) => store.open(it)} />
          {/each}
        </div>
      {/if}
    </div>
  </section>
</div>

<style>
  /* Rounded viewport: cards cut off at the edges get rounded corners too. */
  .wrap {
    position: relative;
    height: calc(100% - 24px);
    margin: 12px 0 12px 12px;
    overflow: hidden;
    border-radius: var(--radius);
    corner-shape: squircle;
  }
  .feed {
    height: 100%;
    overflow-y: auto;
    overflow-anchor: none;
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
  /* Corner caps: a squircle hole (same shape as the thumbnail corners) in a
     bg-colored square, on its own GPU layer above the cards. */
  .cap {
    position: absolute;
    z-index: 4;
    width: 30px;
    height: 30px;
    overflow: hidden;
    pointer-events: none;
    transform: translateZ(0);
  }
  .cap.hidden {
    visibility: hidden;
  }
  .cap::before {
    content: "";
    position: absolute;
    width: 60px;
    height: 60px;
    border-radius: var(--radius);
    corner-shape: squircle;
    box-shadow: 0 0 0 40px var(--bg);
  }
  .tl,
  .tr {
    top: 0;
  }
  .bl,
  .br {
    bottom: 0;
  }
  .tl::before {
    left: 0;
    top: 0;
  }
  .tr::before {
    right: 0;
    top: 0;
  }
  .bl::before {
    left: 0;
    bottom: 0;
  }
  .br::before {
    right: 0;
    bottom: 0;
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
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: var(--surface);
    display: grid;
    place-items: center;
    box-shadow: var(--clay);
    pointer-events: none;
  }
  .indicator.springing {
    transition: transform 0.35s ease, opacity 0.25s;
  }
  .indicator.armed {
    background: var(--accent-soft);
  }
  .indicator.spin :global(svg) {
    animation: spin 0.9s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 26px 20px;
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
