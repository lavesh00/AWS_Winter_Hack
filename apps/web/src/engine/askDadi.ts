import type { Andaaz, Quest } from "../data/types";
import { amountOf } from "./quest";
import { ofIngredient } from "../lib/phrase";

/**
 * "Ask Dadi": the questions the app could NOT settle, written so a family member can read them out to her.
 * Pure and deterministic. It never invents an answer: it only lists what is still an estimate, a guess about wording,
 * or a step whose "what should it look like" the video did not give. Nothing here changes a score, a seal or a recipe.
 */
export type AskKind = "amount" | "unlisted_phrase" | "look_for" | "not_seen";
export interface AskItem {
  id: string; kind: AskKind; priority: 1 | 2 | 3; levelN: number;
  /** Plain English, for the person holding the phone. */
  en: string;
  /** The same question in Hindi, to read out to Dadi. */
  hi: string;
  /** Why we are asking, in one line: what we know and how sure we are. */
  why: string;
}

const SOURCE: Record<string, string> = {
  spoken: "from a number she said", visual: "from what the video showed", family: "from this family's own measurements", default: "from a typical reading, nothing more",
};

function amountQuestion(a: Andaaz): AskItem | null {
  if (a.status === "rejected" || a.status === "sealed" || a.keeperSealed) return null;
  const what = ofIngredient(a.spokenPhrase, a.ingredient);
  const whatHi = what ? ` (${a.ingredient})` : "";
  const g = a.aiGuess;
  const guess = g ? (g.label ?? amountOf(a)?.rung.label ?? null) : null;
  if (!g || !guess) {
    return { id: `amt-${a.id}`, kind: "amount", priority: 1, levelN: a.levelN,
      en: `How much is your "${a.spokenPhrase}"${what}? Show it in a spoon or a katori.`,
      hi: `दादी, "${a.spokenPhrase}"${whatHi} यानी कितना? चम्मच या कटोरी में दिखाइए।`,
      why: "The app has no estimate for this one." };
  }
  if (g.confidence === "high") return null;           // she said a number herself, or the family has measured it: nothing to ask
  const sure = g.confidence === "low" ? "only low confidence" : "medium confidence";
  return { id: `amt-${a.id}`, kind: "amount", priority: g.confidence === "low" ? 1 : 2, levelN: a.levelN,
    en: `Is your "${a.spokenPhrase}"${what} about ${guess}? If not, how much?`,
    hi: `दादी, "${a.spokenPhrase}"${whatHi}: क्या यह करीब ${guess} होता है? नहीं तो कितना?`,
    why: `We guessed ${guess} ${SOURCE[g.source] ?? g.source}, with ${sure}.` };
}

export function askDadi(q: Quest): AskItem[] {
  const out: AskItem[] = [];
  for (const a of q.andaaz) { const it = amountQuestion(a); if (it) out.push(it); }

  for (const c of q.candidates ?? []) {
    if (c.status !== "suggested") continue;
    out.push({ id: `cand-${c.id}`, kind: "unlisted_phrase", priority: 2, levelN: c.levelN,
      en: `You said "${c.text}". Is that an amount? If yes, how much is it?`,
      hi: `दादी, आपने कहा "${c.text}": क्या यह कोई माप है? अगर हाँ, तो कितना?`,
      why: `It looks like a vague amount but is not on the app's list of ${q.andaaz.length ? "known " : ""}phrases.` });
  }

  for (const L of q.levels) {
    if (L.status === "rejected") continue;
    if ((L.category === "stir" || L.category === "wait") && !L.checkpoint) {
      out.push({ id: `look-${L.n}`, kind: "look_for", priority: 3, levelN: L.n,
        en: `Step ${L.n}, "${L.title}": how do you know it is ready? What should it look, smell or sound like?`,
        hi: `दादी, "${L.title}": कैसे पता चलता है कि यह हो गया? कैसा दिखना, महकना या सुनाई देना चाहिए?`,
        why: "The video gave no 'look for' cue for this step, and the app will not make one up." });
    }
  }

  if (q.provenance.visualSource === "nova") {
    for (const a of q.andaaz) {
      if (a.status === "rejected" || a.keeperSealed || a.visualRange) continue;
      out.push({ id: `seen-${a.id}`, kind: "not_seen", priority: 3, levelN: a.levelN,
        en: `We heard "${a.spokenPhrase}" but could not see her hands do it. Can she show it once more on camera?`,
        hi: `दादी, "${a.spokenPhrase}" हमने सुना, पर हाथ दिखे नहीं। एक बार फिर करके दिखाएँगी?`,
        why: "The words and the video did not line up, so the amount rests on the words alone." });
    }
  }
  return out.sort((x, y) => x.priority - y.priority || x.levelN - y.levelN || x.id.localeCompare(y.id));
}

/** Plain text for WhatsApp or print. English first, Hindi under it. */
export function askDadiText(title: string, items: AskItem[]): string {
  const lines = [`Questions for Dadi: ${title}`, ""];
  items.forEach((it, i) => { lines.push(`${i + 1}. ${it.en}`, `   ${it.hi}`, `   (${it.why})`, ""); });
  return lines.join("\n").trimEnd();
}
