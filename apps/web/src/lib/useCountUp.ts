import { useEffect, useState } from "react";

/** A number that counts up to its target, the way a scoreboard does. With reduced motion it just shows the target. */
export function useCountUp(to: number, ms = 900, delayMs = 0): number {
  const calm = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [v, setV] = useState(calm ? to : 0);
  useEffect(() => {
    if (calm) { setV(to); return; }
    let raf = 0, started = 0;
    const from = 0;
    const id = window.setTimeout(() => {
      const tick = (t: number) => {
        started ||= t;
        const k = Math.min(1, (t - started) / ms);
        setV(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, delayMs);
    return () => { window.clearTimeout(id); cancelAnimationFrame(raf); };
  }, [to, ms, delayMs, calm]);
  return v;
}
