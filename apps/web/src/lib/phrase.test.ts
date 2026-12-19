import { describe, expect, it } from "vitest";
import { ofIngredient } from "./phrase";

describe("ofIngredient", () => {
  it("adds the ingredient after a vague phrase", () => {
    expect(ofIngredient("thoda sa", "sugar")).toBe(" of sugar");
  });
  it("adds nothing when there is no ingredient", () => {
    expect(ofIngredient("thoda sa", null)).toBe("");
    expect(ofIngredient("thoda sa", undefined)).toBe("");
    expect(ofIngredient("thoda sa", "  ")).toBe("");
  });
  it("does not repeat the ingredient when the phrase is the ingredient", () => {
    expect(ofIngredient("sugar", "sugar")).toBe("");
    expect(ofIngredient("dry fruits", "dry fruits")).toBe("");
  });
  it("does not repeat it when the phrase already contains it, in any case", () => {
    expect(ofIngredient("Sugar thoda", "sugar")).toBe("");
  });
  it("does not mistake a short unrelated phrase for the ingredient", () => {
    expect(ofIngredient("ek chammach", "ghee")).toBe(" of ghee");
  });
});
