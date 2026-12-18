// Typed calls for calibration, Rasoi Live, Cook-Off, streaks, badges, festival packs and the digest.
// Same rule as the rest of live mode: the server decides everything; these only ask and show.
import { api, getFamily } from "./client";

const fam = () => `/families/${getFamily()}`;
const noHeader = { family: false } as const;

export interface UnitEntry { key: string; cueId: string; ingredient: string | null; unit: string; samples: number; mean: number; spread: number }
export interface CalRow { id: string; phrase: string; ingredient?: string; value: number; unit: string; at: string }
export interface CalibrationDto { entries: UnitEntry[]; recent: CalRow[]; suggested: string[]; units: string[]; paidRoundsLeftToday: number; xpPerRound: number }
export const calibration = () => api<CalibrationDto>("GET", `${fam()}/calibration`, undefined, noHeader);
export const addCalibration = (b: { phrase: string; ingredient: string; value: number; unit: string }) =>
  api<{ id: string; xpGranted: number; note: string }>("POST", `${fam()}/calibration`, b, noHeader);
export const dictionary = () => api<{ entries: UnitEntry[]; calibrated: UnitEntry[] }>("GET", `${fam()}/dictionary`, undefined, noHeader);

export interface StreakDto { current: number; best: number; cookedToday: boolean; freezeAvailable: boolean; freezeUsedThisWeek: boolean; today: string; nudge?: { en: string; hi: string } }
export const streak = () => api<StreakDto>("GET", `${fam()}/me/streak`, undefined, noHeader);

export interface BadgeDto { id: string; name: string; how: string; earned: boolean; have: number; need: number }
export interface TierDto { n: number; name: string; xp: number; reward: string }
export interface BadgesDto { badges: BadgeDto[]; earned: number; sardiPass: { tier: number; tiers: TierDto[]; xp: number; next?: TierDto } }
export const badges = () => api<BadgesDto>("GET", `${fam()}/me/badges`, undefined, noHeader);

export interface PackDto { id: string; name: string; nameHi: string; active: boolean; ideas: string[]; window: string }
export const festival = () => api<{ today: string; packs: PackDto[] }>("GET", "/festival", undefined, noHeader);
export const tagPack = (questId: string, pack: string) => api<{ pack: string }>("PUT", `/quests/${questId}/pack`, { pack });

export interface DigestDto { subject: string; en: string; hi: string; lines: string[]; canSend: boolean }
export const digest = () => api<DigestDto>("GET", `${fam()}/digest`, undefined, noHeader);
export const sendDigest = () => api<{ sent: boolean }>("POST", `${fam()}/digest/send`, {}, noHeader);

/** One person in the family. Everyone sees name, role and which row is theirs; only Admins and Keepers also get the id, join date and XP. */
export interface MemberDto { sub?: string; role: string; name: string; you?: boolean; joinedAt?: string; xp?: number }
export const members = () => api<{ members: MemberDto[]; canManage: boolean }>("GET", `${fam()}/members`, undefined, noHeader);
/** The Learners in a members answer, each with an id (managers always receive ids). */
export type Cook = MemberDto & { sub: string };
export const learnersOf = (m: { members: MemberDto[] }): Cook[] => m.members.filter((x): x is Cook => x.role === "LEARNER" && !!x.sub);
export const inviteCode = () => api<{ inviteCode: string }>("GET", `${fam()}/invite`, undefined, noHeader);
export const newInviteCode = () => api<{ inviteCode: string }>("POST", `${fam()}/invite/rotate`, {}, noHeader);
export const setMemberRole = (sub: string, role: string) => api<{ role: string }>("PUT", `${fam()}/members/${encodeURIComponent(sub)}`, { role }, noHeader);
export const removeMember = (sub: string) => api<{ removed: string }>("DELETE", `${fam()}/members/${encodeURIComponent(sub)}`, undefined, noHeader);

export type VerdictCode = "SHABAASH" | "THODA_AUR_BHUNO" | "AANCH_KAM_KARO" | "CHALATE_RAHO" | "RUKO_DHYAN_SE" | "AGLA_STEP";
export interface VerdictDto { id: string; at: string; code: VerdictCode; hi: string; en: string; by: string; byName: string; levelN?: number | null; ackedAt?: string | null }
/** The same fixed words as the server's Verdicts: nothing else can ever reach a cook or a voice. */
export const VERDICTS: { code: VerdictCode; hi: string; en: string; tone: "good" | "do" | "care" }[] = [
  { code: "SHABAASH", hi: "शाबाश!", en: "Shabaash! Well done.", tone: "good" },
  { code: "CHALATE_RAHO", hi: "चलाते रहो।", en: "Keep stirring.", tone: "do" },
  { code: "THODA_AUR_BHUNO", hi: "थोड़ा और भूनो।", en: "Roast it a little longer.", tone: "do" },
  { code: "AANCH_KAM_KARO", hi: "आँच कम करो।", en: "Lower the flame.", tone: "care" },
  { code: "RUKO_DHYAN_SE", hi: "रुको, ध्यान से।", en: "Wait. Go carefully.", tone: "care" },
  { code: "AGLA_STEP", hi: "अब अगला कदम।", en: "Now the next step.", tone: "do" },
];
export interface BoardCook {
  sub: string; name?: string; role: string; step: number; stepText?: string | null; timerSec?: number | null; secondsOnStep?: number | null;
  openDoubts?: number;
  status?: { code: StatusCode; hi: string; en: string; needsDadi: boolean; at: string } | null;
  done: number; total: number; finished: boolean; last?: { code: VerdictCode; at: string; ackedAt?: string | null } | null;
}
export type StatusCode = "JUST_ADDED" | "COLOUR_CHANGING" | "LOOKS_LIKE_CLIP" | "LEAVING_WATER" | "STICKING" | "SMOKING" | "NOT_SURE";
/** What a cook can tell Dadi about the pan: the same fixed words as the server's Statuses. They describe what is seen, never "done" or "safe". */
export const STATUSES: { code: StatusCode; hi: string; en: string; needsDadi: boolean }[] = [
  { code: "JUST_ADDED", hi: "अभी डाला है।", en: "I just added it.", needsDadi: false },
  { code: "COLOUR_CHANGING", hi: "रंग बदल रहा है।", en: "The colour is changing.", needsDadi: false },
  { code: "LOOKS_LIKE_CLIP", hi: "वीडियो जैसा लग रहा है।", en: "It looks like the video.", needsDadi: false },
  { code: "LEAVING_WATER", hi: "पानी छोड़ रहा है।", en: "It is leaving water.", needsDadi: false },
  { code: "STICKING", hi: "कढ़ाई में चिपक रहा है।", en: "It is sticking to the pan.", needsDadi: true },
  { code: "SMOKING", hi: "धुआँ आ रहा है।", en: "It is smoking.", needsDadi: true },
  { code: "NOT_SURE", hi: "समझ नहीं आ रहा, देखिए।", en: "I am not sure. Please look.", needsDadi: true },
];
export const sendStatus = async (questId: string, status: StatusCode) => {
  await api("POST", "/runs", { questId }).catch(() => undefined);   // same as asking: telling Dadi what you see works before the first tap
  return api<{ code: StatusCode; at: string; levelN: number }>("POST", `/runs/${questId}/live/status`, { status });
};
export interface DoubtDto { id: string; at: string; cook: string; cookName: string; levelN?: number | null; text: string; answer?: string | null; answeredAt?: string | null }
export const DOUBT_MAX = 160, ANSWER_MAX = 240;
/** Taps that fill the box, so a child on a phone with greasy hands does not have to type. The words are still sent as a question to Dadi only. */
export const QUESTION_STARTERS = ["How much exactly?", "Is this the right colour?", "Can I use less?", "How long should I wait?", "I added too much. What now?", "I do not have this. What can I use?"];
export const ANSWER_STARTERS = ["Yes, do exactly that.", "No, wait a little first.", "Watch my hands in the clip for this step.", "Stop. Call me, I will come and show you."];
export const askDoubt = async (questId: string, text: string) => {
  await api("POST", "/runs", { questId }).catch(() => undefined);   // starting a run is harmless and idempotent: asking works before the first tap
  return api<{ id: string; at: string; levelN: number; text: string }>("POST", `/runs/${questId}/live/doubt`, { text });
};
export const doubtList = (questId: string) => api<{ doubts: DoubtDto[] }>("GET", `/runs/${questId}/live/doubts`);
export const answerDoubt = (questId: string, id: string, answer: string) => api<{ id: string; answer: string }>("POST", `/runs/${questId}/live/doubts/${id}/answer`, { answer });
export const kitchenBoard = (questId: string) => api<{ cooks: BoardCook[]; total: number }>("GET", `/runs/${questId}/live/board`);
export const ackVerdict = (questId: string, id: string) => api<{ id: string; ackedAt: string }>("POST", `/runs/${questId}/live/ack`, { id });
export const sendVerdict = (questId: string, cook: string, verdict: VerdictCode) =>
  api<VerdictDto>("POST", `/runs/${questId}/live/verdict`, { cook, verdict });
export const verdictFeed = (questId: string, since?: string) =>
  api<{ verdicts: VerdictDto[] }>("GET", `/runs/${questId}/live${since ? `?since=${encodeURIComponent(since)}` : ""}`);
export const verdictAudio = (questId: string, verdict: VerdictCode) => api<{ url: string }>("POST", `/runs/${questId}/live/narration`, { verdict });

export interface RaceRow { sub: string; name: string; levelsDone: number; levelsTotal: number; finished: boolean; finishedAt?: string; seconds?: number; place?: number }
export interface CookOffDto { id: string; questId: string; title: string; status: "OPEN" | "JUDGED"; createdAt: string; winner?: string; stamped: string[]; entrants: RaceRow[]; note: string }
export interface CookOffSummary { id: string; questId: string; status: string; createdAt: string; entrants: number; winner?: string }
export const cookoffs = () => api<{ cookoffs: CookOffSummary[] }>("GET", "/cookoffs");
export const cookoff = (id: string) => api<CookOffDto>("GET", `/cookoffs/${id}`);
export const createCookoff = (questId: string, entrants: string[]) => api<{ id: string }>("POST", "/cookoffs", { questId, entrants });
export const judgeCookoff = (id: string, winner: string, stamps: string[]) => api<CookOffDto>("POST", `/cookoffs/${id}/judge`, { winner, stamps });

// ---- the automated path: the AI's amounts, Dadi's check, and the arcade ---------------------------------------------------
import type { Answer, Play, Stage } from "../engine/arcade";
export interface ArcadeDto { questId: string; title: string; titleHi: string | null; autoPublished: boolean; stages: Stage[]; play: Play }
export const arcade = (q: string) => api<ArcadeDto>("GET", `/quests/${q}/arcade`);
export const arcadeAnswer = (q: string, andaazId: string, value: number) => api<{ result: Answer }>("POST", `/quests/${q}/arcade/answer`, { andaazId, value });
export const arcadeStir = (q: string, levelN: number, zonePct: number) => api<{ levelN: number; zonePct: number }>("POST", `/quests/${q}/arcade/stir`, { levelN, zonePct });
export const arcadeFinish = (q: string) => api<{ play: Play; xpGranted: number; note?: string }>("POST", `/quests/${q}/arcade/finish`, {});
export const arcadeRestart = (q: string) => api<{ play: Play }>("POST", `/quests/${q}/arcade/restart`, {});

export interface EstimateItem { andaazId: string; phrase: string; ingredient: string | null; ai: string | null; confidence: string; source: string; basis: string[]; dadi: string | null; via: string | null; status: string }
export interface EstimatesDto { questId: string; autoPublished: boolean; agreement: { estimated: number; verified: number; confirmed: number; corrected: number; rate?: number | null }; items: EstimateItem[] }
export const estimates = (q: string) => api<EstimatesDto>("GET", `/quests/${q}/estimates`);
