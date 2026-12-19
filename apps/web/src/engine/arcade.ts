// Rasoi Arcade: the recipe played level by level with the right amounts. Mirror of services/api engine/ArcadeRules.java and the
// rules in http/ArcadeRoutes.java; both run contracts/arcade-vectors.json. In live mode the SERVER holds the targets and scores;
// this file is what the browser-only sandbox runs, and it also builds the same stage list the server sends.
import { measurable } from "./measurable";
import type { Andaaz, Quest, Rung } from "../data/types";
import { toLiters, type Settings } from "./measures";
import { amountOf } from "./quest";

export interface Band { id: "Perfect" | "Shabaash" | "Close" | "Andaaz" | "Far"; labelHi: string; points: number }
const PERFECT: Band = { id: "Perfect", labelHi: "एकदम सही", points: 100 };
const SHABAASH: Band = { id: "Shabaash", labelHi: "शाबाश", points: 80 };
const CLOSE: Band = { id: "Close", labelHi: "करीब", points: 50 };
const ANDAAZ: Band = { id: "Andaaz", labelHi: "अंदाज़ा", points: 20 };
const FAR: Band = { id: "Far", labelHi: "दूर", points: 0 };
export const BASE_XP = 20, BONUS_XP = 40;

/** Within 10% of the target is perfect, 25% shabaash, 50% close, 100% andaaz, beyond that far. Nothing poured is far. */
export function band(pouredL: number, targetL: number): Band {
  if (!(pouredL > 0) || !(targetL > 0)) return FAR;
  const e = Math.abs(pouredL - targetL) / targetL;
  if (e <= 0.1 + 1e-9) return PERFECT;
  if (e <= 0.25 + 1e-9) return SHABAASH;
  if (e <= 0.5 + 1e-9) return CLOSE;
  if (e <= 1 + 1e-9) return ANDAAZ;
  return FAR;
}

/** 20 for finishing a recipe plus up to 40 for accuracy. Paid once per recipe per person. */
export function xp(points: number, max: number): number {
  if (max <= 0) return BASE_XP;
  return BASE_XP + Math.floor((BONUS_XP * Math.max(0, Math.min(points, max))) / max);
}

export interface PourScale { unit: string; max: number; step: number }
/** The scale a pour is made on: the ladder's own unit, up to twice its largest rung, in steps of half its smallest. */
export function scaleOf(a: Andaaz): PourScale {
  const unit = a.ladder[0].unit;
  const same = a.ladder.filter((r) => r.unit === unit).map((r) => r.value);
  const lo = Math.min(...same), hi = Math.max(...same);
  return { unit, max: Math.round(hi * 2 * 100) / 100, step: Math.max(0.05, Math.round(lo * 50) / 100) };
}

export interface Answer {
  andaazId: string; levelN: number; poured: { value: number; unit: string };
  target: { label: string; value: number; unit: string; source: "dadi" | "ai_estimate" };
  band: Band["id"]; bandHi: string; points: number;
}
export interface Play { run: number; answers: Answer[]; stirs: Record<string, number>; finished: boolean; total: number; max: number; xp: number }
export const emptyPlay = (run = 1): Play => ({ run, answers: [], stirs: {}, finished: false, total: 0, max: 0, xp: 0 });

export interface Stage {
  n: number; title: string; instruction: string; category: string; ingredient: string | null; quote: string; timerSec: number | null;
  checkpoint: string | null; kind: "pour" | "stir" | "watch";
  /** Where in the family's video this step happens, so Dadi's hands can be shown for it. */
  clip?: { startS: number; endS: number } | null;
  pours: { andaazId: string; phrase: string; ingredient: string | null; unit: string; max: number; step: number }[];
}

const hasTarget = (a: Andaaz | undefined): a is Andaaz => Boolean(a && amountOf(a));

/** The same stage list the server's GET /quests/{id}/arcade sends: no targets, only what is needed to play. */
export function stagesOf(q: Quest): Stage[] {
  return q.levels.filter((L) => L.status !== "rejected").map((L) => {
    const pours = (measurable(L) ? L.andaazRefs : []).map((id) => q.andaaz.find((a) => a.id === id)).filter(hasTarget).map((a) => {
      const s = scaleOf(a);
      return { andaazId: a.id, phrase: a.spokenPhrase, ingredient: a.ingredient, unit: s.unit, max: s.max, step: s.step };
    });
    const kind: Stage["kind"] = pours.length ? "pour" : L.category === "stir" || L.category === "wait" ? "stir" : "watch";
    return { n: L.n, title: L.title, instruction: L.instruction, category: L.category, ingredient: L.ingredient, quote: L.quote, timerSec: L.timerSec,
      checkpoint: L.checkpoint?.seen ?? L.checkpoint?.text ?? null, clip: L.clip ?? L.visualRange ?? null, kind, pours };
  });
}

export const pourTargets = (q: Quest): Andaaz[] => stagesOf(q).flatMap((s) => s.pours.map((p) => q.andaaz.find((a) => a.id === p.andaazId)!));

export type Outcome<T> = ({ ok: true } & T) | { ok: false; error: string };

export function answer(q: Quest, play: Play, andaazId: string, value: number, s: Settings): Outcome<{ play: Play; result: Answer }> {
  const a = q.andaaz.find((x) => x.id === andaazId);
  const t = a ? amountOf(a) : null;
  if (!a || !t) return { ok: false, error: "There is no amount to pour for that step." };
  if (play.finished) return { ok: false, error: "This run is finished. Start a new one." };
  const sc = scaleOf(a);
  if (!Number.isFinite(value) || value < 0 || value > sc.max) return { ok: false, error: `Pour between 0 and ${sc.max} ${sc.unit}.` };
  if (play.answers.some((x) => x.andaazId === andaazId)) return { ok: false, error: "You already poured for this step in this run." };
  const pouredL = toLiters(value, sc.unit, s), targetL = toLiters(t.rung.value, t.rung.unit, s);
  if (pouredL === null || targetL === null) return { ok: false, error: "This amount cannot be measured." };
  const b = band(pouredL, targetL);
  const result: Answer = { andaazId, levelN: a.levelN, poured: { value, unit: sc.unit },
    target: { label: t.rung.label, value: t.rung.value, unit: t.rung.unit, source: t.source }, band: b.id, bandHi: b.labelHi, points: b.points };
  return { ok: true, play: { ...play, answers: [...play.answers, result] }, result };
}

export function stir(q: Quest, play: Play, levelN: number, zonePct: number): Outcome<{ play: Play }> {
  const L = q.levels.find((x) => x.n === levelN && x.status !== "rejected");
  if (!L) return { ok: false, error: "No such step." };
  if (play.finished) return { ok: false, error: "This run is finished. Start a new one." };
  if (String(levelN) in play.stirs) return { ok: false, error: "You already stirred that step in this run." };
  const pct = Math.max(0, Math.min(100, Math.round(zonePct)));
  return { ok: true, play: { ...play, stirs: { ...play.stirs, [String(levelN)]: pct } } }; // shown, never paid
}

export function finish(q: Quest, play: Play): Outcome<{ play: Play }> {
  if (play.finished) return { ok: true, play };
  const targets = pourTargets(q);
  const open = targets.find((a) => !play.answers.some((x) => x.andaazId === a.id));
  if (open) return { ok: false, error: `Pour for every step before you finish: "${open.spokenPhrase}" is still open.` };
  const total = play.answers.reduce((n, x) => n + x.points, 0), max = targets.length * 100;
  return { ok: true, play: { ...play, finished: true, total, max, xp: xp(total, max) } };
}

export const restartPlay = (play: Play): Play => emptyPlay(play.run + (play.answers.length || Object.keys(play.stirs).length ? 1 : 0));
export type { Rung };
