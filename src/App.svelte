<script lang="ts">
  import { onMount } from "svelte";
  import { fullscreen } from "./lib/fullscreen.svelte";
  import { installSquish } from "./lib/squish";
  import { store } from "./lib/store.svelte";
  import Connections from "./components/Connections.svelte";
  import Drawer from "./components/Drawer.svelte";
  import Feed from "./components/Feed.svelte";
  import FeedControls from "./components/FeedControls.svelte";
  import IconDefs from "./components/IconDefs.svelte";
  import Filters from "./components/Filters.svelte";
  import Icon from "./components/Icon.svelte";
  import Player from "./components/Player.svelte";

  // Swipe left on the bar to make it bigger (with labels), right to shrink it.
  let bigBar = $state(readBigBar());
  let swipeX = 0;
  let swipeY = 0;
  let swiped = false;

  function readBigBar(): boolean {
    try {
      return localStorage.getItem("ytv.bigBar") === "1";
    } catch {
      return false;
    }
  }

  function setBigBar(on: boolean) {
    bigBar = on;
    try {
      localStorage.setItem("ytv.bigBar", on ? "1" : "0");
    } catch {}
  }

  function barDown(e: PointerEvent) {
    swipeX = e.clientX;
    swipeY = e.clientY;
    swiped = false;
  }

  function barUp(e: PointerEvent) {
    const dx = e.clientX - swipeX;
    const dy = e.clientY - swipeY;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped = true;
      setBigBar(dx < 0);
    }
  }

  function barClick(e: MouseEvent) {
    if (!swiped) return;
    swiped = false;
    e.stopPropagation();
    e.preventDefault();
  }

  function onKey(e: KeyboardEvent) {
    if (store.view === "player") return;
    if (e.key === "F11") {
      e.preventDefault();
      void fullscreen.toggle();
    } else if (e.key === "Escape" && fullscreen.on && !store.menuOpen) {
      void fullscreen.set(false);
    }
  }

  onMount(() => {
    void store.init();
    void fullscreen.sync();
    return installSquish();
  });
</script>

<svelte:window onkeydown={onKey} />

<IconDefs />

<!-- Soft colored blobs behind the glass. -->
<div class="scene" aria-hidden="true">
  <span class="blob b1"></span>
  <span class="blob b2"></span>
  <span class="blob b3"></span>
  <span class="blob b4"></span>
</div>

<div class="app">
  <main>
    {#if store.view === "player" && store.current}
      <Player
        item={store.current}
        upNext={store.upNext}
        onprev={() => store.prev()}
        onnext={() => store.next()}
        onclose={() => store.close()}
        onopen={(i) => (store.current = i)}
      />
    {:else if store.view === "filters"}
      <Filters />
    {:else if store.view === "connections"}
      <Connections />
    {:else}
      <Feed />
    {/if}
  </main>

  {#if store.view !== "player"}
    <Drawer />
    <aside
      class="bar"
      class:big={bigBar}
      onpointerdowncapture={barDown}
      onpointerupcapture={barUp}
      onclickcapture={barClick}
    >
      <button
        class:on={store.menuOpen}
        onclick={() => (store.menuOpen = !store.menuOpen)}
        title="Menu"
        aria-label="Toggle menu"
      >
        <Icon name={store.menuOpen ? "close" : "menu"} />
        <span class="lbl">Menu</span>
      </button>

      {#if store.view === "feed"}
        <FeedControls />
      {:else}
        <button onclick={() => (store.view = "feed")} title="Back to feed" aria-label="Back to feed">
          <Icon name="grid" />
          <span class="lbl">Feed</span>
        </button>
      {/if}

      <button class="fs" onclick={() => fullscreen.toggle()} title="Fullscreen (F11)" aria-label="Fullscreen">
        <Icon name={fullscreen.on ? "fullscreenExit" : "fullscreen"} />
        <span class="lbl">{fullscreen.on ? "Exit" : "Fullscreen"}</span>
      </button>
    </aside>
  {/if}

  {#if store.toast}
    <div class="toast glass clay-grow" class:error={store.toast.error} role="status">{store.toast.text}</div>
  {/if}
</div>

<style>
  .app {
    height: 100%;
    display: flex;
    position: relative;
  }
  main {
    flex: 1;
    min-width: 0;
  }
  .bar {
    width: 84px;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px 12px;
    overflow-y: auto;
  }
  .bar :global(button) {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-width: 0;
    min-height: 60px;
    padding: 0;
  }
  .bar .fs {
    margin-top: auto;
  }
  .bar {
    touch-action: pan-y;
    transition: width 0.3s cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .bar :global(button) {
    touch-action: pan-y;
    gap: 12px;
  }
  .bar :global(.lbl) {
    display: none;
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
  }
  .bar.big {
    width: 196px;
  }
  .bar.big :global(button) {
    min-height: 76px;
    justify-content: flex-start;
    padding: 0 18px;
  }
  .bar.big :global(.ic) {
    width: 42px;
    height: 42px;
  }
  .bar.big :global(.lbl) {
    display: inline;
  }
  .scene {
    position: fixed;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    pointer-events: none;
  }
  .blob {
    position: absolute;
    border-radius: 50%;
    will-change: transform;
    animation: drift 38s ease-in-out infinite alternate;
  }
  .b1 {
    width: 46vmax;
    height: 46vmax;
    left: -12vmax;
    top: -14vmax;
    background: radial-gradient(circle, rgba(150, 175, 225, 0.55), transparent 68%);
  }
  .b2 {
    width: 40vmax;
    height: 40vmax;
    right: -10vmax;
    top: 10vh;
    background: radial-gradient(circle, rgba(165, 182, 236, 0.5), transparent 68%);
    animation-duration: 46s;
    animation-delay: -12s;
  }
  .b3 {
    width: 38vmax;
    height: 38vmax;
    left: 25vw;
    bottom: -20vmax;
    background: radial-gradient(circle, rgba(168, 206, 238, 0.5), transparent 68%);
    animation-duration: 52s;
    animation-delay: -20s;
  }
  .b4 {
    width: 18vmax;
    height: 18vmax;
    left: 55vw;
    top: 18vh;
    background: radial-gradient(circle, rgba(255, 255, 255, 0.6), transparent 70%);
    animation-duration: 30s;
  }
  @keyframes drift {
    to {
      transform: translate(6vmax, 4vmax) scale(1.08);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .blob {
      animation: none;
    }
  }
  .toast {
    position: absolute;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    max-width: min(90vw, 700px);
    background: var(--surface);
    color: var(--text);
    padding: 16px 26px;
    border-radius: var(--radius);
    corner-shape: squircle;
    box-shadow: var(--clay);
    z-index: 30;
  }
  .toast.error {
    background: var(--danger);
    color: #fff;
  }
</style>
