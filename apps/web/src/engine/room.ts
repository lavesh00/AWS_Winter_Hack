// Thoda Sa? room: a small state machine.  LOBBY > OPEN > SEALED > REVEALED > DONE (per round).
// The reducer is pure. Authorisation is checked here (fail closed), never trusted from the UI.
// publicView() is the ONLY shape that may leave the server: it never carries the sealed amount
// before REVEALED and never shows other players' guesses before REVEALED.

import { actionId, FLAT_XP, guessXp } from "./rules";
import { grant, type LedgerState } from "./ledger";

export type Role = "KEEPER" | "LEARNER" | "FAMILY_ADMIN" | "JUDGE_DEMO";
export type Phase = "LOBBY" | "OPEN" | "SEALED" | "REVEALED" | "DONE";

export interface Rung { id: string; label: string; value: number; unit: string }
export interface RoundDef { andaazId: string; spokenPhrase: string; ladder: Rung[] }

export interface Guess { rungId: string; double: boolean; at: string }
export interface RoundResult { sub: string; distance: number; xp: number; duplicate: boolean }

export interface RoomState {
  code: string;
  familyId: string;
  version: number;
  phase: Phase;
  roundIndex: number; // -1 in LOBBY
  rounds: RoundDef[];
  guesses: Record<number, Record<string, Guess>>;
  sealed: Record<number, { rungId: string; by: string; at: string }>; // private until REVEALED
  results: Record<number, RoundResult[]>;
  seen: Record<string, true>; // idempotency keys
  ledger: LedgerState;
  audit: AuditRow[];
}

export interface AuditRow { at: string; sub: string; role: Role; command: string; allowed: boolean; reason: string }

export type Command =
  | { type: "OPEN_ROUND" }
  | { type: "SUBMIT_GUESS"; rungId: string; double: boolean }
  | { type: "SEAL"; rungId: string }
  | { type: "REVEAL" }
  | { type: "COMPLETE" };

export interface Actor { sub: string; role: Role; familyId: string }
export type Envelope = { key: string; actor: Actor; cmd: Command; now: string };

export class RoomError extends Error {
  constructor(public code: 400 | 403 | 404 | 409, message: string) { super(message); }
}

export function newRoom(code: string, familyId: string, rounds: RoundDef[], ledger: LedgerState): RoomState {
  return { code, familyId, version: 1, phase: "LOBBY", roundIndex: -1, rounds, guesses: {}, sealed: {},
    results: {}, seen: {}, ledger, audit: [] };
}

// Who may do what. KEEPER-only: seal / reveal. LEARNER-only: guess. Judge sandbox may do both.
const ALLOWED: Record<Command["type"], Role[]> = {
  OPEN_ROUND: ["KEEPER", "FAMILY_ADMIN", "JUDGE_DEMO"],
  SUBMIT_GUESS: ["LEARNER", "JUDGE_DEMO"],
  SEAL: ["KEEPER", "JUDGE_DEMO"],
  REVEAL: ["KEEPER", "JUDGE_DEMO"],
  COMPLETE: ["KEEPER", "FAMILY_ADMIN", "JUDGE_DEMO"],
};

export function can(role: Role, cmd: Command["type"]): boolean {
  return ALLOWED[cmd].includes(role);
}

export function apply(state: RoomState, env: Envelope): { state: RoomState; replay: boolean } {
  const { actor, cmd, now, key } = env;
  const audit = (allowed: boolean, reason: string): AuditRow =>
    ({ at: now, sub: actor.sub, role: actor.role, command: cmd.type, allowed, reason });

  if (actor.familyId !== state.familyId) throw new RoomError(404, "room not found"); // never reveal other families
  if (state.seen[key]) return { state, replay: true };
  if (!can(actor.role, cmd.type)) {
    // denied attempts are audited too; the caller persists the returned state via recordDenied
    throw new RoomError(403, `${actor.role} may not ${cmd.type}`);
  }

  const round = state.rounds[state.roundIndex];
  let next: RoomState = { ...state, seen: { ...state.seen, [key]: true } };
  const ok = (reason: string): RoomState => ({ ...next, version: next.version + 1, audit: [...next.audit, audit(true, reason)] });

  switch (cmd.type) {
    case "OPEN_ROUND": {
      if (state.phase !== "LOBBY" && state.phase !== "REVEALED") throw new RoomError(409, `cannot open a round while ${state.phase}`);
      const idx = state.roundIndex + 1;
      if (idx >= state.rounds.length) throw new RoomError(409, "no more rounds");
      return { state: { ...ok("round opened"), phase: "OPEN", roundIndex: idx }, replay: false };
    }
    case "SUBMIT_GUESS": {
      if (state.phase !== "OPEN") throw new RoomError(409, `guesses are closed (${state.phase})`);
      if (!round.ladder.some((r) => r.id === cmd.rungId)) throw new RoomError(400, "rung not on this ladder");
      const mine = state.guesses[state.roundIndex]?.[actor.sub];
      if (mine) return { state: next, replay: true }; // immutable once submitted: a second guess changes nothing
      next = { ...next, guesses: { ...state.guesses, [state.roundIndex]: {
        ...(state.guesses[state.roundIndex] ?? {}), [actor.sub]: { rungId: cmd.rungId, double: cmd.double, at: now } } } };
      return { state: ok("guess locked"), replay: false };
    }
    case "SEAL": {
      if (state.phase !== "OPEN") throw new RoomError(409, `can only seal an open round (${state.phase})`);
      if (!round.ladder.some((r) => r.id === cmd.rungId)) throw new RoomError(400, "rung not on this ladder");
      const g = grant(state.ledger, { actionId: actionId.stamp(state.code, state.roundIndex), sub: actor.sub,
        amount: FLAT_XP.keeperStamp, reason: "Keeper stamp" }, now);
      return { state: { ...ok("sealed"), phase: "SEALED", ledger: g.state,
        sealed: { ...state.sealed, [state.roundIndex]: { rungId: cmd.rungId, by: actor.sub, at: now } } }, replay: false };
    }
    case "REVEAL": {
      if (state.phase !== "SEALED") throw new RoomError(409, `nothing sealed to reveal (${state.phase})`);
      const truth = round.ladder.findIndex((r) => r.id === state.sealed[state.roundIndex].rungId);
      let ledger = state.ledger;
      const results: RoundResult[] = [];
      for (const [sub, g] of Object.entries(state.guesses[state.roundIndex] ?? {})) {
        const distance = Math.abs(round.ladder.findIndex((r) => r.id === g.rungId) - truth);
        const res = grant(ledger, { actionId: actionId.guess(state.code, state.roundIndex, sub), sub,
          amount: guessXp(distance, g.double), reason: distance === 0 ? "exact guess" : "close guess" }, now);
        ledger = res.state;
        results.push({ sub, distance, xp: res.granted, duplicate: res.duplicate });
      }
      return { state: { ...ok("revealed"), phase: "REVEALED", ledger, results: { ...state.results, [state.roundIndex]: results } }, replay: false };
    }
    case "COMPLETE": {
      if (state.phase !== "REVEALED") throw new RoomError(409, "finish the current reveal first");
      return { state: { ...ok("complete"), phase: "DONE" }, replay: false };
    }
  }
}

export function recordDenied(state: RoomState, env: Envelope, reason: string): RoomState {
  return { ...state, audit: [...state.audit, { at: env.now, sub: env.actor.sub, role: env.actor.role,
    command: env.cmd.type, allowed: false, reason }] };
}

export interface PublicView {
  code: string; version: number; phase: Phase; roundIndex: number; roundCount: number;
  round: RoundDef | null;
  guessCount: number;
  myGuess: Guess | null;
  sealedRungId: string | null;      // null until REVEALED
  guessesByPlayer: Record<string, Guess> | null; // null until REVEALED
  results: RoundResult[] | null;
}

export function publicView(state: RoomState, viewerSub: string): PublicView {
  const i = state.roundIndex;
  const revealed = state.phase === "REVEALED" || state.phase === "DONE";
  const all = state.guesses[i] ?? {};
  return {
    code: state.code, version: state.version, phase: state.phase, roundIndex: i, roundCount: state.rounds.length,
    round: i >= 0 ? state.rounds[i] : null,
    guessCount: Object.keys(all).length,
    myGuess: all[viewerSub] ?? null,
    sealedRungId: revealed ? state.sealed[i]?.rungId ?? null : null,
    guessesByPlayer: revealed ? all : null,
    results: revealed ? state.results[i] ?? null : null,
  };
}
