import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "framer-motion";

/** Split into user-perceived characters so Devanagari conjuncts and matras never appear half-formed. */
function graphemes(text: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  return Seg ? Array.from(new Seg("hi", { granularity: "grapheme" }).segment(text), (s) => s.segment) : Array.from(text);
}

/** Writes `text` out like handwriting once scrolled into view. Screen readers get the whole line immediately. */
export function Typewriter({ text, delay = 0.4, speed = 55, className }: { text: string; delay?: number; speed?: number; className?: string }) {
  const calm = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-10% 0px" });
  const chars = useRef(graphemes(text)).current;
  const [n, setN] = useState(calm ? chars.length : 0);

  useEffect(() => {
    if (calm) { setN(chars.length); return; }
    if (!inView) return;
    let i = 0;
    let tick: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      tick = setInterval(() => { i += 1; setN(i); if (i >= chars.length) clearInterval(tick); }, speed);
    }, delay * 1000);
    return () => { clearTimeout(start); if (tick) clearInterval(tick); };
  }, [inView, calm, chars, delay, speed]);

  return (
    <span ref={ref} className={className} aria-label={text} role="text">
      <span aria-hidden="true">{chars.slice(0, n).join("")}</span>
      {!calm && n < chars.length && <span aria-hidden="true" className="caret" />}
    </span>
  );
}
