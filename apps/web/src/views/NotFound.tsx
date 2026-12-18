import { motion, useReducedMotion } from "framer-motion";
import { go } from "../lib/router";
import { Stain } from "../components/ui/Marks";

/** 404: a katori that overflowed. Unknown addresses used to fall through to the home page silently. */
export function NotFound() {
  const calm = useReducedMotion();
  return (
    <div className="relative mx-auto grid max-w-5xl items-center gap-10 overflow-hidden px-4 py-16 md:grid-cols-[1fr_1.1fr] md:py-24">
      <Stain className="-left-10 top-4 h-64 w-72" seed={1} />
      <svg viewBox="0 0 240 220" role="img" aria-label="A katori that has overflowed, ghee running down its sides" className="relative mx-auto w-full max-w-[22rem] overflow-visible">
        <ellipse cx="120" cy="204" rx="104" ry="10" fill="#a85a32" opacity=".25" />
        <motion.path d="M20 92C20 70 50 64 66 78C78 56 108 62 120 78C132 62 162 56 174 78C190 64 220 70 220 92C226 116 212 190 196 196H44C28 190 14 116 20 92Z" fill="#e5a11c" stroke="#1c1511" strokeWidth="4" strokeLinejoin="round"
          initial={calm ? false : { y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.8, ease: [0.22, 0.8, 0.2, 1] }} />
        {[52, 120, 188].map((x, i) => (
          <path key={x} className="pencil" pathLength={1} style={{ animationDelay: `${0.5 + i * 0.25}s`, animationDuration: "1.1s" }} d={`M${x} 94v${44 + i * 14}`} stroke="#e5a11c" strokeWidth="9" strokeLinecap="round" fill="none" />
        ))}
        <path d="M44 150Q46 202 120 206Q194 202 196 150Z" fill="#cdbd93" stroke="#1c1511" strokeWidth="4" strokeLinejoin="round" />
        <path d="M70 160Q74 190 96 196" fill="none" stroke="#f3e9d2" strokeWidth="5" strokeLinecap="round" opacity=".8" />
      </svg>
      <div className="relative">
        <p className="mono text-sm text-kadhai-soft">404 · yeh pata nahi mila</p>
        <h1 className="mt-2 text-[clamp(2.4rem,6vw,4rem)]">Arre, zyada ho gaya.</h1>
        <p className="aside mt-3 text-2xl text-kadhai-soft">Wapas chalein?</p>
        <p className="mt-4 max-w-[40ch] text-lg">This address is not a page in the kitchen. Nothing you did is lost.</p>
        <button className="btn btn-gajar mt-6" onClick={() => go("home")}>Wapas chalein</button>
      </div>
    </div>
  );
}
