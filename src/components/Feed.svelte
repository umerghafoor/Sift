<script lang="ts">
  import { store } from "../lib/store.svelte";
  import VideoCard from "./VideoCard.svelte";

  const status = $derived(
    store.busy === "scraping"
      ? "Reading your YouTube feed..."
      : store.busy === "filtering"
        ? `Filtering with ChatGPT... ${store.progress.done}/${store.progress.total}`
        : `${store.stats.kept} kept of ${store.stats.total}` +
          (store.stats.pending ? ` · ${store.stats.pending} not judged yet` : "")
  );
</script>

<section class="feed">
  <header>
    <div class="head-text">
      <h1>{store.preset?.name ?? "Feed"}</h1>
      <div class="status" class:busy={store.busy}>{status}</div>
    </div>
    <div class="actions">
      <div class="seg">
        <button class:on={!store.showAll} onclick={() => store.setShowAll(false)}>Filtered</button>
        <button class:on={store.showAll} onclick={() => store.setShowAll(true)}>All</button>
      </div>
      {#if store.stats.pending > 0}
        <button disabled={!!store.busy} onclick={() => store.filter()}>Judge {store.stats.pending}</button>
      {/if}
      <button class="primary" disabled={!!store.busy} onclick={() => store.sync()}>
        {store.busy ? "Working..." : "Sync feed"}
      </button>
    </div>
  </header>

  {#if store.items.length === 0}
    <div class="empty">
      {#if store.stats.total === 0}
        <h2>Your feed is empty</h2>
        <p>
          Open <b>Connections</b>, log in to YouTube and ChatGPT once, then tap <b>Sync feed</b>.
        </p>
      {:else}
        <h2>Nothing passed your filter yet</h2>
        <p>Tap <b>Judge</b> to filter the {store.stats.pending} unjudged videos, or switch to <b>All</b>.</p>
      {/if}
    </div>
  {:else}
    <div class="grid">
      {#each store.items as item (item.id)}
        <VideoCard {item} onopen={(i) => store.open(i)} />
      {/each}
    </div>
  {/if}
</section>

<style>
  .feed {
    height: 100%;
    overflow-y: auto;
    padding: 20px 24px 120px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    margin-bottom: 22px;
  }
  .status {
    color: var(--muted);
    margin-top: 4px;
    font-size: 16px;
  }
  .status.busy {
    color: var(--warn);
  }
  .actions {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  .seg {
    display: flex;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .seg button {
    border: none;
    border-radius: 0;
    background: var(--surface);
  }
  .seg button.on {
    background: var(--accent);
    color: #fff;
    font-weight: 600;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 26px 20px;
  }
  .empty {
    text-align: center;
    margin-top: 12vh;
    color: var(--muted);
  }
  .empty h2 {
    color: var(--text);
    margin-bottom: 10px;
  }
</style>
