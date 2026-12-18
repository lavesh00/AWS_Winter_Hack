import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Katori, tintFor } from "../components/Katori";
import type { Answer, Play, Stage } from "../engine/arcade";
import { describeRung, formatVolume, toLiters } from "../engine/measures";
import { go } from "../lib/router";
import { useSandbox, useWho } from "../store/sandbox";
import * as A from "../store/arcade";

const BAND_COLOR: Record<string, string> = { Perfect: "#256849", Shabaash: "#256849", Close: "#7a5200", Andaaz: "#a1271d", Far: "#a1271d" };

/** Rasoi Arcade: the same recipe, one stage at a time, played with the right amounts. The score comes from the amounts, not from speed. */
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

  if (!view) return <div className="mx-auto max-w-3xl px-4 py-14"><p role="status">Loading the arcade...</p></div>;
  if (!view.ok) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14">
        <h1 className="text-4xl">Rasoi Arcade</h1>
        <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{view.error}</p>
        <button className="btn btn-gajar mt-6" onClick={() => go("upload")}>Add a clip</button>
      </div>
    );
  }

  const { stages, play } = view;
  const done = play.finished;
  const answered = (st: Stage) => st.pours.every((p) => play.answers.some((a) => a.andaazId === p.andaazId));
  const firstOpen = Math.max(0, stages.findIndex((st) => st.kind === "pour" && !answered(st)));
  const stage = stages[Math.min(at, stages.length - 1)];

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
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-4xl">Rasoi Arcade</h1>
      <p className="mt-3 max-w-[64ch] text-lg">
        {view.title}, played stage by stage. Pour what Dadi would pour. You are scored on the amount, never on speed.
      </p>
      <p className="mt-2 max-w-[64ch] text-sm text-kadhai-soft">
        Each amount is checked against <strong>Dadi&rsquo;s own</strong> answer where she has verified it, and otherwise against the app&rsquo;s{" "}
        <strong>AI estimate</strong>. The result always says which.{view.autoPublished ? " This recipe was made automatically from the uploaded video." : ""}
      </p>

      <ol className="m-0 mt-6 flex list-none flex-wrap gap-2 p-0" aria-label="Stages">
        {stages.map((st, i) => {
          const ok = st.kind === "pour" ? answered(st) : i < firstOpen || done;
          return (
            <li key={st.n}>
              <button className={`flex h-11 w-11 items-center justify-center rounded-full border-2 font-display text-xl ${i === at ? "border-gajar bg-gajar text-kohra" : ok ? "border-kadhai bg-paper text-kadhai" : "border-steel-deep bg-kohra text-kadhai-soft"}`}
                aria-label={`Stage ${st.n}: ${st.title}${ok ? ", done" : ""}`} aria-current={i === at ? "step" : undefined} onClick={() => { setAt(i); setLast(null); }}>{st.n}</button>
            </li>
          );
        })}
      </ol>

      {err && <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{err}</p>}

      {done ? <Summary play={play} stages={stages} paid={paid} onAgain={again} /> : (
        <StageCard key={`${play.run}-${stage.n}`} stage={stage} play={play} last={last}
          onResult={(r) => { setLast(r); void reload(); }} onNext={() => { setLast(null); setAt((i) => Math.min(i + 1, stages.length - 1)); }}
          isLast={at >= stages.length - 1} />
      )}

      {!done && (
        <div className="mt-8 flex flex-wrap items-center gap-3 border-t-2 border-kadhai pt-5">
          <button className="btn btn-gajar" disabled={!canFinish || busy} onClick={finish}>{busy ? "Scoring..." : "Finish the recipe"}</button>
          {!canFinish && <p className="text-sm text-kadhai-soft">Pour for every amount stage first. Stage {firstOpen + 1} is still open.</p>}
        </div>
      )}
    </div>
  );
}

function StageCard({ stage, play, last, onResult, onNext, isLast }: {
  stage: Stage; play: Play; last: Answer | null; onResult: (a: Answer) => void; onNext: () => void; isLast: boolean;
}) {
  const mine = stage.pours.map((p) => play.answers.find((a) => a.andaazId === p.andaazId)).filter(Boolean) as Answer[];
  const shown = last ?? (mine.length === stage.pours.length ? mine[mine.length - 1] ?? null : null);
  return (
    <section className="mt-8 grid gap-8 md:grid-cols-[1.1fr_1fr]" aria-labelledby={`stage-${stage.n}`}>
      <div>
        <p className="font-display text-5xl leading-none text-mitti" aria-hidden="true">{stage.n}</p>
        <h2 id={`stage-${stage.n}`} className="mt-2 text-3xl">{stage.title}</h2>
        {stage.instruction.trim().toLowerCase() !== stage.title.trim().toLowerCase() && <p className="mt-2 text-lg">{stage.instruction}</p>}
        {stage.quote && (
          <blockquote className="ruled m-0 mt-4 -rotate-[0.4deg] border-l-4 border-gajar px-3 py-1">
            <p className="font-hand text-xl">{stage.quote}</p>
            <footer className="text-xs text-kadhai-soft">what Dadi said, original Hindi</footer>
          </blockquote>
        )}
        {stage.checkpoint && (
          <p className="mt-4 rounded-lg border-2 border-kadhai bg-paper px-3 py-2 text-sm">
            <strong>Look for this before the next step:</strong> {stage.checkpoint}. A cue from Dadi&rsquo;s video, not a promise that it is done or safe.
          </p>
        )}
      </div>
      <div>
        {stage.kind === "pour" && stage.pours.map((p) => (
          <Pour key={p.andaazId} pour={p} done={play.answers.find((a) => a.andaazId === p.andaazId) ?? null} onResult={onResult} />
        ))}
        {stage.kind === "stir" && <Stir stage={stage} done={String(stage.n) in play.stirs ? play.stirs[String(stage.n)] : null} />}
        {stage.kind === "watch" && <p className="rounded-lg border-2 border-kadhai bg-paper px-4 py-3">No amount in this step. Read it, then move on.</p>}
        {shown && <Result a={shown} />}
        <button className="btn btn-ghost mt-5" onClick={onNext} disabled={isLast}>{isLast ? "Last stage" : "Next stage"}</button>
      </div>
    </section>
  );
}

function Pour({ pour, done, onResult }: { pour: Stage["pours"][number]; done: Answer | null; onResult: (a: Answer) => void }) {
  const s = useSandbox();
  const [value, setValue] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const stop = () => { if (timer.current !== null) { window.clearInterval(timer.current); timer.current = null; } };
  useEffect(() => stop, []);
  const set = (v: number) => setValue(Math.max(0, Math.min(pour.max, Math.round(v * 100) / 100)));
  const start = () => { if (done || timer.current !== null) return; timer.current = window.setInterval(() => setValue((v) => Math.min(pour.max, Math.round((v + pour.step / 2) * 100) / 100)), 90); };
  const litres = toLiters(value, pour.unit, s.settings);
  const submit = async () => {
    setBusy(true); setErr(null);
    const r = await A.pour(pour.andaazId, value);
    setBusy(false);
    if (r.ok) onResult(r.result); else setErr(r.error);
  };
  const level = (done ? done.poured.value : value) / pour.max;
  return (
    <div className="ticket bg-paper p-5">
      <p className="text-sm text-kadhai-soft">{pour.ingredient ?? "Amount"}: Dadi said</p>
      <p className="font-hand text-3xl leading-snug">&ldquo;{pour.phrase}&rdquo;</p>
      <div className="mx-auto mt-3 w-48"><Katori level={level} tint={tintFor(pour.ingredient)} title={`${pour.ingredient ?? "Amount"} poured so far`} /></div>
      <p className="mt-2 text-center text-xl" aria-live="polite"><strong>{done ? done.poured.value : value} {pour.unit}</strong>{litres !== null ? <span className="text-kadhai-soft"> · {formatVolume(litres)}</span> : null}</p>
      <label className="mt-3 block text-sm font-semibold" htmlFor={`pour-${pour.andaazId}`}>Amount in {pour.unit}</label>
      <input id={`pour-${pour.andaazId}`} type="range" className="w-full" min={0} max={pour.max} step={pour.step} value={done ? done.poured.value : value}
        disabled={Boolean(done)} onChange={(e) => set(Number(e.target.value))} />
      {!done && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="btn btn-kadhai !min-h-11" onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
            onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); set(value + pour.step); } }}>Hold to pour</button>
          <button className="btn btn-ghost !min-h-11" onClick={() => set(value - pour.step)} aria-label={`Less, minus ${pour.step} ${pour.unit}`}>Less</button>
          <button className="btn btn-ghost !min-h-11" onClick={() => set(value + pour.step)} aria-label={`More, plus ${pour.step} ${pour.unit}`}>More</button>
          <button className="btn btn-gajar !min-h-11" disabled={busy} onClick={submit}>{busy ? "Checking..." : "Add it"}</button>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-halwa">{err}</p>}
    </div>
  );
}

function Result({ a }: { a: Answer }) {
  const s = useSandbox();
  const t = a.target;
  const pretty = describeRung({ label: t.label, value: t.value, unit: t.unit }, s.settings);
  return (
    <div className="mt-4 rounded-lg border-2 border-kadhai bg-paper px-4 py-3" role="status">
      <p className="font-display text-3xl" style={{ color: BAND_COLOR[a.band] }}>{a.band}{a.band === "Shabaash" ? "!" : ""} <span className="text-xl" lang="hi">{a.bandHi}</span> <span className="text-xl text-kadhai-soft">+{a.points}</span></p>
      <p className="mt-1">You poured <strong>{a.poured.value} {a.poured.unit}</strong>. {t.source === "dadi" ? "Dadi's amount" : "The AI's estimate"}: <strong>{pretty}</strong>.</p>
      <p className="mt-1">{t.source === "dadi" ? <span className="chip" style={{ color: "#256849" }}>Dadi verified</span> : <span className="chip" style={{ color: "#7a5200" }}>AI estimate, not yet checked by Dadi</span>}</p>
    </div>
  );
}

/** Keep the flame in the green band for the step's time. Shown to the player; the server cannot watch a flame, so it is not paid. */
function Stir({ stage, done }: { stage: Stage; done: number | null }) {
  const total = Math.min(stage.timerSec ?? 12, 12);
  const [heat, setHeat] = useState(0.5);
  const [left, setLeft] = useState(total);
  const [on, setOn] = useState(false);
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
    <div className="ticket bg-paper p-5">
      <p className="text-sm text-kadhai-soft">Keep the flame steady</p>
      <p className="mt-1">Dadi stirred for {stage.timerSec ?? "a while"} seconds. Here it is {total} seconds: tap <strong>Stir</strong> to cool the pan and keep the heat in the green band.</p>
      <div className="relative mt-4 h-8 rounded-full border-2 border-kadhai bg-kohra" role="meter" aria-label="Heat" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(heat * 100)}>
        <div className="absolute inset-y-0 rounded-full bg-[#256849]/30" style={{ left: "35%", width: "30%" }} />
        <div className="absolute top-0 h-full w-2 rounded-full" style={{ left: `calc(${heat * 100}% - 4px)`, background: band ? "#256849" : "#a1271d" }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {pct === null ? (
          on ? <button className="btn btn-gajar" onClick={() => setHeat((h) => Math.max(0, h - 0.12))}>Stir</button>
            : <button className="btn btn-kadhai" onClick={() => { inZone.current = 0; ticks.current = 0; setLeft(total); setOn(true); }}>Start stirring</button>
        ) : <p aria-live="polite"><strong>Flame control {pct}%.</strong> <span className="text-sm text-kadhai-soft">Shown for fun. It does not change your points or XP.</span></p>}
        {pct === null && !on && <button className="btn btn-ghost !min-h-11" onClick={() => { setPct(0); void A.stirred(stage.n, 0); }}>Skip stirring</button>}
        {on && <span className="text-sm text-kadhai-soft" aria-live="off">{Math.ceil(left)} s left</span>}
      </div>
    </div>
  );
}

function Summary({ play, stages, paid, onAgain }: { play: Play; stages: Stage[]; paid: number | null; onAgain: () => void }) {
  const s = useSandbox();
  const byId = useMemo(() => new Map(play.answers.map((a) => [a.andaazId, a])), [play.answers]);
  const pct = play.max ? Math.round((100 * play.total) / play.max) : 100;
  return (
    <section className="mt-8" aria-labelledby="arc-done">
      <h2 id="arc-done" className="text-3xl">Recipe done: {pct}% of Dadi&rsquo;s amounts</h2>
      <p className="mt-2 text-lg">
        {play.total} of {play.max} points.{" "}
        {paid === null ? "" : paid > 0 ? <strong>+{paid} XP, paid once for this recipe.</strong> : "XP for this recipe was already paid on your first finish. Replays are for fun."}
      </p>
      <ul className="m-0 mt-5 list-none space-y-3 p-0">
        {stages.flatMap((st) => st.pours.map((p) => ({ st, p, a: byId.get(p.andaazId) }))).map(({ st, p, a }) => a && (
          <li key={p.andaazId} className="grid gap-1 border-t border-steel-deep/50 pt-3 md:grid-cols-[3rem_1fr_auto]">
            <span className="font-display text-2xl text-mitti" aria-hidden="true">{st.n}</span>
            <span><strong>{p.ingredient ?? "Amount"}</strong> &ldquo;{p.phrase}&rdquo;: you {a.poured.value} {a.poured.unit}, {a.target.source === "dadi" ? "Dadi" : "AI estimate"} {describeRung({ label: a.target.label, value: a.target.value, unit: a.target.unit }, s.settings)}</span>
            <span className="font-semibold" style={{ color: BAND_COLOR[a.band] }}>{a.band} +{a.points}</span>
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
