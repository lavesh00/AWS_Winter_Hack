import { describe, expect, it } from "vitest";
import { bestStreak, direction, gapWords, pourRate, reaction, streakAfter } from "./feel";

const ans = (band: "Perfect" | "Shabaash" | "Close" | "Andaaz" | "Far", poured: number, target: number) =>
  ({ band, poured: { value: poured, unit: "tbsp" }, target: { label: `${target} tbsp`, value: target, unit: "tbsp", source: "dadi" as const } });

describe("Dadi's reactions", () => {
  it("is proud and throws a party for a perfect or shabaash pour", () => {
    for (const b of ["Perfect", "Shabaash"] as const) { const r = reaction(ans(b, 4, 4)); expect(r.mood).toBe("proud"); expect(r.party).toBe("big"); expect(r.shake).toBe(false); }
  });
  it("says which way to correct a close pour", () => {
    expect(reaction(ans("Close", 5.5, 4)).en).toMatch(/less/);
    expect(reaction(ans("Close", 2.5, 4)).en).toMatch(/more/);
  });
  it("is startled, with no party, when the pour is far off, and says too much or too little", () => {
    const over = reaction(ans("Far", 12, 4)), under = reaction(ans("Far", 0.5, 4));
    expect(over.mood).toBe("oops"); expect(over.shake).toBe(true); expect(over.party).toBe("none");
    expect(over.en).toMatch(/so much/i); expect(under.en).toMatch(/so little/i);
  });
  it("always has words in Hindi and English", () => {
    for (const b of ["Perfect", "Shabaash", "Close", "Andaaz", "Far"] as const) { const r = reaction(ans(b, 3, 4)); expect(r.hi.length).toBeGreaterThan(3); expect(r.en.length).toBeGreaterThan(3); }
  });
});

describe("the streak", () => {
  it("grows on close-or-better (50 points and up) and breaks on anything less", () => {
    expect(streakAfter(2, 50)).toBe(3);
    expect(streakAfter(2, 20)).toBe(0);
    expect(bestStreak([100, 80, 50, 20, 100, 100])).toBe(3);
    expect(bestStreak([])).toBe(0);
  });
});

describe("the gap in words", () => {
  it("names the size and the direction", () => {
    expect(gapWords(4, 4)).toBe("spot on");
    expect(gapWords(4.2, 4)).toBe("spot on");
    expect(gapWords(4.8, 4)).toBe("a little too much");
    expect(gapWords(2.5, 4)).toBe("quite a bit too little");
    expect(gapWords(7, 4)).toBe("a lot too much");
    expect(gapWords(12, 4)).toBe("far too much");
    expect(direction(5, 4)).toBe("more"); expect(direction(3, 4)).toBe("less"); expect(direction(4, 0)).toBe("same");
  });
});

describe("pouring", () => {
  it("starts slow so a small amount is easy to hit and speeds up the longer the jar is held", () => {
    expect(pourRate(0)).toBeLessThan(pourRate(800));
    expect(pourRate(800)).toBeLessThan(pourRate(3000));
    expect(pourRate(10_000)).toBeCloseTo(pourRate(1600), 6);
  });
});
