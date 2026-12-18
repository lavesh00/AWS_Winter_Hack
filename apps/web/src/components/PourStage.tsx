import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import type { Answer, Stage } from "../engine/arcade";
import { describeRung, formatVolume, toLiters } from "../engine/measures";
import { buzz, clink, pourLevel, startPour, stopPour, thud } from "../lib/sound";
import { useSandbox } from "../store/sandbox";
import * as A from "../store/arcade";
import { TINT, tintFor } from "./Katori";
import { StampVerdict, type VerdictTone } from "./ui/StampVerdict";
import { HandNote } from "./ui/HandNote";
import { VesselGlyph, VESSEL_HI, vesselFor } from "./ui/VesselGlyph";

type PourDef = Stage["pours"][number];
const POWDERS = new Set(["sugar", "haldi", "masala", "gajar"]);
const W = 320, H = 320, CX = 160, RIM_Y = 118, RX = 112, BOTTOM = 266, TOP_L = 128, BOT_L = 252;
const levelY = (l: number) => BOT_L - Math.max(0, Math.min(1, l)) * (BOT_L - TOP_L);

/* ---- "the reference line fades": what you saw of Dadi's line on earlier runs. Display only; scoring never reads it. ---- */
const GHOST_KEY = "thodasa.ghost.v1";
type Ghost = Record<string, { value: number; unit: string; plays: number; source: string }>;
const readGhost = (): Ghost => { try { return JSON.parse(localStorage.getItem(GHOST_KEY) ?? "{}") as Ghost; } catch { return {}; } };
const writeGhost = (id: string, a: Answer) => {
  try { const g = readGhost(); g[id] = { value: a.target.value, unit: a.target.unit, plays: (g[id]?.plays ?? 0) + 1, source: a.target.source }; localStorage.setItem(GHOST_KEY, JSON.stringify(g)); } catch { /* private mode */ }
};
/** Opacity of the ghost line: strong on the second look, gone by the fourth. You end up pouring from memory. */
const ghostAlpha = (plays: number) => (plays <= 0 || plays >= 4 ? 0 : [0, 0.62, 0.3, 0.12][plays]);

interface Sim {
  value: number; max: number; step: number; pouring: boolean; tilt: number; powder: boolean; color: string; calm: boolean;
  disp: number; vel: number; amp: number; t: number; parts: { x: number; y: number; vy: number; r: number }[]; reveal: number;
  active: boolean; target: number | null; dashed: boolean; ghost: { level: number; alpha: number } | null; held: number; lastQuarter: number; night: boolean;
}

function draw(g: CanvasRenderingContext2D, s: Sim) {
  g.clearRect(0, 0, W, H);
  const ink = "#22112f";
  // the table: a gingham cloth
  g.fillStyle = "#fff3dc"; g.fillRect(0, 262, W, H - 262);
  g.fillStyle = "rgba(211,32,47,.55)";
  for (let x = 0; x < W; x += 24) if ((x / 24) % 2 === 0) g.fillRect(x, 262, 24, H - 262);
  for (let y = 262; y < H; y += 24) if (((y - 262) / 24) % 2 === 0) g.fillRect(0, y, W, 24);
  g.fillStyle = "#22112f"; g.fillRect(0, 259, W, 4);
  g.fillStyle = "rgba(0,0,0,.22)"; g.beginPath(); g.ellipse(CX, 270, RX + 10, 9, 0, 0, Math.PI * 2); g.fill();
  // bowl body
  const steel = g.createLinearGradient(CX - RX, 0, CX + RX, 0);
  steel.addColorStop(0, "#8d8470"); steel.addColorStop(0.25, "#d8d0bb"); steel.addColorStop(0.55, "#b4ab95"); steel.addColorStop(1, "#7a715e");
  g.beginPath(); g.ellipse(CX, RIM_Y, RX, BOTTOM - RIM_Y, 0, 0, Math.PI); g.closePath();
  g.fillStyle = steel; g.fill();
  // back rim + interior wall
  g.beginPath(); g.ellipse(CX, RIM_Y, RX, 24, 0, 0, Math.PI * 2); g.fillStyle = "#6f6757"; g.fill();
  // liquid, clipped to the bowl
  g.save();
  g.beginPath(); g.ellipse(CX, RIM_Y, RX - 6, BOTTOM - RIM_Y - 6, 0, 0, Math.PI); g.closePath(); g.clip();
  const surfY = levelY(s.disp);
  const slope = Math.max(-0.5, Math.min(0.5, s.tilt * 0.012));
  g.beginPath(); g.moveTo(CX - RX, H);
  for (let x = CX - RX; x <= CX + RX; x += 5) g.lineTo(x, surfY + (x - CX) * slope + (s.calm ? 0 : Math.sin(x * 0.055 + s.t * 5) * s.amp));
  g.lineTo(CX + RX, H); g.closePath();
  g.fillStyle = s.color; g.fill();
  g.fillStyle = "rgba(255,255,255,.22)"; g.fillRect(CX - RX, surfY - 3 + 0, RX * 2, 3);
  // inner shading so it reads as a bowl, not a bar chart
  const sh = g.createLinearGradient(CX - RX, 0, CX + RX, 0); sh.addColorStop(0, "rgba(0,0,0,.28)"); sh.addColorStop(0.3, "rgba(0,0,0,0)"); sh.addColorStop(0.8, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.3)");
  g.fillStyle = sh; g.fillRect(CX - RX, RIM_Y, RX * 2, BOTTOM - RIM_Y);
  g.restore();
  // surface ellipse (seen from slightly above)
  if (s.disp > 0.02) {
    const t = (surfY - RIM_Y) / (BOTTOM - RIM_Y), hw = (RX - 6) * Math.sqrt(Math.max(0.01, 1 - t * t));
    g.beginPath(); g.ellipse(CX, surfY, hw, hw * 0.2, 0, 0, Math.PI * 2); g.fillStyle = "rgba(255,255,255,.18)"; g.fill();
  }
  // brass target line: only once Dadi's (or the AI's) amount has been revealed
  const lineAt = (level: number, alpha: number, dashed: boolean, reveal = 1) => {
    const y = levelY(level), t = (y - RIM_Y) / (BOTTOM - RIM_Y), hw = RX * Math.sqrt(Math.max(0.01, 1 - t * t)) + 16;
    g.save(); g.globalAlpha = alpha; g.strokeStyle = "#ffd66b"; g.lineWidth = 4; g.lineCap = "round"; g.setLineDash(dashed ? [9, 8] : []);
    g.beginPath(); g.moveTo(CX - hw, y); g.lineTo(CX - hw + 2 * hw * reveal, y); g.stroke();
    g.setLineDash([]); g.fillStyle = "#ffd66b"; g.beginPath(); g.arc(CX + hw, y, 5 * reveal, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(CX - hw, y, 5, 0, Math.PI * 2); g.fill();
    g.restore();
  };
  if (s.ghost && s.target === null) lineAt(s.ghost.level, s.ghost.alpha, true);
  // worn steel: front lip, scratches, highlight
  g.strokeStyle = ink; g.lineWidth = 3.5; g.lineJoin = "round";
  g.beginPath(); g.ellipse(CX, RIM_Y, RX, BOTTOM - RIM_Y, 0, 0, Math.PI); g.stroke();
  g.beginPath(); g.ellipse(CX, RIM_Y, RX, 24, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 5; g.lineCap = "round";
  g.beginPath(); g.ellipse(CX, RIM_Y, RX - 14, BOTTOM - RIM_Y - 16, 0, Math.PI * 0.78, Math.PI * 0.9); g.stroke();
  g.strokeStyle = "rgba(60,50,30,.28)"; g.lineWidth = 1;
  for (const [a, b] of [[0.3, 0.42], [0.55, 0.66], [0.7, 0.74]] as const) { g.beginPath(); g.ellipse(CX, RIM_Y, RX - 8, BOTTOM - RIM_Y - 10, 0, Math.PI * a, Math.PI * b); g.stroke(); }
  if (s.target !== null) lineAt(s.target, 1, s.dashed, s.reveal);
  // the pour
  if (s.active && s.value < s.max) {
    const sx = CX + 26, ty = surfY - 2;
    if (s.powder) {
      g.fillStyle = s.color; g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 1;
      for (const p of s.parts) { g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill(); g.stroke(); }
    } else {
      const wob = s.calm ? 0 : Math.sin(s.t * 24) * 1.2;
      g.strokeStyle = s.color; g.lineWidth = 9; g.lineCap = "round";
      g.beginPath(); g.moveTo(sx + wob, 38); g.quadraticCurveTo(sx - 4, 90, CX + 20 + wob, ty); g.stroke();
      g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(sx - 2 + wob, 42); g.quadraticCurveTo(sx - 6, 90, CX + 17 + wob, ty); g.stroke();
      if (!s.calm) { g.fillStyle = s.color; for (let i = 0; i < 5; i++) { const a = s.t * 9 + i * 1.7; g.beginPath(); g.arc(CX + 20 + Math.cos(a) * (6 + i * 3), ty - Math.abs(Math.sin(a * 1.3)) * 9, 1.8, 0, Math.PI * 2); g.fill(); } }
    }
    // a lota tipping, drawn with the same ink
    g.save(); g.translate(sx + 6, 26); g.rotate(-0.55); g.fillStyle = "#c9a24a"; g.strokeStyle = ink; g.lineWidth = 3;
    g.beginPath(); g.ellipse(0, 0, 24, 16, 0, 0, Math.PI * 2); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-18, 6); g.lineTo(-34, 14); g.stroke(); g.restore();
  }
}

/** The pour vessel. Hold the button, hold Space, or tilt your phone; or use the slider and the Less/More buttons. Same call, same scoring. */
export function PourStage({ pour, done, runKey, onResult }: { pour: PourDef; done: Answer | null; runKey: number; onResult: (a: Answer) => void }) {
  const s = useSandbox();
  const calm = !!useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const raf = useRef(0);
  const lastT = useRef(0);
  const tiltOnRef = useRef(false);
  const visible = useRef(true);
  const tint = tintFor(pour.ingredient);
  const color = TINT[tint].fill;
  const powder = POWDERS.has(tint);
  const [value, setValue] = useState(done ? done.poured.value : 0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [tiltOn, setTiltOn] = useState(false);
  const [tiltOk, setTiltOk] = useState(false);
  const [ghost] = useState(() => readGhost()[pour.andaazId] ?? null);
  void runKey;

  const sim = useRef<Sim>({
    value: done ? done.poured.value : 0, max: pour.max, step: pour.step, pouring: false, tilt: 0, powder, color, calm,
    disp: done ? done.poured.value / pour.max : 0, vel: 0, amp: 0, t: 0, parts: [], reveal: done ? 1 : 0,
    target: done ? done.target.value / pour.max : null, dashed: done ? done.target.source !== "dadi" : false,
    active: false, ghost: null, held: 0, lastQuarter: 0, night: document.documentElement.dataset.theme === "night", 
  });
  const sy = sim.current;
  sy.max = pour.max; sy.step = pour.step; sy.powder = powder; sy.color = color; sy.calm = calm;
  sy.ghost = !done && ghost && ghost.unit === pour.unit && ghostAlpha(ghost.plays) > 0 ? { level: ghost.value / pour.max, alpha: ghostAlpha(ghost.plays) } : null;
  sy.target = done ? done.target.value / pour.max : null; sy.dashed = done ? done.target.source !== "dadi" : false;

  const render = useCallback(() => {
    const c = canvas.current; if (!c) return;
    const g = c.getContext("2d"); if (!g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    sim.current.night = document.documentElement.dataset.theme === "night";
    draw(g, sim.current);
  }, []);

  const frame = useCallback((now: number) => {
    const S = sim.current; const dt = Math.min(0.05, (now - (lastT.current || now - 16)) / 1000);
    lastT.current = now;
    S.t += dt;
    const tiltPour = tiltOnRef.current && S.tilt > 20;
    const active = (S.pouring || tiltPour) && S.value < S.max;
    S.active = active;
    if (active) {
      S.held += dt;
      const rate = (S.max / 5.5) * Math.min(1, 0.35 + S.held * 0.9) * (tiltPour && !S.pouring ? Math.min(1, (S.tilt - 20) / 40) : 1);
      S.value = Math.min(S.max, S.value + rate * dt);
      if (S.value >= S.max) { S.pouring = false; buzz(30); stopPour(); }
      const q = Math.floor((S.value / S.max) * 4);
      if (q > S.lastQuarter) { buzz(8); S.lastQuarter = q; }
      if (S.powder && !S.calm) for (let i = 0; i < 3; i++) S.parts.push({ x: CX + 26 + (Math.random() - 0.5) * 10, y: 40, vy: 120 + Math.random() * 80, r: 1.6 + Math.random() * 1.6 });
      pourLevel(S.value / S.max, S.powder);
      setValue(Math.round(S.value * 100) / 100);
    } else S.held = 0;
    const target = S.value / S.max;
    if (S.calm) { S.disp = target; S.vel = 0; S.amp = 0; }
    else {
      S.vel += ((target - S.disp) * 90 - S.vel * 11) * dt; S.disp += S.vel * dt;
      S.amp = active ? Math.min(5, S.amp + dt * 14) : S.amp * Math.exp(-dt * 2.6);
    }
    const sY = levelY(S.disp);
    S.parts = S.parts.filter((p) => { p.y += p.vy * dt; p.vy += 260 * dt; return p.y < sY; });
    if (S.target !== null && S.reveal < 1) S.reveal = Math.min(1, S.reveal + dt * 2.2);
    render();
    const more = active || S.parts.length > 0 || Math.abs(target - S.disp) > 0.002 || Math.abs(S.vel) > 0.01 || S.amp > 0.1 || (S.target !== null && S.reveal < 1);
    raf.current = more && visible.current ? requestAnimationFrame(frame) : 0;
  }, [render]);
  tiltOnRef.current = tiltOn;

  const kick = useCallback(() => { if (!raf.current) { lastT.current = performance.now(); raf.current = requestAnimationFrame(frame); } }, [frame]);

  useEffect(() => { render(); kick(); });
  useEffect(() => {
    const el = canvas.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { visible.current = e.isIntersecting; if (e.isIntersecting) kick(); });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf.current); raf.current = 0; stopPour(); };
  }, [kick]);

  const begin = () => {
    if (done || sim.current.pouring || sim.current.value >= sim.current.max) return;
    sim.current.pouring = true; startPour(powder); kick();
  };
  const end = () => {
    if (!sim.current.pouring) return;
    sim.current.pouring = false; stopPour();
    setSaid(`${Math.round(sim.current.value * 100) / 100} ${pour.unit} poured`); kick();
  };
  const set = (v: number) => {
    const n = Math.max(0, Math.min(pour.max, Math.round(v * 100) / 100));
    sim.current.value = n; sim.current.lastQuarter = Math.floor((n / pour.max) * 4); setValue(n); setSaid(`${n} ${pour.unit}`); kick();
  };

  // Tilt to pour: the phone is the vessel. iOS asks for permission on a tap; everywhere else it just works.
  useEffect(() => {
    if (!tiltOn) { sim.current.tilt = 0; return; }
    const on = (e: DeviceOrientationEvent) => { sim.current.tilt = Math.abs(e.gamma ?? 0); kick(); };
    window.addEventListener("deviceorientation", on);
    return () => { window.removeEventListener("deviceorientation", on); sim.current.tilt = 0; };
  }, [tiltOn, kick]);
  useEffect(() => { setTiltOk(typeof window !== "undefined" && "DeviceOrientationEvent" in window && window.matchMedia("(pointer: coarse)").matches); }, []);
  const toggleTilt = async () => {
    if (tiltOn) { setTiltOn(false); return; }
    const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<"granted" | "denied"> };
    try { if (D.requestPermission && (await D.requestPermission()) !== "granted") return; } catch { return; }
    setTiltOn(true);
  };

  const submit = async () => {
    sim.current.pouring = false; stopPour(); setBusy(true); setErr(null);
    const r = await A.pour(pour.andaazId, value);
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    writeGhost(pour.andaazId, r.result);
    const good = r.result.band === "Perfect" || r.result.band === "Shabaash";
    if (good) { clink(); buzz([18, 50, 18]); } else { thud(); buzz(40); }
    sim.current.target = r.result.target.value / pour.max; sim.current.dashed = r.result.target.source !== "dadi"; sim.current.reveal = 0; kick();
    onResult(r.result);
  };

  const litres = toLiters(value, pour.unit, s.settings);
  const vessel = vesselFor(pour.unit);
  const targetPct = done ? (levelY(done.target.value / pour.max) / H) * 100 : null;

  return (
    <div className="relative">
      <div className="dots relative mx-auto w-full max-w-[26rem] overflow-hidden rounded-[18px_26px_16px_24px] border-[3px] border-kadhai bg-[#0b6f7a] shadow-[5px_5px_0_0_#22112f]">
        <canvas ref={canvas} className="block h-auto w-full touch-none select-none" style={{ aspectRatio: `${W} / ${H}` }}
          role="img" aria-label={`${pour.ingredient ?? "Amount"} poured so far: ${value} ${pour.unit}`}
          onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); begin(); }} onPointerUp={end} onPointerCancel={end} />
        {done && targetPct !== null && (
          <div className="pointer-events-none absolute right-1 flex -translate-y-1/2 items-center gap-1" style={{ top: `${targetPct}%` }}>
            <HandNote tilt={-4} className="rounded bg-paper px-1.5 text-lg">{done.target.source === "dadi" ? "Dadi" : "AI ~"}</HandNote>
          </div>
        )}
        {!done && sy.ghost && <p className="note pointer-events-none absolute right-1 rounded bg-paper px-1 text-sm text-kadhai-soft" style={{ top: `${(levelY(sy.ghost.level) / H) * 100}%`, opacity: sy.ghost.alpha + 0.3 }}>pichli baar</p>}
        <div className="absolute left-1 top-1 flex flex-col items-center" aria-hidden="true"><span className="rounded bg-paper/90 px-1"><VesselGlyph vessel={vessel} fill={Math.min(1, value / pour.max)} tint={color} size={42} /></span><span className="deva text-xs text-cream">{VESSEL_HI[vessel]}</span></div>
      </div>

      <p className="mono mt-2 text-center text-xl" aria-hidden="true">
        {done ? done.poured.value : value} {pour.unit}{litres !== null ? <span className="text-kadhai-soft"> · {formatVolume(litres)}</span> : null}
      </p>
      <p className="sr-only" role="status" aria-live="polite">{said}</p>

      {!done && (
        <div className="mt-4 grid gap-3">
          <button className="btn btn-gajar min-h-16 w-full touch-none select-none !text-lg" aria-describedby={`hint-${pour.andaazId}`}
            onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); begin(); }} onPointerUp={end} onPointerCancel={end} onPointerLeave={end}
            onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); begin(); } }}
            onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); end(); } }}>
            Daalo <span className="aside text-base font-normal">(hold)</span>
          </button>
          <p id={`hint-${pour.andaazId}`} className="text-center text-sm text-kadhai-soft">Hold the button, hold Space, or press and hold the katori. Let go when it looks like her amount.</p>
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost !min-h-11 !px-4" onClick={() => set(value - pour.step)} aria-label={`Less, minus ${pour.step} ${pour.unit}`}>Kam</button>
            <label className="sr-only" htmlFor={`pour-${pour.andaazId}`}>Amount in {pour.unit}</label>
            <input id={`pour-${pour.andaazId}`} type="range" className="min-h-11 w-full accent-[var(--color-steel-deep)]" min={0} max={pour.max} step={pour.step} value={value} onChange={(e) => set(Number(e.target.value))} />
            <button className="btn btn-ghost !min-h-11 !px-4" onClick={() => set(value + pour.step)} aria-label={`More, plus ${pour.step} ${pour.unit}`}>Aur</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn btn-kadhai" disabled={busy} onClick={() => void submit()}>{busy ? "Dekh rahe hain..." : "Dekhein, kitna hua"}</button>
            {tiltOk && <button className="btn btn-ghost !min-h-11" aria-pressed={tiltOn} onClick={() => void toggleTilt()}>{tiltOn ? "Tilt se daalna: on" : "Tilt se daalo"}</button>}
          </div>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-halwa">{err}</p>}
    </div>
  );
}

const SAME = (a: Answer) => a.poured.unit === a.target.unit;
export function verdictOf(a: Answer): { text: string; tone: VerdictTone; over: boolean | null } {
  const over = SAME(a) ? (a.poured.value > a.target.value ? true : a.poured.value < a.target.value ? false : null) : null;
  switch (a.band) {
    case "Perfect": case "Shabaash": return { text: "Bilkul Dadi jaisa", tone: "good", over };
    case "Close": return { text: over === true ? "Thoda kam" : "Thoda aur", tone: "near", over };
    case "Andaaz": return { text: over === true ? "Bas bas bas!" : "Thoda aur daalo", tone: "near", over };
    default: return { text: over === true ? "Arre, itna?!" : "Arre, itna kam?!", tone: "far", over };
  }
}

/** What happens after you let go: the stamp, then the gap between your line and hers in words and numbers. */
export function Reveal({ a }: { a: Answer }) {
  const s = useSandbox();
  const t = a.target, v = verdictOf(a);
  const pretty = describeRung({ label: t.label, value: t.value, unit: t.unit }, s.settings);
  const dadi = t.source === "dadi";
  return (
    <div className="mt-5 rounded-[14px_20px_12px_18px] border-2 border-kadhai bg-paper p-4" role="status">
      <div className="flex flex-wrap items-center gap-4">
        <StampVerdict text={v.text} hi={a.bandHi} tone={v.tone} size={86} />
        <div className="min-w-0 flex-1">
          <p className="mono text-sm text-kadhai-soft">{a.band} · +{a.points} points</p>
          <p className="mt-1">You poured <strong className="mono">{a.poured.value} {a.poured.unit}</strong>.</p>
          <p>{dadi ? "Dadi's amount" : "The AI's estimate"}: <strong className="mono">{dadi ? "" : "~"}{pretty}</strong>.</p>
        </div>
      </div>
      <p className="mt-3">
        {dadi ? <span className="chip" style={{ color: "var(--color-pudina)" }}>Dadi verified · solid brass line</span>
          : <span className="chip" style={{ color: "var(--warn)" }}>AI estimate, not yet checked by Dadi · dashed line</span>}
      </p>
    </div>
  );
}
