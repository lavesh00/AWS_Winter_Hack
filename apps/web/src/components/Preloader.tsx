import { useEffect, useState } from "react";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { DadiScene } from "./DadiScene";
import { Bunting } from "./ui/Marks";

const SEEN = "thodasa.preloader.seen";
const MS = 3200; // long enough to watch the ghee rise, short enough never to trap anyone

/** Full-screen opener shown once per browser tab. Dadi fills with ghee as the page "loads". Skipped for reduced-motion users and on repeat visits. */
export function Preloader() {
  const calm = useReducedMotion();
  const [show, setShow] = useState(() => {
    try { return !sessionStorage.getItem(SEEN); } catch { return true; }
  });
  const fill = useMotionValue(0);
  const drift = useMotionValue(0);

  const done = () => {
    try { sessionStorage.setItem(SEEN, "1"); } catch { /* private mode: fine */ }
    setShow(false);
  };

  useEffect(() => {
    if (!show) return;
    if (calm) { done(); return; }
    document.body.style.overflow = "hidden";
    const f = animate(fill, 1, { duration: MS / 1000, ease: [0.45, 0.05, 0.3, 1] });
    const d = animate(drift, 1, { duration: MS / 1000, ease: "linear" });
    const end = setTimeout(done, MS + 250);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") done(); };
    window.addEventListener("keydown", esc);
    return () => { f.stop(); d.stop(); clearTimeout(end); window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, calm]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div key="preloader" role="status" aria-label="Loading Thoda Sa"
          className="night-sky fixed inset-0 z-[100] overflow-hidden text-cream"
          initial={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.06, transition: { duration: 0.7, ease: "easeInOut" } }}>
          <Bunting className="absolute inset-x-0 top-0 z-10 h-10 sm:h-14" />
          <DadiScene scroll={drift} fill={fill} className="absolute inset-x-0 bottom-0 mx-auto h-[76%] w-full max-w-[56rem]" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-2/5 bg-gradient-to-b from-night to-transparent" />
          <div className="absolute inset-x-0 top-[8%] text-center">
            <motion.p className="deva neon neon-flicker pt-6 text-[clamp(3rem,11vw,6.5rem)] leading-[1.1]"
              initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2, duration: 0.8, ease: [0.22, 0.8, 0.3, 1] }}>
              थोड़ा सा
            </motion.p>
            <motion.p className="note mt-2 text-2xl text-cream" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}>
              Dadi is warming the kadhai...
            </motion.p>
            <div className="mx-auto mt-4 h-3 w-52 overflow-hidden rounded-full border-2 border-cream/70 bg-night" aria-hidden="true">
              <motion.div className="h-full origin-left bg-gajar" style={{ scaleX: fill }} />
            </div>
          </div>
          <button type="button" onClick={done} className="absolute bottom-4 right-4 min-h-11 rounded-full px-4 py-1 text-sm text-cream/80 underline-offset-4 hover:text-cream hover:underline">Skip</button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
