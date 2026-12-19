import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LockedPage } from "../components/ui/LockedPage";
import { motion, useReducedMotion } from "framer-motion";
import { PourStage, Reveal } from "../components/PourStage";
import { HandNote } from "../components/ui/HandNote";
import { Stain } from "../components/ui/Marks";
import { VesselGlyph, vesselFor } from "../components/ui/VesselGlyph";
import { TINT, tintFor } from "../components/Katori";
import { drawScoreTicket, type TicketRow } from "../lib/scoreTicket";
import { rustle, sizzle } from "../lib/sound";
import type { Answer, Play, Stage } from "../engine/arcade";
import { describeRung } from "../engine/measures";
import { go } from "../lib/router";
import { useSandbox, useWho } from "../store/sandbox";
import * as A from "../store/arcade";

const BAND_COLOR: Record<string, string> = { Perfect: "var(--color-pudina)", Shabaash: "var(--color-pudina)", Close: "var(--warn)", Andaaz: "var(--color-halwa)", Far: "var(--color-halwa)" };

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

  if (!view) return <div className="mx-auto max-w-3xl px-4 py-14"><p role="status" className="aside text-2xl">Katori dhoo rahe hain...</p></div>;
  if (!view.ok) {
    return (
      <LockedPage kicker="THE POURING GAME" title={<>Rasoi <span className="aside text-ghee">Arcade</span></>} tone="alert"
        action={<button className="btn btn-gajar" onClick={() => go("upload")}>Video daalo</button>}>
        <p className="text-halwa">{view.error}</p>
        <p className="aside mt-2 text-2xl text-kadhai-soft">Abhi katori khaali hai.</p>
      </LockedPage>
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
    <div className="relative mx-auto max-w-5xl overflow-hidden px-4 py-10">
      <Stain className="-right-16 -top-10 h-56 w-64" seed={2} />
      <p className="mono relative text-sm text-kadhai-soft">RASOI ARCADE · {view.titleHi ?? view.title}</p>
      <h1 className="relative mt-1 text-[clamp(2.8rem,8vw,5.5rem)]">Daal ke <span className="aside text-mitti">dekho</span></h1>
      <p className="relative mt-3 max-w-[64ch] text-lg">
        {view.title}, played stage by stage. Pour what Dadi would pour. You are scored on the amount, never on speed.
      </p>
      <p className="relative mt-2 max-w-[64ch] text-sm text-kadhai-soft">
        Each amount is checked against <strong>Dadi&rsquo;s own</strong> answer where she has verified it, and otherwise against the app&rsquo;s{" "}
        <strong>AI estimate</strong>. The result always says which.{view.autoPublished ? " This recipe was made automatically from the uploaded video." : ""}
      </p>

      <ol className="m-0 mt-6 flex list-none flex-wrap gap-2 p-0" aria-label="Stages">
        {stages.map((st, i) => {
          const ok = st.kind === "pour" ? answered(st) : i < firstOpen || done;
          return (
            <li key={st.n}>
              <button className={`flex h-12 w-12 items-center justify-center rounded-[14px_18px_13px_19px] border-2 mono text-lg font-medium ${i === at ? "border-kadhai bg-gajar text-[#1c1511] shadow-[3px_3px_0_0_var(--color-kadhai)]" : ok ? "border-kadhai bg-paper text-kadhai" : "border-steel-deep border-dashed bg-kohra text-kadhai-soft"}`}
                aria-label={`Stage ${st.n}: ${st.title}${ok ? ", done" : ""}`} aria-current={i === at ? "step" : undefined} onClick={() => { rustle(); setAt(i); setLast(null); }}>{ok ? <>{st.n}<span className="sr-only"> done</span></> : st.n}</button>
            </li>
          );
        })}
      </ol>

      {err && <p role="alert" className="mt-4 rounded-[14px_20px_12px_18px] border-2 border-halwa bg-paper px-4 py-3 text-halwa">{err}</p>}

      {done ? <Summary play={play} stages={stages} paid={paid} onAgain={again} /> : (
        <StageCard key={`${play.run}-${stage.n}`} stage={stage} play={play} last={last}
          onResult={(r) => { setLast(r); void reload(); }} onNext={() => { setLast(null); setAt((i) => Math.min(i + 1, stages.length - 1)); }}
          isLast={at >= stages.length - 1} />
      )}

      {!done && (
        <div className="relative mt-8 flex flex-wrap items-center gap-3 border-t border-steel-deep pt-5">
          <button className="btn btn-kadhai" disabled={!canFinish || busy} onClick={() => { void finish(); sizzle(); }}>{busy ? "Scoring..." : "Finish the recipe"}</button>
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
    <section className="relative mt-8 grid gap-8 md:grid-cols-[1fr_1.05fr]" aria-labelledby={`stage-${stage.n}`}>
      <div>
        <p className="aside text-[5.5rem] leading-none text-mitti" aria-hidden="true">{String(stage.n).padStart(2, "0")}</p>
        <h2 id={`stage-${stage.n}`} className="mt-1 text-[clamp(1.8rem,4vw,2.6rem)]">{stage.title}</h2>
        {stage.instruction.trim().toLowerCase() !== stage.title.trim().toLowerCase() && <p className="mt-2 text-lg">{stage.instruction}</p>}
        {stage.quote && (
          <blockquote className="ruled m-0 mt-5 -rotate-[0.6deg] border-l-[5px] border-gajar px-4 py-2 shadow-[4px_4px_0_0_color-mix(in_srgb,var(--color-kadhai)_18%,transparent)]">
            <p className="note text-[1.55rem]">{stage.quote}</p>
            <footer className="mono text-xs text-kadhai-soft">what Dadi said, original Hindi</footer>
          </blockquote>
        )}
        {stage.checkpoint && (
          <p className="mt-5 border-l-2 border-steel-deep pl-3 text-sm">
            <strong>Look for this before the next step:</strong> {stage.checkpoint}. A cue from Dadi&rsquo;s video, not a promise that it is done or safe.
          </p>
        )}
      </div>
      <div>
        {stage.kind === "pour" && stage.pours.map((p) => {
          const done = play.answers.find((a) => a.andaazId === p.andaazId) ?? null;
          return (
            <div key={p.andaazId} className="mb-6 rounded-[16px_24px_14px_22px] border-2 border-kadhai bg-paper p-5 shadow-[5px_5px_0_0_var(--color-kadhai)]">
              <p className="text-sm text-kadhai-soft">{p.ingredient ?? "Amount"}: Dadi said</p>
              <p className="note text-[2rem] leading-snug text-halwa">&ldquo;{p.phrase}&rdquo;</p>
              <div className="mt-3"><PourStage pour={p} done={done} runKey={play.run} onResult={onResult} /></div>
            </div>
          );
        })}
        {stage.kind === "stir" && <Stir stage={stage} done={String(stage.n) in play.stirs ? play.stirs[String(stage.n)] : null} />}
        {stage.kind === "watch" && <p className="rounded-[14px_20px_12px_18px] border-2 border-kadhai bg-paper px-4 py-3">No amount in this step. Read it, then move on.</p>}
        {shown && stage.kind === "pour" && <Reveal a={shown} />}
        <button className="btn btn-ghost mt-5" onClick={() => { rustle(); onNext(); }} disabled={isLast}>{isLast ? "Last stage" : "Agla step"}</button>
      </div>
    </section>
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
    <div className="rounded-[16px_24px_14px_22px] border-2 border-kadhai bg-paper p-5 shadow-[5px_5px_0_0_var(--color-kadhai)]">
      <p className="text-sm text-kadhai-soft">Keep the flame steady</p>
      <p className="mt-1">{stage.timerSec ? `Dadi stirred for ${stage.timerSec} seconds. Here it is ${total} seconds` : `Dadi stirred for a while. Here it is ${total} seconds`}: tap <strong>Stir</strong> to cool the pan and keep the heat in the green band.</p>
      <div className="relative mt-4 h-8 rounded-full border-2 border-kadhai bg-kohra" role="meter" aria-label="Heat" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(heat * 100)}>
        <div className="absolute inset-y-0 rounded-full bg-pudina/30" style={{ left: "35%", width: "30%" }} />
        <div className="absolute top-0 h-full w-2 rounded-full" style={{ left: `calc(${heat * 100}% - 4px)`, background: band ? "var(--color-pudina)" : "var(--color-halwa)" }} />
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
  const calm = useReducedMotion();
  const who = useWho();
  const byId = useMemo(() => new Map(play.answers.map((a) => [a.andaazId, a])), [play.answers]);
  const pct = play.max ? Math.round((100 * play.total) / play.max) : 100;
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = stages.flatMap((st) => st.pours.map((p) => ({ st, p, a: byId.get(p.andaazId) }))).filter((r): r is { st: Stage; p: Stage["pours"][number]; a: Answer } => Boolean(r.a));
  const mastered = rows.filter((r) => r.a.band === "Perfect" || r.a.band === "Shabaash").length;
  const fromDadi = rows.filter((r) => r.a.target.source === "dadi").length;
  useEffect(() => { sizzle(); }, []);

  const ticket = async (): Promise<Blob> => {
    const trows: TicketRow[] = rows.map(({ p, a }) => ({
      ingredient: p.ingredient ?? "Amount", phrase: p.phrase, poured: `${a.poured.value} ${a.poured.unit}`,
      target: `${a.target.value} ${a.target.unit}`, fromDadi: a.target.source === "dadi", band: a.band,
      mastered: a.band === "Perfect" || a.band === "Shabaash", fill: a.target.value / p.max,
    }));
    return drawScoreTicket(s.quest.title, pct, `${play.total} of ${play.max} points`, trows, who.name);
  };
  const download = async () => {
    setBusy(true); setMsg(null);
    try { const url = URL.createObjectURL(await ticket()); const a = document.createElement("a"); a.href = url; a.download = "dadi-score.png"; a.click(); URL.revokeObjectURL(url); }
    catch { setMsg("Arre, kuch gadbad ho gayi. The ticket could not be drawn."); }
    setBusy(false);
  };
  const share = async () => {
    setBusy(true); setMsg(null);
    try {
      const file = new File([await ticket()], "dadi-score.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "Dadi score", text: `${pct}% of the points in ${s.quest.title}` });
      else { await download(); setMsg("This browser cannot share directly, so the ticket was downloaded."); }
    } catch (e) { if ((e as Error).name !== "AbortError") setMsg("Arre, kuch gadbad ho gayi. Sharing did not work."); }
    setBusy(false);
  };

  return (
    <section className="mt-8 grid gap-8 md:grid-cols-[1.1fr_1fr]" aria-labelledby="arc-done">
      <div>
        <p className="mono text-sm text-kadhai-soft">RECIPE DONE</p>
        <h2 id="arc-done" className="text-[clamp(2rem,5vw,3.2rem)]">{pct}% of the points</h2>
        <p className="mt-2 text-lg">
          <span className="mono">{play.total} of {play.max} points.</span>{" "}
          {paid === null ? "" : paid > 0 ? <strong>+{paid} XP, paid once for this recipe.</strong> : "XP for this recipe was already paid on your first finish. Replays are for fun."}
        </p>
        {rows.length > 0 && (
          <p className="mt-2 text-sm text-kadhai-soft">
            {fromDadi === rows.length ? `All ${rows.length} targets are amounts Dadi sealed.`
              : `${fromDadi} of ${rows.length} targets are amounts Dadi sealed. The other ${rows.length - fromDadi} are AI estimates she has not checked yet, so a score against them can change.`}
          </p>
        )}
        <ul className="m-0 mt-5 list-none space-y-0 p-0">
          {rows.map(({ st, p, a }) => (
            <li key={p.andaazId} className="grid gap-x-3 border-t border-steel-deep/60 py-3 grid-cols-[2.2rem_1fr_auto]">
              <span className="aside text-xl text-mitti" aria-hidden="true">{String(st.n).padStart(2, "0")}</span>
              <span><strong>{p.ingredient ?? "Amount"}</strong> <span className="note text-halwa">&ldquo;{p.phrase}&rdquo;</span><br />
                <span className="mono text-sm text-kadhai-soft">you {a.poured.value} {a.poured.unit} · {a.target.source === "dadi" ? "Dadi" : "AI estimate"} {describeRung({ label: a.target.label, value: a.target.value, unit: a.target.unit }, s.settings)}</span></span>
              <span className="mono text-sm font-medium" style={{ color: BAND_COLOR[a.band] }}>{a.band} +{a.points}</span>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="btn btn-gajar" onClick={onAgain}>Ek baar aur</button>
          <button className="btn btn-ghost" onClick={() => go("cook")}>Cook it for real</button>
          <button className="btn btn-ghost" onClick={() => go("cookbook")}>Open the cookbook</button>
        </div>
      </div>

      {/* The Dadi score: a stamped kitchen receipt. */}
      <motion.aside aria-label="Your Dadi score ticket" className="torn relative h-fit rotate-[1.2deg] border-x-2 border-t-2 border-steel-deep bg-kohra px-6 pb-6 pt-5 shadow-[6px_8px_0_0_color-mix(in_srgb,var(--color-kadhai)_16%,transparent)]"
        initial={calm ? false : { y: 40, opacity: 0, rotate: -3 }} animate={{ y: 0, opacity: 1, rotate: 1.2 }} transition={{ type: "spring", stiffness: 140, damping: 18 }}>
        <p className="mono text-xs text-kadhai-soft">THODA SA · RASOI ARCADE · {who.name.toUpperCase()}</p>
        <p className="aside mt-1 text-3xl">{s.quest.title}</p>
        <div className="ledger-rule my-3" />
        <ul className="m-0 grid list-none grid-cols-4 gap-x-2 gap-y-3 p-0 sm:grid-cols-5">
          {rows.map(({ p, a }) => (
            <li key={p.andaazId} className="relative flex flex-col items-center text-center">
              <VesselGlyph vessel={vesselFor(p.unit)} fill={a.target.value / p.max} tint={TINT[tintFor(p.ingredient)].fill} dashed={a.target.source !== "dadi"} size={52} title={`${p.ingredient ?? "Amount"}, ${a.band}`} />
              <span className="mt-0.5 w-full truncate text-[0.7rem] leading-tight">{p.ingredient ?? "Amount"}</span>
              {(a.band === "Perfect" || a.band === "Shabaash") && (
                <svg aria-label="mastered" role="img" viewBox="0 0 24 24" className="absolute -right-0.5 -top-1 h-5 w-5 text-pudina"><path d="M4 13l5 5L20 6" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
              )}
            </li>
          ))}
        </ul>
        <div className="ledger-rule my-3" />
        <p className="mono text-sm text-kadhai-soft">{mastered} of {rows.length} learned within 25%. Dashed vessel = AI estimate, not yet checked by Dadi.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn btn-gajar !min-h-11" disabled={busy} onClick={() => void share()}>Share</button>
          <button className="btn btn-ghost !min-h-11" disabled={busy} onClick={() => void download()}>{busy ? "Drawing..." : "Download image"}</button>
        </div>
        {msg && <p role="alert" className="mt-2 text-sm text-halwa">{msg}</p>}
        <div className="pointer-events-none absolute -right-3 -top-4 rotate-[10deg] opacity-90" aria-hidden="true">
          <HandNote tilt={0} className="text-2xl">{pct >= 80 ? "shabaash!" : pct >= 50 ? "aur practice" : "dobara?"}</HandNote>
        </div>
      </motion.aside>
    </section>
  );
}
