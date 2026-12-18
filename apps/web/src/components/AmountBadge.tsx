import type { Andaaz } from "../data/types";

const CONF: Record<string, string> = { high: "high confidence", medium: "medium confidence", low: "low confidence" };
const SOURCE: Record<string, string> = {
  spoken: "Dadi said the amount",
  visual: "read from the video",
  family: "from this family's own measurements",
  default: "a typical reading of the phrase",
};

/** Says whose amount this is. An estimate is never shown as if Dadi had said it. */
export function AmountBadge({ a }: { a: Pick<Andaaz, "aiGuess" | "keeperSealed" | "status"> }) {
  if (a.keeperSealed) {
    const via = a.keeperSealed.via;
    return (
      <span className="chip" style={{ color: "var(--color-pudina)" }}>
        Dadi verified{via === "corrected_ai" ? " (she changed the AI's amount)" : via === "confirmed_ai" ? " (matches the AI)" : ""}
      </span>
    );
  }
  if (a.aiGuess) {
    return (
      <span className="chip" style={{ color: a.aiGuess.confidence === "low" ? "var(--color-halwa)" : "var(--warn)" }}
        title={a.aiGuess.basis.join(". ")}>
        AI estimate, {CONF[a.aiGuess.confidence]}
      </span>
    );
  }
  return <span className="chip" style={{ color: "var(--color-halwa)" }}>needs Dadi&rsquo;s seal</span>;
}

/** The plain-language reasons behind an estimate, so Dadi checks it against the video instead of trusting it. */
export function EstimateBasis({ a }: { a: Pick<Andaaz, "aiGuess"> }) {
  if (!a.aiGuess) return null;
  return (
    <p className="mt-1 text-sm text-kadhai-soft">
      <span className="font-semibold">{SOURCE[a.aiGuess.source] ?? a.aiGuess.source}.</span> {a.aiGuess.basis.join(". ")}.
    </p>
  );
}
