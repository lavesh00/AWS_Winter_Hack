import { motion, useReducedMotion } from "framer-motion";
import { Katori } from "../components/Katori";
import { go } from "../lib/router";

const SAMPLE = [
  { label: "½ tbsp", level: 0.125 },
  { label: "1 tbsp", level: 0.25 },
  { label: "2 tbsp", level: 0.5 },
  { label: "4 tbsp", level: 1 },
];

const STEPS = [
  ["Upload one video", "Dadi cooks. Someone films her hands. That is the only thing anyone has to do."],
  ["The app does the rest", "It transcribes her words, watches her hands, lines the two up and estimates every “thoda sa”."],
  ["A recipe and an arcade", "A step-by-step recipe a first-timer can follow, and the same recipe as a game: pour the right amount."],
  ["Dadi checks, once", "She taps yes or no on each estimate. Her answer then replaces the AI’s and the family’s game scores against it."],
];

export function Home() {
  const calm = useReducedMotion();
  return (
    <>
      <section className="relative border-b-2 border-kadhai">
        <div aria-hidden="true" className="window-panes absolute inset-y-0 right-0 hidden w-1/2 lg:block" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 lg:grid-cols-[1.1fr_1fr] lg:py-20">
          <div>
            <h1 className="text-[clamp(2.6rem,7vw,5.2rem)]">Dadi says<br />thoda sa.</h1>
            <p className="mt-5 max-w-[34ch] font-display text-[clamp(1.4rem,3vw,2rem)] leading-tight text-kadhai-soft">
              Can you learn what she means?
            </p>
            <p className="mt-6 max-w-[52ch] text-lg">
              No recipe can say how much a grandmother means by &ldquo;a little&rdquo;. Upload one video of her cooking and
              the app works it out: it listens to her words, watches her hands, estimates every &ldquo;thoda sa&rdquo;, writes the
              recipe and turns it into a game. Dadi only has to check.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button className="btn btn-gajar" onClick={() => go("arcade")}>Play the sample recipe</button>
              <button className="btn btn-ghost" onClick={() => go("upload")}>Add a video</button>
              <button className="btn btn-ghost" onClick={() => go("forge")}>See how it was made</button>
            </div>
            <p className="mt-4 text-sm text-kadhai-soft">Judge Demo: no sign-up, nothing is uploaded anywhere. Everything is labelled sample or live.</p>
          </div>

          <div aria-label="Four katoris filled to different levels" className="relative">
            <div className="ruled mx-auto max-w-[28rem] -rotate-[1.2deg] rounded-sm border-2 border-kadhai px-5 py-3 shadow-[6px_6px_0_0_rgba(30,34,41,.18)]">
              <p className="font-hand text-[1.7rem] leading-[34px]">बस थोड़ा सा घी डालो, चलाती रहो...</p>
              <p className="text-right text-sm text-kadhai-soft">Dadi, gajar ka halwa, 0:00</p>
            </div>
            <div className="mt-8 grid grid-cols-4 items-end gap-2 sm:gap-4">
              {SAMPLE.map((s, i) => (
                <motion.figure key={s.label} className="m-0 text-center"
                  initial={calm ? false : { y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: calm ? 0 : 0.15 + i * 0.12, type: "spring", stiffness: 260, damping: 22 }}>
                  <div className="relative">
                    <Katori level={0} tint="ghee" title={`Katori with ${s.label} of ghee`} />
                    <motion.div className="absolute inset-0" initial={calm ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 + i * 0.12 }}>
                      <Katori level={s.level} tint="ghee" />
                    </motion.div>
                  </div>
                  <figcaption className="mt-1 text-sm font-semibold tabular-nums">{s.label}</figcaption>
                </motion.figure>
              ))}
            </div>
            <p className="mt-3 text-center font-hand text-xl text-halwa">Which one is her &ldquo;thoda sa&rdquo;?</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-3xl">One video, four moments</h2>
        <ol className="m-0 mt-6 grid list-none gap-3 p-0 md:grid-cols-4">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="ticket bg-paper px-6 py-5" style={{ marginTop: i % 2 ? 14 : 0 }}>
              <span className="font-display text-3xl text-gajar" aria-hidden="true">{i + 1}</span>
              <h3 className="mt-1 text-xl">{t}</h3>
              <p className="mt-2 text-[0.95rem] text-kadhai-soft">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-6xl px-4">
        <div className="grid gap-8 border-t-2 border-kadhai pt-10 md:grid-cols-[1fr_1.2fr]">
          <h2 className="text-3xl">Why a game</h2>
          <p className="max-w-[60ch] text-lg">
            AI can hear Dadi and it can see her hands, so it can make a good estimate of how much &ldquo;thoda sa&rdquo; is. Only she
            knows for sure. So every amount says whose it is: an AI estimate until she taps, her own answer after. The arcade lets the
            family practise her measures, and every check she makes tells us how close the AI was.
          </p>
        </div>
      </section>
    </>
  );
}
