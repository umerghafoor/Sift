<script lang="ts">
  import type { Post } from "../lib/types";
  import Icon from "./Icon.svelte";

  interface Props {
    post: Post;
    onopen: (post: Post) => void;
    index?: number;
  }
  let { post, onopen, index = 0 }: Props = $props();

  const image = $derived(post.images[0] || post.poster);
</script>

<button class="card clay-grow" style="--grow-delay: {Math.min(index, 12) * 35}ms" onclick={() => onopen(post)}>
  <div class="who">
    {#if post.avatar}
      <img class="avatar" src={post.avatar} alt="" loading="lazy" decoding="async" draggable="false" />
    {:else}
      <span class="avatar blank">{post.author.slice(0, 1)}</span>
    {/if}
    <div class="names">
      <div class="author">{post.author}</div>
      <div class="meta">{[post.published, post.headline].filter(Boolean).join(" · ")}</div>
    </div>
    <span class="src"><Icon name="linkedin" size={26} /></span>
  </div>

  {#if image}
    <div class="thumb">
      <img src={image} alt="" loading="lazy" decoding="async" draggable="false" />
      {#if post.hasVideo}<span class="play"><Icon name="play" size={40} /></span>{/if}
    </div>
  {/if}

  {#if post.text}
    <p class="text" class:long={!image}>{post.text}</p>
  {/if}
</button>

<style>
  .card {
    content-visibility: auto;
    contain-intrinsic-size: auto 330px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    background: var(--surface-solid);
    border-radius: var(--radius);
    text-align: left;
    min-height: 0;
    color: var(--text);
    font-weight: 400;
  }
  .card:active:not(:disabled) {
    background: var(--surface-2);
    transform: scale(0.98);
  }
  .who {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .avatar {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    object-fit: cover;
    flex: none;
  }
  .avatar.blank {
    display: grid;
    place-items: center;
    background: var(--accent);
    color: #fff;
    font-weight: 700;
  }
  .names {
    min-width: 0;
    flex: 1;
  }
  .author {
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta {
    font-size: 12px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .src {
    flex: none;
  }
  .thumb {
    position: relative;
    aspect-ratio: 16 / 9;
    border-radius: calc(var(--radius) - 4px);
    overflow: hidden;
    background: var(--surface-2);
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .play {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }
  .text {
    margin: 0;
    font-size: 14px;
    line-height: 1.45;
    white-space: pre-line;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .text.long {
    -webkit-line-clamp: 9;
    line-clamp: 9;
  }
</style>
