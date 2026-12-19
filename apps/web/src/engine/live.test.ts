import { describe, expect, it } from "vitest";
import { SUGGESTED, ago, delivery, isFresh, pace, span } from "./live";

describe("Rasoi Live rules", () => {
  it("sets a cook against Dadi's own timing", () => {
    expect(pace(null, 120).id).toBe("waiting");
    expect(pace(30, null)).toEqual({ id: "no_timer", words: "on this step for 30s" });
    expect(pace(30, 120).id).toBe("before");
    expect(pace(115, 120).id).toBe("on_pace");
    expect(pace(240, 120).id).toBe("on_pace");
    expect(pace(241, 120).id).toBe("slow");
    expect(pace(30, 120).words).toBe("30s of Dadi's 2m");
  });
  it("writes durations a person would say", () => {
    expect(span(45)).toBe("45s");
    expect(span(60)).toBe("1m");
    expect(span(95)).toBe("1m 35s");
    expect(span(-3)).toBe("0s");
  });
  it("says how long ago, and whether a word landed", () => {
    const now = Date.parse("2026-12-18T10:10:00Z");
    expect(ago("2026-12-18T10:09:58Z", now)).toBe("just now");
    expect(ago("2026-12-18T10:09:20Z", now)).toBe("40s ago");
    expect(ago("2026-12-18T10:07:00Z", now)).toBe("3 min ago");
    expect(delivery(null, now)).toBe("");
    expect(delivery({ at: "2026-12-18T10:09:55Z" }, now)).toMatch(/waiting/);
    expect(delivery({ at: "2026-12-18T10:08:00Z" }, now)).toBe("sent, not seen yet");
    expect(delivery({ at: "2026-12-18T10:08:00Z", ackedAt: "2026-12-18T10:08:20Z" }, now)).toBe("seen 2 min ago");
  });
  it("suggests replies only from the fixed verdicts, and never a doneness claim", () => {
    for (const list of Object.values(SUGGESTED)) for (const v of list) expect(["SHABAASH", "THODA_AUR_BHUNO", "AANCH_KAM_KARO", "CHALATE_RAHO", "RUKO_DHYAN_SE", "AGLA_STEP"]).toContain(v);
    expect(SUGGESTED.SMOKING).toContain("AANCH_KAM_KARO");
  });
  it("only a fresh word is spoken", () => {
    const now = Date.parse("2026-12-18T10:10:00Z");
    expect(isFresh("2026-12-18T10:09:00Z", now)).toBe(true);
    expect(isFresh("2026-12-18T10:08:00Z", now)).toBe(false);
  });
});
