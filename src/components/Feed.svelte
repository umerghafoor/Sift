<script lang="ts">
  import { onDestroy } from "svelte";
  import { store } from "../lib/store.svelte";
  import Icon from "./Icon.svelte";
  import VideoCard from "./VideoCard.svelte";

  const TRIGGER = 72;

  let scroller: HTMLElement;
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

  // Rubber band: resistance grows the further you pull (iOS-style curve).
  function rubber(d: number): number {
    const h = scroller.clientHeight * 0.45;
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
  }

  function onTouchMove(e: TouchEvent) {
    const y = e.touches[0].clientY;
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
    if (edge === "top" && armed && !busy) void store.sync();
    edge = null;
    release();
  }

  // A fast fling that hits an edge gets a small bounce.
  function onScroll() {
    const now = performance.now();
    const top = scroller.scrollTop;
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

  onDestroy(() => clearTimeout(bounceTimer));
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
          {#if store.stats.total === 0}
            <Icon name="sync" size={64} />
            <p>Log in under <Icon name="menu" size={20} /> → Accounts, then pull down or tap <Icon name="sync" size={20} /></p>
          {:else}
            <Icon name="filter" size={64} />
            <p>Nothing passed yet. Tap <Icon name="sparkle" size={20} /> or <Icon name="list" size={20} /></p>
          {/if}
        </div>
      {:else}
        <div class="grid">
          {#each store.items as item (item.id)}
            <VideoCard {item} onopen={(i) => store.open(i)} />
          {/each}
        </div>
      {/if}
    </div>
  </section>
</div>

<style>
  .wrap {
    position: relative;
    height: 100%;
    overflow: hidden;
  }
  .feed {
    height: 100%;
    overflow-y: auto;
    padding: 20px 24px 40px;
    overscroll-behavior: none;
  }
  .content {
    will-change: transform;
  }
  .content.springing {
    /* Overshooting curve gives the elastic snap-back. */
    transition: transform 0.55s cubic-bezier(0.25, 1.5, 0.45, 1);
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
