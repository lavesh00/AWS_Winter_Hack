import { useEffect, useRef, useState } from "react";
import { LockedPage } from "../components/ui/LockedPage";
import { Boss } from "../components/Boss";
import { ClipPlayer } from "../components/ClipPlayer";
import { Stamp } from "../components/Stamp";
import type { Level } from "../data/types";
import { describeRung } from "../engine/measures";
import { amountOf } from "../engine/quest";
import { AmountBadge } from "../components/AmountBadge";
import { EvidenceMoment } from "../components/EvidenceMoment";
import { combo } from "../engine/rules";
import { go } from "../lib/router";
import { canSpeak, speak } from "../lib/speech";
import { narrate } from "../lib/narrate";
import { LIVE } from "../live/config";
import { RasoiLive } from "../components/RasoiLive";
import { ActionButton } from "../components/ui/ActionButton";
import { ActionContext, useAction } from "../lib/useAction";
import { listen, voiceSupported, type VoiceCommand } from "../lib/voice";
import { useWakeLock } from "../lib/wakeLock";
import { useSandbox, useWho } from "../store/sandbox";
import { completeLevel, narrationUrl, startLevel } from "../store/actions";

type Lang = "both" | "hi" | "en";

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

function useNow(ms = 1000) {
  const [n, setN] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setN(Date.now()), ms); return () => window.clearInterval(t); }, [ms]);
  return n;
}

export function Cook() {
  const s = useSandbox();
  const who = useWho();
  const sub = who.sub;
  const run = s.runs[sub];
  const levels = s.quest.levels.filter((L) => L.status !== "rejected");
  const firstOpen = levels.find((L) => !run?.done.includes(L.n))?.n ?? levels[levels.length - 1]?.n ?? 1;
  const [sel, setSel] = useState(firstOpen);
  const [lang, setLang] = useState<Lang>("both");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const now = useNow();
  const wake = useWakeLock(true);
  const [hands, setHands] = useState<string | null>(null); // null = off, otherwise what was last heard
  const stopVoice = useRef<(() => void) | null>(null);
  const act = useRef<(c: VoiceCommand) => void>(() => {});
  useEffect(() => () => { stopVoice.current?.(); }, []);
  // One server action at a time (see useAction): finishing a step, starting its timer and asking Polly for the voice all wait on the
  // server. A voice command that arrives while one is running is dropped, the same as a second tap.
  const action = useAction();
  const { pending, busy, run: flight } = action;
  const btn = (key: string) => ({ pending: pending === key, busy });

  if (s.quest.status !== "published") {
    return (
      <LockedPage kicker="COOK-ALONG" title={<>Abhi <span className="aside text-ghee">thoda ruko</span></>}
        action={<button className="btn btn-gajar" onClick={() => go("review")}>Go to review</button>}>
        <p className="font-display text-2xl">The cook-along is locked</p>
        <p className="mt-1 text-kadhai-soft">A quest opens for cooking only after Dadi has sealed every amount and published it. That keeps the recipe hers.</p>
      </LockedPage>
    );
  }

  const L = levels.find((x) => x.n === sel) ?? levels[0];
  const done = run?.done.includes(L.n) ?? false;
  const started = run?.startedAt[L.n];
  const elapsed = started ? (now - started) / 1000 : 0;
  const streak = run?.onPaceStreak ?? 0;

  const finish = () => flight("finish", async () => {
    setMsg(null);
    const r = await completeLevel(L.n, elapsed, !L.timerSec);
    setMsg(r.ok ? { ok: true, text: r.xp ? `+${r.xp} XP` : "Already counted. Nothing changed." } : { ok: false, text: r.error });
    if (r.ok) { const next = levels.find((x) => x.n > L.n && !(run?.done ?? []).includes(x.n)); if (next) setSel(next.n); }
  });

  const start = () => flight("start", async () => {
    setMsg(null);
    const r = await startLevel(L.n);
    if (!r.ok) setMsg({ ok: false, text: r.error });
  });

  const hear = () => flight("hear", async () => {
    setMsg(null);
    const r = await narrate({
      polly: LIVE ? () => narrationUrl(L.n, "hi") : null,
      play: (url) => new Audio(url).play(),
      browser: canSpeak() ? () => speak(L.quote || L.instruction, "hi-IN") : null,
    });
    setMsg({ ok: r.source !== "none", text: r.source === "polly" ? "Voice: Amazon Polly (Kajal)." : `Voice: ${r.label}.${LIVE && r.why ? " Polly was not used: " + r.why : ""}` });
  });

  // Voice commands only move around the recipe or start the timer. They can never finish a step, so a stray word earns no XP.
  act.current = (c: VoiceCommand) => {
    const i = levels.findIndex((x) => x.n === L.n);
    if (c === "next" && levels[i + 1]) { setSel(levels[i + 1].n); setMsg(null); }
    else if (c === "back" && levels[i - 1]) { setSel(levels[i - 1].n); setMsg(null); }
    else if (c === "repeat") void hear();
    else if (c === "timer" && L.timerSec && !started && !done) void start();
  };
  const toggleHands = () => {
    if (hands !== null) { stopVoice.current?.(); stopVoice.current = null; setHands(null); return; }
    const stop = listen((c, heard) => { setHands(`"${heard.trim()}" -> ${c}`); act.current(c); }, (m) => { setHands(null); setMsg({ ok: false, text: m }); });
    if (stop) { stopVoice.current = stop; setHands("Listening. Say next, back, repeat or timer."); }
  };

  const i = levels.findIndex((x) => x.n === L.n);
  const prev = levels[i - 1], next = levels[i + 1];
  const paint = PAINT[i % PAINT.length];
  const go2 = (n: number) => { setSel(n); setMsg(null); };

  return (
    <ActionContext.Provider value={action}>
    <div className="mx-auto max-w-6xl px-4 pb-32 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mono text-xs text-kadhai-soft">Step {i + 1} of {levels.length}</p>
          <h1 className="text-[clamp(1.8rem,4vw,2.8rem)]">{s.quest.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="mono text-sm text-kadhai-soft">{who.name} · combo x{combo(streak).toFixed(2)}</p>
          {wake.supported && (
            <button className="btn btn-ghost !min-h-11 !px-4 !text-sm" aria-pressed={wake.on} onClick={wake.toggle}>
              {wake.on ? (wake.held ? "Screen stays on" : "Screen lock not granted") : "Screen: normal"}
            </button>
          )}
        </div>
      </div>
      {run?.finished && (
        <p role="status" className="card mt-4 flex flex-wrap items-center gap-3 px-4 py-3">
          <strong>Quest finished.</strong> Your cookbook card is unlocked.
          <button className="btn btn-gajar !min-h-11" onClick={() => go("cookbook")}>Open the card</button>
        </p>
      )}

      {/* the stepper: one katori per step, filled when done */}
      <nav aria-label="Steps" className="mt-5 flex gap-2 overflow-x-auto pb-2 lg:hidden">
        {levels.map((x, k) => {
          const d = (run?.done ?? []).includes(x.n);
          return (
            <button key={x.n} onClick={() => go2(x.n)} aria-current={x.n === L.n ? "step" : undefined} aria-label={`Step ${k + 1}: ${x.title}${d ? ", done" : ""}`}
              className={`grid h-11 min-w-11 shrink-0 place-items-center rounded-full border-[3px] border-kadhai font-display text-lg ${d ? "bg-pudina text-cream" : x.n === L.n ? "bg-gajar text-[#22112f]" : "bg-paper"}`}>{d ? "✓" : k + 1}</button>
          );
        })}
      </nav>

      <div className="mt-6 grid gap-8 lg:grid-cols-[19rem_1fr]">
        <div className="hidden lg:block"><LevelMap levels={levels} done={run?.done ?? []} sel={L.n} onSel={go2} /></div>

        <section aria-live="polite" className="min-w-0">
          <div className={`${paint.bg} ${paint.dots ? "dots" : ""} relative overflow-hidden rounded-[22px_32px_20px_30px] border-[3px] border-kadhai p-5 shadow-[7px_7px_0_0_#22112f] sm:p-8`}>
            <span aria-hidden="true" className="deva pointer-events-none absolute -right-2 -top-6 select-none font-display text-[9rem] leading-none opacity-20 sm:text-[13rem]">{i + 1}</span>
            <div className="relative">
              <div className="flex flex-wrap items-center gap-3">
                <p className="mono text-sm">Step {i + 1}</p>
                {done && <span className="chip !bg-paper !text-pudina">done</span>}
              </div>
              <h2 className="mt-1 max-w-[18ch] text-[clamp(2.2rem,6.5vw,4.6rem)] leading-[1.02]">{L.title}</h2>

              <div role="group" aria-label="Language" className="mt-4 inline-flex overflow-hidden rounded-full border-[3px] border-kadhai bg-paper text-kadhai">
                {(["both", "hi", "en"] as Lang[]).map((l) => (
                  <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l}
                    className={`min-h-11 px-4 font-semibold ${lang === l ? "bg-kadhai text-kohra" : ""}`}>{l === "both" ? "Both" : l === "hi" ? "हिन्दी" : "English"}</button>
                ))}
              </div>

              {L.clip && <ClipPlayer className="mt-5 max-w-xl" range={L.clip} label={`Watch Dadi do step ${L.n}`} />}
              {lang !== "hi" && <p className="mt-5 max-w-[34ch] text-[clamp(1.35rem,3vw,2rem)] leading-snug">{L.instruction}</p>}
              {lang !== "en" && (
                <blockquote className="ruled m-0 mt-5 max-w-[34rem] -rotate-[0.6deg] rounded-sm border-2 border-kadhai px-4 py-1 text-kadhai shadow-[5px_5px_0_0_#22112f]">
                  <p className="note text-[clamp(1.5rem,3.4vw,2.2rem)] leading-[34px]">{L.quote}</p>
                  <footer className="mono text-right text-xs text-kadhai-soft">Dadi, original evidence</footer>
                </blockquote>
              )}
            </div>
          </div>

          <Amounts L={L} />
          {L.checkpoint && (
            <p className="card mt-5 max-w-[60ch] px-4 py-3 text-lg">
              <strong>Look for:</strong> {L.checkpoint.cueId === "visual" ? L.checkpoint.text : <>&ldquo;{L.checkpoint.text}&rdquo;{L.checkpoint.seen ? `. In the video: ${L.checkpoint.seen}` : ""}</>}. Compare your pan to Dadi&rsquo;s clip. This is a visual match hint,
              not a guarantee of doneness. If unsure, ask Dadi.
            </p>
          )}
          {L.checkpoint && <div className="mt-3 max-w-[34rem]"><EvidenceMoment L={L} scripted={s.quest.scripted} visualSource={s.quest.provenance.visualSource} label={`Dadi's pan, step ${L.n}`} /></div>}

          {L.timerSec ? (
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <div className="rounded-2xl border-[3px] border-kadhai bg-kadhai px-5 py-2 font-display text-[clamp(3rem,9vw,5.5rem)] tabular-nums leading-none text-ghee shadow-[5px_5px_0_0_#ffb300]" role="timer" aria-label="Step timer">
                {started ? fmt(Math.max(0, L.timerSec - elapsed)) : fmt(L.timerSec)}
              </div>
              <div>
                <p className="max-w-[30ch] text-sm text-kadhai-soft">Taken from how long Dadi stirred in her clip. It is a guide, not a deadline.</p>
                {!started && !done && <ActionButton className="btn btn-kadhai mt-2 !min-h-12" {...btn("start")} pendingLabel="Starting..." onClick={() => void start()}>Start timer</ActionButton>}
              </div>
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {(LIVE || canSpeak()) && <ActionButton className="btn btn-ghost !min-h-12" {...btn("hear")} pendingLabel="Getting the voice..." onClick={() => void hear()}>Listen in Hindi</ActionButton>}
            {voiceSupported() && <button className="btn btn-ghost !min-h-12" aria-pressed={hands !== null} onClick={toggleHands}>{hands === null ? "Hands-free: off" : "Hands-free: on"}</button>}
            <button className="btn btn-ghost !min-h-12" onClick={() => go("arcade")}>Play the recipe</button>
          </div>
          {hands !== null && <p role="status" className="mt-3 text-sm text-kadhai-soft">{hands}</p>}
          {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-lg font-semibold ${msg.ok ? "text-pudina" : "text-halwa"}`}>{msg.text}</p>}
          {LIVE && s.live?.activeQuestId && <RasoiLive questId={s.live.activeQuestId} />}
          <p className="mt-6 max-w-[58ch] text-sm text-kadhai-soft">
            Combo grows when you finish a step at the pace Dadi cooked it. Taking longer never costs you the step&rsquo;s XP.
          </p>
        </section>
      </div>

      {/* thumb-reach action bar: back, the one big action, next. Every target is at least 44px tall. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-[3px] border-kadhai bg-paper/95 px-3 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <button className="btn btn-ghost !min-h-14 !px-5" disabled={!prev} onClick={() => prev && go2(prev.n)} aria-label="Previous step">&larr;<span className="hidden sm:inline"> Back</span></button>
          <ActionButton className="btn btn-gajar !min-h-14 flex-1 !text-lg" {...btn("finish")} pendingLabel="Counting your step..." disabled={done} onClick={() => void finish()}>{done ? "Step counted" : "I did this step"}</ActionButton>
          <button className="btn btn-ghost !min-h-14 !px-5" disabled={!next} onClick={() => next && go2(next.n)} aria-label="Next step"><span className="hidden sm:inline">Next </span>&rarr;</button>
        </div>
      </div>
      <Boss />
    </div>
    </ActionContext.Provider>
  );
}

const PAINT = [
  { bg: "bg-[#c4175f] text-cream", dots: true },
  { bg: "bg-[#0b6f7a] text-cream", dots: true },
  { bg: "bg-[#ff9f1c] text-[#22112f]", dots: false },
  { bg: "bg-[#1b7a49] text-cream", dots: true },
];

function Amounts({ L }: { L: Level }) {
  const s = useSandbox();
  const items = L.andaazRefs.map((id) => s.quest.andaaz.find((a) => a.id === id)).filter(Boolean);
  if (!items.length) return null;
  return (
    <ul className="card m-0 mt-5 flex list-none flex-col gap-3 px-4 py-3">
      {items.map((a) => {
        const am = a ? amountOf(a) : null;
        const r = am?.rung ?? null;
        return a && (
          <li key={a.id} className="flex items-center gap-3">
            {am?.source === "dadi" ? <Stamp size={64} tilt={-6} top="DADI" bottom="VERIFIED" hi="सही" /> : null}
            <p className="text-xl">
              {a.ingredient ?? "Amount"}: <strong>{r ? describeRung(r, s.settings) : "no amount yet"}</strong>{" "}
              <span className="text-kadhai-soft">(Dadi said &ldquo;{a.spokenPhrase}&rdquo;)</span> <AmountBadge a={a} />
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** The level map: a winding path, one node per step. */
function LevelMap({ levels, done, sel, onSel }: { levels: Level[]; done: number[]; sel: number; onSel: (n: number) => void }) {
  const gap = 92;
  const H = levels.length * gap + 30;
  const x = (i: number) => (i % 2 === 0 ? 28 : 72);
  const y = (i: number) => 46 + i * gap;
  let d = `M ${x(0)} ${y(0)}`;
  for (let i = 1; i < levels.length; i++) d += ` C ${x(i - 1)} ${y(i - 1) + gap * 0.55}, ${x(i)} ${y(i) - gap * 0.55}, ${x(i)} ${y(i)}`;
  const current = levels.find((L) => !done.includes(L.n))?.n;
  return (
    <nav aria-label="Level map" className="relative mx-auto w-full max-w-[22rem]" style={{ height: H }}>
      <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <path d={d} fill="none" stroke="var(--color-steel-deep)" strokeWidth="3" strokeDasharray="1 9" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {levels.map((L, i) => {
        const isDone = done.includes(L.n);
        const isCur = L.n === current;
        return (
          <button key={L.n} onClick={() => onSel(L.n)} aria-current={sel === L.n ? "step" : undefined}
            aria-label={`Level ${L.n}: ${L.title}${isDone ? ", done" : ""}`}
            className="absolute flex w-[9.5rem] -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-paper py-1 pl-1 pr-3 text-left"
            style={{ left: `${x(i)}%`, top: y(i), border: `3px solid ${sel === L.n ? "#c4175f" : "#22112f"}`, boxShadow: isCur ? "0 0 0 5px rgba(255,179,0,.5)" : undefined }}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-lg"
              style={{ background: isDone ? "#1b7a49" : "#ffb300", color: isDone ? "#fff3dc" : "#22112f" }}>{isDone ? "✓" : L.n}</span>
            <span className="line-clamp-2 text-sm font-semibold leading-tight">{L.title}</span>
          </button>
        );
      })}
    </nav>
  );
}
