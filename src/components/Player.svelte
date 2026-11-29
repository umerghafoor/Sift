<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import { saveProgress } from "../lib/api";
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
    if (e.data === PlayerState.PLAYING) error = "";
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
  <div class="topbar">
    <button onclick={() => (immersive ? setImmersive(false) : onclose())} aria-label="Back" title="Back">
      <Icon name="back" />
    </button>
    <div class="titles">
      <div class="t">{item.title}</div>
      <div class="c">{item.channel}</div>
    </div>
  </div>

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

  <div class="controls">
    <div class="row">
      <span class="time">{formatTime(shownTime)}</span>
      <BigSlider
        label="Progress"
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

    <div class="row transport">
      <button class="side" onclick={onprev} aria-label="Previous video">
        <Icon name="prev" size={44} />
      </button>
      <button class="skip" onclick={() => seekBy(-10)} aria-label="Back 10 seconds">
        <Icon name="rewind" size={34} /><small>10</small>
      </button>
      <button class="play primary" onclick={toggle} aria-label={playing ? "Pause" : "Play"}>
        <Icon name={playing ? "pause" : "play"} size={56} />
      </button>
      <button class="skip" onclick={() => seekBy(10)} aria-label="Forward 10 seconds">
        <Icon name="forward" size={34} /><small>10</small>
      </button>
      <button class="side" onclick={onnext} aria-label="Next video">
        <Icon name="next" size={44} />
      </button>
    </div>

    <div class="row">
      <button class="icon" onclick={toggleMute} aria-label={muted ? "Unmute" : "Mute"}>
        <Icon name={muted || volume === 0 ? "mute" : "volume"} size={30} />
      </button>
      <BigSlider label="Volume" value={muted ? 0 : volume / 100} oninput={(f) => setVolume(f * 100)} />
      <span class="time vol">{muted ? 0 : volume}</span>
      <button class="icon" onclick={allowAdInteraction} title="Let me tap the ad (skip button)" aria-label="Skip ad">
        <Icon name="skipAd" size={34} />
      </button>
      <button class="icon" onclick={() => setImmersive(!immersive)} title="Fullscreen (F)" aria-label="Fullscreen">
        <Icon name={immersive ? "fullscreenExit" : "fullscreen"} size={30} />
      </button>
    </div>
  </div>

  {#if upNext.length && !immersive}
    <div class="upnext">
      <h3>Up next</h3>
      <div class="strip">
        {#each upNext as next (next.id)}
          <VideoCard item={next} compact onopen={onopen} />
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .player {
    height: 100%;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 12px 20px 100px;
    gap: 14px;
  }
  .topbar {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .titles {
    min-width: 0;
  }
  .t {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .c {
    color: var(--muted);
    font-size: 15px;
  }
  .stage {
    position: relative;
    width: min(100%, calc((100vh - 360px) * 16 / 9));
    min-width: 320px;
    aspect-ratio: 16 / 9;
    background: #000;
    border-radius: var(--radius);
    overflow: hidden;
    flex: none;
  }
  .yt,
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
    font-size: 26px;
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
  .controls {
    width: min(100%, 1000px);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .time {
    min-width: 62px;
    text-align: center;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    font-size: 18px;
  }
  .time.vol {
    min-width: 44px;
  }
  .transport {
    justify-content: center;
    gap: 16px;
    margin: 4px 0;
  }
  .transport button {
    min-height: 76px;
    min-width: 76px;
    border-radius: 24px;
  }
  .transport .play {
    min-width: 128px;
    min-height: 92px;
    border-radius: 30px;
  }
  .skip {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0;
    line-height: 1;
  }
  .skip small {
    font-size: 13px;
    font-weight: 700;
  }
  .icon {
    padding: 0 14px;
  }
  .icon {
    flex: none;
  }

  /* Fullscreen: video fills the screen, controls float over it. */
  .player.immersive {
    overflow: hidden;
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
  .immersive .topbar,
  .immersive .controls {
    --ic-body: url(#ytv-white);
    --ic-edge: #b9cbef;
    --ic-sym: url(#ytv-blue);
    --ic-sym-solid: #2d72f2;
    --clay-sm: none;
    position: fixed;
    left: 0;
    right: 0;
    width: 100%;
    z-index: 21;
    color: #fff;
    transition: opacity 0.25s;
    --surface: rgba(255, 255, 255, 0.14);
    --surface-2: rgba(255, 255, 255, 0.28);
    --border: transparent;
    --muted: rgba(255, 255, 255, 0.85);
    --text: #fff;
  }
  .immersive .topbar {
    top: 0;
    padding: 18px 28px 50px;
    background: linear-gradient(rgba(0, 0, 0, 0.75), transparent);
  }
  .immersive .controls {
    bottom: 0;
    padding: 60px 32px 22px;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.85));
    align-items: center;
  }
  .immersive .controls > .row {
    width: min(100%, 1200px);
  }
  .immersive .topbar button,
  .immersive .controls button:not(.primary) {
    background: var(--surface);
    color: #fff;
  }
  .immersive .c {
    color: var(--muted);
  }
  .chrome-hidden .topbar,
  .chrome-hidden .controls {
    opacity: 0;
    pointer-events: none;
  }
  .chrome-hidden .stage {
    cursor: none;
  }
  .upnext {
    width: min(100%, 1000px);
  }
  .upnext h3 {
    margin: 8px 0 12px;
  }
  .strip {
    display: flex;
    gap: 16px;
    overflow-x: auto;
    padding-bottom: 12px;
    touch-action: pan-x;
  }
</style>
