import { useEffect, useRef } from "react";

// Confetti and sparks over the kitchen. One canvas, one animation loop that only runs while there is something to draw.
export type Burst = { x: number; y: number; kind: "confetti" | "sparks" | "coins"; count?: number };
type Listener = (b: Burst) => void;
const listeners = new Set<Listener>();
/** Throw a burst at a point given as a share of the layer (0..1 across, 0..1 down). */
export const burst = (b: Burst) => listeners.forEach((l) => l(b));

interface P { x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; life: number; max: number; color: string; shape: "rect" | "dot" | "coin"; g: number }
const COLORS = ["#ee6a12", "#e8a100", "#256849", "#a3263f", "#f5c518", "#2b7fb8", "#ffffff"];

export function FxLayer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const parts = useRef<P[]>([]);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const calm = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = () => { const r = cv.getBoundingClientRect(); const d = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.max(1, Math.round(r.width * d)); cv.height = Math.max(1, Math.round(r.height * d)); };
    size();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(size) : null;
    ro?.observe(cv);
    const c2 = cv.getContext("2d");

    let last = 0;
    const frame = (t: number) => {
      if (!c2) return;
      const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
      c2.clearRect(0, 0, cv.width, cv.height);
      const unit = cv.width / 700; // the kitchen is drawn 700 wide, so a particle looks the same on any screen
      parts.current = parts.current.filter((p) => p.life < p.max);
      for (const p of parts.current) {
        p.life += dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        const a = Math.max(0, 1 - p.life / p.max);
        c2.save(); c2.globalAlpha = Math.min(1, a * 1.6); c2.translate(p.x * unit, p.y * unit); c2.rotate(p.rot); c2.fillStyle = p.color;
        if (p.shape === "rect") c2.fillRect((-p.r * unit), (-p.r * 0.5 * unit), p.r * 2 * unit, p.r * unit);
        else if (p.shape === "coin") { c2.beginPath(); c2.ellipse(0, 0, p.r * unit, p.r * unit * Math.abs(Math.cos(p.life * 8)), 0, 0, Math.PI * 2); c2.fill(); }
        else { c2.beginPath(); c2.arc(0, 0, p.r * unit, 0, Math.PI * 2); c2.fill(); }
        c2.restore();
      }
      raf.current = parts.current.length ? requestAnimationFrame(frame) : null;
      if (!parts.current.length) c2.clearRect(0, 0, cv.width, cv.height);
    };

    const on: Listener = (b) => {
      if (calm) return;
      const w = 700, h = (cv.height / Math.max(1, cv.width)) * 700;
      const n = b.count ?? (b.kind === "confetti" ? 70 : b.kind === "coins" ? 14 : 24);
      for (let i = 0; i < n; i++) {
        const ang = b.kind === "confetti" ? -Math.PI / 2 + (Math.random() - 0.5) * 2.4 : Math.random() * Math.PI * 2;
        const sp = (b.kind === "confetti" ? 260 : 150) * (0.4 + Math.random() * 0.9);
        parts.current.push({
          x: b.x * w, y: b.y * h, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: b.kind === "sparks" ? 2 + Math.random() * 2 : 4 + Math.random() * 4,
          rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, life: 0, max: 1.1 + Math.random() * 0.9,
          color: b.kind === "coins" ? "#f5c518" : b.kind === "sparks" ? "#ffd27a" : COLORS[Math.floor(Math.random() * COLORS.length)],
          shape: b.kind === "confetti" ? "rect" : b.kind === "coins" ? "coin" : "dot", g: b.kind === "sparks" ? 120 : 420,
        });
      }
      if (raf.current === null) { last = 0; raf.current = requestAnimationFrame(frame); }
    };
    listeners.add(on);
    return () => { listeners.delete(on); ro?.disconnect(); if (raf.current !== null) cancelAnimationFrame(raf.current); };
  }, []);

  return <canvas ref={canvas} className="pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden="true" />;
}
