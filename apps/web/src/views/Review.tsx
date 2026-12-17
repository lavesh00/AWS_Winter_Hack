import { measurable } from "../engine/measurable";
import { useState } from "react";
import { AmountPicker } from "../components/AmountPicker";
import { AddChoice } from "../components/AddChoice";
import { ClipSlot } from "../components/ClipSlot";
import { KitchenMeasures } from "../components/KitchenMeasures";
import { Stamp } from "../components/Stamp";
import { Suggestions } from "../components/Suggestions";
import type { Level } from "../data/types";
import { agreement, amountOf, canPublish } from "../engine/quest";
import { AmountBadge, EstimateBasis } from "../components/AmountBadge";
import { describeRung } from "../engine/measures";
import { go } from "../lib/router";
import { useSandbox, useWho } from "../store/sandbox";
import { editLevelAs, publish, sealDirect, verifyAll, verifyAmount } from "../store/actions";
import { LIVE } from "../live/config";

const STATUS = {
  ready: { text: "ready", color: "#256849" },
  needs_review: { text: "needs review", color: "#a1271d" },
  rejected: { text: "rejected", color: "#3a414b" },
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-4xl">Review the recipe</h1>
      <p className="mt-3 max-w-[64ch] text-lg">
        {s.quest.autoPublished
          ? "The app made this recipe from the video by itself: it listened to what Dadi said, watched what her hands did, and estimated each amount. Every estimate is labelled. Dadi only has to check them."
          : "Every step shows what Dadi said and where her hands were. Dadi seals each amount before this is published, because only she knows them."}
      </p>
      <Agreement />
      {!isKeeper && (
        <p role="status" className="mt-4 max-w-[64ch] rounded-lg border-2 border-kadhai bg-paper px-4 py-3">
          {LIVE ? <>You are signed in as {who.name}. Only the family&rsquo;s <strong>Keeper</strong> can edit, seal or publish.</> : <>You are viewing as {who.name}. Switch to <strong>Dadi (Keeper)</strong> at the top to edit, seal or publish.</>}
        </p>
      )}
      {msg && <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{msg}</p>}

      <ol className="m-0 mt-8 list-none space-y-0 p-0">
        {s.quest.levels.map((L) => <LevelRow key={L.n} L={L} locked={!isKeeper || published} say={say} />)}
      </ol>

      <section className="mt-12 border-t-2 border-kadhai pt-8" aria-labelledby="amounts">
        <h2 id="amounts" className="text-3xl">{s.quest.andaaz.some((a) => a.aiGuess) ? "Amounts: the AI estimated, Dadi checks" : "Amounts only Dadi can fill in"}</h2>
        <p className="mt-2 max-w-[60ch] text-kadhai-soft">{s.quest.andaaz.some((a) => a.aiGuess)
          ? "An estimate comes from what Dadi said, what the video shows, this family's own measurements, or a typical reading, in that order of trust. The reasons are shown. Nothing counts as Dadi's answer until she taps."
          : "The model proposed none of these. You can seal them here, or let the family guess first in a Thoda Sa? round."}</p>
        {isKeeper && s.quest.andaaz.some((a) => a.status === "ai_estimated") && (
          <button className="btn btn-gajar mt-4" onClick={() => { void verifyAll().then(say); }}>Confirm every AI estimate</button>
        )}
        <KitchenMeasures />
        <ul className="m-0 mt-6 list-none space-y-8 p-0">
          {s.quest.andaaz.filter((a) => { const L = s.quest.levels.find((x) => x.n === a.levelN); return !L || measurable(L); }).map((a) => {
            const am = amountOf(a);
            const sealed = am?.source === "dadi" ? am.rung : null;
            const estimated = a.status === "ai_estimated";
            const lockedPick = !isKeeper || Boolean(sealed) || (published && !estimated) || (published && !isKeeper);
            return (
              <li key={a.id} className="grid gap-4 md:grid-cols-[1fr_1.3fr]">
                <div>
                  <p className="font-hand text-2xl leading-snug">&ldquo;{a.spokenPhrase}&rdquo;</p>
                  <p className="text-sm text-kadhai-soft">{a.ingredient ? `${a.ingredient}, step ${a.levelN}` : `step ${a.levelN}`}
                    {a.origin && a.origin !== "lexicon" ? <span className="chip ml-2">{a.origin === "suggested" ? "from a suggestion" : a.origin === "video" ? "read from the video" : "added by hand"}</span> : null}</p>
                  {sealed ? (
                    <div className="mt-2 flex items-center gap-3">
                      <Stamp size={84} />
                      <p className="text-lg"><strong>{describeRung(sealed, s.settings)}</strong><br /><span className="text-sm text-kadhai-soft">verified by {a.keeperSealed!.sealedBy}</span><br /><AmountBadge a={a} /></p>
                    </div>
                  ) : am ? (
                    <div className="mt-2">
                      <p className="text-lg"><strong>{describeRung(am.rung, s.settings)}</strong> <AmountBadge a={a} /></p>
                      <EstimateBasis a={a} />
                    </div>
                  ) : <span className="chip mt-2" style={{ color: "#a1271d" }}>needs Dadi&rsquo;s seal</span>}
                </div>
                <div>
                  <AmountPicker legend={`Amount for ${a.spokenPhrase}`} ladder={a.ladder} ingredient={a.ingredient}
                    value={sealed ? sealed.id : pick[a.id] ?? am?.rung.id ?? null} onChange={(id) => setPick({ ...pick, [a.id]: id })}
                    disabled={lockedPick} />
                  {isKeeper && !sealed && (!published || estimated) && (
                    <>
                      <AddChoice andaazId={a.id} ladderSize={a.ladder.length} />
                      <div className="mt-3 flex flex-wrap gap-2">
                        {estimated && <button className="btn btn-gajar" onClick={() => { void verifyAmount(a.id, null).then(say); }}>Yes, that is right</button>}
                        <button className="btn btn-kadhai" disabled={!pick[a.id] || pick[a.id] === a.aiGuess?.rungId}
                          onClick={() => { void (estimated ? verifyAmount(a.id, pick[a.id]) : sealDirect(a.id, pick[a.id])).then(say); }}>
                          {estimated ? "No, use the amount I picked" : "Seal this amount"}
                        </button>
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

      <section className="sticky bottom-0 mt-12 border-t-2 border-kadhai bg-kohra py-4" aria-label="Publish">
        {published ? (
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-lg font-semibold" style={{ color: "#256849" }}>{s.quest.autoPublished ? "Open for play. The app published it by itself." : "Published."} The cook-along and the arcade are open.</p>
            <button className="btn btn-gajar" onClick={() => go("arcade")}>Play the arcade</button>
            <button className="btn btn-ghost" onClick={() => go("cook")}>Start cooking</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-start gap-4">
            <button className="btn btn-gajar" disabled={!gate.ok || !isKeeper} onClick={() => { void publish().then(say); }}>Publish quest</button>
            <div className="min-w-0 flex-1 text-sm">
              {gate.ok ? <p style={{ color: "#256849" }}>Everything has evidence and every amount is sealed.</p> : (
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
  );
}

/** How often Dadi agreed with the AI so far. Only her taps count. */
function Agreement() {
  const s = useSandbox();
  const g = agreement(s.quest);
  if (!g.estimated) return null;
  return (
    <p role="status" className="mt-4 max-w-[64ch] rounded-lg border-2 border-kadhai bg-paper px-4 py-3">
      <strong>AI vs Dadi:</strong> {g.estimated} amounts estimated, {g.verified} checked by Dadi.{" "}
      {g.rate === null ? "Nothing to compare yet." : <>She agreed with <strong>{g.confirmed}</strong> and changed <strong>{g.corrected}</strong>, so the AI matched her <strong>{g.rate}%</strong> of the time on this recipe.</>}
    </p>
  );
}

function LevelRow({ L, locked, say }: { L: Level; locked: boolean; say: (r: { ok: boolean; error?: string }) => void }) {
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(L.title);
  const [text, setText] = useState(L.instruction);
  const st = STATUS[L.status];
  return (
    <li className="grid gap-5 border-t border-steel-deep/50 py-6 md:grid-cols-[3.5rem_1fr_1fr]" style={{ opacity: L.status === "rejected" ? 0.55 : 1 }}>
      <div className="font-display text-4xl leading-none text-gajar" aria-hidden="true">{L.n}</div>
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
        {L.checkpoint ? <p className="mt-2 text-sm"><span className="chip" style={{ color: "#256849" }}>checkpoint</span> &ldquo;{L.checkpoint.text}&rdquo; becomes a {L.checkpoint.label}, never a doneness guarantee.</p> : null}
        {L.reviewReasons.length > 0 && L.status !== "rejected" && (
          <ul className="m-0 mt-2 list-disc pl-5 text-sm" style={{ color: "#a1271d" }}>{L.reviewReasons.map((r) => <li key={r}>{r}</li>)}</ul>
        )}
        {!locked && (
          <div className="mt-3 flex flex-wrap gap-2">
            {edit ? (
              <>
                <button className="btn btn-kadhai !min-h-10" onClick={() => { void editLevelAs(L.n, { title, instruction: text }).then(say); setEdit(false); }}>Save wording</button>
                <button className="btn btn-ghost !min-h-10" onClick={() => { setEdit(false); setTitle(L.title); setText(L.instruction); }}>Cancel</button>
              </>
            ) : (
              <>
                <button className="btn btn-ghost !min-h-10" onClick={() => setEdit(true)}>Edit wording</button>
                <button className="btn btn-ghost !min-h-10" onClick={() => { void editLevelAs(L.n, { rejected: L.status !== "rejected" }).then(say); }}>
                  {L.status === "rejected" ? "Restore step" : "Reject step"}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div>
        <ClipSlot range={L.clip} label={`Step ${L.n} clip`} />
        <blockquote className="ruled m-0 mt-3 -rotate-[0.4deg] border-l-4 border-gajar px-3 py-1">
          <p className="font-hand text-xl">{L.quote}</p>
          <footer className="text-xs text-kadhai-soft">transcript, original Hindi</footer>
        </blockquote>
      </div>
    </li>
  );
}
