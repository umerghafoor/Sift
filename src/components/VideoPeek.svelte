<script lang="ts">
  import * as api from "../lib/api";
  import { store } from "../lib/store.svelte";
  import type { FeedItem, VideoDetails } from "../lib/types";
  import Icon from "./Icon.svelte";

  let { item, onplay, onclose }: { item: FeedItem; onplay: () => void; onclose: () => void } = $props();

  let details = $state<VideoDetails | null>(null);
  let failed = $state(false);
  let big = $state(true);
  let saved = $state(false);
  let saving = $state(false);

  $effect(() => {
    saved = store.watchLaterIds.has(item.id);
  });

  async function toggleSaved() {
    saving = true;
    const want = !saved;
    if (await store.setWatchLater(item, want)) saved = want;
    saving = false;
  }

  $effect(() => {
    const id = item.id;
    details = null;
    failed = false;
    big = true;
    api
      .videoDetails(id)
      .then((d) => {
        if (id === item.id) details = d;
      })
      .catch(() => {
        if (id === item.id) failed = true;
      });
  });

  const image = $derived(big ? `https://i.ytimg.com/vi/${item.id}/maxresdefault.jpg` : item.thumbnail);
  const progress = $derived(item.durationSecs > 0 ? Math.min(1, item.watchedSecs / item.durationSecs) : 0);
  const meta = $derived(
    [details?.views || item.views, details?.published || item.published, item.durationText].filter(Boolean).join(" · ")
  );
</script>

<div class="backdrop" role="presentation" data-noswipe onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="sheet" role="dialog" aria-modal="true" aria-label={item.title}>
    <div class="thumb">
      <img
        src={image}
        alt=""
        draggable="false"
        onload={(e) => {
          // YouTube serves a 120px placeholder when there is no HD thumbnail.
          if (big && (e.currentTarget as HTMLImageElement).naturalWidth < 200) big = false;
        }}
        onerror={() => (big = false)}
      />
      {#if progress > 0.02}<div class="watched"><div style="width: {progress * 100}%"></div></div>{/if}
      <button class="x" onclick={onclose} aria-label="Close"><Icon name="close" size={32} /></button>
    </div>

    <div class="body">
      <h2>{item.title}</h2>
      <div class="channel">{details?.channel || item.channel}</div>
      {#if meta}<div class="meta">{meta}</div>{/if}
      {#if item.reason}<div class="reason"><Icon name="sparkle" size={20} /> {item.reason}</div>{/if}

      {#if details?.description}
        <p class="desc">{details.description}</p>
      {:else if failed}
        <p class="desc muted">Description not available.</p>
      {:else if !details}
        <p class="desc muted">Loading description…</p>
      {/if}
    </div>

    <div class="actions">
      <button class="later" class:on={saved} disabled={saving} onclick={toggleSaved}>
        <Icon name={saved ? "check" : "watchLater"} size={30} />
        <span>{saving ? "Saving…" : saved ? "In Watch later" : "Watch later"}</span>
      </button>
      <button class="primary play" onclick={onplay}>
        <Icon name="play" size={30} />
        <span>{progress > 0.02 && progress < 0.97 ? "Resume" : "Play"}</span>
      </button>
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 24px;
    background: rgba(8, 30, 56, 0.45);
    animation: fade 0.16s ease-out;
  }
  .sheet {
    width: min(100%, 760px);
    max-height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--surface-solid);
    border-radius: calc(var(--radius) + 6px);
    overflow: hidden;
    animation: pop 0.22s cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.92);
    }
  }
  .thumb {
    position: relative;
    flex: none;
    aspect-ratio: 16 / 9;
    background: #000;
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .watched {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 6px;
    background: rgba(255, 255, 255, 0.35);
  }
  .watched div {
    height: 100%;
    background: var(--accent-2);
  }
  .x {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 60px;
    height: 60px;
    padding: 0;
    display: grid;
    place-items: center;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 18px 24px 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  h2 {
    margin: 0;
    font-size: 21px;
    line-height: 1.3;
    color: var(--accent);
  }
  .channel {
    font-size: 16px;
    font-weight: 600;
  }
  .meta {
    font-size: 14px;
    color: var(--muted);
  }
  .reason {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    color: var(--muted);
  }
  .desc {
    margin: 10px 0 0;
    font-size: 15px;
    line-height: 1.5;
    white-space: pre-line;
    user-select: text;
    -webkit-user-select: text;
  }
  .muted {
    color: var(--muted);
  }
  .actions {
    flex: none;
    display: flex;
    padding: 12px 24px 20px;
  }
  .actions {
    gap: 12px;
  }
  .later,
  .play {
    flex: 1;
    height: 64px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-size: 18px;
  }
</style>
