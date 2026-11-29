<script lang="ts">
  import * as api from "../lib/api";
  import { store } from "../lib/store.svelte";
  import type { Post } from "../lib/types";
  import Icon from "./Icon.svelte";

  let { post, onclose }: { post: Post; onclose: () => void } = $props();

  function openOnLinkedIn() {
    api.openPost(post.link).catch((e) => store.notify(String(e), true));
  }
</script>

<!-- Popup over the feed: tap outside or the X to close. -->
<div class="backdrop" role="presentation" data-noswipe onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="LinkedIn post by {post.author}">
  <div class="topbar">
    <button class="open" onclick={openOnLinkedIn} title="Open on LinkedIn">
      <Icon name="linkedin" size={30} />
      <span>Open on LinkedIn</span>
    </button>
    <span class="spacer"></span>
    <button class="x" onclick={onclose} aria-label="Close" title="Close"><Icon name="close" size={34} /></button>
  </div>

  <article class="post">
    <header>
      {#if post.avatar}
        <img class="avatar" src={post.avatar} alt="" draggable="false" />
      {:else}
        <span class="avatar blank">{post.author.slice(0, 1)}</span>
      {/if}
      <div>
        <h1>{post.author}</h1>
        {#if post.headline}<div class="headline">{post.headline}</div>{/if}
        {#if post.published}<div class="when">{post.published}</div>{/if}
      </div>
    </header>

    {#if post.text}<p class="text">{post.text}</p>{/if}

    {#if post.hasVideo}
      <button class="video" onclick={openOnLinkedIn} aria-label="Play video on LinkedIn">
        {#if post.poster || post.images[0]}
          <img src={post.poster || post.images[0]} alt="" draggable="false" />
        {/if}
        <span class="play"><Icon name="play" size={64} /></span>
        <span class="hint">LinkedIn videos play on LinkedIn</span>
      </button>
    {/if}

    {#each post.hasVideo ? post.images.slice(1) : post.images as src (src)}
      <img class="image" {src} alt="" loading="lazy" decoding="async" draggable="false" />
    {/each}
  </article>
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
    animation: fade 0.18s ease-out;
  }
  .sheet {
    width: min(100%, 820px);
    max-height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--surface-solid);
    border-radius: calc(var(--radius) + 6px);
    animation: rise 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(24px) scale(0.97);
    }
  }
  .topbar {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    gap: 12px;
    padding: 12px 12px 0;
    background: var(--surface-solid);
  }
  .spacer {
    flex: 1;
  }
  .topbar button {
    height: 60px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }
  .topbar .x {
    width: 68px;
    padding: 0;
  }
  .topbar .open {
    padding: 0 20px;
  }
  .post {
    padding: 12px 24px 24px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  header {
    display: flex;
    gap: 14px;
    align-items: center;
  }
  .avatar {
    width: 60px;
    height: 60px;
    border-radius: 50%;
    object-fit: cover;
    flex: none;
  }
  .avatar.blank {
    display: grid;
    place-items: center;
    background: var(--accent);
    color: #fff;
    font-size: 24px;
    font-weight: 700;
  }
  h1 {
    font-size: 20px;
  }
  .headline,
  .when {
    font-size: 14px;
    color: var(--muted);
    margin-top: 2px;
  }
  .text {
    margin: 0;
    font-size: 17px;
    line-height: 1.55;
    white-space: pre-line;
    user-select: text;
    -webkit-user-select: text;
  }
  .image {
    width: 100%;
    max-height: 75vh;
    object-fit: contain;
    background: var(--surface-2);
    border-radius: calc(var(--radius) - 4px);
    display: block;
  }
  .video {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    padding: 0;
    overflow: hidden;
    background: #000;
    border-radius: calc(var(--radius) - 4px);
  }
  .video img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0.85;
  }
  .play {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }
  .hint {
    position: absolute;
    left: 50%;
    bottom: 14px;
    transform: translateX(-50%);
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font-size: 13px;
    padding: 4px 12px;
    border-radius: 999px;
    white-space: nowrap;
  }
</style>
