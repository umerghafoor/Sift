<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "./lib/store.svelte";
  import type { View } from "./lib/types";
  import Connections from "./components/Connections.svelte";
  import Feed from "./components/Feed.svelte";
  import Filters from "./components/Filters.svelte";
  import Player from "./components/Player.svelte";

  const tabs: { id: View; label: string }[] = [
    { id: "feed", label: "Feed" },
    { id: "filters", label: "Filters" },
    { id: "connections", label: "Connections" },
  ];

  onMount(() => void store.init());
</script>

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
    <nav>
      {#each tabs as tab (tab.id)}
        <button class:on={store.view === tab.id} onclick={() => (store.view = tab.id)}>{tab.label}</button>
      {/each}
    </nav>
  {/if}

  {#if store.toast}
    <div class="toast" class:error={store.toast.error} role="status">{store.toast.text}</div>
  {/if}
</div>

<style>
  .app {
    height: 100%;
    display: flex;
    flex-direction: column;
    position: relative;
  }
  main {
    flex: 1;
    min-height: 0;
  }
  nav {
    display: flex;
    gap: 10px;
    padding: 10px 16px 14px;
    background: var(--surface);
    border-top: 1px solid var(--border);
  }
  nav button {
    flex: 1;
    min-height: 64px;
    font-size: 19px;
    background: transparent;
    border-color: transparent;
    color: var(--muted);
  }
  nav button.on {
    background: var(--surface-2);
    color: var(--text);
    font-weight: 600;
    border-color: var(--border);
  }
  .toast {
    position: absolute;
    left: 50%;
    bottom: 100px;
    transform: translateX(-50%);
    max-width: min(90vw, 700px);
    background: var(--surface-2);
    border: 1px solid var(--border);
    padding: 14px 24px;
    border-radius: var(--radius);
    box-shadow: 0 8px 30px #000a;
    z-index: 10;
  }
  .toast.error {
    background: #3a1517;
    border-color: var(--accent);
  }
</style>
