import { describe, expect, it } from "vitest";
import { evidenceAt, insideClip, listenWindow } from "./evidence";

const r = (startS: number, endS: number) => ({ startS, endS });

describe("evidence moment", () => {
  it("prefers what the hands did, then what she said, then the clip", () => {
    expect(evidenceAt({ visualRange: r(6, 10.5), audioRange: r(5.5, 6.7), clip: r(5.5, 11) })).toEqual({ at: 8.3, basis: "seen" });
    expect(evidenceAt({ visualRange: null, audioRange: r(5.5, 6.7), clip: r(5.5, 11) })).toEqual({ at: 5.5, basis: "spoken" });
    expect(evidenceAt({ visualRange: null, audioRange: null, clip: r(2, 4) })).toEqual({ at: 2, basis: "clip" });
    expect(evidenceAt({ visualRange: null, audioRange: null, clip: null })).toBeNull();
  });
  it("does not call a transcript-only timing 'seen'", () => {
    const L = { visualRange: r(6, 10.5), audioRange: r(5.5, 6.7), clip: r(5.5, 11) };
    expect(evidenceAt(L, "template")).toEqual({ at: 5.5, basis: "spoken" });
    expect(evidenceAt(L, "nova")?.basis).toBe("seen");
  });
  it("refuses a time outside the loaded clip, and an unreadable length", () => {
    expect(insideClip(24, 59.2)).toBe(true);
    expect(insideClip(80, 59.2)).toBe(false);
    expect(insideClip(-1, 59.2)).toBe(false);
    expect(insideClip(3, Number.NaN)).toBe(false);
    expect(insideClip(3, 0)).toBe(false);
  });
  it("listens a little either side of her words, without leaving the clip", () => {
    expect(listenWindow(r(3.457, 4.557), 59.2)).toEqual({ startS: 3.157, endS: 4.857 });
    expect(listenWindow(r(0.1, 1), 59.2).startS).toBe(0);
    expect(listenWindow(r(58.5, 59.1), 59.2).endS).toBe(59.2);
  });
});
