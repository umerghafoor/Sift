<script lang="ts">
  import * as api from "../lib/api";
  import { fullscreen } from "../lib/fullscreen.svelte";
  import type { IconName } from "../lib/icons";
  import { isFiltered, sourcesFor, store } from "../lib/store.svelte";
  import type { Preset, View } from "../lib/types";
  import Icon from "./Icon.svelte";
  import BigSlider from "./BigSlider.svelte";
  import { sounds } from "../lib/sound";

  let soundsOn = $state(sounds.on);
  let scrollVol = $state(sounds.scrollVolume);

  const pages: { id: View; label: string; icon: IconName }[] = [
    { id: "filters", label: "Edit filters", icon: "edit" },
    { id: "connections", label: "Accounts", icon: "person" },
  ];

  let presets = $state<Preset[]>([]);

  $effect(() => {
    if (store.menuOpen) api.listPresets().then((p) => (presets = p)).catch(() => {});
  });

  function go(view: View) {
    store.view = view;
    store.menuOpen = false;
  }

  function close() {
    store.menuOpen = false;
  }
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && store.menuOpen && close()} />

<aside class="drawer" class:open={store.menuOpen} aria-hidden={!store.menuOpen} inert={!store.menuOpen}>
  <div class="inner panel-dark">
    <div class="head">
      <h2>Sift</h2>
    </div>

    <div class="stats">
      <div><b>{store.stats.kept}</b><span>kept</span></div>
      <div><b>{store.stats.total}</b><span>total</span></div>
      {#if store.gptEnabled && isFiltered(store.source)}<div><b>{store.stats.pending}</b><span>to judge</span></div>{/if}
    </div>

    <div class="label">Library</div>
    <div class="group">
      {#each sourcesFor(store.linkedinEnabled) as s (s.id)}
        <button
          class:on={store.view === "feed" && store.source === s.id}
          onclick={() => {
            store.menuOpen = false;
            void store.setSource(s.id);
          }}
        >
          <Icon name={s.icon} /><span>{s.label}</span>
        </button>
      {/each}
    </div>

    <div class="group">
      {#each pages as p (p.id)}
        <button class:on={store.view === p.id} onclick={() => go(p.id)}>
          <Icon name={p.icon} /><span>{p.label}</span>
        </button>
      {/each}
    </div>

    <div class="label">LinkedIn</div>
    <div class="group">
      <button
        role="switch"
        aria-checked={store.linkedinEnabled}
        onclick={() => store.setLinkedInEnabled(!store.linkedinEnabled)}
      >
        <Icon name="linkedin" /><span>LinkedIn in Home</span>
        <span class="switch" class:on={store.linkedinEnabled}><span class="knob"></span></span>
      </button>
    </div>

    <div class="label">Feel</div>
    <div class="group">
      <button
        role="switch"
        aria-checked={soundsOn}
        onclick={() => {
          soundsOn = !soundsOn;
          sounds.set(soundsOn);
        }}
      >
        <Icon name={soundsOn ? "volume" : "mute"} /><span>Tap sounds</span>
        <span class="switch" class:on={soundsOn}><span class="knob"></span></span>
      </button>
      {#if soundsOn}
        <div class="slider-row" data-noswipe>
          <span class="slider-label">Scroll sound {Math.round(scrollVol * 100)}</span>
          <BigSlider
            thin
            height={44}
            label="Scroll sound volume"
            value={scrollVol}
            oninput={(v) => {
              scrollVol = v;
              sounds.setScrollVolume(v);
            }}
          />
        </div>
      {/if}
    </div>

    <div class="label">ChatGPT</div>
    <div class="group">
      <button
        role="switch"
        aria-checked={store.gptEnabled}
        onclick={() => store.setGptEnabled(!store.gptEnabled)}
      >
        <Icon name="chat" /><span>AI filter</span>
        <span class="switch" class:on={store.gptEnabled}><span class="knob"></span></span>
      </button>
    </div>

    {#if store.gptEnabled}
      {#if isFiltered(store.source)}
      <div class="label">Show</div>
      <div class="group">
        <button class:on={!store.showAll} onclick={() => store.setShowAll(false)}>
          <Icon name="filter" /><span>Filtered only</span>
        </button>
        <button class:on={store.showAll} onclick={() => store.setShowAll(true)}>
          <Icon name="list" /><span>Everything</span>
        </button>
      </div>
      {/if}

      <div class="label">Filter preset</div>
      <div class="group">
        {#each presets as p (p.id)}
          <button class:on={store.preset?.id === p.id} disabled={!!store.busy} onclick={() => store.usePreset(p.id)}>
            <Icon name={store.preset?.id === p.id ? "check" : "sparkle"} /><span>{p.name}</span>
          </button>
        {/each}
      </div>
    {/if}

    <div class="group bottom">
      <button onclick={() => fullscreen.toggle()}>
        <Icon name={fullscreen.on ? "fullscreenExit" : "fullscreen"} />
        <span>{fullscreen.on ? "Exit fullscreen" : "Fullscreen"}</span>
      </button>
    </div>
  </div>
</aside>

<style>
  /* The feed eases to its new width while the panel slides in. */
  .drawer {
    flex: none;
    width: 0;
    overflow: hidden;
    transition: width 0.34s cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .drawer.open {
    width: 324px;
  }
  /* Narrow window: slide over the feed instead of squeezing it. */
  @media (max-width: 760px) {
    .drawer {
      position: absolute;
      top: 0;
      bottom: 0;
      right: 84px;
      z-index: 20;
    }
  }
  .inner {
    width: 312px;
    height: calc(100% - 28px);
    margin: 14px 0 14px 12px;
    border-radius: 40px;
        box-shadow: var(--clay);
    padding: 18px 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    overflow-y: auto;
    transform: translateX(110%);
    transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .drawer.open .inner {
    transform: none;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 6px 8px;
  }
  .head h2 {
    color: var(--accent);
  }
  .stats {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 8px;
    margin-bottom: 8px;
  }
  .stats div {
    background: rgba(255, 255, 255, 0.12);
    box-shadow: var(--clay-sm);
    border-radius: 24px;
    padding: 10px 4px;
    text-align: center;
  }
  .stats b {
    display: block;
    font-size: 22px;
  }
  .stats span {
    font-size: 13px;
    color: var(--muted);
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .inner {
    --ic-body: #fff;
    --ic-sym: var(--accent);
    --ic-sym-solid: var(--accent);
  }
  .head h2 {
    color: #fff;
  }
  .group button {
    color: #fff;
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 0 16px;
    background: transparent;
    box-shadow: none;
    color: var(--text);
    text-align: left;
  }
  .group button.on {
    background: var(--surface);
    color: var(--accent);
    --ic-body: var(--accent);
    --ic-sym: #fff;
    --ic-sym-solid: #fff;
    box-shadow: var(--clay-in);
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }
  .switch {
    margin-left: auto;
    width: 58px;
    height: 34px;
    flex: none;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.25);
    box-shadow: var(--clay-in);
    position: relative;
    transition: background 0.2s;
  }
  .switch.on {
    background: var(--accent-2);
  }
  .knob {
    position: absolute;
    top: 4px;
    left: 4px;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: #fff;
    box-shadow: var(--clay-sm);
    transition: transform 0.2s;
  }
  .switch.on .knob {
    transform: translateX(24px);
  }
  /* Each section grows in like clay every time the menu opens. */
  .drawer.open .inner > :global(*) {
    animation: clay-grow 0.5s cubic-bezier(0.3, 1.2, 0.5, 1) backwards;
  }
  .drawer.open .inner > :global(:nth-child(2)) {
    animation-delay: 40ms;
  }
  .drawer.open .inner > :global(:nth-child(3)) {
    animation-delay: 80ms;
  }
  .drawer.open .inner > :global(:nth-child(4)) {
    animation-delay: 120ms;
  }
  .drawer.open .inner > :global(:nth-child(5)) {
    animation-delay: 160ms;
  }
  .drawer.open .inner > :global(:nth-child(6)) {
    animation-delay: 200ms;
  }
  .drawer.open .inner > :global(:nth-child(7)) {
    animation-delay: 240ms;
  }
  .drawer.open .inner > :global(:nth-child(8)) {
    animation-delay: 280ms;
  }
  .drawer.open .inner > :global(:nth-child(9)) {
    animation-delay: 320ms;
  }
  .drawer.open .inner > :global(:nth-child(10)) {
    animation-delay: 360ms;
  }
  .label {
    margin: 14px 16px 2px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .bottom {
    margin-top: auto;
    padding-top: 12px;
  }
  .slider-row {
    padding: 6px 16px 10px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .slider-label {
    font-size: 14px;
    color: var(--muted);
  }
</style>
