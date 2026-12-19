/**
 * "thoda sa" + "sugar" reads "thoda sa of sugar". But when the phrase caught from the transcript is the ingredient itself
 * ("sugar", "dry fruits"), adding " of sugar" gives "sugar of sugar". Leave the ingredient off when the phrase already says it.
 * Returns the text to append after the phrase: " of sugar", or "".
 */
export function ofIngredient(phrase: string, ingredient?: string | null): string {
  const ing = (ingredient ?? "").trim();
  if (!ing) return "";
  const p = phrase.toLowerCase();
  const i = ing.toLowerCase();
  if (p.includes(i) || i.includes(p.trim())) return "";
  return ` of ${ing}`;
}
