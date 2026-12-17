import { describe, expect, it } from "vitest";
import { emptyBoss, review, submitPhoto } from "./boss";

const photo = { name: "halwa.jpg", mime: "image/jpeg", sizeBytes: 2_000_000 };
const T = "2026-12-16T10:00:00.000Z";
const submitted = () => { const r = submitPhoto(emptyBoss(), true, photo, T); if (!r.ok) throw new Error("setup"); return r.state; };

describe("Dadi Approval boss step", () => {
  it("needs a finished quest, an image, and a sane size", () => {
    expect(submitPhoto(emptyBoss(), false, photo, T).ok).toBe(false);
    expect(submitPhoto(emptyBoss(), true, { ...photo, mime: "video/mp4" }, T).ok).toBe(false);
    expect(submitPhoto(emptyBoss(), true, { ...photo, sizeBytes: 11_000_000 }, T).ok).toBe(false);
    expect(submitPhoto(emptyBoss(), true, photo, T).ok).toBe(true);
  });
  it("only one photo waits at a time", () => {
    expect(submitPhoto(submitted(), true, photo, T).ok).toBe(false);
  });
  it("only the Keeper scores, and a learner cannot grant stars to themself", () => {
    expect(review(submitted(), "LEARNER", "riya", 3, T).ok).toBe(false);
    expect(review(submitted(), "FAMILY_ADMIN", "x", 3, T).ok).toBe(false);
  });
  it("scoring needs a waiting photo and a whole number 0-3", () => {
    expect(review(emptyBoss(), "KEEPER", "dadi", 2, T).ok).toBe(false);
    for (const bad of [-1, 4, 1.5, Number.NaN]) expect(review(submitted(), "KEEPER", "dadi", bad, T).ok).toBe(false);
  });
  it("XP is only for improvement: 1 star, then 3, then a worse retry", () => {
    let b = submitted();
    let r = review(b, "KEEPER", "dadi", 1, T); if (!r.ok) throw new Error("x");
    expect(r.grant).toBe(50); b = r.state;
    const again = submitPhoto(b, true, photo, T); if (!again.ok) throw new Error("x"); b = again.state;
    r = review(b, "KEEPER", "dadi", 3, T); if (!r.ok) throw new Error("x");
    expect(r.grant).toBe(100); expect(r.state.best).toBe(3); b = r.state;
    const worse = submitPhoto(b, true, photo, T); if (!worse.ok) throw new Error("x");
    r = review(worse.state, "KEEPER", "dadi", 2, T); if (!r.ok) throw new Error("x");
    expect(r.grant).toBe(0); expect(r.state.best).toBe(3);
    expect(r.state.reviews.map((x) => x.grant)).toEqual([50, 100, 0]);
  });
  it("records no AI score, and clears the pending photo after review", () => {
    const r = review(submitted(), "KEEPER", "dadi", 2, T); if (!r.ok) throw new Error("x");
    expect(r.state.pending).toBeNull();
    expect(r.state.reviews[0].aiStars).toBeNull();
  });
});
