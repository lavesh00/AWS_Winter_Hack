import { describe, expect, it } from "vitest";
import type { Andaaz, Level, Quest } from "../data/types";
import auto from "../data/gajar-halwa.auto.quest.json";
import { askDadi, askDadiText } from "./askDadi";

const q = (patch: Partial<Quest> = {}): Quest => ({ ...(auto as unknown as Quest), ...patch });

describe("askDadi", () => {
  it("only asks about things that are still unsettled", () => {
    const quest = q();
    const items = askDadi(quest);
    const amountIds = items.filter((i) => i.kind === "amount").map((i) => i.id);
    for (const a of quest.andaaz as Andaaz[]) {
      const settled = a.status === "sealed" || !!a.keeperSealed || a.status === "rejected" || a.aiGuess?.confidence === "high";
      expect(amountIds.includes(`amt-${a.id}`)).toBe(!settled);
    }
  });

  it("is quiet once Dadi has sealed everything and there is nothing else to ask", () => {
    const base = q();
    const sealed: Quest = { ...base, candidates: [], levels: base.levels.map((L): Level => ({ ...L, category: "other" })),
      andaaz: (base.andaaz as Andaaz[]).map((a) => ({ ...a, status: "sealed", keeperSealed: { rungId: a.ladder[0].id, sealedBy: "dadi", sealedAt: "2026-12-18T00:00:00Z", via: "sealed" } })) };
    expect(askDadi(sealed)).toEqual([]);
  });

  it("asks low-confidence amounts first and never invents a guess when there is none", () => {
    const base = q();
    const noGuess: Quest = { ...base, andaaz: (base.andaaz as Andaaz[]).map((a, i) => (i === 0 ? { ...a, aiGuess: null, status: "needs_seal", keeperSealed: null } : a)) };
    const items = askDadi(noGuess);
    const first = items.find((i) => i.id === `amt-${noGuess.andaaz[0].id}`)!;
    expect(first.priority).toBe(1);
    expect(first.why).toMatch(/no estimate/i);
    expect(items.map((i) => i.priority)).toEqual([...items.map((i) => i.priority)].sort());
  });

  it("does not ask 'not seen' when the video was never analysed (template fallback)", () => {
    const base = q();
    const tmpl: Quest = { ...base, provenance: { ...base.provenance, visualSource: "template" } };
    expect(askDadi(tmpl).some((i) => i.kind === "not_seen")).toBe(false);
  });

  it("gives every question in English and Hindi, and renders plain text", () => {
    const items = askDadi(q());
    for (const it of items) { expect(it.en.length).toBeGreaterThan(10); expect(it.hi).toMatch(/[ऀ-ॿ]/); }
    const text = askDadiText("Gajar ka Halwa", items);
    expect(text.startsWith("Questions for Dadi: Gajar ka Halwa")).toBe(true);
  });
});
