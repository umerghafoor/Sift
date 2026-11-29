<script lang="ts">
  import { store } from "../lib/store.svelte";
  import Icon from "./Icon.svelte";
  import VideoCard from "./VideoCard.svelte";

  const TRIGGER = 80;
  const MAX = 140;

  let scroller: HTMLElement;
  let startY: number | null = null;
  let pull = $state(0);
  let releasing = $state(false);

  const armed = $derived(pull >= TRIGGER);
  const busy = $derived(!!store.busy);
  const indicatorY = $derived(busy ? 24 : pull - 48);

  function start(y: number) {
    if (busy || scroller.scrollTop > 0) return;
    startY = y;
    releasing = false;
  }

  function move(y: number) {
    if (startY === null) return;
    if (scroller.scrollTop > 0) {
      startY = null;
      pull = 0;
      return;
    }
    const dy = y - startY;
    pull = dy <= 0 ? 0 : Math.min(MAX, dy * 0.55);
  }

  function end() {
    if (startY === null) return;
    startY = null;
    releasing = true;
    if (armed) void store.sync();
    pull = 0;
  }
</script>

<div class="wrap">
  {#if pull > 4 || busy}
    <div
      class="indicator"
      class:armed
      class:spin={busy}
      class:releasing
      style="transform: translate(-50%, {indicatorY}px) rotate({pull * 3}deg); opacity: {busy
        ? 1
        : Math.min(1, pull / TRIGGER)}"
    >
      <Icon name="sync" size={30} />
    </div>
  {/if}

  <section
    class="feed"
    role="feed"
    aria-busy={busy}
    bind:this={scroller}
    ontouchstart={(e) => start(e.touches[0].clientY)}
    ontouchmove={(e) => move(e.touches[0].clientY)}
    ontouchend={end}
    ontouchcancel={end}
  >
    {#if store.items.length === 0}
      <div class="empty">
        {#if store.stats.total === 0}
          <Icon name="sync" size={64} />
          <p>Log in under <Icon name="menu" size={20} /> → Accounts, then pull down or tap <Icon name="sync" size={20} /></p>
        {:else}
          <Icon name="filter" size={64} />
          <p>Nothing passed yet. Tap <Icon name="sparkle" size={20} /> or <Icon name="list" size={20} /></p>
        {/if}
      </div>
    {:else}
      <div class="grid">
        {#each store.items as item (item.id)}
          <VideoCard {item} onopen={(i) => store.open(i)} />
        {/each}
      </div>
    {/if}
  </section>
</div>

<style>
  .wrap {
    position: relative;
    height: 100%;
    overflow: hidden;
  }
  .feed {
    height: 100%;
    overflow-y: auto;
    padding: 20px 24px 40px;
    overscroll-behavior: contain;
  }
  .indicator {
    position: absolute;
    top: 0;
    left: 50%;
    z-index: 5;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: var(--surface);
    display: grid;
    place-items: center;
    box-shadow: var(--clay);
    pointer-events: none;
  }
  .indicator.releasing {
    transition: transform 0.2s, opacity 0.2s;
  }
  .indicator.armed {
    background: var(--accent-soft);
  }
  .indicator.spin :global(svg) {
    animation: spin 0.9s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 26px 20px;
  }
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    margin-top: 18vh;
    color: var(--muted);
  }
  .empty p {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
  }
</style>
