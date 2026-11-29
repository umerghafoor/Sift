import { invoke } from "@tauri-apps/api/core";
import type {
  FeedItem,
  FeedPayload,
  FilterSummary,
  Preset,
  RefreshSummary,
  FeedSource,
  Post,
  Site,
  SiteStatus,
  VideoDetails,
} from "./types";

export const getFeed = (source: FeedSource, onlyKept: boolean) =>
  invoke<FeedPayload>("get_feed", { source, onlyKept });
export const refreshFeed = (source: FeedSource) => invoke<RefreshSummary>("refresh_feed", { source });
export const runFilter = () => invoke<FilterSummary>("run_filter");

export const listPresets = () => invoke<Preset[]>("list_presets");
export const savePreset = (id: number | null, name: string, prompt: string) =>
  invoke<Preset>("save_preset", { id, name, prompt });
export const deletePreset = (id: number) => invoke<void>("delete_preset", { id });
export const setActivePreset = (id: number) => invoke<void>("set_active_preset", { id });

export const getSettings = () => invoke<Record<string, string>>("get_settings");
export const setSetting = (key: string, value: string) => invoke<void>("set_setting", { key, value });

export const siteStatus = (site: Site) => invoke<SiteStatus>("site_status", { site });
export const showSite = (site: Site) => invoke<void>("show_site", { site });
export const hideSite = (site: Site) => invoke<void>("hide_site", { site });

export const getPosts = () => invoke<Post[]>("get_posts");
export const refreshLinkedIn = () => invoke<number>("refresh_linkedin");
export const openPost = (url: string) => invoke<void>("open_post", { url });

export const searchYoutube = (query: string) => invoke<FeedItem[]>("search_youtube", { query });

export const ytChips = () => invoke<string[]>("yt_chips");
export const hidePost = (id: string) => invoke<void>("hide_post", { id });

export const chipFeed = (chip: string) => invoke<FeedItem[]>("chip_feed", { chip });

export const setWatchLater = (video: FeedItem, add: boolean) =>
  invoke<void>("set_watch_later", { video, add });

export const videoDetails = (id: string) => invoke<VideoDetails>("video_details", { id });

export const saveProgress = (videoId: string, position: number, duration: number) =>
  invoke<void>("save_progress", { videoId, position, duration });
