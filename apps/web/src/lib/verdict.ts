import type { Answer } from "../engine/arcade";
import type { VerdictTone } from "../components/ui/StampVerdict";

/** The words on the stamp. Pure: the score itself (band, points) is decided by the engine, this only phrases it. */
const SAME = (a: Answer) => a.poured.unit === a.target.unit;
export function verdictOf(a: Answer): { text: string; tone: VerdictTone; over: boolean | null } {
  const over = SAME(a) ? (a.poured.value > a.target.value ? true : a.poured.value < a.target.value ? false : null) : null;
  switch (a.band) {
    case "Perfect": case "Shabaash": return { text: "Bilkul Dadi jaisa", tone: "good", over };
    case "Close": return { text: over === true ? "Thoda kam" : "Thoda aur", tone: "near", over };
    case "Andaaz": return { text: over === true ? "Bas bas bas!" : "Thoda aur daalo", tone: "near", over };
    default: return { text: over === true ? "Arre, itna?!" : "Arre, itna kam?!", tone: "far", over };
  }
}
