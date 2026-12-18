import { describe, expect, it } from "vitest";
import type { Answer } from "../engine/arcade";
import { vesselFor } from "../components/ui/VesselGlyph";
import { verdictOf } from "./verdict";

const ans = (band: Answer["band"], poured: number, target: number, pu = "tbsp", tu = "tbsp"): Answer => ({
  andaazId: "a", levelN: 1, poured: { value: poured, unit: pu }, target: { label: `${target} ${tu}`, value: target, unit: tu, source: "dadi" },
  band, bandHi: "", points: 0,
});

describe("verdictOf", () => {
  it("praises an exact or Shabaash pour", () => {
    expect(verdictOf(ans("Perfect", 2, 2)).tone).toBe("good");
    expect(verdictOf(ans("Shabaash", 2, 2)).text).toBe("Bilkul Dadi jaisa");
  });
  it("says which way a near miss went", () => {
    expect(verdictOf(ans("Close", 3, 2))).toMatchObject({ text: "Thoda kam", over: true });
    expect(verdictOf(ans("Close", 1, 2))).toMatchObject({ text: "Thoda aur", over: false });
  });
  it("calls a big overpour out and a big underpour out", () => {
    expect(verdictOf(ans("Far", 8, 2)).text).toBe("Arre, itna?!");
    expect(verdictOf(ans("Far", 0.5, 2)).text).toBe("Arre, itna kam?!");
    expect(verdictOf(ans("Andaaz", 6, 2)).text).toBe("Bas bas bas!");
  });
  it("does not guess a direction when the units differ", () => {
    expect(verdictOf(ans("Far", 5, 2, "tsp", "katori")).over).toBeNull();
  });
});

describe("vesselFor", () => {
  it("maps the ladder units to a vessel", () => {
    expect(vesselFor("katori")).toBe("katori");
    expect(vesselFor("tbsp")).toBe("chammach");
    expect(vesselFor("tsp")).toBe("chammach");
    expect(vesselFor("pinch")).toBe("chutki");
    expect(vesselFor("handful")).toBe("mutthi");
    expect(vesselFor("ml")).toBe("glass");
    expect(vesselFor("L")).toBe("glass");
  });
});
