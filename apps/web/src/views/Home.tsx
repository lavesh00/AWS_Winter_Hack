import { lazy, Suspense, useMemo, useRef } from "react";
import { motion, useInView, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { DadiScene } from "../components/DadiScene";
import { Katori } from "../components/Katori";
import { SparkButton } from "../components/SparkButton";
import { Typewriter } from "../components/Typewriter";
import { Bunting, Scribble } from "../components/ui/Marks";
import { Magnetic } from "../components/ui/Magnetic";
import { VesselGlyph, vesselFor } from "../components/ui/VesselGlyph";
import { FrameArt } from "../components/film/FrameArt";
import type { FilmRow } from "../components/film/types";
import { amountOf } from "../engine/quest";
import { TryPour } from "../components/TryPour";
import { go } from "../lib/router";
import { LIVE } from "../live/config";
import { useStatus } from "../live/store";
import { useSandbox } from "../store/sandbox";
import { Dashboard } from "./Dashboard";

const Film = lazy(() => import("../components/film/Film"));

const THODA_SA = ["thoda sa", "ek chutki", "zara sa", "jitna dil kare", "mutthi bhar", "do-teen boond", "aankh se napo", "swaad anusaar", "bas itna"];
const SAMPLE = [
  { label: "½ tbsp", level: 0.125 },
  { label: "1 tbsp", level: 0.25 },
  { label: "2 tbsp", level: 0.5 },
  { label: "4 tbsp", level: 1 },
];

/** The front page: the story for visitors and the judge sandbox. `onSignIn` is set when it is shown before sign-in. */
export function Landing({ onSignIn }: { onSignIn?: () => void } = {}) {
  const s = useSandbox();
  const calm = useReducedMotion();
  const hero = useRef<HTMLElement>(null);
  const katoris = useRef<HTMLDivElement>(null);
  const more = () => (onSignIn ? onSignIn() : go("arcade"));
  const poured = useInView(katoris, { once: true, margin: "-15% 0px" });

  const { scrollYProgress: heroP } = useScroll({ target: hero, offset: ["start start", "end start"] });
  const heroFill = useTransform(heroP, [0, 1], [0.34, 0.85]);
  const textY = useTransform(heroP, [0, 1], [0, 60]);

  /** The film's amounts come from the actual sample quest, with their real provenance: AI estimates stay "~" and dashed. */
  const rows = useMemo<FilmRow[]>(() => s.quest.andaaz.flatMap((a) => {
    const m = amountOf(a); if (!m) return [];
    const same = a.ladder.filter((r) => r.unit === m.rung.unit).map((r) => r.value);
    return [{ id: a.id, ingredient: a.ingredient ?? "Amount", phrase: a.spokenPhrase, label: m.rung.label, approx: m.source !== "dadi", vessel: vesselFor(m.rung.unit), fill: m.rung.value / Math.max(...same, 1) }];
  }), [s.quest]);

  const rise = (i: number) => (calm ? {} : {
    initial: { y: 28, opacity: 0 }, whileInView: { y: 0, opacity: 1 }, viewport: { once: true, margin: "-8% 0px" },
    transition: { delay: i * 0.1, type: "spring" as const, stiffness: 180, damping: 22 },
  });

  return (
    <>
      {/* ───── Hero: a neon sign over the night kitchen. Dadi is the backdrop and scrolling moves her world in layers. ───── */}
      <section ref={hero} className="night-sky relative overflow-hidden text-cream">
        <Bunting className="absolute inset-x-0 top-0 z-20 h-10 sm:h-14" />
        <div aria-hidden="true" className="absolute inset-x-0 top-8 h-[23rem] [mask-image:linear-gradient(to_bottom,#000_78%,transparent)] lg:inset-y-0 lg:left-auto lg:right-0 lg:top-0 lg:h-auto lg:w-[56%] lg:[mask-image:none]">
          <DadiScene scroll={heroP} fill={heroFill} className="h-full w-full" />
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-night via-night/30 to-transparent lg:block" />

        <motion.div style={calm ? undefined : { y: textY }} className="relative mx-auto grid min-h-[min(48rem,calc(100svh-7rem))] max-w-6xl items-center px-4 pb-20 pt-[22rem] lg:pb-24 lg:pt-16">
          <div className="max-w-[44rem]">
            <motion.p className="mono mb-3 inline-flex items-center gap-2 rounded-full border-2 border-cream/40 bg-night/60 px-3.5 py-1 text-xs tracking-wide backdrop-blur"
              initial={calm ? false : { opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
              <span className="h-2 w-2 rounded-full bg-gajar" aria-hidden="true" /> A GRANDMOTHER&rsquo;S RECIPE, AS A GAME
            </motion.p>
            <h1 aria-label="Thoda Sa. Dadi says thoda sa." className="relative">
              <span aria-hidden="true" className="deva neon neon-flicker block text-[clamp(4.6rem,15vw,11rem)] leading-[1.12]" lang="hi">थोड़ा सा</span>
              <span aria-hidden="true" className="aside neon-pink relative -mt-[0.2em] ml-[4%] inline-block w-fit -rotate-3 text-[clamp(2.6rem,7.5vw,5.6rem)] leading-none">
                Thoda Sa<Scribble className="-bottom-1" color="#ffb300" delay={1} />
              </span>
            </h1>
            <p className="mt-5 max-w-[34ch] font-display text-[clamp(1.4rem,2.6vw,1.9rem)] leading-tight text-ghee">Dadi says thoda sa. Can you learn what she means?</p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Magnetic><SparkButton className="btn-gajar !min-h-14 !px-8 !text-lg" onClick={more}>{onSignIn ? "Sign in to your family" : "Play the sample recipe"}</SparkButton></Magnetic>
              <a href="#try" className="aside inline-flex min-h-11 items-center text-xl text-cream underline decoration-ghee decoration-2 underline-offset-[6px] hover:text-ghee">Try one pour</a>
              <a href="#/forge" className="aside inline-flex min-h-11 items-center text-xl text-cream underline decoration-ghee decoration-2 underline-offset-[6px] hover:text-ghee">See how it was made</a>
            </div>
            <p className="mt-6 max-w-[52ch] text-lg text-cream/90">
              Dadi never measured. Film her once and the app listens to her words, watches her hands, estimates every &ldquo;thoda sa&rdquo;,
              writes the recipe and turns it into a game. Then you learn her amounts by pouring them.
            </p>
            <p className="mono mt-4 max-w-[56ch] text-xs text-cream/70">{onSignIn ? "PRIVATE TO THE FAMILY · you sign in on the Amazon Cognito page · clips are erased after 7 days · every amount says whose it is" : LIVE ? "SIGNED IN · clips go to your family's private storage and are erased after 7 days · every amount says whose it is" : "JUDGE DEMO · no sign-up, nothing is uploaded anywhere · everything is labelled sample or live"}</p>
            <div className="ruled mt-7 max-w-[21rem] -rotate-[1.6deg] rounded-sm border-2 border-kadhai px-5 py-3 text-kadhai shadow-[6px_6px_0_0_rgba(0,0,0,.4)]">
              <p className="note text-[1.55rem] leading-[34px]"><Typewriter text="बस थोड़ा सा घी डालो, चलाती रहो..." delay={0.6} /></p>
              <p className="mono text-right text-xs text-kadhai-soft">Dadi, gajar ka halwa, 0:00</p>
            </div>
          </div>
        </motion.div>
        <div aria-hidden="true" className="check absolute inset-x-0 bottom-0 h-8 border-t-[3px] border-kadhai" />
      </section>

      {/* ───── The film: one pinned stage, four colours of kitchen, Dadi throughout ───── */}
      {calm ? (
        <FilmStatic rows={rows} title={s.quest.title} />
      ) : (
        <Suspense fallback={<div className="night-sky grid min-h-[60vh] place-items-center text-cream"><p className="aside text-2xl">Katori dhoo rahe hain...</p></div>}>
          <Film rows={rows} title={s.quest.title} />
        </Suspense>
      )}

      {/* ───── Four katoris on the table: the question the whole game asks ───── */}
      <section className="check relative overflow-hidden border-y-[3px] border-kadhai">
        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 lg:grid-cols-[0.85fr_1.15fr] lg:py-20">
          <div className="card -rotate-1 p-6">
            <p className="note text-xl text-halwa">Try it before you upload anything</p>
            <h2 className="mt-1 text-[clamp(2rem,4.6vw,3.2rem)]">Four katoris. <span className="aside text-mitti">One is hers.</span></h2>
            <p className="mt-3 max-w-[40ch] text-lg text-kadhai-soft">Same word, four very different amounts. The arcade teaches your eye which one Dadi means.</p>
            <div className="mt-5"><SparkButton className="btn-gajar" onClick={more}>{onSignIn ? "Sign in to play" : "Play the recipe"}</SparkButton></div>
          </div>
          <div aria-label="Four katoris filled to different levels" className="relative">
            <div ref={katoris} className="grid grid-cols-4 items-end gap-2 sm:gap-5">
              {SAMPLE.map((k, i) => (
                <motion.figure key={k.label} className="m-0 text-center"
                  initial={calm ? false : { y: 18, opacity: 0 }} whileInView={{ y: 0, opacity: 1 }} viewport={{ once: true, margin: "-10% 0px" }}
                  transition={{ delay: calm ? 0 : 0.15 + i * 0.12, type: "spring", stiffness: 260, damping: 22 }}>
                  <div className="relative drop-shadow-[4px_6px_0_rgba(34,17,47,.28)]">
                    <Katori level={0} tint="ghee" title={`Katori with ${k.label} of ghee`} />
                    <div className="absolute inset-0"><Katori level={k.level} tint="ghee" pour={calm ? undefined : { play: poured, delay: 0.9 + i * 0.35 }} /></div>
                  </div>
                  <figcaption className="mono mx-auto mt-2 w-fit rounded bg-paper px-2 text-sm font-medium shadow-[2px_2px_0_0_#22112f]">{k.label}</figcaption>
                </motion.figure>
              ))}
            </div>
            <motion.p className="note mx-auto mt-5 w-fit rotate-1 rounded bg-paper px-3 text-2xl text-halwa shadow-[3px_3px_0_0_#22112f]"
              animate={poured && !calm ? { rotate: [1, -2, 2, -1, 1] } : {}} transition={{ delay: 3, duration: 0.8 }}>
              Which one is her &ldquo;thoda sa&rdquo;?
            </motion.p>
          </div>
        </div>
      </section>

      <section id="try" className="mx-auto max-w-5xl scroll-mt-6 px-4 py-14">
        <TryPour onMore={more} />
      </section>

      <div className="marquee border-b-[3px] border-kadhai bg-kadhai py-3 text-kohra" role="img" aria-label={`Ways a grandmother says a little: ${THODA_SA.join(", ")}`}>
        <div aria-hidden="true" className="marquee-track font-hand text-2xl">
          {[0, 1].map((k) => (
            <span key={k} className="flex shrink-0 items-center">
              {THODA_SA.map((w) => <span key={w} className="flex items-center">{w}<span className="mx-6 text-gajar">&#10043;</span></span>)}
            </span>
          ))}
        </div>
      </div>

      {/* ───── Why a game ───── */}
      <section className="mx-auto max-w-6xl px-4 py-16">
        <div className="grid gap-6 md:grid-cols-[1fr_1.2fr]">
          <motion.h2 className="text-[clamp(2rem,4.6vw,3.2rem)]" {...rise(0)}>Why a <span className="aside text-mitti">game?</span></motion.h2>
          <motion.p className="max-w-[60ch] text-lg" {...rise(1)}>
            AI can hear Dadi and it can see her hands, so it can make a good estimate of how much &ldquo;thoda sa&rdquo; is. Only she
            knows for sure. So every amount says whose it is: an AI estimate until she taps, her own answer after. The arcade lets the
            family practise her measures, and every check she makes tells us how close the AI was.
          </motion.p>
        </div>
      </section>

      {/* ───── Close the loop ───── */}
      <section className="sunburst relative overflow-hidden bg-[#c4175f] text-cream">
        <Bunting className="absolute inset-x-0 top-0 h-10 sm:h-12" />
        <div className="relative mx-auto max-w-4xl px-4 pb-20 pt-24 text-center">
          <motion.h2 className="text-[clamp(2.8rem,9vw,6.5rem)] leading-[0.98]" {...rise(0)}>Ab Dadi ki <span className="aside text-ghee">baari.</span></motion.h2>
          <p className="mx-auto mt-4 max-w-[40ch] text-lg">One video of her cooking is all it takes. She only has to check.</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
            <SparkButton className="btn-gajar !min-h-14 !px-8 !text-lg" onClick={more}>{onSignIn ? "Sign in to your family" : "Play the sample recipe"}</SparkButton>
            <a href="#/forge" className="aside inline-flex min-h-11 items-center text-xl underline decoration-ghee decoration-2 underline-offset-[6px]">See how it was made</a>
          </div>
        </div>
      </section>
    </>
  );
}

/** Reduced motion: the film as four stacked chapters. Same words, same amounts, nothing pinned or scrubbed. */
function FilmStatic({ rows, title }: { rows: FilmRow[]; title: string }) {
  const show = rows.slice(0, 5);
  return (
    <section aria-label="How it works">
      <div className="night-sky px-4 py-14 text-cream"><div className="mx-auto max-w-5xl"><p className="mono text-sm text-cream/75">CHAPTER 1</p><h2 className="mt-2 text-[clamp(2.4rem,7vw,5rem)]">Dadi ne kabhi <span className="aside text-ghee">likha</span> nahi.</h2><p className="note mt-3 text-2xl text-ghee">&ldquo;bas thoda sa ghee, thoda sa chalo...&rdquo;</p></div></div>
      <div className="bg-[#c4175f] px-4 py-14 text-cream"><div className="mx-auto grid max-w-5xl items-center gap-6 md:grid-cols-2"><div><p className="mono text-sm">CHAPTER 2</p><h2 className="mt-2 text-[clamp(2.4rem,7vw,5rem)]">Bas ek <span className="aside text-ghee">video.</span></h2><p className="mt-3 text-lg">Someone films her hands. The app listens, watches the pinch, and circles every vague amount.</p></div><div className="mx-auto w-[min(70vw,20rem)] rounded border-[3px] border-kadhai bg-paper p-2 text-kadhai"><FrameArt className="block w-full" /><p className="mono text-center text-[0.65rem]">PLACEHOLDER · hand-drawn stand-in, real footage pending</p></div></div></div>
      <div className="bg-[#0b6f7a] px-4 py-14 text-cream"><div className="mx-auto max-w-3xl"><p className="mono text-sm">CHAPTER 3</p><h2 className="mt-2 text-[clamp(2.2rem,6vw,4rem)]">{title}, <span className="aside text-ghee">saaf-saaf.</span></h2>
        <ul className="card mt-4 list-none px-4 py-2 text-kadhai">{show.map((r) => (<li key={r.id} className="flex items-center gap-3 border-b border-dashed border-steel-deep/50 py-1 last:border-0"><VesselGlyph vessel={r.vessel} fill={r.fill} dashed={r.approx} size={38} /><span className="flex-1 font-semibold">{r.ingredient}</span><span className="mono text-sm">{r.approx ? "~" : ""}{r.label}</span></li>))}</ul></div></div>
      <div className="bg-[#ff9f1c] px-4 py-14 text-kadhai"><div className="mx-auto max-w-3xl text-center"><p className="mono text-sm">CHAPTER 4</p><h2 className="mt-2 text-[clamp(2.4rem,7vw,5rem)]">Ab khud <span className="aside text-mitti">daalo.</span></h2><button className="btn btn-gajar mt-6" onClick={() => go("arcade")}>Play the sample recipe</button></div></div>
    </section>
  );
}

/** The front door: the story for visitors and the judge sandbox, a personal "what next" page for someone signed in to a family. */
export function Home() {
  const st = useStatus();
  const signedInToFamily = LIVE && st.phase === "ready";
  return signedInToFamily ? <Dashboard /> : <Landing />;
}
