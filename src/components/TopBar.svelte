<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "../lib/store.svelte";
  import Icon from "./Icon.svelte";

  /** 0 = list at the top (big clock), 1 = scrolled (small clock). */
  let { collapse = 0 }: { collapse?: number } = $props();

  let input: HTMLInputElement;
  let now = $state(new Date());

  onMount(() => {
    const t = setInterval(() => (now = new Date()), 10_000);
    return () => clearInterval(t);
  });

  const time = $derived(now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
  const date = $derived(now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }));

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

  <!-- The bar's height is fixed, so resizing the clock never moves the feed. -->
  <div class="clock" aria-label="Time" style="--c: {collapse}">
    <span class="date">{date}</span>
    <span class="time">{time}</span>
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
    flex: 1;
    min-width: 0;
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
    height: 84px;
    padding-top: 8px;
  }
  .clock {
    flex: none;
    display: flex;
    align-items: center;
    gap: 14px;
    padding-right: 4px;
    line-height: 1;
  }
  .time {
    font-weight: 700;
    letter-spacing: -1px;
    color: var(--accent);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    font-size: calc(64px - 38px * var(--c));
  }
  .date {
    font-weight: 600;
    color: var(--muted);
    white-space: nowrap;
    text-align: right;
    font-size: calc(15px - 2px * var(--c));
  }
</style>
