import { listen } from "@tauri-apps/api/event";
import * as api from "./api";
import { done as doneSound } from "./sound";
import type { FeedEntry, FeedItem, Post, Preset, Source, Stats, View } from "./types";

type SourceIcon = "home" | "subscriptions" | "history" | "watchLater" | "linkedin";

const YT_SOURCES: { id: Source; label: string; icon: SourceIcon }[] = [
  { id: "home", label: "Home", icon: "home" },
  { id: "subscriptions", label: "Subscriptions", icon: "subscriptions" },
  { id: "history", label: "History", icon: "history" },
  { id: "watch_later", label: "Watch later", icon: "watchLater" },
];
const LINKEDIN_SOURCE = { id: "linkedin" as Source, label: "LinkedIn", icon: "linkedin" as SourceIcon };

/** Library pages; LinkedIn appears once it is switched on. */
export function sourcesFor(linkedin: boolean) {
  return linkedin ? [...YT_SOURCES, LINKEDIN_SOURCE] : YT_SOURCES;
}
export const SOURCES = [...YT_SOURCES, LINKEDIN_SOURCE];

/** Discovery feeds go through the AI filter; personal lists are shown as-is. */
export const isFiltered = (s: Source) => s === "home" || s === "subscriptions";

class AppStore {
  view = $state<View>("feed");
  items = $state.raw<FeedItem[]>([]);
  stats = $state<Stats>({ total: 0, kept: 0, pending: 0 });
  preset = $state<Preset | null>(null);
  showAll = $state(false);
  busy = $state<"" | "scraping" | "filtering" | "searching">("");
  progress = $state({ done: 0, total: 0 });
  toast = $state<{ text: string; error: boolean } | null>(null);
  current = $state<FeedItem | null>(null);
  menuOpen = $state(false);
  source = $state<Source>("home");
  posts = $state.raw<Post[]>([]);
  linkedinEnabled = $state(false);
  /** LinkedIn post shown in the popup reader (over the feed). */
  currentPost = $state<Post | null>(null);
  /** Video shown in the long-press preview. */
  peek = $state<FeedItem | null>(null);
  /** LinkedIn post whose options sheet is open (long press). */
  postMenu = $state<Post | null>(null);
  /** Bumped after each sync so the feed can jump back to the top. */
  syncSeq = $state(0);
  /** Search box text: filters the current list as you type. */
  query = $state("");
  /** YouTube search results (shown instead of the feed), or null. */
  results = $state.raw<FeedItem[] | null>(null);
  /** YouTube Home topic chips, and the one being shown (results hold its videos). */
  chips = $state.raw<string[]>([]);
  chip = $state<string | null>(null);
  /** Channel filter (Subscriptions); null = all channels. */
  channel = $state<string | null>(null);

  /** Channels in the current list, most videos first. */
  get channels(): { name: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const i of this.items) if (i.channel) counts.set(i.channel, (counts.get(i.channel) ?? 0) + 1);
    return [...counts]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  get visibleItems(): FeedItem[] {
    if (this.results) return this.results;
    const c = this.channel;
    const q = this.query.trim().toLowerCase();
    return this.items.filter(
      (i) => (!c || i.channel === c) && (!q || i.title.toLowerCase().includes(q) || i.channel.toLowerCase().includes(q))
    );
  }

  get visiblePosts(): Post[] {
    if (this.results) return [];
    const q = this.query.trim().toLowerCase();
    if (!q) return this.posts;
    return this.posts.filter(
      (p) => p.author.toLowerCase().includes(q) || p.text.toLowerCase().includes(q) || p.headline.toLowerCase().includes(q)
    );
  }

  /** Search YouTube for the text in the search box. */
  async search() {
    const q = this.query.trim();
    if (!q || this.busy || this.source === "linkedin") return;
    try {
      this.busy = "searching";
      this.chip = null;
      this.results = await api.searchYoutube(q);
      this.channel = null;
      this.syncSeq++;
      this.notify(`${this.results.length} results for "${q}"`);
    } catch (e) {
      this.notify(String(e), true);
    } finally {
      this.busy = "";
    }
  }

  clearSearch() {
    this.query = "";
    this.results = null;
    this.chip = null;
  }

  /** Show Home narrowed to one topic (null = everything). */
  async selectChip(chip: string | null) {
    if (this.busy) return;
    // Topics belong to YouTube Home; jump there first from other pages.
    if (this.source !== "home") await this.setSource("home");
    if (this.busy) return;
    if (!chip) {
      this.chip = null;
      this.results = null;
      this.syncSeq++;
      return;
    }
    const prev = this.chip;
    try {
      this.busy = "searching";
      this.chip = chip;
      this.query = "";
      this.results = await api.chipFeed(chip);
      this.syncSeq++;
    } catch (e) {
      this.chip = prev;
      this.notify(String(e), true);
    } finally {
      this.busy = "";
    }
  }
  gptEnabled = $state(true);
  queue = $state.raw<FeedItem[]>([]);
  /** Watch later list, shown as the first row of Home. */
  watchLater = $state.raw<FeedItem[]>([]);

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  async init() {
    await listen<{ done: number; total: number }>("filter-progress", (e) => {
      this.progress = e.payload;
    });
    try {
      const settings = await api.getSettings();
      this.gptEnabled = settings.gpt_enabled !== "0";
      this.linkedinEnabled = settings.linkedin_enabled === "1";
      try {
        this.chips = JSON.parse(settings.yt_chips || "[]");
      } catch {}
    } catch {}
    await this.load();
    // Topics are shown on every page: fetch them once if none are saved yet.
    if (!this.chips.length) {
      api
        .ytChips()
        .then((c) => {
          if (c.length) this.chips = c;
        })
        .catch(() => {});
    }
  }

  async hidePost(post: Post) {
    try {
      await api.hidePost(post.id);
      this.posts = this.posts.filter((p) => p.id !== post.id);
      this.notify("Post hidden");
    } catch (e) {
      this.notify(String(e), true);
    }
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
      if (this.source === "linkedin") {
        this.items = [];
        this.posts = await api.getPosts();
        this.stats = { total: this.posts.length, kept: this.posts.length, pending: 0 };
        return;
      }
      const payload = await api.getFeed(this.source, this.gptEnabled && isFiltered(this.source) && !this.showAll);
      this.items = payload.items;
      this.stats = payload.stats;
      this.preset = payload.preset;
      this.posts = this.source === "home" && this.linkedinEnabled ? await api.getPosts() : [];
      this.watchLater = this.source === "home" ? (await api.getFeed("watch_later", false)).items : [];
    } catch (e) {
      this.notify(String(e), true);
    }
  }

  async setShowAll(value: boolean) {
    this.showAll = value;
    await this.load();
  }

  /** Ids currently in the list (to count what a refresh added). */
  private seenIds(): Set<string> {
    return new Set([...this.items.map((i) => i.id), ...this.posts.map((p) => p.id)]);
  }

  private countNew(before: Set<string>): number {
    return [...this.items.map((i) => i.id), ...this.posts.map((p) => p.id)].filter((id) => !before.has(id)).length;
  }

  /** Re-scrape the current list (pull down or the Sync button). */
  async sync() {
    if (this.busy) return;
    this.results = null;
    this.chip = null;
    const before = this.seenIds();
    const finish = () => {
      this.syncSeq++;
      doneSound();
      const n = this.countNew(before);
      this.notify(n ? `${n} new` : "Up to date: nothing new yet");
    };
    try {
      this.busy = "scraping";
      if (this.source === "linkedin") {
        await api.refreshLinkedIn();
        await this.load();
        finish();
        return;
      }
      // Home also pulls LinkedIn (its own hidden window, so both run at once).
      // YouTube is usually faster: show it as soon as it lands.
      const linkedin =
        this.source === "home" && this.linkedinEnabled ? api.refreshLinkedIn().catch((e) => e) : null;
      const refreshed = await api.refreshFeed(this.source);
      if (refreshed.chips?.length) this.chips = refreshed.chips;
      if (!refreshed.loggedIn) this.notify("Not logged in to YouTube: this is a generic feed. See Accounts.", true);
      await this.load();
      if (this.source === "home" && refreshed.loggedIn) {
        await api.refreshFeed("watch_later").catch(() => {});
        await this.load();
      }
      if (linkedin) {
        this.syncSeq++;
        const li = await linkedin;
        if (typeof li !== "number") this.notify("LinkedIn: " + String(li), true);
        await this.load();
      }
      finish();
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

  async setSource(source: Source) {
    this.view = "feed";
    if (source === this.source) return;
    this.source = source;
    this.channel = null;
    this.results = null;
    this.chip = null;
    this.items = [];
    await this.load();
    if (this.stats.total === 0) void this.sync();
  }

  async setLinkedInEnabled(on: boolean) {
    try {
      await api.setSetting("linkedin_enabled", on ? "1" : "0");
      this.linkedinEnabled = on;
      await this.load();
      if (on && this.posts.length === 0 && this.source === "home") void this.sync();
    } catch (e) {
      this.notify(String(e), true);
    }
  }

  /** Feed tiles: on Home, LinkedIn posts are spread evenly among the videos. */
  /**
   * Feed tiles for a grid with `columns` columns. Home alternates whole rows:
   * a row of YouTube videos, then a row of LinkedIn posts (each post is two
   * columns wide). The LinkedIn page shows posts only.
   */
  /** Home opens with a row of Watch later videos (when not searching/filtering). */
  private get showWatchLater(): boolean {
    return this.source === "home" && !this.results && !this.channel && !this.query.trim() && this.watchLater.length > 0;
  }

  entriesFor(columns: number): FeedEntry[] {
    if (!this.showWatchLater) return this.mixFor(columns, this.visibleItems);
    const row = this.watchLater.slice(0, columns);
    const ids = new Set(row.map((i) => i.id));
    const rest = this.visibleItems.filter((i) => !ids.has(i.id));
    return [
      { kind: "label", text: "Watch later", icon: "watchLater" },
      ...row.map((item, c): FeedEntry => ({ kind: "video", item, rowStart: c === 0 })),
      { kind: "label", text: "For you", icon: "home" },
      ...this.mixFor(columns, rest),
    ];
  }

  private mixFor(columns: number, videos: FeedItem[]): FeedEntry[] {
    const perPostRow = Math.max(1, Math.floor(columns / 2));
    if (this.source === "linkedin") {
      return this.visiblePosts.map((post, i) => ({ kind: "post", post, rowStart: i % perPostRow === 0 }));
    }
    const posts = this.source === "home" && !this.channel ? this.visiblePosts : [];
    if (!posts.length) return videos.map((item) => ({ kind: "video", item }));

    // One column: a post after every few videos.
    if (columns < 3) {
      const every = columns === 1 ? 3 : 4;
      const out: FeedEntry[] = [];
      let p = 0;
      videos.forEach((item, i) => {
        out.push({ kind: "video", item, rowStart: columns === 2 && i % every === 0 });
        if ((i + 1) % every === 0 && p < posts.length) out.push({ kind: "post", post: posts[p++], rowStart: true });
      });
      while (p < posts.length) out.push({ kind: "post", post: posts[p++], rowStart: true });
      return out;
    }

    // Wider grids: posts are spread through the feed, one per row at most,
    // sharing the row with videos. The post's slot moves from row to row and
    // posts are spaced out evenly over the whole list.
    const perRow = columns - 2; // videos beside a post
    const spareRows = Math.max(0, Math.ceil((videos.length - posts.length * perRow) / columns));
    const gap = Math.min(1, Math.floor(spareRows / Math.max(1, posts.length))); // video-only rows between post rows
    const slots = [perRow, 0, Math.ceil(perRow / 2), 1, Math.max(0, perRow - 1)];
    const out: FeedEntry[] = [];
    let v = 0;
    let p = 0;
    let row = 0;
    let since = 0; // video-only rows since the last post row (row 0 is always videos)
    while (v < videos.length || p < posts.length) {
      if (p < posts.length && (since >= gap || v >= videos.length) && row > 0) {
        const at = Math.min(slots[p % slots.length], perRow);
        let first = true;
        for (let c = 0; c <= perRow; c++) {
          if (c === at) out.push({ kind: "post", post: posts[p++], rowStart: first });
          else if (v < videos.length) out.push({ kind: "video", item: videos[v++], rowStart: first });
          else continue;
          first = false;
        }
        since = 0;
      } else {
        for (let c = 0; c < columns && v < videos.length; c++) out.push({ kind: "video", item: videos[v++], rowStart: c === 0 });
        since++;
      }
      row++;
    }
    return out;
  }

  get entries(): FeedEntry[] {
    return this.entriesFor(3);
  }

  /** Ids known to be in Watch later (from the Home row or the Watch later page). */
  get watchLaterIds(): Set<string> {
    const list = this.source === "watch_later" ? this.items : this.watchLater;
    return new Set(list.map((i) => i.id));
  }

  async setWatchLater(item: FeedItem, add: boolean): Promise<boolean> {
    try {
      await api.setWatchLater(item, add);
      this.watchLater = (await api.getFeed("watch_later", false)).items;
      if (this.source === "watch_later") await this.load();
      this.notify(add ? "Saved to Watch later" : "Removed from Watch later");
      return true;
    } catch (e) {
      this.notify(String(e), true);
      return false;
    }
  }

  openPost(post: Post) {
    this.currentPost = post;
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
    const inWatchLater = this.showWatchLater && this.watchLater.some((i) => i.id === item.id);
    this.queue = inWatchLater ? this.watchLater : this.visibleItems;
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

  closePost() {
    this.currentPost = null;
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
