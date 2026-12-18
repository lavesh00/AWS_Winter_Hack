import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

/**
 * The front-page kitchen: a kadhai on a flame, steam rising, and one ingredient after another falling in as Dadi says it.
 * Plain SVG and CSS, so it costs nothing to load and holds still for anyone who asks their device for less motion.
 */
const STEPS = [
  { hi: "थोड़ा सा घी डालो", en: "a little ghee", color: "#f4be3a", top: "#fbd877", kind: "drop" },
  { hi: "बस इतना गाजर", en: "this much carrot", color: "#ee6a12", top: "#f58a45", kind: "shred" },
  { hi: "एक कटोरी दूध", en: "one katori of milk", color: "#efe6d2", top: "#ffffff", kind: "stream" },
  { hi: "अंदाज़ से चीनी", en: "sugar, by feel", color: "#e0902f", top: "#f2c06a", kind: "grain" },
  { hi: "चुटकी भर इलायची", en: "a pinch of cardamom", color: "#c9772a", top: "#e09a52", kind: "pod" },
] as const;
const PERIOD_MS = 2800;

const CSS = `
.hs-flame{transform-box:fill-box;transform-origin:50% 100%;animation:hs-flick .5s ease-in-out infinite alternate}
.hs-flame.b{animation-duration:.37s;animation-delay:-.2s}.hs-flame.c{animation-duration:.61s;animation-delay:-.4s}
@keyframes hs-flick{from{transform:scale(1,.82) skewX(-3deg)}to{transform:scale(1,1.1) skewX(3deg)}}
.hs-steam{animation:hs-steam 3s ease-in infinite;opacity:0}.hs-steam.b{animation-delay:-1s}.hs-steam.c{animation-delay:-2s}
@keyframes hs-steam{0%{opacity:0;transform:translateY(10px)}30%{opacity:.75}100%{opacity:0;transform:translateY(-52px)}}
.hs-fall{animation:hs-fall 2.8s cubic-bezier(.5,0,.9,.6) both}
@keyframes hs-fall{0%{opacity:0;transform:translateY(-70px)}12%{opacity:1}62%{opacity:1;transform:translateY(0)}74%{opacity:0;transform:translateY(8px)}100%{opacity:0}}
.hs-bob{animation:hs-bob 2.8s ease-in-out infinite}
@keyframes hs-bob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-6px) rotate(3deg)}}
.hs-tilt{transform-box:fill-box;transform-origin:20% 90%;animation:hs-tilt 2.8s ease-in-out both}
@keyframes hs-tilt{0%{transform:rotate(0)}18%{transform:rotate(-58deg)}62%{transform:rotate(-58deg)}82%{transform:rotate(0)}100%{transform:rotate(0)}}
.hs-ripple{transform-box:fill-box;transform-origin:50% 50%;animation:hs-ripple 2.8s ease-out both}
@keyframes hs-ripple{0%,55%{opacity:0;transform:scale(.4)}62%{opacity:.8}100%{opacity:0;transform:scale(1.5)}}
@media (prefers-reduced-motion:reduce){.hs-flame,.hs-steam,.hs-fall,.hs-bob,.hs-tilt,.hs-ripple{animation:none!important}.hs-fall{opacity:1}.hs-steam{opacity:.4}.hs-ripple{opacity:0}}
`;

function Falling({ kind, color, top }: { kind: (typeof STEPS)[number]["kind"]; color: string; top: string }) {
  if (kind === "drop") return <g className="hs-fall"><path d="M246 118 q-10 18 0 26 q10 -8 0 -26z" fill={color} stroke={top} strokeWidth="2" /><rect x="244" y="96" width="4" height="22" rx="2" fill={color} /></g>;
  if (kind === "stream") return <g className="hs-fall"><rect x="236" y="70" width="12" height="86" rx="6" fill={color} stroke="#c8bda3" strokeWidth="1.5" /></g>;
  const n = 7;
  return (
    <g className="hs-fall">
      {Array.from({ length: n }, (_, i) => {
        const x = 200 + i * 14 + (i % 2) * 4, y = 80 + ((i * 29) % 56);
        if (kind === "shred") return <path key={i} d={`M${x} ${y} q5 8 0 17`} stroke={color} strokeWidth="5" strokeLinecap="round" fill="none" />;
        if (kind === "grain") return <rect key={i} x={x} y={y} width="6" height="6" rx="1.5" fill="#fff" stroke={color} />;
        return <ellipse key={i} cx={x} cy={y} rx="5" ry="8" fill="#6fa14f" stroke="#3f6b2c" strokeWidth="1.5" transform={`rotate(${i * 24} ${x} ${y})`} />;
      })}
    </g>
  );
}

export function HeroScene() {
  const calm = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (calm) { setI(1); return; }
    const id = window.setInterval(() => setI((n) => (n + 1) % STEPS.length), PERIOD_MS);
    return () => window.clearInterval(id);
  }, [calm]);
  const s = STEPS[i];

  return (
    <figure className="relative m-0" aria-label="An animated kadhai: Dadi's ingredients fall in one by one as she says them">
      <svg viewBox="0 0 480 420" className="block h-auto w-full" role="img" aria-label="A kadhai on a flame with an ingredient falling in">
        <style>{CSS}</style>
        <circle cx="240" cy="220" r="190" fill="#f3e5c8" />
        <circle cx="240" cy="220" r="190" fill="none" stroke="#e8d6b0" strokeWidth="3" strokeDasharray="6 10" />
        {/* the jar above the pan tips when something goes in */}
        <g key={`jar-${i}`} className="hs-tilt">
          <rect x="268" y="62" width="44" height="52" rx="8" fill="#fff" fillOpacity=".75" stroke="#6f7b83" strokeWidth="3" />
          <rect x="272" y="84" width="36" height="26" rx="5" fill={s.color} />
          <rect x="274" y="52" width="32" height="12" rx="3" fill="#aab4ba" stroke="#6f7b83" strokeWidth="2" />
        </g>
        <Falling key={i} kind={s.kind} color={s.color} top={s.top} />
        {/* steam */}
        {[210, 240, 270].map((x, k) => <path key={x} className={`hs-steam ${k === 1 ? "b" : k === 2 ? "c" : ""}`} d={`M${x} 186 q-10 -14 0 -26 q10 -12 0 -26`} stroke="#fff" strokeWidth="7" fill="none" strokeLinecap="round" />)}
        {/* kadhai */}
        <path d="M70 214 Q80 322 240 332 Q400 322 410 214 Z" fill="#7b8790" stroke="#1e2229" strokeWidth="4" />
        <path d="M82 232 Q96 312 240 320 Q384 312 398 232" fill="none" stroke="#9aa5ad" strokeWidth="3" opacity=".7" />
        <ellipse cx="240" cy="214" rx="170" ry="24" fill="#3a4147" stroke="#1e2229" strokeWidth="4" />
        <ellipse cx="240" cy="216" rx="152" ry="17" style={{ fill: s.color, transition: "fill 1.1s ease" }} />
        <ellipse cx="240" cy="213" rx="122" ry="9" style={{ fill: s.top, transition: "fill 1.1s ease" }} opacity=".7" />
        <ellipse key={`rip-${i}`} className="hs-ripple" cx="240" cy="216" rx="54" ry="9" fill="none" stroke="#fff" strokeWidth="3" />
        <path d="M70 226 q-34 6 -34 24" stroke="#1e2229" strokeWidth="9" fill="none" strokeLinecap="round" />
        <path d="M410 226 q34 6 34 24" stroke="#1e2229" strokeWidth="9" fill="none" strokeLinecap="round" />
        {/* stove and flame */}
        <rect x="120" y="336" width="240" height="16" rx="4" fill="#2f3438" />
        <rect x="150" y="328" width="180" height="10" rx="3" fill="#454c52" />
        {[170, 205, 240, 275, 310].map((x, k) => (
          <g key={x} className={`hs-flame ${k % 3 === 1 ? "b" : k % 3 === 2 ? "c" : ""}`}>
            <path d={`M${x} 334 C${x - 12} ${316 - (k === 2 ? 8 : 0)} ${x - 4} ${304 - (k === 2 ? 8 : 0)} ${x} ${292 - (k === 2 ? 10 : 0)} C${x + 4} ${304 - (k === 2 ? 8 : 0)} ${x + 12} ${316 - (k === 2 ? 8 : 0)} ${x} 334Z`} fill="#f5a311" />
            <path d={`M${x} 334 C${x - 6} 322 ${x - 2} 314 ${x} 306 C${x + 2} 314 ${x + 6} 322 ${x} 334Z`} fill="#4aa3e8" />
          </g>
        ))}
        <rect x="60" y="352" width="360" height="14" rx="5" fill="#b9895a" stroke="#8a6238" strokeWidth="2" />
      </svg>
      <AnimatePresence mode="wait">
        <motion.figcaption key={i} className="absolute left-[1%] top-[4%] z-10 w-max max-w-[58%] rounded-2xl rounded-bl-sm border-2 border-kadhai bg-paper px-4 py-2 text-center shadow-[4px_4px_0_0_rgba(30,34,41,.22)]"
          initial={calm ? false : { opacity: 0, y: 12, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ type: "spring", stiffness: 340, damping: 22 }}>
          <span className="block font-hand text-2xl leading-tight sm:text-3xl" lang="hi">{s.hi}</span>
          <span className="block text-xs text-kadhai-soft sm:text-sm">{s.en}</span>
        </motion.figcaption>
      </AnimatePresence>
    </figure>
  );
}
