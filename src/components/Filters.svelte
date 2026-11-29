<script lang="ts">
  import { onMount } from "svelte";
  import * as api from "../lib/api";
  import { store } from "../lib/store.svelte";
  import type { Preset } from "../lib/types";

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
  <h1>Filters</h1>
  <p class="hint">
    A preset is the prompt ChatGPT uses to decide which videos in your feed you actually see. Changing the prompt
    re-judges your videos.
  </p>

  <div class="chips">
    {#each presets as p (p.id)}
      <button class="chip" class:on={p.id === selectedId} onclick={() => select(p)}>
        {p.name}{#if p.id === store.preset?.id}<span class="dot"></span>{/if}
      </button>
    {/each}
    <button class="chip" onclick={startNew}>+ New</button>
  </div>

  <div class="editor">
    <input bind:value={name} placeholder="Preset name" />
    <textarea
      bind:value={prompt}
      rows="8"
      placeholder="Describe what you want to see and what to reject. Example: only deep technical content about Rust and systems programming; no news, no drama."
    ></textarea>
    <div class="buttons">
      <button class="primary" disabled={!dirty || !name.trim() || !prompt.trim()} onclick={save}>Save</button>
      <button disabled={dirty || selectedId === null || isActive} onclick={activate}>
        {isActive ? "Active preset" : "Use this preset"}
      </button>
      <button class="danger" disabled={selectedId === null || presets.length <= 1} onclick={remove}>Delete</button>
    </div>
  </div>

  <h2>Sync limits</h2>
  <div class="settings">
    {#each [["feed_max_items", "Videos per sync", 20, 10, 200], ["judge_batch_size", "Videos per ChatGPT message", 5, 5, 50], ["judge_max_per_run", "Max judged per run", 25, 25, 500]] as [key, label, step, min, max] (key)}
      <div class="setting">
        <span>{label}</span>
        <div class="stepper">
          <button onclick={() => changeSetting(String(key), -Number(step), Number(min), Number(max))}>-</button>
          <b>{settings[String(key)] ?? "..."}</b>
          <button onclick={() => changeSetting(String(key), Number(step), Number(min), Number(max))}>+</button>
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
  .hint {
    color: var(--muted);
    margin: 8px 0 20px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 18px;
  }
  .chip.on {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
    font-weight: 600;
  }
  .dot {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-left: 10px;
    border-radius: 50%;
    background: var(--good);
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
  h2 {
    margin: 34px 0 12px;
  }
  .settings {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .setting {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 8px 8px 8px 20px;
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
