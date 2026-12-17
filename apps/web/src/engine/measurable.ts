// Which steps can have an amount. The same rule is enforced by the server (QuestRules.measurable) and the pipeline.
// Only a step that puts something in has one. Preparing and serving never do. Stirring or waiting does only when the step
// also names an ingredient ("add the cardamom and stir"); a plain stir has none.
import type { Level } from "../data/types";

export function measurable(level: Pick<Level, "category" | "ingredient">): boolean {
  const cat = level.category ?? "other";
  if (cat === "serve" || cat === "prep") return false;
  if (cat === "stir" || cat === "wait") return Boolean((level.ingredient ?? "").trim());
  return true;
}
