<script lang="ts">
  import { longpress } from "../lib/longpress";
  import { pop } from "../lib/sound";
  import { store } from "../lib/store.svelte";
  import type { FeedItem } from "../lib/types";

  interface Props {
    item: FeedItem;
    onopen: (item: FeedItem) => void;
    compact?: boolean;
    index?: number;
    rowStart?: boolean;
  }
  let { item, onopen, compact = false, index = 0, rowStart = false }: Props = $props();

  const progress = $derived(
    item.durationSecs > 0 ? Math.min(1, item.watchedSecs / item.durationSecs) : 0
  );
  const meta = $derived([item.views, item.published].filter(Boolean).join(" · "));

  let fallback = $state(false);
  const src = $derived(fallback ? `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg` : item.thumbnail);
</script>

<button
  class="card clay-grow"
  style="--grow-delay: {Math.min(index, 12) * 35}ms{rowStart ? '; grid-column-start: 1' : ''}"
  class:compact class:rejected={item.keep === false} onclick={() => onopen(item)}
  use:longpress={() => {
    pop();
    store.peek = item;
  }}>
  <div class="thumb">
    <img {src} alt="" loading="lazy" decoding="async" draggable="false" onerror={() => (fallback = true)} />
    {#if item.durationText}<span class="dur">{item.durationText}</span>{/if}
    {#if item.score !== null && item.keep}<span class="score">{item.score}</span>{/if}
    {#if progress > 0.02}<div class="watched"><div style="width: {progress * 100}%"></div></div>{/if}
  </div>
  <div class="info">
    <div class="title">{item.title}</div>
    <div class="sub">{item.channel}</div>
    {#if !compact && meta}<div class="sub">{meta}</div>{/if}
    {#if !compact && item.reason}<div class="reason">{item.reason}</div>{/if}
  </div>
</button>

<style>
  .card {
    content-visibility: auto;
    contain-intrinsic-size: auto 330px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 0;
    background: transparent;
    border: none;
    text-align: left;
    min-height: 0;
    border-radius: var(--radius);
  }
  .card:active:not(:disabled) {
    background: transparent;
    transform: scale(0.97);
  }
  .card,
  .card:active:not(:disabled) {
    box-shadow: none;
  }
  .card.compact {
    width: 260px;
    flex: none;
  }
  .card.rejected {
    opacity: 0.45;
  }
  .thumb {
    position: relative;
    aspect-ratio: 16 / 9;
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--surface-2);
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .dur {
    position: absolute;
    right: 14px;
    bottom: 12px;
    background: rgba(20, 26, 38, 0.78);
    color: #fff;
    padding: 2px 9px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .score {
    position: absolute;
    left: 12px;
    top: 12px;
    background: var(--accent-2);
    color: #fff;
    font-weight: 700;
    font-size: 14px;
    padding: 2px 9px;
    border-radius: 999px;
  }
  .watched {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 5px;
    background: #0008;
  }
  .watched div {
    height: 100%;
    background: var(--accent);
  }
  .info {
    padding: 0 4px 4px;
  }
  .title {
    font-size: 15px;
    font-weight: 600;
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .sub {
    color: var(--muted);
    font-size: 13px;
    margin-top: 2px;
  }
  .reason {
    color: var(--good);
    font-size: 12px;
    margin-top: 4px;
    opacity: 0.85;
  }
</style>
