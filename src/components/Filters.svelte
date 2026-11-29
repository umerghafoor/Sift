<script lang="ts">
  import { onMount } from "svelte";
  import * as api from "../lib/api";
  import { store } from "../lib/store.svelte";
  import type { Preset } from "../lib/types";
  import Icon from "./Icon.svelte";

  let presets = $state<Preset[]>([]);
  let selectedId = $state<number | null>(null);
  let name = $state("");
  let prompt = $state("");
  let settings = $state<Record<string, string>>({});

  const selected = $derived(presets.find((p) => p.id === selectedId) ?? null);
  const isActive = $derived(selectedId !== null && selectedId === store.preset?.id);
  const dirty = $derived(!selected || selected.name !== name || selected.prompt !== prompt);

  async function reload(selectId?: number) {
    presets = await api.listPresets();
    settings = await api.getSettings();
    const id = selectId ?? selectedId ?? store.preset?.id ?? presets[0]?.id ?? null;
    select(presets.find((p) => p.id === id) ?? presets[0] ?? null);
  }

  function select(p: Preset | null) {
    selectedId = p?.id ?? null;
    name = p?.name ?? "";
    prompt = p?.prompt ?? "";
  }

  function startNew() {
    selectedId = null;
    name = "New preset";
    prompt = "";
  }

  async function save() {
    try {
      const saved = await api.savePreset(selectedId, name, prompt);
      await reload(saved.id);
      if (store.preset?.id === saved.id) await store.load();
      store.notify("Preset saved");
    } catch (e) {
      store.notify(String(e), true);
    }
  }

  async function remove() {
    if (selectedId === null) return;
    try {
      await api.deletePreset(selectedId);
      selectedId = null;
      await reload();
      await store.load();
    } catch (e) {
      store.notify(String(e), true);
    }
  }

  async function activate() {
    if (selectedId === null || dirty) return;
    try {
      await api.setActivePreset(selectedId);
      await store.load();
      store.view = "feed";
      void store.filter();
    } catch (e) {
      store.notify(String(e), true);
    }
  }

  async function changeSetting(key: string, delta: number, min: number, max: number) {
    const next = Math.min(max, Math.max(min, Number(settings[key]) + delta));
    await api.setSetting(key, String(next));
    settings = await api.getSettings();
  }

  onMount(() => void reload());
</script>

<section class="filters">
  <div class="chips clay-grow">
    {#each presets as p (p.id)}
      <button class="chip" class:on={p.id === selectedId} onclick={() => select(p)}>
        {#if p.id === store.preset?.id}<Icon name="check" size={20} />{/if}{p.name}
      </button>
    {/each}
    <button class="chip" onclick={startNew} title="New preset" aria-label="New preset"><Icon name="plus" /></button>
  </div>

  <div class="editor clay-grow" style="--grow-delay: 60ms">
    <input bind:value={name} placeholder="Name" />
    <textarea bind:value={prompt} rows="8" placeholder="Show me... / Hide..."></textarea>
    <div class="buttons">
      <button
        class="primary"
        disabled={!dirty || !name.trim() || !prompt.trim()}
        onclick={save}
        title="Save"
        aria-label="Save"
      >
        <Icon name="check" />
      </button>
      <button
        class:on={isActive}
        disabled={dirty || selectedId === null || isActive}
        onclick={activate}
        title="Use this preset"
        aria-label="Use this preset"
      >
        <Icon name="play" />
      </button>
      <button
        class="danger"
        disabled={selectedId === null || presets.length <= 1}
        onclick={remove}
        title="Delete"
        aria-label="Delete"
      >
        <Icon name="trash" />
      </button>
    </div>
  </div>

  <div class="settings">
    {#each [["feed_max_items", "sync", "Videos per sync", 20, 10, 200], ["judge_batch_size", "chat", "Videos per ChatGPT message", 5, 5, 50], ["judge_max_per_run", "sparkle", "Max judged per run", 25, 25, 500]] as const as [key, icon, label, step, min, max], i (key)}
      <div class="setting glass clay-grow" style="--grow-delay: {120 + i * 60}ms" title={label}>
        <Icon name={icon} />
        <div class="stepper">
          <button onclick={() => changeSetting(key, -step, min, max)} aria-label="Less">-</button>
          <b>{settings[key] ?? "..."}</b>
          <button onclick={() => changeSetting(key, step, min, max)} aria-label="More">+</button>
        </div>
      </div>
    {/each}
  </div>
</section>

<style>
  .filters {
    height: 100%;
    overflow-y: auto;
    padding: 20px 24px 120px;
    max-width: 900px;
    margin: 0 auto;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 18px;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .chip.on {
    background: linear-gradient(150deg, var(--accent-2), var(--accent));
    box-shadow: var(--clay-blue);
    color: #fff;
    font-weight: 600;
    --ic-body: url(#ytv-white);
    --ic-edge: #b9cbef;
    --ic-sym: url(#ytv-blue);
    --ic-sym-solid: #5d7fbd;
  }
  .buttons button {
    min-width: 88px;
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .buttons button.on {
    background: var(--accent-soft);
    color: var(--accent);
    opacity: 1;
  }
  .editor {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  textarea {
    resize: vertical;
    min-height: 160px;
    line-height: 1.4;
  }
  .buttons {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
  }
  .settings {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 28px;
    color: var(--muted);
  }
  .setting {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: var(--surface);
    border-radius: 34px;
    corner-shape: squircle;
    box-shadow: var(--clay);
    padding: 10px 10px 10px 22px;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .stepper b {
    min-width: 44px;
    text-align: center;
  }
</style>
