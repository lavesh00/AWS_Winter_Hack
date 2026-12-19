import { describe, expect, it } from "vitest";
import type { Stage } from "./arcade";
import { fraction, itemFor, recipeIngredients, recipeTools, sceneFor } from "./scene";

const st = (n: number, o: Partial<Stage> & { title: string }): Stage => ({
  n, instruction: o.title, category: "other", ingredient: null, quote: "", timerSec: null, checkpoint: null, kind: "watch", pours: [], ...o,
});
const pour = (n: number, title: string, ingredient: string, quote = ""): Stage =>
  st(n, { title, ingredient, category: "add", kind: "pour", quote, pours: [{ andaazId: `a${n}`, phrase: "thoda sa", ingredient, unit: "tbsp", max: 8, step: 0.25 }] });

const HALWA: Stage[] = [
  pour(1, "Pour ghee into the kadhai", "ghee"),
  st(2, { title: "Grate the carrots", category: "prep", ingredient: "gajar", quote: "गाजर कद्दूकस करो" }),
  pour(3, "Add grated carrots", "gajar"),
  st(4, { title: "Stir carrots on low flame", category: "stir", kind: "stir", timerSec: 30, quote: "धीमी आँच पर चलाती रहो" }),
  pour(5, "Pour in milk", "milk"),
  pour(6, "Add sugar", "sugar"),
  st(7, { title: "Take it off the heat and serve", category: "serve" }),
];

describe("what the ingredient looks like", () => {
  it("knows English, Hinglish and Devanagari names", () => {
    expect(itemFor("ghee")?.key).toBe("ghee");
    expect(itemFor("घी")?.key).toBe("ghee");
    expect(itemFor("doodh")?.key).toBe("milk");
    expect(itemFor("गाजर")?.key).toBe("gajar");
    expect(itemFor("Cheeni")?.key).toBe("sugar");
    expect(itemFor("kaju badam")?.key).toBe("nuts");
  });
  it("an ingredient it has never heard of still gets a jar, and always the same colour", () => {
    const a = itemFor("singhara atta pinni"), b = itemFor("singhara atta pinni");
    expect(a).not.toBeNull();
    expect(a!.color).toMatch(/^#/);
    expect(a).toEqual(b);
  });
  it("nothing in, nothing out", () => { expect(itemFor(null)).toBeNull(); expect(itemFor("  ")).toBeNull(); });
});

describe("what the kitchen shows for a stage", () => {
  it("a pour stage is a pour into the kadhai with the ingredient in the jar", () => {
    const s = sceneFor(HALWA, 0);
    expect(s.action).toBe("pour"); expect(s.vessel).toBe("kadhai"); expect(s.ingredient?.key).toBe("ghee"); expect(s.pan).toEqual([]);
  });
  it("grating puts a board and a grater on the counter with the stove off", () => {
    const s = sceneFor(HALWA, 1);
    expect(s.action).toBe("grate"); expect(s.vessel).toBe("board"); expect(s.heat).toBe("off"); expect(s.tools).toContain("grater");
  });
  it("a slow stir keeps the flame low, in either language", () => {
    expect(sceneFor(HALWA, 3).heat).toBe("low");
    expect(sceneFor(HALWA, 3).action).toBe("stir");
  });
  it("what went into the pan earlier is still there, but what was only prepared is not", () => {
    const s = sceneFor(HALWA, 4);
    expect(s.pan.map((p) => p.key)).toEqual(["ghee", "gajar"]);
    expect(s.fill).toBeGreaterThan(sceneFor(HALWA, 0).fill);
  });
  it("serving shows a plate with the stove off", () => {
    const s = sceneFor(HALWA, 6);
    expect(s.action).toBe("serve"); expect(s.tools).toContain("plate"); expect(s.heat).toBe("off");
  });
  it("other recipes work: a pressure cooker with a lid, a tawa for roti", () => {
    const dal = [st(1, { title: "Close the pressure cooker lid and wait for the seeti", category: "wait", timerSec: 60 })];
    expect(sceneFor(dal, 0).vessel).toBe("cooker"); expect(sceneFor(dal, 0).lid).toBe(true);
    const roti = [st(1, { title: "Cook the roti on the tawa", category: "stir", kind: "stir" })];
    expect(sceneFor(roti, 0).vessel).toBe("tawa");
  });
  it("an index past the end is the last stage, never a crash", () => { expect(sceneFor(HALWA, 99).action).toBe("serve"); });
});

describe("the shelf and the wall", () => {
  it("one jar for each ingredient, once", () => { expect(recipeIngredients(HALWA).map((i) => i.key)).toEqual(["ghee", "gajar", "milk", "sugar"]); });
  it("the wall has the karchhi plus every tool the recipe uses", () => {
    const tools = recipeTools(HALWA);
    expect(tools[0]).toBe("karchhi"); expect(tools).toContain("grater"); expect(tools).toContain("plate");
    expect(new Set(tools).size).toBe(tools.length);
  });
  it("the pour fraction stays between empty and full", () => {
    expect(fraction(-1, 8)).toBe(0); expect(fraction(4, 8)).toBe(0.5); expect(fraction(20, 8)).toBe(1); expect(fraction(1, 0)).toBe(0);
  });
});
