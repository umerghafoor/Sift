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

export const sounds = {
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
