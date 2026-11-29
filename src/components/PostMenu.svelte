<script lang="ts">
  import * as api from "../lib/api";
  import { store } from "../lib/store.svelte";
  import type { Post } from "../lib/types";
  import Icon from "./Icon.svelte";

  let { post, onclose }: { post: Post; onclose: () => void } = $props();

  let avatarFailed = $state(false);

  function read() {
    onclose();
    store.openPost(post);
  }

  function openOnLinkedIn() {
    onclose();
    api.openPost(post.link).catch((e) => store.notify(String(e), true));
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(`${post.author}\n\n${post.text}`.trim());
      store.notify("Post text copied");
    } catch {
      store.notify("Could not copy", true);
    }
    onclose();
  }

  function hide() {
    onclose();
    void store.hidePost(post);
  }
</script>

<!-- Options for one LinkedIn post (opened by a long press). -->
<div class="backdrop" role="presentation" data-noswipe onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="Post options">
    <header>
      {#if post.avatar && !avatarFailed}
        <img class="avatar" src={post.avatar} alt="" draggable="false" referrerpolicy="no-referrer" onerror={() => (avatarFailed = true)} />
      {:else}
        <span class="avatar blank">{post.author.slice(0, 1)}</span>
      {/if}
      <div class="names">
        <div class="author">{post.author}</div>
        {#if post.text}<div class="snippet">{post.text}</div>{/if}
      </div>
    </header>

    <div class="actions">
      <button onclick={read}><Icon name="list" size={30} /><span>Read post</span></button>
      <button onclick={openOnLinkedIn}><Icon name="linkedin" size={30} /><span>Open on LinkedIn</span></button>
      <button onclick={copyText} disabled={!post.text}><Icon name="edit" size={30} /><span>Copy text</span></button>
      <button class="danger" onclick={hide}><Icon name="close" size={30} /><span>Hide this post</span></button>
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
    width: min(100%, 520px);
    background: var(--surface-solid);
    border-radius: calc(var(--radius) + 6px);
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 16px;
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
  header {
    display: flex;
    gap: 12px;
    align-items: center;
  }
  .avatar {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    object-fit: cover;
    flex: none;
  }
  .avatar.blank {
    display: grid;
    place-items: center;
    background: var(--accent);
    color: #fff;
    font-size: 22px;
    font-weight: 700;
  }
  .names {
    min-width: 0;
  }
  .author {
    font-size: 18px;
    font-weight: 700;
  }
  .snippet {
    font-size: 14px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .actions button {
    height: 72px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 18px;
    font-size: 16px;
    text-align: left;
  }
  .actions .danger {
    color: var(--danger);
  }
</style>
