import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import questJson from "../data/gajar-halwa.quest.json";
import type { Quest } from "../data/types";
import { addManualAmount, canPublish, dismissCandidate, ladderOf, LADDER_KINDS, promoteCandidate, sealAndaaz } from "./quest";

const quest = questJson as unknown as Quest;
const cand = quest.candidates![0];
const sealAll = (q: Quest) => q.andaaz.reduce((acc, a) => (a.status === "needs_seal" ? sealAndaaz(acc, a.id, "r2", "dadi", "t") : acc), q);

describe("ladders are shared with the Python pipeline", () => {
  const file = JSON.parse(readFileSync(new URL("../../../../contracts/ladders.json", import.meta.url), "utf-8"));
  it("TypeScript and Python agree on every ladder, and the sample uses them unchanged", () => {
    expect(LADDER_KINDS.sort()).toEqual(Object.keys(file).sort());
    for (const a of quest.andaaz) expect(a.ladder).toEqual(ladderOf(a.ladderKind));
  });
  it("every ladder has four rungs in increasing order", () => {
    for (const k of LADDER_KINDS) {
      const v = ladderOf(k).map((r) => r.value);
      expect(v).toHaveLength(4);
      expect(v).toEqual([...v].sort((x, y) => x - y));
    }
  });
});

describe("a phrase the lexicon did not list", () => {
  it("is in the sample, open, and not an amount yet", () => {
    expect(cand.status).toBe("suggested");
    expect(quest.andaaz.some((a) => a.spokenPhrase === cand.text)).toBe(false);
  });
  it("blocks publishing even when every listed amount is sealed", () => {
    const g = canPublish(sealAll(quest));
    expect(g.ok).toBe(false);
    expect(g.reasons).toEqual([`"${cand.text}" might be a vague amount. Add it or dismiss it`]);
  });
  it("dismiss clears the block, and cannot be done twice", () => {
    const q = dismissCandidate(sealAll(quest), cand.id);
    expect(canPublish(q).ok).toBe(true);
    expect(() => dismissCandidate(q, cand.id)).toThrow();
  });
  it("add makes an unsealed amount: no AI guess, Keeper must seal it, then it can publish", () => {
    let q = promoteCandidate(sealAll(quest), cand.id, "spoon", "kaju");
    const added = q.andaaz[q.andaaz.length - 1];
    expect([added.origin, added.cueId, added.status, added.aiGuess, added.ingredient]).toEqual(["suggested", "keeper_added", "needs_seal", null, "kaju"]);
    expect(q.levels.find((L) => L.n === added.levelN)!.andaazRefs).toContain(added.id);
    expect(q.candidates![0]).toMatchObject({ status: "added", addedAs: added.id });
    expect(canPublish(q).ok).toBe(false);
    q = sealAndaaz(q, added.id, "r1", "dadi", "t");
    expect(canPublish(q).ok).toBe(true);
  });
  it("cannot be added twice, or onto a ladder that does not exist, or by a made-up id", () => {
    const q = promoteCandidate(quest, cand.id, "spoon");
    expect(() => promoteCandidate(q, cand.id, "spoon")).toThrow();
    expect(() => promoteCandidate(quest, cand.id, "bucket" as never)).toThrow();
    expect(() => promoteCandidate(quest, "c99", "spoon")).toThrow();
  });
  it("does not change the quest it was given", () => {
    const snap = JSON.stringify(quest);
    promoteCandidate(quest, cand.id, "spoon");
    dismissCandidate(quest, cand.id);
    expect(JSON.stringify(quest)).toBe(snap);
  });
});

describe("adding an amount by hand", () => {
  it("creates an unsealed amount and rejects an empty phrase or a missing step", () => {
    const q = addManualAmount(quest, "  ek aadh chammach ", 2, "spoon", "cheeni");
    const a = q.andaaz[q.andaaz.length - 1];
    expect([a.spokenPhrase, a.origin, a.status, a.aiGuess]).toEqual(["ek aadh chammach", "keeper_added", "needs_seal", null]);
    expect(() => addManualAmount(quest, "   ", 2, "spoon")).toThrow();
    expect(() => addManualAmount(quest, "x", 99, "spoon")).toThrow();
  });
  it("a published quest stays published", () => {
    const q = addManualAmount({ ...quest, status: "published" }, "thoda aur", 1, "pinch");
    expect(q.status).toBe("published");
  });
});
