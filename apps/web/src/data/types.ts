// Mirrors contracts/quest.schema.json (thodasa.quest.v1).
export interface Range { startS: number; endS: number }
export interface Rung { id: string; label: string; value: number; unit: string; custom?: true }

export interface Level {
  n: number; title: string; instruction: string;
  category: "prep" | "add" | "stir" | "wait" | "serve" | "other";
  ingredient: string | null; quote: string;
  audioRange: Range | null; visualRange: Range | null; clip: Range | null;
  timerSec: number | null; timerSource: "dadi_step_length" | null;
  andaazRefs: string[];
  checkpoint: { cueId: string; text: string; label: "visual match hint"; seen?: string } | null;
  reviewReasons: string[]; status: "ready" | "needs_review" | "rejected";
}

export type LadderKind = "spoon" | "pinch" | "handful" | "katori";

/** A phrase that looks like a vague amount but is not in the lexicon. Open ones block publishing. */
export interface Candidate {
  id: string; text: string; pattern: "opener_noun" | "half_unit" | "range_unit" | "by_feel" | "x_bhar"; reason: string;
  quote: string; audioRange: Range; levelN: number; suggestedLadder: LadderKind;
  status: "suggested" | "added" | "dismissed"; addedAs: string | null;
}

export interface AiGuess {
  rungId: string; label?: string; confidence: "low" | "medium" | "high"; source: "spoken" | "visual" | "family" | "default"; basis: string[];
}

export interface Andaaz {
  id: string; n: number; cueId: string; spokenPhrase: string; quote: string;
  audioRange: Range; visualRange: Range | null; ingredient: string | null;
  ladderKind: LadderKind; ladder: Rung[];
  origin?: "lexicon" | "suggested" | "keeper_added" | "video";
  /** The AI estimate: a proposal. Only keeperSealed is Dadi's answer. Null on the manual path. */
  aiGuess: AiGuess | null;
  keeperSealed: { rungId: string; sealedBy: string; sealedAt: string; via?: "sealed" | "confirmed_ai" | "corrected_ai" } | null;
  status: "needs_seal" | "ai_estimated" | "sealed" | "rejected"; levelN: number;
}

export interface Quest {
  schema: "thodasa.quest.v1"; questId: string; title: string; titleHi: string | null;
  sourceType: "LIVE_UPLOAD" | "CURATED_SAMPLE"; scripted: boolean;
  status: "needs_review" | "ready" | "published"; revision: number;
  /** true = published by the pipeline with AI-estimated amounts, no person involved. */
  autoPublished?: boolean;
  provenance: { transcriptBackend: string | null; timingGranularity: string | null; visualSource: "nova" | "template" | "manual" };
  warnings: string[]; levels: Level[]; andaaz: Andaaz[]; candidates?: Candidate[];
}

export interface ForgeStep { helper: string; service: string; status: "fixture" | "ran_local" | "ran_aws" | "fallback" | "not_run"; ms: number | null; note: string }
