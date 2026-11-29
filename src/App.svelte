<script lang="ts">
  import { onMount } from "svelte";
  import { fullscreen } from "./lib/fullscreen.svelte";
  import { installSquish } from "./lib/squish";
  import { tick as tapSound } from "./lib/sound";
  import { store } from "./lib/store.svelte";
  import Connections from "./components/Connections.svelte";
  import Drawer from "./components/Drawer.svelte";
  import Feed from "./components/Feed.svelte";
  import FeedControls from "./components/FeedControls.svelte";
  import Filters from "./components/Filters.svelte";
  import Icon from "./components/Icon.svelte";
  import Player from "./components/Player.svelte";
  import PostReader from "./components/PostReader.svelte";
  import VideoPeek from "./components/VideoPeek.svelte";
  import PostMenu from "./components/PostMenu.svelte";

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

  // Sideways swipes anywhere outside the player resize the bar.
  // (The player uses horizontal swipes for seeking.)
  function swipeDown(e: PointerEvent) {
    if (store.view === "player" || (e.target as Element | null)?.closest?.('[role="slider"], [data-noswipe]')) {
      swipeX = NaN;
      return;
    }
    swipeX = e.clientX;
    swipeY = e.clientY;
    swiped = false;
  }

  function swipeUp(e: PointerEvent) {
    if (Number.isNaN(swipeX)) return;
    const dx = e.clientX - swipeX;
    const dy = e.clientY - swipeY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped = true;
      setBigBar(dx < 0);
    }
  }

  function swipeClick(e: MouseEvent) {
    if (!swiped) return;
    swiped = false;
    e.stopPropagation();
    e.preventDefault();
  }

  function onKey(e: KeyboardEvent) {
    if (store.view === "player") return;
    if (e.key === "Escape" && (store.currentPost || store.peek || store.postMenu)) {
      store.peek = null;
      store.postMenu = null;
      store.closePost();
      return;
    }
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
    // Soft tick on every tap of a button or card.
    const onTap = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.("button:not(:disabled)")) tapSound();
    };
    document.addEventListener("click", onTap, true);
    const unsquish = installSquish();
    return () => {
      unsquish();
      document.removeEventListener("click", onTap, true);
    };
  });
</script>

<svelte:window onkeydown={onKey} />


<div
  class="app"
  role="presentation"
  onpointerdowncapture={swipeDown}
  onpointerupcapture={swipeUp}
  onclickcapture={swipeClick}
>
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

  {#if store.peek && store.view !== "player"}
    {@const item = store.peek}
    <VideoPeek
      {item}
      onclose={() => (store.peek = null)}
      onplay={() => {
        store.peek = null;
        store.open(item);
      }}
    />
  {/if}

  {#if store.postMenu && store.view !== "player"}
    <PostMenu post={store.postMenu} onclose={() => (store.postMenu = null)} />
  {/if}

  {#if store.currentPost && store.view !== "player"}
    <PostReader post={store.currentPost} onclose={() => store.closePost()} />
  {/if}

  {#if store.view !== "player"}
    <Drawer />
    <aside class="bar" class:big={bigBar}>
      <!-- Re-keyed on resize so the new layout fades in instead of jumping mid-animation. -->
      {#key bigBar}
      <div class="bar-inner">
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
      </div>
      {/key}
    </aside>
  {/if}

  {#if store.toast}
    <div class="toast clay-grow" class:error={store.toast.error} role="status">{store.toast.text}</div>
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
    padding: 16px 12px;
    overflow-y: auto;
    overflow-x: hidden;
  }
  .bar-inner {
    min-height: 100%;
    display: flex;
    flex-direction: column;
    gap: 14px;
    animation: bar-in 0.26s ease-out 0.08s backwards;
  }
  @keyframes bar-in {
    from {
      opacity: 0;
      transform: translateX(12px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bar-inner {
      animation: none;
    }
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
  /* Expanded: big, vertically centered targets; label left, icon tile right. */
  .bar.big {
    width: 260px;
  }
  .bar.big .bar-inner {
    justify-content: center;
    gap: 16px;
  }
  .bar.big .fs {
    margin-top: 0;
  }
  .bar.big :global(button) {
    flex: none;
    min-height: 92px;
    flex-direction: row-reverse;
    justify-content: space-between;
    padding: 0 14px 0 24px;
    border-radius: 20px;
  }
  .bar.big :global(.ic) {
    width: 54px;
    height: 54px;
  }
  .bar.big :global(.lbl) {
    display: inline;
    font-size: 19px;
  }
  .bar.big :global(.badge) {
    top: 8px;
    right: 8px;
  }
  .toast {
    position: absolute;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    max-width: min(90vw, 700px);
    background: var(--accent);
    color: #fff;
    padding: 16px 26px;
    border-radius: var(--radius);
    box-shadow: var(--clay);
    z-index: 30;
  }
  .toast.error {
    background: var(--danger);
    color: #fff;
  }
</style>
