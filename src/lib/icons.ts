// Glossy 3D-style icons. Each icon is a blue "body" (drawn with a darker
// extruded edge and a shine) plus white symbols and colored accents.
// Classes used in `extra` / `under`: s (white fill), sl (white stroke),
// a (orange fill), as (orange stroke), gs (green stroke), rs (red stroke),
// gl (glass), t (white label text).

// Muted palette; each icon picks one hue for its body.
export const tones = {
  blue: { top: "#9dbbe9", bottom: "#5f86c8", edge: "#48689f" },
  teal: { top: "#93cdc7", bottom: "#4f9891", edge: "#3b736e" },
  sage: { top: "#b3d1a4", bottom: "#719b60", edge: "#577849" },
  coral: { top: "#f2b3a5", bottom: "#cb7262", edge: "#a2594c" },
  lavender: { top: "#c2b7e4", bottom: "#8173b8", edge: "#655994" },
  sand: { top: "#efd3a1", bottom: "#c49b55", edge: "#9c7a40" },
  rose: { top: "#ecb1c5", bottom: "#bf6a8b", edge: "#97526e" },
  slate: { top: "#b6c2d4", bottom: "#71829c", edge: "#58677e" },
} as const;

export type Tone = keyof typeof tones;

export interface IconDef {
  body: string;
  extra: string;
  under?: string;
  tone: Tone;
}

const CIRCLE = "M2.5 12a9.5 9.5 0 1 0 19 0 9.5 9.5 0 1 0-19 0z";
// Squircle: corners curve with control points near the corner (superellipse-like).
const sqr = (x: number, y: number, w: number, h: number, r: number) => {
  const k = r * 0.12;
  const f = (n: number) => +n.toFixed(2);
  const [r1, b1] = [x + w, y + h];
  return (
    `M${f(x + r)} ${f(y)}H${f(r1 - r)}C${f(r1 - k)} ${f(y)} ${f(r1)} ${f(y + k)} ${f(r1)} ${f(y + r)}` +
    `V${f(b1 - r)}C${f(r1)} ${f(b1 - k)} ${f(r1 - k)} ${f(b1)} ${f(r1 - r)} ${f(b1)}` +
    `H${f(x + r)}C${f(x + k)} ${f(b1)} ${f(x)} ${f(b1 - k)} ${f(x)} ${f(b1 - r)}` +
    `V${f(y + r)}C${f(x)} ${f(y + k)} ${f(x + k)} ${f(y)} ${f(x + r)} ${f(y)}z`
  );
};

const TILE = sqr(3, 3, 18, 18, 7.5);
const SPEAKER =
  "M3.5 9.3h3.3l5-4.2a.8.8 0 0 1 1.3.6v12.6a.8.8 0 0 1-1.3.6l-5-4.2H3.5a1 1 0 0 1-1-1V10.3a1 1 0 0 1 1-1z";

const sq = (x: number, y: number) => sqr(x, y, 7, 7, 3);

export const icons = {
  close: {
    tone: "rose", body: CIRCLE, extra: `<path class="sl" d="M8.7 8.7l6.6 6.6M15.3 8.7l-6.6 6.6"/>` },
  search: {
    tone: "blue",
    body: "M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 1 0 0-15z",
    extra: `<path class="as" d="M16.2 16.2l4.6 4.6"/><path class="sl" d="M7.2 9.4a3.6 3.6 0 0 1 3-2.6"/>`,
  },
  menu: {
    tone: "slate", body: TILE, extra: `<path class="sl" d="M7.5 8.3h9M7.5 12h9M7.5 15.7h6"/><circle class="a" cx="16.8" cy="15.7" r="1.3"/>` },
  home: {
    tone: "blue",
    body: "M12 3 3 10.2V19.5A1.5 1.5 0 0 0 4.5 21h15a1.5 1.5 0 0 0 1.5-1.5v-9.3z",
    extra: `<path class="a" d="${sqr(9.5, 13.4, 5, 7.6, 2)}"/>`,
  },
  subscriptions: {
    tone: "rose",
    under: `<path class="gl" d="${sqr(5.5, 2.5, 13, 3.6, 1.6)}"/>`,
    body: sqr(2.5, 7, 19, 14, 5),
    extra: `<path class="s" d="M10 10.9v6.2a.6.6 0 0 0 .9.5l4.9-3.1a.6.6 0 0 0 0-1l-4.9-3.1a.6.6 0 0 0-.9.5z"/>`,
  },
  history: {
    tone: "teal",
    body: CIRCLE,
    extra: `<path class="sl" d="M12 7.6V12l2.9 1.9"/><path class="as" d="M5.4 4.6v3.6H9"/>`,
  },
  watchLater: {
    tone: "sand",
    body: CIRCLE,
    extra: `<path class="sl" d="M12 7.2V12l3.3 2.1"/>`,
  },
  linkedin: {
    tone: "blue",
    body: TILE,
    extra: `<text class="t" x="12" y="15" style="font-size:9px">in</text>`,
  },
  cc: {
    tone: "blue",
    body: TILE,
    extra: `<text class="t" x="12" y="14.6">CC</text>`,
  },
  info: {
    tone: "blue",
    body: CIRCLE,
    extra: `<circle class="s" cx="12" cy="7.7" r="1.5"/><rect class="s" x="10.75" y="10.4" width="2.5" height="6.8" rx="1.25"/>`,
  },
  plus: {
    tone: "teal", body: CIRCLE, extra: `<path class="sl" d="M12 7.6v8.8M7.6 12h8.8"/>` },
  check: {
    tone: "sage", body: CIRCLE, extra: `<path class="sl" d="M7.6 12.3l3 3 5.8-6.2"/>` },
  back: {
    tone: "slate", body: CIRCLE, extra: `<path class="sl" d="M16 12H8.4M11.6 8.6 8.2 12l3.4 3.4"/>` },
  sync: {
    tone: "teal",
    body: CIRCLE,
    extra: `<path class="sl" d="M16.4 12a4.4 4.4 0 1 1-1.3-3.1"/><path class="as" d="M15.6 6.2v2.9h-2.9"/>`,
  },
  grid: {
    tone: "blue",
    body: sq(3.5, 3.5) + sq(13.5, 3.5) + sq(3.5, 13.5),
    extra: `<path class="a" d="${sqr(13.5, 13.5, 7, 7, 3)}"/><path class="sl" d="M15.6 17h2.8"/>`,
  },
  filter: {
    tone: "lavender",
    body: "M4 4.5h16a1 1 0 0 1 .8 1.6L14.5 13v5.3l-5 2.5V13L3.2 6.1A1 1 0 0 1 4 4.5z",
    extra: `<circle class="a" cx="18.6" cy="17.6" r="2.6"/><path class="sl" d="M7.6 7.4h8.8"/>`,
  },
  person: {
    tone: "coral",
    body: CIRCLE,
    extra: `<circle class="s" cx="12" cy="9.6" r="3"/><path class="s" d="M6.9 17.4a5.6 5.6 0 0 1 10.2 0 7.3 7.3 0 0 1-10.2 0z"/>`,
  },
  fullscreen: {
    tone: "slate", body: TILE, extra: `<path class="sl" d="M7.6 10.2V7.6h2.6M13.8 7.6h2.6v2.6M16.4 13.8v2.6h-2.6M10.2 16.4H7.6v-2.6"/>` },
  fullscreenExit: {
    tone: "slate", body: TILE, extra: `<path class="sl" d="M10.2 7.6v2.6H7.6M16.4 10.2h-2.6V7.6M13.8 16.4v-2.6h2.6M7.6 13.8h2.6v2.6"/>` },
  sparkle: {
    tone: "lavender",
    body: "M10.5 2.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5z",
    extra: `<path class="a" d="M18 13.2c.3 2 1.3 3 3.3 3.3-2 .3-3 1.3-3.3 3.3-.3-2-1.3-3-3.3-3.3 2-.3 3-1.3 3.3-3.3z"/><circle class="a" cx="5" cy="18.5" r="1.4"/>`,
  },
  list: {
    tone: "sand",
    body: "M6 2.5h8.5l4.5 4.5v12.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z",
    extra: `<path class="gl" d="M14.5 2.5V6a1 1 0 0 0 1 1H19z"/><path class="sl" d="M10.2 11h5.3M10.2 14.4h5.3M10.2 17.8h3.4"/><circle class="a" cx="7.6" cy="11" r="1.1"/><circle class="a" cx="7.6" cy="14.4" r="1.1"/><circle class="a" cx="7.6" cy="17.8" r="1.1"/>`,
  },
  edit: {
    tone: "sand",
    body: "M16 3.2l4.8 4.8L9.6 19.2 4.8 14.4z",
    extra: `<path class="a" d="M4.8 14.4l4.8 4.8-5.5 1.4a.6.6 0 0 1-.7-.7z"/><path class="sl" d="M13.8 5.4l4.8 4.8"/>`,
  },
  play: {
    tone: "coral",
    under: `<path class="gl" d="${sqr(6.5, 2.5, 15, 12.5, 5)}"/>`,
    body: sqr(2, 7.5, 17, 14, 5.5),
    extra: `<path class="s" d="M8.4 11.7v5.6a.6.6 0 0 0 .9.5l4.5-2.8a.6.6 0 0 0 0-1l-4.5-2.8a.6.6 0 0 0-.9.5z"/>`,
  },
  pause: {
    tone: "blue",
    body: CIRCLE,
    extra: `<rect class="s" x="8.5" y="7.6" width="2.6" height="8.8" rx="1.2"/><rect class="s" x="12.9" y="7.6" width="2.6" height="8.8" rx="1.2"/>`,
  },
  prev: {
    tone: "blue",
    body: CIRCLE,
    extra: `<path class="s" d="M15.6 8.4v7.2a.6.6 0 0 1-.9.5l-5-3.6a.6.6 0 0 1 0-1l5-3.6a.6.6 0 0 1 .9.5z"/><rect class="s" x="7.5" y="8" width="1.9" height="8" rx=".95"/>`,
  },
  next: {
    tone: "blue",
    body: CIRCLE,
    extra: `<path class="s" d="M8.4 8.4v7.2a.6.6 0 0 0 .9.5l5-3.6a.6.6 0 0 0 0-1l-5-3.6a.6.6 0 0 0-.9.5z"/><rect class="s" x="14.6" y="8" width="1.9" height="8" rx=".95"/>`,
  },
  rewind: {
    tone: "teal", body: CIRCLE, extra: `<path class="s" d="M11.7 8.7v6.6L7 12zM16.9 8.7v6.6L12.2 12z"/>` },
  forward: {
    tone: "teal", body: CIRCLE, extra: `<path class="s" d="M7.1 8.7v6.6l4.7-3.3zM12.3 8.7v6.6L17 12z"/>` },
  volume: {
    tone: "teal",
    body: SPEAKER,
    extra: `<circle class="a" cx="6.8" cy="12" r="1.5"/><path class="gs" d="M16.3 9.2a4 4 0 0 1 0 5.6M19 6.6a7.8 7.8 0 0 1 0 10.8"/>`,
  },
  mute: {
    tone: "rose", body: SPEAKER, extra: `<circle class="a" cx="6.8" cy="12" r="1.5"/><path class="rs" d="M16.4 9.6l4.8 4.8M21.2 9.6l-4.8 4.8"/>` },
  skipAd: {
    tone: "sand",
    body: TILE,
    extra: `<text class="t" x="12" y="13.4">AD</text><path class="as" d="M8.6 16.6h5.2M12.6 15.2l1.4 1.4-1.4 1.4"/>`,
  },
  trash: {
    tone: "rose",
    body: "M6 8h12l-1 11.2a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8zM4.6 5h14.8a1.1 1.1 0 0 1 0 2.2H4.6a1.1 1.1 0 0 1 0-2.2zM9.6 2.6h4.8a1 1 0 0 1 1 1V5H8.6V3.6a1 1 0 0 1 1-1z",
    extra: `<path class="sl" d="M10 11v6.4M14 11v6.4"/>`,
  },
  login: {
    tone: "sage",
    body: sqr(8.5, 3, 12, 18, 4.5),
    extra: `<circle class="s" cx="17.4" cy="12.6" r="1.1"/><path class="as" d="M2.6 12h9M8.6 8.6 12 12l-3.4 3.4"/>`,
  },
  youtube: {
    tone: "coral",
    body: sqr(2, 5.5, 20, 13, 5.5),
    extra: `<path class="s" d="M10 9.4v5.2a.5.5 0 0 0 .8.4l4-2.6a.5.5 0 0 0 0-.8l-4-2.6a.5.5 0 0 0-.8.4z"/>`,
  },
  chat: {
    tone: "sage",
    body: "M6 3.5h12a3.5 3.5 0 0 1 3.5 3.5v7a3.5 3.5 0 0 1-3.5 3.5h-6.4L7 21.1v-3.6H6A3.5 3.5 0 0 1 2.5 14V7A3.5 3.5 0 0 1 6 3.5z",
    extra: `<circle class="s" cx="8.2" cy="10.5" r="1.3"/><circle class="s" cx="12" cy="10.5" r="1.3"/><circle class="a" cx="15.8" cy="10.5" r="1.3"/>`,
  },
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof icons;
