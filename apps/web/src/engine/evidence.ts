import type { Level, Range } from "../data/types";

/** Where a step's still frame comes from, and how honest that is. "seen" = the video read placed it; "spoken" = only her words are timed. */
export type EvidenceBasis = "seen" | "spoken" | "clip";
export interface EvidenceTime { at: number; basis: EvidenceBasis }

const mid = (r: Range) => Math.round(((r.startS + r.endS) / 2) * 10) / 10;

/** The second to show for a step. Prefers what the hands did (visualRange), then when she said it, then the step's clip. Null if nothing is timed. */
export function evidenceAt(L: Pick<Level, "audioRange" | "visualRange" | "clip">, visualSource: "nova" | "template" | "manual" = "nova"): EvidenceTime | null {
  // With the transcript-only fallback ("template") a visual range is only the speech segment's own timing: no video was read, so it is not "seen".
  if (L.visualRange && visualSource !== "template") return { at: mid(L.visualRange), basis: "seen" };
  if (L.audioRange) return { at: L.audioRange.startS, basis: "spoken" };
  if (L.clip) return { at: L.clip.startS, basis: "clip" };
  return null;
}

export const BASIS_TEXT: Record<EvidenceBasis, string> = {
  seen: "where the video read placed it",
  spoken: "where she said it (the video was not read)",
  clip: "the start of this step's clip",
};

/** Is a time inside the loaded clip? A quest made from a different video must not show a random frame as if it were evidence. */
export function insideClip(t: number, durationS: number): boolean {
  return Number.isFinite(durationS) && durationS > 0 && t >= 0 && t <= durationS;
}

/** The window to play for "hear her say it": her words plus a little room either side, kept inside the clip. */
export function listenWindow(r: Range, durationS: number, pad = 0.3): Range {
  const startS = Math.max(0, r.startS - pad);
  return { startS, endS: Math.min(durationS > 0 ? durationS : r.endS + pad, r.endS + pad) };
}
