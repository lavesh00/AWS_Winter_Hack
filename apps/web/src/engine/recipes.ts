/** Naming recipes for people. The server's ids are for machines; nobody should ever have to read one. */
export interface RecipeRef { questId: string; title?: string | null; status?: string | null; addedAt?: string | null }

const ID_LIKE = /^(q-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A title worth showing, or null when it is empty or just an upload id (older recipes were saved that way). */
export function cleanTitle(title: string | null | undefined): string | null {
  const t = (title ?? "").trim();
  return t && !ID_LIKE.test(t) ? t : null;
}

export function whenText(iso: string | null | undefined, locale = "en-IN"): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d);
}

/** "Gajar ka Halwa, 18 Dec, 7:41 pm". Two recipes with the same title are told apart by the time. */
export function recipeName(q: RecipeRef): string {
  const t = cleanTitle(q.title) ?? "Recipe";
  const w = whenText(q.addedAt);
  return w ? `${t}, ${w}` : t;
}

export const newestFirst = <T extends RecipeRef>(list: readonly T[]): T[] =>
  [...list].sort((a, b) => (b.addedAt ?? "").localeCompare(a.addedAt ?? ""));

/** The recipe to open by default: the newest one that is ready to play, else the newest that is waiting for a check, else any. */
export function pickLatest<T extends RecipeRef>(list: readonly T[]): T | null {
  const sorted = newestFirst(list);
  return sorted.find((q) => q.status === "published") ?? sorted.find((q) => q.status === "needs_review" || q.status === "ready") ?? sorted[0] ?? null;
}

export const statusWords = (status: string | null | undefined): string =>
  status === "published" ? "ready to play" : status === "needs_review" || status === "ready" ? "waiting for Dadi" : status === "PROCESSING" ? "being made" : "not ready";
