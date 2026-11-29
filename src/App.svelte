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
    <aside class="bar">
      <button
        class:on={store.menuOpen}
        onclick={() => (store.menuOpen = !store.menuOpen)}
        title="Menu"
        aria-label="Toggle menu"
      >
        <Icon name={store.menuOpen ? "close" : "menu"} />
      </button>

      {#if store.view === "feed"}
        <FeedControls />
      {:else}
        <button onclick={() => (store.view = "feed")} title="Back to feed" aria-label="Back to feed">
          <Icon name="grid" />
        </button>
      {/if}

      <button class="fs" onclick={() => fullscreen.toggle()} title="Fullscreen (F11)" aria-label="Fullscreen">
        <Icon name={fullscreen.on ? "fullscreenExit" : "fullscreen"} />
      </button>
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
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px 12px;
    background: var(--bg);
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
