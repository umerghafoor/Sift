// Soft synthesized "haptic" sounds (no audio files): a tick for taps, a pop
// when pull-to-refresh arms, and a two-note chime when a refresh finishes.
// Also asks for a short vibration where the device supports it.

const KEY = "ytv.sounds";
let enabled = read();
let ctx: AudioContext | null = null;

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

const VOL_KEY = "ytv.scrollVol";
let scrollVol = readVol();
function readVol(): number {
  try {
    const v = parseFloat(localStorage.getItem(VOL_KEY) ?? "");
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.25;
  } catch {
    return 0.25;
  }
}

export const sounds = {
  /** Scroll scratch volume, 0..1 (0 = silent). */
  get scrollVolume() {
    return scrollVol;
  },
  setScrollVolume(v: number) {
    scrollVol = Math.min(1, Math.max(0, v));
    try {
      localStorage.setItem(VOL_KEY, String(scrollVol));
    } catch {}
  },
  get on() {
    return enabled;
  },
  set(on: boolean) {
    enabled = on;
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {}
    if (on) tick();
  },
};

function audio(): AudioContext | null {
  if (!enabled) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

// Browsers keep audio suspended until the user interacts: wake it on the
// first touch / click / key so the very first scroll can already be heard.
function unlock() {
  if (!enabled) return;
  const a = audio();
  if (a && a.state === "running") {
    for (const ev of ["pointerdown", "touchend", "keydown"]) document.removeEventListener(ev, unlock, true);
  }
}
for (const ev of ["pointerdown", "touchend", "keydown"]) document.addEventListener(ev, unlock, true);

function vibrate(ms: number) {
  try {
    navigator.vibrate?.(ms);
  } catch {}
}

/** One short tone with a fast attack and exponential decay. */
function tone(freq: number, dur: number, gain: number, type: OscillatorType = "sine", at = 0, endFreq?: number) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** Tap on a button or card. */
export function tick() {
  if (!enabled) return;
  tone(1800, 0.035, 0.05, "triangle", 0, 900);
  vibrate(8);
}

/** Pull-to-refresh is armed. */
export function pop() {
  if (!enabled) return;
  tone(520, 0.08, 0.08, "sine", 0, 900);
  vibrate(12);
}

/** Refresh finished. */
export function done() {
  if (!enabled) return;
  tone(880, 0.12, 0.05, "sine");
  tone(1320, 0.16, 0.045, "sine", 0.08);
}

// ---- Pencil-on-paper scratch while scrolling -------------------------------
// A looped, even noise buffer played slowly and band-passed to a soft rub.
// Same level and tone at any scroll speed; fades out when scrolling stops.

let scratchSrc: AudioBufferSourceNode | null = null;
let scratchGain: GainNode | null = null;
let scratchFilter: BiquadFilterNode | null = null;
let scratchIdle: ReturnType<typeof setTimeout> | undefined;
let scratchStop: ReturnType<typeof setTimeout> | undefined;

function grainBuffer(a: AudioContext): AudioBuffer {
  const len = Math.floor(a.sampleRate * 3);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  // Even noise, no random bursts: the sound stays uniform.
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.5;
  return buf;
}

function startScratch(a: AudioContext) {
  const src = a.createBufferSource();
  src.buffer = grainBuffer(a);
  src.loop = true;
  src.playbackRate.value = 0.12;
  const hp = a.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 900;
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1300;
  bp.Q.value = 0.6;
  const g = a.createGain();
  g.gain.value = 0;
  // No compressor: its automatic make-up gain made the scratch loud.
  src.connect(hp).connect(bp).connect(g).connect(a.destination);
  src.start();
  scratchSrc = src;
  scratchGain = g;
  scratchFilter = bp;
}

/** Silence the scratch right away (finger lifted or stopped). */
export function scratchOff() {
  clearTimeout(scratchIdle);
  if (scratchGain && ctx) scratchGain.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
}

/** Call while the finger (or wheel) is moving the list. */
export function scratch(speed: number) {
  if (!enabled || scrollVol <= 0.01) return;
  const a = audio();
  if (!a) return;
  if (!scratchSrc) startScratch(a);
  void speed; // uniform: same level and tone at any scroll speed
  // Squared so the slider feels even; the default (0.25) is very soft.
  scratchGain!.gain.setTargetAtTime(scrollVol * scrollVol * 0.35, a.currentTime, 0.012);
  clearTimeout(scratchIdle);
  clearTimeout(scratchStop);
  // Lift the pencil when scrolling pauses; free the nodes a bit later.
  scratchIdle = setTimeout(scratchOff, 45);
  scratchStop = setTimeout(() => {
    try {
      scratchSrc?.stop();
    } catch {}
    scratchSrc?.disconnect();
    scratchGain?.disconnect();
    scratchSrc = null;
    scratchGain = null;
    scratchFilter = null;
  }, 1500);
}
