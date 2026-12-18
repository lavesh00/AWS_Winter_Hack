import { useEffect, useRef, useState } from "react";
import { Boss } from "../components/Boss";
import { ClipPlayer } from "../components/ClipPlayer";
import { Stamp } from "../components/Stamp";
import type { Level } from "../data/types";
import { describeRung } from "../engine/measures";
import { amountOf } from "../engine/quest";
import { AmountBadge } from "../components/AmountBadge";
import { combo } from "../engine/rules";
import { go } from "../lib/router";
import { canSpeak, speak } from "../lib/speech";
import { narrate } from "../lib/narrate";
import { LIVE } from "../live/config";
import { RasoiLive } from "../components/RasoiLive";
import { listen, voiceSupported, type VoiceCommand } from "../lib/voice";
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
  const [hands, setHands] = useState<string | null>(null); // null = off, otherwise what was last heard
  const stopVoice = useRef<(() => void) | null>(null);
  const act = useRef<(c: VoiceCommand) => void>(() => {});
  useEffect(() => () => { stopVoice.current?.(); }, []);

  if (s.quest.status !== "published") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14">
        <h1 className="text-4xl">The cook-along is locked</h1>
        <p className="mt-4 text-lg">A quest opens for cooking only after Dadi has sealed every amount and published it. That keeps the recipe hers.</p>
        <button className="btn btn-gajar mt-6" onClick={() => go("review")}>Go to review</button>
      </div>
    );
  }

  const L = levels.find((x) => x.n === sel) ?? levels[0];
  const done = run?.done.includes(L.n) ?? false;
  const started = run?.startedAt[L.n];
  const elapsed = started ? (now - started) / 1000 : 0;
  const streak = run?.onPaceStreak ?? 0;

  const finish = async () => {
    const r = await completeLevel(L.n, elapsed, !L.timerSec);
    setMsg(r.ok ? { ok: true, text: r.xp ? `+${r.xp} XP` : "Already counted. Nothing changed." } : { ok: false, text: r.error });
    if (r.ok) { const next = levels.find((x) => x.n > L.n && !(run?.done ?? []).includes(x.n)); if (next) setSel(next.n); }
  };

  const hear = () => {
    void narrate({
      polly: LIVE ? () => narrationUrl(L.n, "hi") : null,
      play: (url) => new Audio(url).play(),
      browser: canSpeak() ? () => speak(L.quote || L.instruction, "hi-IN") : null,
    }).then((r) => setMsg({ ok: r.source !== "none", text: r.source === "polly" ? "Voice: Amazon Polly (Kajal)." : `Voice: ${r.label}.${LIVE && r.why ? " Polly was not used: " + r.why : ""}` }));
  };

  // Voice commands only move around the recipe or start the timer. They can never finish a step, so a stray word earns no XP.
  act.current = (c: VoiceCommand) => {
    const i = levels.findIndex((x) => x.n === L.n);
    if (c === "next" && levels[i + 1]) { setSel(levels[i + 1].n); setMsg(null); }
    else if (c === "back" && levels[i - 1]) { setSel(levels[i - 1].n); setMsg(null); }
    else if (c === "repeat") hear();
    else if (c === "timer" && L.timerSec && !started && !done) void startLevel(L.n);
  };
  const toggleHands = () => {
    if (hands !== null) { stopVoice.current?.(); stopVoice.current = null; setHands(null); return; }
    const stop = listen((c, heard) => { setHands(`"${heard.trim()}" -> ${c}`); act.current(c); }, (m) => { setHands(null); setMsg({ ok: false, text: m }); });
    if (stop) { stopVoice.current = stop; setHands("Listening. Say next, back, repeat or timer."); }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-4xl">{s.quest.title}</h1>
        <p className="text-kadhai-soft">Cooking as {who.name}. Combo x{combo(streak).toFixed(2)}</p>
      </div>
      {run?.finished && (
        <p role="status" className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border-2 border-pudina bg-paper px-4 py-3">
          <strong>Quest finished.</strong> Your cookbook card is unlocked.
          <button className="btn btn-gajar !min-h-10" onClick={() => go("cookbook")}>Open the card</button>
        </p>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[22rem_1fr]">
        <LevelMap levels={levels} done={run?.done ?? []} sel={L.n} onSel={(n) => { setSel(n); setMsg(null); }} />

        <section aria-live="polite">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-3xl">Level {L.n}: {L.title}</h2>
            {done && <span className="chip" style={{ color: "#256849" }}>done</span>}
          </div>
          <div role="group" aria-label="Language" className="mt-3 inline-flex overflow-hidden rounded-full border-2 border-kadhai">
            {(["both", "hi", "en"] as Lang[]).map((l) => (
              <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l}
                className={`min-h-10 px-4 font-semibold ${lang === l ? "bg-kadhai text-kohra" : ""}`}>{l === "both" ? "Both" : l === "hi" ? "हिन्दी" : "English"}</button>
            ))}
          </div>

          {LIVE && L.clip && <ClipPlayer className="mt-4 max-w-xl" range={L.clip} label={`Watch Dadi do step ${L.n}`} />}
          {lang !== "hi" && <p className="mt-4 text-xl">{L.instruction}</p>}
          {lang !== "en" && (
            <blockquote className="ruled m-0 mt-4 max-w-[52ch] -rotate-[0.4deg] border-l-4 border-gajar px-3">
              <p className="font-hand text-2xl">{L.quote}</p>
              <footer className="text-xs text-kadhai-soft">Dadi, original evidence</footer>
            </blockquote>
          )}

          <Amounts L={L} />
          {L.checkpoint && (
            <p className="mt-4 max-w-[56ch] rounded-lg border-2 border-kadhai bg-paper px-4 py-3">
              <strong>Look for:</strong> {L.checkpoint.cueId === "visual" ? L.checkpoint.text : <>&ldquo;{L.checkpoint.text}&rdquo;{L.checkpoint.seen ? `. In the video: ${L.checkpoint.seen}` : ""}</>}. Compare your pan to Dadi&rsquo;s clip. This is a visual match hint,
              not a guarantee of doneness. If unsure, ask Dadi.
            </p>
          )}

          {L.timerSec ? (
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <div className="font-display text-5xl tabular-nums" role="timer" aria-label="Step timer">
                {started ? fmt(Math.max(0, L.timerSec - elapsed)) : fmt(L.timerSec)}
              </div>
              <p className="max-w-[28ch] text-sm text-kadhai-soft">Taken from how long Dadi stirred in her clip. It is a guide, not a deadline.</p>
              {!started && !done && <button className="btn btn-kadhai" onClick={() => { void startLevel(L.n); }}>Start timer</button>}
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button className="btn btn-gajar" disabled={done} onClick={finish}>{done ? "Step counted" : "I did this step"}</button>
            {(LIVE || canSpeak()) && <button className="btn btn-ghost" onClick={hear}>Listen in Hindi</button>}
            {voiceSupported() && <button className="btn btn-ghost" aria-pressed={hands !== null} onClick={toggleHands}>{hands === null ? "Hands-free: off" : "Hands-free: on"}</button>}
          </div>
          {hands !== null && <p role="status" className="mt-3 text-sm text-kadhai-soft">{hands}</p>}
          {msg && <p role={msg.ok ? "status" : "alert"} className="mt-3 text-lg font-semibold" style={{ color: msg.ok ? "#256849" : "#a1271d" }}>{msg.text}</p>}
          {LIVE && s.live?.activeQuestId && <RasoiLive questId={s.live.activeQuestId} />}
          <p className="mt-6 max-w-[58ch] text-sm text-kadhai-soft">
            Combo grows when you finish a step at the pace Dadi cooked it. Taking longer never costs you the step&rsquo;s XP.
          </p>
        </section>
      </div>
      <Boss />
    </div>
  );
}

function Amounts({ L }: { L: Level }) {
  const s = useSandbox();
  const items = L.andaazRefs.map((id) => s.quest.andaaz.find((a) => a.id === id)).filter(Boolean);
  if (!items.length) return null;
  return (
    <ul className="m-0 mt-5 flex list-none flex-col gap-2 p-0">
      {items.map((a) => {
        const am = a ? amountOf(a) : null;
        const r = am?.rung ?? null;
        return a && (
          <li key={a.id} className="flex items-center gap-3">
            {am?.source === "dadi" ? <Stamp size={64} tilt={-6} top="DADI" bottom="VERIFIED" hi="सही" /> : null}
            <p className="text-lg">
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
        <path d={d} fill="none" stroke="#7f8c94" strokeWidth="3" strokeDasharray="1 9" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {levels.map((L, i) => {
        const isDone = done.includes(L.n);
        const isCur = L.n === current;
        return (
          <button key={L.n} onClick={() => onSel(L.n)} aria-current={sel === L.n ? "step" : undefined}
            aria-label={`Level ${L.n}: ${L.title}${isDone ? ", done" : ""}`}
            className="absolute flex w-[9.5rem] -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-paper py-1 pl-1 pr-3 text-left"
            style={{ left: `${x(i)}%`, top: y(i), border: `3px solid ${sel === L.n ? "#ee6a12" : "#1e2229"}`, boxShadow: isCur ? "0 0 0 5px rgba(238,106,18,.28)" : undefined }}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-lg"
              style={{ background: isDone ? "#256849" : "#f4be3a", color: isDone ? "#fff8e8" : "#1e2229" }}>{isDone ? "✓" : L.n}</span>
            <span className="line-clamp-2 text-sm font-semibold leading-tight">{L.title}</span>
          </button>
        );
      })}
    </nav>
  );
}
