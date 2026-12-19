import { describe, expect, it } from "vitest";
import { measurable } from "./measurable";

describe("which steps can have an amount", () => {
  it("steps that add an ingredient do", () => { expect(measurable({ category: "add", ingredient: "ghee" })).toBe(true); });
  it("a plain stir, wait, prep or serve never does", () => {
    for (const category of ["stir", "wait", "prep", "serve"] as const) expect(measurable({ category, ingredient: null })).toBe(false);
  });
  it("preparing or serving never has one, even with an ingredient named", () => {
    expect(measurable({ category: "prep", ingredient: "carrot" })).toBe(false);
    expect(measurable({ category: "serve", ingredient: "halwa" })).toBe(false);
  });
  it("a step that stirs but also adds something does: add the cardamom and stir", () => {
    expect(measurable({ category: "stir", ingredient: "elaichi" })).toBe(true);
    expect(measurable({ category: "stir", ingredient: "  " })).toBe(false);
  });
  it("when the video model could not tell what a step is, an amount is still allowed", () => { expect(measurable({ category: "other", ingredient: null })).toBe(true); });
});
