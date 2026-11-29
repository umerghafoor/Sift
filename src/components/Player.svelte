<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import { saveProgress, videoDetails } from "../lib/api";
  import type { VideoDetails } from "../lib/types";
  import { fullscreen } from "../lib/fullscreen.svelte";
  import { formatTime, loadYouTubeApi, PlayerState } from "../lib/ytapi";
  import type { FeedItem } from "../lib/types";
  import BigSlider from "./BigSlider.svelte";
  import Icon from "./Icon.svelte";
  import VideoCard from "./VideoCard.svelte";

  interface Props {
    item: FeedItem;
    upNext: FeedItem[];
    onprev: () => void;
    onnext: () => void;
    onclose: () => void;
    onopen: (item: FeedItem) => void;
  }
  let { item, upNext, onprev, onnext, onclose, onopen }: Props = $props();

  const ERRORS: Record<number, string> = {
    2: "Invalid video",
    5: "Player error",
    100: "Video unavailable",
    101: "Embedding disabled by the uploader",
    150: "Embedding disabled by the uploader",
    153: "Embedding blocked for this video",
  };

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  function storedVolume(): number {
    try {
      const v = Number(localStorage.getItem("ytv.volume"));
      return Number.isFinite(v) && v > 0 ? clamp(v, 0, 100) : 80;
    } catch {
      return 80;
    }
  }

  let host: HTMLDivElement;
  let stage: HTMLDivElement;
  let player: any = null;
  let loadedId = "";
  let destroyed = false;

  let ready = $state(false);
  let playing = $state(false);
  let current = $state(0);
  let duration = $state(0);
  let scrub = $state<number | null>(null);
  let volume = $state(storedVolume());
  let muted = $state(false);
  let error = $state("");
  let hud = $state("");
  let immersive = $state(false);
  let chromeVisible = $state(true);
  let passThrough = $state(false);
  let showInfo = $state(true);
  let details = $state<VideoDetails | null>(null);
  let moreDesc = $state(false);
  let detailsFor = "";

  $effect(() => {
    const id = item.id;
    untrack(() => {
      if (id === detailsFor) return;
      detailsFor = id;
      details = null;
      moreDesc = false;
      videoDetails(id)
        .then((d) => {
          if (detailsFor === id) details = d;
        })
        .catch(() => {});
    });
  });

  const description = $derived(details?.description || item.description);

  // Subtitles shown in their own strip between the video and the progress bar.
  function readSubsPref(): boolean {
    try {
      return localStorage.getItem("ytv.subs") !== "0";
    } catch {
      return true;
    }
  }
  let showSubs = $state(readSubsPref());
  const cues = $derived(details?.captions ?? []);
  const hasSubs = $derived(cues.length > 0);
  const cue = $derived.by(() => {
    if (!showSubs || !hasSubs) return "";
    const t = shownTime;
    let lo = 0;
    let hi = cues.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid].start <= t) lo = mid + 1;
      else hi = mid - 1;
    }
    const c = cues[hi];
    return c && t < c.end ? c.text : "";
  });

  function toggleSubs() {
    showSubs = !showSubs;
    try {
      localStorage.setItem("ytv.subs", showSubs ? "1" : "0");
    } catch {}
  }
  const meta = $derived(
    [details?.channel || item.channel, details?.views || item.views, details?.published || item.published]
      .filter(Boolean)
      .join(" · ")
  );

  let hudTimer: ReturnType<typeof setTimeout> | undefined;
  let chromeTimer: ReturnType<typeof setTimeout> | undefined;
  let tapRevealsOnly = false;
  let tapTimer: ReturnType<typeof setTimeout> | undefined;
  let passTimer: ReturnType<typeof setTimeout> | undefined;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let lastSaved = 0;
  let lastTap = 0;

  const shownTime = $derived(scrub ?? current);
  const progressFraction = $derived(duration > 0 ? shownTime / duration : 0);

  function startAt(i: FeedItem): number {
    const w = i.watchedSecs;
    return i.durationSecs > 0 && w > i.durationSecs - 15 ? 0 : Math.max(0, Math.floor(w));
  }

  function flash(text: string) {
    hud = text;
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => (hud = ""), 700);
  }

  function persist(force = false) {
    if (!player || !loadedId || !ready) return;
    const now = Date.now();
    if (!force && now - lastSaved < 5000) return;
    if (current < 3) return;
    lastSaved = now;
    void saveProgress(loadedId, current, duration).catch(() => {});
  }

  function toggle() {
    if (!ready) return;
    if (playing) player.pauseVideo();
    else player.playVideo();
  }

  function seekTo(t: number) {
    if (!ready) return;
    const target = clamp(t, 0, duration || t);
    player.seekTo(target, true);
    current = target;
  }

  function seekBy(delta: number) {
    seekTo(current + delta);
    flash(delta > 0 ? `+${delta}s` : `${delta}s`);
  }

  function setVolume(v: number) {
    volume = Math.round(clamp(v, 0, 100));
    if (ready) {
      player.setVolume(volume);
      if (volume > 0 && muted) {
        player.unMute();
        muted = false;
      }
    }
    try {
      if (volume > 0) localStorage.setItem("ytv.volume", String(volume));
    } catch {}
  }

  function toggleMute() {
    if (!ready) return;
    if (muted) {
      player.unMute();
      muted = false;
    } else {
      player.mute();
      muted = true;
    }
  }

  function allowAdInteraction() {
    passThrough = true;
    flash("Tap the ad's skip button");
    clearTimeout(passTimer);
    passTimer = setTimeout(() => (passThrough = false), 12000);
  }

  function showChrome() {
    chromeVisible = true;
    clearTimeout(chromeTimer);
    if (immersive && playing) chromeTimer = setTimeout(() => (chromeVisible = false), 3000);
  }

  async function setImmersive(on: boolean) {
    if (on === immersive) return;
    immersive = on;
    showChrome();
    try {
      await fullscreen.set(on);
    } catch {}
  }

  function rootPointerDown() {
    tapRevealsOnly = immersive && !chromeVisible;
    showChrome();
  }

  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    const keys: Record<string, () => void> = {
      F11: () => setImmersive(!immersive),
      f: () => setImmersive(!immersive),
      Escape: () => (immersive ? setImmersive(false) : onclose()),
      " ": toggle,
      k: toggle,
      ArrowLeft: () => seekBy(-10),
      ArrowRight: () => seekBy(10),
      ArrowUp: () => {
        setVolume(volume + 5);
        flash(`Volume ${volume}`);
      },
      ArrowDown: () => {
        setVolume(volume - 5);
        flash(`Volume ${volume}`);
      },
      m: toggleMute,
    };
    const action = keys[e.key];
    if (!action) return;
    e.preventDefault();
    action();
    showChrome();
  }

  $effect(() => {
    void playing;
    void immersive;
    untrack(showChrome);
  });

  function onStateChange(e: { data: number }) {
    playing = e.data === PlayerState.PLAYING || e.data === PlayerState.BUFFERING;
    if (e.data === PlayerState.PLAYING) {
      error = "";
      // Our own subtitle strip replaces YouTube's in-video captions.
      try {
        player.unloadModule?.("captions");
      } catch {}
    }
    if (e.data === PlayerState.ENDED) {
      persist(true);
      onnext();
    }
  }

  function onError(e: { data: number }) {
    const id = loadedId;
    error = ERRORS[e.data] ?? `Playback error ${e.data}`;
    setTimeout(() => {
      if (!destroyed && loadedId === id && error) onnext();
    }, 2800);
  }

  function tick() {
    if (!ready || !player) return;
    const t = player.getCurrentTime?.();
    const d = player.getDuration?.();
    if (typeof t === "number" && scrub === null) current = t;
    if (typeof d === "number" && d > 0) duration = d;
    persist();
  }

  // Gesture layer sitting on top of the iframe.
  let gesture = { active: false, x: 0, y: 0, t: 0, mode: "" as "" | "seek" | "vol", vol: 0, cur: 0 };

  function gestureDown(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    gesture = { active: true, x: e.clientX, y: e.clientY, t: Date.now(), mode: "", vol: volume, cur: current };
  }

  function gestureMove(e: PointerEvent) {
    if (!gesture.active) return;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    if (!gesture.mode) {
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy)) gesture.mode = "seek";
      else if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) gesture.mode = "vol";
    }
    if (gesture.mode === "seek" && duration > 0) {
      const delta = (dx / stage.clientWidth) * 180;
      scrub = clamp(gesture.cur + delta, 0, duration);
      flash(`${delta >= 0 ? "+" : ""}${Math.round(delta)}s  ·  ${formatTime(scrub)}`);
    } else if (gesture.mode === "vol") {
      setVolume(gesture.vol - (dy / stage.clientHeight) * 120);
      flash(`Volume ${volume}`);
    }
  }

  function gestureUp(e: PointerEvent) {
    if (!gesture.active) return;
    gesture.active = false;
    if (gesture.mode === "seek" && scrub !== null) {
      seekTo(scrub);
    } else if (!gesture.mode && Date.now() - gesture.t < 400) {
      const now = Date.now();
      if (now - lastTap < 300) {
        clearTimeout(tapTimer);
        lastTap = 0;
        const r = stage.getBoundingClientRect();
        seekBy(e.clientX < r.left + r.width / 2 ? -10 : 10);
      } else {
        lastTap = now;
        const revealOnly = tapRevealsOnly;
        tapTimer = setTimeout(() => {
          lastTap = 0;
          if (!revealOnly) toggle();
        }, 300);
      }
    }
    scrub = null;
  }

  $effect(() => {
    const it = item;
    if (!ready) return;
    untrack(() => {
      if (it.id === loadedId) return;
      persist(true);
      loadedId = it.id;
      error = "";
      current = 0;
      duration = 0;
      player.loadVideoById({ videoId: it.id, startSeconds: startAt(it) });
    });
  });

  onMount(() => {
    ticker = setInterval(tick, 250);
    loadYouTubeApi()
      .then(() => {
        if (destroyed) return;
        loadedId = item.id;
        player = new window.YT.Player(host, {
          videoId: item.id,
          width: "100%",
          height: "100%",
          playerVars: {
            controls: 0,
            disablekb: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            fs: 0,
            iv_load_policy: 3,
            cc_load_policy: 0,
            autoplay: 1,
            start: startAt(item),
            origin: location.origin,
          },
          events: {
            onReady: () => {
              ready = true;
              player.setVolume(volume);
              duration = player.getDuration?.() || 0;
              player.playVideo();
            },
            onStateChange,
            onError,
          },
        });
      })
      .catch((e) => (error = String(e.message ?? e)));
  });

  onDestroy(() => {
    destroyed = true;
    persist(true);
    clearInterval(ticker);
    clearTimeout(hudTimer);
    clearTimeout(tapTimer);
    clearTimeout(passTimer);
    clearTimeout(chromeTimer);
    if (immersive) void fullscreen.set(false).catch(() => {});
    try {
      player?.destroy();
    } catch {}
  });
</script>

<svelte:window onkeydown={onKey} />

<div
  class="player"
  class:immersive
  class:chrome-hidden={immersive && !chromeVisible}
  role="presentation"
  onpointerdowncapture={rootPointerDown}
  onpointermove={(e) => e.pointerType === "mouse" && showChrome()}
>
  <div class="main">
    <div class="stage" bind:this={stage}>
      <div class="yt"><div bind:this={host}></div></div>
      <div
        class="overlay"
        class:through={passThrough}
        role="presentation"
        onpointerdown={gestureDown}
        onpointermove={gestureMove}
        onpointerup={gestureUp}
        onpointercancel={gestureUp}
      ></div>
      {#if hud}<div class="hud">{hud}</div>{/if}
      {#if error}<div class="notice">{error}</div>{/if}
      {#if !ready && !error}<div class="notice soft">Loading player...</div>{/if}
    </div>

    {#if showSubs && hasSubs}
      <div class="subs" aria-live="polite">{cue}</div>
    {/if}

    <div class="row progress">
      <span class="time">{formatTime(shownTime)}</span>
      <BigSlider
        label="Progress"
        thin
        height={44}
        value={progressFraction}
        disabled={!ready || duration <= 0}
        oninput={(f) => (scrub = f * duration)}
        oncommit={(f) => {
          seekTo(f * duration);
          scrub = null;
        }}
      />
      <span class="time">{formatTime(duration)}</span>
    </div>

    {#if showInfo}
      <div class="info clay-grow">
        <div class="t">{item.title}</div>
        <div class="c">{meta}</div>
        {#if description}
          <p class="d" class:clamp={!moreDesc}>{description}</p>
          <button class="more" onclick={() => (moreDesc = !moreDesc)}>{moreDesc ? "Less" : "More"}</button>
        {:else if !details}
          <p class="d">Loading description...</p>
        {/if}
        {#if item.reason}<p class="r"><Icon name="sparkle" size={18} />{item.reason}</p>{/if}
      </div>
    {/if}
  </div>

  <aside class="side">
    <div class="topbar">
      <button onclick={() => (immersive ? setImmersive(false) : onclose())} aria-label="Back" title="Back">
        <Icon name="back" size={34} />
      </button>
      <span class="spacer"></span>
      <button
        class:on={showSubs && hasSubs}
        disabled={!hasSubs}
        onclick={toggleSubs}
        title={hasSubs ? `Subtitles (${details?.captionLang})` : "No subtitles"}
        aria-label="Subtitles"
      >
        <Icon name="cc" size={34} />
      </button>
      <button
        class:on={showInfo}
        onclick={() => (showInfo = !showInfo)}
        title="Video info"
        aria-label="Video info"
      >
        <Icon name="info" size={34} />
      </button>
      <button onclick={() => setImmersive(!immersive)} title="Fullscreen (F)" aria-label="Fullscreen">
        <Icon name={immersive ? "fullscreenExit" : "fullscreen"} size={34} />
      </button>
    </div>
    <div class="panel panel-dark">
      <div class="ctrls">
      <div class="row transport">
        <button onclick={onprev} aria-label="Previous video"><Icon name="prev" size={44} /></button>
        <button class="play primary" onclick={toggle} aria-label={playing ? "Pause" : "Play"}>
          <Icon name={playing ? "pause" : "play"} size={54} />
        </button>
        <button onclick={onnext} aria-label="Next video"><Icon name="next" size={44} /></button>
      </div>

      <div class="row pair">
        <button class="skip" onclick={() => seekBy(-10)} aria-label="Back 10 seconds">
          <Icon name="rewind" size={36} /><small>10</small>
        </button>
        <button class="skip" onclick={() => seekBy(10)} aria-label="Forward 10 seconds">
          <Icon name="forward" size={36} /><small>10</small>
        </button>
      </div>

      <div class="row pair">
        <button onclick={allowAdInteraction} title="Let me tap the ad (skip button)" aria-label="Skip ad">
          <Icon name="skipAd" size={36} />
        </button>
        <button onclick={toggleMute} aria-label={muted ? "Unmute" : "Mute"}>
          <Icon name={muted || volume === 0 ? "mute" : "volume"} size={36} />
        </button>
      </div>
      </div>

      <div class="vol">
        <span class="time">{muted ? 0 : volume}</span>
        <BigSlider
          vertical
          label="Volume"
          height={56}
          value={muted ? 0 : volume / 100}
          oninput={(f) => setVolume(f * 100)}
        />
      </div>
    </div>

    {#if upNext.length && !immersive}
      <div class="upnext">
        <h3>Up next</h3>
        <div class="list">
          {#each upNext as next (next.id)}
            <VideoCard item={next} compact onopen={onopen} />
          {/each}
        </div>
      </div>
    {/if}
  </aside>
</div>

<style>
  .player {
    height: 100%;
    display: flex;
    gap: 20px;
    padding: 16px;
    overflow: hidden;
  }
  .main {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
  }
  .topbar {
    display: flex;
    gap: 12px;
  }
  .topbar .spacer {
    flex: 1;
  }
  .topbar button {
    width: 80px;
    height: 68px;
    padding: 0;
    display: grid;
    place-items: center;
  }
  .info {
    width: min(100%, calc((100vh - 190px) * 16 / 9));
    padding: 16px 20px;
    background: var(--surface-solid);
    border-radius: 28px;
    box-shadow: var(--clay);
  }
  .info .t {
    white-space: normal;
  }
  .d {
    margin: 10px 0 0;
    font-size: 14px;
    color: var(--muted);
    line-height: 1.45;
    white-space: pre-line;
    user-select: text;
    -webkit-user-select: text;
  }
  .d.clamp {
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .more {
    min-height: 40px;
    margin-top: 6px;
    padding: 0 16px;
    font-size: 14px;
  }
  .r {
    margin: 10px 0 0;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: var(--good);
  }
  .t {
    font-size: 18px;
    line-height: 1.3;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .c {
    color: var(--muted);
    font-size: 14px;
    margin-top: 4px;
  }
  .stage,
  .progress,
  .subs {
    width: min(100%, calc((100vh - 190px - var(--subs-h)) * 16 / 9));
  }
  .main {
    --subs-h: 0px;
  }
  .main:has(.subs) {
    --subs-h: 76px;
  }
  .subs {
    flex: none;
    min-height: 62px;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 6px 18px;
    font-size: 20px;
    font-weight: 600;
    line-height: 1.3;
    color: var(--text);
    background: var(--surface-solid);
    border-radius: var(--radius);
  }
  .stage {
    position: relative;
    min-width: 320px;
    aspect-ratio: 16 / 9;
    background: #000;
    border-radius: var(--radius);
    overflow: hidden;
    flex: none;
  }
  /* The embed is taller than the stage: the video still fills the stage, while
     YouTube's own title/channel header and bottom bar fall into the cropped strips. */
  .yt {
    position: absolute;
    left: 0;
    right: 0;
    top: -110px;
    bottom: -110px;
  }
  .yt :global(iframe) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
  }
  .overlay {
    position: absolute;
    inset: 0;
    touch-action: none;
  }
  .overlay.through {
    pointer-events: none;
  }
  .hud {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    background: #000b;
    color: #fff;
    padding: 14px 26px;
    border-radius: 16px;
    font-size: 24px;
    font-weight: 700;
    pointer-events: none;
    white-space: nowrap;
  }
  .notice {
    position: absolute;
    left: 50%;
    bottom: 18px;
    transform: translateX(-50%);
    background: var(--danger);
    color: #fff;
    padding: 10px 20px;
    border-radius: 14px;
    font-weight: 600;
    pointer-events: none;
    text-align: center;
  }
  .notice.soft {
    background: #000a;
    font-weight: 400;
  }

  .side {
    width: 380px;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-height: 0;
  }
  /* Controls sit at the bottom of the side column (easy thumb reach),
     Up next fills the space between them and the top buttons. */
  .side > .panel {
    order: 2;
    margin-top: auto;
  }
  .side > .upnext {
    order: 1;
  }
  .panel {
    border-radius: 40px;
    box-shadow: var(--clay);
    padding: 18px;
    display: flex;
    gap: 14px;
  }
  .ctrls {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .vol {
    width: 60px;
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .vol .time {
    min-width: 0;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .row > button {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .transport button {
    flex: 1;
    min-width: 0;
    height: 96px;
  }
  .transport .play {
    flex: 1.5;
    height: 104px;
  }
  .pair button {
    flex: 1;
    min-width: 0;
    height: 80px;
  }
  .skip {
    flex-direction: column;
    gap: 0;
    line-height: 1;
  }
  .skip small {
    font-size: 12px;
    font-weight: 700;
  }
  .time {
    min-width: 56px;
    text-align: center;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    font-size: 15px;
  }
  .upnext {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .upnext h3 {
    font-size: 15px;
    color: var(--muted);
    margin: 0 6px 10px;
  }
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 2px 4px 12px;
    overscroll-behavior: contain;
  }
  .list :global(.card.compact) {
    width: 100%;
  }

  /* Narrow window: stack the panel under the video. */
  @media (max-width: 980px) {
    .player {
      flex-direction: column;
      overflow-y: auto;
    }
    .side {
      width: min(100%, 640px);
      align-self: center;
    }
    .list {
      overflow: visible;
    }
  }

  /* Fullscreen: video fills the screen, controls float over it. */
  .player.immersive {
    padding: 0;
    background: #000;
  }
  .immersive .stage {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    min-width: 0;
    aspect-ratio: auto;
    border-radius: 0;
    z-index: 20;
  }
  .immersive .progress,
  .immersive .side {
    --ic-body: #fff;
    --ic-sym: var(--accent);
    --ic-sym-solid: var(--accent);
    --clay-sm: none;
    --surface: rgba(255, 255, 255, 0.14);
    --surface-2: rgba(255, 255, 255, 0.28);
    --muted: rgba(255, 255, 255, 0.85);
    --text: #fff;
    position: fixed;
    z-index: 21;
    color: #fff;
    transition: opacity 0.25s;
  }
  .immersive .info {
    display: none;
  }
  .immersive .subs {
    position: fixed;
    left: 50%;
    bottom: 110px;
    transform: translateX(-50%);
    width: min(90vw, 1100px);
    z-index: 21;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font-size: 26px;
    min-height: 0;
  }
  .immersive .subs:empty {
    display: none;
  }
  .immersive .progress {
    left: 0;
    right: 0;
    bottom: 0;
    width: auto;
    padding: 50px 380px 22px 32px;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.8));
  }
  .immersive .side {
    right: 24px;
    top: 50%;
    transform: translateY(-50%);
    width: 370px;
  }
  .immersive .panel {
    background: rgba(13, 91, 163, 0.88);
    box-shadow: none;
  }
  .immersive .topbar button,
  .immersive .side button:not(.primary) {
    background: var(--surface);
    color: #fff;
  }
  .chrome-hidden .progress,
  .chrome-hidden .side {
    opacity: 0;
    pointer-events: none;
  }
  .chrome-hidden .stage {
    cursor: none;
  }
</style>
