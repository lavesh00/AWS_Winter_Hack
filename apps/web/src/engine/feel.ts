// What the game says and shows around a result. All of it is flavour: the score, the stars' thresholds and the XP come from the
// rules (engine/arcade.ts on the server). Pure functions, so they are tested without a screen.
import type { Answer } from "./arcade";

export type Mood = "idle" | "proud" | "happy" | "oops";

export interface Reaction {
  mood: Mood;
  /** Dadi's line in Hindi and in plain English. */
  hi: string;
  en: string;
  /** How much of the party to throw. */
  party: "big" | "small" | "none";
  /** Shake the stage. */
  shake: boolean;
  sound: "perfect" | "good" | "meh" | "oops";
}

/** Too much, too little, or spot on, from the two amounts in the same unit. */
export function direction(poured: number, target: number): "more" | "less" | "same" {
  if (!(target > 0)) return "same";
  const e = (poured - target) / target;
  return Math.abs(e) <= 0.1 + 1e-9 ? "same" : e > 0 ? "more" : "less";
}

export function reaction(a: Pick<Answer, "band" | "poured" | "target">): Reaction {
  const d = direction(a.poured.value, a.target.value);
  switch (a.band) {
    case "Perfect": return { mood: "proud", hi: "एकदम सही, बेटा!", en: "Exactly right, beta!", party: "big", shake: false, sound: "perfect" };
    case "Shabaash": return { mood: "proud", hi: "शाबाश! तुम्हारा हाथ बैठ गया।", en: "Shabaash! You are getting the hand for it.", party: "big", shake: false, sound: "perfect" };
    case "Close": return { mood: "happy", hi: d === "more" ? "अच्छा! बस ज़रा कम डालो।" : "अच्छा! बस ज़रा और डालो।", en: d === "more" ? "Nice! Just a little less." : "Nice! Just a little more.", party: "small", shake: false, sound: "good" };
    case "Andaaz": return { mood: "happy", hi: d === "more" ? "हम्म, थोड़ा ज़्यादा हो गया।" : "हम्म, थोड़ा कम पड़ गया।", en: d === "more" ? "Hmm, that was a bit too much." : "Hmm, that was a bit too little.", party: "none", shake: false, sound: "meh" };
    default: return { mood: "oops", hi: d === "more" ? "अरे! इतना ज़्यादा?" : "अरे! इतना कम?", en: d === "more" ? "Arre! So much?" : "Arre! So little?", party: "none", shake: true, sound: "oops" };
  }
}

/** A run of good pours. Close or better (50 points and up) keeps it going; anything else ends it. Only for the on-screen streak. */
export function streakAfter(streak: number, points: number): number {
  return points >= 50 ? streak + 1 : 0;
}

/** The longest run in the order the pours were made. */
export function bestStreak(points: readonly number[]): number {
  let cur = 0, best = 0;
  for (const p of points) { cur = streakAfter(cur, p); best = Math.max(best, cur); }
  return best;
}

/** Pour speed: slow at first so a small amount is easy to hit, faster the longer the jar is held. Units per second, as a share of the scale. */
export function pourRate(heldMs: number): number {
  return 0.1 + Math.min(1, heldMs / 1600) * 0.35;
}

/** "a little too much", "far too little", "spot on": the gap in words, from the two amounts. */
export function gapWords(poured: number, target: number): string {
  if (!(target > 0)) return "";
  const e = (poured - target) / target, a = Math.abs(e);
  if (a <= 0.1) return "spot on";
  const size = a <= 0.25 ? "a little" : a <= 0.5 ? "quite a bit" : a <= 1 ? "a lot" : "far";
  return e > 0 ? `${size} too much` : `${size} too little`;
}
