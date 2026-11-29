<script lang="ts">
  import { clock } from "../lib/clock.svelte";
  import { store } from "../lib/store.svelte";
  import Icon from "./Icon.svelte";

  /** 0 = list at the top (big clock), 1 = scrolled (small clock). */
  let { collapse = 0 }: { collapse?: number } = $props();

  let input: HTMLInputElement;

  function submit(e: SubmitEvent) {
    e.preventDefault();
    input.blur();
    void store.search();
  }

  function clear() {
    store.clearSearch();
    input.focus();
  }
</script>

<div class="top" data-noswipe>
  <form class="search" onsubmit={submit} role="search">
    <span class="lead"><Icon name="search" size={26} /></span>
    <input
      bind:this={input}
      bind:value={store.query}
      type="search"
      placeholder={store.source === "linkedin" ? "Filter posts" : "Search YouTube, or filter this list"}
      enterkeyhint="search"
      autocomplete="off"
      spellcheck="false"
    />
    {#if store.query || store.results}
      <button type="button" class="x" onclick={clear} aria-label="Clear search"><Icon name="close" size={26} /></button>
    {/if}
    {#if store.source !== "linkedin"}
      <button type="submit" class="go primary" disabled={!store.query.trim() || !!store.busy}>
        {store.busy === "searching" ? "Searching" : "Search"}
      </button>
    {/if}
  </form>

  {#if store.source === "home" && store.chips.length}
    <!-- YouTube Home topics. Tap again (or All) to go back to the full feed. -->
    <div class="chips">
      <button class:on={!store.chip} disabled={!!store.busy} onclick={() => store.selectChip(null)}>All</button>
      {#each store.chips as c (c)}
        <button
          class:on={store.chip === c}
          disabled={!!store.busy}
          onclick={() => store.selectChip(store.chip === c ? null : c)}
        >
          {c}
        </button>
      {/each}
    </div>
  {/if}

  <!-- Small clock: fades in as the big one at the top of the feed scrolls away. -->
  <div class="clock" aria-hidden={collapse < 0.5} style="--c: {collapse}">
    <span class="date">{clock.shortDate}</span>
    <span class="time">{clock.time}</span>
  </div>
</div>

<style>
  .top {
    flex: none;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 12px 12px 0;
  }
  .search {
    flex: 1 1 420px;
    min-width: 260px;
    height: 56px;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 6px 0 14px;
    background: var(--surface-solid);
    border-radius: var(--radius);
  }
  .lead {
    flex: none;
    display: grid;
  }
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    outline: 0;
    background: transparent;
    font: inherit;
    font-size: 16px;
    color: var(--text);
    padding: 0 4px;
  }
  input::placeholder {
    color: var(--muted);
  }
  input::-webkit-search-cancel-button {
    display: none;
  }
  .x {
    flex: none;
    width: 44px;
    height: 44px;
    padding: 0;
    display: grid;
    place-items: center;
    background: transparent;
  }
  .go {
    flex: none;
    height: 44px;
    padding: 0 18px;
    font-size: 15px;
  }
  .top {
    gap: 0;
  }
  .chips {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    gap: 10px;
    overflow-x: auto;
    touch-action: pan-x;
    overscroll-behavior-x: contain;
    margin-left: 12px;
    padding: 4px 0;
    mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
    -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
  }
  .chips button {
    flex: none;
    height: 48px;
    padding: 0 18px;
    font-size: 15px;
    white-space: nowrap;
  }
  .clock {
    flex: none;
    display: flex;
    align-items: center;
    gap: 12px;
    line-height: 1;
    overflow: hidden;
    max-width: calc(300px * var(--c));
    padding-left: calc(16px * var(--c));
    opacity: var(--c);
  }
  .time {
    font-weight: 700;
    letter-spacing: -1px;
    color: var(--accent);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    font-size: 30px;
  }
  .date {
    font-weight: 600;
    color: var(--muted);
    white-space: nowrap;
    text-align: right;
    font-size: 13px;
  }
</style>
