import { describe, expect, it } from "vitest";
import sample from "../data/gajar-halwa.auto.quest.json";
import { parseQuestFile } from "./importQuest";

const text = (o: unknown) => JSON.stringify(o);

describe("quest file import", () => {
  it("accepts the sample quest as a file", () => {
    const r = parseQuestFile(text(sample));
    expect(r.ok && r.quest.levels.length).toBe(sample.levels.length);
  });
  it("says what is wrong instead of showing a broken page", () => {
    expect(parseQuestFile("{not json")).toEqual({ ok: false, error: "That file is not JSON." });
    expect(parseQuestFile(text({ schema: "other" })).ok).toBe(false);
    expect(parseQuestFile(text({ ...sample, levels: [] }))).toMatchObject({ ok: false, error: "The quest has no steps." });
    expect(parseQuestFile(text({ ...sample, levels: [{ n: "1" }] })).ok).toBe(false);
    expect(parseQuestFile(text({ ...sample, andaaz: [{ id: "a1", ladder: [], levelN: 1 }] })).ok).toBe(false);
    expect(parseQuestFile(text({ ...sample, scripted: undefined })).ok).toBe(false);
    expect(parseQuestFile("x".repeat(2_000_001)).ok).toBe(false);
  });
  it("fills a missing candidates list rather than crash later", () => {
    const { candidates: _c, ...rest } = sample as Record<string, unknown>;
    const r = parseQuestFile(text(rest));
    expect(r.ok && Array.isArray(r.quest.candidates)).toBe(true);
  });
});
