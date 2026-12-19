import { useEffect, useRef, useState } from "react";
import { canSpeak, speak } from "../lib/speech";
import { narrate } from "../lib/narrate";
import { ApiError } from "../live/client";
import { VERDICTS, members, sendVerdict, verdictAudio, verdictFeed, type MemberDto, type VerdictDto } from "../live/features";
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

/** Rasoi Live: Dadi taps one of three verdicts and the cook sees and hears it. Fixed words only: nothing typed ever reaches the cook. */
export function RasoiLive({ questId }: { questId: string }) {
  const who = useWho();
  return (
    <section aria-labelledby="rl" className="mt-8 rounded-xl border-2 border-kadhai bg-paper p-5">
      <h2 id="rl" className="text-2xl">Rasoi Live</h2>
      {who.role === "KEEPER" ? <Guide questId={questId} /> : <Hear questId={questId} />}
    </section>
  );
}

function Guide({ questId }: { questId: string }) {
  const [cooks, setCooks] = useState<MemberDto[]>([]);
  const [cook, setCook] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // One verdict at a time. Sending one is a round trip, and a second tap meanwhile would send the cook two.
  const { pending, busy, run } = useAction();
  useEffect(() => { members().then((m) => { const l = m.members.filter((x) => x.role === "LEARNER"); setCooks(l); setCook((c) => c || l[0]?.sub || ""); }).catch(() => setCooks([])); }, []);

  const tap = (code: (typeof VERDICTS)[number]["code"]) => run(code, async () => {
    setMsg(null);
    try { await sendVerdict(questId, cook, code); setMsg({ ok: true, text: "Sent. They can see and hear it now." }); }
    catch (e) { setMsg({ ok: false, text: problem(e) }); }
  });

  return (
    <>
      <p className="mt-2 max-w-[60ch] text-kadhai-soft">Guide a cook who is in the middle of this recipe. They must have started it. These three phrases are the only things you can send.</p>
      <label className="mt-4 flex flex-wrap items-center gap-3">
        <span className="font-semibold">Who is cooking?</span>
        <select value={cook} onChange={(e) => setCook(e.target.value)} className="min-h-11 rounded-lg border-2 border-kadhai bg-paper px-3">
          {cooks.map((m) => <option key={m.sub} value={m.sub}>{m.name || m.sub}</option>)}
        </select>
      </label>
      <div className="mt-4 flex flex-wrap gap-3">
        {VERDICTS.map((v) => (
          <ActionButton key={v.code} disabled={!cook} pending={pending === v.code} busy={busy} pendingLabel="Sending..." onClick={() => void tap(v.code)} className="btn btn-gajar !min-h-14 flex-col !gap-0 !px-5">
            <span className="font-display text-xl">{v.hi}</span><span className="text-sm">{v.en}</span>
          </ActionButton>
        ))}
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className="mt-3 font-semibold" style={{ color: msg.ok ? "#256849" : "#a1271d" }}>{msg.text}</p>}
    </>
  );
}

function Hear({ questId }: { questId: string }) {
  const [latest, setLatest] = useState<VerdictDto | null>(null);
  const [how, setHow] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const since = useRef<string | undefined>(undefined);
  const first = useRef(true);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await verdictFeed(questId, since.current);
        if (!alive) return;
        setErr(null);
        const last = r.verdicts[r.verdicts.length - 1];
        if (last) {
          since.current = last.at;
          setLatest(last);
          // Old verdicts from before this page opened are shown but not spoken.
          if (!first.current || Date.now() - Date.parse(last.at) < 60_000) void say(questId, last).then((s) => alive && setHow(s.label));
        }
        first.current = false;
      } catch (e) { if (alive) setErr(problem(e)); }
    };
    void tick();
    const t = window.setInterval(() => void tick(), 3000);
    return () => { alive = false; window.clearInterval(t); };
  }, [questId]);

  return (
    <div aria-live="polite" className="mt-3">
      {latest ? (
        <div className="rounded-lg border-2 border-gajar bg-kohra/5 p-4">
          <p className="font-display text-4xl">{latest.hi}</p>
          <p className="text-lg">{latest.en}</p>
          <p className="mt-1 text-sm text-kadhai-soft">From {latest.byName || "Dadi"}{how ? `. Voice: ${how}` : ""}</p>
          <button className="btn btn-ghost mt-3 !min-h-10" onClick={() => void say(questId, latest).then((s) => setHow(s.label))}>Hear it again</button>
        </div>
      ) : <p className="text-kadhai-soft">Nothing yet. If Dadi is watching, her verdicts appear here and are read aloud.</p>}
      {err && <p role="alert" className="mt-2 text-sm text-halwa">{err}</p>}
    </div>
  );
}
