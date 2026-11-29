<script lang="ts">
  import type { Post } from "../lib/types";
  import Icon from "./Icon.svelte";
  import { longpress } from "../lib/longpress";
  import { pop } from "../lib/sound";
  import { store } from "../lib/store.svelte";

  interface Props {
    post: Post;
    onopen: (post: Post) => void;
    index?: number;
    /** Two thumbnails wide: image left, text right. */
    wide?: boolean;
    rowStart?: boolean;
  }
  let { post, onopen, index = 0, wide = false, rowStart = false }: Props = $props();

  const image = $derived(post.images[0] || post.poster);
  let avatarFailed = $state(false);
</script>

<button
  class="card clay-grow"
  class:wide
  class:has-image={!!image}
  class:short={post.text.length < 180}
  style="--grow-delay: {Math.min(index, 12) * 35}ms{rowStart ? '; grid-column-start: 1' : ''}"
  onclick={() => onopen(post)}
  use:longpress={() => {
    pop();
    store.postMenu = post;
  }}
>
  <div class="who">
    {#if post.avatar && !avatarFailed}
      <img
        class="avatar"
        src={post.avatar}
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
        referrerpolicy="no-referrer"
        onerror={() => (avatarFailed = true)}
      />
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
    <div class="media">
      {#if wide}<img class="backdrop" src={image} alt="" aria-hidden="true" draggable="false" referrerpolicy="no-referrer" />{/if}
      <img class="pic" src={image} alt="" loading="lazy" decoding="async" draggable="false" referrerpolicy="no-referrer" />
      {#if post.hasVideo}<span class="play"><Icon name="play" size={40} /></span>{/if}
    </div>
  {/if}

  {#if post.text}
    <p class="text" class:long={!image || wide}>{post.text}</p>
  {/if}
</button>

<style>
  .card {
    content-visibility: auto;
    contain-intrinsic-size: auto 330px;
    display: grid;
    grid-template-columns: 1fr;
    grid-template-areas: "who" "media" "text";
    align-content: start;
    gap: 10px;
    padding: 14px;
    background: var(--surface-solid);
    border-radius: var(--radius);
    text-align: left;
    min-height: 0;
    color: var(--text);
    font-weight: 400;
  }
  /* Two thumbnails wide. With an image: picture left, author + text right. */
  .card.wide {
    grid-column-end: span 2;
  }
  /* Same height as a video tile beside it, so rows have no gaps.
     The text area fades out instead of stretching the card. */
  .card.wide {
    height: calc(var(--col-w, 300px) * 0.5625 + 92px);
    grid-template-rows: auto minmax(0, 1fr);
    align-content: stretch;
    overflow: hidden;
  }
  .card.wide.has-image {
    grid-template-columns: 1fr 1fr;
    grid-template-areas: "media who" "media text";
    column-gap: 18px;
  }
  .card.wide .media {
    height: 100%;
    min-height: 0;
  }
  .card.wide .media .pic {
    position: absolute;
    inset: 0;
    height: 100%;
    max-height: none;
  }
  .card.wide:not(.has-image) {
    grid-template-areas: "who" "text";
  }
  /* Blurred copy fills the sides of a picture that is not 16:9. */
  .backdrop {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    filter: blur(22px) saturate(1.2);
    transform: scale(1.25);
    opacity: 0.7;
  }
  .card.wide .text {
    min-height: 0;
    display: block;
    -webkit-line-clamp: none;
    line-clamp: none;
    mask-image: linear-gradient(to bottom, #000 calc(100% - 48px), transparent);
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 48px), transparent);
  }
  /* Short posts: larger type fills the space. */
  .card.wide.short .text {
    font-size: 19px;
    line-height: 1.4;
    mask-image: none;
    -webkit-mask-image: none;
  }
  .card:active:not(:disabled) {
    background: var(--surface-2);
    transform: scale(0.98);
  }
  .who {
    grid-area: who;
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
  /* The picture keeps its own shape (no cropping); text flows around it. */
  .media {
    grid-area: media;
    position: relative;
    min-height: 120px;
    border-radius: calc(var(--radius) - 4px);
    overflow: hidden;
    background: var(--surface-2);
    align-self: start;
    display: grid;
    place-items: center;
  }
  .media .pic {
    width: 100%;
    height: auto;
    max-height: 560px;
    object-fit: contain;
    display: block;
  }
  .play {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }
  .text {
    grid-area: text;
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
    -webkit-line-clamp: 7;
    line-clamp: 7;
  }

</style>
