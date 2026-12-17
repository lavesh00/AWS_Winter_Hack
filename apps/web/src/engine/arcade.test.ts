import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { measurable } from "./measurable";
import autoQuest from "../data/gajar-halwa.auto.quest.json";
import type { Quest } from "../data/types";
import { answer, band, emptyPlay, finish, restartPlay, scaleOf, stagesOf, stir, xp } from "./arcade";
import { defaultSettings } from "./measures";

const V = JSON.parse(readFileSync(new URL("../../../../contracts/arcade-vectors.json", import.meta.url), "utf-8"));
const quest = autoQuest as unknown as Quest;
const payable = quest.andaaz.filter((a) => { const L = quest.levels.find((x) => x.n === a.levelN); return L ? measurable(L) : true; }).length;
const S = defaultSettings();

describe("shared vectors (same file the Java engine runs)", () => {
  for (const c of V.band as { pouredL: number; targetL: number; band: string; points: number }[])
    it(`pour ${c.pouredL} L against ${c.targetL} L is ${c.band}`, () => { const b = band(c.pouredL, c.targetL); expect([b.id, b.points]).toEqual([c.band, c.points]); });
  for (const c of V.xp as { points: number; max: number; xp: number }[]) it(`${c.points}/${c.max} points pays ${c.xp} XP`, () => expect(xp(c.points, c.max)).toBe(c.xp));
});

describe("the automated sample", () => {
  it("is published with AI estimates and nothing sealed", () => {
    expect(quest.status).toBe("published");
    expect(quest.autoPublished).toBe(true);
    expect(quest.andaaz.every((a) => a.status === "ai_estimated" && a.keeperSealed === null && a.aiGuess)).toBe(true);
  });
  it("makes a stage per live step with the pours, and never ships a target", () => {
    const st = stagesOf(quest);
    expect(st).toHaveLength(quest.levels.length);
    expect(st.flatMap((s) => s.pours)).toHaveLength(payable); // an amount hung on a plain wait or stir is not a pour (D-063)
    expect(JSON.stringify(st)).not.toContain("targetLabel");
    expect(st.some((s) => s.kind === "stir")).toBe(true);
  });
  it("scales a pour from the ladder's own unit", () => {
    const a = quest.andaaz[0];
    const sc = scaleOf(a);
    expect(sc.unit).toBe(a.ladder[0].unit);
    expect(sc.max).toBeGreaterThan(Math.max(...a.ladder.map((r) => r.value)));
  });
  it("scores a play, pays once, and a bad pour is refused", () => {
    const a = quest.andaaz[0];
    const target = a.ladder.find((r) => r.id === a.aiGuess!.rungId)!;
    let p = emptyPlay();
    const bad = answer(quest, p, a.id, -1, S);
    expect(bad.ok).toBe(false);
    const good = answer(quest, p, a.id, target.value, S);
    if (!good.ok) throw new Error(good.error);
    expect([good.result.band, good.result.points, good.result.target.source]).toEqual(["Perfect", 100, "ai_estimate"]);
    p = good.play;
    expect(answer(quest, p, a.id, 1, S).ok).toBe(false); // one pour per step per run
    expect(finish(quest, p).ok).toBe(false);             // the other amounts are still open
    for (const x of quest.andaaz.slice(1)) {
      const r = answer(quest, p, x.id, 0, S);
      if (!r.ok) throw new Error(r.error);
      p = r.play;
    }
    const done = finish(quest, p);
    if (!done.ok) throw new Error(done.error);
    expect([done.play.total, done.play.max, done.play.xp]).toEqual([100, payable * 100, xp(100, payable * 100)]);
    expect(restartPlay(done.play).run).toBe(2);
  });
  it("shows flame control but never lets it change the score", () => {
    const L = quest.levels.find((l) => l.category === "stir" && l.timerSec)!;
    const r = stir(quest, emptyPlay(), L.n, 400);
    if (!r.ok) throw new Error(r.error);
    expect(r.play.stirs[String(L.n)]).toBe(100);
    expect(stir(quest, r.play, L.n, 5).ok).toBe(false);
    expect(r.play.total).toBe(0);
  });
});
