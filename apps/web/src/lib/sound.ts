import { useSyncExternalStore } from "react";

/*
 * Procedural kitchen sound. No samples: everything is built from filtered noise and a few oscillators, so it costs bytes of code, not of assets.
 * Off by default. It can only start from a user gesture (the nav speaker button) and it mutes when the tab loses focus.
 */
const KEY = "thodasa.sound";
const listeners = new Set<() => void>();
let on = false;
try { on = localStorage.getItem(KEY) === "1"; } catch { /* private mode */ }

let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
let master: GainNode | null = null;

function audio(): AudioContext | null {
  if (!on) return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (ctx) void (document.hidden ? ctx.suspend() : on ? ctx.resume() : undefined); });
}

export function setSound(v: boolean) {
  on = v;
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* private mode */ }
  if (v) { audio(); chime(); } else { stopPour(); void ctx?.suspend(); }
  listeners.forEach((l) => l());
}

export function useSound(): [boolean, () => void] {
  const v = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => on, () => false);
  return [v, () => setSound(!on)];
}

function noise(c: AudioContext) { const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s; }

/* The pour: band-passed noise whose centre frequency climbs as the vessel fills. It really does, in real life. */
let pourNodes: { src: AudioBufferSourceNode; f: BiquadFilterNode; g: GainNode } | null = null;
export function startPour(powder = false) {
  const c = audio(); if (!c || !master || pourNodes) return;
  const src = noise(c), f = c.createBiquadFilter(), g = c.createGain();
  f.type = "bandpass"; f.frequency.value = powder ? 3200 : 500; f.Q.value = powder ? 0.7 : 2.2;
  g.gain.value = 0; g.gain.linearRampToValueAtTime(powder ? 0.16 : 0.3, c.currentTime + 0.08);
  src.connect(f).connect(g).connect(master); src.start();
  pourNodes = { src, f, g };
}
export function pourLevel(level: number, powder = false) {
  if (!ctx || !pourNodes) return;
  const hz = powder ? 3000 + level * 1200 : 420 + level * 1500;
  pourNodes.f.frequency.setTargetAtTime(hz, ctx.currentTime, 0.05);
}
export function stopPour() {
  if (!ctx || !pourNodes) return;
  const n = pourNodes; pourNodes = null;
  n.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  setTimeout(() => { try { n.src.stop(); } catch { /* already stopped */ } }, 300);
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, slideTo?: number) {
  const c = audio(); if (!c || !master) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, c.currentTime + when);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + when + dur);
  g.gain.setValueAtTime(0, c.currentTime + when);
  g.gain.linearRampToValueAtTime(gain, c.currentTime + when + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + when + dur);
  o.connect(g).connect(master); o.start(c.currentTime + when); o.stop(c.currentTime + when + dur + 0.05);
}

/** Steel on steel: two inharmonic partials, fast decay. For a pour within a hair of hers. */
export function clink() { tone(2380, 0.5, "sine", 0.22); tone(3510, 0.35, "sine", 0.1, 0.004); tone(1180, 0.6, "sine", 0.08); }
/** A softer, lower knock for a miss. */
export function thud() { tone(160, 0.22, "sine", 0.3, 0, 70); }
export function chime() { tone(880, 0.25, "sine", 0.08); tone(1320, 0.3, "sine", 0.06, 0.07); }

/** Tadka: a short burst of high-passed noise with a crackling envelope. For finishing a recipe. */
export function sizzle() {
  const c = audio(); if (!c || !master) return;
  const src = noise(c), f = c.createBiquadFilter(), g = c.createGain();
  f.type = "highpass"; f.frequency.value = 4200;
  const t = c.currentTime; g.gain.setValueAtTime(0, t);
  for (let i = 0; i < 18; i++) g.gain.linearRampToValueAtTime(0.05 + Math.random() * 0.12, t + i * 0.07 + 0.02), g.gain.linearRampToValueAtTime(0.01, t + i * 0.07 + 0.05);
  g.gain.linearRampToValueAtTime(0, t + 1.5);
  src.connect(f).connect(g).connect(master); src.start(); src.stop(t + 1.6);
}

/** Paper rustle on a step change. */
export function rustle() {
  const c = audio(); if (!c || !master) return;
  const src = noise(c), f = c.createBiquadFilter(), g = c.createGain();
  f.type = "bandpass"; f.frequency.value = 2400; f.Q.value = 0.5;
  const t = c.currentTime; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
  src.connect(f).connect(g).connect(master); src.start(); src.stop(t + 0.3);
}

export function buzz(ms: number | number[]) { try { navigator.vibrate?.(ms); } catch { /* unsupported */ } }
