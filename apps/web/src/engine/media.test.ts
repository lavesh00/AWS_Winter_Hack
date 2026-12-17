import { describe, expect, it } from "vitest";
import { CONSENTS, LIMITS, canDelete, canUpload, consentComplete, register, remove, sweep, validateCandidate, type ConsentId } from "./media";

const all = CONSENTS.map((c) => c.id) as ConsentId[];
const good = { name: "halwa.mp4", mime: "video/mp4", sizeBytes: 20_000_000, durationSec: 95 };
const T0 = "2026-12-16T10:00:00.000Z";

describe("upload validation (mirrors CostGuard limits)", () => {
  it("accepts a normal clip", () => expect(validateCandidate(good).ok).toBe(true));
  it("rejects wrong type, oversize, too long, unreadable, empty", () => {
    const bad = (p: Partial<Omit<typeof good, "durationSec">> & { durationSec?: number | null }) => validateCandidate({ ...good, ...p });
    expect(bad({ mime: "image/png" }).ok).toBe(false);
    expect(bad({ sizeBytes: LIMITS.maxBytes + 1 }).ok).toBe(false);
    expect(bad({ durationSec: LIMITS.maxSeconds + 1 }).ok).toBe(false);
    expect(bad({ durationSec: null }).ok).toBe(false);
    expect(bad({ durationSec: Number.NaN }).ok).toBe(false);
    expect(bad({ sizeBytes: 0 }).ok).toBe(false);
  });
  it("accepts exactly the limits", () => {
    expect(validateCandidate({ ...good, sizeBytes: LIMITS.maxBytes, durationSec: LIMITS.maxSeconds }).ok).toBe(true);
  });
  it("reports every problem, not just the first", () => {
    const r = validateCandidate({ name: "x", mime: "video/webm", sizeBytes: LIMITS.maxBytes + 1, durationSec: 999 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasons).toHaveLength(3);
  });
});

describe("consent gate", () => {
  it("needs every box", () => {
    expect(consentComplete(all)).toBe(true);
    for (const missing of all) expect(consentComplete(all.filter((i) => i !== missing))).toBe(false);
    expect(consentComplete([])).toBe(false);
  });
  it("register refuses without full consent and stores the consent snapshot with it", () => {
    expect(register(good, "KEEPER", "dadi", all.slice(1), "m1", T0).ok).toBe(false);
    const r = register(good, "KEEPER", "dadi", all, "m1", T0);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.record.consent.ids).toEqual(all);
      expect(r.record.consent.version).toMatch(/consent-v1/);
      expect(r.record.uploaded).toBe(false);
    }
  });
  it("learners cannot upload", () => {
    expect(canUpload("LEARNER")).toBe(false);
    const r = register(good, "LEARNER", "riya", all, "m1", T0);
    expect(r.ok).toBe(false);
  });
});

describe("expiry, delete and revoke", () => {
  const rec = () => { const r = register(good, "KEEPER", "dadi", all, "m1", T0); if (!r.ok) throw new Error("setup"); return r.record; };
  it("expires exactly 7 days after being added", () => {
    const m = rec();
    expect(m.expiresAt).toBe("2026-12-23T10:00:00.000Z");
    expect(sweep([m], "2026-12-23T09:59:59.999Z")[0].status).toBe("ready_to_upload");
    const s = sweep([m], "2026-12-23T10:00:00.000Z")[0];
    expect(s.status).toBe("expired");
    expect(s.fileName).toBe("");
  });
  it("sweep returns the same array when nothing expired", () => {
    const list = [rec()];
    expect(sweep(list, T0)).toBe(list);
  });
  it("delete clears the file name, keeps the consent proof, and is idempotent", () => {
    const d = remove(rec(), "2026-12-17T00:00:00.000Z");
    expect(d.status).toBe("deleted");
    expect(d.fileName).toBe("");
    expect(d.consent.ids).toEqual(all);
    expect(remove(d, "2026-12-18T00:00:00.000Z")).toBe(d);
  });
  it("an expired clip cannot later be marked deleted", () => {
    const e = sweep([rec()], "2027-01-01T00:00:00.000Z")[0];
    expect(remove(e, "2027-01-02T00:00:00.000Z").status).toBe("expired");
  });
  it("who may delete", () => {
    const m = rec();
    expect(canDelete(m, "KEEPER", "dadi")).toBe(true);
    expect(canDelete(m, "FAMILY_ADMIN", "other")).toBe(true);
    expect(canDelete(m, "LEARNER", "riya")).toBe(false);
  });
});
