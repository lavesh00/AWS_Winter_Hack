import { useState } from "react";
import { AmountPicker } from "../components/AmountPicker";
import { AddChoice } from "../components/AddChoice";
import { EvidenceMoment } from "../components/EvidenceMoment";
import { LoadQuest } from "../components/LoadQuest";
import { KitchenMeasures } from "../components/KitchenMeasures";
import { Stamp } from "../components/Stamp";
import { AskDadi } from "../components/AskDadi";
import { Suggestions } from "../components/Suggestions";
import type { Level } from "../data/types";
import { agreement, amountOf, canPublish } from "../engine/quest";
import { AmountBadge, EstimateBasis } from "../components/AmountBadge";
import { describeRung } from "../engine/measures";
import { Bunting } from "../components/ui/Marks";
import { VesselGlyph, vesselFor } from "../components/ui/VesselGlyph";
import { go } from "../lib/router";
import { ActionContext, useAction } from "../lib/useAction";
import { ActionButton } from "../components/ui/ActionButton";
import { nameOf, useSandbox, useWho } from "../store/sandbox";
import { editLevelAs, publish, sealDirect, verifyAll, verifyAmount } from "../store/actions";
import { LIVE } from "../live/config";

const STATUS = {
  ready: { text: "ready", color: "var(--color-pudina)" },
  needs_review: { text: "needs review", color: "var(--color-halwa)" },
  rejected: { text: "rejected", color: "var(--color-kadhai-soft)" },
} as const;

export function Review() {
  const s = useSandbox();
  const who = useWho();
  const isKeeper = who.role === "KEEPER";
  const [msg, setMsg] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const gate = canPublish(s.quest);
  const published = s.quest.status === "published";
  const say = (r: { ok: boolean; error?: string }) => setMsg(r.ok ? null : (r as { error: string }).error);
  // One action at a time (see useAction). Each starts by clearing the last message, so an old red banner cannot outlive the click
  // that follows it, and ends by saying the server's answer. `key` names the button, so only that one shows "Working...".
  const action = useAction();
  const { pending, busy, run: flight } = action;
  const act: Act = (key, fn) => flight(key, async () => { setMsg(null); say(await fn()); });
  const btn = (key: string) => ({ pending: pending === key, busy });

  return (
    <ActionContext.Provider value={action}>
    <div>
      <header className="night-sky relative overflow-hidden text-cream">
        <Bunting className="absolute inset-x-0 top-0 h-9" />
        <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-16">
          <p className="mono text-xs text-cream/75">DADI KI MUHAR · {s.quest.andaaz.filter((a) => a.status === "sealed").length} OF {s.quest.andaaz.length} AMOUNTS SEALED</p>
          <h1 className="mt-1 text-[clamp(2.4rem,6.5vw,4.8rem)] leading-[1.02]">Review the <span className="aside text-ghee">recipe</span></h1>
          <p className="mt-4 max-w-[64ch] text-lg text-cream/90">
            {s.quest.autoPublished
              ? "The app made this recipe from the video by itself: it listened to what Dadi said, watched what her hands did, and estimated each amount. Every estimate is labelled. Dadi only has to check them."
              : "Every step shows what Dadi said and where her hands were. Dadi seals each amount before this is published, because only she knows them."}
          </p>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 pb-10 pt-8">
      <Agreement />
      <AskDadi quest={s.quest} />
      <LoadQuest current={s.quest} />
      {!isKeeper && (
        <p role="status" className="card mt-4 max-w-[64ch] px-4 py-3">
          {LIVE ? <>You are signed in as {who.name}. Only the family&rsquo;s <strong>Keeper</strong> can edit, seal or publish.</> : <>You are viewing as {who.name}. Switch to <strong>Dadi (Keeper)</strong> at the top to edit, seal or publish.</>}
        </p>
      )}
      {msg && <p role="alert" className="card mt-4 !border-halwa px-4 py-3 text-halwa">{msg}</p>}

      <ol className="m-0 mt-8 list-none space-y-5 p-0">
        {s.quest.levels.map((L) => <LevelRow key={L.n} L={L} locked={!isKeeper || published} scripted={s.quest.scripted} visualSource={s.quest.provenance.visualSource} act={act} pending={pending} busy={busy} />)}
      </ol>

      <section className="mt-12 border-t-[3px] border-kadhai pt-8" aria-labelledby="amounts">
        <h2 id="amounts" className="text-3xl">{s.quest.andaaz.some((a) => a.aiGuess) ? "Amounts: the AI estimated, Dadi checks" : "Amounts only Dadi can fill in"}</h2>
        <p className="mt-2 max-w-[60ch] text-kadhai-soft">{s.quest.andaaz.some((a) => a.aiGuess)
          ? "An estimate comes from what Dadi said, what the video shows, this family's own measurements, or a typical reading, in that order of trust. The reasons are shown. Nothing counts as Dadi's answer until she taps."
          : "The model proposed none of these. You can seal them here, or let the family guess first in a Thoda Sa? round."}</p>
        {isKeeper && s.quest.andaaz.some((a) => a.status === "ai_estimated") && (
          <ActionButton className="btn btn-gajar mt-4" {...btn("verifyAll")} pendingLabel="Confirming every estimate..." onClick={() => void act("verifyAll", verifyAll)}>Confirm every AI estimate</ActionButton>
        )}
        <KitchenMeasures />
        <ul className="m-0 mt-6 list-none space-y-6 p-0">
          {s.quest.andaaz.map((a) => {
            const am = amountOf(a);
            const sealed = am?.source === "dadi" ? am.rung : null;
            const estimated = a.status === "ai_estimated";
            const lockedPick = !isKeeper || Boolean(sealed) || (published && !estimated) || (published && !isKeeper);
            return (
              <li key={a.id} className="card grid gap-4 p-5 md:grid-cols-[1fr_1.3fr]">
                <div>
                  <p className="font-hand text-2xl leading-snug">&ldquo;{a.spokenPhrase}&rdquo;</p>
                  <p className="text-sm text-kadhai-soft">{a.ingredient ? `${a.ingredient}, step ${a.levelN}` : `step ${a.levelN}`}
                    {a.origin && a.origin !== "lexicon" ? <span className="chip ml-2">{a.origin === "suggested" ? "from a suggestion" : "added by hand"}</span> : null}</p>
                  {sealed ? (
                    <div className="mt-2 flex items-center gap-3">
                      <Stamp size={84} />
                      <GlyphFor a={a} rung={sealed} />
                      <p className="text-lg"><strong>{describeRung(sealed, s.settings)}</strong><br /><span className="text-sm text-kadhai-soft">verified by {nameOf(a.keeperSealed!.sealedBy)}</span><br /><AmountBadge a={a} /></p>
                    </div>
                  ) : am ? (
                    <div className="mt-2 flex items-start gap-3">
                      <GlyphFor a={a} rung={am.rung} dashed />
                      <div>
                        <p className="text-lg"><strong>{describeRung(am.rung, s.settings)}</strong> <AmountBadge a={a} /></p>
                        <EstimateBasis a={a} />
                      </div>
                    </div>
                  ) : <span className="chip mt-2" style={{ color: "var(--color-halwa)" }}>needs Dadi&rsquo;s seal</span>}
                </div>
                <div>
                  <AmountPicker legend={`Amount for ${a.spokenPhrase}`} ladder={a.ladder} ingredient={a.ingredient}
                    value={sealed ? sealed.id : pick[a.id] ?? am?.rung.id ?? null} onChange={(id) => setPick({ ...pick, [a.id]: id })}
                    disabled={lockedPick} />
                  {isKeeper && !sealed && (!published || estimated) && (
                    <>
                      <AddChoice andaazId={a.id} ladderSize={a.ladder.length} />
                      <div className="mt-3 flex flex-wrap gap-2">
                        {estimated && <ActionButton className="btn btn-gajar" {...btn(`yes:${a.id}`)} pendingLabel="Saving..." onClick={() => void act(`yes:${a.id}`, () => verifyAmount(a.id, null))}>Yes, that is right</ActionButton>}
                        <ActionButton className="btn btn-kadhai" {...btn(`pick:${a.id}`)} pendingLabel={estimated ? "Saving..." : "Sealing..."} disabled={!pick[a.id] || pick[a.id] === a.aiGuess?.rungId}
                          onClick={() => void act(`pick:${a.id}`, () => (estimated ? verifyAmount(a.id, pick[a.id]) : sealDirect(a.id, pick[a.id])))}>
                          {estimated ? "No, use the amount I picked" : "Seal this amount"}
                        </ActionButton>
                      </div>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <Suggestions say={say} />

      <section className="card z-20 mt-12 px-5 py-4 md:sticky md:bottom-3" aria-label="Publish">
        {published ? (
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-lg font-semibold text-pudina">{s.quest.autoPublished ? "Open for play. The app published it by itself." : "Published."} The cook-along and the arcade are open.</p>
            <button className="btn btn-gajar" onClick={() => go("arcade")}>Play the arcade</button>
            <button className="btn btn-ghost" onClick={() => go("cook")}>Start cooking</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-start gap-4">
            <ActionButton className="btn btn-gajar" {...btn("publish")} pendingLabel="Publishing..." disabled={!gate.ok || !isKeeper} onClick={() => void act("publish", publish)}>Publish quest</ActionButton>
            <div className="min-w-0 flex-1 text-sm">
              {gate.ok ? <p className="text-pudina">Everything has evidence and no amount is still waiting for a first answer from Dadi.</p> : (
                <>
                  <p className="font-semibold">Cannot publish yet:</p>
                  <ul className="m-0 mt-1 list-disc pl-5 text-kadhai-soft">
                    {gate.reasons.slice(0, 4).map((r) => <li key={r}>{r}</li>)}
                    {gate.reasons.length > 4 ? <li>and {gate.reasons.length - 4} more</li> : null}
                  </ul>
                </>
              )}
            </div>
          </div>
        )}
      </section>
      </div>
    </div>
    </ActionContext.Provider>
  );
}

/** One vessel for one amount. A dashed line is an AI estimate; a solid brass line is Dadi's word. */
function GlyphFor({ a, rung, dashed = false }: { a: { ladder: { unit: string; value: number }[] }; rung: { unit: string; value: number; label: string }; dashed?: boolean }) {
  const top = Math.max(...a.ladder.filter((r) => r.unit === rung.unit).map((r) => r.value), rung.value, 1);
  return <VesselGlyph vessel={vesselFor(rung.unit)} fill={rung.value / top} dashed={dashed} size={56} title={`${rung.label}${dashed ? ", AI estimate" : ", Dadi's measure"}`} />;
}

/** How often Dadi agreed with the AI so far. Only her taps count. */
function Agreement() {
  const s = useSandbox();
  const g = agreement(s.quest);
  if (!g.estimated) return null;
  return (
    <p role="status" className="card mt-4 max-w-[64ch] px-4 py-3">
      <strong>AI vs Dadi:</strong> {g.estimated} amounts estimated, {g.verified} checked by Dadi.{" "}
      {g.rate === null ? "Nothing to compare yet." : <>She agreed with <strong>{g.confirmed}</strong> and changed <strong>{g.corrected}</strong>, so the AI matched her <strong>{g.rate}%</strong> of the time on this recipe.</>}
    </p>
  );
}

type Act = (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => Promise<void | undefined>;

function LevelRow({ L, locked, scripted, visualSource, act, pending, busy }: { L: Level; locked: boolean; scripted: boolean; visualSource: "nova" | "template" | "manual"; act: Act; pending: string | null; busy: boolean }) {
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(L.title);
  const [text, setText] = useState(L.instruction);
  const st = STATUS[L.status];
  return (
    <li className="card grid gap-5 p-5 md:grid-cols-[3.5rem_1fr_1fr]" style={{ opacity: L.status === "rejected" ? 0.55 : 1 }}>
      <div className="grid h-12 w-12 place-items-center rounded-full border-[3px] border-kadhai font-display text-2xl leading-none text-[#22112f] shadow-[3px_3px_0_0_#22112f]" style={{ background: ["#ffb300", "#ff8fb8", "#7fd6cf", "#a8e08a"][(L.n - 1) % 4] }} aria-hidden="true">{L.n}</div>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          {edit ? (
            <input aria-label={`Title for step ${L.n}`} className="min-h-11 flex-1 rounded-lg border-2 border-kadhai bg-paper px-2 font-display text-xl" value={title} onChange={(e) => setTitle(e.target.value)} />
          ) : <h2 className="text-2xl">{L.title}</h2>}
          <span className="chip" style={{ color: st.color }}>{st.text}</span>
          {L.timerSec ? <span className="chip text-kadhai-soft">timer {L.timerSec}s from Dadi&rsquo;s step</span> : null}
        </div>
        {edit ? (
          <textarea aria-label={`Instruction for step ${L.n}`} className="mt-2 min-h-24 w-full rounded-lg border-2 border-kadhai bg-paper p-2" value={text} onChange={(e) => setText(e.target.value)} />
        ) : <p className="mt-1">{L.instruction}</p>}
        {L.checkpoint ? <p className="mt-2 text-sm"><span className="chip text-pudina">checkpoint</span> &ldquo;{L.checkpoint.text}&rdquo; becomes a {L.checkpoint.label}, never a doneness guarantee.</p> : null}
        {L.reviewReasons.length > 0 && L.status !== "rejected" && (
          <ul className="m-0 mt-2 list-disc pl-5 text-sm" style={{ color: "var(--color-halwa)" }}>{L.reviewReasons.map((r) => <li key={r}>{r}</li>)}</ul>
        )}
        {!locked && (
          <div className="mt-3 flex flex-wrap gap-2">
            {edit ? (
              <>
                {/* Close the editor only once the server has accepted the words; closing at once showed the old wording until the refresh landed. */}
                <ActionButton className="btn btn-kadhai !min-h-10" pending={pending === `edit:${L.n}`} busy={busy} pendingLabel="Saving..."
                  onClick={() => void act(`edit:${L.n}`, async () => { const r = await editLevelAs(L.n, { title, instruction: text }); if (r.ok) setEdit(false); return r; })}>Save wording</ActionButton>
                <ActionButton className="btn btn-ghost !min-h-10" busy={busy} onClick={() => { setEdit(false); setTitle(L.title); setText(L.instruction); }}>Cancel</ActionButton>
              </>
            ) : (
              <>
                <ActionButton className="btn btn-ghost !min-h-10" busy={busy} onClick={() => setEdit(true)}>Edit wording</ActionButton>
                <ActionButton className="btn btn-ghost !min-h-10" pending={pending === `reject:${L.n}`} busy={busy} pendingLabel={L.status === "rejected" ? "Restoring..." : "Rejecting..."}
                  onClick={() => void act(`reject:${L.n}`, () => editLevelAs(L.n, { rejected: L.status !== "rejected" }))}>
                  {L.status === "rejected" ? "Restore step" : "Reject step"}
                </ActionButton>
              </>
            )}
          </div>
        )}
      </div>
      <div>
        <EvidenceMoment L={L} scripted={scripted} visualSource={visualSource} label={`Step ${L.n} clip`} />
        <blockquote className="ruled m-0 mt-3 -rotate-[0.6deg] rounded-sm border-2 border-kadhai px-3 py-1 shadow-[3px_3px_0_0_#22112f]">
          <p className="note text-xl">{L.quote}</p>
          <footer className="text-xs text-kadhai-soft">transcript, original Hindi</footer>
        </blockquote>
      </div>
    </li>
  );
}
