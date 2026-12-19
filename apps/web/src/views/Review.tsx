import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AddChoice } from "../components/AddChoice";
import { AskDadi } from "../components/AskDadi";
import { LoadQuest } from "../components/LoadQuest";
import { ActionButton } from "../components/ui/ActionButton";
import { AmountBadge, EstimateBasis } from "../components/AmountBadge";
import { ClipPlayer } from "../components/ClipPlayer";
import { Katori, tintFor } from "../components/Katori";
import { KitchenMeasures } from "../components/KitchenMeasures";
import { Stamp } from "../components/Stamp";
import { Suggestions } from "../components/Suggestions";
import type { Andaaz, Level } from "../data/types";
import { measurable } from "../engine/measurable";
import { formatVolume, toLiters } from "../engine/measures";
import { agreement, amountOf, canPublish } from "../engine/quest";
import { go } from "../lib/router";
import { ActionContext, useAction, useScopedAction, type ActionState } from "../lib/useAction";
import { LIVE } from "../live/config";
import { editLevelAs, publish, sealDirect, verifyAll, verifyAmount } from "../store/actions";
import { nameOf, useSandbox, useWho } from "../store/sandbox";

type Say = (r: { ok: boolean; error?: string }) => void;
type Do = (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => Promise<void | undefined>;

/** One action at a time on this screen (see useAction). Each clears the last message when it starts and reports the server's answer when it ends. */
function useDo(say: Say, own?: ActionState) {
  const scoped = useScopedAction();
  const { pending, busy, run } = own ?? scoped; // the page itself provides the context, so it passes its own state in
  const act: Do = (key, fn) => run(key, async () => { say({ ok: true }); say(await fn()); });
  return { act, pending, busy, btn: (key: string) => ({ pending: pending === key, busy }) };
}

/**
 * Dadi's screen. One card per step: her own video for that step, what she said, the amount the app worked out, and one big
 * "Looks right" button. Changing an amount is two arrows. Nothing counts as Dadi's answer until she taps.
 */
export function Review() {
  const s = useSandbox();
  const who = useWho();
  const isKeeper = who.role === "KEEPER";
  const [msg, setMsg] = useState<string | null>(null);
  const gate = canPublish(s.quest);
  const published = s.quest.status === "published";
  const say: Say = (r) => setMsg(r.ok ? null : (r as { error: string }).error);
  const action = useAction();
  const { act, btn } = useDo(say, action);
  const g = agreement(s.quest);
  const measurableLevels = new Set(s.quest.levels.filter(measurable).map((l) => l.n));
  const amounts = s.quest.andaaz.filter((a) => measurableLevels.has(a.levelN) || !s.quest.levels.some((l) => l.n === a.levelN));
  const checked = amounts.filter((a) => a.status === "sealed").length;
  const waiting = amounts.filter((a) => a.status === "ai_estimated").length;
  const byLevel = (n: number) => amounts.filter((a) => a.levelN === n);
  const orphans = amounts.filter((a) => !s.quest.levels.some((l) => l.n === a.levelN));

  return (
    <ActionContext.Provider value={action}>
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-4xl">{isKeeper ? "Check the recipe" : "The recipe"}</h1>
      <p className="mt-3 max-w-[62ch] text-lg">
        {isKeeper
          ? "Watch each step. If the amount looks like what you did, tap Looks right. If not, change it with the arrows. Your answer is the one that counts."
          : "Each step shows Dadi's own video, what she said, and the amount."}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border-2 border-kadhai bg-paper p-4" role="status">
        <div className="min-w-[12rem] flex-1">
          <p className="text-lg font-semibold">{amounts.length === 0 ? "No amounts to check" : checked === amounts.length ? "Every amount is checked" : `${checked} of ${amounts.length} amounts checked`}</p>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-kohra-deep" aria-hidden="true">
            <motion.div className="h-full rounded-full bg-gajar" initial={false} animate={{ width: amounts.length ? `${(100 * checked) / amounts.length}%` : "0%" }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
          </div>
        </div>
        {isKeeper && waiting > 0 && !published && <ActionButton className="btn btn-ghost" {...btn("verifyAll")} pendingLabel="Confirming..." onClick={() => void act("verifyAll", verifyAll)}>Everything looks right ({waiting})</ActionButton>}
      </div>

      {!isKeeper && (
        <p role="status" className="mt-4 max-w-[64ch] rounded-lg border-2 border-kadhai bg-paper px-4 py-3">
          {LIVE ? <>You are signed in as {who.name}. Only the family&rsquo;s <strong>Keeper</strong> checks and publishes.</> : <>You are viewing as {who.name}. Switch to <strong>Dadi (Keeper)</strong> at the top to check amounts.</>}
        </p>
      )}
      {msg && <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{msg}</p>}
      <AskDadi quest={s.quest} />

      <ol className="m-0 mt-8 list-none space-y-6 p-0">
        {s.quest.levels.map((L) => <StepCard key={L.n} L={L} amounts={byLevel(L.n)} isKeeper={isKeeper} published={published} say={say} />)}
      </ol>
      {orphans.length > 0 && (
        <ul className="m-0 mt-6 list-none space-y-6 p-0">{orphans.map((a) => <li key={a.id}><AmountCard a={a} isKeeper={isKeeper} published={published} say={say} /></li>)}</ul>
      )}

      <details className="mt-10 rounded-2xl border-2 border-kadhai bg-paper px-5 py-3">
        <summary className="cursor-pointer text-lg font-semibold">Dadi&rsquo;s katori and spoon sizes</summary>
        <p className="mt-2 text-sm text-kadhai-soft">A katori is not a standard size, so set yours once and every amount in katoris will match your kitchen.</p>
        <KitchenMeasures />
      </details>

      <Suggestions say={say} />

      <LoadQuest current={s.quest} />

      {g.estimated > 0 && g.rate !== null && (
        <p className="mt-6 text-sm text-kadhai-soft">So far you agreed with the app on {g.confirmed} amount{g.confirmed === 1 ? "" : "s"} and changed {g.corrected}, so it matched you {g.rate}% of the time on this recipe.</p>
      )}

      <section className="sticky bottom-0 mt-10 border-t-2 border-kadhai bg-kohra py-4" aria-label="Publish">
        {published ? (
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-lg font-semibold" style={{ color: "#256849" }}>{s.quest.autoPublished ? "Open for play." : "Published."} The game and the cook-along are open to the family.</p>
            <button className="btn btn-gajar" onClick={() => go("arcade")}>Play the recipe</button>
            <button className="btn btn-ghost" onClick={() => go("cook")}>Start cooking</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-start gap-4">
            <ActionButton className="btn btn-gajar" {...btn("publish")} pendingLabel="Publishing..." disabled={!gate.ok || !isKeeper} onClick={() => void act("publish", publish)}>Publish for the family</ActionButton>
            <div className="min-w-0 flex-1 text-sm">
              {gate.ok ? <p style={{ color: "#256849" }}>Everything is checked. You can publish.</p> : (
                <details>
                  <summary className="cursor-pointer font-semibold">{gate.reasons.length} thing{gate.reasons.length === 1 ? "" : "s"} left before you can publish</summary>
                  <ul className="m-0 mt-1 max-h-40 list-disc overflow-auto pl-5 text-kadhai-soft">{gate.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                </details>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
    </ActionContext.Provider>
  );
}

function StepCard({ L, amounts, isKeeper, published, say }: { L: Level; amounts: Andaaz[]; isKeeper: boolean; published: boolean; say: Say }) {
  const { act, btn, busy } = useDo(say);
  const calm = useReducedMotion();
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(L.title);
  const [text, setText] = useState(L.instruction);
  const rejected = L.status === "rejected";
  const canEdit = isKeeper && !published;
  return (
    <motion.li initial={calm ? false : { y: 14, opacity: 0 }} whileInView={{ y: 0, opacity: rejected ? 0.55 : 1 }} viewport={{ once: true, margin: "-40px" }}
      className="overflow-hidden rounded-2xl border-2 border-kadhai bg-paper shadow-[4px_4px_0_0_rgba(30,34,41,.16)]">
      <div className="grid gap-0 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="bg-kohra-deep/40 p-3">
          <ClipPlayer range={L.clip} label={`Step ${L.n}`} />
        </div>
        <div className="p-5">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gajar font-display text-xl text-kohra" aria-hidden="true">{L.n}</span>
            <div className="min-w-0 flex-1">
              {edit ? <input aria-label={`Title for step ${L.n}`} className="min-h-11 w-full rounded-lg border-2 border-kadhai bg-paper px-2 font-display text-xl" value={title} onChange={(e) => setTitle(e.target.value)} />
                : <h2 className="text-2xl leading-tight">{L.title}</h2>}
              {edit ? <textarea aria-label={`Instruction for step ${L.n}`} className="mt-2 min-h-24 w-full rounded-lg border-2 border-kadhai bg-paper p-2" value={text} onChange={(e) => setText(e.target.value)} />
                : L.instruction.trim().toLowerCase() !== L.title.trim().toLowerCase() && <p className="mt-1 text-lg">{L.instruction}</p>}
            </div>
          </div>
          {L.quote && (
            <blockquote className="m-0 mt-3 border-l-4 border-gajar pl-3">
              <p className="font-hand text-xl leading-snug">&ldquo;{L.quote}&rdquo;</p>
              <footer className="text-xs text-kadhai-soft">What Dadi said</footer>
            </blockquote>
          )}
          {L.checkpoint && <p className="mt-3 text-sm"><span className="chip" style={{ color: "#256849" }}>look for</span> {L.checkpoint.text}</p>}
          {L.timerSec ? <p className="mt-1 text-sm text-kadhai-soft">About {Math.max(1, Math.round(L.timerSec / 60))} min, as long as Dadi took.</p> : null}
          {L.reviewReasons.filter((r) => !/amount needs/i.test(r)).length > 0 && !rejected && <ul className="m-0 mt-2 list-disc pl-5 text-sm" style={{ color: "#a1271d" }}>{L.reviewReasons.filter((r) => !/amount needs/i.test(r)).map((r) => <li key={r}>{r}</li>)}</ul>}
          {canEdit && (
            <div className="mt-3 flex flex-wrap gap-2">
              {edit ? (
                <>
                  <ActionButton className="btn btn-kadhai !min-h-10" {...btn(`edit:${L.n}`)} pendingLabel="Saving..." onClick={() => void act(`edit:${L.n}`, async () => { const r = await editLevelAs(L.n, { title, instruction: text }); if (r.ok) setEdit(false); return r; })}>Save wording</ActionButton>
                  <ActionButton className="btn btn-ghost !min-h-10" busy={busy} onClick={() => { setEdit(false); setTitle(L.title); setText(L.instruction); }}>Cancel</ActionButton>
                </>
              ) : (
                <>
                  <ActionButton className="text-sm underline underline-offset-4" busy={busy} onClick={() => setEdit(true)}>Change the words</ActionButton>
                  <ActionButton className="text-sm underline underline-offset-4" {...btn(`reject:${L.n}`)} pendingLabel={rejected ? "Bringing it back..." : "Removing..."} onClick={() => void act(`reject:${L.n}`, () => editLevelAs(L.n, { rejected: !rejected }))}>{rejected ? "Bring this step back" : "Not a real step, remove it"}</ActionButton>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {amounts.length > 0 && !rejected && (
        <ul className="m-0 list-none divide-y-2 divide-kohra-deep border-t-2 border-kadhai p-0">
          {amounts.map((a) => <li key={a.id}><AmountCard a={a} isKeeper={isKeeper} published={published} say={say} inline /></li>)}
        </ul>
      )}
    </motion.li>
  );
}

/** One amount: what it looks like, how much it is in real units, and one tap to agree or two arrows to change it. */
function AmountCard({ a, isKeeper, published, say, inline = false }: { a: Andaaz; isKeeper: boolean; published: boolean; say: Say; inline?: boolean }) {
  const { act, btn } = useDo(say);
  const { settings } = useSandbox();
  const [pick, setPick] = useState<string | null>(null);
  const am = amountOf(a);
  const sealed = am?.source === "dadi" ? am.rung : null;
  const estimated = a.status === "ai_estimated";
  const ladder = a.ladder;
  const shownId = sealed ? sealed.id : pick ?? am?.rung.id ?? null;
  const idx = Math.max(0, ladder.findIndex((r) => r.id === shownId));
  const rung = shownId ? ladder[idx] : null;
  const max = Math.max(...ladder.map((r) => r.value));
  const litres = rung ? toLiters(rung.value, rung.unit, settings) : null;
  const canChange = isKeeper && !sealed && (!published || estimated);
  const changed = Boolean(pick) && pick !== a.aiGuess?.rungId;
  const step = (d: number) => setPick(ladder[Math.max(0, Math.min(ladder.length - 1, (rung ? idx : Math.floor(ladder.length / 2)) + d))].id);

  return (
    <div className={`${inline ? "px-5 py-4" : "rounded-2xl border-2 border-kadhai bg-paper px-5 py-4"} grid items-center gap-4 sm:grid-cols-[7rem_1fr]`}>
      <div className="mx-auto w-28 sm:w-full">
        <Katori level={rung ? rung.value / max : 0.06} tint={tintFor(a.ingredient)} title={rung ? `${rung.label}, shown against the largest choice` : "No amount chosen yet"} />
      </div>
      <div className="min-w-0">
        <p className="text-sm text-kadhai-soft">{a.ingredient ? <><strong className="text-kadhai">{a.ingredient}</strong>. </> : null}Dadi said &ldquo;{a.spokenPhrase}&rdquo;</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="font-display text-4xl leading-none tabular-nums" data-testid="amount">{rung ? rung.label : "Pick an amount"}</p>
          {litres !== null && <p className="text-base text-kadhai-soft tabular-nums">about {formatVolume(litres)}</p>}
          {changed ? <span className="chip" style={{ color: "#7a5200" }}>your change, not saved yet</span> : <AmountBadge a={a} />}
        </div>
        {sealed && (
          <div className="mt-2 flex items-center gap-2"><Stamp size={56} /><p className="text-sm text-kadhai-soft">Checked by {nameOf(a.keeperSealed!.sealedBy)}</p></div>
        )}
        {!sealed && <details className="mt-1 text-sm text-kadhai-soft"><summary className="cursor-pointer">Why this amount?</summary><EstimateBasis a={a} /></details>}

        {canChange && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-full border-2 border-kadhai bg-kohra p-1" role="group" aria-label={`Change the amount for ${a.spokenPhrase}`}>
              <button type="button" className="grid h-11 w-11 place-items-center rounded-full text-2xl font-bold hover:bg-kadhai/10 disabled:opacity-30" onClick={() => step(-1)} disabled={Boolean(rung) && idx === 0} aria-label="Less">{"\u2212"}</button>
              <span className="min-w-[4.5rem] text-center text-sm font-semibold">{changed ? "your change" : "change it"}</span>
              <button type="button" className="grid h-11 w-11 place-items-center rounded-full text-2xl font-bold hover:bg-kadhai/10 disabled:opacity-30" onClick={() => step(1)} disabled={Boolean(rung) && idx === ladder.length - 1} aria-label="More">+</button>
            </div>
            {changed
              ? <ActionButton className="btn btn-kadhai" {...btn(`pick:${a.id}`)} pendingLabel="Saving..." onClick={() => void act(`pick:${a.id}`, () => (estimated ? verifyAmount(a.id, pick) : sealDirect(a.id, pick!)))}>Save my amount</ActionButton>
              : estimated
                ? <ActionButton className="btn btn-gajar" {...btn(`yes:${a.id}`)} pendingLabel="Saving..." onClick={() => void act(`yes:${a.id}`, () => verifyAmount(a.id, null))}>Looks right</ActionButton>
                : <ActionButton className="btn btn-kadhai" {...btn(`pick:${a.id}`)} pendingLabel="Saving..." disabled={!pick} onClick={() => void act(`pick:${a.id}`, () => sealDirect(a.id, pick!))}>Save this amount</ActionButton>}
            {pick && <button type="button" className="btn btn-ghost !min-h-10 !text-sm" onClick={() => setPick(null)}>Undo</button>}
          </div>
        )}
        {canChange && (
          <details className="mt-2 text-sm"><summary className="cursor-pointer text-kadhai-soft">The amount I need is not here</summary><AddChoice andaazId={a.id} ladderSize={a.ladder.length} /></details>
        )}
      </div>
    </div>
  );
}
