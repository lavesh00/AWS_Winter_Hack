import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipPlayer } from "../components/ClipPlayer";
import { burst, FxLayer } from "../components/FxLayer";
import { IDLE, Kitchen, type Live } from "../components/Kitchen";
import { Measure } from "../components/Measure";
import { Stamp } from "../components/Stamp";
import type { Answer, Play, Stage } from "../engine/arcade";
import { bestStreak, gapWords, pourRate, reaction, streakAfter, type Mood, type Reaction } from "../engine/feel";
import { describeRung, formatVolume, toLiters } from "../engine/measures";
import { fraction, recipeIngredients, recipeTools, sceneFor } from "../engine/scene";
import { go } from "../lib/router";
import { narrate } from "../lib/narrate";
import { sfx, setMuted, useMuted } from "../lib/sfx";
import { canSpeak, speak } from "../lib/speech";
import { useCountUp } from "../lib/useCountUp";
import { LIVE } from "../live/config";
import { narrationUrl } from "../store/actions";
import { useSandbox, useWho } from "../store/sandbox";
import * as A from "../store/arcade";

const BAND_COLOR: Record<string, string> = { Perfect: "#256849", Shabaash: "#256849", Close: "#7a5200", Andaaz: "#a1271d", Far: "#a1271d" };
const stars = (points: number) => (points >= 80 ? 3 : points >= 50 ? 2 : points >= 20 ? 1 : 0);
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const Stars = ({ n, size = "text-3xl", pop = false }: { n: number; size?: string; pop?: boolean }) => (
  <span className={`${size} leading-none tracking-wider`} aria-label={`${n} of 3 stars`}>
    {[0, 1, 2].map((i) => (
      <motion.span key={i} style={{ color: i < n ? "#e8a100" : "#c9c2b0", display: "inline-block" }} initial={pop && i < n ? { scale: 0, rotate: -40 } : false}
        animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.15 * i, type: "spring", stiffness: 420, damping: 14 }}>★</motion.span>
    ))}
  </span>
);

const Flame = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 3-7 1 2 2 2 3 1-1-2-1-4 0-6z" fill="#ee6a12" /><path d="M12 12c1 2 3 3 3 5a3 3 0 0 1-6 0c0-2 2-3 3-5z" fill="#f5c518" /></svg>
);

function SoundToggle() {
  const m = useMuted();
  return (
    <button type="button" className="btn btn-ghost !min-h-10 !px-3 !text-sm" aria-pressed={!m} onClick={() => { setMuted(!m); if (m) { sfx.unlock(); sfx.tap(); } }}>
      {m ? "Sound off" : "Sound on"}
    </button>
  );
}

/**
 * Rasoi Arcade: Dadi's recipe as a cooking game. Each stage is a level in her kitchen: you do what she did, with your own hands
 * on the jar. The score comes from how close your amount is to hers, never from speed. In live mode the server holds her amount
 * and pays the points; the sounds, sparkles, streak and Dadi's faces are only the show around it.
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
  const [started, setStarted] = useState(false);
  const [streak, setStreak] = useState(0);

  const reload = useCallback(async () => { setView(await A.load()); }, []);
  useEffect(() => { setAt(0); setLast(null); setPaid(null); setStreak(0); void reload(); }, [reload, who.sub, s.quest.questId, s.live?.activeQuestId]);

  const play = view && view.ok ? view.play : null;
  // The server settles the total when the recipe is finished; while playing, the board shows the running sum of the pours it scored.
  const running = play ? (play.finished ? play.total : play.answers.reduce((n, a) => n + a.points, 0)) : 0;
  const score = useCountUp(running, 700);

  if (!view) return <div className="mx-auto max-w-3xl px-4 py-14"><p role="status">Opening Dadi&rsquo;s kitchen...</p></div>;
  if (!view.ok) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14">
        <h1 className="text-4xl">Cook with Dadi</h1>
        <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{view.error}</p>
        <button className="btn btn-gajar mt-6" onClick={() => go(who.role === "LEARNER" ? "home" : "upload")}>{who.role === "LEARNER" ? "Back home" : "Add a video"}</button>
      </div>
    );
  }

  const { stages } = view;
  const pl = view.play;
  const done = pl.finished;
  const answered = (st: Stage) => st.pours.every((p) => pl.answers.some((a) => a.andaazId === p.andaazId));
  const firstOpen = Math.max(0, stages.findIndex((st) => st.kind === "pour" && !answered(st)));
  const idx = Math.min(at, stages.length - 1);
  const stage = stages[idx];
  const starOf = (st: Stage) => {
    const mine = st.pours.map((p) => pl.answers.find((a) => a.andaazId === p.andaazId)).filter(Boolean) as Answer[];
    return mine.length ? Math.round(mine.reduce((n, a) => n + stars(a.points), 0) / mine.length) : null;
  };
  const totalStars = stages.reduce((n, st) => n + (starOf(st) ?? 0), 0);
  const pourCount = stages.reduce((n, st) => n + st.pours.length, 0);
  const playing = started || pl.answers.length > 0;

  const finish = async () => {
    setBusy(true); setErr(null);
    const r = await A.finish();
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    setPaid(r.xp);
    await reload();
  };
  const again = async () => { await A.restart(); setAt(0); setLast(null); setPaid(null); setStreak(0); await reload(); };
  const canFinish = stages.filter((st) => st.kind === "pour").every(answered);

  if (!playing && !done) {
    return <Intro stages={stages} title={view.title} pourCount={pourCount} onStart={() => { sfx.unlock(); sfx.tap(); setStarted(true); }} />;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-4">
      <div className="sticky top-0 z-20 -mx-4 border-b-2 border-kadhai bg-kohra/95 px-4 py-2 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-xl leading-tight md:text-2xl">{view.title}</h1>
            <p className="text-xs text-kadhai-soft">{done ? "All levels cooked" : `Level ${stage.n} of ${stages.length}`}</p>
          </div>
          <div className="flex items-center gap-2" aria-live="polite">
            <AnimatePresence>
              {streak >= 2 && (
                <motion.span key={streak} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 14 }}
                  className="inline-flex items-center gap-1 rounded-full bg-gajar px-3 py-1 text-sm font-bold text-kohra"><Flame /> streak x{streak}</motion.span>
              )}
            </AnimatePresence>
            <span className="inline-flex items-baseline gap-2 rounded-full border-2 border-kadhai bg-paper px-4 py-1">
              <span className="text-xs text-kadhai-soft">Score</span><strong className="text-2xl tabular-nums leading-none">{score}</strong>
            </span>
            <SoundToggle />
          </div>
        </div>
        <ol className="m-0 mt-2 flex list-none flex-wrap items-center gap-1 p-0" aria-label="Levels">
          {stages.map((st, i) => {
            const ok = st.kind === "pour" ? answered(st) : i < firstOpen || done;
            const sc = starOf(st);
            return (
              <li key={st.n} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden="true" className={`h-0.5 w-3 ${ok ? "bg-gajar" : "bg-kadhai/30"}`} />}
                <button className={`flex h-11 min-w-11 flex-col items-center justify-center rounded-full border-2 px-2 font-display leading-none transition-transform hover:-translate-y-0.5 ${i === idx && !done ? "border-gajar bg-gajar text-kohra" : ok ? "border-kadhai bg-paper text-kadhai" : "border-kadhai/40 bg-paper text-kadhai-soft"}`}
                  aria-label={`Level ${st.n}: ${st.title}${ok ? ", done" : ""}`} aria-current={i === idx ? "step" : undefined} onClick={() => { sfx.tap(); setAt(i); setLast(null); }}>
                  <span className="text-base">{st.n}</span>
                  {sc !== null && <span className="text-[9px]" style={{ color: i === idx && !done ? "#fff" : "#e8a100" }}>{"★".repeat(sc) || "·"}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {err && <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{err}</p>}

      {done ? <Summary play={pl} stages={stages} title={view.title} paid={paid} stars={totalStars} onAgain={again} /> : (
        <Level key={`${pl.run}-${stage.n}`} stages={stages} index={idx} play={pl} last={last}
          onResult={(r) => { setLast(r); setStreak((n) => { const next = streakAfter(n, r.points); if (next >= 2) sfx.combo(next); return next; }); void reload(); }}
          onNext={() => { sfx.tap(); setLast(null); setAt((i) => Math.min(i + 1, stages.length - 1)); window.scrollTo({ top: 0, behavior: "smooth" }); }} isLast={idx >= stages.length - 1} />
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

/** The title screen: what the game is, how to play in three lines, and a big button. Also what unlocks the sound. */
function Intro({ stages, title, pourCount, onStart }: { stages: Stage[]; title: string; pourCount: number; onStart: () => void }) {
  const jars = useMemo(() => recipeIngredients(stages), [stages]);
  const tools = useMemo(() => recipeTools(stages), [stages]);
  const scene = useMemo(() => sceneFor(stages, 0), [stages]);
  const calm = useReducedMotion();
  const how = [
    { n: 1, t: "Listen to Dadi", d: "Each level is a step of the recipe. Dadi tells you what to do, in her own words." },
    { n: 2, t: "Hold to pour", d: "Pour the amount you think she meant. Let go when it looks right." },
    { n: 3, t: "Lock it in", d: "The closer to Dadi's amount, the more points. Speed never matters." },
  ];
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="grid items-center gap-8 md:grid-cols-[1fr_1.1fr]">
        <div>
          <motion.p className="font-hand text-2xl text-halwa" initial={calm ? false : { y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>Rasoi Arcade</motion.p>
          <motion.h1 className="text-4xl leading-tight md:text-5xl" initial={calm ? false : { y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.08 }}>Cook {title} with Dadi</motion.h1>
          <p className="mt-3 text-lg">{stages.length} levels, {pourCount} amount{pourCount === 1 ? "" : "s"} to guess. About {Math.max(2, Math.round(stages.length * 0.6))} minutes.</p>
          <ol className="m-0 mt-5 list-none space-y-3 p-0">
            {how.map((h, i) => (
              <motion.li key={h.n} className="flex items-start gap-3" initial={calm ? false : { x: -16, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.2 + i * 0.12 }}>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gajar font-display text-lg text-kohra" aria-hidden="true">{h.n}</span>
                <p className="m-0"><strong>{h.t}.</strong> <span className="text-kadhai-soft">{h.d}</span></p>
              </motion.li>
            ))}
          </ol>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button className="btn btn-gajar !min-h-14 !px-8 !text-xl" onClick={onStart}>Start cooking</button>
            <SoundToggle />
          </div>
          <p className="mt-3 text-sm text-kadhai-soft">Your first finish earns XP. Replays are for fun.</p>
        </div>
        <div className="relative">
          <Kitchen scene={scene} live={IDLE} jars={jars} tools={tools} mood="happy" label={`Dadi's kitchen. ${scene.caption}`} />
        </div>
      </div>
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
  const [fresh, setFresh] = useState<Reaction | null>(null);
  const [peek, setPeek] = useState(false);
  const mine = stage.pours.map((p) => play.answers.find((a) => a.andaazId === p.andaazId)).filter(Boolean) as Answer[];
  const shown = last ?? (mine.length === stage.pours.length && mine.length ? mine[mine.length - 1] : null);
  const calm = useReducedMotion();
  const [voice, setVoice] = useState<string | null>(null);
  const mood: Mood = fresh?.mood ?? "idle";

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

  /** The moment the answer is revealed: Dadi reacts, the pan sparkles or the stage shakes, a sound plays. */
  const celebrate = (a: Answer) => {
    const r = reaction(a);
    setFresh(r);
    sfx[r.sound]();
    if (r.party === "big") { burst({ x: 0.67, y: 0.5, kind: "confetti" }); window.setTimeout(() => burst({ x: 0.67, y: 0.5, kind: "coins", count: 12 }), 220); }
    else if (r.party === "small") burst({ x: 0.67, y: 0.55, kind: "sparks" });
    onResult(a);
  };

  return (
    <section className="mt-4" aria-labelledby={`stage-${stage.n}`}>
      <div className="rounded-2xl rounded-bl-sm border-2 border-kadhai bg-paper px-4 py-2 shadow-[3px_3px_0_0_rgba(30,34,41,.2)]">
        <p className="text-xs font-semibold uppercase tracking-wide text-gajar">Level {stage.n} of {stages.length}</p>
        <h2 id={`stage-${stage.n}`} className="flex flex-wrap items-center gap-3 text-2xl leading-tight">{stage.title}
          <button className="btn btn-ghost !min-h-10 !px-3 !text-sm" onClick={hear} aria-label={`Hear Dadi say step ${stage.n}`}>Hear Dadi</button>
          {LIVE && stage.clip && <button className="btn btn-ghost !min-h-10 !px-3 !text-sm" aria-expanded={peek} onClick={() => setPeek((p) => !p)}>{peek ? "Hide her hands" : "Watch her hands"}</button>}
        </h2>
        {voice && <p role="status" className="text-sm text-kadhai-soft">{voice}</p>}
        {stage.quote && <p className="font-hand text-xl leading-snug" lang="hi">Dadi: &ldquo;{stage.quote}&rdquo;</p>}
        {stage.instruction.trim().toLowerCase() !== stage.title.trim().toLowerCase() && <p className="mt-1 text-sm">{stage.instruction}</p>}
      </div>
      {peek && stage.clip && <ClipPlayer className="mt-3 max-w-xl" range={stage.clip} label={`Dadi, level ${stage.n}`} />}

      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
        <div>
          <motion.div className="relative mt-3" animate={fresh?.shake && !calm ? { x: [0, -10, 9, -7, 5, 0] } : { x: 0 }} transition={{ duration: 0.45 }}>
            <Kitchen scene={scene} live={live} jars={jars} tools={tools} mood={mood}
              label={`Dadi's kitchen, level ${stage.n}: ${scene.caption}. ${scene.heat === "off" ? "The stove is off." : `The flame is ${scene.heat}.`}`} />
            <FxLayer />
            <AnimatePresence>
              {fresh && shown && (
                <motion.div key={`say-${shown.andaazId}`} role="status" className="absolute left-[2%] top-[3%] z-20 max-w-[46%] rounded-2xl rounded-bl-sm border-2 border-kadhai bg-paper px-3 py-2 shadow-[4px_4px_0_0_rgba(30,34,41,.25)]"
                  initial={calm ? false : { scale: 0.5, opacity: 0, y: 10 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 340, damping: 18 }}>
                  <p className="font-hand text-xl leading-tight sm:text-2xl" lang="hi">{fresh.hi}</p>
                  <p className="text-xs text-kadhai-soft sm:text-sm">{fresh.en}</p>
                </motion.div>
              )}
            </AnimatePresence>
            <AnimatePresence>
              {shown && (
                <motion.div key={`${shown.andaazId}-${shown.poured.value}`} className="absolute right-[3%] top-[4%] z-20 w-fit max-w-[40%] rounded-2xl border-2 border-kadhai bg-paper px-5 py-2 text-center shadow-[5px_5px_0_0_rgba(30,34,41,.25)]"
                  initial={calm ? false : { scale: 0.3, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 16 }}>
                  <p className="font-display text-3xl leading-none sm:text-4xl" style={{ color: BAND_COLOR[shown.band] }}>{shown.band}{shown.band === "Shabaash" ? "!" : ""} <span className="text-xl sm:text-2xl" lang="hi">{shown.bandHi}</span></p>
                  <p className="mt-1"><Stars n={stars(shown.points)} size="text-3xl" pop /></p>
                  <FloatPoints points={shown.points} />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {stage.checkpoint && (
            <p className="mt-3 rounded-lg border-2 border-kadhai bg-paper px-3 py-2 text-sm">
              <strong>Look for this:</strong> {stage.checkpoint}. A cue from Dadi&rsquo;s video, not a promise that it is done or safe.
            </p>
          )}

        </div>
        <div className="space-y-4">
          {stage.kind === "pour" && stage.pours.map((p) => (
            <Pour key={p.andaazId} pour={p} scene={scene} done={play.answers.find((a) => a.andaazId === p.andaazId) ?? null} onLive={setLive} onResult={celebrate} />
          ))}
          {stage.kind === "stir" && <Stir stage={stage} done={String(stage.n) in play.stirs ? play.stirs[String(stage.n)] : null} onLive={setLive} />}
          {stage.kind === "watch" && <Hands scene={scene} stage={stage} onLive={setLive} />}
          <button className={`btn btn-gajar w-full ${shown && !isLast ? "!min-h-14 !text-lg" : ""}`} onClick={onNext} disabled={isLast}>
            {isLast ? "Last level" : shown ? "Next level \u2192" : "Skip to next"}
          </button>
        </div>
      </div>
    </section>
  );
}

function FloatPoints({ points }: { points: number }) {
  const n = useCountUp(points, 700, 250);
  return <p className="text-sm font-semibold tabular-nums text-kadhai">+{n} points</p>;
}

function Pour({ pour, scene, done, onLive, onResult }: {
  pour: Stage["pours"][number]; scene: ReturnType<typeof sceneFor>; done: Answer | null; onLive: (l: Live) => void; onResult: (a: Answer) => void;
}) {
  const s = useSandbox();
  const calm = useReducedMotion();
  const [value, setValue] = useState(0);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [holding, setHolding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const raf = useRef<number | null>(null);
  const loop = useRef<ReturnType<typeof sfx.pourLoop> | null>(null);
  const valueRef = useRef(0);
  valueRef.current = value;
  const quantum = Math.max(0.05, pour.step); // the pour moves in whole steps, so the number on screen is always a tidy one

  const release = useCallback(() => {
    if (raf.current !== null) { cancelAnimationFrame(raf.current); raf.current = null; }
    loop.current?.stop(); loop.current = null;
    setHolding(false);
    onLive({ pour: fraction(valueRef.current, pour.max), pouring: false, heat: null, stirring: false });
  }, [onLive, pour.max]);
  useEffect(() => () => { if (raf.current !== null) cancelAnimationFrame(raf.current); loop.current?.stop(); }, []);

  const shownValue = done ? done.poured.value : value;
  useEffect(() => { if (!demo) onLive({ pour: fraction(shownValue, pour.max), pouring: raf.current !== null, heat: null, stirring: false }); }, [shownValue, pour.max, demo]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (v: number) => setValue(Math.max(0, Math.min(pour.max, Math.round(v * 100) / 100)));
  const snap = (v: number) => Math.min(pour.max, Math.round(Math.round(v / quantum) * quantum * 1000) / 1000);
  const start = () => {
    if (done || demo || checking || raf.current !== null) return;
    sfx.unlock();
    setHolding(true);
    loop.current = sfx.pourLoop();
    const t0 = performance.now();
    let prev = t0, shownSnap = valueRef.current, exact = valueRef.current;
    const frame = (t: number) => {
      const dt = (t - prev) / 1000; prev = t;
      exact = Math.min(pour.max, exact + pour.max * pourRate(t - t0) * dt);
      const q = snap(exact);
      if (q !== shownSnap) { shownSnap = q; setValue(q); sfx.tick(); loop.current?.set(fraction(q, pour.max)); }
      raf.current = exact >= pour.max ? null : requestAnimationFrame(frame);
      if (exact >= pour.max) release();
    };
    raf.current = requestAnimationFrame(frame);
    onLive({ pour: fraction(valueRef.current, pour.max), pouring: true, heat: null, stirring: false });
  };
  const watch = () => {
    if (done || demo) return;
    setDemo(true);
    // Dadi's gesture only. The jar tips and a stream runs for a moment, but no amount is shown and none is revealed.
    onLive({ pour: 0.45, pouring: true, heat: null, stirring: false });
    window.setTimeout(() => { setDemo(false); onLive({ ...IDLE }); }, 2400);
  };
  const litres = toLiters(shownValue, pour.unit, s.settings);
  const submit = async () => {
    release(); sfx.lock(); setBusy(true); setErr(null);
    const r = await A.pour(pour.andaazId, value);
    if (!r.ok) { setBusy(false); setErr(r.error); return; }
    setChecking(true); sfx.drum(); // a short drum roll before Dadi's amount is shown
    if (!calm) await sleep(900);
    setChecking(false); setBusy(false);
    onResult(r.result);
  };

  return (
    <div className="ticket bg-paper p-4">
      <div className="space-y-3">
        <Measure unit={pour.unit} value={shownValue} max={pour.max} item={scene.ingredient} katoriL={s.settings.katoriL} hidden={demo} />
        <div>
          <p className="text-sm text-kadhai-soft">{pour.ingredient ?? "Amount"}: Dadi said</p>
          <p className="font-hand text-3xl leading-snug" lang="hi">&ldquo;{pour.phrase}&rdquo;</p>
          <p className="mt-2 text-3xl tabular-nums" aria-live="polite">
            <strong>{demo ? "..." : shownValue} {pour.unit}</strong>{litres !== null && !demo ? <span className="text-base text-kadhai-soft"> about {formatVolume(litres)}</span> : null}
          </p>
          {!done && (
            <>
              <button type="button" disabled={demo || checking || busy}
                className={`mt-3 flex min-h-20 w-full touch-none select-none items-center justify-center gap-3 rounded-2xl border-2 border-kadhai px-6 font-display text-2xl transition-all active:scale-[0.98] disabled:opacity-50 ${holding ? "bg-gajar text-kohra shadow-inner" : "bg-gajar/90 text-kohra shadow-[4px_4px_0_0_rgba(30,34,41,.3)]"}`}
                onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer that cannot be captured still pours */ } start(); }} onPointerUp={release} onPointerCancel={release}
                onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); start(); } }} onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") release(); }}
                aria-label={`Hold to pour ${pour.ingredient ?? "the amount"}`}>
                <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M6 3h8l2 4-2 2v2l5 7a3 3 0 0 1-2.4 4.8H7.4A3 3 0 0 1 5 18l5-7V9L8 7z" opacity=".9" /></svg>
                {holding ? "Pouring..." : value > 0 ? "Hold to pour more" : "Hold to pour"}
              </button>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button className="btn btn-ghost !min-h-12" disabled={demo || checking} onClick={() => { sfx.tap(); set(value - pour.step); }} aria-label={`Less, minus ${pour.step} ${pour.unit}`}>Less</button>
                <button className="btn btn-ghost !min-h-12" disabled={demo || checking} onClick={() => { sfx.tap(); set(value + pour.step); }} aria-label={`More, plus ${pour.step} ${pour.unit}`}>More</button>
                <button className="btn btn-kadhai !min-h-14 !px-8 !text-lg" disabled={busy || demo || checking || value <= 0} onClick={submit}>
                  {checking ? "Dadi is checking..." : busy ? "Checking..." : "Lock it in"}
                </button>
              </div>
              {!LIVE && <button className="mt-3 text-sm underline" onClick={watch} disabled={demo}>Watch how Dadi does it</button>}
              {!LIVE && <p className="mt-1 text-xs text-kadhai-soft">Watching shows her hands only. It never shows the amount.</p>}
            </>
          )}
          {err && <p role="alert" className="mt-2 text-sm text-halwa">{err}</p>}
        </div>
      </div>
      {done && <Reveal a={done} pour={pour} scene={scene} />}
    </div>
  );
}

/** You and Dadi side by side, in the same measure, with the gap in words. The amount is shown only after you have locked yours in. */
function Reveal({ a, pour, scene }: { a: Answer; pour: Stage["pours"][number]; scene: ReturnType<typeof sceneFor> }) {
  const s = useSandbox();
  const t = a.target;
  const pretty = describeRung({ label: t.label, value: t.value, unit: t.unit }, s.settings);
  const gap = a.poured.unit === t.unit ? gapWords(a.poured.value, t.value) : "";
  return (
    <motion.div className="mt-4 border-t-2 border-dashed border-kadhai/40 pt-4" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-kadhai-soft">You poured</p>
          <Measure unit={pour.unit} value={a.poured.value} max={pour.max} item={scene.ingredient} katoriL={s.settings.katoriL} />
          <p className="font-display text-2xl tabular-nums">{a.poured.value} {a.poured.unit}</p>
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold uppercase tracking-wide" style={{ color: t.source === "dadi" ? "#256849" : "#7a5200" }}>{t.source === "dadi" ? "Dadi's amount" : "The app's estimate"}</p>
          <Measure unit={pour.unit} value={t.unit === pour.unit ? t.value : a.poured.value} max={pour.max} item={scene.ingredient} katoriL={s.settings.katoriL} />
          <p className="font-display text-2xl tabular-nums">{pretty}</p>
        </div>
      </div>
      <p className="mt-3 text-center text-lg">{gap ? <>You were <strong style={{ color: BAND_COLOR[a.band] }}>{gap}</strong>.</> : null}</p>
      <p className="mt-1 flex flex-wrap items-center justify-center gap-2">
        {t.source === "dadi" ? <><Stamp size={44} /><span className="chip" style={{ color: "#256849" }}>Dadi verified</span></> : <span className="chip" style={{ color: "#7a5200" }}>AI estimate, not yet checked by Dadi</span>}
      </p>
    </motion.div>
  );
}

/** Prep and serve steps have no amount. They are a short hands-on moment: do the motion a few times, then go on. Never scored. */
function Hands({ scene, stage, onLive }: { scene: ReturnType<typeof sceneFor>; stage: Stage; onLive: (l: Live) => void }) {
  const need = scene.action === "wait" ? 0 : scene.action === "add" || scene.action === "pour" ? 1 : 6; // one tap puts something in; chopping and mixing take a few
  const [n, setN] = useState(0);
  const verb = { chop: "Chop", grate: "Grate", mix: "Mix", roll: "Roll", grind: "Grind", serve: "Serve", stir: "Stir", wait: "Wait", add: "Add", pour: "Pour" }[scene.action];
  useEffect(() => { onLive({ ...IDLE, stirring: true }); return () => onLive({ ...IDLE }); }, [onLive]);
  const tap = () => {
    sfx.unlock(); sfx.tap();
    burst({ x: 0.67, y: 0.55, kind: "sparks", count: 8 });
    setN((x) => { const next = Math.min(need, x + 1); if (next >= need && x < need) { sfx.good(); burst({ x: 0.67, y: 0.5, kind: "confetti", count: 30 }); } return next; });
  };
  return (
    <div className="ticket bg-paper p-4">
      <p className="font-display text-2xl">{scene.caption}</p>
      {need > 0 ? (
        <>
          <p className="mt-1 text-sm text-kadhai-soft">{need === 1 ? `Tap to ${verb.toLowerCase()} it.` : `Tap ${need} times to ${verb.toLowerCase()}.`} This step has no amount to guess, so it is not scored.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className="btn btn-gajar !min-h-14 !px-6 !text-lg" disabled={n >= need} onClick={tap}>{n >= need ? "Done!" : `${verb}! (${n}/${need})`}</button>
            <div className="h-3 w-40 overflow-hidden rounded-full border-2 border-kadhai bg-kohra"><div className="h-full bg-[#256849]" style={{ width: `${(100 * n) / need}%`, transition: "width .15s" }} /></div>
          </div>
        </>
      ) : (
        <p className="mt-1 text-sm text-kadhai-soft">{stage.timerSec ? `Dadi let this cook for about ${stage.timerSec} seconds.` : "Let it cook, then move on."} Nothing to pour here.</p>
      )}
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
  const sizzle = useRef<ReturnType<typeof sfx.sizzleLoop> | null>(null);
  useEffect(() => {
    if (!on) return;
    sizzle.current = sfx.sizzleLoop();
    const id = window.setInterval(() => {
      phase.current += 0.35;
      setHeat((h) => {
        const next = Math.max(0, Math.min(1, h + 0.018 + Math.sin(phase.current) * 0.012));
        ticks.current += 1; if (next >= 0.35 && next <= 0.65) inZone.current += 1;
        sizzle.current?.set(next);
        return next;
      });
      setLeft((l) => Math.max(0, l - 0.1));
    }, 100);
    return () => { window.clearInterval(id); sizzle.current?.stop(); sizzle.current = null; };
  }, [on]);
  useEffect(() => { onLive({ pour: 0, pouring: false, heat: on ? heat : null, stirring: on }); }, [on, heat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { return () => onLive({ ...IDLE }); }, [onLive]);
  useEffect(() => {
    if (on && left <= 0) {
      setOn(false);
      const p = Math.round((100 * inZone.current) / Math.max(1, ticks.current));
      setPct(p);
      void A.stirred(stage.n, p);
      if (p >= 70) { sfx.perfect(); burst({ x: 0.67, y: 0.5, kind: "confetti", count: 50 }); } else if (p >= 40) sfx.good(); else sfx.meh();
    }
  }, [on, left, stage.n]);
  const band = heat >= 0.35 && heat <= 0.65;
  const stir = () => { sfx.tap(); burst({ x: 0.67, y: 0.5, kind: "sparks", count: 6 }); setHeat((h) => Math.max(0, h - 0.12)); };
  return (
    <div className="ticket bg-paper p-4">
      <p className="font-display text-2xl">Keep the flame steady</p>
      <p className="mt-1 text-sm">{stage.timerSec ? `Dadi stirred for ${stage.timerSec} seconds. Here it is ${total} seconds` : `Dadi stirred for a while. Here it is ${total} seconds`}. The flame creeps up: tap <strong>Stir</strong> (or press Space) to cool the pan and keep it in the green band.</p>
      <div className="relative mt-3 h-8 rounded-full border-2 border-kadhai bg-kohra" role="meter" aria-label="Heat" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(heat * 100)}>
        <div className="absolute inset-y-0 rounded-full bg-[#256849]/30" style={{ left: "35%", width: "30%" }} />
        <div className="absolute top-0 h-full w-2 rounded-full" style={{ left: `calc(${heat * 100}% - 4px)`, background: band ? "#256849" : "#a1271d" }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {pct === null ? (
          on ? <button autoFocus className={`btn btn-gajar !min-h-16 !px-10 !text-xl ${tap ? "scale-95" : ""}`} onPointerDown={() => { setTap(true); stir(); }} onPointerUp={() => setTap(false)} onPointerLeave={() => setTap(false)}
              onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); stir(); } }}>Stir!</button>
            : <button className="btn btn-kadhai !min-h-14 !px-6 !text-lg" onClick={() => { sfx.unlock(); sfx.tap(); inZone.current = 0; ticks.current = 0; setLeft(total); setOn(true); }}>Start stirring</button>
        ) : <p aria-live="polite"><strong>Flame control {pct}%.</strong> <span className="text-sm text-kadhai-soft">Shown for fun. It does not change your points or XP.</span></p>}
        {pct === null && !on && <button className="btn btn-ghost !min-h-11" onClick={() => { setPct(0); void A.stirred(stage.n, 0); }}>Skip stirring</button>}
        {on && <span className="text-sm text-kadhai-soft" aria-live="off">{Math.ceil(left)} s left</span>}
      </div>
    </div>
  );
}

const bestKey = (q: string, sub: string) => `thodasa.best.${q}.${sub}`;

function Summary({ play, stages, title, paid, stars: total, onAgain }: { play: Play; stages: Stage[]; title: string; paid: number | null; stars: number; onAgain: () => void }) {
  const s = useSandbox();
  const who = useWho();
  const byId = useMemo(() => new Map(play.answers.map((a) => [a.andaazId, a])), [play.answers]);
  const pct = play.max ? Math.round((100 * play.total) / play.max) : 100;
  const overall = pct >= 80 ? 3 : pct >= 50 ? 2 : pct >= 20 ? 1 : 0;
  const answered = play.answers;
  const fromDadi = answered.filter((a) => a.target.source === "dadi").length;
  const calm = useReducedMotion();
  const shownPct = useCountUp(pct, 1100, 300);
  const runStreak = bestStreak(stages.flatMap((st) => st.pours.map((p) => byId.get(p.andaazId)?.points ?? 0)));
  const qid = s.live?.activeQuestId ?? s.quest.questId;
  const [best, setBest] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const k = bestKey(qid, who.sub);
    const before = Number(localStorage.getItem(k) ?? "NaN");
    setBest(Number.isFinite(before) ? before : null);
    if (!Number.isFinite(before) || pct > before) { try { localStorage.setItem(k, String(pct)); } catch { /* private mode */ } }
    // the finale: a fanfare and a burst, once, when the recipe is finished
    sfx.fanfare();
    for (let i = 0; i < overall; i++) window.setTimeout(() => sfx.star(i), 500 + i * 260);
    if (overall >= 2) { burst({ x: 0.5, y: 0.2, kind: "confetti", count: 120 }); window.setTimeout(() => burst({ x: 0.25, y: 0.25, kind: "confetti", count: 60 }), 300); window.setTimeout(() => burst({ x: 0.75, y: 0.25, kind: "confetti", count: 60 }), 500); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const message = `I scored ${pct}% of the points cooking ${title} on Thoda Sa. Can you beat it?`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Thoda Sa", text: message, url: location.origin });
      else { await navigator.clipboard.writeText(`${message} ${location.origin}`); setCopied(true); window.setTimeout(() => setCopied(false), 2500); }
    } catch { /* the person closed the share sheet */ }
  };

  return (
    <section className="relative mt-6" aria-labelledby="arc-done">
      <FxLayer />
      <motion.div className="ticket bg-paper p-6 text-center" initial={calm ? false : { scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
        <p className="font-hand text-2xl text-halwa">{pct >= 80 ? "Shabaash, beta!" : pct >= 50 ? "Bahut achha!" : "Practice makes the hand."}</p>
        <h2 id="arc-done" className="text-4xl">Dadi&rsquo;s kitchen: done!</h2>
        <p className="mt-2"><Stars n={overall} size="text-6xl" pop /></p>
        <p className="mt-2 font-display text-6xl tabular-nums" style={{ color: pct >= 50 ? "#256849" : "#7a5200" }}>{shownPct}%</p>
        <p className="text-lg">of the points. {play.total} of {play.max} points, {total} stars{runStreak >= 2 ? `, best streak x${runStreak}` : ""}.</p>
        {answered.length > 0 && <p className="mt-1 text-sm text-kadhai-soft">{fromDadi === answered.length ? `All ${answered.length} targets are amounts Dadi sealed.` : `${fromDadi} of ${answered.length} targets are amounts Dadi sealed. The other ${answered.length - fromDadi} are AI estimates she has not checked yet, so a score against them can change.`}</p>}
        {best !== null && <p className="mt-1 text-sm text-kadhai-soft">{pct > best ? <strong className="text-gajar">New personal best! The last one was {best}%.</strong> : `Your best on this recipe is ${best}%.`}</p>}
        <p className="mt-2">{paid === null ? "" : paid > 0 ? <strong>+{paid} XP, paid once for this recipe.</strong> : "XP for this recipe was already paid on your first finish. Replays are for fun."}</p>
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
        <button className="btn btn-kadhai" onClick={() => void share()}>{copied ? "Copied!" : "Share my score"}</button>
        <button className="btn btn-ghost" onClick={() => go("cook")}>Cook it for real</button>
        <button className="btn btn-ghost" onClick={() => go("cookbook")}>Open the cookbook</button>
      </div>
    </section>
  );
}
