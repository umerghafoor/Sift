<script lang="ts">
  import { isFiltered, sourcesFor, store } from "../lib/store.svelte";
  import Icon from "./Icon.svelte";
</script>

{#each sourcesFor(store.linkedinEnabled) as s (s.id)}
  <button
    class:on={store.source === s.id}
    onclick={() => store.setSource(s.id)}
    title={s.label}
    aria-label={s.label}
  >
    <Icon name={s.icon} />
    <span class="lbl">{s.label}</span>
  </button>
{/each}

<span class="gap"></span>

<button
  class="primary"
  class:spin={store.busy === "scraping"}
  disabled={!!store.busy}
  onclick={() => store.sync()}
  title="Sync"
  aria-label="Sync"
>
  <Icon name="sync" />
  <span class="lbl">Sync</span>
</button>

{#if store.gptEnabled && isFiltered(store.source)}
  <button
    class:spin={store.busy === "filtering"}
    disabled={!!store.busy || store.stats.pending === 0}
    onclick={() => store.filter()}
    title="Judge new videos with ChatGPT"
    aria-label="Judge new videos"
  >
    <Icon name="sparkle" />
    <span class="lbl">AI judge</span>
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
  .gap {
    height: 4px;
    flex: none;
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
