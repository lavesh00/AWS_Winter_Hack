import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import forgeJson from "../data/gajar-halwa.forge.json";
import type { ForgeStep } from "../data/types";
import { go } from "../lib/router";
import { LIVE } from "../live/config";
import { getState, useSandbox } from "../store/sandbox";

const LOG = forgeJson as ForgeStep[];

const HI: Record<string, string> = {
  Munshi: "मुंशी", "Shabd-Khoji": "शब्द", Nazar: "नज़र", Jodi: "जोड़ी", Tola: "तोला", Sur: "सुर", Pehredar: "पहरेदार", Tijori: "तिजोरी",
};
const JOB: Record<string, string> = {
  Munshi: "writes down every word, with times", "Shabd-Khoji": "finds the vague phrases", Nazar: "watches the hands",
  Jodi: "pairs words with actions", Tola: "estimates each amount, with reasons", Sur: "speaks the steps in Hindi", Pehredar: "blocks food-safety claims", Tijori: "locks the quest away",
};
const STATUS: Record<ForgeStep["status"], { text: string; ring: string; note: string }> = {
  ran_local: { text: "ran here", ring: "#256849", note: "Real code, run locally" },
  ran_aws: { text: "ran on AWS", ring: "#ee6a12", note: "Real AWS call" },
  fixture: { text: "scripted stand-in", ring: "#a1271d", note: "Fixture, no AWS call" },
  fallback: { text: "fallback", ring: "#a1271d", note: "Fell back to template" },
  not_run: { text: "not run", ring: "#3a414b", note: "Did not run" },
};

export function Forge() {
  const s = useSandbox();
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
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-4xl">Quest Forge</h1>
      <p className="mt-3 max-w-[62ch] text-lg">
        {real
          ? <>Each helper below is a step of the <strong>AWS run that made this recipe</strong> (Step Functions, with Transcribe and Bedrock Nova inside it). Sur speaks only when someone taps Hear Dadi, and Pehredar screens the words Nova wrote.</>
          : <>Each helper lights up when its stage finishes. This is a <strong>replay of a local run</strong> of the pipeline code on the sample recipe. Munshi and Nazar are scripted stand-ins here; sign in to a family and add a video to see a real AWS run.</>}
      </p>

      {s.live?.hasQuest && !real && (
        <p className="mt-4 max-w-[62ch] rounded-lg border-2 border-kadhai bg-paper px-4 py-3 text-sm" role="note">
          The animation below replays the <strong>sample</strong> run. This quest&rsquo;s own record: visual source{" "}
          <strong>{s.live.telemetry?.visualSource ?? s.quest.provenance.visualSource}</strong>
          {s.live.telemetry?.executionArn ? <>, execution <code className="break-all">{s.live.telemetry.executionArn}</code></> : <>, no Step Functions execution recorded</>}.
        </p>
      )}

      <ol className="m-0 mt-10 grid list-none gap-y-8 p-0 sm:grid-cols-2 lg:grid-cols-7" aria-label="Rasoi Helpers">
        {steps.map((st, i) => {
          const on = real || i < lit;
          const meta = STATUS[st.status];
          return (
            <li key={st.helper} className="relative flex flex-col items-center text-center"
              aria-label={`${st.helper}, ${st.service}: ${on ? meta.text : "waiting"}`}>
              <motion.div
                animate={{ scale: on ? 1 : 0.92, opacity: on ? 1 : 0.38 }}
                transition={{ type: "spring", stiffness: 300, damping: 22 }}
                className="steel-rim relative flex h-24 w-24 items-center justify-center rounded-full bg-paper"
                style={{ outline: on ? `4px ${st.status === "fixture" || st.status === "fallback" ? "dashed" : "solid"} ${meta.ring}` : "4px solid transparent", outlineOffset: 4 }}>
                <span className="font-display text-2xl leading-none">{HI[st.helper]}</span>
              </motion.div>
              <h2 className="mt-6 text-lg">{st.helper}</h2>
              <p className="text-sm text-kadhai-soft">{st.service}</p>
              <p className="mt-1 text-sm">{JOB[st.helper]}</p>
              <span className="chip mt-2" style={{ color: on ? meta.ring : "#3a414b" }}>{on ? (real && st.helper === "Sur" ? "on demand" : meta.text) : "waiting"}</span>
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
            <button className="btn btn-ghost" onClick={() => go("review")}>Review the recipe</button>
          </div>
        </div>
        <div>
          <h2 className="text-2xl">The words it caught</h2>
          <ul className="m-0 mt-3 flex list-none flex-wrap gap-2 p-0">
            {s.quest.andaaz.map((a) => (
              <li key={a.id} className="chip bg-paper font-hand !text-base" style={{ color: "#1e2229" }}>{a.spokenPhrase}</li>
            ))}
          </ul>
          <p className="mt-3 max-w-[56ch] text-sm text-kadhai-soft">
            Found by a rule-based lexicon (plus a suggester for words outside it), not by a model deciding amounts, so the same words always give the same result.
            Each one becomes a Thoda Sa? round.
          </p>
        </div>
      </section>
    </div>
  );
}
