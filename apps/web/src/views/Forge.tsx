import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import forgeJson from "../data/gajar-halwa.forge.json";
import type { ForgeStep } from "../data/types";
import { Bunting } from "../components/ui/Marks";
import { go } from "../lib/router";
import { LIVE } from "../live/config";
import { getState, useSandbox, useWho } from "../store/sandbox";

const LOG = forgeJson as ForgeStep[];

const HI: Record<string, string> = {
  Munshi: "मुंशी", "Shabd-Khoji": "शब्द", Nazar: "नज़र", Jodi: "जोड़ी", Tola: "तोला", Sur: "सुर", Pehredar: "पहरेदार", Tijori: "तिजोरी",
};
const JOB: Record<string, string> = {
  Munshi: "writes down every word, with times", "Shabd-Khoji": "finds the vague phrases", Nazar: "watches the hands",
  Jodi: "pairs words with actions", Tola: "estimates each amount, with reasons", Sur: "speaks the steps in Hindi", Pehredar: "blocks food-safety claims", Tijori: "locks the quest away",
};
const HUE = ["#c4175f", "#ff9f1c", "#0b6f7a", "#1b7a49", "#e0307c", "#ffb300", "#6a2c91"];
const STATUS: Record<ForgeStep["status"], { text: string; ring: string; note: string }> = {
  ran_local: { text: "ran here", ring: "var(--color-pudina)", note: "Real code, run locally" },
  ran_aws: { text: "ran on AWS", ring: "var(--color-steel-deep)", note: "Real AWS call" },
  fixture: { text: "scripted stand-in", ring: "var(--color-halwa)", note: "Fixture, no AWS call" },
  fallback: { text: "fallback", ring: "var(--color-halwa)", note: "Fell back to template" },
  not_run: { text: "not run", ring: "var(--color-kadhai-soft)", note: "Did not run" },
};

export function Forge() {
  const s = useSandbox();
  const who = useWho(); // only the Keeper can open Review; for anyone else the button leads to "not your part of the kitchen"
  const calm = useReducedMotion();
  const [lit, setLit] = useState(LOG.length); // static view first: everything shown
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearInterval(timer.current), []);

  const replay = () => {
    setPlaying(true); setLit(0);
    let i = 0;
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      i += 1; setLit(i);
      if (i >= LOG.length) { window.clearInterval(timer.current); setPlaying(false); }
    }, calm ? 60 : 650);
  };
  void getState;

  // A real run: this family's recipe has a Step Functions execution, so each helper's state comes from that recipe's own record.
  const tel = s.live?.telemetry;
  const real = LIVE && !!tel?.executionArn;
  const prov = tel?.provenance ?? s.quest.provenance;
  const nova = prov.visualSource === "nova";
  const steps: ForgeStep[] = real ? LOG.map((st) => {
    const status: ForgeStep["status"] =
      st.helper === "Munshi" ? (prov.transcriptBackend?.startsWith("transcribe") ? "ran_aws" : "fixture")
      : st.helper === "Nazar" ? (nova ? "ran_aws" : prov.visualSource === "manual" ? "fixture" : "fallback")
      : st.helper === "Pehredar" ? (nova ? "ran_aws" : "not_run")
      : st.helper === "Sur" ? "not_run"
      : "ran_aws";
    return { ...st, status, ms: null };
  }) : LOG;
  const sealedCount = s.quest.andaaz.filter((a) => a.status === "sealed").length;

  return (
    <div>
      <header className="night-sky relative overflow-hidden text-cream">
        <Bunting className="absolute inset-x-0 top-0 h-9" />
        <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-16">
          <h1 className="mt-1 text-[clamp(2.6rem,7vw,5rem)] leading-none">Quest <span className="aside text-ghee">Forge</span></h1>
          <p className="mt-4 max-w-[62ch] text-lg text-cream/90">
            {real
              ? <>Each helper below is a step of the <strong>AWS run that made this recipe</strong> (Step Functions, with Transcribe and Bedrock Nova inside it). Sur speaks only when someone taps Hear Dadi, and Pehredar screens the words Nova wrote.</>
              : <>Each helper lights up when its stage finishes. This is a <strong>replay of a local run</strong> of the pipeline code on the sample recipe. Munshi and Nazar are scripted stand-ins here; sign in to a family and add a video to see a real AWS run.</>}
          </p>
          <div className="mt-5 flex items-center gap-3" aria-hidden="true">
            <div className="h-4 w-full max-w-md overflow-hidden rounded-full border-[3px] border-cream/80 bg-night">
              <motion.div className="h-full bg-gajar" animate={{ width: `${(lit / LOG.length) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
            </div>
            <span className="mono text-sm text-cream/85">{lit} / {LOG.length}</span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-10">
      {s.live?.hasQuest && !real && (
        <p className="card max-w-[62ch] px-4 py-3 text-sm" role="note">
          The animation below replays the <strong>sample</strong> run. This quest&rsquo;s own record: visual source{" "}
          <strong>{s.live.telemetry?.visualSource ?? s.quest.provenance.visualSource}</strong>
          {s.live.telemetry?.executionArn ? <>, execution <code className="break-all">{s.live.telemetry.executionArn}</code></> : <>, no Step Functions execution recorded</>}.
        </p>
      )}

      <ol className="relative m-0 mt-6 grid list-none gap-y-10 p-0 sm:grid-cols-2 lg:grid-cols-8" aria-label="Rasoi Helpers">
        <span aria-hidden="true" className="absolute left-[6%] right-[6%] top-10 hidden border-t-[3px] border-dashed border-steel-deep/60 lg:block" />
        {steps.map((st, i) => {
          const on = real || i < lit;
          const meta = STATUS[st.status];
          const fake = st.status === "fixture" || st.status === "fallback";
          return (
            <li key={st.helper} className="relative flex flex-col items-center text-center"
              aria-label={`${st.helper}, ${st.service}: ${on ? meta.text : "waiting"}`}>
              <motion.div
                animate={{ scale: on ? 1 : 0.9, opacity: on ? 1 : 0.5, rotate: on ? 0 : -4 }}
                transition={{ type: "spring", stiffness: 300, damping: 18 }}
                className="relative z-10 flex h-20 w-20 items-center xl:h-24 xl:w-24 justify-center rounded-full border-[3px] border-kadhai text-cream shadow-[4px_4px_0_0_#22112f]"
                style={{ background: on ? HUE[i % HUE.length] : "var(--color-paper)", color: on ? (i === 1 || i === 5 ? "#22112f" : "#fff3dc") : undefined, outline: `4px ${fake ? "dashed" : "solid"} ${on ? meta.ring : "transparent"}`, outlineOffset: 5 }}>
                <span className="deva font-display text-2xl leading-none">{HI[st.helper]}</span>
                {on && <span aria-hidden="true" className="absolute -right-1 -top-1 grid h-7 w-7 place-items-center rounded-full border-[3px] border-kadhai bg-paper text-sm text-kadhai">{fake ? "~" : st.status === "not_run" ? "–" : "✓"}</span>}
              </motion.div>
              <h2 className="mt-6 text-lg">{st.helper}</h2>
              <p className="text-sm text-kadhai-soft">{st.service}</p>
              <p className="mt-1 text-sm">{JOB[st.helper]}</p>
              <span className="chip mt-2" style={{ color: on ? meta.ring : "var(--color-kadhai-soft)" }}>{on ? (real && st.helper === "Sur" ? "on demand" : meta.text) : "waiting"}</span>
              {on && st.ms !== null ? <p className="mt-1 text-sm tabular-nums text-kadhai-soft">{st.ms} ms measured</p> : null}
            </li>
          );
        })}
      </ol>

      {real ? (
        <p className="mt-10 max-w-[62ch] text-sm text-kadhai-soft">
          Execution <code className="break-all">{tel?.executionArn}</code>. Per-step timings are in the Step Functions console; this screen does not measure them.
        </p>
      ) : (
        <div className="mt-10 flex flex-wrap items-center gap-3">
          <button className="btn btn-kadhai" onClick={replay} disabled={playing}>{playing ? "Replaying..." : "Replay the forge"}</button>
          <p className="text-sm text-kadhai-soft">Replay speed is fixed for viewing. The measured milliseconds are from the recorded local run.</p>
        </div>
      )}

      <section className="mt-12 grid gap-8 border-t-2 border-kadhai pt-8 md:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 className="text-2xl">What came out</h2>
          <p className="mt-2 text-lg">
            <strong>{s.quest.levels.length} steps</strong> from Dadi&rsquo;s clip, and <strong>{s.quest.andaaz.length} vague amounts</strong>
            {s.quest.autoPublished ? ", each estimated by the app and labelled, so the recipe and the arcade opened by themselves." : " that no one can fill in but her."}
          </p>
          <p className="mt-1 text-kadhai-soft">{sealedCount} of {s.quest.andaaz.length} checked by Dadi so far.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            {s.quest.status === "published" && <button className="btn btn-gajar" onClick={() => go("arcade")}>Play the arcade</button>}
            {who.role === "KEEPER" && <button className="btn btn-ghost" onClick={() => go("review")}>Review the recipe</button>}
          </div>
        </div>
        <div>
          <h2 className="text-2xl">The words it caught</h2>
          <ul className="m-0 mt-3 flex list-none flex-wrap gap-2 p-0">
            {s.quest.andaaz.map((a) => (
              <li key={a.id} className="chip bg-paper font-hand !text-base !text-kadhai" >{a.spokenPhrase}</li>
            ))}
          </ul>
          <p className="mt-3 max-w-[56ch] text-sm text-kadhai-soft">
            Found by a rule-based lexicon (plus a suggester for words outside it), not by a model deciding amounts, so the same clip always gives the same words.
            The amounts are different: a video model helps estimate them, so they can vary between runs until Dadi confirms them.
            Each word becomes a Thoda Sa? round.
          </p>
        </div>
      </section>
      </div>
    </div>
  );
}
