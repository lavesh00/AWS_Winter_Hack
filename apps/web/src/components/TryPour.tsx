import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { band } from "../engine/arcade";
import { gapWords, pourRate, reaction } from "../engine/feel";
import { itemFor } from "../engine/scene";
import { sfx } from "../lib/sfx";
import { burst, FxLayer } from "./FxLayer";
import { Measure } from "./Measure";

const MAX = 4, STEP = 0.25, TBSP_L = 0.015;
const POOL = [1, 1.5, 2, 2, 2.5, 3]; // Dadi's "thoda sa" of ghee in this one-pour taster, in tablespoons; a different one each time you play

/**
 * One pour, right on the front page, with no sign-in: Dadi says "thoda sa ghee", you pour what you think she meant, then her answer
 * is revealed and she reacts. The same band rules as the real game decide how close you were. It is a taster, so it pays no XP.
 */
export function TryPour({ onMore }: { onMore: () => void }) {
  const calm = useReducedMotion();
  const [target, setTarget] = useState(() => POOL[Math.floor(Math.random() * POOL.length)]);
  const [value, setValue] = useState(0);
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState<{ b: ReturnType<typeof band> } | null>(null);
  const raf = useRef<number | null>(null);
  const loop = useRef<ReturnType<typeof sfx.pourLoop> | null>(null);
  const val = useRef(0);
  val.current = value;

  const stop = () => {
    if (raf.current !== null) { cancelAnimationFrame(raf.current); raf.current = null; }
    loop.current?.stop(); loop.current = null; setHolding(false);
  };
  useEffect(() => stop, []);

  const start = () => {
    if (done || raf.current !== null) return;
    sfx.unlock(); setHolding(true); loop.current = sfx.pourLoop();
    const t0 = performance.now(); let prev = t0, exact = val.current, shown = val.current;
    const frame = (t: number) => {
      exact = Math.min(MAX, exact + MAX * pourRate(t - t0) * ((t - prev) / 1000)); prev = t;
      const q = Math.round(exact / STEP) * STEP;
      if (q !== shown) { shown = q; setValue(q); sfx.tick(); loop.current?.set(q / MAX); }
      if (exact >= MAX) { stop(); return; }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  };

  const lock = () => {
    stop(); sfx.lock();
    const b = band(value * TBSP_L, target * TBSP_L);
    const r = reaction({ band: b.id, poured: { value, unit: "tbsp" }, target: { label: `${target} tbsp`, value: target, unit: "tbsp", source: "dadi" } });
    window.setTimeout(() => {
      setDone({ b });
      sfx[r.sound]();
      if (r.party === "big") burst({ x: 0.5, y: 0.4, kind: "confetti" });
      else if (r.party === "small") burst({ x: 0.5, y: 0.5, kind: "sparks" });
    }, calm ? 0 : 500);
    sfx.drum(5);
  };

  const again = () => { setDone(null); setValue(0); setTarget((t) => { const rest = POOL.filter((x) => x !== t); return rest[Math.floor(Math.random() * rest.length)]; }); };
  const react = done ? reaction({ band: done.b.id, poured: { value, unit: "tbsp" }, target: { label: `${target} tbsp`, value: target, unit: "tbsp", source: "dadi" } }) : null;
  const ml = Math.round(value * 15);

  return (
    <div className="ticket relative overflow-hidden bg-paper p-5 sm:p-7">
      <FxLayer />
      <div className="grid gap-6 md:grid-cols-[1fr_1.1fr] md:items-center">
        <div>
          <p className="font-hand text-2xl text-halwa">Try it. No sign-in.</p>
          <h2 className="text-3xl leading-tight">Dadi says <span lang="hi" className="font-hand text-4xl text-halwa">&ldquo;थोड़ा सा घी&rdquo;</span></h2>
          <p className="mt-2 text-lg">How much did she mean? Hold the jar, let go when it looks right, then see her amount.</p>
          <p className="mt-3 min-h-8 text-2xl tabular-nums" aria-live="polite"><strong>{value} tbsp</strong> <span className="text-base text-kadhai-soft">about {ml} ml</span></p>
          {!done ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" aria-label="Hold to pour the ghee"
                className={`flex min-h-16 min-w-52 touch-none select-none items-center justify-center gap-2 rounded-2xl border-2 border-kadhai px-6 font-display text-xl text-kohra transition-all active:scale-[0.98] ${holding ? "bg-gajar shadow-inner" : "bg-gajar/90 shadow-[4px_4px_0_0_rgba(30,34,41,.3)]"}`}
                onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* still works */ } start(); }} onPointerUp={stop} onPointerCancel={stop}
                onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); } }} onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") stop(); }}>
                {holding ? "Pouring..." : value > 0 ? "Hold to pour more" : "Hold to pour"}
              </button>
              <button className="btn btn-kadhai !min-h-14 !px-6" disabled={value <= 0} onClick={lock}>Lock it in</button>
            </div>
          ) : (
            <AnimatePresence>
              <motion.div className="mt-3" initial={calm ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <p className="font-display text-4xl leading-none" style={{ color: done.b.id === "Far" || done.b.id === "Andaaz" ? "#a1271d" : "#256849" }}>{done.b.id === "Shabaash" ? "Shabaash!" : done.b.id} <span lang="hi" className="text-2xl">{done.b.labelHi}</span></p>
                <p className="mt-2 text-lg">Dadi&rsquo;s amount: <strong>{target} tbsp</strong> ({Math.round(target * 15)} ml). You were <strong>{gapWords(value, target)}</strong>.</p>
                {react && <p className="mt-1 font-hand text-2xl" lang="hi">{react.hi}</p>}
                <p className="mt-1 text-xs text-kadhai-soft">This taster uses a made-up amount and pays no XP. In the real game the amount is Dadi&rsquo;s own, from her video.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button className="btn btn-gajar" onClick={again}>Another pour</button>
                  <button className="btn btn-ghost" onClick={onMore}>Cook the whole recipe</button>
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </div>
        <div className="mx-auto w-full max-w-sm">
          <Measure unit="tbsp" value={value} max={MAX} item={itemFor("ghee")} katoriL={0.15} />
          {done && <p className="mt-1 text-center text-sm text-kadhai-soft">Your pour. Dadi&rsquo;s was {target} tbsp.</p>}
        </div>
      </div>
    </div>
  );
}
