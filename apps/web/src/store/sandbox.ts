// Judge Demo sandbox. Everything here runs in the browser, on the same rules code the server will use.
// State is kept in localStorage and mirrored between tabs with BroadcastChannel, so two tabs (or two
// phones on one machine) behave like two devices. It is NOT a network room: the UI says so.
import { useSyncExternalStore } from "react";
// The sandbox starts where the upload pipeline would leave a quest: published, every amount an AI estimate, nothing sealed by Dadi.
// (gajar-halwa.quest.json is the manual path: the same recipe with nothing estimated, kept for the tests and the no-AI fallback.)
import questJson from "../data/gajar-halwa.auto.quest.json";
import type { Quest } from "../data/types";
import { apply, newRoom, recordDenied, RoomError, type Actor, type Command, type Role, type RoomState } from "../engine/room";
import type { LiveInfo, ServerView } from "../live/mirror";
import { LIVE } from "../live/config";
import { emptyLedger, grant, type LedgerState } from "../engine/ledger";
import { actionId, FLAT_XP, levelXp } from "../engine/rules";
import { addManualAmount, agreement, canPublish, confirmAll, dismissCandidate, editLevel, promoteCandidate, sealable, sealAndaaz } from "../engine/quest";
import * as arcadeRules from "../engine/arcade";
import type { LadderKind } from "../data/types";
import { addChoice } from "../engine/choices";
import { defaultSettings, validKatori, type Settings } from "../engine/measures";
import { emptyBoss, review, submitPhoto, type BossState } from "../engine/boss";
import { canDelete, register, remove, sweep, type Candidate, type ConsentId, type MediaRecord } from "../engine/media";

export type PersonaId = "dadi" | "riya" | "kabir";
export const FAMILY_ID = "sample-sharma";
export const PERSONAS: Record<PersonaId, { name: string; sub: string; role: Role; line: string }> = {
  dadi: { name: "Dadi", sub: "dadi", role: "KEEPER", line: "Keeper. Seals amounts, reveals, publishes." },
  riya: { name: "Riya", sub: "riya", role: "LEARNER", line: "Learner. Guesses, cooks, earns XP." },
  kabir: { name: "Kabir", sub: "kabir", role: "LEARNER", line: "Learner. A cousin, for a second guess." },
};

export interface Run { n: number; done: number[]; onPaceStreak: number; startedAt: Record<number, number>; finished: boolean }
export interface Sandbox {
  v: 1; seedFp: string; rev: number; quest: Quest; room: RoomState;
  runs: Record<string, Run>;
  counters: { awardAttempts: number; duplicatesPrevented: number };
  forgeReplays: number;
  media: MediaRecord[];
  boss: Record<string, BossState>; // per cook (learner sub)
  arcade?: Record<string, arcadeRules.Play>; // per player (sub): the current Rasoi Arcade run
  settings: Settings; // kitchen measures; katori size is the family's, not a standard
  /** Live mode only: the server's own view of the room (it knows the guess count; the browser does not) and connection details. */
  view?: ServerView;
  live?: LiveInfo;
}

const KEY = "thodasa.sandbox.v1";
// A regenerated sample quest must not be shadowed by a stale copy saved in localStorage.
const SEED_FP = String(JSON.stringify(questJson).length);
const PERSONA_KEY = "thodasa.persona";

function initial(): Sandbox {
  const quest = questJson as unknown as Quest;
  const rounds = quest.andaaz.map((a) => ({ andaazId: a.id, spokenPhrase: a.spokenPhrase, ladder: a.ladder }));
  return {
    v: 1, seedFp: SEED_FP, rev: 1, quest, room: newRoom("HALWA7", FAMILY_ID, rounds, emptyLedger()),
    runs: {}, counters: { awardAttempts: 0, duplicatesPrevented: 0 }, forgeReplays: 0, media: [], boss: {}, settings: defaultSettings(),
  };
}

// Live mode never reads the browser sandbox: the server is the only source of truth.
let state: Sandbox = LIVE ? initial() : load();
let persona: PersonaId = (sessionStorage.getItem(PERSONA_KEY) as PersonaId) || "riya";
const listeners = new Set<() => void>();
const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("thodasa-sandbox") : null;

function load(): Sandbox {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Sandbox;
      if (s.v === 1 && s.seedFp === SEED_FP) {
        const media = sweep(s.media ?? [], new Date().toISOString()); // older saves have no media list
        return { ...s, media, boss: s.boss ?? {}, settings: s.settings ?? defaultSettings() };
      }
    }
  } catch { /* fall through to a fresh sandbox */ }
  return initial();
}

function emit() { listeners.forEach((l) => l()); }
function commit(next: Sandbox) {
  state = { ...next, rev: state.rev + 1 };
  // A quest loaded from a file lives in this tab only: never saved, never sent to other tabs, gone on reload.
  const sample = state.quest.questId === (questJson as unknown as Quest).questId;
  if (sample) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: still works in memory */ }
    channel?.postMessage(state);
  }
  emit();
}
channel?.addEventListener("message", (e: MessageEvent<Sandbox>) => {
  if (!LIVE && e.data?.v === 1 && e.data.rev > state.rev) { state = e.data; emit(); }
});

export const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const useSandbox = () => useSyncExternalStore(subscribe, () => state);
export const usePersona = () => useSyncExternalStore(subscribe, () => persona);
export const getState = () => state;

export function setPersona(p: PersonaId) { persona = p; sessionStorage.setItem(PERSONA_KEY, p); emit(); }
export const currentPersona = () => persona;

/** Live mode: put what the server said in place of the state. Not saved anywhere. */
export function setLiveState(next: Sandbox) { state = next; emit(); }
export function liveBase(): Sandbox { return state; }

export interface Who { sub: string; name: string; role: Role }
let whoMemo: Who | null = null;
/** Who is acting. In the sandbox that is the chosen persona; in live mode it is the signed-in person as the server sees them. */
export function whoNow(): Who {
  let next: Who;
  if (LIVE) {
    const m = state.live?.me;
    next = m ? { sub: m.sub, name: m.name || "You", role: m.role } : { sub: "", name: "", role: "LEARNER" };
  } else {
    const p = PERSONAS[persona];
    next = { sub: p.sub, name: p.name, role: p.role };
  }
  if (whoMemo && whoMemo.sub === next.sub && whoMemo.name === next.name && whoMemo.role === next.role) return whoMemo;
  whoMemo = next;
  return next;
}
export const useWho = () => useSyncExternalStore(subscribe, whoNow);
/** A person's first name for display. */
export function nameOf(sub: string): string {
  if (LIVE && state.live) return state.live.names[sub] ?? (sub === state.live.me.sub ? state.live.me.name ?? "You" : "Someone in the family");
  return PERSONAS[sub as PersonaId]?.name ?? sub;
}
export function actor(p: PersonaId = persona): Actor { return { sub: PERSONAS[p].sub, role: PERSONAS[p].role, familyId: FAMILY_ID }; }
/** Show a quest file made on this machine (for example by scripts/forge_real.py). In this tab only; a reload brings the sample back. */
export function loadQuestInTab(q: Quest) {
  if (LIVE) return;
  const rounds = q.andaaz.map((a) => ({ andaazId: a.id, spokenPhrase: a.spokenPhrase, ladder: a.ladder }));
  state = { ...initial(), quest: q, room: newRoom("HALWA7", FAMILY_ID, rounds, emptyLedger()), rev: state.rev + 1 };
  emit();
}
export function reset() { state = { ...initial(), rev: state.rev + 1 }; localStorage.setItem(KEY, JSON.stringify(state)); channel?.postMessage(state); emit(); }

const now = () => new Date().toISOString();
export type Result = { ok: true; note?: string } | { ok: false; error: string };

function denied(s: Sandbox, a: Actor, command: string, reason: string): Sandbox {
  return { ...s, room: { ...s.room, audit: [...s.room.audit, { at: now(), sub: a.sub, role: a.role, command, allowed: false, reason }] } };
}

export function send(cmd: Command): Result {
  const a = actor();
  const env = { key: crypto.randomUUID(), actor: a, cmd, now: now() };
  try {
    const out = apply(state.room, env);
    let next: Sandbox = { ...state, room: out.state };
    if (cmd.type === "REVEAL" && !out.replay) {
      const i = out.state.roundIndex;
      const sealed = out.state.sealed[i];
      const dupes = (out.state.results[i] ?? []).filter((r) => r.duplicate).length;
      const aid = out.state.rounds[i].andaazId;
      next = { ...next, quest: sealable(state.quest, aid) ? sealAndaaz(state.quest, aid, sealed.rungId, sealed.by, sealed.at) : state.quest,
        counters: { ...state.counters, duplicatesPrevented: state.counters.duplicatesPrevented + dupes } };
    }
    commit(next);
    return { ok: true, note: out.replay ? "Already done. Nothing changed." : undefined };
  } catch (e) {
    if (e instanceof RoomError) {
      commit({ ...state, room: recordDenied(state.room, env, e.message) });
      return { ok: false, error: e.message };
    }
    throw e;
  }
}

function award(s: Sandbox, sub: string, id: string, amount: number, reason: string): { s: Sandbox; granted: number } {
  const g = grant(s.room.ledger, { actionId: id, sub, amount, reason }, now());
  return {
    granted: g.granted,
    s: { ...s, room: { ...s.room, ledger: g.state },
      counters: { awardAttempts: s.counters.awardAttempts + 1, duplicatesPrevented: s.counters.duplicatesPrevented + (g.duplicate ? 1 : 0) } },
  };
}

/** Keeper seals an amount outside a game round (review screen). */
export function sealDirect(andaazId: string, rungId: string): Result {
  const a = actor();
  if (a.role !== "KEEPER") {
    commit(denied(state, a, "SEAL_AMOUNT", `${a.role} may not seal amounts`));
    return { ok: false, error: "Only the Keeper can seal an amount." };
  }
  try { commit({ ...state, quest: sealAndaaz(state.quest, andaazId, rungId, a.sub, now()) }); } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not seal that." }; }
  return { ok: true };
}

/** Dadi checks an AI estimate: rungId null = "yes, that is right"; a rung = "no, it is this". Works on a published quest. */
export function verifyAmount(andaazId: string, rungId: string | null): Result {
  const a = actor();
  if (a.role !== "KEEPER") {
    commit(audited(state, a, "VERIFY_AMOUNT", false, `${a.role} may not verify amounts`));
    return { ok: false, error: "Only the Keeper can check an amount." };
  }
  const item = state.quest.andaaz.find((x) => x.id === andaazId);
  if (!item) return { ok: false, error: "Unknown amount." };
  if (item.status !== "ai_estimated") return { ok: false, error: "That amount is not waiting for a check." };
  try {
    const next = { ...state, quest: sealAndaaz(state.quest, andaazId, rungId, a.sub, now()) };
    commit(verifiedXp(audited(next, a, "VERIFY_AMOUNT", true, `${andaazId} ${rungId ? "corrected to " + rungId : "confirmed"}`), a.sub));
    return { ok: true };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not verify that." }; }
}

export function verifyAll(): Result {
  const a = actor();
  if (a.role !== "KEEPER") {
    commit(audited(state, a, "VERIFY_ALL", false, `${a.role} may not verify amounts`));
    return { ok: false, error: "Only the Keeper can check amounts." };
  }
  try {
    const next = { ...state, quest: confirmAll(state.quest, a.sub, now()) };
    commit(verifiedXp(audited(next, a, "VERIFY_ALL", true, "every remaining AI estimate confirmed"), a.sub));
    return { ok: true };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not verify that." }; }
}

/** An uploaded quest is published by the pipeline, so nobody pressed Publish: Dadi's first check is what makes it a family quest. */
function verifiedXp(s: Sandbox, sub: string): Sandbox {
  return agreement(s.quest).verified > 0
    ? award(s, sub, actionId.createQuest(s.quest.questId), FLAT_XP.createFamilyQuest, "Verified a family quest").s : s;
}

// ---- Rasoi Arcade (browser-only sandbox; live mode asks the server) -------------------------------------------
const playOf = (sub: string): arcadeRules.Play => state.arcade?.[sub] ?? arcadeRules.emptyPlay();
export const arcadePlay = (sub: string) => playOf(sub);
function setPlay(s: Sandbox, sub: string, play: arcadeRules.Play): Sandbox { return { ...s, arcade: { ...(s.arcade ?? {}), [sub]: play } }; }

export function arcadeAnswer(andaazId: string, value: number): { ok: true; result: arcadeRules.Answer } | { ok: false; error: string } {
  const a = actor();
  if (state.quest.status !== "published") return { ok: false, error: "This recipe is not open for play yet." };
  const r = arcadeRules.answer(state.quest, playOf(a.sub), andaazId, value, state.settings);
  if (!r.ok) return r;
  commit(setPlay(state, a.sub, r.play));
  return { ok: true, result: r.result };
}

export function arcadeStir(levelN: number, zonePct: number): Result {
  const a = actor();
  const r = arcadeRules.stir(state.quest, playOf(a.sub), levelN, zonePct);
  if (!r.ok) return r;
  commit(setPlay(state, a.sub, r.play));
  return { ok: true };
}

export function arcadeFinish(): Result & { xp?: number; play?: arcadeRules.Play } {
  const a = actor();
  const r = arcadeRules.finish(state.quest, playOf(a.sub));
  if (!r.ok) return r;
  const wasFinished = playOf(a.sub).finished;
  let next = setPlay(state, a.sub, r.play);
  let granted = 0;
  if (!wasFinished) {
    const g = award(next, a.sub, `QUEST#${state.quest.questId}#ARCADE#${a.sub}`, r.play.xp, "Rasoi Arcade");
    next = g.s; granted = g.granted;
  }
  commit(next);
  return { ok: true, xp: granted, play: r.play };
}

export function arcadeRestart(): Result {
  const a = actor();
  commit(setPlay(state, a.sub, arcadeRules.restartPlay(playOf(a.sub))));
  return { ok: true };
}

export function editLevelAs(n: number, patch: { title?: string; instruction?: string; rejected?: boolean }): Result {
  const a = actor();
  if (a.role !== "KEEPER") {
    commit(denied(state, a, "EDIT_LEVEL", `${a.role} may not edit steps`));
    return { ok: false, error: "Only the Keeper can edit or reject a step." };
  }
  if (state.quest.status === "published" && !state.quest.autoPublished) return { ok: false, error: "This quest is published. Steps are locked." };
  commit({ ...state, quest: editLevel(state.quest, n, patch) });
  return { ok: true };
}

/** Keeper-only edits for phrases the lexicon did not list. Each is audited, none can set an amount. */
function keeperQuestEdit(command: string, edit: (q: Sandbox["quest"]) => Sandbox["quest"], detail: string): Result {
  const a = actor();
  if (a.role !== "KEEPER") {
    commit(audited(state, a, command, false, `${a.role} may not change the amounts list`));
    return { ok: false, error: "Only the Keeper can add or dismiss amounts." };
  }
  if (state.quest.status === "published") return { ok: false, error: "This quest is published. The amounts list is locked." };
  try {
    commit(audited({ ...state, quest: edit(state.quest) }, a, command, true, detail));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not do that." };
  }
}

/** Keeper adds her own choice to an amount's ladder, e.g. 6 tbsp when the generated choices stop at 4. */
export function addChoiceAs(andaazId: string, value: number, unit: string): Result {
  const a = actor();
  if (a.role !== "KEEPER") {
    commit(audited(state, a, "ADD_CHOICE", false, `${a.role} may not add choices`));
    return { ok: false, error: "Only the Keeper can add a choice." };
  }
  const r = addChoice(state.quest, state.room, andaazId, value, unit, state.settings);
  if (!r.ok) return { ok: false, error: r.error };
  commit(audited({ ...state, quest: r.quest, room: r.room }, a, "ADD_CHOICE", true, `${r.rung.label} added to ${andaazId}`));
  return { ok: true };
}

/** Keeper sets how big her katori is, in litres. It changes how katori amounts are shown, never any sealed amount. */
export function setKatoriLitres(litres: number): Result {
  const a = actor();
  if (a.role !== "KEEPER") {
    commit(audited(state, a, "SET_KATORI", false, `${a.role} may not change kitchen measures`));
    return { ok: false, error: "Only the Keeper can set the katori size." };
  }
  if (!validKatori(litres)) return { ok: false, error: "A katori is between 0.05 and 0.5 litres. Check the number." };
  commit(audited({ ...state, settings: { ...state.settings, katoriL: litres } }, a, "SET_KATORI", true, `katori = ${litres} L`));
  return { ok: true };
}

export const addSuggestion = (id: string, kind: LadderKind, ingredient: string | null) =>
  keeperQuestEdit("ADD_SUGGESTED_AMOUNT", (q) => promoteCandidate(q, id, kind, ingredient), `suggestion ${id} added as ${kind} amount`);
export const dismissSuggestion = (id: string) =>
  keeperQuestEdit("DISMISS_SUGGESTION", (q) => dismissCandidate(q, id), `suggestion ${id} dismissed`);
export const addAmountByHand = (phrase: string, levelN: number, kind: LadderKind, ingredient: string | null) =>
  keeperQuestEdit("ADD_AMOUNT_BY_HAND", (q) => addManualAmount(q, phrase, levelN, kind, ingredient), `"${phrase.trim().slice(0, 40)}" added to step ${levelN}`);

export function publish(): Result {
  const a = actor();
  if (a.role !== "KEEPER") {
    commit(denied(state, a, "PUBLISH", `${a.role} may not publish`));
    return { ok: false, error: "Only the Keeper can publish." };
  }
  if (state.quest.status === "published") return { ok: false, error: "Already published." };
  const gate = canPublish(state.quest);
  if (!gate.ok) return { ok: false, error: gate.reasons[0] };
  const { s } = award({ ...state, quest: { ...state.quest, status: "published" } }, a.sub,
    actionId.createQuest(state.quest.questId), FLAT_XP.createFamilyQuest, "Created family quest");
  commit(s);
  return { ok: true };
}

const runOf = (sub: string): Run => state.runs[sub] ?? { n: 1, done: [], onPaceStreak: 0, startedAt: {}, finished: false };

export function startLevel(n: number) {
  const a = actor(); const r = runOf(a.sub);
  if (r.startedAt[n]) return;
  commit({ ...state, runs: { ...state.runs, [a.sub]: { ...r, startedAt: { ...r.startedAt, [n]: Date.now() } } } });
}

/** On pace = not rushed (timer reached) and not abandoned (within 2x). Slow cooks still get the base XP, just no combo. */
export function completeLevel(n: number, elapsedSec: number): Result & { xp?: number } {
  const a = actor(); const r = runOf(a.sub);
  const L = state.quest.levels.find((x) => x.n === n);
  if (!L || L.status === "rejected") return { ok: false, error: "No such level." };
  if (state.quest.status !== "published") return { ok: false, error: "Dadi has not published this quest yet." };
  const timer = L.timerSec;
  if (timer && elapsedSec < timer * 0.9) return { ok: false, error: "Let the timer finish first. Careful cooking is the point." };
  const onPace = !timer || elapsedSec <= timer * 2;
  const streak = onPace ? r.onPaceStreak : 0;
  const base = 40;
  const want = onPace ? levelXp(streak) : base;
  let { s, granted } = award(state, a.sub, actionId.level(state.quest.questId, n, r.n, a.sub), want, onPace && streak ? `Level ${n} (combo)` : `Level ${n}`);
  const done = r.done.includes(n) ? r.done : [...r.done, n];
  const live = state.quest.levels.filter((x) => x.status !== "rejected").length;
  let finished = r.finished;
  if (!finished && done.length >= live) {
    finished = true;
    const f = award(s, a.sub, actionId.finish(state.quest.questId, r.n, a.sub), FLAT_XP.finishQuest, "Finished quest");
    s = f.s; granted += f.granted;
  }
  commit({ ...s, runs: { ...s.runs, [a.sub]: { ...r, done, finished, onPaceStreak: r.done.includes(n) ? r.onPaceStreak : streak + (onPace ? 1 : 0) } } });
  return { ok: true, xp: granted };
}

function audited(s: Sandbox, a: Actor, command: string, allowed: boolean, reason: string): Sandbox {
  return { ...s, room: { ...s.room, audit: [...s.room.audit, { at: now(), sub: a.sub, role: a.role, command, allowed, reason }] } };
}

/**
 * Add a clip to the sandbox. Metadata only: the file itself is never read into storage and never sent
 * anywhere. In the deployed app this is where the API would return a presigned S3 PUT.
 */
export function addMedia(c: Candidate, consent: readonly ConsentId[]): Result {
  const a = actor();
  const r = register(c, a.role, a.sub, consent, crypto.randomUUID(), now());
  if (!r.ok) {
    commit(audited(state, a, "ADD_MEDIA", false, r.reasons[0]));
    return { ok: false, error: r.reasons.join(" ") };
  }
  commit(audited({ ...state, media: [...state.media, r.record] }, a, "ADD_MEDIA", true, `consent ${r.record.consent.version}`));
  return { ok: true };
}

/** Delete a clip or withdraw consent for it. Same effect: the clip is gone and only a tombstone stays. */
export function deleteMedia(id: string, why: "delete" | "revoke"): Result {
  const a = actor();
  const m = state.media.find((x) => x.id === id);
  if (!m) return { ok: false, error: "No such clip." };
  if (!canDelete(m, a.role, a.sub)) {
    commit(audited(state, a, "DELETE_MEDIA", false, `${a.role} may not delete another person's clip`));
    return { ok: false, error: "Only the person who added it, or the Keeper, can delete this clip." };
  }
  const when = now();
  commit(audited({ ...state, media: state.media.map((x) => (x.id === id ? remove(x, when) : x)) }, a,
    why === "revoke" ? "REVOKE_CONSENT" : "DELETE_MEDIA", true, "clip removed, tombstone kept"));
  return { ok: true };
}

// Boss photos live only in memory of this tab (object URLs). They are never written to storage or sent anywhere.
const photos = new Map<string, string>();
export const bossPhotoUrl = (sub: string) => photos.get(sub) ?? null;
const bossLevel = () => Math.max(...state.quest.levels.filter((l) => l.status !== "rejected").map((l) => l.n));

export function submitBossPhoto(file: File): Result {
  const a = actor(); const r = runOf(a.sub);
  if (a.role === "KEEPER") return { ok: false, error: "Dadi judges the photo. Switch to a Learner to submit one." };
  const out = submitPhoto(state.boss[a.sub] ?? emptyBoss(), r.finished, { name: file.name, mime: file.type, sizeBytes: file.size }, now());
  if (!out.ok) return { ok: false, error: out.error };
  const old = photos.get(a.sub); if (old) URL.revokeObjectURL(old);
  photos.set(a.sub, URL.createObjectURL(file));
  commit(audited({ ...state, boss: { ...state.boss, [a.sub]: out.state } }, a, "BOSS_SUBMIT", true, "photo waiting for Keeper"));
  return { ok: true };
}

/** Keeper gives 0-3 stars to a cook's photo. XP only for improvement, and the grant is idempotent per (stars, run). */
export function reviewBoss(learnerSub: string, stars: number): Result & { xp?: number } {
  const a = actor();
  const b = state.boss[learnerSub] ?? emptyBoss();
  const out = review(b, a.role, a.sub, stars, now());
  if (!out.ok) {
    commit(audited(state, a, "BOSS_REVIEW", false, out.error));
    return { ok: false, error: out.error };
  }
  const run = runOf(learnerSub);
  let next: Sandbox = { ...state, boss: { ...state.boss, [learnerSub]: out.state } };
  let granted = 0;
  if (out.grant > 0) {
    const g = award(next, learnerSub, actionId.boss(state.quest.questId, bossLevel(), run.n, stars, learnerSub), out.grant, `Dadi Approval, ${stars} star${stars === 1 ? "" : "s"}`);
    next = g.s; granted = g.granted;
  }
  const url = photos.get(learnerSub); if (url) { URL.revokeObjectURL(url); photos.delete(learnerSub); }
  commit(audited(next, a, "BOSS_REVIEW", true, `${stars} stars to ${learnerSub}, +${granted} XP`));
  return { ok: true, xp: granted };
}

export const xpFor = (s: Sandbox, sub: string) =>
  Object.values((s.room.ledger as LedgerState).grants).filter((g) => g.sub === sub).reduce((n, g) => n + g.amount, 0);
