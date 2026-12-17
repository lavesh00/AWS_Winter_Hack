// Real-world measures: every spoon and katori choice can be shown in litres, and the Keeper can add a choice
// beyond the four that were generated. Pure functions; services/pipeline/thodasa/measures.py is the mirror and both
// run the same cases from contracts/measures-vectors.json.
//
// These sizes are DEFAULTS, not measurements of Dadi's kitchen:
//  - 1 tbsp = 15 ml and 1 tsp = 5 ml are the metric spoon sizes.
//  - A katori is not standardised (bowls from roughly 100 ml to 250 ml are all called a katori). The default is 0.15 L and the
//    Keeper sets her own. Until she does, every litre figure for a katori is labelled as the default.
import type { Rung } from "../data/types";

export const DEFAULT_KATORI_L = 0.15;
export const KATORI_RANGE_L = { min: 0.05, max: 0.5 } as const;
export const SPOON_ML = { tbsp: 15, tsp: 5 } as const;
export const CUSTOM_UNITS = ["tbsp", "tsp", "katori", "ml", "L"] as const;
export type CustomUnit = (typeof CUSTOM_UNITS)[number];

export const MAX_RUNGS = 8;
const MAX_LITRES = 5; // one choice larger than this is a typo, not a recipe
const EPS = 1e-9;

export interface Settings { katoriL: number }
export const defaultSettings = (): Settings => ({ katoriL: DEFAULT_KATORI_L });

export function validKatori(l: number): boolean {
  return Number.isFinite(l) && l >= KATORI_RANGE_L.min && l <= KATORI_RANGE_L.max;
}

/** Litres for an amount, or null when the unit is not a volume (a pinch or handful on its own has no size). */
export function toLiters(value: number, unit: string, s: Settings): number | null {
  switch (unit) {
    case "tbsp": return (value * SPOON_ML.tbsp) / 1000;
    case "tsp": return (value * SPOON_ML.tsp) / 1000;
    case "katori": return value * s.katoriL;
    case "ml": return value / 1000;
    case "L": return value;
    default: return null;
  }
}

const trim = (n: number, d: number) => Number(n.toFixed(d)).toString();

/** "60 ml (0.06 L)". Both are always shown: millilitres to pour, litres because that is the standard unit. */
export function formatVolume(liters: number): string {
  const ml = liters * 1000;
  const mlText = ml >= 1000 ? `${trim(liters, 2)} L` : `${trim(ml, ml < 10 ? 1 : 0)} ml`;
  if (ml >= 1000) return mlText;
  return `${mlText} (${trim(liters, liters < 0.01 ? 4 : 3)} L)`;
}

export function describeRung(r: Pick<Rung, "label" | "value" | "unit">, s: Settings): string {
  const l = toLiters(r.value, r.unit, s);
  return l === null ? r.label : `${r.label} = ${formatVolume(l)}`;
}

export const katoriNote = (s: Settings) =>
  `1 katori = ${formatVolume(s.katoriL)}${Math.abs(s.katoriL - DEFAULT_KATORI_L) < EPS ? " (default, not measured)" : ""}`;

export type AddResult = { ok: true; ladder: Rung[]; rung: Rung } | { ok: false; error: string };

/**
 * Add a Keeper-entered choice to a ladder. The new rung keeps every existing id (guesses refer to them), takes the next free
 * id, and is placed in order of real volume so "one step away" still means the neighbouring amount.
 */
export function addRung(ladder: Rung[], value: number, unit: string, s: Settings): AddResult {
  if (!(CUSTOM_UNITS as readonly string[]).includes(unit)) return { ok: false, error: "Choose tbsp, tsp, katori, ml or L." };
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: "Enter an amount greater than zero." };
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) return { ok: false, error: "Use at most two decimal places." };
  if (ladder.length >= MAX_RUNGS) return { ok: false, error: `A round can have at most ${MAX_RUNGS} choices.` };
  const liters = toLiters(value, unit, s);
  if (liters === null || liters > MAX_LITRES) return { ok: false, error: `That is more than ${MAX_LITRES} L. Check the number and unit.` };
  for (const r of ladder) {
    const l = toLiters(r.value, r.unit, s);
    if (l !== null && Math.abs(l - liters) < 1e-7) return { ok: false, error: `${r.label} is already a choice.` };
  }
  const nextId = `r${Math.max(0, ...ladder.map((r) => Number(r.id.slice(1)) || 0)) + 1}`;
  const rung: Rung = { id: nextId, label: `${trim(value, 2)} ${unit}`, value, unit, custom: true };
  const at = ladder.findIndex((r) => (toLiters(r.value, r.unit, s) ?? Infinity) > liters);
  const out = at === -1 ? [...ladder, rung] : [...ladder.slice(0, at), rung, ...ladder.slice(at)];
  return { ok: true, ladder: out, rung };
}
