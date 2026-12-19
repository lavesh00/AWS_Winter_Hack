import { useCallback, useEffect, useRef, useState } from "react";
import { SUGGESTED, ago, delivery, isFresh, pace } from "../engine/live";
import { canSpeak, speak } from "../lib/speech";
import { narrate } from "../lib/narrate";
import { buzz, sfx } from "../lib/sfx";
import { ApiError } from "../live/client";
import { ANSWER_MAX, ANSWER_STARTERS, DOUBT_MAX, QUESTION_STARTERS, STATUSES, VERDICTS, answerDoubt, askDoubt, doubtList, type DoubtDto, ackVerdict, kitchenBoard, sendStatus, sendVerdict, verdictAudio, verdictFeed, type BoardCook, type StatusCode, type VerdictCode, type VerdictDto } from "../live/features";
import { useWho } from "../store/sandbox";
import { useAction } from "../lib/useAction";
import { ActionButton } from "./ui/ActionButton";

const say = (questId: string, v: VerdictDto) =>
  narrate({
    polly: () => verdictAudio(questId, v.code),
    play: (url) => new Audio(url).play(),
    browser: canSpeak() ? () => speak(v.hi, "hi-IN") : null,
  });

const problem = (e: unknown) => (e instanceof ApiError ? e.message : "Could not reach the server.");
const WORD = Object.fromEntries(VERDICTS.map((v) => [v.code, v])) as Record<VerdictCode, (typeof VERDICTS)[number]>;
const TONE = { good: "#256849", do: "#ee6a12", care: "#a1271d" } as const;

/** Runs `fn` now and then every `ms` while the tab is on screen, and again the moment it comes back. A hidden tab asks for nothing. */
function usePoll(fn: () => Promise<void>, ms: number, key: string) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let timer: number | undefined;
    const run = () => { if (!document.hidden) void ref.current(); };
    const start = () => { window.clearInterval(timer); run(); timer = window.setInterval(run, ms); };
    const vis = () => (document.hidden ? window.clearInterval(timer) : start());
    start();
    document.addEventListener("visibilitychange", vis);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", vis); };
  }, [ms, key]);
}

function useTick(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), ms); return () => window.clearInterval(t); }, [ms]);
  return now;
}

/**
 * Rasoi Live. Dadi sees who is cooking, where they are against her own timing, and taps one of six fixed phrases; the cook sees it
 * at the top of the screen, hears it, and taps "Got it" so Dadi knows it landed. Fixed words only: nothing typed ever reaches a cook.
 */
export function RasoiLive({ questId }: { questId: string }) {
  const who = useWho();
  return (
    <section aria-labelledby="rl" className="mt-8 rounded-xl border-2 border-kadhai bg-paper p-5">
      <h2 id="rl" className="text-2xl">Rasoi Live</h2>
      {who.role === "KEEPER" ? <Guide questId={questId} /> : <Hear questId={questId} />}
    </section>
  );
}

// ---------- Dadi's side ----------------------------------------------------------------------------------------------------

function Guide({ questId }: { questId: string }) {
  const [cooks, setCooks] = useState<BoardCook[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const seenAlert = useRef<Set<string>>(new Set());
  const [sent, setSent] = useState<Record<string, { code: VerdictCode; until: number }>>({});
  const [msg, setMsg] = useState<Record<string, { ok: boolean; text: string }>>({});
  const now = useTick();

  const load = useCallback(async () => {
    try {
      // Cooks who need Dadi come first, then the longest on their step. A new "needs you" report gets a sound once.
      const list = (await kitchenBoard(questId)).cooks.slice().sort((a, b) =>
        Number(!!b.status?.needsDadi) - Number(!!a.status?.needsDadi) || (b.secondsOnStep ?? 0) - (a.secondsOnStep ?? 0));
      for (const c of list) {
        const k = c.status ? `${c.sub}|${c.status.at}` : "";
        if (c.status?.needsDadi && !seenAlert.current.has(k)) { seenAlert.current.add(k); sfx.oops(); buzz([60, 40, 60]); }
      }
      setCooks(list); setErr(null);
    } catch (e) { setErr(problem(e)); }
  }, [questId]);
  usePoll(load, 4000, questId);

  const tap = async (cook: BoardCook, code: VerdictCode) => {
    setSent((s) => ({ ...s, [cook.sub]: { code, until: Date.now() + 4000 } }));   // one word at a time: the buttons rest for a few seconds
    try {
      await sendVerdict(questId, cook.sub, code);
      setMsg((m) => ({ ...m, [cook.sub]: { ok: true, text: `Sent: ${WORD[code].en}` } }));
      void load();
    } catch (e) {
      setSent((s) => { const n = { ...s }; delete n[cook.sub]; return n; });
      setMsg((m) => ({ ...m, [cook.sub]: { ok: false, text: problem(e) } }));
    }
  };

  return (
    <>
      <p className="mt-2 max-w-[62ch] text-kadhai-soft">
        Everyone cooking this recipe right now: where they are against the time you took, and what they tell you they see in the pan. Anyone
        who needs you goes to the top. Tap a phrase to send it; it appears on their screen, is read aloud, and you see when they have seen it.
        An orange ring is only a suggestion. These six phrases are the only words that can be sent.
      </p>
      <Questions questId={questId} />
      {err && <p role="alert" className="mt-3 text-halwa">{err}</p>}
      {cooks === null && !err && <p className="mt-4 text-kadhai-soft">Looking at the kitchen...</p>}
      {cooks?.length === 0 && (
        <p className="mt-4 rounded-lg border-2 border-dashed border-kadhai p-4">
          Nobody is cooking this recipe yet. When a family member opens Cook and starts or finishes a step, they appear here.
        </p>
      )}
      <ul className="m-0 mt-4 grid list-none gap-4 p-0 md:grid-cols-2">
        {(cooks ?? []).map((c) => {
          const p = pace(c.secondsOnStep, c.timerSec);
          const rest = sent[c.sub] && sent[c.sub].until > now;
          const last = c.last;
          return (
            <li key={c.sub} className="rounded-xl border-2 bg-paper p-4" style={{ borderColor: c.status?.needsDadi ? "#a1271d" : "#1e2229" }}>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-xl">{c.name || "A family member"}</h3>
                <span className="text-sm tabular-nums text-kadhai-soft">{c.finished ? "finished" : `step ${c.step || c.total} of ${c.total}`}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-kohra-deep" aria-hidden="true">
                <div className="h-full rounded-full bg-pudina transition-[width] duration-500" style={{ width: `${c.total ? (c.done / c.total) * 100 : 0}%` }} />
              </div>
              {c.finished ? (
                <p className="mt-3 text-sm">Finished the recipe. Nothing more to send.</p>
              ) : (
                <>
                  {c.stepText && <p className="mt-3 text-sm"><strong>Now:</strong> {c.stepText}</p>}
                  <p className="mt-1 text-sm" style={{ color: p.id === "slow" ? "#a1271d" : undefined }}>
                    {c.name || "They"} {p.words}.
                  </p>
                  {c.status ? (
                    <p className="mt-2 rounded-lg px-3 py-2 text-sm" style={{ background: c.status.needsDadi ? "#fbe3df" : "#e4f1ea" }} role={c.status.needsDadi ? "alert" : "status"}>
                      <strong>{c.name || "They"} says:</strong> {c.status.en} <span lang="hi">({c.status.hi})</span> <span className="text-kadhai-soft">{ago(c.status.at, now)}</span>
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-kadhai-soft">{c.name || "They"} has not said what they see on this step.</p>
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {VERDICTS.map((v) => (
                      <button key={v.code} disabled={!!rest} onClick={() => void tap(c, v.code)}
                        className="min-h-14 rounded-lg border-2 border-kadhai bg-paper px-2 py-1 text-center transition-transform active:scale-95 disabled:opacity-50"
                        aria-label={`${v.en}${c.status && SUGGESTED[c.status.code]?.includes(v.code) ? " (suggested)" : ""}`}
                        style={{ borderLeftWidth: 6, borderLeftColor: TONE[v.tone], boxShadow: c.status && SUGGESTED[c.status.code]?.includes(v.code) ? "0 0 0 3px #ee6a12" : undefined }}>
                        <span className="block font-display text-lg leading-tight">{v.hi}</span>
                        <span className="block text-xs">{v.en}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {last && (
                <p className="mt-3 text-sm" aria-live="polite">
                  <strong>Your last word:</strong> {WORD[last.code]?.en ?? last.code} ({ago(last.at, now)}).{" "}
                  <span style={{ color: last.ackedAt ? "#256849" : "#6b6b6b" }}>{last.ackedAt ? "\u2713 " : ""}{delivery(last, now)}.</span>
                </p>
              )}
              {msg[c.sub] && !msg[c.sub].ok && <p role="alert" className="mt-2 text-sm text-halwa">{msg[c.sub].text}</p>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Dadi's inbox: what the cooks asked, unanswered first. She replies in her own words; quick starters fill the box. */
function Questions({ questId }: { questId: string }) {
  const [list, setList] = useState<DoubtDto[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const now = useTick();
  const load = useCallback(async () => {
    try {
      const d = (await doubtList(questId)).doubts;
      const open = d.filter((x) => !x.answer).map((x) => x.id);
      if (seen.current && open.some((id) => !seen.current!.has(id))) { sfx.good(); buzz([60, 30, 60]); }
      seen.current = new Set(open);
      setList(d); setErr(null);
    } catch (e) { setErr(problem(e)); }
  }, [questId]);
  usePoll(load, 4000, questId + "q");
  const open = list.filter((d) => !d.answer);
  const answered = list.filter((d) => d.answer).slice(-3).reverse();
  // One answer at a time: Enter in the box and the button both come through here, so a double Enter cannot send it twice.
  const { pending, busy, run } = useAction();
  const reply = (d: DoubtDto) => {
    const text = (draft[d.id] ?? "").trim();
    if (text.length < 2) return Promise.resolve();
    return run(`answer:${d.id}`, async () => {
      setErr(null);
      try { await answerDoubt(questId, d.id, text); setDraft((x) => ({ ...x, [d.id]: "" })); void load(); } catch (e) { setErr(problem(e)); }
    });
  };
  return (
    <div className="mt-4 rounded-xl border-2 border-kadhai bg-paper p-4" style={{ borderColor: open.length ? "#ee6a12" : undefined }}>
      <h3 className="text-xl">Questions for you {open.length > 0 && <span className="chip ml-2" style={{ color: "#ee6a12" }}>{open.length} waiting</span>}</h3>
      {open.length === 0 && <p className="mt-1 text-sm text-kadhai-soft">No questions right now. A cook can ask from their Cook screen; you answer here, in your own words.</p>}
      <ul className="m-0 mt-3 list-none space-y-3 p-0">
        {open.map((d) => (
          <li key={d.id} className="rounded-lg bg-kohra/5 p-3">
            <p><strong>{d.cookName || "A cook"}</strong>{d.levelN ? ` (step ${d.levelN})` : ""} <span className="text-xs text-kadhai-soft">{ago(d.at, now)}</span></p>
            <p className="text-lg">&ldquo;{d.text}&rdquo;</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ANSWER_STARTERS.map((a) => <button key={a} className="chip bg-paper" onClick={() => setDraft((x) => ({ ...x, [d.id]: a }))}>{a}</button>)}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <input aria-label={`Your answer to ${d.cookName || "the cook"}`} className="min-h-11 flex-1 rounded-lg border-2 border-kadhai bg-paper px-3" maxLength={ANSWER_MAX}
                value={draft[d.id] ?? ""} onChange={(e) => setDraft((x) => ({ ...x, [d.id]: e.target.value }))} placeholder="Your answer..."
                onKeyDown={(e) => { if (e.key === "Enter") void reply(d); }} />
              <ActionButton className="btn btn-gajar !min-h-11" pending={pending === `answer:${d.id}`} busy={busy} pendingLabel="Sending..." disabled={(draft[d.id] ?? "").trim().length < 2} onClick={() => void reply(d)}>Send answer</ActionButton>
            </div>
          </li>
        ))}
      </ul>
      {answered.length > 0 && (
        <p className="mt-3 text-xs text-kadhai-soft">Answered lately: {answered.map((d) => `${d.cookName || "cook"}: "${d.text}"`).join(" | ")}</p>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-halwa">{err}</p>}
    </div>
  );
}

// ---------- the cook's side ------------------------------------------------------------------------------------------------

function Hear({ questId }: { questId: string }) {
  const [list, setList] = useState<VerdictDto[]>([]);
  const [how, setHow] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const spoken = useRef<Set<string>>(new Set());
  const now = useTick();

  const load = useCallback(async () => {
    try {
      const r = await verdictFeed(questId);
      setErr(null);
      setList(r.verdicts);
      // A word is spoken and buzzed once, and only if it is fresh: opening the page must not replay what Dadi said ten minutes ago.
      for (const v of r.verdicts) {
        if (spoken.current.has(v.id)) continue;
        spoken.current.add(v.id);
        if (!isFresh(v.at, Date.now())) continue;
        (WORD[v.code]?.tone === "good" ? sfx.perfect : sfx.good)();
        buzz([90, 50, 90]);
        void say(questId, v).then((s) => setHow(s.label));
      }
    } catch (e) { setErr(problem(e)); }
  }, [questId]);
  usePoll(load, 3000, questId);

  const latest = list[list.length - 1];
  const waiting = latest && !latest.ackedAt && isFresh(latest.at, now) ? latest : null;
  const [mine, setMine] = useState<{ code: StatusCode; at: string } | null>(null);
  const [saying, setSaying] = useState(false);
  const tell = async (code: StatusCode) => {
    setSaying(true);
    try { const r = await sendStatus(questId, code); setMine({ code, at: r.at }); sfx.tap(); setErr(null); }
    catch (e) { setErr(problem(e)); }
    finally { setSaying(false); }
  };
  const [doubts, setDoubts] = useState<DoubtDto[]>([]);
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const answeredSeen = useRef<Set<string> | null>(null);
  const loadDoubts = useCallback(async () => {
    try {
      const d = (await doubtList(questId)).doubts;
      const nowAnswered = d.filter((x) => x.answer).map((x) => x.id);
      if (answeredSeen.current && nowAnswered.some((id) => !answeredSeen.current!.has(id))) { sfx.perfect(); buzz([90, 50, 90]); }
      answeredSeen.current = new Set(nowAnswered);
      setDoubts(d);
    } catch { /* the status and verdict lines already show connection problems */ }
  }, [questId]);
  usePoll(loadDoubts, 4000, questId + "d");
  const ask = async () => {
    const text = q.trim();
    if (text.length < 2) return;
    setAsking(true);
    try { await askDoubt(questId, text); setQ(""); setErr(null); sfx.tap(); void loadDoubts(); } catch (e) { setErr(problem(e)); } finally { setAsking(false); }
  };
  const gotIt = async (v: VerdictDto) => {
    setList((l) => l.map((x) => (x.id === v.id ? { ...x, ackedAt: new Date().toISOString() } : x)));
    try { await ackVerdict(questId, v.id); } catch (e) { setErr(problem(e)); }
  };

  return (
    <div aria-live="polite" className="mt-3">
      {waiting && (
        <div role="alert" className="fixed inset-x-3 top-3 z-50 mx-auto max-w-xl rounded-2xl border-2 border-kadhai bg-gajar p-5 text-kohra shadow-[6px_6px_0_0_rgba(30,34,41,.35)]">
          <p className="text-sm font-semibold">{waiting.byName || "Dadi"} says{waiting.levelN ? ` (step ${waiting.levelN})` : ""}:</p>
          <p className="font-display text-5xl leading-tight" lang="hi">{waiting.hi}</p>
          <p className="text-lg">{waiting.en}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button className="btn btn-kadhai !min-h-12" onClick={() => void gotIt(waiting)}>Samajh gaya, got it</button>
            <button className="btn btn-ghost !min-h-12 !bg-paper" onClick={() => void say(questId, waiting).then((s) => setHow(s.label))}>Hear it again</button>
          </div>
        </div>
      )}
      <div className="mb-4 rounded-lg border-2 border-kadhai p-4">
        <p className="font-semibold">Tell Dadi what you see in the pan</p>
        <p className="text-sm text-kadhai-soft">One tap. She sees it on her board for this step, and the ones that need her are shown first. It is not a score.</p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {STATUSES.map((st) => (
            <button key={st.code} disabled={saying} onClick={() => void tell(st.code)} aria-pressed={mine?.code === st.code}
              className="min-h-12 rounded-lg border-2 border-kadhai px-3 py-1 text-left transition-transform active:scale-95"
              style={{ background: mine?.code === st.code ? "#ee6a12" : undefined, borderLeftWidth: 6, borderLeftColor: st.needsDadi ? "#a1271d" : "#256849" }}>
              <span className="block font-display text-lg leading-tight" lang="hi">{st.hi}</span>
              <span className="block text-xs">{st.en}</span>
            </button>
          ))}
        </div>
        {mine && <p role="status" className="mt-2 text-sm font-semibold" style={{ color: "#256849" }}>Dadi can see: {STATUSES.find((x) => x.code === mine.code)?.en} Tap another when it changes.</p>}
      </div>
      <div className="mb-4 rounded-lg border-2 border-kadhai p-4">
        <p className="font-semibold">Ask Dadi a question</p>
        <p className="text-sm text-kadhai-soft">Only Dadi sees it. She answers here in her own words when she can. Tap a starter or write your own.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {QUESTION_STARTERS.map((t) => <button key={t} className="chip bg-paper" onClick={() => setQ(t)}>{t}</button>)}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input aria-label="Your question for Dadi" className="min-h-11 flex-1 rounded-lg border-2 border-kadhai bg-paper px-3" maxLength={DOUBT_MAX} value={q}
            onChange={(e) => setQ(e.target.value)} placeholder="Type your question..." onKeyDown={(e) => { if (e.key === "Enter") void ask(); }} />
          <button className="btn btn-kadhai !min-h-11" disabled={asking || q.trim().length < 2} onClick={() => void ask()}>Ask Dadi</button>
        </div>
        {doubts.length > 0 && (
          <ul className="m-0 mt-3 list-none space-y-2 p-0">
            {[...doubts].reverse().slice(0, 4).map((d) => (
              <li key={d.id} className="rounded-lg bg-kohra/5 px-3 py-2 text-sm">
                <p><strong>You{d.levelN ? ` (step ${d.levelN})` : ""}:</strong> {d.text}</p>
                {d.answer
                  ? <p className="mt-1 rounded bg-pudina/20 px-2 py-1 text-base"><strong>Dadi:</strong> {d.answer}</p>
                  : <p className="mt-1 text-kadhai-soft">Waiting for Dadi. You can keep cooking.</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-kadhai-soft">Nothing yet. If Dadi is watching, her words appear at the top of this screen and are read aloud. Tap Got it so she knows you heard.</p>
      ) : (
        <>
          <p className="text-sm text-kadhai-soft">What Dadi has said while you cook{how ? ` (voice: ${how})` : ""}:</p>
          <ol className="m-0 mt-2 list-none space-y-2 p-0">
            {[...list].reverse().slice(0, 5).map((v) => (
              <li key={v.id} className="flex flex-wrap items-baseline gap-x-3 rounded-lg border-2 border-kadhai/40 px-3 py-2">
                <span className="font-display text-xl" lang="hi">{v.hi}</span>
                <span>{v.en}</span>
                <span className="ml-auto text-xs text-kadhai-soft">{v.levelN ? `step ${v.levelN}, ` : ""}{ago(v.at, now)}{v.ackedAt ? ", you saw it" : ""}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-kadhai-soft">Dadi compares your time on a step with the time she took in her clip. It is a guide, never a score.</p>
        </>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-halwa">{err}</p>}
    </div>
  );
}
