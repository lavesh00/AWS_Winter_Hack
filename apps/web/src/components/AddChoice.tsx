import { useState } from "react";
import { CUSTOM_UNITS, formatVolume, MAX_RUNGS, toLiters, type CustomUnit } from "../engine/measures";
import { useSandbox } from "../store/sandbox";
import { addChoiceAs } from "../store/actions";
import { useScopedAction } from "../lib/useAction";
import { ActionButton } from "./ui/ActionButton";

const field = "min-h-11 rounded-lg border-2 border-kadhai bg-paper px-2";

/** "None of these?" The Keeper types her own amount and it becomes another choice, in order, for everyone. */
export function AddChoice({ andaazId, ladderSize, onDone }: { andaazId: string; ladderSize: number; onDone?: () => void }) {
  const { settings } = useSandbox();
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<CustomUnit>("tbsp");
  const [err, setErr] = useState<string | null>(null);
  const n = Number(value);
  const litres = value.trim() !== "" && Number.isFinite(n) && n > 0 ? toLiters(n, unit, settings) : null;
  const full = ladderSize >= MAX_RUNGS;

  // Shares the screen's one-action-at-a-time state when it sits inside Review or Guess together (see useScopedAction).
  const { pending, busy, run } = useScopedAction();
  const key = `choice:${andaazId}`;
  const add = () => run(key, async () => {
    setErr(null);
    const r = await addChoiceAs(andaazId, n, unit);
    if (r.ok) { setValue(""); onDone?.(); } else setErr(r.error);
  });

  return (
    <details className="mt-3">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">None of these? Add your own amount</summary>
      {full ? <p className="text-sm text-kadhai-soft">This round already has {MAX_RUNGS} choices, the most it can have.</p> : (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">Amount
            <input className={`${field} mt-1 block w-28`} inputMode="decimal" value={value} placeholder="e.g. 6"
              onChange={(e) => { setValue(e.target.value); setErr(null); }} />
          </label>
          <label className="text-sm">Unit
            <select className={`${field} mt-1 block`} value={unit} onChange={(e) => { setUnit(e.target.value as CustomUnit); setErr(null); }}>
              {CUSTOM_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
          <ActionButton className="btn btn-kadhai" pending={pending === key} busy={busy} pendingLabel="Adding..." disabled={litres === null} onClick={() => void add()}>Add this choice</ActionButton>
          <p className="basis-full text-sm text-kadhai-soft" aria-live="polite">
            {litres !== null ? `${value} ${unit} = ${formatVolume(litres)}. It is placed by size among the choices.` : "Type a number and pick a unit."}
          </p>
          {err && <p role="alert" className="basis-full text-sm font-semibold text-halwa">{err}</p>}
        </div>
      )}
    </details>
  );
}
