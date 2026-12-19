import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../live/client";
import { LIVE } from "../live/config";
import * as F from "../live/features";
import { Bunting } from "../components/ui/Marks";
import { ActionButton } from "../components/ui/ActionButton";
import { useAction } from "../lib/useAction";
import { useSandbox, useWho } from "../store/sandbox";

type Tab = "units" | "progress" | "cookoff" | "digest";
const TABS: { id: Tab; label: string }[] = [{ id: "units", label: "Dadi's units" }, { id: "progress", label: "Streak and badges" }, { id: "cookoff", label: "Cook-Off" }, { id: "digest", label: "Family digest" }];
const field = "min-h-11 rounded-lg border-[3px] border-kadhai bg-paper px-3";
const Band = ({ kicker, children }: { kicker: string; children: React.ReactNode }) => (
  <header className="night-sky relative overflow-hidden text-cream">
    <Bunting className="absolute inset-x-0 top-0 h-9" />
    <div className="relative mx-auto max-w-5xl px-4 pb-9 pt-16">
      <p className="mono text-xs text-cream/75">{kicker}</p>
      <h1 className="mt-1 text-[clamp(2.6rem,7vw,5rem)] leading-none">{children}</h1>
    </div>
  </header>
);
const problem = (e: unknown) => (e instanceof ApiError ? e.message : "Could not reach the server.");
const ML: Record<string, number> = { tbsp: 15, tsp: 5, ml: 1 };
/** Volume in ml for spoon and jug units. A katori is not standard, so it gets no figure here (Review lets Dadi set hers). */
const ml = (v: number, unit: string) => (unit in ML ? Math.round(v * ML[unit] * 10) / 10 : null);
const nice = (s: string) => s.replace(/_/g, " ");

function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const reload = useCallback(() => { fn().then((d) => { setData(d); setErr(null); }).catch((e) => setErr(problem(e))); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload]);
  return { data, err, reload };
}

export function Family() {
  const [tab, setTab] = useState<Tab>("units");
  if (!LIVE) {
    return (
      <div>
        <Band kicker="PARIVAR · FAMILY">The <span className="aside text-ghee">family</span></Band>
        <div className="mx-auto max-w-3xl px-4 py-10">
          <p className="card px-5 py-4 text-lg">Dadi&rsquo;s units, streaks, badges, the Cook-Off and the weekly digest are saved by the server, so they only work when the app is connected to the API.</p>
          <p className="mt-4 text-kadhai-soft">Run the local API (see the README, &ldquo;Run the real API on your laptop&rdquo;) or open the deployed site. The Judge Demo sandbox does not fake them.</p>
        </div>
      </div>
    );
  }
  return (
    <div>
      <Band kicker="PARIVAR · DADI'S WINTER KITCHEN">The <span className="aside text-ghee">family</span></Band>
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div role="tablist" aria-label="Family" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`min-h-11 rounded-full border-[3px] border-kadhai px-4 font-semibold ${tab === t.id ? "bg-gajar text-[#22112f] shadow-[3px_3px_0_0_#22112f]" : "bg-paper text-kadhai hover:bg-gajar/30"}`}>{t.label}</button>
          ))}
        </div>
        <div className="mt-6">
          {tab === "units" && <Units />}
          {tab === "progress" && <Progress />}
          {tab === "cookoff" && <CookOff />}
          {tab === "digest" && <Digest />}
        </div>
      </div>
    </div>
  );
}

// ---- Dadi Units ------------------------------------------------------------------------------------------------------
function Units() {
  const who = useWho();
  const { data, err, reload } = useLoad(F.calibration);
  const dict = useLoad(F.dictionary);
  const [phrase, setPhrase] = useState("");
  const [ing, setIng] = useState("");
  const [val, setVal] = useState("");
  const [unit, setUnit] = useState("tbsp");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const keeper = who.role === "KEEPER";

  // One save at a time. Pressing Enter in a field submits the form without touching the button, so the guard lives here.
  const { pending, busy, run } = useAction();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    return run("save", async () => {
      setMsg(null);
      try {
        const r = await F.addCalibration({ phrase, ingredient: ing, value: Number(val), unit });
        setMsg({ ok: true, text: `${r.note}${r.xpGranted ? ` +${r.xpGranted} XP` : ""}` });
        setVal(""); reload(); dict.reload();
      } catch (x) { setMsg({ ok: false, text: problem(x) }); }
    });
  };

  return (
    <section aria-labelledby="u">
      <h2 id="u" className="text-2xl">What does Dadi&rsquo;s word really mean?</h2>
      <p className="mt-2 max-w-[62ch]">Dadi pours what she means by a word (a mutthi of atta, a chutki of salt), measures it with real spoons, and types the real amount. Every measurement is kept, so the dictionary shows an average and how much it varies. <strong>No AI supplies these numbers.</strong></p>
      {err && <p role="alert" className="mt-3 text-halwa">{err}</p>}
      {keeper ? (
        <form onSubmit={submit} className="mt-5 grid max-w-xl gap-3 card p-5">
          <label className="grid gap-1"><span className="font-semibold">Her word</span>
            <input className={field} list="words" value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="mutthi" maxLength={40} required />
            <datalist id="words">{data?.suggested.map((w) => <option key={w} value={w} />)}</datalist></label>
          <label className="grid gap-1"><span className="font-semibold">For which ingredient (optional)</span>
            <input className={field} value={ing} onChange={(e) => setIng(e.target.value)} placeholder="atta" maxLength={40} /></label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1"><span className="font-semibold">Measured amount</span>
              <input className={`${field} w-32`} inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder="3.5" required /></label>
            <label className="grid gap-1"><span className="font-semibold">Unit</span>
              <select className={field} value={unit} onChange={(e) => setUnit(e.target.value)}>{(data?.units ?? ["tsp", "tbsp", "ml"]).map((u) => <option key={u}>{u}</option>)}</select></label>
            <ActionButton className="btn btn-gajar" type="submit" pending={pending === "save"} busy={busy} pendingLabel="Saving...">Save this measurement</ActionButton>
          </div>
          <p className="text-sm text-kadhai-soft">{data ? `${data.paidRoundsLeftToday} paid rounds left today, +${data.xpPerRound} XP each. Saving more still counts in the dictionary.` : ""}</p>
          {msg && <p role={msg.ok ? "status" : "alert"} className={`font-semibold ${msg.ok ? "text-pudina" : "text-halwa"}`}>{msg.text}</p>}
        </form>
      ) : <p className="mt-4 rounded-[14px] border-[3px] border-dashed border-gajar bg-paper p-4">Only Dadi measures her own units. You can read the dictionary below.</p>}

      <h3 className="mt-8 text-xl">Measured with real spoons</h3>
      <EntryList entries={dict.data?.calibrated ?? []} empty="Nothing measured yet." />
      <h3 className="mt-8 text-xl">Sealed by Dadi in Thoda Sa? games</h3>
      <EntryList entries={dict.data?.entries ?? []} empty="No amounts sealed yet." />
    </section>
  );
}

function EntryList({ entries, empty }: { entries: F.UnitEntry[]; empty: string }) {
  if (!entries.length) return <p className="mt-2 text-kadhai-soft">{empty}</p>;
  return (
    <ul className="mt-3 grid gap-2">
      {entries.map((e) => (
        <li key={e.key} className="card !shadow-[3px_3px_0_0_#22112f] px-4 py-3">
          <strong>{nice(e.cueId)}</strong>{e.ingredient ? <> of {e.ingredient}</> : null} is about <strong>{e.mean} {e.unit}</strong>
          {e.spread > 0 ? <> (plus or minus {e.spread})</> : null}{ml(e.mean, e.unit) !== null ? <>, {ml(e.mean, e.unit)} ml</> : null}.
          <span className="text-kadhai-soft"> {e.samples} {e.samples === 1 ? "sample" : "samples"}.</span>
        </li>
      ))}
    </ul>
  );
}

// ---- streak, badges, Sardi Pass, festival packs ----------------------------------------------------------------------
function Progress() {
  const who = useWho();
  const s = useSandbox();
  const st = useLoad(F.streak);
  const b = useLoad(F.badges);
  const fest = useLoad(F.festival);
  const [msg, setMsg] = useState<string | null>(null);
  const qid = s.live?.activeQuestId ?? "";

  const { busy, run } = useAction();
  const tag = (pack: string) => run("tag", async () => {
    setMsg(null);
    try { await F.tagPack(qid, pack); setMsg(pack ? `Tagged ${pack}. Finishing it during the festival earns the badge.` : "Tag removed."); }
    catch (e) { setMsg(problem(e)); }
  });

  return (
    <section aria-labelledby="p">
      <h2 id="p" className="text-2xl">Your winter</h2>
      {st.err && <p role="alert" className="mt-2 text-halwa">{st.err}</p>}
      {st.data && (
        <div className="mt-4 card p-5">
          <p className="font-display text-6xl tabular-nums text-mitti">{st.data.current}<span className="ml-2 font-sans text-lg text-kadhai-soft">day streak</span></p>
          <p className="mt-1">Best {st.data.best}. {st.data.cookedToday ? "You cooked today." : "Not cooked yet today."}{" "}
            Kambal Freeze: {st.data.freezeAvailable ? "ready (one missed day a week is forgiven)" : "used this week"}.</p>
          {st.data.nudge && <p className="mt-2 rounded-lg border-2 border-gajar bg-gajar/20 px-3 py-2">{st.data.nudge.en}<br /><span lang="hi">{st.data.nudge.hi}</span></p>}
        </div>
      )}

      {b.data && (
        <>
          <h3 className="mt-8 text-xl">Sardi Pass, tier {b.data.sardiPass.tier} of 3</h3>
          <ol className="mt-3 grid gap-2 sm:grid-cols-3">
            {b.data.sardiPass.tiers.map((t) => (
              <li key={t.n} className={`card !shadow-[3px_3px_0_0_#22112f] p-3 ${b.data!.sardiPass.tier >= t.n ? "!border-pudina bg-pudina/15" : ""}`}>
                <strong>{t.name}</strong> <span className="text-sm text-kadhai-soft">at {t.xp} XP</span><br />{t.reward}{b.data!.sardiPass.tier >= t.n ? " (unlocked)" : ""}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-sm text-kadhai-soft">{b.data.sardiPass.next ? `${b.data.sardiPass.next.xp - b.data.sardiPass.xp} XP to the next tier.` : "Every tier unlocked."} Frames and voice packs are cosmetic.</p>

          <h3 className="mt-8 text-xl">Badges ({b.data.earned} of {b.data.badges.length})</h3>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {b.data.badges.map((x) => (
              <li key={x.id} className={`card !shadow-[3px_3px_0_0_#22112f] px-4 py-3 ${x.earned ? "!border-pudina bg-pudina/15" : "border-dashed opacity-80"}`}>
                <strong>{x.name}</strong> {x.earned ? <span className="text-pudina">earned</span> : <span className="text-kadhai-soft">{x.have} of {x.need}</span>}
                <br /><span className="text-sm text-kadhai-soft">{x.how}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="mt-8 text-xl">Festival packs</h3>
      {fest.data && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-3">
          {fest.data.packs.map((p) => (
            <li key={p.id} className="card !shadow-[3px_3px_0_0_#22112f] p-3">
              <strong>{p.name}</strong> <span lang="hi">{p.nameHi}</span> {p.active ? <span className="rounded bg-gajar px-2 text-sm">on now</span> : null}
              <br /><span className="text-sm text-kadhai-soft">{p.window}. Ideas: {p.ideas.join(", ")}.</span>
            </li>
          ))}
        </ul>
      )}
      {who.role === "KEEPER" && qid && fest.data && (
        <label className="mt-4 flex flex-wrap items-center gap-3">
          <span className="font-semibold">Tag this quest with a pack</span>
          <select className={field} defaultValue="" disabled={busy} aria-busy={busy || undefined} onChange={(e) => void tag(e.target.value)}>
            <option value="">No pack</option>
            {fest.data.packs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {msg && <p role="status" className="mt-2 font-semibold">{msg}</p>}
      <p className="mt-6 max-w-[62ch] text-sm text-kadhai-soft">There is no cross-family league. Boards stay inside one family so children are never ranked in public.</p>
    </section>
  );
}

// ---- Cook-Off --------------------------------------------------------------------------------------------------------
function CookOff() {
  const who = useWho();
  const s = useSandbox();
  const qid = s.live?.activeQuestId ?? "";
  const list = useLoad(F.cookoffs);
  const [open, setOpen] = useState<string | null>(null);
  const [cooks, setCooks] = useState<F.MemberDto[]>([]);
  const [pick, setPick] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const keeper = who.role === "KEEPER";
  useEffect(() => { if (keeper) F.members().then((m) => setCooks(m.members.filter((x) => x.role === "LEARNER"))).catch(() => setCooks([])); }, [keeper]);

  const { pending, busy, run } = useAction();
  const create = () => run("create", async () => {
    setMsg(null);
    try { const r = await F.createCookoff(qid, pick); setMsg({ ok: true, text: "Cook-off started. Everyone cooks the recipe now." }); setPick([]); list.reload(); setOpen(r.id); }
    catch (e) { setMsg({ ok: false, text: problem(e) }); }
  });

  return (
    <section aria-labelledby="c">
      <h2 id="c" className="text-2xl">Cousin Cook-Off</h2>
      <p className="mt-2 max-w-[62ch]">Two to six cousins cook the same recipe. The server records who finished first, and Dadi judges by taste. The winner earns 200 XP and Dadi can give each finished cook a Shabaash stamp (+50).</p>
      {keeper && (
        <div className="mt-5 card p-5">
          <p className="font-semibold">Start a cook-off for {s.quest.title || "this quest"}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            {cooks.map((m) => (
              <label key={m.sub} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-[3px] border-kadhai bg-paper px-4 font-semibold accent-[#22112f] has-[:checked]:bg-gajar has-[:checked]:text-[#22112f]"><input type="checkbox" className="h-5 w-5" checked={pick.includes(m.sub)} onChange={(e) => setPick(e.target.checked ? [...pick, m.sub] : pick.filter((x) => x !== m.sub))} />{m.name || m.sub}</label>
            ))}
          </div>
          <ActionButton className="btn btn-gajar mt-3" pending={pending === "create"} busy={busy} pendingLabel="Starting the cook-off..." disabled={pick.length < 2 || pick.length > 6 || !qid || s.quest.status !== "published"} onClick={() => void create()}>Start cook-off</ActionButton>
          {s.quest.status !== "published" && <p className="mt-2 text-sm text-kadhai-soft">Dadi has to publish the quest first (Review page).</p>}
          {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-2 font-semibold ${msg.ok ? "text-pudina" : "text-halwa"}`}>{msg.text}</p>}
        </div>
      )}
      {list.err && <p role="alert" className="mt-3 text-halwa">{list.err}</p>}
      <ul className="mt-5 grid gap-2">
        {(list.data?.cookoffs ?? []).map((c) => (
          <li key={c.id}><button className="card !shadow-[3px_3px_0_0_#22112f] min-h-11 w-full px-4 py-3 text-left" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
            {c.entrants} cooks, {c.status === "OPEN" ? "racing" : "judged"}, {new Date(c.createdAt).toLocaleString()}</button>
            {open === c.id && <Race id={c.id} keeper={keeper} onJudged={list.reload} />}</li>
        ))}
        {list.data && !list.data.cookoffs.length && <li className="text-kadhai-soft">No cook-offs yet.</li>}
      </ul>
    </section>
  );
}

function Race({ id, keeper, onJudged }: { id: string; keeper: boolean; onJudged: () => void }) {
  const { data, err, reload } = useLoad(() => F.cookoff(id), [id]);
  const [winner, setWinner] = useState("");
  const [stamps, setStamps] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const { pending, busy, run } = useAction();
  useEffect(() => { const t = window.setInterval(reload, 5000); return () => window.clearInterval(t); }, [reload]);
  if (err) return <p role="alert" className="mt-2 text-halwa">{err}</p>;
  if (!data) return <p className="mt-2">Loading...</p>;
  const finished = data.entrants.filter((e) => e.finished);
  const judge = () => run("judge", async () => {
    setMsg(null);
    try { await F.judgeCookoff(id, winner, stamps); setMsg("Judged. XP granted."); reload(); onJudged(); }
    catch (e) { setMsg(problem(e)); }
  });
  const mm = (sec?: number) => (sec === undefined ? "" : `${Math.floor(sec / 60)}m ${sec % 60}s`);
  return (
    <div className="mt-2 rounded-[14px] border-[3px] border-dashed border-gajar bg-paper p-4">
      <table className="w-full text-left">
        <thead><tr><th className="py-1">Cook</th><th>Progress</th><th>Finished</th></tr></thead>
        <tbody>
          {data.entrants.map((e) => (
            <tr key={e.sub} className="border-t border-kadhai/30">
              <td className="py-2">{e.place ? `#${e.place} ` : ""}{e.name}{data.winner === e.sub ? " (winner)" : ""}{data.stamped.includes(e.sub) ? " (Shabaash)" : ""}</td>
              <td>{e.levelsDone} of {e.levelsTotal}</td><td>{e.finished ? mm(e.seconds) : "cooking"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-kadhai-soft">{data.note}</p>
      {keeper && data.status === "OPEN" && (
        <div className="mt-3 grid gap-2">
          <label className="flex flex-wrap items-center gap-2"><span className="font-semibold">Winner</span>
            <select className={field} value={winner} onChange={(e) => setWinner(e.target.value)}>
              <option value="">Choose...</option>{finished.map((e) => <option key={e.sub} value={e.sub}>{e.name}</option>)}</select></label>
          <div className="flex flex-wrap gap-3"><span className="font-semibold">Shabaash stamp</span>
            {finished.map((e) => <label key={e.sub} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-[3px] border-kadhai bg-paper px-4 font-semibold accent-[#22112f] has-[:checked]:bg-gajar has-[:checked]:text-[#22112f]"><input type="checkbox" className="h-5 w-5" checked={stamps.includes(e.sub)} onChange={(x) => setStamps(x.target.checked ? [...stamps, e.sub] : stamps.filter((y) => y !== e.sub))} />{e.name}</label>)}</div>
          <ActionButton className="btn btn-gajar w-fit" pending={pending === "judge"} busy={busy} pendingLabel="Judging..." disabled={!winner} onClick={() => void judge()}>Judge</ActionButton>
        </div>
      )}
      {msg && <p role="status" className="mt-2 font-semibold">{msg}</p>}
    </div>
  );
}

// ---- digest ----------------------------------------------------------------------------------------------------------
function Digest() {
  const who = useWho();
  const { data, err } = useLoad(F.digest);
  const [msg, setMsg] = useState<string | null>(null);
  const { pending, busy, run } = useAction();
  const send = () => run("send", async () => {
    setMsg(null);
    try { await F.sendDigest(); setMsg("Sent to everyone who subscribed."); }
    catch (e) { setMsg(problem(e)); }
  });
  if (who.role !== "KEEPER" && who.role !== "FAMILY_ADMIN") return <p className="rounded-[14px] border-[3px] border-dashed border-gajar bg-paper p-4">The weekly digest is for Dadi and the family admin.</p>;
  return (
    <section aria-labelledby="d">
      <h2 id="d" className="text-2xl">This week in the kitchen</h2>
      {err && <p role="alert" className="mt-2 text-halwa">{err}</p>}
      {data && (
        <div className="mt-4 card p-5">
          <p className="font-semibold">{data.subject}</p>
          <p className="mt-2 whitespace-pre-line">{data.en}</p>
          <p className="mt-2 whitespace-pre-line" lang="hi">{data.hi}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="btn btn-ghost" onClick={() => { void navigator.clipboard?.writeText(`${data.en}\n\n${data.hi}`); setMsg("Copied. Paste it into WhatsApp."); }}>Copy for WhatsApp</button>
            <ActionButton className="btn btn-gajar" pending={pending === "send"} busy={busy} pendingLabel="Sending..." disabled={!data.canSend} onClick={() => void send()}>Send by email</ActionButton>
          </div>
          {!data.canSend && <p className="mt-2 text-sm text-kadhai-soft">Email is switched off in this deployment. Copying works.</p>}
          {msg && <p role="status" className="mt-2 font-semibold">{msg}</p>}
        </div>
      )}
      <p className="mt-4 max-w-[62ch] text-sm text-kadhai-soft">Written by plain code from this family&rsquo;s own records. It has no links or photos, and goes only to people who subscribed to the family topic themselves.</p>
    </section>
  );
}
