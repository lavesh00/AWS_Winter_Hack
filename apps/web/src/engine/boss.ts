// Dadi Approval: the boss step after the last level. The cook submits a photo, only the Keeper scores it.
// No model scores anything here. `aiStars` is always null until a Bedrock path exists, and if one is added
// its value passes through capAiStars (max 2); the third star is only ever the Keeper's tap.
import { bossGrant } from "./rules";
import type { Role } from "./room";

export interface BossReview { stars: number; by: string; at: string; grant: number; aiStars: null }
export interface BossState {
  pending: { name: string; at: string } | null; // a photo waiting for the Keeper
  best: number; // best stars so far; XP is only for improving on it
  reviews: BossReview[];
}
export const emptyBoss = (): BossState => ({ pending: null, best: 0, reviews: [] });

type Out<T> = ({ ok: true } & T) | { ok: false; error: string };

export function submitPhoto(b: BossState, finished: boolean, photo: { name: string; mime: string; sizeBytes: number }, at: string): Out<{ state: BossState }> {
  if (!finished) return { ok: false, error: "Finish every step first. The photo check comes last." };
  if (!photo.mime.startsWith("image/")) return { ok: false, error: "Choose a photo (JPEG or PNG)." };
  if (photo.sizeBytes <= 0 || photo.sizeBytes > 10_485_760) return { ok: false, error: "The photo must be under 10 MB." };
  if (b.pending) return { ok: false, error: "A photo is already waiting for Dadi." };
  return { ok: true, state: { ...b, pending: { name: photo.name, at } } };
}

export function review(b: BossState, role: Role, sub: string, stars: number, at: string): Out<{ state: BossState; grant: number }> {
  if (role !== "KEEPER") return { ok: false, error: "Only the Keeper can give stars." };
  if (!b.pending) return { ok: false, error: "There is no photo waiting." };
  if (!Number.isInteger(stars) || stars < 0 || stars > 3) return { ok: false, error: "Stars are 0, 1, 2 or 3." };
  const grant = bossGrant(b.best, stars);
  const entry: BossReview = { stars, by: sub, at, grant, aiStars: null };
  return { ok: true, grant, state: { pending: null, best: Math.max(b.best, stars), reviews: [...b.reviews, entry] } };
}
