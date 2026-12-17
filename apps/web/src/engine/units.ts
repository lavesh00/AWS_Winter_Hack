// Dadi Units: a per-Keeper dictionary built ONLY from amounts the Keeper sealed.
// "Dadi's thoda sa ghee = 2.5 +/- 0.5 tbsp, 3 samples". No model contributes a number.

export interface UnitSample { cueId: string; ingredient: string | null; value: number; unit: string; questId: string }
export interface UnitEntry {
  key: string; cueId: string; ingredient: string | null; unit: string;
  samples: number; mean: number; spread: number; // spread = half the range
}

export function buildDictionary(samples: UnitSample[]): UnitEntry[] {
  const groups = new Map<string, UnitSample[]>();
  for (const s of samples) {
    const key = `${s.cueId}|${s.ingredient ?? "?"}|${s.unit}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.entries()].map(([key, g]) => {
    const vals = g.map((s) => s.value);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    return { key, cueId: g[0].cueId, ingredient: g[0].ingredient, unit: g[0].unit, samples: g.length,
      mean: Math.round(mean * 100) / 100, spread: (Math.max(...vals) - Math.min(...vals)) / 2 };
  }).sort((a, b) => b.samples - a.samples || a.key.localeCompare(b.key));
}

export function describe(e: UnitEntry, phrase: string): string {
  const spread = e.samples > 1 ? ` ± ${e.spread}` : "";
  return `${phrase}${e.ingredient ? ` ${e.ingredient}` : ""} = ${e.mean}${spread} ${e.unit}, ${e.samples} sample${e.samples === 1 ? "" : "s"}`;
}
