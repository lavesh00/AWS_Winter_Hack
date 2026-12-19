// One set of actions for every screen. In the browser sandbox they run the shared rules code on this page; in live mode they
// call the API and the server decides. Both return the same Result, always as a promise, so a screen does not care which.
import type { Candidate, ConsentId } from "../engine/media";
import type { Command } from "../engine/room";
import type { LadderKind } from "../data/types";
import { LIVE } from "../live/config";
import * as L from "../live/store";
import * as S from "./sandbox";

export type Result = S.Result;
type Xp = Result & { xp?: number };
const sync = <T,>(v: T) => Promise.resolve(v);

export const send = (cmd: Command): Promise<Result> => (LIVE ? L.send(cmd) : sync(S.send(cmd)));
export const sealDirect = (a: string, r: string): Promise<Result> => (LIVE ? L.sealDirect(a, r) : sync(S.sealDirect(a, r)));
export const verifyAmount = (a: string, r: string | null): Promise<Result> => (LIVE ? L.verifyAmount(a, r) : sync(S.verifyAmount(a, r)));
export const verifyAll = (): Promise<Result> => (LIVE ? L.verifyAll() : sync(S.verifyAll()));
export const editLevelAs = (n: number, p: { title?: string; instruction?: string; rejected?: boolean }): Promise<Result> =>
  (LIVE ? L.editLevelAs(n, p) : sync(S.editLevelAs(n, p)));
export const addChoiceAs = (a: string, v: number, u: string): Promise<Result> => (LIVE ? L.addChoiceAs(a, v, u) : sync(S.addChoiceAs(a, v, u)));
export const setKatoriLitres = (l: number): Promise<Result> => (LIVE ? L.setKatoriLitres(l) : sync(S.setKatoriLitres(l)));
export const addSuggestion = (id: string, k: LadderKind, ing: string | null): Promise<Result> => (LIVE ? L.addSuggestion(id, k, ing) : sync(S.addSuggestion(id, k, ing)));
export const dismissSuggestion = (id: string): Promise<Result> => (LIVE ? L.dismissSuggestion(id) : sync(S.dismissSuggestion(id)));
export const addAmountByHand = (p: string, n: number, k: LadderKind, ing: string | null): Promise<Result> =>
  (LIVE ? L.addAmountByHand(p, n, k, ing) : sync(S.addAmountByHand(p, n, k, ing)));
export const publish = (): Promise<Result> => (LIVE ? L.publish() : sync(S.publish()));
export const startLevel = (n: number): Promise<Result> => (LIVE ? L.startLevel(n) : sync((S.startLevel(n), { ok: true } as Result)));
/** In the sandbox the screen measures the time itself; live, the server measured it from when the step started, so the number is ignored. */
export const completeLevel = (n: number, elapsedSec: number, autoStart = false): Promise<Xp> => (LIVE ? L.completeLevel(n, autoStart) : sync(S.completeLevel(n, elapsedSec)));
export const reviewBoss = (sub: string, stars: number): Promise<Xp> => (LIVE ? L.reviewBoss(sub, stars) : sync(S.reviewBoss(sub, stars)));
export const submitBossPhoto = (f: File): Promise<Result> => (LIVE ? L.submitBossPhoto(f) : sync(S.submitBossPhoto(f)));
export const bossPhotoUrl = (sub: string): string | null => (LIVE ? L.bossPhotoUrl(sub) : S.bossPhotoUrl(sub));
export const addMedia = (c: Candidate, consent: readonly ConsentId[], file: File | null): Promise<Result> =>
  (LIVE && file ? L.addMedia(file, c.durationSec, consent) : sync(S.addMedia(c, consent)));
export const deleteMedia = (id: string, why: "delete" | "revoke"): Promise<Result> => (LIVE ? L.deleteMedia(id, why) : sync(S.deleteMedia(id, why)));
export const createRoom = (): Promise<Result> => L.createRoom();
export const narrationUrl = (n: number, lang: "hi" | "en"): Promise<{ url: string }> => L.narrationUrl(n, lang);
export const replayDemo = (): Promise<Result> => L.replayDemo();
/** A private link to the family's own video (live only; the sandbox has no footage). Rejects with a sentence when the clip is gone. */
export const clipUrl = (): Promise<string> => (LIVE ? L.clipLink() : Promise.reject(new Error("The sample recipe has no footage.")));
