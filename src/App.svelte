<script lang="ts">
  import { onMount } from "svelte";
  import { fullscreen } from "./lib/fullscreen.svelte";
  import { store } from "./lib/store.svelte";
  import type { View } from "./lib/types";
  import Connections from "./components/Connections.svelte";
  import Feed from "./components/Feed.svelte";
  import Filters from "./components/Filters.svelte";
  import Player from "./components/Player.svelte";

  const tabs: { id: View; label: string; icon: string }[] = [
    { id: "feed", label: "Feed", icon: "M4 6h7v5H4zm9 0h7v5h-7zM4 13h7v5H4zm9 0h7v5h-7z" },
    { id: "filters", label: "Filters", icon: "M3 5h18l-7 8v6l-4-2v-4z" },
    {
      id: "connections",
      label: "Accounts",
      icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-8 1.7-8 5v1h16v-1c0-3.3-4.7-5-8-5z",
    },
  ];

  function onKey(e: KeyboardEvent) {
    if (store.view === "player") return;
    if (e.key === "F11") {
      e.preventDefault();
      void fullscreen.toggle();
    } else if (e.key === "Escape" && fullscreen.on) {
      void fullscreen.set(false);
    }
  }

  onMount(() => {
    void store.init();
    void fullscreen.sync();
  });
</script>

<svelte:window onkeydown={onKey} />

<div class="app">
  {#if store.view !== "player"}
    <nav>
      {#each tabs as tab (tab.id)}
        <button class:on={store.view === tab.id} onclick={() => (store.view = tab.id)}>
          <svg viewBox="0 0 24 24"><path d={tab.icon} /></svg>
          <span>{tab.label}</span>
        </button>
      {/each}
      <button class="fs" onclick={() => fullscreen.toggle()} aria-label="Toggle fullscreen">
        <svg viewBox="0 0 24 24">
          {#if fullscreen.on}
            <path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" />
          {:else}
            <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
          {/if}
        </svg>
      </button>
    </nav>
  {/if}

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

  {#if store.toast}
    <div class="toast" class:error={store.toast.error} role="status">{store.toast.text}</div>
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
  nav {
    width: 88px;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 8px;
    background: var(--surface);
  }
  nav button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 68px;
    padding: 6px 0;
    font-size: 13px;
    background: transparent;
    color: var(--muted);
  }
  nav button.on {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }
  nav button.fs {
    margin-top: auto;
    min-height: 56px;
  }
  nav svg {
    width: 28px;
    height: 28px;
    fill: currentColor;
    display: block;
  }
  .toast {
    position: absolute;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    max-width: min(90vw, 700px);
    background: var(--text);
    color: #fff;
    padding: 14px 24px;
    border-radius: var(--radius);
    z-index: 30;
  }
  .toast.error {
    background: var(--danger);
  }
</style>
