import { useEffect, useRef } from "react";
import { useMotionValue } from "framer-motion";
import { DadiScene } from "../DadiScene";
import { VesselGlyph } from "../ui/VesselGlyph";
import { Bunting } from "../ui/Marks";
import { FrameArt } from "./FrameArt";
import { go } from "../../lib/router";
import type { FilmRow } from "./types";

/**
 * The scroll film. One pinned stage; Dadi stays on it and the world around her changes: night navy, rani pink, peacock, marigold.
 * Scrolling is the timeline: stop and the frame holds, scroll back and it rewinds (ScrollTrigger scrub, damped; Lenis smooths the wheel).
 * The ghee in her chest rises with the scroll, so "how far you have read" is a measure too. GSAP and Lenis load only with this chunk.
 */
export default function Film({ rows, title }: { rows: FilmRow[]; title: string }) {
  const root = useRef<HTMLDivElement>(null);
  const scene = useMotionValue(0);
  const fill = useMotionValue(0.2);

  useEffect(() => {
    let kill = () => {};
    let dead = false;
    void (async () => {
      const [{ default: gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger"), import("lenis")]);
      if (dead || !root.current) return;
      gsap.registerPlugin(ScrollTrigger);
      const lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (t: number) => lenis.raf(t * 1000);
      gsap.ticker.add(tick); gsap.ticker.lagSmoothing(0);
      const wide = window.innerWidth >= 768;

      const ctx = gsap.context(() => {
        const q = gsap.utils.selector(root.current!);
        const tcEl = q(".tc")[0] as HTMLElement;
        const lvEl = q(".kfill")[0] as unknown as SVGGElement;
        const proxy = { t: 0 };
        const fmt = (s: number) => `0:${String(Math.floor(s)).padStart(2, "0")}`;
        gsap.set(q(".ch2, .ch3, .ch4, .bg2, .bg3, .bg4, .note-a, .cap, .go"), { autoAlpha: 0 });
        gsap.set(q(".pc"), { strokeDasharray: 1, strokeDashoffset: 1 });
        gsap.set(lvEl, { y: 58 });
        gsap.set(q(".dadi"), { x: wide ? "26vw" : 0, scale: 1 });

        const tl = gsap.timeline({
          defaults: { ease: "power2.inOut" },
          scrollTrigger: { trigger: root.current!, start: "top top", end: () => `+=${Math.round(window.innerHeight * 4.6)}`, pin: true, scrub: 1, anticipatePin: 1,
            onUpdate: (self) => { scene.set(self.progress); fill.set(0.2 + self.progress * 0.8); } },
        });
        // 1 → 2: night turns to rani pink; Dadi steps left, the frame comes up on the right
        tl.to(q(".ch1 .t"), { y: -50, autoAlpha: 0, duration: 0.06 }, 0.16)
          .to(q(".bg2"), { autoAlpha: 1, duration: 0.08 }, 0.18)
          .to(q(".dadi"), { x: wide ? "-27vw" : 0, scale: wide ? 0.92 : 0.7, duration: 0.1 }, 0.2)
          .to(q(".ch2"), { autoAlpha: 1, duration: 0.05 }, 0.26)
          .fromTo(q(".ch2 .frame"), { y: 90, rotate: 6, scale: 0.92 }, { y: 0, rotate: -2, scale: 1, duration: 0.08, ease: "power3.out" }, 0.26)
          .to(proxy, { t: 59, duration: 0.2, ease: "none", onUpdate: () => { tcEl.textContent = fmt(proxy.t); } }, 0.28)
          .to(q(".note-a"), { autoAlpha: 1, y: -6, duration: 0.03, stagger: 0.05 }, 0.31)
          .to(q(".pc"), { strokeDashoffset: 0, duration: 0.04, stagger: 0.05 }, 0.32)
          // 2 → 3: rani pink turns to peacock; Dadi crosses to the right, the amounts are typeset on the left
          .to(q(".ch2"), { autoAlpha: 0, y: -40, duration: 0.06 }, 0.46)
          .to(q(".bg3"), { autoAlpha: 1, duration: 0.08 }, 0.46)
          .to(q(".dadi"), { x: wide ? "27vw" : 0, scale: wide ? 0.95 : 0.7, duration: 0.1 }, 0.48)
          .to(q(".ch3"), { autoAlpha: 1, duration: 0.05 }, 0.52)
          .fromTo(q(".ch3 .row"), { x: -30, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 0.04, stagger: 0.025 }, 0.54)
          // 3 → 4: peacock turns to marigold; Dadi stands back so a katori can be yours
          .to(q(".ch3"), { autoAlpha: 0, y: -40, duration: 0.06 }, 0.72)
          .to(q(".bg4"), { autoAlpha: 1, duration: 0.08 }, 0.72)
          .to(q(".dadi"), { x: wide ? "-30vw" : 0, scale: wide ? 0.82 : 0.55, duration: 0.1 }, 0.73)
          .to(q(".ch4"), { autoAlpha: 1, duration: 0.05 }, 0.77)
          .to(lvEl, { y: 6, duration: 0.17, ease: "power1.inOut" }, 0.78)
          .to(q(".cap-1"), { autoAlpha: 1, duration: 0.02 }, 0.79).to(q(".cap-1"), { autoAlpha: 0, duration: 0.02 }, 0.86)
          .to(q(".cap-2"), { autoAlpha: 1, duration: 0.02 }, 0.87).to(q(".cap-2"), { autoAlpha: 0, duration: 0.02 }, 0.92)
          .to(q(".cap-3, .go"), { autoAlpha: 1, duration: 0.03 }, 0.93);
      }, root);

      kill = () => { ctx.revert(); gsap.ticker.remove(tick); lenis.destroy(); ScrollTrigger.getAll().forEach((s) => s.kill()); };
    })();
    return () => { dead = true; kill(); };
  }, [scene, fill]);

  const show = rows.slice(0, 5);
  return (
    <section aria-label="How it works, as a film" className="relative">
      <div className="sr-only">
        <h2>Dadi never wrote it down. Just one video. Now the recipe is clear. Now you pour.</h2>
        <p>Dadi cooks and someone films her hands. The app reads her words and her hands, estimates each amount, and writes a recipe. Then you play it by pouring each amount yourself.</p>
        <ul>{show.map((r) => <li key={r.id}>{r.ingredient}: {r.approx ? "about " : ""}{r.label}</li>)}</ul>
      </div>
      <div ref={root} className="relative h-[100svh] w-full overflow-hidden bg-night text-cream">
        <div className="night-sky absolute inset-0" aria-hidden="true" />
        <div className="bg2 dots absolute inset-0 bg-[#c4175f]" aria-hidden="true" /><div className="bg3 dots absolute inset-0 bg-[#0b6f7a]" aria-hidden="true" />
        <div className="bg4 sunburst absolute inset-0 bg-[#ff9f1c]" aria-hidden="true" />
        <Bunting className="absolute inset-x-0 top-0 z-20 h-10 md:h-14" />

        {/* Dadi: she never leaves the stage */}
        <div aria-hidden="true" className="dadi pointer-events-none absolute bottom-0 left-1/2 h-[96%] w-[min(100%,calc(96svh*0.75))] -translate-x-1/2 opacity-40 md:opacity-100">
          <DadiScene scroll={scene} fill={fill} className="h-full w-full" />
        </div>

        {/* 1 */}
        <div className="ch1 absolute inset-0" aria-hidden="true">
          <div className="t mx-auto flex h-full max-w-6xl flex-col justify-center px-5 pt-10">
            <p className="mono text-sm text-cream/75">CHAPTER 1 · RAAT KI RASOI</p>
            <h2 className="mt-3 max-w-[10ch] text-[clamp(3rem,10vw,8rem)] leading-[0.96]">Dadi ne kabhi <span className="aside neon-pink">likha</span> nahi.</h2>
            <p className="note mt-5 max-w-[28ch] text-2xl text-ghee">&ldquo;bas thoda sa ghee, thoda sa chalo...&rdquo;</p>
          </div>
        </div>

        {/* 2 */}
        <div className="ch2 absolute inset-0" aria-hidden="true">
          <div className="mx-auto grid h-full max-w-6xl items-center gap-4 px-5 pt-12 md:grid-cols-2">
            <div className="hidden md:block" />
            <div className="flex flex-col items-center md:items-start">
              <div className="t self-start">
                <p className="mono text-sm text-cream/80">CHAPTER 2 · EK VIDEO</p>
                <h2 className="mt-1 text-[clamp(2.4rem,6vw,4.6rem)]">Bas ek <span className="aside text-ghee">video.</span></h2>
                <p className="mt-2 max-w-[34ch] text-base md:text-lg">Someone films her hands. The app listens, watches the pinch, and circles every vague amount.</p>
              </div>
              <div className="relative mt-5 w-[min(48vw,15.5rem)] md:ml-6 md:w-[min(24vw,19rem)]">
                <div className="frame relative rounded-[6px] border-[3px] border-kadhai bg-paper p-2 pb-8 text-kadhai shadow-[8px_10px_0_0_#22112f]">
                  <span aria-hidden="true" className="absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 rotate-2 bg-ghee/90 shadow" />
                  <div className="relative overflow-hidden rounded-[2px] border-2 border-kadhai">
                    <FrameArt className="block w-full" />
                    <div className="mono absolute left-2 top-2 flex items-center gap-2 rounded bg-night/85 px-2 py-1 text-xs text-cream"><span className="h-2 w-2 animate-pulse rounded-full bg-halwa" />REC <span className="tc">0:00</span> / 0:59</div>
                    <div className="mono absolute inset-x-0 bottom-0 bg-night/85 px-2 py-1 text-[0.55rem] text-cream/80">PLACEHOLDER · hand-drawn stand-in, real footage pending</div>
                  </div>
                  <p className="note absolute inset-x-0 bottom-0.5 text-center text-base">Dadi, gajar ka halwa</p>
                </div>
                {show.slice(0, 3).map((r, i) => (
                  <span key={r.id} className={`note-a note absolute rounded bg-paper/95 px-2 text-lg text-halwa shadow-[3px_3px_0_0_#22112f] ${["-left-6 top-[10%]", "right-[-10%] top-[40%]", "left-[-4%] bottom-[16%]"][i]}`} style={{ transform: `rotate(${[-5, 4, -3][i]}deg)` }}>
                    <span className="relative inline-block px-1">
                      {r.approx ? "~" : ""}{r.label}
                      <svg aria-hidden="true" viewBox="0 0 120 50" preserveAspectRatio="none" className="absolute -inset-x-2 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+16px)] overflow-visible"><path className="pc" pathLength={1} d="M8 28C6 12 36 4 66 5c34 1 56 9 52 22-4 14-34 20-66 18C26 44 2 40 7 24c3-9 20-16 44-18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 3 */}
        <div className="ch3 absolute inset-0" aria-hidden="true">
          <div className="mx-auto grid h-full max-w-6xl items-center gap-4 px-5 pt-12 md:grid-cols-[1.1fr_0.9fr]">
            <div>
              <p className="mono text-sm text-cream/80">CHAPTER 3 · AB RECIPE SAAF HAI</p>
              <h2 className="mt-2 text-[clamp(2.2rem,5.6vw,4.4rem)]">{title}, <span className="aside text-ghee">saaf-saaf.</span></h2>
              <ul className="card m-0 mt-4 list-none px-4 py-2 text-kadhai">
                {show.map((r) => (
                  <li key={r.id} className="row flex items-center gap-3 border-b border-dashed border-steel-deep/50 py-1 last:border-0">
                    <VesselGlyph vessel={r.vessel} fill={r.fill} dashed={r.approx} size={38} title={`${r.ingredient}: ${r.label}`} />
                    <span className="flex-1 truncate font-semibold">{r.ingredient}</span>
                    <span className="note hidden text-halwa sm:inline">&ldquo;{r.phrase}&rdquo;</span>
                    <span className="mono text-sm font-medium">{r.approx ? "~" : ""}{r.label}</span>
                  </li>
                ))}
              </ul>
              <p className="mono mt-2 text-xs text-cream/85">Dashed vessel = AI estimate, not yet checked by Dadi.</p>
            </div>
          </div>
        </div>

        {/* 4 */}
        <div className="ch4 absolute inset-0 text-kadhai">
          <div className="mx-auto grid h-full max-w-6xl items-center px-5 pt-12 md:grid-cols-2">
            <div className="hidden md:block" />
            <div className="flex flex-col items-center text-center">
              <p className="mono text-sm" aria-hidden="true">CHAPTER 4 · AB KHUD DAALO</p>
              <svg viewBox="0 0 160 124" className="mt-3 w-[min(64vw,21rem)] overflow-visible drop-shadow-[6px_8px_0_rgba(34,17,47,.3)]" aria-hidden="true">
                <defs><clipPath id="film-bowl"><path d="M20 40 Q22 104 80 108 Q138 104 140 40 Z" /></clipPath></defs>
                <ellipse cx="80" cy="40" rx="62" ry="12" fill="#6f6757" />
                <path d="M20 40 Q22 104 80 108 Q138 104 140 40 Z" fill="#e6ddc6" />
                <g clipPath="url(#film-bowl)"><g className="kfill"><rect x="10" y="40" width="140" height="90" fill="#ffb300" /><ellipse cx="80" cy="40" rx="64" ry="10" fill="#ffd66b" /></g></g>
                <path d="M20 40 Q22 104 80 108 Q138 104 140 40" fill="none" stroke="#22112f" strokeWidth="3.5" strokeLinejoin="round" />
                <ellipse cx="80" cy="40" rx="62" ry="12" fill="none" stroke="#22112f" strokeWidth="3.5" />
                <path d="M34 62 Q38 90 62 98" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".8" />
              </svg>
              <div className="relative mt-2 h-20 w-full" aria-hidden="true">
                <p className="cap cap-1 aside absolute inset-x-0 text-[clamp(2.2rem,5vw,3.6rem)]">thoda sa...</p>
                <p className="cap cap-2 aside absolute inset-x-0 text-[clamp(2.2rem,5vw,3.6rem)] text-[#8f0f45]">ruko...</p>
                <p className="cap cap-3 aside absolute inset-x-0 text-[clamp(2.2rem,5vw,3.6rem)]">bas. <span className="text-halwa">Itna.</span></p>
              </div>
              <button className="go btn btn-gajar !min-h-14 !px-8 !text-lg" onClick={() => go("arcade")}>Play the sample recipe</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
