import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bossGrant, bossXp, capAiStars, combo, FLAT_XP, guessXp, levelXp, rankFor } from "./rules";
import { emptyLedger, grant, xpOf } from "./ledger";
import { apply, can, newRoom, publicView, RoomError, type Actor, type Command, type RoomState } from "./room";
import questJson from "../data/gajar-halwa.quest.json";
import type { Quest } from "../data/types";
import { canPublish, dismissCandidate, editLevel, sealAndaaz } from "./quest";
import { buildDictionary, describe as describeUnit } from "./units";

const vectors = JSON.parse(readFileSync(new URL("../../../../contracts/engine-vectors.json", import.meta.url), "utf-8"));

describe("golden vectors (shared with the Java API)", () => {
  for (const v of vectors.ranks as { xp: number; rank: string }[])
    it(`rank at ${v.xp} xp is ${v.rank}`, () => expect(rankFor(v.xp).name).toBe(v.rank));
  for (const v of vectors.guessXp as { distance: number; double: boolean; xp: number }[])
    it(`distance ${v.distance} double=${v.double} -> ${v.xp}`, () => expect(guessXp(v.distance, v.double)).toBe(v.xp));
  for (const v of vectors.combo as { onPaceStreak: number; combo: number; levelXp: number }[])
    it(`streak ${v.onPaceStreak} -> x${v.combo} = ${v.levelXp}`, () => {
      expect(combo(v.onPaceStreak)).toBe(v.combo);
      expect(levelXp(v.onPaceStreak)).toBe(v.levelXp);
    });
  for (const v of vectors.boss as { stars: number; xp: number }[])
    it(`${v.stars} stars -> ${v.xp}`, () => expect(bossXp(v.stars)).toBe(v.xp));
  for (const v of vectors.bossImprovement as { bestStarsBefore: number; stars: number; grant: number }[])
    it(`best ${v.bestStarsBefore} then ${v.stars} -> grant ${v.grant}`, () => expect(bossGrant(v.bestStarsBefore, v.stars)).toBe(v.grant));
  it("flat awards match the spec", () => expect(FLAT_XP).toEqual(vectors.flat));
});

describe("AI star cap", () => {
  it("never lets the AI award a 3rd star", () => {
    expect([0, 1, 2, 3, 4, 99].map(capAiStars)).toEqual([0, 1, 2, 2, 2, 2]);
  });
});

describe("ledger idempotency", () => {
  it("a replayed action grants 0 and leaves xp unchanged", () => {
    let l = emptyLedger();
    const g = { actionId: "QUEST#q#LEVEL#1#RUN#1#riya", sub: "riya", amount: 40, reason: "level" };
    const first = grant(l, g, "t"); l = first.state;
    const second = grant(l, g, "t");
    expect(first.granted).toBe(40);
    expect(second.granted).toBe(0); expect(second.duplicate).toBe(true);
    expect(xpOf(second.state, "riya")).toBe(40);
  });
  it("200 concurrent-style replays of one action award exactly once", () => {
    let l = emptyLedger(); let total = 0;
    for (let i = 0; i < 200; i++) { const r = grant(l, { actionId: "A", sub: "s", amount: 100, reason: "x" }, "t"); l = r.state; total += r.granted; }
    expect(total).toBe(100);
  });
});

const keeper: Actor = { sub: "dadi", role: "KEEPER", familyId: "fam1" };
const riya: Actor = { sub: "riya", role: "LEARNER", familyId: "fam1" };
const kabir: Actor = { sub: "kabir", role: "LEARNER", familyId: "fam1" };
const stranger: Actor = { sub: "eve", role: "KEEPER", familyId: "OTHER" };
const ladder = [1, 2, 3, 4].map((n) => ({ id: `r${n}`, label: `${n}`, value: n, unit: "tbsp" }));
const room = (): RoomState => newRoom("ABC123", "fam1", [{ andaazId: "a01", spokenPhrase: "thoda sa", ladder }], emptyLedger());
let k = 0;
const send = (s: RoomState, actor: Actor, cmd: Command) => apply(s, { key: `k${k++}`, actor, cmd, now: "t" }).state;

describe("Thoda Sa? room", () => {
  it("plays a full round and pays out by ladder distance", () => {
    let s = send(room(), keeper, { type: "OPEN_ROUND" });
    s = send(s, riya, { type: "SUBMIT_GUESS", rungId: "r2", double: false });   // exact
    s = send(s, kabir, { type: "SUBMIT_GUESS", rungId: "r3", double: false });  // 1 away
    s = send(s, keeper, { type: "SEAL", rungId: "r2" });
    s = send(s, keeper, { type: "REVEAL" });
    expect(xpOf(s.ledger, "riya")).toBe(100);
    expect(xpOf(s.ledger, "kabir")).toBe(50);
    expect(xpOf(s.ledger, "dadi")).toBe(50); // keeper stamp
  });

  it("does not leak the sealed amount or other guesses before reveal (viewer projection)", () => {
    let s = send(room(), keeper, { type: "OPEN_ROUND" });
    s = send(s, riya, { type: "SUBMIT_GUESS", rungId: "r2", double: false });
    s = send(s, keeper, { type: "SEAL", rungId: "r4" });
    for (const phase of [publicView(s, "kabir"), publicView(s, "riya")]) {
      expect(phase.sealedRungId).toBeNull();
      expect(phase.guessesByPlayer).toBeNull();
      // every rung is visible by design (they are the choices), so check the sealing metadata instead
      expect(JSON.stringify(phase)).not.toMatch(/dadi|sealedBy|"sealed"/);
    }
    expect(publicView(s, "kabir").guessCount).toBe(1); // a count is public, the contents are not
    expect(publicView(s, "riya").myGuess?.rungId).toBe("r2");
    expect(publicView(s, "kabir").myGuess).toBeNull();
    s = send(s, keeper, { type: "REVEAL" });
    expect(publicView(s, "kabir").sealedRungId).toBe("r4");
  });

  it("is idempotent on retried commands and on a second guess", () => {
    let s = send(room(), keeper, { type: "OPEN_ROUND" });
    const env = { key: "same", actor: riya, cmd: { type: "SUBMIT_GUESS", rungId: "r1", double: false } as Command, now: "t" };
    const a = apply(s, env); const b = apply(a.state, env);
    expect(b.replay).toBe(true); expect(b.state.version).toBe(a.state.version);
    const c = send(a.state, riya, { type: "SUBMIT_GUESS", rungId: "r4", double: true }); // different key, already locked
    expect(c.guesses[0].riya.rungId).toBe("r1");
  });

  it("scores 200 votes exactly once even if REVEAL is retried", () => {
    let s = send(room(), keeper, { type: "OPEN_ROUND" });
    for (let i = 0; i < 200; i++) s = send(s, { sub: `p${i}`, role: "LEARNER", familyId: "fam1" }, { type: "SUBMIT_GUESS", rungId: "r2", double: false });
    s = send(s, keeper, { type: "SEAL", rungId: "r2" });
    const env = { key: "reveal", actor: keeper, cmd: { type: "REVEAL" } as Command, now: "t" };
    const first = apply(s, env); const again = apply(first.state, env);
    const total = Object.values(again.state.ledger.grants).filter((g) => g.reason.includes("guess")).reduce((a, g) => a + g.amount, 0);
    expect(total).toBe(200 * 100);
  });

  it("enforces roles and phases (fail closed)", () => {
    const s = send(room(), keeper, { type: "OPEN_ROUND" });
    expect(() => apply(s, { key: "x1", actor: riya, cmd: { type: "SEAL", rungId: "r1" }, now: "t" })).toThrow(RoomError);
    expect(() => apply(s, { key: "x2", actor: keeper, cmd: { type: "SUBMIT_GUESS", rungId: "r1", double: false }, now: "t" })).toThrow(/may not/);
    expect(() => apply(s, { key: "x3", actor: keeper, cmd: { type: "REVEAL" }, now: "t" })).toThrow(/nothing sealed/);
    expect(() => apply(s, { key: "x4", actor: riya, cmd: { type: "SUBMIT_GUESS", rungId: "zzz", double: false }, now: "t" })).toThrow(/rung/);
    const sealed = send(s, keeper, { type: "SEAL", rungId: "r1" });
    expect(() => apply(sealed, { key: "x5", actor: riya, cmd: { type: "SUBMIT_GUESS", rungId: "r1", double: false }, now: "t" })).toThrow(/closed/);
  });

  it("other families get a 404, not a 403 (existence is not leaked)", () => {
    try { apply(room(), { key: "y", actor: stranger, cmd: { type: "OPEN_ROUND" }, now: "t" }); expect.unreachable(); }
    catch (e) { expect((e as RoomError).code).toBe(404); }
  });

  it("role matrix", () => {
    const rows: [Actor["role"], Command["type"], boolean][] = [
      ["KEEPER", "SEAL", true], ["LEARNER", "SEAL", false], ["LEARNER", "REVEAL", false],
      ["LEARNER", "SUBMIT_GUESS", true], ["KEEPER", "SUBMIT_GUESS", false], ["FAMILY_ADMIN", "SEAL", false],
      ["JUDGE_DEMO", "SEAL", true], ["JUDGE_DEMO", "SUBMIT_GUESS", true], ["LEARNER", "OPEN_ROUND", false],
    ];
    for (const [role, cmd, want] of rows) expect(can(role, cmd), `${role} ${cmd}`).toBe(want);
  });
});

describe("Dadi Units", () => {
  it("builds mean and spread from sealed samples only", () => {
    const d = buildDictionary([
      { cueId: "thoda_sa", ingredient: "ghee", value: 2, unit: "tbsp", questId: "a" },
      { cueId: "thoda_sa", ingredient: "ghee", value: 3, unit: "tbsp", questId: "b" },
      { cueId: "thoda_sa", ingredient: "ghee", value: 2.5, unit: "tbsp", questId: "c" },
    ]);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ samples: 3, mean: 2.5, spread: 0.5 });
    expect(describeUnit(d[0], "thoda sa")).toBe("thoda sa ghee = 2.5 ± 0.5 tbsp, 3 samples");
  });
});

describe("publish gate on the real generated sample quest (mirror of the Python gate)", () => {
  const quest = questJson as unknown as Quest;
  it("starts closed, with every amount named as a blocker", () => {
    const g = canPublish(quest);
    expect(g.ok).toBe(false);
    expect(g.reasons.filter((r) => r.includes("no amount sealed"))).toHaveLength(quest.andaaz.length);
  });
  it("opens only after every amount is sealed, and never lets the AI have sealed one", () => {
    expect(quest.andaaz.every((a) => a.aiGuess === null && a.keeperSealed === null)).toBe(true);
    let q = quest;
    quest.andaaz.forEach((a, i) => { q = sealAndaaz(q, a.id, a.ladder[i % 4].id, "dadi", "t"); if (i < quest.andaaz.length - 1) expect(canPublish(q).ok).toBe(false); });
    expect(canPublish(q).ok).toBe(false); // every amount sealed, but one unlisted phrase is still undecided
    expect(canPublish(q).reasons.join()).toContain("might be a vague amount");
    for (const c of q.candidates ?? []) q = dismissCandidate(q, c.id);
    expect(canPublish(q).ok).toBe(true);
    expect(q.levels.every((L) => L.status === "ready")).toBe(true);
  });
  it("rejects a rung that is not on the ladder, and a rejected step leaves the gate", () => {
    expect(() => sealAndaaz(quest, quest.andaaz[0].id, "r9", "dadi", "t")).toThrow();
    let q = quest;
    quest.andaaz.forEach((a) => { q = sealAndaaz(q, a.id, "r1", "dadi", "t"); });
    for (const c of q.candidates ?? []) q = dismissCandidate(q, c.id);
    expect(canPublish(editLevel(q, 7, { rejected: true })).ok).toBe(true);
  });
});
