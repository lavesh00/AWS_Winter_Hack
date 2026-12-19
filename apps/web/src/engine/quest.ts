// TypeScript mirror of the publish gate in services/pipeline/thodasa/quest_builder.py.
// The pipeline is the source of truth; engine.test.ts runs this against the real generated quest.
import { measurable } from "./measurable";
import type { Andaaz, Candidate, LadderKind, Quest, Rung } from "../data/types";
import ladders from "../../../../contracts/ladders.json";

const SEAL_REASON = "amount needs Dadi's seal";

function refreshLevels(q: Quest): Quest {
  const byId = new Map(q.andaaz.map((a) => [a.id, a]));
  const levels = q.levels.map((L) => {
    if (L.status === "rejected") return L;
    const reasons = L.reviewReasons.filter((r) => r !== SEAL_REASON);
    const unsealed = L.andaazRefs.filter((id) => byId.get(id)?.status === "needs_seal");
    const hasEvidence = Boolean(L.quote) || Boolean(L.audioRange);
    return {
      ...L,
      status: hasEvidence && reasons.length === 0 && unsealed.length === 0 ? ("ready" as const) : ("needs_review" as const),
      reviewReasons: unsealed.length ? [...reasons, SEAL_REASON] : reasons,
    };
  });
  return { ...q, levels };
}

export function canPublish(q: Quest): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const live = q.levels.filter((L) => L.status !== "rejected");
  if (!live.length) reasons.push("no levels");
  for (const L of live) if (L.status !== "ready") reasons.push(`Level ${L.n} needs review: ${L.reviewReasons.join("; ") || "unresolved"}`);
  const ref = new Set(live.flatMap((L) => L.andaazRefs));
  for (const a of q.andaaz) if (ref.has(a.id) && a.status === "needs_seal") reasons.push(`"${a.spokenPhrase}" has no amount sealed by Dadi`);
  for (const c of q.candidates ?? []) if (c.status === "suggested") reasons.push(`"${c.text}" might be a vague amount. Add it or dismiss it`);
  return { ok: reasons.length === 0, reasons };
}

/**
 * True when Dadi's answer may still be recorded for this amount. Before publishing any amount can be sealed. After it, only an
 * amount that is still an AI estimate can: the pipeline publishes automatically with estimates and she verifies them later.
 */
export function sealable(q: Quest, andaazId: string): boolean {
  const a = q.andaaz.find((x) => x.id === andaazId);
  return Boolean(a) && (q.status !== "published" || a!.status === "ai_estimated");
}

/**
 * Keeper-only (the caller checks the role). rungId null = "yes, the AI estimate is right". Records HOW she arrived at the answer
 * (sealed from scratch, confirmed the estimate, or corrected it): that is what the agreement measure is built on.
 */
export function sealAndaaz(q: Quest, andaazId: string, rungId: string | null, sub: string, at: string): Quest {
  const a = q.andaaz.find((x) => x.id === andaazId);
  if (!a) throw new Error("unknown amount");
  if (!sealable(q, andaazId)) throw new Error("This quest is published. Its amounts are locked.");
  const rung = rungId ?? a.aiGuess?.rungId ?? null;
  if (rung === null) throw new Error("There is no AI estimate to confirm. Choose an amount.");
  if (!a.ladder.some((r) => r.id === rung)) throw new Error("rung not on this ladder");
  const via = a.aiGuess ? (a.aiGuess.rungId === rung ? "confirmed_ai" : "corrected_ai") : "sealed";
  const andaaz = q.andaaz.map<Andaaz>((x) =>
    x.id === andaazId ? { ...x, keeperSealed: { rungId: rung, sealedBy: sub, sealedAt: at, via }, status: "sealed" } : x);
  const next = refreshLevels({ ...q, andaaz, revision: q.revision + 1 });
  return { ...next, status: next.status === "published" ? "published" : canPublish(next).ok ? "ready" : "needs_review" };
}

/** Keeper-only: confirm every amount that is still an AI estimate, at the estimate. */
export function confirmAll(q: Quest, sub: string, at: string): Quest {
  const open = q.andaaz.filter((a) => a.status === "ai_estimated");
  if (!open.length) throw new Error("Nothing left to confirm: every amount is already Dadi's.");
  return open.reduce((acc, a) => sealAndaaz(acc, a.id, null, sub, at), q);
}

/** How often Dadi agreed with the AI. Only amounts she has verified count; rate is null until she has verified one. */
export function agreement(q: Quest): { estimated: number; verified: number; confirmed: number; corrected: number; rate: number | null } {
  const est = q.andaaz.filter((a) => a.aiGuess);
  const confirmed = est.filter((a) => a.keeperSealed?.via === "confirmed_ai").length;
  const corrected = est.filter((a) => a.keeperSealed?.via === "corrected_ai").length;
  const verified = confirmed + corrected;
  return { estimated: est.length, verified, confirmed, corrected, rate: verified ? Math.round((1000 * confirmed) / verified) / 10 : null };
}

/**
 * The amount to show and play against: Dadi's own if she has sealed it, else the AI estimate, and which one it is. Every screen
 * that shows an amount uses this so an estimate is never presented as if she had said it.
 */
export function amountOf(a: Andaaz): { rung: Rung; source: "dadi" | "ai_estimate" } | null {
  const sealed = sealedRung(a);
  if (sealed) return { rung: sealed, source: "dadi" };
  const g = a.aiGuess ? a.ladder.find((r) => r.id === a.aiGuess!.rungId) : undefined;
  return g ? { rung: g, source: "ai_estimate" } : null;
}

/** Keeper-only edit: reword a step, reject it, or bring it back. Rejected steps drop out of the publish gate. */
export function editLevel(q: Quest, n: number, patch: { title?: string; instruction?: string; rejected?: boolean }): Quest {
  const levels = q.levels.map((L) => {
    if (L.n !== n) return L;
    const next = { ...L };
    if (patch.title !== undefined) next.title = patch.title.slice(0, 80);
    if (patch.instruction !== undefined) next.instruction = patch.instruction;
    if (patch.rejected === true) next.status = "rejected";
    if (patch.rejected === false && next.status === "rejected") next.status = "needs_review";
    return next;
  });
  const next = refreshLevels({ ...q, levels, revision: q.revision + 1 });
  return { ...next, status: next.status === "published" ? "published" : canPublish(next).ok ? "ready" : "needs_review" };
}

export function sealedRung(a: Andaaz) {
  return a.keeperSealed ? a.ladder.find((r) => r.id === a.keeperSealed!.rungId) ?? null : null;
}

// ---- phrases the lexicon did not list -------------------------------------------------------------------------
// Mirrors promote_candidate / dismiss_candidate / add_manual_amount in quest_builder.py. The caller checks the
// Keeper role. None of these ever sets an amount: a new item always starts unsealed and gets no AI guess.

export const LADDER_KINDS = Object.keys(ladders) as LadderKind[];

export function ladderOf(kind: LadderKind): Rung[] {
  const rungs = (ladders as Record<string, { label: string; value: number; unit: string }[]>)[kind];
  if (!rungs) throw new Error("unknown ladder");
  return rungs.map((r, i) => ({ id: `r${i + 1}`, ...r }));
}

function recount(q: Quest): Quest {
  const next = refreshLevels({ ...q, revision: q.revision + 1 });
  return { ...next, status: next.status === "published" ? "published" : canPublish(next).ok ? "ready" : "needs_review" };
}

function withNewAmount(q: Quest, a: { phrase: string; levelN: number; kind: LadderKind; ingredient: string | null; quote: string; audioRange: Andaaz["audioRange"]; origin: "suggested" | "keeper_added" }): { quest: Quest; id: string } {
  const phrase = a.phrase.trim();
  if (!phrase) throw new Error("phrase is empty");
  const lvl = q.levels.find((L) => L.n === a.levelN);
  if (!lvl) throw new Error("no such step");
  const id = `a${String(q.andaaz.length + 1).padStart(2, "0")}`;
  const item: Andaaz = {
    id, n: q.andaaz.length + 1, cueId: "keeper_added", spokenPhrase: phrase.slice(0, 80), quote: a.quote, audioRange: a.audioRange,
    visualRange: lvl.visualRange, ingredient: (a.ingredient ?? "").trim() || lvl.ingredient, ladderKind: a.kind, ladder: ladderOf(a.kind),
    aiGuess: null, keeperSealed: null, status: "needs_seal", levelN: a.levelN, origin: a.origin,
  };
  const levels = q.levels.map((L) => (L.n === a.levelN ? { ...L, andaazRefs: [...L.andaazRefs, id] } : L));
  return { quest: { ...q, levels, andaaz: [...q.andaaz, item] }, id };
}

const openCandidate = (q: Quest, id: string): Candidate => {
  const c = (q.candidates ?? []).find((x) => x.id === id);
  if (!c || c.status !== "suggested") throw new Error("no such open suggestion");
  return c;
};

export function promoteCandidate(q: Quest, candidateId: string, kind: LadderKind, ingredient: string | null = null): Quest {
  const c = openCandidate(q, candidateId);
  const { quest, id } = withNewAmount(q, { phrase: c.text, levelN: c.levelN, kind, ingredient, quote: c.quote, audioRange: c.audioRange, origin: "suggested" });
  return recount({ ...quest, candidates: (q.candidates ?? []).map((x) => (x.id === candidateId ? { ...x, status: "added" as const, addedAs: id } : x)) });
}

export function dismissCandidate(q: Quest, candidateId: string): Quest {
  openCandidate(q, candidateId);
  return recount({ ...q, candidates: (q.candidates ?? []).map((x) => (x.id === candidateId ? { ...x, status: "dismissed" as const } : x)) });
}

export function addManualAmount(q: Quest, phrase: string, levelN: number, kind: LadderKind, ingredient: string | null = null): Quest {
  const lvl = q.levels.find((L) => L.n === levelN);
  if (!lvl) throw new Error("no such step");
  if (!measurable(lvl)) throw new Error("That step only stirs, waits, prepares or serves, so it has no amount. Amounts belong to steps that add an ingredient.");
  const { quest } = withNewAmount(q, { phrase, levelN, kind, ingredient, quote: lvl.quote, audioRange: lvl.audioRange ?? lvl.visualRange!, origin: "keeper_added" });
  return recount(quest);
}
