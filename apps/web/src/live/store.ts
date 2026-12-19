// Live mode: talks to the API, keeps the Sandbox-shaped mirror up to date, and exposes the same actions the screens use.
// The server decides every amount, score, XP total, role and timer. Nothing here is trusted by the server.
import { useSyncExternalStore } from "react";
import type { Quest } from "../data/types";
import type { Command } from "../engine/room";
import { liveBase, setLiveState, currentPersona, PERSONAS, type PersonaId, type Result } from "../store/sandbox";
import { ApiError, NOT_MODIFIED, api, request, setFamily, setRefreshProvider, setTokenProvider } from "./client";
import { pickLatest } from "../engine/recipes";
import { clipUrl } from "./clip";
import { API_URL, DEV_AUTH, FAMILY_OVERRIDE, configProblems } from "./config";
import { beginSignIn, completeSignIn, forceRefresh, getIdToken, signedIn, signOut } from "./auth";
import { buildMirror, type BossDto, type LeaderboardDto, type LiveInputs, type MeDto, type MediaDto, type PlaceholderQuestDto, type QuestSummaryDto, type RunDto, type ServerView, type TelemetryDto } from "./mirror";

// ---- connection status --------------------------------------------------------------------------------------------
export type Phase = "booting" | "signed_out" | "needs_family" | "ready" | "error";
export interface FamilyChoice { familyId: string; name: string; role: string }
export interface Status { phase: Phase; error?: string; families: FamilyChoice[]; busy: boolean; inviteCode?: string; notice?: string }

let status: Status = { phase: "booting", families: [], busy: false };
const subs = new Set<() => void>();
const setStatus = (p: Partial<Status>) => { status = { ...status, ...p }; subs.forEach((l) => l()); };
export const useStatus = () => useSyncExternalStore((l) => { subs.add(l); return () => { subs.delete(l); }; }, () => status);

const FAMILY_KEY = "thodasa.family";
const QUEST_KEY = "thodasa.quest";
const DEV_FAMILY = "demo"; // the family the local API seeds
const DEV_GROUP: Record<PersonaId, string> = { dadi: "KEEPER", riya: "LEARNER", kabir: "LEARNER" };

/** Token for the API. In dev (local API only) it is a plain text stand-in; against AWS it is the Cognito ID token. */
setTokenProvider(async () => {
  if (DEV_AUTH) { const p = currentPersona(); return `dev:${PERSONAS[p].sub}:${DEV_GROUP[p]}`; }
  return getIdToken();
});
/** The server just made this person an admin (or keeper): the next call must carry a token that already says so. */
setRefreshProvider(async () => (DEV_AUTH ? false : forceRefresh()));

// ---- the pieces fetched on every refresh -----------------------------------------------------------------------------
let roomEtag: string | null = null;
let lastView: ServerView | null = null;
let lastRoomCode: string | null = null;
const photoUrls = new Map<string, string>(); // Keeper: presigned GET for a learner's boss photo (short-lived)
const myPhoto = { url: null as string | null };
let familyId = "";

export const bossPhotoUrl = (sub: string): string | null => photoUrls.get(sub) ?? (sub === liveBase().live?.me.sub ? myPhoto.url : null);

const optional = async <T,>(p: Promise<T>, ok: number[] = [404, 403]): Promise<T | null> => {
  try { return await p; } catch (e) { if (e instanceof ApiError && ok.includes(e.status)) return null; throw e; }
};

function pickQuest(list: QuestSummaryDto[]): string | null {
  const saved = sessionStorage.getItem(QUEST_KEY);
  if (saved && list.some((q) => q.questId === saved)) return saved;
  return pickLatest(list)?.questId ?? null; // the newest recipe that is ready to play, not whichever the server listed first
}

async function gather(): Promise<LiveInputs> {
  const f = familyId;
  const fam = { family: false } as const;
  const [me, qs, settings, board] = await Promise.all([
    api<MeDto>("GET", `/families/${f}/me`, undefined, fam),
    api<{ quests: QuestSummaryDto[] }>("GET", "/quests"),
    api<{ katoriL: number }>("GET", `/families/${f}/settings`, undefined, fam),
    optional(api<{ leaderboard: LeaderboardDto[] }>("GET", `/families/${f}/leaderboard`, undefined, fam)),
  ]);
  const quests = qs.quests;
  const activeId = pickQuest(quests);
  const summary = quests.find((q) => q.questId === activeId);

  let quest: Quest | PlaceholderQuestDto | null = null;
  let run: RunDto | null = null;
  let boss: BossDto | null = null;
  let telemetry: TelemetryDto | null = null;
  const bossByLearner: Record<string, BossDto> = {};
  if (activeId) {
    quest = await optional(api<Quest | PlaceholderQuestDto>("GET", `/quests/${activeId}`));
    telemetry = await optional(api<TelemetryDto>("GET", `/telemetry/${activeId}`));
    if (quest && (quest as Quest).status === "published") {
      run = await optional(api<RunDto>("GET", `/runs/${activeId}`));
      boss = await optional(api<BossDto>("GET", `/runs/${activeId}/boss`));
      if (me.role === "KEEPER") {
        const members = await optional(api<{ members: { sub: string; role: string }[] }>("GET", `/families/${f}/members`, undefined, fam));
        for (const m of members?.members ?? []) {
          if (m.role !== "LEARNER") continue;
          const b = await optional(api<BossDto>("GET", `/runs/${activeId}/boss?sub=${encodeURIComponent(m.sub)}`));
          if (b) { bossByLearner[m.sub] = b; if (b.photoUrl) photoUrls.set(m.sub, b.photoUrl); else photoUrls.delete(m.sub); }
        }
      }
    }
  }

  // The room: cheap conditional GET, so polling it costs almost nothing when nothing changed.
  let view: ServerView | null = null;
  const code = summary?.roomCode ?? null;
  if (code) {
    if (code !== lastRoomCode) { roomEtag = null; lastView = null; lastRoomCode = code; }
    const r = await optional(request<ServerView>("GET", `/rooms/${code}`, undefined, { etag: roomEtag ?? undefined }));
    if (r === NOT_MODIFIED) view = lastView;
    else if (r) { view = r.data; roomEtag = r.etag; lastView = r.data; }
  } else { roomEtag = null; lastView = null; lastRoomCode = null; }

  const media = me.role === "KEEPER" || me.role === "FAMILY_ADMIN"
    ? (await optional(api<{ media: MediaDto[] }>("GET", "/media")))?.media ?? [] : null;

  const input: LiveInputs = {
    mode: DEV_AUTH ? "dev" : "cognito", apiHost: new URL(API_URL).host, me: { ...me, familyId: f }, quests, activeQuestId: activeId, quest, view,
    katoriL: settings.katoriL, leaderboard: board?.leaderboard ?? [], run, boss, bossByLearner, media, telemetry,
  };
  return input;
}

let refreshing: Promise<void> | null = null;
let again = false;
/** Pull everything from the server and replace the screens' state. Calls overlap safely: at most one runs, one more is queued. */
export function refresh(): Promise<void> {
  if (refreshing) { again = true; return refreshing; }
  refreshing = (async () => {
    try {
      do {
        again = false;
        const input = await gather();
        const base = liveBase();
        setLiveState(buildMirror(base, input));
        if (status.phase !== "ready") setStatus({ phase: "ready", error: undefined });
      } while (again);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { setStatus({ phase: "signed_out", error: "Your sign-in ran out. Sign in again." }); }
      else {
        const error = e instanceof Error ? e.message : "Could not reach the server.";
        // Before the first successful load there is nothing to show, so say why. After it, keep the last good screen and just note it.
        setStatus(status.phase === "ready" ? { error } : { phase: "error", error });
      }
    } finally { refreshing = null; }
  })();
  return refreshing;
}

// ---- starting up -----------------------------------------------------------------------------------------------------
let timer: number | undefined;
function startPolling() {
  window.clearInterval(timer);
  let tick = 0;
  // Every 3 s the cheap room check; every 15 s a full refresh, so a role Dadi just changed shows up without a reload.
  timer = window.setInterval(() => { if (document.hidden || status.phase !== "ready") return; if (++tick % 5 === 0) void refresh(); else void pollRoom(); }, 3000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && status.phase === "ready") void refresh(); });
}

/** Cheap check: only when the room changed (or there is no room yet) do we pay for a full refresh. */
async function pollRoom() {
  const code = lastRoomCode;
  if (!code) { void refresh(); return; }
  try {
    const r = await request<ServerView>("GET", `/rooms/${code}`, undefined, { etag: roomEtag ?? undefined });
    if (r !== NOT_MODIFIED) { roomEtag = r.etag; lastView = r.data; await refresh(); }
  } catch { /* the next tick tries again */ }
}

async function enterFamily(id: string) {
  familyId = id; setFamily(id); sessionStorage.setItem(FAMILY_KEY, id);
  await refresh();
  if (status.phase === "ready") startPolling();
}

export async function listFamilies(): Promise<FamilyChoice[]> {
  const r = await api<{ families: FamilyChoice[] }>("GET", "/me/families", undefined, { family: false });
  return r.families;
}

let started: Promise<void> | null = null;
/** Safe to call twice (React StrictMode does): the second call waits for the first. */
export function startLive(): Promise<void> { return (started ??= boot()); }

async function boot(): Promise<void> {
  const problems = configProblems();
  if (problems.length) { setStatus({ phase: "error", error: problems.join(" ") }); return; }
  try {
    if (!DEV_AUTH) {
      await completeSignIn();
      if (!signedIn()) { setStatus({ phase: "signed_out" }); return; }
    }
    const fams = await listFamilies();
    setStatus({ families: fams });
    const want = FAMILY_OVERRIDE || (DEV_AUTH ? DEV_FAMILY : "") || sessionStorage.getItem(FAMILY_KEY) || (fams.length === 1 ? fams[0].familyId : "");
    if (want && (DEV_AUTH || fams.some((f) => f.familyId === want))) await enterFamily(want);
    else setStatus({ phase: "needs_family" });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) setStatus({ phase: "signed_out", error: "Sign in to continue." });
    else setStatus({ phase: "error", error: e instanceof Error ? e.message : "Could not start." });
  }
}

export const signIn = () => beginSignIn();
export const leave = () => { sessionStorage.removeItem(FAMILY_KEY); signOut(); };
export async function chooseFamily(id: string) { setStatus({ busy: true }); try { await enterFamily(id); } finally { setStatus({ busy: false }); } }

/** Dev sign-in only: act as a different seeded person. The server sees a different token, so every rule applies to them. */
export async function switchDevUser() { roomEtag = null; lastView = null; photoUrls.clear(); myPhoto.url = null; await refresh(); }

/** One create or join at a time. A second tap while the first is running is ignored, so a family is never made twice. */
let enrolling = false;
async function enrol(run: () => Promise<{ familyId: string; inviteCode?: string }>, welcome: string): Promise<Result> {
  if (enrolling) return { ok: false, error: "One moment, this is already being set up." };
  enrolling = true; setStatus({ busy: true });
  try {
    const r = await run();
    // The server has changed this person's Cognito group. Fetch a token that carries it, then walk straight into the family.
    const fresh = await forceRefresh();
    setStatus({ inviteCode: r.inviteCode, notice: fresh ? welcome : `${welcome} Sign out and back in so the app picks up your role.` });
    if (fresh) { setStatus({ families: await listFamilies() }); await enterFamily(r.familyId); }
    return { ok: true } as Result;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
  } finally { enrolling = false; setStatus({ busy: false }); }
}

export const createFamily = (name: string, displayName: string): Promise<Result> =>
  enrol(() => api<{ familyId: string; inviteCode: string }>("POST", "/families", { name, displayName }, { family: false }), "Family created. You are its admin.");

export const joinFamily = (code: string, displayName: string): Promise<Result> =>
  enrol(() => api<{ familyId: string }>("POST", "/families/join", { code, displayName }, { family: false }), "Joined.");

export function selectQuest(id: string) { sessionStorage.setItem(QUEST_KEY, id); roomEtag = null; lastView = null; lastRoomCode = null; return refresh(); }

// ---- every action: server first, then refresh --------------------------------------------------------------------------
async function guard<T extends Result>(fn: () => Promise<T>): Promise<Result> {
  try { return await fn(); }
  catch (e) {
    if (e instanceof ApiError) {
      if (e.status === 403 || e.status === 409 || e.status === 400 || e.status === 404 || e.status === 503) void refresh();
      return { ok: false, error: e.status === 0 ? e.message : e.message };
    }
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
  }
}
const done = async (): Promise<Result> => { await refresh(); return { ok: true }; };
const qid = () => liveBase().live?.activeQuestId ?? "";
const roomCode = () => liveBase().live?.quests.find((q) => q.questId === qid())?.roomCode ?? lastRoomCode ?? "";

export const createRoom = () => guard(async () => { await api("POST", "/rooms", { questId: qid() }); return done(); });
export const send = (cmd: Command) => guard(async () => {
  await api("POST", `/rooms/${roomCode()}/commands`, { type: cmd.type, rungId: "rungId" in cmd ? cmd.rungId : undefined, double: "double" in cmd ? cmd.double : undefined });
  return done();
});
export const sealDirect = (andaazId: string, rungId: string) => guard(async () => { await api("POST", `/quests/${qid()}/andaaz/${andaazId}/seal`, { rungId }); return done(); });
/** Dadi checks an AI estimate: no rung = "yes, that is right"; a rung = "no, it is this". */
export const verifyAmount = (andaazId: string, rungId: string | null) =>
  guard(async () => { await api("POST", `/quests/${qid()}/andaaz/${andaazId}/verify`, rungId ? { rungId } : {}); return done(); });
export const verifyAll = () => guard(async () => { await api("POST", `/quests/${qid()}/verify-all`, {}); return done(); });
export const editLevelAs = (n: number, patch: { title?: string; instruction?: string; rejected?: boolean }) =>
  guard(async () => { await api("PATCH", `/quests/${qid()}/levels/${n}`, patch); return done(); });
export const addChoiceAs = (andaazId: string, value: number, unit: string) =>
  guard(async () => { await api("POST", `/quests/${qid()}/choices`, { andaazId, value, unit }); return done(); });
export const setKatoriLitres = (litres: number) => guard(async () => { await api("PUT", `/families/${familyId}/settings`, { katoriL: litres }, { family: false }); return done(); });
export const addSuggestion = (id: string, kind: string, ingredient: string | null) =>
  guard(async () => { await api("POST", `/quests/${qid()}/candidates/${id}/promote`, { ladderKind: kind, ingredient: ingredient ?? "" }); return done(); });
export const dismissSuggestion = (id: string) => guard(async () => { await api("POST", `/quests/${qid()}/candidates/${id}/dismiss`, {}); return done(); });
export const addAmountByHand = (phrase: string, levelN: number, kind: string, ingredient: string | null) =>
  guard(async () => { await api("POST", `/quests/${qid()}/andaaz`, { phrase, levelN, ladderKind: kind, ingredient: ingredient ?? "" }); return done(); });
export const publish = () => guard(async () => { await api("POST", `/quests/${qid()}/publish`, {}); return done(); });

async function ensureRun() {
  try { await api("GET", `/runs/${qid()}`); } catch (e) { if (e instanceof ApiError && e.status === 404) await api("POST", "/runs", { questId: qid() }); else throw e; }
}
export const startLevel = (n: number) => guard(async () => { await ensureRun(); await api("POST", `/runs/${qid()}/levels/${n}/start`, {}); return done(); });
/** A step with no timer has no "Start" button, so finishing it starts the run (and the step) first. A timed step must be started on purpose. */
export const completeLevel = (n: number, autoStart = false): Promise<Result & { xp?: number }> => guard(async () => {
  if (autoStart) { await ensureRun(); await api("POST", `/runs/${qid()}/levels/${n}/start`, {}); }
  const r = await api<{ xpGranted: number }>("POST", `/runs/${qid()}/levels/${n}/complete`, {});
  await refresh();
  return { ok: true, xp: r.xpGranted } as Result & { xp: number };
});
export const reviewBoss = (sub: string, stars: number): Promise<Result & { xp?: number }> => guard(async () => {
  const r = await api<{ xpGranted: number }>("POST", `/runs/${qid()}/boss/review`, { sub, stars });
  photoUrls.delete(sub);
  await refresh();
  return { ok: true, xp: r.xpGranted } as Result & { xp: number };
});
export const submitBossPhoto = (file: File) => guard(async () => {
  await ensureRun();
  const r = await api<{ url: string; method: string }>("POST", `/runs/${qid()}/boss/photo`, { name: file.name, mime: file.type, sizeBytes: file.size });
  const put = await fetch(r.url, { method: "PUT", headers: { "content-type": file.type }, body: file });
  if (!put.ok) throw new ApiError(put.status, "UPLOAD_FAILED", "The photo did not upload. Try again.", true);
  if (myPhoto.url) URL.revokeObjectURL(myPhoto.url);
  myPhoto.url = URL.createObjectURL(file);
  return done();
});

/** Upload a clip: ask for a presigned PUT (the server checks consent first), send the file straight to S3, tell the server it arrived. */
export const addMedia = (file: File, durationSec: number | null, consent: readonly string[]) => guard(async () => {
  const idem = crypto.randomUUID();
  const p = await api<{ mediaId: string; url: string; headers: Record<string, string> }>(
    "POST", "/quests/presign", { fileName: file.name, mime: file.type, sizeBytes: file.size, durationSec, consent }, { idem });
  const put = await fetch(p.url, { method: "PUT", headers: p.headers, body: file });
  if (!put.ok) throw new ApiError(put.status, "UPLOAD_FAILED", "The upload did not finish. Check your connection and try again.", true);
  await api("POST", `/quests/q-${p.mediaId}/complete`, {});
  return done();
});
export const deleteMedia = (id: string, why: "delete" | "revoke") => guard(async () => { await api("DELETE", `/media/${id}?reason=${why}`); return done(); });
/** Server-chosen words for a step, read by Amazon Polly. Throws an ApiError when the voice is off, capped or refused. */
export const narrationUrl = (n: number, lang: "hi" | "en") => api<{ url: string }>("POST", `/quests/${qid()}/levels/${n}/narration`, { lang });
export const replayDemo = () => guard(async () => { await api("POST", "/quests/replay-demo", {}); return done(); });
/** The active recipe's video link. Raw clips are deleted after 7 days, so a missing one is a normal, explainable case. */
export const clipLink = () => clipUrl(qid());
