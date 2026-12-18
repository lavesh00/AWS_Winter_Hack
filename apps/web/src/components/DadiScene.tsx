import { useId, useMemo } from "react";
import { motion, useReducedMotion, useTransform, type MotionValue } from "framer-motion";

/*
 * An original illustration: Dadi, seen through like a glass jar, with her kitchen working inside her.
 * (Composition idea only: a see-through figure, a raised pinching hand, a starfield. Every shape here is drawn for this app.)
 *
 *   scroll  0..1  drives parallax: stars, floating utensils and Dadi drift at different speeds, and the
 *                 pipes and ingredients inside her roll upward like a conveyor belt.
 *   fill    0..1  how full her "katori" is: ghee rises inside her chest. Scroll steps fill it; so does loading.
 */

const NIGHT = "#0b1a35";
const SKIN = "#f3b99a";
const SKIN_SHADE = "#e29a7b";
const SILVER = "#e9e7f1";
const SILVER_SHADE = "#bcbad0";
const MINT = "#bfeede";

/** Deterministic star layers so the sky is the same on every render. */
function sky(seed: number, n: number) {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  return Array.from({ length: n }, () => ({ x: rnd() * 600, y: rnd() * 800, r: 0.8 + rnd() * 1.7, gold: rnd() > 0.82, d: rnd() * -6 }));
}

const SPOON = <g><ellipse cx="0" cy="-14" rx="11" ry="15" /><path d="M0 1 V34" /></g>;
const CHILLI = <g><path d="M-14 -16 Q 6 -22 10 -2 Q 12 22 -6 34 Q 4 12 -14 -16 Z" /><path d="M-14 -16 Q -18 -24 -10 -28" /></g>;
const LEAF = <g><path d="M0 -26 Q 22 -4 0 26 Q -22 -4 0 -26 Z" /><path d="M0 -20 V26" /></g>;
const KADHAI = <g><path d="M-24 -4 H24 Q 22 22 0 24 Q -22 22 -24 -4 Z" /><path d="M-24 0 H-34 M24 0 H34" /><path d="M-10 -10 q 3 -6 0 -10 M4 -10 q 3 -6 0 -10" /></g>;
const STAR = <g><path d="M0 -20 L6 -6 L20 0 L6 6 L0 20 L-6 6 L-20 0 L-6 -6 Z" /></g>;
const CARROT = <g><path d="M0 -24 Q 12 -4 0 30 Q -12 -4 0 -24 Z" /><path d="M0 -24 L-8 -36 M0 -24 L2 -38 M0 -24 L10 -34" /></g>;
const SPARK = <g><path d="M0 -14 V14 M-14 0 H14" /><path d="M-6 -6 L6 6 M6 -6 L-6 6" opacity=".5" /></g>;
const FLAME = <g><path d="M0 -26 Q 18 -6 10 12 Q 4 26 0 26 Q -14 24 -12 8 Q -10 -4 0 -26 Z" /><path d="M0 4 Q 5 12 0 20" /></g>;

type Icon = { el: React.ReactElement; x: number; y: number; s: number; rot: number; gold?: boolean };
// near / mid / far depth layers; the nearer, the further it travels while scrolling.
const FAR: Icon[] = [
  { el: STAR, x: 90, y: 90, s: 0.8, rot: 10 }, { el: LEAF, x: 548, y: 70, s: 0.8, rot: 40 }, { el: SPARK, x: 40, y: 330, s: 0.7, rot: 0, gold: true },
];
const MID: Icon[] = [
  { el: SPOON, x: 70, y: 190, s: 1.1, rot: -25 }, { el: KADHAI, x: 548, y: 205, s: 1, rot: 8 }, { el: CARROT, x: 60, y: 480, s: 1, rot: 35 },
  { el: FLAME, x: 540, y: 560, s: 0.9, rot: 0, gold: true },
];
const NEAR: Icon[] = [
  { el: CHILLI, x: 150, y: 40, s: 1.1, rot: 30 }, { el: SPARK, x: 450, y: 110, s: 1, rot: 0, gold: true }, { el: LEAF, x: 36, y: 640, s: 1.3, rot: -30 },
];

function Icons({ list, y, rotate, tint }: { list: Icon[]; y?: MotionValue<number>; rotate?: MotionValue<number>; tint: string }) {
  return (
    <motion.g style={y ? { y } : undefined} fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      {list.map((ic, i) => (
        <g key={i} transform={`translate(${ic.x} ${ic.y})`}>
          <g className="dadi-bob" style={{ animationDelay: `${i * -1.3}s`, animationDuration: `${6 + (i % 3)}s` }}>
            <motion.g style={rotate ? { rotate } : undefined}>
              <g transform={`rotate(${ic.rot}) scale(${ic.s})`} stroke={ic.gold ? "#f4be3a" : tint}>{ic.el}</g>
            </motion.g>
          </g>
        </g>
      ))}
    </motion.g>
  );
}

/** One repeating strip of what is inside her: pipes, a carrot, a tomato, a katori of ghee, chilli, mint, anise. 280 tall. */
function Tile() {
  return (
    <g>
      <g fill="none" stroke={MINT} strokeOpacity=".55" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M150 36 H250 V118 H352 V56 H452" />
        <path d="M190 206 H300 V250 H446" />
        <path d="M150 140 V210" />
        <circle cx="250" cy="118" r="9" /><circle cx="352" cy="118" r="9" /><circle cx="300" cy="206" r="8" />
      </g>
      {/* carrot */}
      <g transform="translate(198 96) rotate(28) scale(1.25)">
        <path d="M0 -26 Q 15 -6 0 32 Q -15 -6 0 -26 Z" fill="#ee6a12" stroke="#a84300" strokeWidth="2" />
        <path d="M-5 -8 H5 M-6 6 H6" stroke="#a84300" strokeWidth="2" strokeLinecap="round" />
        <path d="M0 -26 L-9 -40 M0 -26 L1 -42 M0 -26 L10 -38" stroke="#2f9a63" strokeWidth="4" strokeLinecap="round" />
      </g>
      {/* tomato */}
      <g transform="translate(400 72)">
        <circle r="24" fill="#e0463a" stroke="#8f1f19" strokeWidth="2" />
        <path d="M-10 -22 L0 -14 L10 -22 M0 -14 V-26" stroke="#2f9a63" strokeWidth="4" strokeLinecap="round" fill="none" />
        <path d="M-12 -6 Q -8 -12 -2 -12" stroke="#fff" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>
      {/* katori with ghee */}
      <g transform="translate(300 176)">
        <path d="M-38 0 H38 Q 34 34 0 36 Q -34 34 -38 0 Z" fill="#aeb8be" stroke="#7f8c94" strokeWidth="2" />
        <ellipse cx="0" cy="0" rx="38" ry="9" fill="#f4be3a" stroke="#c88a10" strokeWidth="2" />
        <ellipse cx="-10" cy="-2" rx="10" ry="2.5" fill="#fff" opacity=".55" />
      </g>
      {/* chilli */}
      <g transform="translate(172 246) rotate(-18)">
        <path d="M-26 -4 Q 0 -16 20 4 Q 34 18 44 14 Q 28 30 6 14 Q -14 0 -26 -4 Z" fill="#d6342a" stroke="#7a1410" strokeWidth="2" />
        <path d="M-26 -4 Q -34 -10 -32 -18" stroke="#2f9a63" strokeWidth="4" strokeLinecap="round" fill="none" />
      </g>
      {/* mint */}
      <g transform="translate(440 206)">
        <ellipse rx="20" ry="9" transform="rotate(-35)" fill="#3ea872" stroke="#1d6a45" strokeWidth="2" />
        <ellipse rx="20" ry="9" transform="rotate(30) translate(6 8)" fill="#2f9a63" stroke="#1d6a45" strokeWidth="2" />
      </g>
      {/* star anise */}
      <g transform="translate(258 40) rotate(12)" fill="#9a5b2b" stroke="#5e3411" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M0 -18 L5 -6 L17 -9 L9 1 L18 11 L5 8 L0 19 L-5 8 L-18 11 L-9 1 L-17 -9 L-5 -6 Z" />
        <circle r="3.5" fill="#3a1f0a" />
      </g>
      {/* cardamom + bubbles */}
      <g fill="#8ad7a8" stroke="#2f9a63" strokeWidth="1.5"><ellipse cx="146" cy="84" rx="9" ry="5" transform="rotate(30 146 84)" /><ellipse cx="462" cy="150" rx="9" ry="5" transform="rotate(-20 462 150)" /><ellipse cx="344" cy="262" rx="9" ry="5" transform="rotate(10 344 262)" /></g>
      <g fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="2"><circle cx="232" cy="170" r="6" /><circle cx="248" cy="196" r="3.5" /><circle cx="372" cy="142" r="5" /><circle cx="126" cy="190" r="4" /><circle cx="470" cy="250" r="6" /></g>
    </g>
  );
}

export function DadiScene({
  scroll, fill, className, label, idle = true,
}: {
  scroll: MotionValue<number>;
  fill: MotionValue<number> | number;
  className?: string;
  label?: string;
  idle?: boolean;
}) {
  const calm = useReducedMotion();
  const uid = useId().replace(/:/g, "");
  const stars = useMemo(() => [sky(7, 26), sky(31, 18), sky(77, 12)], []);

  // Parallax: every layer travels a different distance for the same scroll.
  const flat = useTransform(scroll, [0, 1], [0, 0]);
  const dadiY = useTransform(scroll, [0, 1], [0, 70]);
  const glowY = useTransform(scroll, [0, 1], [0, 30]);
  const star0 = useTransform(scroll, [0, 1], [0, 20]);
  const star1 = useTransform(scroll, [0, 1], [0, 55]);
  const star2 = useTransform(scroll, [0, 1], [0, 95]);
  const far = useTransform(scroll, [0, 1], [0, -50]);
  const mid = useTransform(scroll, [0, 1], [0, -130]);
  const near = useTransform(scroll, [0, 1], [0, -240]);
  const spin = useTransform(scroll, [0, 1], [0, 140]);
  const orbit = useTransform(scroll, [0, 1], [0, 90]);
  const belt = useTransform(scroll, (v) => -((v * 1120) % 280)); // the conveyor inside her
  const level = typeof fill === "number" ? null : fill;
  const liquidY = useTransform(level ?? scroll, (v) => 800 - (level ? v : fill as number) * 290);
  const still = !!calm;
  const sy = (m: MotionValue<number>) => (still ? flat : m);

  return (
    <svg viewBox="0 0 600 800" className={className} role="img" aria-label={label ?? "Illustration: Dadi, seen through like a glass jar, her kitchen working inside her"} preserveAspectRatio="xMidYMax meet">
      <defs>
        <radialGradient id={`${uid}glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#f4be3a" stopOpacity=".34" /><stop offset=".55" stopColor="#ee6a12" stopOpacity=".12" /><stop offset="1" stopColor={NIGHT} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}ghee`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd66b" stopOpacity=".78" /><stop offset="1" stopColor="#ee6a12" stopOpacity=".62" />
        </linearGradient>
        <linearGradient id={`${uid}glass`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d9fff2" stopOpacity=".34" /><stop offset=".5" stopColor="#8fd9c0" stopOpacity=".16" /><stop offset="1" stopColor="#d9fff2" stopOpacity=".28" />
        </linearGradient>
        <clipPath id={`${uid}torso`}>
          <path d="M120 800 V560 Q124 452 245 408 H355 Q476 452 480 560 V800 Z" />
        </clipPath>
        <clipPath id={`${uid}arm`}>
          <path d="M452 478 Q546 508 552 432 L548 368 L512 368 L514 430 Q512 452 452 440 Z" />
        </clipPath>
        <g id={`${uid}tile`}><Tile /></g>
      </defs>

      {/* night + stars */}
      <rect width="600" height="800" fill="none" />
      {stars.map((layer, li) => (
        <motion.g key={li} style={{ y: sy([star0, star1, star2][li]) }}>
          {layer.map((s, i) => (
            <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.gold ? "#f4be3a" : "#dde5e7"} opacity={0.35 + li * 0.2}
              className={idle ? "dadi-twinkle" : undefined} style={{ animationDelay: `${s.d}s` }} />
          ))}
        </motion.g>
      ))}

      {/* the stove-glow behind her head, and a slow dashed orbit */}
      <motion.g style={{ y: sy(glowY) }}>
        <circle cx="300" cy="290" r="300" fill={`url(#${uid}glow)`} />
        <motion.g style={{ rotate: sy(orbit), originX: "300px", originY: "300px" }}>
          <circle cx="300" cy="300" r="238" fill="none" stroke="#dde5e7" strokeOpacity=".2" strokeWidth="1.5" strokeDasharray="2 10" strokeLinecap="round" />
          <circle cx="300" cy="62" r="6" fill="#f4be3a" /><circle cx="538" cy="300" r="4" fill="#dde5e7" opacity=".7" />
        </motion.g>
      </motion.g>

      <Icons list={FAR} y={sy(far)} rotate={sy(spin)} tint="#9fb4c2" />

      {/* ---------- Dadi ---------- */}
      <motion.g style={{ y: sy(dadiY) }}>
        {/* hair, behind */}
        <ellipse cx="300" cy="222" rx="88" ry="100" fill={SILVER_SHADE} />
        <circle cx="300" cy="100" r="46" fill={SILVER} stroke={SILVER_SHADE} strokeWidth="3" />
        <path d="M268 100 Q 300 70 332 100 Q 318 124 296 116 Q 280 108 292 96" fill="none" stroke={SILVER_SHADE} strokeWidth="3.5" strokeLinecap="round" />
        {/* marigold in the bun */}
        <g transform="translate(338 92)">
          {Array.from({ length: 8 }, (_, i) => <ellipse key={i} rx="5.5" ry="11" cy="-10" fill={i % 2 ? "#f4be3a" : "#ee6a12"} transform={`rotate(${i * 45})`} />)}
          <circle r="5" fill="#a84300" />
        </g>

        {/* neck + chest skin */}
        <rect x="266" y="296" width="68" height="124" fill={SKIN} />
        <path d="M266 330 Q 300 352 334 330 V350 Q 300 372 266 350 Z" fill={SKIN_SHADE} opacity=".55" />
        <path d="M250 404 H350 Q 300 500 250 404 Z" fill={SKIN} />

        {/* ---- the glass body ---- */}
        <path d="M120 800 V560 Q124 452 245 408 H355 Q476 452 480 560 V800 Z" fill="#0d2347" />
        <g clipPath={`url(#${uid}torso)`}>
          <path d="M120 800 V560 Q124 452 245 408 H355 Q476 452 480 560 V800 Z" fill={`url(#${uid}glass)`} />
          {/* ingredients on the conveyor */}
          <motion.g style={{ y: sy(belt) }}>
            <use href={`#${uid}tile`} y="500" />
            <use href={`#${uid}tile`} y="780" />
          </motion.g>
          {/* ghee rising in her chest */}
          <motion.g style={{ y: liquidY }}>
            <g className={idle ? "dadi-wave" : undefined}>
              <path d="M-200 0 Q -170 -14 -140 0 T -80 0 T -20 0 T 40 0 T 100 0 T 160 0 T 220 0 T 280 0 T 340 0 T 400 0 T 460 0 T 520 0 T 580 0 T 640 0 T 700 0 V 400 H -200 Z" fill={`url(#${uid}ghee)`} />
              <path d="M-200 0 Q -170 -14 -140 0 T -80 0 T -20 0 T 40 0 T 100 0 T 160 0 T 220 0 T 280 0 T 340 0 T 400 0 T 460 0 T 520 0 T 580 0 T 640 0 T 700 0" fill="none" stroke="#fff3c4" strokeOpacity=".85" strokeWidth="3" />
            </g>
          </motion.g>
          {/* glass glints */}
          <path d="M150 800 V580 Q152 480 230 440 L252 440 Q190 490 186 580 V800 Z" fill="#fff" opacity=".14" />
          <path d="M440 520 Q 452 560 450 640" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="5" strokeLinecap="round" />
        </g>
        <path d="M120 800 V560 Q124 452 245 408 H355 Q476 452 480 560 V800" fill="none" stroke="#e8fff7" strokeOpacity=".75" strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M134 800 V562 Q138 462 246 421 H354 Q462 462 466 562 V800" fill="none" stroke="#8fd9c0" strokeOpacity=".4" strokeWidth="2" />

        {/* shawl */}
        <path d="M116 516 Q122 450 246 404 Q300 474 354 404 Q478 450 484 516 Q484 548 446 556 Q300 518 154 556 Q116 548 116 516 Z" fill="#ee6a12" stroke="#a84300" strokeWidth="3" strokeLinejoin="round" />
        <path d="M152 548 Q300 510 448 548" fill="none" stroke="#f4be3a" strokeWidth="5" strokeDasharray="1 11" strokeLinecap="round" />
        <path d="M246 404 Q300 478 354 404" fill="none" stroke="#a84300" strokeWidth="3" strokeLinecap="round" />
        <path d="M164 480 q 12 -14 24 0 t 24 0 M388 480 q 12 -14 24 0 t 24 0" fill="none" stroke="#f4be3a" strokeWidth="3" strokeLinecap="round" opacity=".85" />

        {/* raised arm: glass sleeve, wrist, bangles, the pinch */}
        <path d="M452 478 Q 546 508 552 432" fill="none" stroke="#ee6a12" strokeWidth="50" strokeLinecap="round" />
        <path d="M452 478 Q 546 508 552 432" fill="none" stroke="#a84300" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 12" />
        <path d="M545 430 L532 352" fill="none" stroke={SKIN} strokeWidth="34" strokeLinecap="round" />
        <g fill="none" stroke="#f4be3a" strokeWidth="5" strokeLinecap="round"><path d="M518 392 Q 538 402 556 392" /><path d="M520 380 Q 538 390 554 380" /></g>
        <circle cx="528" cy="334" r="24" fill={SKIN} />
        <path d="M512 322 Q 506 300 500 284" fill="none" stroke={SKIN} strokeWidth="13" strokeLinecap="round" />
        <path d="M526 316 Q 516 296 504 288" fill="none" stroke={SKIN_SHADE} strokeWidth="12" strokeLinecap="round" />
        <path d="M530 316 Q 526 340 534 350" fill="none" stroke={SKIN_SHADE} strokeWidth="3" strokeLinecap="round" opacity=".7" />
        {/* the chutki: grains falling from her fingertips */}
        <g>
          {Array.from({ length: 7 }, (_, i) => (
            <circle key={i} cx={500 + (i % 3) * 6 - 6} cy="292" r={i % 2 ? 2.2 : 3} fill={i % 3 ? "#f4be3a" : "#fff8e8"}
              className={idle ? "dadi-grain" : undefined} style={{ animationDelay: `${i * -0.45}s` }} />
          ))}
        </g>
        <g transform="translate(494 276)"><g stroke="#fff8e8" strokeWidth="2.5" strokeLinecap="round" className={idle ? "dadi-pulse" : undefined}><path d="M0 -12 V12 M-12 0 H12" /></g></g>

        {/* face */}
        <ellipse cx="228" cy="248" rx="11" ry="18" fill={SKIN_SHADE} />
        <ellipse cx="372" cy="248" rx="11" ry="18" fill={SKIN_SHADE} />
        <g fill="#f4be3a" stroke="#a84300" strokeWidth="1.5"><path d="M224 268 h8 l-1.5 14 h-5 Z" /><path d="M368 268 h8 l-1.5 14 h-5 Z" /><circle cx="228" cy="286" r="3.5" /><circle cx="372" cy="286" r="3.5" /></g>
        <ellipse cx="300" cy="236" rx="72" ry="88" fill={SKIN} />
        <path d="M232 262 Q 240 316 300 322 Q 360 316 368 262" fill={SKIN_SHADE} opacity=".25" />
        {/* hair, in front: a centre parting */}
        <path d="M226 222 Q 224 134 300 128 Q 376 134 374 222 Q 354 170 302 162 Q 250 170 226 222 Z" fill={SILVER} stroke={SILVER_SHADE} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M300 130 V162" stroke={SILVER_SHADE} strokeWidth="3" strokeLinecap="round" />
        <path d="M262 150 Q 250 172 242 200 M338 150 Q 350 172 358 200 M280 142 Q 268 156 262 176 M320 142 Q 332 156 338 176" fill="none" stroke={SILVER_SHADE} strokeWidth="2.5" strokeLinecap="round" />
        <path d="M300 148 V160" stroke="#a1271d" strokeWidth="4" strokeLinecap="round" />
        <circle cx="300" cy="180" r="6.5" fill="#a1271d" />
        {/* round glasses, a laugh, a stud */}
        <g fill="#fff" fillOpacity=".12" stroke="#7f8c94" strokeWidth="3.5"><circle cx="270" cy="234" r="26" /><circle cx="330" cy="234" r="26" /></g>
        <path d="M296 232 Q 300 226 304 232 M244 232 L230 228 M356 232 L370 228" fill="none" stroke="#7f8c94" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M257 236 Q 270 224 283 236 M317 236 Q 330 224 343 236" fill="none" stroke="#3a2a2a" strokeWidth="4" strokeLinecap="round" />
        <path d="M252 210 Q 270 202 288 210 M312 210 Q 330 202 348 210" fill="none" stroke={SILVER_SHADE} strokeWidth="4" strokeLinecap="round" />
        <path d="M298 250 Q 292 268 302 272" fill="none" stroke={SKIN_SHADE} strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="291" cy="271" r="3" fill="#f4be3a" />
        <ellipse cx="254" cy="272" rx="13" ry="9" fill="#e9776a" opacity=".45" /><ellipse cx="346" cy="272" rx="13" ry="9" fill="#e9776a" opacity=".45" />
        <path d="M274 290 Q 300 312 326 290" fill="none" stroke="#a1271d" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M262 294 Q 258 286 262 278 M338 294 Q 342 286 338 278" fill="none" stroke={SKIN_SHADE} strokeWidth="2.5" strokeLinecap="round" />
      </motion.g>

      <Icons list={MID} y={sy(mid)} rotate={sy(spin)} tint="#dde5e7" />
      <Icons list={NEAR} y={sy(near)} rotate={sy(spin)} tint="#ffd66b" />
    </svg>
  );
}
