// Turns what the API returned into the shape the views already read (the Sandbox), so every screen works in both modes.
// Pure: no network, no storage. The server is the only authority; this never invents an amount, a score or an XP total.
import type { Quest } from "../data/types";
import type { BossState } from "../engine/boss";
import type { Sandbox } from "../store/sandbox";
import type { Grant, LedgerState } from "../engine/ledger";
import { defaultSettings } from "../engine/measures";
import type { MediaRecord } from "../engine/media";
import type { AuditRow, PublicView, RoomState } from "../engine/room";

// ---- what the API returns (see contracts/openapi.yaml) ----------------------------------------------------------------
export interface MeDto { sub: string; role: "KEEPER" | "LEARNER" | "FAMILY_ADMIN" | "JUDGE_DEMO"; name?: string; familyId: string; familyName?: string; xp: number; rank: string }
export interface QuestSummaryDto { questId: string; title?: string; addedAt?: string; status?: string; visualSource?: string; revision?: number; roomCode?: string }
export interface PlaceholderQuestDto { questId: string; status: string; manualPath?: string }
export type ServerView = PublicView & { rounds: { andaazId: string; spokenPhrase: string }[] };
export interface LeaderboardDto { rank: number; sub: string; name?: string; xp: number; title: string }
export interface RunDto { n: number; done: number[]; onPaceStreak: number; finished: boolean; startedAt: Record<string, number> }
export interface BossDto { best: number; pending?: { name: string; at: string } | null; reviews: { stars: number; by: string; at: string; grant: number }[]; photoUrl?: string }
export interface MediaDto { id: string; questId: string; fileName: string; status: string; sizeBytes: number; durationSec: number; addedAt: string; expiresAt: string; consentVersion: string; endedAt?: string }
export interface TelemetryDto {
  questId: string; executionArn?: string; visualSource?: string; status?: string;
  provenance?: Quest["provenance"]; warnings?: string[]; authorizationLog: { at: string; role: AuditRow["role"]; command: string; allowed: boolean; reason: string }[];
}

export interface LiveInfo {
  mode: "dev" | "cognito";
  apiHost: string;
  familyId: string;
  familyName: string;
  me: MeDto;
  quests: QuestSummaryDto[];
  activeQuestId: string | null;
  /** false while no quest has finished processing: screens that need one show a "nothing yet" panel instead. */
  hasQuest: boolean;
  /** The active quest exists but is still being made (or failed). */
  questState: string | null;
  manualPath?: string;
  noRoom: boolean;
  telemetry: TelemetryDto | null;
  /** Names known from the leaderboard, so a Play result can say "Riya" instead of an id. */
  names: Record<string, string>;
}

export interface LiveInputs {
  mode: "dev" | "cognito";
  apiHost: string;
  me: MeDto;
  quests: QuestSummaryDto[];
  activeQuestId: string | null;
  quest: Quest | PlaceholderQuestDto | null;
  view: ServerView | null;
  katoriL: number;
  leaderboard: LeaderboardDto[];
  run: RunDto | null;
  boss: BossDto | null;
  /** Keeper only: each learner's Dadi Approval state, so photos waiting for stars can be listed. */
  bossByLearner?: Record<string, BossDto>;
  media: MediaDto[] | null;
  telemetry: TelemetryDto | null;
}

/** An empty quest: never shown. Screens check `live.hasQuest` first. */
export function emptyQuest(id = "none"): Quest {
  return {
    schema: "thodasa.quest.v1", questId: id, title: "", titleHi: null, sourceType: "LIVE_UPLOAD", scripted: false, status: "needs_review", revision: 0,
    provenance: { transcriptBackend: null, timingGranularity: null, visualSource: "template" }, warnings: [], levels: [], andaaz: [], candidates: [],
  };
}

const isQuest = (q: Quest | PlaceholderQuestDto | null): q is Quest => q !== null && (q as Quest).schema === "thodasa.quest.v1";

/** The ledger the views read XP from. The server already added everything up, so one synthetic grant per person says it. */
function ledgerFrom(board: LeaderboardDto[], me: MeDto, at: string): LedgerState {
  const grants: Record<string, Grant> = {};
  const seen = new Set<string>();
  for (const e of board) { grants[`live:${e.sub}`] = { actionId: `live:${e.sub}`, sub: e.sub, amount: e.xp, reason: "server total", at }; seen.add(e.sub); }
  if (!seen.has(me.sub) && me.xp > 0) grants[`live:${me.sub}`] = { actionId: `live:${me.sub}`, sub: me.sub, amount: me.xp, reason: "server total", at };
  return { grants };
}

function roomFrom(i: LiveInputs, quest: Quest, ledger: LedgerState, audit: AuditRow[]): RoomState {
  const v = i.view;
  if (!v) return { code: "none", familyId: i.me.familyId, version: 0, phase: "LOBBY", roundIndex: -1, rounds: [], guesses: {}, sealed: {}, results: {}, seen: {}, ledger, audit };
  const rounds = v.rounds.map((r) => ({
    andaazId: r.andaazId, spokenPhrase: r.spokenPhrase,
    // The room's own ladder is the one being played; it is the only one that carries a choice added a moment ago.
    ladder: r.andaazId === v.round?.andaazId ? v.round.ladder : quest.andaaz.find((a) => a.id === r.andaazId)?.ladder ?? [],
  }));
  const guesses: RoomState["guesses"] = {};
  if (v.roundIndex >= 0) {
    const all = { ...(v.guessesByPlayer ?? {}) };
    if (v.myGuess) all[i.me.sub] = v.myGuess;
    guesses[v.roundIndex] = all;
  }
  const sealed: RoomState["sealed"] = v.sealedRungId && v.roundIndex >= 0 ? { [v.roundIndex]: { rungId: v.sealedRungId, by: "", at: "" } } : {};
  const results: RoomState["results"] = v.results && v.roundIndex >= 0 ? { [v.roundIndex]: v.results } : {};
  return { code: v.code, familyId: i.me.familyId, version: v.version, phase: v.phase, roundIndex: v.roundIndex, rounds, guesses, sealed, results, seen: {}, ledger, audit };
}

function mediaFrom(list: MediaDto[] | null): MediaRecord[] {
  return (list ?? []).map((m) => ({
    id: m.id, fileName: m.fileName, mime: "video/mp4", sizeBytes: m.sizeBytes, durationSec: m.durationSec, addedBy: "", addedAt: m.addedAt, expiresAt: m.expiresAt,
    consent: { version: m.consentVersion, at: m.addedAt, ids: [] },
    status: m.status as MediaRecord["status"], endedAt: m.endedAt ?? null, uploaded: m.status === "uploaded",
  }));
}

export function buildMirror(prev: Sandbox, i: LiveInputs): Sandbox {
  const quest = isQuest(i.quest) ? i.quest : emptyQuest(i.activeQuestId ?? "none");
  const has = isQuest(i.quest);
  const at = new Date().toISOString();
  const audit: AuditRow[] = (i.telemetry?.authorizationLog ?? []).map((a) => ({ at: a.at, sub: "", role: a.role, command: a.command, allowed: a.allowed, reason: a.reason }));
  const ledger = ledgerFrom(i.leaderboard, i.me, at);
  const names: Record<string, string> = {};
  for (const e of i.leaderboard) if (e.name) names[e.sub] = e.name;
  if (i.me.name) names[i.me.sub] = i.me.name;

  const run: Sandbox["runs"] = {};
  if (i.run) {
    const startedAt: Record<number, number> = {};
    // The server timed the step. The screen counts down from the server's start time, so a reload does not restart the timer.
    for (const n of Object.keys(i.run.startedAt)) startedAt[Number(n)] = Math.min(i.run.startedAt[n], Date.now());
    run[i.me.sub] = { n: i.run.n, done: i.run.done, onPaceStreak: i.run.onPaceStreak, startedAt, finished: i.run.finished };
  }
  const boss: Record<string, BossState> = {};
  const asState = (b: BossDto): BossState => ({ pending: b.pending ?? null, best: b.best, reviews: b.reviews.map((r) => ({ ...r, aiStars: null })) });
  for (const [sub, b] of Object.entries(i.bossByLearner ?? {})) boss[sub] = asState(b);
  if (i.boss) boss[i.me.sub] = asState(i.boss);

  const questState = !has && i.quest ? (i.quest as PlaceholderQuestDto).status : null;
  return {
    v: 1, seedFp: prev.seedFp, rev: prev.rev + 1, quest, room: roomFrom(i, quest, ledger, audit),
    runs: run, counters: prev.counters, forgeReplays: prev.forgeReplays, media: mediaFrom(i.media), boss,
    settings: { ...defaultSettings(), katoriL: i.katoriL },
    view: i.view ?? undefined,
    live: {
      mode: i.mode, apiHost: i.apiHost, familyId: i.me.familyId, familyName: i.me.familyName ?? "", me: i.me, quests: i.quests, activeQuestId: i.activeQuestId,
      hasQuest: has, questState, manualPath: !has && i.quest ? (i.quest as PlaceholderQuestDto).manualPath : undefined,
      noRoom: i.view === null, telemetry: i.telemetry, names,
    },
  };
}
