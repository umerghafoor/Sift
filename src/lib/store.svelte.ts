import { listen } from "@tauri-apps/api/event";
import * as api from "./api";
import type { FeedItem, FeedSource, Preset, Stats, View } from "./types";

export const SOURCES: { id: FeedSource; label: string; icon: "home" | "subscriptions" | "history" | "watchLater" }[] = [
  { id: "home", label: "Home", icon: "home" },
  { id: "subscriptions", label: "Subscriptions", icon: "subscriptions" },
  { id: "history", label: "History", icon: "history" },
  { id: "watch_later", label: "Watch later", icon: "watchLater" },
];

/** Discovery feeds go through the AI filter; personal lists are shown as-is. */
export const isFiltered = (s: FeedSource) => s === "home" || s === "subscriptions";

class AppStore {
  view = $state<View>("feed");
  items = $state.raw<FeedItem[]>([]);
  stats = $state<Stats>({ total: 0, kept: 0, pending: 0 });
  preset = $state<Preset | null>(null);
  showAll = $state(false);
  busy = $state<"" | "scraping" | "filtering">("");
  progress = $state({ done: 0, total: 0 });
  toast = $state<{ text: string; error: boolean } | null>(null);
  current = $state<FeedItem | null>(null);
  menuOpen = $state(false);
  source = $state<FeedSource>("home");
  gptEnabled = $state(true);
  queue = $state.raw<FeedItem[]>([]);

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  async init() {
    await listen<{ done: number; total: number }>("filter-progress", (e) => {
      this.progress = e.payload;
    });
    try {
      this.gptEnabled = (await api.getSettings()).gpt_enabled !== "0";
    } catch {}
    await this.load();
  }

  async setGptEnabled(on: boolean) {
    try {
      await api.setSetting("gpt_enabled", on ? "1" : "0");
      this.gptEnabled = on;
      await this.load();
    } catch (e) {
      this.notify(String(e), true);
    }
  }

  notify(text: string, error = false) {
    this.toast = { text, error };
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = null), error ? 7000 : 3500);
  }

  async load() {
    try {
      const payload = await api.getFeed(this.source, this.gptEnabled && isFiltered(this.source) && !this.showAll);
      this.items = payload.items;
      this.stats = payload.stats;
      this.preset = payload.preset;
    } catch (e) {
      this.notify(String(e), true);
    }
  }

  async setShowAll(value: boolean) {
    this.showAll = value;
    await this.load();
  }

  async sync() {
    if (this.busy) return;
    try {
      this.busy = "scraping";
      const refreshed = await api.refreshFeed(this.source);
      if (!refreshed.loggedIn) this.notify("Not logged in to YouTube: this is a generic feed. See Accounts.", true);
      await this.load();
      if (this.gptEnabled && isFiltered(this.source)) await this.judge();
    } catch (e) {
      this.notify(String(e), true);
    } finally {
      this.busy = "";
    }
  }

  async filter() {
    if (this.busy || !this.gptEnabled) return;
    try {
      await this.judge();
    } catch (e) {
      this.notify(String(e), true);
    } finally {
      this.busy = "";
    }
  }

  private async judge() {
    this.busy = "filtering";
    this.progress = { done: 0, total: 0 };
    try {
      const result = await api.runFilter();
      this.notify(`Judged ${result.judged} new videos, kept ${result.kept}`);
    } finally {
      await this.load();
    }
  }

  async setSource(source: FeedSource) {
    this.view = "feed";
    if (source === this.source) return;
    this.source = source;
    this.items = [];
    await this.load();
    if (this.stats.total === 0) void this.sync();
  }

  async usePreset(id: number) {
    try {
      await api.setActivePreset(id);
      await this.load();
    } catch (e) {
      this.notify(String(e), true);
      return;
    }
    if (this.gptEnabled && this.stats.pending > 0) void this.filter();
  }

  open(item: FeedItem) {
    this.queue = this.items;
    this.current = item;
    this.view = "player";
  }

  private step(delta: number) {
    if (!this.current) return;
    const idx = this.queue.findIndex((i) => i.id === this.current!.id);
    const next = this.queue[idx + delta];
    if (next) this.current = next;
    else if (delta > 0) this.close();
  }

  next() {
    this.step(1);
  }

  prev() {
    this.step(-1);
  }

  close() {
    this.current = null;
    this.view = "feed";
    void this.load();
  }

  get upNext(): FeedItem[] {
    if (!this.current) return [];
    const idx = this.queue.findIndex((i) => i.id === this.current!.id);
    return this.queue.slice(idx + 1, idx + 11);
  }
}

export const store = new AppStore();
