// One door for the arcade. In the browser sandbox it runs the arcade rules on this page against the quest in memory; in live mode
// the server holds Dadi's amounts, scores every pour and pays the XP, and this only asks. Both return the same shapes.
import type { Answer, Play, Stage } from "../engine/arcade";
import { stagesOf } from "../engine/arcade";
import { ApiError } from "../live/client";
import { LIVE } from "../live/config";
import * as F from "../live/features";
import * as L from "../live/store";
import * as S from "./sandbox";

export interface ArcadeView { title: string; titleHi: string | null; autoPublished: boolean; stages: Stage[]; play: Play }
type Fail = { ok: false; error: string };
const msg = (e: unknown): Fail => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });
const qid = () => S.getState().live?.activeQuestId ?? "";

export async function load(): Promise<({ ok: true } & ArcadeView) | Fail> {
  if (!LIVE) {
    const s = S.getState(), who = S.whoNow();
    if (s.quest.status !== "published") return { ok: false, error: "This recipe is not open for play yet. Dadi has to publish it, or the upload has to finish." };
    return { ok: true, title: s.quest.title, titleHi: s.quest.titleHi, autoPublished: Boolean(s.quest.autoPublished), stages: stagesOf(s.quest), play: S.arcadePlay(who.sub) };
  }
  try { const d = await F.arcade(qid()); return { ok: true, title: d.title, titleHi: d.titleHi, autoPublished: d.autoPublished, stages: d.stages, play: d.play }; }
  catch (e) { return e instanceof ApiError ? { ok: false, error: e.message } : msg(e); }
}

export async function pour(andaazId: string, value: number): Promise<{ ok: true; result: Answer } | Fail> {
  if (!LIVE) return S.arcadeAnswer(andaazId, value);
  try { return { ok: true, result: (await F.arcadeAnswer(qid(), andaazId, value)).result }; } catch (e) { return msg(e); }
}

export async function stirred(levelN: number, zonePct: number): Promise<{ ok: boolean }> {
  try { if (!LIVE) return S.arcadeStir(levelN, zonePct); await F.arcadeStir(qid(), levelN, zonePct); return { ok: true }; } catch { return { ok: false }; }
}

export async function finish(): Promise<{ ok: true; play: Play; xp: number } | Fail> {
  if (!LIVE) { const r = S.arcadeFinish(); return r.ok && r.play ? { ok: true, play: r.play, xp: r.xp ?? 0 } : { ok: false, error: r.ok ? "Could not finish." : r.error }; }
  try { const r = await F.arcadeFinish(qid()); void L.refresh(); return { ok: true, play: r.play, xp: r.xpGranted }; } catch (e) { return msg(e); }
}

export async function restart(): Promise<void> {
  if (!LIVE) { S.arcadeRestart(); return; }
  await F.arcadeRestart(qid());
}
