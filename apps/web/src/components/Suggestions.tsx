import { useState } from "react";
import type { Candidate, LadderKind } from "../data/types";
import { useSandbox, useWho } from "../store/sandbox";
import { measurable } from "../engine/measurable";
import { addAmountByHand, addSuggestion, dismissSuggestion } from "../store/actions";
import { useScopedAction } from "../lib/useAction";
import { ActionButton } from "./ui/ActionButton";

const LADDER_LABEL: Record<LadderKind, string> = {
  spoon: "Spoons (½ to 4 tbsp)", pinch: "Pinch (⅛ to 1 tsp)", handful: "Handful (¼ to 1 katori)", katori: "Katori (½ to 2)",
};
const WHY: Record<Candidate["pattern"], string> = {
  opener_noun: "a vague word before an ingredient", half_unit: "a fraction with a measure", range_unit: "a range of numbers with a measure",
  by_feel: "an amount left to judgement", x_bhar: "a vessel full, size unstated",
};
const field = "min-h-11 rounded-lg border-2 border-kadhai bg-paper px-2";

/**
 * The detector only knows a fixed list of phrases. This is the safety net: anything shaped like a vague amount
 * that is not on the list is shown here, and publishing waits until the Keeper adds it or dismisses it.
 */
export function Suggestions({ say }: { say: (r: { ok: boolean; error?: string }) => void }) {
  const s = useSandbox();
  const who = useWho();
  const isKeeper = who.role === "KEEPER";
  const locked = !isKeeper || s.quest.status === "published";
  const all = s.quest.candidates ?? [];
  const open = all.filter((c) => c.status === "suggested");
  const done = all.filter((c) => c.status !== "suggested");

  return (
    <section className="mt-12 border-t-2 border-kadhai pt-8" aria-labelledby="missed">
      <h2 id="missed" className="text-3xl">Phrases we might have missed</h2>
      <p className="mt-2 max-w-[64ch] text-kadhai-soft">
        The app looks for a fixed list of vague phrases. Anything shaped like one that is <em>not</em> on the list shows up here.
        It is a suggestion, never an amount: Dadi adds it or dismisses it, and the quest waits until she does.
      </p>

      {open.length === 0 ? <p className="mt-4 text-lg">{all.length ? "Every suggestion has been decided." : "Nothing suspicious in this transcript."}</p> : (
        <ul className="m-0 mt-5 list-none space-y-6 p-0">
          {open.map((c) => <Open key={c.id} c={c} locked={locked} say={say} />)}
        </ul>
      )}

      {done.length > 0 && (
        <ul className="m-0 mt-5 list-none space-y-1 p-0 text-sm text-kadhai-soft">
          {done.map((c) => (
            <li key={c.id}>&ldquo;{c.text}&rdquo;: {c.status === "added" ? `added as an amount (${c.addedAs})` : "dismissed, not an amount"}</li>
          ))}
        </ul>
      )}

      {!locked && <ByHand say={say} />}
      <p className="mt-4 max-w-[64ch] text-sm text-kadhai-soft">
        Amounts added here are sealed in Review. They do not get a Thoda Sa? guessing round yet.
      </p>
    </section>
  );
}

function Open({ c, locked, say }: { c: Candidate; locked: boolean; say: (r: { ok: boolean; error?: string }) => void }) {
  const [kind, setKind] = useState<LadderKind>(c.suggestedLadder);
  const [ing, setIng] = useState("");
  // One action at a time, shared with the rest of the Review screen. `say({ ok: true })` clears the last message first.
  const { pending, busy, run } = useScopedAction();
  const add = () => run(`add:${c.id}`, async () => { say({ ok: true }); say(await addSuggestion(c.id, kind, ing.trim() || null)); });
  const dismiss = () => run(`dismiss:${c.id}`, async () => { say({ ok: true }); say(await dismissSuggestion(c.id)); });
  return (
    <li className="grid gap-4 md:grid-cols-[1fr_1.3fr]">
      <div>
        <p className="font-hand text-2xl leading-snug">&ldquo;{c.text}&rdquo;</p>
        <p className="text-sm text-kadhai-soft">step {c.levelN}, {WHY[c.pattern]}</p>
        <blockquote className="ruled m-0 mt-2 border-l-4 border-gajar px-3 py-1"><p className="font-hand text-lg">{c.quote}</p></blockquote>
      </div>
      {locked ? <p className="text-sm text-kadhai-soft">Only Dadi (Keeper) can decide this, before the quest is published.</p> : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">Choices to guess from
            <select className={`${field} mt-1 block`} value={kind} onChange={(e) => setKind(e.target.value as LadderKind)}>
              {(Object.keys(LADDER_LABEL) as LadderKind[]).map((k) => <option key={k} value={k}>{LADDER_LABEL[k]}</option>)}
            </select>
          </label>
          <label className="text-sm">Ingredient
            <input className={`${field} mt-1 block w-40`} value={ing} onChange={(e) => setIng(e.target.value)} placeholder="e.g. kaju" />
          </label>
          <ActionButton className="btn btn-kadhai" pending={pending === `add:${c.id}`} busy={busy} pendingLabel="Adding..." onClick={() => void add()}>Add as an amount</ActionButton>
          <ActionButton className="btn btn-ghost" pending={pending === `dismiss:${c.id}`} busy={busy} pendingLabel="Dismissing..." onClick={() => void dismiss()}>Not an amount</ActionButton>
        </div>
      )}
    </li>
  );
}

function ByHand({ say }: { say: (r: { ok: boolean; error?: string }) => void }) {
  const s = useSandbox();
  const [phrase, setPhrase] = useState("");
  const [step, setStep] = useState(s.quest.levels.find((L) => measurable(L))?.n ?? 1);
  const [kind, setKind] = useState<LadderKind>("spoon");
  const [ing, setIng] = useState("");
  const { pending, busy, run } = useScopedAction();
  const add = () => run("byhand", async () => {
    say({ ok: true });
    const r = await addAmountByHand(phrase, step, kind, ing.trim() || null);
    say(r);
    if (r.ok) { setPhrase(""); setIng(""); }
  });
  return (
    <details className="mt-6">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">Dadi said an amount that is not listed above? Add it by hand (only steps that add an ingredient)</summary>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm">What she said
          <input className={`${field} mt-1 block w-56`} value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="e.g. ek aadh chammach" />
        </label>
        <label className="text-sm">In step
          <select className={`${field} mt-1 block`} value={step} onChange={(e) => setStep(Number(e.target.value))}>
            {s.quest.levels.filter((L) => L.status !== "rejected" && measurable(L)).map((L) => <option key={L.n} value={L.n}>{L.n}. {L.title.slice(0, 28)}</option>)}
          </select>
        </label>
        <label className="text-sm">Choices to guess from
          <select className={`${field} mt-1 block`} value={kind} onChange={(e) => setKind(e.target.value as LadderKind)}>
            {(Object.keys(LADDER_LABEL) as LadderKind[]).map((k) => <option key={k} value={k}>{LADDER_LABEL[k]}</option>)}
          </select>
        </label>
        <label className="text-sm">Ingredient
          <input className={`${field} mt-1 block w-36`} value={ing} onChange={(e) => setIng(e.target.value)} />
        </label>
        <ActionButton className="btn btn-kadhai" pending={pending === "byhand"} busy={busy} pendingLabel="Adding..." disabled={!phrase.trim()} onClick={() => void add()}>Add amount</ActionButton>
      </div>
    </details>
  );
}
