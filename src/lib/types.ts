export interface Video {
  id: string;
  title: string;
  channel: string;
  durationText: string;
  durationSecs: number;
  views: string;
  published: string;
  thumbnail: string;
  description: string;
}

export interface FeedItem extends Video {
  keep: boolean | null;
  score: number | null;
  reason: string | null;
  watchedSecs: number;
}

export interface Preset {
  id: number;
  name: string;
  prompt: string;
}

export interface Stats {
  total: number;
  kept: number;
  pending: number;
}

export interface FeedPayload {
  items: FeedItem[];
  stats: Stats;
  preset: Preset;
}

export interface RefreshSummary {
  fetched: number;
  loggedIn: boolean;
  chips: string[];
}

export interface FilterSummary {
  judged: number;
  kept: number;
  remaining: number;
}

export interface SiteStatus {
  loggedIn: boolean;
  detail: string;
}

export interface Cue {
  start: number;
  end: number;
  text: string;
}

export interface VideoDetails {
  description: string;
  channel: string;
  views: string;
  published: string;
  captions: Cue[];
  captionLang: string;
}

export interface Post {
  id: string;
  author: string;
  headline: string;
  avatar: string;
  text: string;
  images: string[];
  hasVideo: boolean;
  poster: string;
  link: string;
  published: string;
}

/** One tile on a feed: a YouTube video or a LinkedIn post. */
/** `rowStart` forces the tile onto a new grid row. */
export type FeedEntry =
  | { kind: "video"; item: FeedItem; rowStart?: boolean }
  | { kind: "post"; post: Post; rowStart?: boolean }
  | { kind: "label"; text: string; icon: "watchLater" | "home" };

export type Site = "youtube" | "gpt" | "linkedin";
export type FeedSource = "home" | "subscriptions" | "history" | "watch_later";
/** A page in the library: a YouTube list or the LinkedIn feed. */
export type Source = FeedSource | "linkedin";
export type View = "feed" | "player" | "filters" | "connections";
