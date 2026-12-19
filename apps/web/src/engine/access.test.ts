import { describe, expect, it } from "vitest";
import { canOpen, doorsFor, DOORS } from "./access";
import { cleanTitle, newestFirst, pickLatest, recipeName } from "./recipes";
import type { Role } from "./room";

const names = (r: Role) => doorsFor(r).map((d) => d.r);

describe("who sees which doors", () => {
  it("a learner only plays, guesses, cooks and reads: no upload, no checking amounts", () => {
    expect(names("LEARNER")).toEqual(["arcade", "play", "cook", "cookbook", "family"]);
    expect(canOpen("LEARNER", "upload")).toBe(false);
    expect(canOpen("LEARNER", "review")).toBe(false);
  });
  it("only the Keeper checks amounts; the admin can add videos but not check them", () => {
    expect(canOpen("KEEPER", "review")).toBe(true);
    expect(canOpen("FAMILY_ADMIN", "review")).toBe(false);
    expect(canOpen("FAMILY_ADMIN", "upload")).toBe(true);
    expect(names("KEEPER")).toContain("upload");
  });
  it("home and the how-it-was-made page are open to everyone", () => {
    for (const r of ["KEEPER", "FAMILY_ADMIN", "LEARNER", "JUDGE_DEMO"] as Role[]) { expect(canOpen(r, "home")).toBe(true); expect(canOpen(r, "forge")).toBe(true); }
  });
  it("the judge demo sees every door, and every door has a label and a job", () => {
    expect(names("JUDGE_DEMO")).toHaveLength(DOORS.length);
    for (const d of DOORS) { expect(d.label.length).toBeGreaterThan(2); expect(d.job.length).toBeGreaterThan(10); }
  });
});

describe("naming recipes", () => {
  it("never shows an id as a name", () => {
    expect(cleanTitle("8b7d3769-dabf-3280-9eb4-b3a6d1b2aa5d")).toBeNull();
    expect(cleanTitle("  Gajar ka Halwa ")).toBe("Gajar ka Halwa");
    expect(recipeName({ questId: "q-x", title: "8b7d3769-dabf-3280-9eb4-b3a6d1b2aa5d" })).toBe("Recipe");
  });
  it("tells two recipes with one title apart by the time", () => {
    const a = recipeName({ questId: "1", title: "Gajar ka Halwa", addedAt: "2026-12-18T14:10:00Z" });
    const b = recipeName({ questId: "2", title: "Gajar ka Halwa", addedAt: "2026-12-18T14:25:00Z" });
    expect(a).not.toBe(b);
    expect(a.startsWith("Gajar ka Halwa, ")).toBe(true);
  });
  it("opens the newest ready recipe by default", () => {
    const list = [
      { questId: "old", status: "published", addedAt: "2026-12-17T10:00:00Z" },
      { questId: "new-review", status: "needs_review", addedAt: "2026-12-18T10:00:00Z" },
      { questId: "new", status: "published", addedAt: "2026-12-18T09:00:00Z" },
    ];
    expect(newestFirst(list)[0].questId).toBe("new-review");
    expect(pickLatest(list)?.questId).toBe("new");
    expect(pickLatest([])).toBeNull();
  });
});
