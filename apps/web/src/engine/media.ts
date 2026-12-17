// Upload gate, consent record, 7-day expiry and delete/revoke. Pure functions so the same checks can be
// ported to the API. The limits mirror services/pipeline/thodasa/cost_guard.py (Config defaults).
import type { Role } from "./room";

export const LIMITS = {
  maxBytes: 104_857_600, // 100 MiB, same as MAX_UPLOAD_BYTES
  maxSeconds: 180, // same as MAX_MEDIA_SECONDS
  ttlDays: 7, // raw media lifecycle rule in the stack
  types: ["video/mp4"] as readonly string[],
} as const;

export const CONSENT_VERSION = "2026-12-consent-v1";

/** Every box must be ticked. Wording is shown verbatim in the UI and stored by id with the version. */
export const CONSENTS = [
  { id: "own_or_permission", text: "I am the person in this clip, or everyone who appears or is heard has agreed, and they are adults." },
  { id: "hands_only", text: "The frame shows hands and ingredients only. No faces. No children are identifiable." },
  { id: "processing", text: "I understand the clip is sent to AWS services (Transcribe and Bedrock) to find vague amounts, with spending caps." },
  { id: "expiry_delete", text: "I understand the raw clip is deleted automatically after 7 days, and I can delete it sooner." },
] as const;
export type ConsentId = (typeof CONSENTS)[number]["id"];

export type MediaStatus = "ready_to_upload" | "uploaded" | "deleted" | "expired";
export interface MediaRecord {
  id: string;
  fileName: string; // cleared when deleted or expired
  mime: string;
  sizeBytes: number;
  durationSec: number;
  addedBy: string;
  addedAt: string;
  expiresAt: string;
  consent: { version: string; at: string; ids: ConsentId[] };
  status: MediaStatus;
  endedAt: string | null;
  // The sandbox never uploads. In the deployed app this becomes the S3 key after a presigned PUT.
  uploaded: boolean;
}

export interface Candidate { name: string; mime: string; sizeBytes: number; durationSec: number | null }
export type Check = { ok: true } | { ok: false; reasons: string[] };

export const canUpload = (role: Role) => role === "KEEPER" || role === "FAMILY_ADMIN" || role === "JUDGE_DEMO";
export const consentComplete = (ticked: readonly ConsentId[]) => CONSENTS.every((c) => ticked.includes(c.id));

export function validateCandidate(c: Candidate): Check {
  const reasons: string[] = [];
  if (!LIMITS.types.includes(c.mime)) reasons.push(`Only MP4 video is accepted (this is ${c.mime || "an unknown type"}).`);
  if (c.sizeBytes <= 0) reasons.push("The file is empty.");
  if (c.sizeBytes > LIMITS.maxBytes) reasons.push(`The file is ${mb(c.sizeBytes)} MB. The limit is ${mb(LIMITS.maxBytes)} MB.`);
  if (c.durationSec === null || !Number.isFinite(c.durationSec) || c.durationSec <= 0) reasons.push("The clip length could not be read.");
  else if (c.durationSec > LIMITS.maxSeconds) reasons.push(`The clip is ${Math.round(c.durationSec)} s. The limit is ${LIMITS.maxSeconds} s.`);
  return reasons.length ? { ok: false, reasons } : { ok: true };
}

const mb = (n: number) => (n / 1_048_576).toFixed(n < 10_485_760 ? 1 : 0);
const addDays = (iso: string, d: number) => new Date(new Date(iso).getTime() + d * 86_400_000).toISOString();

export function register(
  c: Candidate, role: Role, sub: string, ticked: readonly ConsentId[], id: string, now: string,
): { ok: true; record: MediaRecord } | { ok: false; reasons: string[] } {
  if (!canUpload(role)) return { ok: false, reasons: [`${role} may not upload. Ask the Keeper.`] };
  if (!consentComplete(ticked)) return { ok: false, reasons: ["Every consent box must be ticked before a clip can be added."] };
  const v = validateCandidate(c);
  if (!v.ok) return v;
  return {
    ok: true,
    record: {
      id, fileName: c.name, mime: c.mime, sizeBytes: c.sizeBytes, durationSec: c.durationSec as number,
      addedBy: sub, addedAt: now, expiresAt: addDays(now, LIMITS.ttlDays),
      consent: { version: CONSENT_VERSION, at: now, ids: [...ticked] }, status: "ready_to_upload", endedAt: null, uploaded: false,
    },
  };
}

/** Delete or revoke consent. The tombstone keeps the id and consent proof but not the file name. Idempotent. */
export function remove(m: MediaRecord, now: string): MediaRecord {
  if (m.status !== "ready_to_upload") return m;
  return { ...m, fileName: "", status: "deleted", endedAt: now };
}

/** Expire anything past its time. Returns the same array when nothing changed. */
export function sweep(list: MediaRecord[], now: string): MediaRecord[] {
  let changed = false;
  const out = list.map((m) => {
    if (m.status === "ready_to_upload" && m.expiresAt <= now) { changed = true; return { ...m, fileName: "", status: "expired" as const, endedAt: m.expiresAt }; }
    return m;
  });
  return changed ? out : list;
}

/** Permission to delete: the uploader, or a Keeper / admin of the family. */
export const canDelete = (m: MediaRecord, role: Role, sub: string) => m.addedBy === sub || role === "KEEPER" || role === "FAMILY_ADMIN";
