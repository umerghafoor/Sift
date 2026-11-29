<script lang="ts">
  import { store } from "../lib/store.svelte";
  import Icon from "./Icon.svelte";
</script>

<button
  class="primary"
  class:spin={store.busy === "scraping"}
  disabled={!!store.busy}
  onclick={() => store.sync()}
  title="Sync feed"
  aria-label="Sync feed"
>
  <Icon name="sync" />
</button>

{#if store.gptEnabled}
<button
  class:spin={store.busy === "filtering"}
  disabled={!!store.busy || store.stats.pending === 0}
  onclick={() => store.filter()}
  title="Judge new videos with ChatGPT"
  aria-label="Judge new videos"
>
  <Icon name="sparkle" />
  {#if store.busy === "filtering"}
    <span class="badge">{store.progress.done}/{store.progress.total}</span>
  {:else if store.stats.pending > 0}
    <span class="badge">{store.stats.pending}</span>
  {/if}
</button>
{/if}

<style>
  button {
    position: relative;
  }
  .badge {
    position: absolute;
    top: 4px;
    right: 4px;
    min-width: 22px;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--danger);
    color: #fff;
    font-size: 12px;
    font-weight: 700;
    line-height: 18px;
  }
  .spin :global(svg) {
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
