import { useEffect, useState } from "react";
import { DEFAULT_KATORI_L, KATORI_RANGE_L, SPOON_ML, katoriNote } from "../engine/measures";
import { useSandbox, useWho } from "../store/sandbox";
import { setKatoriLitres } from "../store/actions";
import { useScopedAction } from "../lib/useAction";
import { ActionButton } from "./ui/ActionButton";

/** Real sizes behind the choices. Spoons are standard; a katori is not, so it is the Keeper's to set. */
export function KitchenMeasures() {
  const { settings, quest } = useSandbox();
  const who = useWho();
  const isKeeper = who.role === "KEEPER";
  const [text, setText] = useState(String(settings.katoriL));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setText(String(settings.katoriL)); }, [settings.katoriL]);
  const locked = !isKeeper || quest.status === "published";
  // Takes turns with the rest of the Review screen when it sits inside it (see useScopedAction).
  const { pending, busy, run } = useScopedAction();
  const save = () => run("katori", async () => { setErr(null); const r = await setKatoriLitres(Number(text)); setErr(r.ok ? null : r.error); });

  return (
    <section className="card ruled mt-10 px-5 py-4" aria-labelledby="measures">
      <h2 id="measures" className="text-2xl">Kitchen <span className="aside text-mitti">measures</span></h2>
      <ul className="m-0 mt-2 list-none space-y-1 p-0">
        <li className="mono text-sm">1 tbsp = {SPOON_ML.tbsp} ml (0.015 L) and 1 tsp = {SPOON_ML.tsp} ml (0.005 L): standard spoons.</li>
        <li><strong className="mono text-sm">{katoriNote(settings)}</strong></li>
      </ul>
      <p className="mt-2 max-w-[66ch] text-sm text-kadhai-soft">
        Katoris are not a standard size. {DEFAULT_KATORI_L} L is a typical guess, not a measurement of Dadi&rsquo;s kitchen.
        To set hers, fill her katori with water and pour it into a measuring jug.
      </p>
      {locked ? <p className="mt-2 text-sm text-kadhai-soft">{quest.status === "published" ? "The quest is published, so measures are locked." : "Only Dadi (Keeper) can set the katori size."}</p> : (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm">Her katori holds (litres)
            <input className="mt-1 block min-h-11 w-32 rounded-lg border-[3px] border-kadhai bg-paper px-2" inputMode="decimal" value={text}
              onChange={(e) => { setText(e.target.value); setErr(null); }} />
          </label>
          <ActionButton className="btn btn-kadhai" pending={pending === "katori"} busy={busy} pendingLabel="Saving..." onClick={() => void save()}>Save katori size</ActionButton>
          <p className="basis-full text-sm text-kadhai-soft">Between {KATORI_RANGE_L.min} and {KATORI_RANGE_L.max} L.</p>
          {err && <p role="alert" className="basis-full text-sm font-semibold text-halwa">{err}</p>}
        </div>
      )}
    </section>
  );
}
