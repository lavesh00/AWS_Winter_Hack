/** Plain rules for the Rasoi Live screens: how a cook is doing against Dadi's own timing, and how old a word is. No clock reads here. */

export type Pace = { id: "waiting" | "no_timer" | "before" | "on_pace" | "slow"; words: string };

/** Where a cook is on the current step, set against how long Dadi stirred in her clip. A guide for Dadi, never a score. */
export function pace(secondsOnStep: number | null | undefined, timerSec: number | null | undefined): Pace {
  if (secondsOnStep == null) return { id: "waiting", words: "has not started this step" };
  if (!timerSec) return { id: "no_timer", words: `on this step for ${span(secondsOnStep)}` };
  if (secondsOnStep < timerSec * 0.9) return { id: "before", words: `${span(secondsOnStep)} of Dadi's ${span(timerSec)}` };
  if (secondsOnStep <= timerSec * 2) return { id: "on_pace", words: `reached Dadi's ${span(timerSec)} (${span(secondsOnStep)} in)` };
  return { id: "slow", words: `${span(secondsOnStep)} in, Dadi took ${span(timerSec)}` };
}

export function span(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ""}`;
}

/** "just now", "40s ago", "3 min ago": how long ago a word was sent. */
export function ago(thenIso: string, nowMs: number): string {
  const sec = Math.max(0, Math.round((nowMs - Date.parse(thenIso)) / 1000));
  if (sec < 10) return "just now";
  if (sec < 90) return `${sec}s ago`;
  return `${Math.round(sec / 60)} min ago`;
}

/** What Dadi should see next to her last word: sent, or seen by the cook. */
export function delivery(last: { at: string; ackedAt?: string | null } | null | undefined, nowMs: number): string {
  if (!last) return "";
  if (last.ackedAt) return `seen ${ago(last.ackedAt, nowMs)}`;
  return Date.parse(last.at) > nowMs - 20_000 ? "sent, waiting for them to see it" : "sent, not seen yet";
}

/**
 * What a cook's report usually calls for, shown to Dadi as a nudge on the buttons. It is a suggestion only: she decides what to send, and
 * nothing is sent without her tap. Nothing here says food is done or safe.
 */
export const SUGGESTED: Record<string, string[]> = {
  SMOKING: ["AANCH_KAM_KARO", "RUKO_DHYAN_SE"],
  STICKING: ["CHALATE_RAHO", "AANCH_KAM_KARO"],
  LEAVING_WATER: ["THODA_AUR_BHUNO"],
  COLOUR_CHANGING: ["CHALATE_RAHO"],
  LOOKS_LIKE_CLIP: ["SHABAASH", "AGLA_STEP"],
  JUST_ADDED: ["CHALATE_RAHO"],
  NOT_SURE: ["RUKO_DHYAN_SE"],
};

/** A verdict older than this is history, not an instruction: it is shown but never spoken or buzzed. */
export const FRESH_MS = 90_000;
export const isFresh = (atIso: string, nowMs: number) => nowMs - Date.parse(atIso) < FRESH_MS;
