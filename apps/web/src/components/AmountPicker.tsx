import { useId } from "react";
import { Katori, tintFor } from "./Katori";
import type { Rung } from "../data/types";
import { formatVolume, toLiters } from "../engine/measures";
import { useSandbox } from "../store/sandbox";

/** Pick an amount by looking at it. Native radios underneath, so keyboard and screen readers just work. */
export function AmountPicker({ legend, ladder, ingredient, value, onChange, disabled, truth, marks }: {
  legend: string; ladder: Rung[]; ingredient: string | null; value: string | null;
  onChange?: (id: string) => void; disabled?: boolean; truth?: string | null; marks?: Record<string, string[]>;
}) {
  const name = useId();
  const { settings } = useSandbox();
  const max = Math.max(...ladder.map((r) => r.value));
  const tint = tintFor(ingredient);
  return (
    <fieldset className="m-0 border-0 p-0" disabled={disabled}>
      <legend className="sr-only">{legend}</legend>
      <div className="grid gap-2 sm:gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(5.6rem, 1fr))" }}>
        {ladder.map((r) => {
          const picked = value === r.id;
          const isTruth = truth === r.id;
          return (
            <label key={r.id} className={`relative flex cursor-pointer flex-col items-center rounded-xl px-1 pb-2 pt-2 text-center transition-colors
              ${picked ? "bg-gajar/25" : "hover:bg-kadhai/5"} ${disabled ? "cursor-default" : ""}`}
              style={{ outline: picked ? "3px solid var(--color-mitti)" : isTruth ? "3px solid var(--color-halwa)" : "3px solid transparent", outlineOffset: 1 }}>
              <input type="radio" name={name} value={r.id} checked={picked} onChange={() => onChange?.(r.id)} className="peer sr-only" />
              <span className="pointer-events-none absolute inset-0 rounded-xl peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-kadhai" />
              <Katori level={r.value / max} tint={tint} />
              <span className="mt-1 text-[0.95rem] font-bold tabular-nums">{r.label}</span>
              {(() => { const l = toLiters(r.value, r.unit, settings); return l === null ? null : <span className="text-xs tabular-nums text-kadhai-soft">{formatVolume(l)}</span>; })()}
              {r.custom ? <span className="text-xs italic text-kadhai-soft">added by Dadi</span> : null}
              {marks?.[r.id]?.length ? (
                <span className="mt-1 flex flex-wrap justify-center gap-1">
                  {marks[r.id].map((m) => <span key={m} className="chip bg-paper !text-xs" style={{ color: "var(--color-kadhai)" }}>{m}</span>)}
                </span>
              ) : null}
              {isTruth ? <span className="chip mt-1 bg-paper !text-xs" style={{ color: "var(--color-halwa)" }}>Dadi&rsquo;s answer</span> : null}
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-kadhai-soft">The vessel shows each amount relative to the largest choice. Volumes use the katori size set in Review.</p>
    </fieldset>
  );
}
