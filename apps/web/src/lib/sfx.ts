// Sound and touch for the game, made with the Web Audio API so there is nothing to download and nothing to license.
// Every sound is a few oscillators or a burst of filtered noise. Sound starts only after a tap (browsers insist), can be muted, and
// the choice is remembered. On a phone a short buzz accompanies the big moments. Nothing here ever changes a score.
import { useSyncExternalStore } from "react";

const KEY = "thodasa.mute";
let muted = typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "1";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem(KEY, m ? "1" : "0"); } catch { /* private mode: the choice just is not remembered */ }
  if (m) stopAll();
  emit();
}
export const useMuted = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, isMuted, () => false);

let ctx: AudioContext | null = null;
const live = new Set<() => void>();
function ac(): AudioContext | null {
  if (muted || typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}
const stopAll = () => { [...live].forEach((s) => s()); live.clear(); };

function tone(freq: number, dur: number, { type = "sine", gain = 0.12, at = 0, to }: { type?: OscillatorType; gain?: number; at?: number; to?: number } = {}) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

function noiseBuffer(c: AudioContext, seconds = 1): AudioBuffer {
  const b = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** Looping filtered noise: a pour (rising with the level) or a sizzle (louder with the flame). Returns a handle to steer and stop it. */
function loopNoise(kind: "pour" | "sizzle") {
  const c = ac();
  if (!c) return { set: (_x: number) => undefined, stop: () => undefined };
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 1.5); src.loop = true;
  const f = c.createBiquadFilter(), g = c.createGain();
  f.type = kind === "pour" ? "bandpass" : "highpass";
  f.frequency.value = kind === "pour" ? 500 : 3500;
  f.Q.value = kind === "pour" ? 4 : 0.7;
  g.gain.value = 0.0001;
  src.connect(f).connect(g).connect(c.destination);
  src.start();
  g.gain.exponentialRampToValueAtTime(kind === "pour" ? 0.07 : 0.025, c.currentTime + 0.08);
  let done = false;
  const stop = () => {
    if (done) return; done = true;
    try { g.gain.cancelScheduledValues(c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.1); src.stop(c.currentTime + 0.12); } catch { /* already stopped */ }
    live.delete(stop);
  };
  live.add(stop);
  return {
    /** 0..1: how full (pour) or how hot (sizzle). */
    set: (x: number) => {
      const v = Math.max(0, Math.min(1, x));
      if (kind === "pour") { f.frequency.setTargetAtTime(420 + v * 1500, c.currentTime, 0.05); g.gain.setTargetAtTime(0.05 + 0.04 * v, c.currentTime, 0.05); }
      else g.gain.setTargetAtTime(0.01 + 0.05 * v, c.currentTime, 0.08);
    },
    stop,
  };
}

export const buzz = (pattern: number | number[]) => { if (!muted && typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern); };

export const sfx = {
  /** Call from the first tap so the browser lets sound play. */
  unlock: () => { ac(); },
  tap: () => tone(620, 0.06, { type: "triangle", gain: 0.08 }),
  tick: () => tone(1100, 0.03, { type: "square", gain: 0.035 }),
  pourLoop: () => loopNoise("pour"),
  sizzleLoop: () => loopNoise("sizzle"),
  /** The jar is set down: the amount is locked in. */
  lock: () => { tone(220, 0.12, { type: "triangle", gain: 0.14, to: 110 }); buzz(18); },
  /** A drum roll before the reveal. */
  drum: (n = 8) => { for (let i = 0; i < n; i++) tone(180 + i * 14, 0.05, { type: "triangle", gain: 0.05 + i * 0.006, at: i * 0.07 }); },
  perfect: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, { type: "triangle", gain: 0.12, at: i * 0.09 })); tone(1568, 0.5, { type: "sine", gain: 0.06, at: 0.36 }); buzz([20, 40, 20, 40, 60]); },
  good: () => { [523, 659, 784].forEach((f, i) => tone(f, 0.22, { type: "triangle", gain: 0.1, at: i * 0.09 })); buzz([20, 30, 20]); },
  meh: () => { tone(392, 0.2, { type: "triangle", gain: 0.1 }); tone(330, 0.26, { type: "triangle", gain: 0.1, at: 0.14 }); buzz(30); },
  oops: () => { tone(196, 0.28, { type: "sawtooth", gain: 0.07, to: 130 }); tone(147, 0.36, { type: "sawtooth", gain: 0.06, at: 0.16, to: 98 }); buzz([60, 40, 90]); },
  star: (i: number) => tone(660 + i * 180, 0.3, { type: "triangle", gain: 0.12 }),
  fanfare: () => { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, { type: "triangle", gain: 0.11, at: i * 0.11 })); [523, 659, 784].forEach((f) => tone(f, 0.9, { type: "sine", gain: 0.05, at: 0.6 })); buzz([30, 50, 30, 50, 120]); },
  combo: (n: number) => tone(520 + Math.min(n, 8) * 70, 0.14, { type: "square", gain: 0.05 }),
};

export type Sfx = typeof sfx;
