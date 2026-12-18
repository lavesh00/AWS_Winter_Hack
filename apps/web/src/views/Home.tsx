import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { HeroScene } from "../components/HeroScene";
import { TryPour } from "../components/TryPour";
import { go } from "../lib/router";
import { LIVE } from "../live/config";
import { useStatus } from "../live/store";
import { Dashboard } from "./Dashboard";

const STEPS = [
  ["Upload one video", "Dadi cooks. Someone films her hands. That is the only thing anyone has to do."],
  ["The app does the rest", "It transcribes her words, watches her hands, lines the two up and estimates every “thoda sa”."],
  ["A recipe and an arcade", "A step-by-step recipe a first-timer can follow, and the same recipe as a game: pour the right amount."],
  ["Dadi checks, once", "She taps yes or no on each estimate. Her answer then replaces the AI’s and the family’s game scores against it."],
];

const PHRASES = ["थोड़ा सा", "चुटकी भर", "मुट्ठी भर", "बस इतना", "अंदाज़ से", "जब तक रंग न बदले"];

function Reveal({ children, delay = 0, className = "" }: { children: React.ReactNode; delay?: number; className?: string }) {
  const calm = useReducedMotion();
  return (
    <motion.div className={className} initial={calm ? false : { y: 26, opacity: 0 }} whileInView={{ y: 0, opacity: 1 }} viewport={{ once: true, margin: "-60px" }}
      transition={{ delay, type: "spring", stiffness: 140, damping: 20 }}>{children}</motion.div>
  );
}

function PhraseRotator() {
  const calm = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => { if (calm) return; const id = window.setInterval(() => setI((n) => (n + 1) % PHRASES.length), 2000); return () => window.clearInterval(id); }, [calm]);
  return (
    <span className="relative inline-block min-w-[6ch] align-baseline" aria-live="off">
      <AnimatePresence mode="wait">
        <motion.span key={i} lang="hi" className="inline-block font-hand text-halwa" initial={calm ? false : { y: 22, opacity: 0, rotate: -3 }} animate={{ y: 0, opacity: 1, rotate: 0 }} exit={{ y: -22, opacity: 0 }} transition={{ duration: 0.28 }}>
          {PHRASES[i]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function Landing({ onSignIn }: { onSignIn?: () => void } = {}) {
  const calm = useReducedMotion();
  const more = () => (onSignIn ? onSignIn() : go("arcade"));
  return (
    <>
      <section className="relative overflow-hidden border-b-2 border-kadhai">
        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 lg:grid-cols-[1.05fr_1fr] lg:py-16">
          <div>
            <motion.p className="font-hand text-2xl text-halwa" initial={calm ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>Andaaz se, for every family recipe</motion.p>
            <h1 className="text-[clamp(2.6rem,7vw,5.2rem)] leading-[1.02]">
              {["Dadi", "says"].map((w, i) => (
                <motion.span key={w} className="mr-[0.25em] inline-block" initial={calm ? false : { y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.1 + i * 0.12, type: "spring", stiffness: 160, damping: 16 }}>{w}</motion.span>
              ))}
              <br />
              <PhraseRotator />
            </h1>
            <motion.p className="mt-5 max-w-[34ch] font-display text-[clamp(1.4rem,3vw,2rem)] leading-tight text-kadhai-soft" initial={calm ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
              Can you learn what she means?
            </motion.p>
            <motion.p className="mt-5 max-w-[52ch] text-lg" initial={calm ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.65 }}>
              No recipe can say how much a grandmother means by &ldquo;a little&rdquo;. Upload one video of her cooking. The app listens to her words,
              watches her hands, writes the recipe and turns it into a game. Dadi only has to check.
            </motion.p>
            <motion.div className="mt-7 flex flex-wrap gap-3" initial={calm ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 }}>
              {onSignIn ? <button className="btn btn-gajar !min-h-14 !px-8 !text-lg" onClick={onSignIn}>Sign in to your family</button>
                : <button className="btn btn-gajar !min-h-14 !px-8 !text-lg" onClick={() => go("arcade")}>Play the sample recipe</button>}
              <a className="btn btn-ghost no-underline" href="#try">Try one pour</a>
              <button className="btn btn-ghost" onClick={() => go("forge")}>See how it was made</button>
            </motion.div>
            <p className="mt-4 text-sm text-kadhai-soft">{onSignIn ? "Dadi's kitchen is private to the family. You sign in on the Amazon Cognito page." : "Judge Demo: no sign-up, nothing is uploaded anywhere. Everything is labelled sample or live."}</p>
          </div>
          <motion.div initial={calm ? false : { opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.2, type: "spring", stiffness: 120, damping: 18 }}>
            <HeroScene />
          </motion.div>
        </div>
        <div className="overflow-hidden border-t-2 border-kadhai bg-kadhai py-2 text-kohra" aria-hidden="true">
          <div className="marquee flex w-max gap-10 whitespace-nowrap font-hand text-2xl">
            {[0, 1].map((k) => <span key={k} className="flex gap-10">{[...PHRASES, ...PHRASES].map((p, i) => <span key={`${k}-${i}`}>{p} <span className="text-gajar">{"\u2726"}</span></span>)}</span>)}
          </div>
        </div>
      </section>

      <section id="try" className="mx-auto max-w-5xl scroll-mt-6 px-4 py-14">
        <Reveal><TryPour onMore={more} /></Reveal>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-14">
        <Reveal><h2 className="text-3xl">One video, four moments</h2></Reveal>
        <ol className="m-0 mt-6 grid list-none gap-3 p-0 md:grid-cols-4">
          {STEPS.map(([t, d], i) => (
            <li key={t} style={{ marginTop: i % 2 ? 14 : 0 }}>
              <Reveal delay={i * 0.08}>
                <div className="ticket h-full bg-paper px-6 py-5 transition-transform hover:-translate-y-1">
                  <span className="font-display text-4xl text-gajar" aria-hidden="true">{i + 1}</span>
                  <h3 className="mt-1 text-xl">{t}</h3>
                  <p className="mt-2 text-[0.95rem] text-kadhai-soft">{d}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-6xl px-4">
        <Reveal>
          <div className="grid gap-8 border-t-2 border-kadhai pt-10 md:grid-cols-[1fr_1.2fr]">
            <h2 className="text-3xl">Why a game</h2>
            <p className="max-w-[60ch] text-lg">
              AI can hear Dadi and it can see her hands, so it can make a good estimate of how much &ldquo;thoda sa&rdquo; is. Only she
              knows for sure. So every amount says whose it is: an AI estimate until she taps, her own answer after. The arcade lets the
              family practise her measures, and every check she makes tells us how close the AI was.
            </p>
          </div>
        </Reveal>
      </section>
    </>
  );
}

/** The front door: the story for visitors and the judge sandbox, a personal "what next" page for someone signed in to a family. */
export function Home() {
  const st = useStatus();
  const signedInToFamily = LIVE && st.phase === "ready";
  return signedInToFamily ? <Dashboard /> : <Landing />;
}
