// The family's own video, for showing Dadi's hands next to a step. The server hands out a short-lived private link (15 minutes);
// we keep one per recipe and ask again a little before it runs out, so seven step players share one link and one download.
import { api } from "./client";

const LIFETIME_MS = 12 * 60 * 1000;
const cache = new Map<string, { at: number; p: Promise<string> }>();

export function clipUrl(questId: string): Promise<string> {
  const hit = cache.get(questId);
  if (hit && Date.now() - hit.at < LIFETIME_MS) return hit.p;
  const p = api<{ url: string }>("GET", `/quests/${questId}/playback`).then((r) => r.url);
  cache.set(questId, { at: Date.now(), p });
  p.catch(() => cache.delete(questId)); // a failure must not be remembered
  return p;
}

export const forgetClip = (questId?: string) => { if (questId) cache.delete(questId); else cache.clear(); };
