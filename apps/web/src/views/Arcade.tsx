import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IDLE, Kitchen, type Live } from "../components/Kitchen";
import { Measure } from "../components/Measure";
import type { Answer, Play, Stage } from "../engine/arcade";
import { describeRung, formatVolume, toLiters } from "../engine/measures";
import { fraction, recipeIngredients, recipeTools, sceneFor } from "../engine/scene";
import { go } from "../lib/router";
import { narrate } from "../lib/narrate";
import { canSpeak, speak } from "../lib/speech";
import { LIVE } from "../live/config";
import { narrationUrl } from "../store/actions";
import { useSandbox, useWho } from "../store/sandbox";
import * as A from "../store/arcade";

const BAND_COLOR: Record<string, string> = { Perfect: "#256849", Shabaash: "#256849", Close: "#7a5200", Andaaz: "#a1271d", Far: "#a1271d" };
const stars = (points: number) => (points >= 80 ? 3 : points >= 50 ? 2 : points >= 20 ? 1 : 0);
const Stars = ({ n, size = "text-3xl" }: { n: number; size?: string }) => (
  <span className={`${size} leading-none tracking-wider`} aria-label={`${n} of 3 stars`}>
    {[0, 1, 2].map((i) => <span key={i} style={{ color: i < n ? "#e8a100" : "#c9c2b0" }}>★</span>)}
  </span>
);

/**
 * Rasoi Arcade: Dadi's recipe as a cooking game. Each stage is a level in her kitchen: you do what she did, with your own hands
 * on the jar. The score comes from how close your amount is to hers, never from speed. In live mode the server holds her amount.
 */
export function Arcade() {
  const s = useSandbox();
  const who = useWho();
  const [view, setView] = useState<({ ok: true } & A.ArcadeView) | { ok: false; error: string } | null>(null);
  const [at, setAt] = useState(0);
  const [last, setLast] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [paid, setPaid] = useState<number | null>(null);

  const reload = useCallback(async () => { setView(await A.load()); }, []);
  useEffect(() => { setAt(0); setLast(null); setPaid(null); void reload(); }, [reload, who.sub, s.quest.questId, s.live?.activeQuestId]);

  if (!view) return <div className="mx-auto max-w-3xl px-4 py-14"><p role="status">Opening Dadi&rsquo;s kitchen...</p></div>;
  if (!view.ok) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14">
        <h1 className="text-4xl">Cook with Dadi</h1>
        <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{view.error}</p>
        <button className="btn btn-gajar mt-6" onClick={() => go("upload")}>Add a video</button>
      </div>
    );
  }

  const { stages, play } = view;
  const done = play.finished;
  const answered = (st: Stage) => st.pours.every((p) => play.answers.some((a) => a.andaazId === p.andaazId));
  const firstOpen = Math.max(0, stages.findIndex((st) => st.kind === "pour" && !answered(st)));
  const idx = Math.min(at, stages.length - 1);
  const stage = stages[idx];
  const starOf = (st: Stage) => {
    const mine = st.pours.map((p) => play.answers.find((a) => a.andaazId === p.andaazId)).filter(Boolean) as Answer[];
    return mine.length ? Math.round(mine.reduce((n, a) => n + stars(a.points), 0) / mine.length) : null;
  };
  const totalStars = stages.reduce((n, st) => n + (starOf(st) ?? 0), 0);

  const finish = async () => {
    setBusy(true); setErr(null);
    const r = await A.finish();
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    setPaid(r.xp);
    await reload();
  };
  const again = async () => { await A.restart(); setAt(0); setLast(null); setPaid(null); await reload(); };
  const canFinish = stages.filter((st) => st.kind === "pour").every(answered);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl md:text-4xl">Cook with Dadi</h1>
          <p className="text-sm text-kadhai-soft">{view.title}. Do what Dadi did. You are scored on the amount, not on speed.</p>
        </div>
        <div className="flex items-center gap-4 rounded-full border-2 border-kadhai bg-paper px-4 py-2" aria-live="polite">
          <span className="text-sm text-kadhai-soft">Score</span><strong className="text-2xl tabular-nums">{play.total}</strong>
          <Stars n={Math.min(3, Math.round(totalStars / Math.max(1, stages.length)))} size="text-xl" />
        </div>
      </div>

      <ol className="m-0 mt-4 flex list-none flex-wrap items-center gap-1 p-0" aria-label="Levels">
        {stages.map((st, i) => {
          const ok = st.kind === "pour" ? answered(st) : i < firstOpen || done;
          const sc = starOf(st);
          return (
            <li key={st.n} className="flex items-center gap-1">
              {i > 0 && <span aria-hidden="true" className="h-0.5 w-3 bg-kadhai/40" />}
              <button className={`flex h-12 min-w-12 flex-col items-center justify-center rounded-full border-2 px-2 font-display leading-none ${i === idx ? "border-gajar bg-gajar text-kohra" : ok ? "border-kadhai bg-paper text-kadhai" : "border-kadhai/40 bg-paper text-kadhai-soft"}`}
                aria-label={`Level ${st.n}: ${st.title}${ok ? ", done" : ""}`} aria-current={i === idx ? "step" : undefined} onClick={() => { setAt(i); setLast(null); }}>
                <span className="text-lg">{st.n}</span>
                {sc !== null && <span className="text-[10px]" style={{ color: i === idx ? "#fff" : "#e8a100" }}>{"★".repeat(sc) || "·"}</span>}
              </button>
            </li>
          );
        })}
      </ol>

      {err && <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{err}</p>}

      {done ? <Summary play={play} stages={stages} paid={paid} stars={totalStars} onAgain={again} /> : (
        <Level key={`${play.run}-${stage.n}`} stages={stages} index={idx} play={play} last={last}
          onResult={(r) => { setLast(r); void reload(); }}
          onNext={() => { setLast(null); setAt((i) => Math.min(i + 1, stages.length - 1)); }} isLast={idx >= stages.length - 1} />
      )}

      {!done && (
        <div className="mt-6 flex flex-wrap items-center gap-3 border-t-2 border-kadhai pt-4">
          <button className="btn btn-gajar" disabled={!canFinish || busy} onClick={finish}>{busy ? "Scoring..." : "Finish the recipe"}</button>
          {!canFinish && <p className="text-sm text-kadhai-soft">Pour at every amount level first. Level {firstOpen + 1} is still open.</p>}
        </div>
      )}
    </div>
  );
}

function Level({ stages, index, play, last, onResult, onNext, isLast }: {
  stages: Stage[]; index: number; play: Play; last: Answer | null; onResult: (a: Answer) => void; onNext: () => void; isLast: boolean;
}) {
  const stage = stages[index];
  const scene = useMemo(() => sceneFor(stages, index), [stages, index]);
  const jars = useMemo(() => recipeIngredients(stages), [stages]);
  const tools = useMemo(() => recipeTools(stages), [stages]);
  const [live, setLive] = useState<Live>(IDLE);
  const mine = stage.pours.map((p) => play.answers.find((a) => a.andaazId === p.andaazId)).filter(Boolean) as Answer[];
  const shown = last ?? (mine.length === stage.pours.length && mine.length ? mine[mine.length - 1] : null);
  const calm = useReducedMotion();
  const [voice, setVoice] = useState<string | null>(null);
  /** Read the step aloud: Amazon Polly (Kajal) through the API when it is on, the browser's voice otherwise, and say which one spoke. */
  const hear = () => {
    setVoice("One moment...");
    void narrate({
      polly: LIVE ? () => narrationUrl(stage.n, "hi") : null,
      play: (url) => new Audio(url).play(),
      browser: canSpeak() ? () => speak(stage.quote || stage.title, "hi-IN") : null,
    }).then((r) => setVoice(r.source === "polly" ? "Voice: Amazon Polly (Kajal)." : r.source === "none" ? "No voice is available on this device." : `Voice: ${r.label}.`));
  };
  useEffect(() => setVoice(null), [stage.n]);

  return (
    <section className="mt-4" aria-labelledby={`stage-${stage.n}`}>
      <div className="rounded-2xl rounded-bl-sm border-2 border-kadhai bg-paper px-4 py-2 shadow-[3px_3px_0_0_rgba(30,34,41,.2)]">
        <p className="text-xs font-semibold uppercase tracking-wide text-gajar">Level {stage.n} of {stages.length}</p>
        <h2 id={`stage-${stage.n}`} className="flex flex-wrap items-center gap-3 text-2xl leading-tight">{stage.title}
          <button className="btn btn-ghost !min-h-10 !px-3 !text-sm" onClick={hear} aria-label={`Hear Dadi say step ${stage.n}`}>Hear Dadi</button>
        </h2>
        {voice && <p role="status" className="text-sm text-kadhai-soft">{voice}</p>}
        {stage.quote && <p className="font-hand text-xl leading-snug" lang="hi">Dadi: &ldquo;{stage.quote}&rdquo;</p>}
        {stage.instruction.trim().toLowerCase() !== stage.title.trim().toLowerCase() && <p className="mt-1 text-sm">{stage.instruction}</p>}
      </div>
      <div className="relative mt-3">
        <Kitchen scene={scene} live={live} jars={jars} tools={tools}
          label={`Dadi's kitchen, level ${stage.n}: ${scene.caption}. ${scene.heat === "off" ? "The stove is off." : `The flame is ${scene.heat}.`}`} />
        <AnimatePresence>
          {shown && (
            <motion.div key={`${shown.andaazId}-${shown.poured.value}`} role="status" className="absolute right-[4%] top-[6%] w-fit max-w-[44%] rounded-2xl border-2 border-kadhai bg-paper px-6 py-3 text-center shadow-[5px_5px_0_0_rgba(30,34,41,.25)]"
              initial={calm ? false : { scale: 0.4, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 18 }}>
              <p className="font-display text-4xl leading-none" style={{ color: BAND_COLOR[shown.band] }}>{shown.band}{shown.band === "Shabaash" ? "!" : ""} <span className="text-2xl" lang="hi">{shown.bandHi}</span></p>
              <p className="mt-1"><Stars n={stars(shown.points)} size="text-4xl" /></p>
              <p className="text-sm text-kadhai-soft">+{shown.points} points</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {stage.checkpoint && (
        <p className="mt-3 rounded-lg border-2 border-kadhai bg-paper px-3 py-2 text-sm">
          <strong>Look for this:</strong> {stage.checkpoint}. A cue from Dadi&rsquo;s video, not a promise that it is done or safe.
        </p>
      )}

      <div className="mt-4 grid gap-5 md:grid-cols-[1fr_auto] md:items-start">
        <div>
          {stage.kind === "pour" && stage.pours.map((p) => (
            <Pour key={p.andaazId} pour={p} scene={scene} done={play.answers.find((a) => a.andaazId === p.andaazId) ?? null} onLive={setLive} onResult={onResult} />
          ))}
          {stage.kind === "stir" && <Stir stage={stage} done={String(stage.n) in play.stirs ? play.stirs[String(stage.n)] : null} onLive={setLive} />}
          {stage.kind === "watch" && <Hands scene={scene} stage={stage} onLive={setLive} />}
          {shown && <ResultLine a={shown} />}
        </div>
        <button className="btn btn-gajar md:min-w-44" onClick={onNext} disabled={isLast}>{isLast ? "Last level" : "Next level"}</button>
      </div>
    </section>
  );
}

function Pour({ pour, scene, done, onLive, onResult }: {
  pour: Stage["pours"][number]; scene: ReturnType<typeof sceneFor>; done: Answer | null; onLive: (l: Live) => void; onResult: (a: Answer) => void;
}) {
  const s = useSandbox();
  const [value, setValue] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const timer = useRef<number | null>(null);
  const stop = useCallback(() => { if (timer.current !== null) { window.clearInterval(timer.current); timer.current = null; } onLive({ ...IDLE, pour: 0 }); }, [onLive]);
  useEffect(() => () => { if (timer.current !== null) window.clearInterval(timer.current); }, []);

  const shownValue = done ? done.poured.value : value;
  useEffect(() => { if (!demo) onLive({ pour: fraction(shownValue, pour.max), pouring: timer.current !== null, heat: null, stirring: false }); }, [shownValue, pour.max, demo]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (v: number) => setValue(Math.max(0, Math.min(pour.max, Math.round(v * 100) / 100)));
  const start = () => {
    if (done || demo || timer.current !== null) return;
    timer.current = window.setInterval(() => setValue((v) => Math.min(pour.max, Math.round((v + pour.step / 2) * 100) / 100)), 90);
    onLive({ pour: fraction(value, pour.max), pouring: true, heat: null, stirring: false });
  };
  const release = () => { if (timer.current !== null) { window.clearInterval(timer.current); timer.current = null; onLive({ pour: fraction(value, pour.max), pouring: false, heat: null, stirring: false }); } };
  const watch = () => {
    if (done || demo) return;
    setDemo(true);
    // Dadi's gesture only. The jar tips and a stream runs for a moment, but no amount is shown and none is revealed.
    onLive({ pour: 0.45, pouring: true, heat: null, stirring: false });
    window.setTimeout(() => { setDemo(false); onLive({ ...IDLE }); }, 2400);
  };
  const litres = toLiters(shownValue, pour.unit, s.settings);
  const submit = async () => {
    release(); setBusy(true); setErr(null);
    const r = await A.pour(pour.andaazId, value);
    setBusy(false);
    if (r.ok) onResult(r.result); else setErr(r.error);
  };
  void stop;

  return (
    <div className="ticket grid gap-4 bg-paper p-4 sm:grid-cols-[auto_1fr] sm:items-center">
      <Measure unit={pour.unit} value={shownValue} max={pour.max} item={scene.ingredient} katoriL={s.settings.katoriL} hidden={demo} />
      <div>
        <p className="text-sm text-kadhai-soft">{pour.ingredient ?? "Amount"}: Dadi said</p>
        <p className="font-hand text-3xl leading-snug" lang="hi">&ldquo;{pour.phrase}&rdquo;</p>
        <p className="mt-2 text-2xl tabular-nums" aria-live="polite">
          <strong>{demo ? "..." : shownValue} {pour.unit}</strong>{litres !== null && !demo ? <span className="text-base text-kadhai-soft"> · {formatVolume(litres)}</span> : null}
        </p>
        {!done && (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="btn btn-gajar !min-h-14 !px-6 !text-lg touch-none select-none" disabled={demo}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start(); }} onPointerUp={release} onPointerCancel={release}
                onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); set(value + pour.step); } }}>
                Hold to pour
              </button>
              <button className="btn btn-ghost !min-h-12" disabled={demo} onClick={() => set(value - pour.step)} aria-label={`Less, minus ${pour.step} ${pour.unit}`}>Less</button>
              <button className="btn btn-ghost !min-h-12" disabled={demo} onClick={() => set(value + pour.step)} aria-label={`More, plus ${pour.step} ${pour.unit}`}>More</button>
              <button className="btn btn-kadhai !min-h-12" disabled={busy || demo || value <= 0} onClick={submit}>{busy ? "Checking..." : "Add it!"}</button>
            </div>
            <button className="mt-3 text-sm underline" onClick={watch} disabled={demo}>Watch how Dadi does it</button>
            <p className="mt-1 text-xs text-kadhai-soft">Watching shows her hands only. It never shows the amount.</p>
          </>
        )}
        {err && <p role="alert" className="mt-2 text-sm text-halwa">{err}</p>}
      </div>
    </div>
  );
}

/** Prep and serve steps have no amount. They are a short hands-on moment: do the motion a few times, then go on. Never scored. */
function Hands({ scene, stage, onLive }: { scene: ReturnType<typeof sceneFor>; stage: Stage; onLive: (l: Live) => void }) {
  const need = scene.action === "wait" ? 0 : scene.action === "add" || scene.action === "pour" ? 1 : 6; // one tap puts something in; chopping and mixing take a few
  const [n, setN] = useState(0);
  const verb = { chop: "Chop", grate: "Grate", mix: "Mix", roll: "Roll", grind: "Grind", serve: "Serve", stir: "Stir", wait: "Wait", add: "Add", pour: "Pour" }[scene.action];
  useEffect(() => { onLive({ ...IDLE, stirring: true }); return () => onLive({ ...IDLE }); }, [onLive]);
  return (
    <div className="ticket bg-paper p-4">
      <p className="font-display text-2xl">{scene.caption}</p>
      {need > 0 ? (
        <>
          <p className="mt-1 text-sm text-kadhai-soft">{need === 1 ? `Tap to ${verb.toLowerCase()} it.` : `Tap ${need} times to ${verb.toLowerCase()}.`} This step has no amount to guess, so it is not scored.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className="btn btn-gajar !min-h-14 !px-6 !text-lg" disabled={n >= need} onClick={() => setN((x) => Math.min(need, x + 1))}>{n >= need ? "Done!" : `${verb}! (${n}/${need})`}</button>
            <div className="h-3 w-40 overflow-hidden rounded-full border-2 border-kadhai bg-kohra"><div className="h-full bg-[#256849]" style={{ width: `${(100 * n) / need}%`, transition: "width .15s" }} /></div>
          </div>
        </>
      ) : (
        <p className="mt-1 text-sm text-kadhai-soft">{stage.timerSec ? `Dadi let this cook for about ${stage.timerSec} seconds.` : "Let it cook, then move on."} Nothing to pour here.</p>
      )}
    </div>
  );
}

function ResultLine({ a }: { a: Answer }) {
  const s = useSandbox();
  const t = a.target;
  const pretty = describeRung({ label: t.label, value: t.value, unit: t.unit }, s.settings);
  return (
    <div className="mt-3 rounded-lg border-2 border-kadhai bg-paper px-4 py-3">
      <p>You poured <strong>{a.poured.value} {a.poured.unit}</strong>. {t.source === "dadi" ? "Dadi's amount" : "The AI's estimate"}: <strong>{pretty}</strong>.</p>
      <p className="mt-1">{t.source === "dadi" ? <span className="chip" style={{ color: "#256849" }}>Dadi verified</span> : <span className="chip" style={{ color: "#7a5200" }}>AI estimate, not yet checked by Dadi</span>}</p>
    </div>
  );
}

/** Keep the flame in the green band for the step's time. Shown to the player; the server cannot watch a flame, so it is not paid. */
function Stir({ stage, done, onLive }: { stage: Stage; done: number | null; onLive: (l: Live) => void }) {
  const total = Math.min(stage.timerSec ?? 12, 12);
  const [heat, setHeat] = useState(0.5);
  const [left, setLeft] = useState(total);
  const [on, setOn] = useState(false);
  const [tap, setTap] = useState(false);
  const [pct, setPct] = useState<number | null>(done);
  const inZone = useRef(0), ticks = useRef(0), phase = useRef(0);
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => {
      phase.current += 0.35;
      setHeat((h) => {
        const next = Math.max(0, Math.min(1, h + 0.018 + Math.sin(phase.current) * 0.012));
        ticks.current += 1; if (next >= 0.35 && next <= 0.65) inZone.current += 1;
        return next;
      });
      setLeft((l) => Math.max(0, l - 0.1));
    }, 100);
    return () => window.clearInterval(id);
  }, [on]);
  useEffect(() => { onLive({ pour: 0, pouring: false, heat: on ? heat : null, stirring: on }); }, [on, heat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { return () => onLive({ ...IDLE }); }, [onLive]);
  useEffect(() => {
    if (on && left <= 0) {
      setOn(false);
      const p = Math.round((100 * inZone.current) / Math.max(1, ticks.current));
      setPct(p);
      void A.stirred(stage.n, p);
    }
  }, [on, left, stage.n]);
  const band = heat >= 0.35 && heat <= 0.65;
  return (
    <div className="ticket bg-paper p-4">
      <p className="font-display text-2xl">Keep the flame steady</p>
      <p className="mt-1 text-sm">Dadi stirred for {stage.timerSec ?? "a while"} seconds. Here it is {total} seconds. The flame creeps up: tap <strong>Stir</strong> to cool the pan and keep it in the green band.</p>
      <div className="relative mt-3 h-8 rounded-full border-2 border-kadhai bg-kohra" role="meter" aria-label="Heat" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(heat * 100)}>
        <div className="absolute inset-y-0 rounded-full bg-[#256849]/30" style={{ left: "35%", width: "30%" }} />
        <div className="absolute top-0 h-full w-2 rounded-full" style={{ left: `calc(${heat * 100}% - 4px)`, background: band ? "#256849" : "#a1271d" }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {pct === null ? (
          on ? <button className={`btn btn-gajar !min-h-14 !px-6 !text-lg ${tap ? "scale-95" : ""}`} onPointerDown={() => { setTap(true); setHeat((h) => Math.max(0, h - 0.12)); }} onPointerUp={() => setTap(false)} onPointerLeave={() => setTap(false)}>Stir!</button>
            : <button className="btn btn-kadhai !min-h-14 !px-6 !text-lg" onClick={() => { inZone.current = 0; ticks.current = 0; setLeft(total); setOn(true); }}>Start stirring</button>
        ) : <p aria-live="polite"><strong>Flame control {pct}%.</strong> <span className="text-sm text-kadhai-soft">Shown for fun. It does not change your points or XP.</span></p>}
        {pct === null && !on && <button className="btn btn-ghost !min-h-11" onClick={() => { setPct(0); void A.stirred(stage.n, 0); }}>Skip stirring</button>}
        {on && <span className="text-sm text-kadhai-soft" aria-live="off">{Math.ceil(left)} s left</span>}
      </div>
    </div>
  );
}

function Summary({ play, stages, paid, stars: total, onAgain }: { play: Play; stages: Stage[]; paid: number | null; stars: number; onAgain: () => void }) {
  const s = useSandbox();
  const byId = useMemo(() => new Map(play.answers.map((a) => [a.andaazId, a])), [play.answers]);
  const pct = play.max ? Math.round((100 * play.total) / play.max) : 100;
  const overall = pct >= 80 ? 3 : pct >= 50 ? 2 : pct >= 20 ? 1 : 0;
  const calm = useReducedMotion();
  return (
    <section className="mt-6" aria-labelledby="arc-done">
      <motion.div className="ticket bg-paper p-6 text-center" initial={calm ? false : { scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
        <h2 id="arc-done" className="text-4xl">Dadi&rsquo;s kitchen: done!</h2>
        <p className="mt-2"><Stars n={overall} size="text-6xl" /></p>
        <p className="mt-2 text-xl">{pct}% of Dadi&rsquo;s amounts, {play.total} of {play.max} points, {total} stars.</p>
        <p className="mt-1">{paid === null ? "" : paid > 0 ? <strong>+{paid} XP, paid once for this recipe.</strong> : "XP for this recipe was already paid on your first finish. Replays are for fun."}</p>
      </motion.div>
      <ul className="m-0 mt-5 list-none space-y-3 p-0">
        {stages.flatMap((st) => st.pours.map((p) => ({ st, p, a: byId.get(p.andaazId) }))).map(({ st, p, a }) => a && (
          <li key={p.andaazId} className="grid items-center gap-1 border-t border-steel-deep/50 pt-3 md:grid-cols-[3rem_1fr_auto]">
            <span className="font-display text-2xl text-gajar" aria-hidden="true">{st.n}</span>
            <span><strong>{p.ingredient ?? "Amount"}</strong> &ldquo;{p.phrase}&rdquo;: you {a.poured.value} {a.poured.unit}, {a.target.source === "dadi" ? "Dadi" : "AI estimate"} {describeRung({ label: a.target.label, value: a.target.value, unit: a.target.unit }, s.settings)}</span>
            <span className="font-semibold" style={{ color: BAND_COLOR[a.band] }}><Stars n={stars(a.points)} size="text-xl" /> {a.band} +{a.points}</span>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap gap-3">
        <button className="btn btn-gajar" onClick={onAgain}>Play again</button>
        <button className="btn btn-ghost" onClick={() => go("cook")}>Cook it for real</button>
        <button className="btn btn-ghost" onClick={() => go("cookbook")}>Open the cookbook</button>
      </div>
    </section>
  );
}
