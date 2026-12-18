import type { Quest } from "../data/types";

export const MAX_QUEST_BYTES = 2_000_000;
export type Imported = { ok: true; quest: Quest } | { ok: false; error: string };

/** Check a quest file the family made on their own machine before the sandbox shows it. Shape only: it cannot tell if the content is right. */
export function parseQuestFile(text: string): Imported {
  if (text.length > MAX_QUEST_BYTES) return { ok: false, error: "That file is too large to be a quest." };
  let q: any;
  try { q = JSON.parse(text); } catch { return { ok: false, error: "That file is not JSON." }; }
  if (!q || q.schema !== "thodasa.quest.v1") return { ok: false, error: "That is not a Thoda Sa quest file (schema thodasa.quest.v1)." };
  if (typeof q.questId !== "string" || typeof q.title !== "string") return { ok: false, error: "The quest has no id or title." };
  if (!Array.isArray(q.levels) || q.levels.length === 0) return { ok: false, error: "The quest has no steps." };
  if (!Array.isArray(q.andaaz)) return { ok: false, error: "The quest has no amounts list." };
  if (!q.levels.every((L: any) => Number.isInteger(L?.n) && typeof L.title === "string" && typeof L.quote === "string")) return { ok: false, error: "A step is missing its number, title or quote." };
  if (!q.andaaz.every((a: any) => typeof a?.id === "string" && Array.isArray(a.ladder) && a.ladder.length > 0 && Number.isInteger(a.levelN))) return { ok: false, error: "An amount is missing its id, ladder or step." };
  if (typeof q.scripted !== "boolean") return { ok: false, error: "The quest does not say whether it is scripted." };
  if (!Array.isArray(q.candidates)) q.candidates = [];
  return { ok: true, quest: q as Quest };
}
