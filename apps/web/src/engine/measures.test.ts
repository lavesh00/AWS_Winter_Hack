import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ladders from "../../../../contracts/ladders.json";
import type { Rung } from "../data/types";
import { addRung, DEFAULT_KATORI_L, defaultSettings, describeRung, formatVolume, katoriNote, MAX_RUNGS, toLiters, validKatori } from "./measures";

const V = JSON.parse(readFileSync(new URL("../../../../contracts/measures-vectors.json", import.meta.url), "utf-8"));
const ladderOf = (k: string): Rung[] => (ladders as Record<string, Omit<Rung, "id">[]>)[k].map((r, i) => ({ id: `r${i + 1}`, ...r }));

describe("shared vectors (same file the Python mirror runs)", () => {
  for (const c of V.toLiters as { value: number; unit: string; katoriL: number; liters: number | null }[]) {
    it(`${c.value} ${c.unit} with katori ${c.katoriL} L`, () => {
      const got = toLiters(c.value, c.unit, { katoriL: c.katoriL });
      if (c.liters === null) expect(got).toBeNull(); else expect(got).toBeCloseTo(c.liters, 9);
    });
  }
  for (const c of V.addRung as { name: string; ladder: string; value: number; unit: string; ok: boolean; order?: string[]; newId?: string; newLabel?: string }[]) {
    it(c.name, () => {
      const r = addRung(ladderOf(c.ladder), c.value, c.unit, defaultSettings());
      expect(r.ok).toBe(c.ok);
      if (r.ok) {
        expect(r.ladder.map((x) => x.id)).toEqual(c.order);
        expect([r.rung.id, r.rung.label, r.rung.custom]).toEqual([c.newId, c.newLabel, true]);
      }
    });
  }
});

describe("litres on screen", () => {
  it("shows millilitres and litres together, so the unit a person pours and the standard unit both appear", () => {
    expect(formatVolume(0.06)).toBe("60 ml (0.06 L)");
    expect(formatVolume(0.15)).toBe("150 ml (0.15 L)");
    expect(formatVolume(0.000625)).toBe("0.6 ml (0.0006 L)");
    expect(formatVolume(1.5)).toBe("1.5 L");
  });
  it("describes a rung, and leaves a non-volume rung alone", () => {
    expect(describeRung({ label: "4 tbsp", value: 4, unit: "tbsp" }, defaultSettings())).toBe("4 tbsp = 60 ml (0.06 L)");
    expect(describeRung({ label: "a bit", value: 1, unit: "pinch" }, defaultSettings())).toBe("a bit");
  });
  it("the katori default is stated as a default, and a family value is not", () => {
    expect(DEFAULT_KATORI_L).toBe(0.15);
    expect(katoriNote(defaultSettings())).toContain("default, not measured");
    expect(katoriNote({ katoriL: 0.2 })).not.toContain("default");
  });
  it("changing the katori size changes only katori amounts", () => {
    const big = { katoriL: 0.25 };
    expect(toLiters(2, "katori", big)).toBeCloseTo(0.5, 9);
    expect(toLiters(2, "tbsp", big)).toBeCloseTo(0.03, 9);
  });
  it("katori size must be a plausible bowl", () => {
    expect([0.04, 0.05, 0.15, 0.5, 0.51, NaN].map(validKatori)).toEqual([false, true, true, true, false, false]);
  });
});

describe("adding a choice never disturbs what is already there", () => {
  it("keeps every old id and value, and the original ladder is untouched", () => {
    const before = ladderOf("spoon");
    const snap = JSON.stringify(before);
    const r = addRung(before, 3, "tbsp", defaultSettings());
    expect(JSON.stringify(before)).toBe(snap);
    if (!r.ok) throw new Error("setup");
    for (const old of before) expect(r.ladder.find((x) => x.id === old.id)).toEqual(old);
  });
  it("can be done repeatedly up to the cap, with unique ids", () => {
    let l = ladderOf("spoon");
    for (const v of [5, 6, 7, 8]) { const r = addRung(l, v, "tbsp", defaultSettings()); if (!r.ok) throw new Error(r.error); l = r.ladder; }
    expect(l).toHaveLength(MAX_RUNGS);
    expect(new Set(l.map((x) => x.id)).size).toBe(MAX_RUNGS);
    const over = addRung(l, 9, "tbsp", defaultSettings());
    expect(over.ok).toBe(false);
  });
  it("orders by real volume: a katori amount lands among spoons by its litres", () => {
    const r = addRung(ladderOf("spoon"), 1, "katori", defaultSettings()); // 150 ml is beyond 4 tbsp (60 ml)
    expect(r.ok && r.ladder[r.ladder.length - 1].label).toBe("1 katori");
  });
});
