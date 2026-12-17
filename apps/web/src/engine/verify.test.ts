import { describe, expect, it } from "vitest";
import autoQuest from "../data/gajar-halwa.auto.quest.json";
import manualQuest from "../data/gajar-halwa.quest.json";
import type { Quest } from "../data/types";
import { addChoice } from "./choices";
import { defaultSettings } from "./measures";
import { newRoom } from "./room";
import { emptyLedger } from "./ledger";
import { agreement, amountOf, canPublish, confirmAll, sealable, sealAndaaz } from "./quest";

const auto = autoQuest as unknown as Quest;
const manual = manualQuest as unknown as Quest;
const at = "2026-12-17T10:00:00Z";

describe("AI estimates and Dadi's check", () => {
  it("a published, auto-made quest is playable and not blocked by estimates", () => {
    expect(auto.status).toBe("published");
    expect(canPublish(auto).ok).toBe(true);
    expect(manual.status).not.toBe("published"); // the manual path is unchanged: it still needs every seal
    expect(manual.andaaz.every((a) => a.status === "needs_seal" && a.aiGuess === null)).toBe(true);
  });

  it("shows the estimate as an estimate and Dadi's own as hers", () => {
    const a = auto.andaaz[0];
    expect(amountOf(a)!.source).toBe("ai_estimate");
    const sealed = sealAndaaz(auto, a.id, null, "dadi", at);
    expect(amountOf(sealed.andaaz[0])!.source).toBe("dadi");
    expect(sealed.andaaz[0].keeperSealed!.via).toBe("confirmed_ai");
    expect(manual.andaaz[0] && amountOf(manual.andaaz[0])).toBeNull();
  });

  it("recording a correction says so, and the agreement rate counts only her taps", () => {
    let q = auto;
    expect(agreement(q)).toMatchObject({ estimated: q.andaaz.length, verified: 0, rate: null });
    const other = q.andaaz[1].ladder.find((r) => r.id !== q.andaaz[1].aiGuess!.rungId)!;
    q = sealAndaaz(q, q.andaaz[0].id, null, "dadi", at);
    q = sealAndaaz(q, q.andaaz[1].id, other.id, "dadi", at);
    expect(q.andaaz[1].keeperSealed!.via).toBe("corrected_ai");
    expect(agreement(q)).toMatchObject({ verified: 2, confirmed: 1, corrected: 1, rate: 50 });
    q = confirmAll(q, "dadi", at);
    expect(agreement(q).verified).toBe(q.andaaz.length);
    expect(() => confirmAll(q, "dadi", at)).toThrow(/Nothing left/);
  });

  it("a published quest only lets her check an amount that is still an estimate", () => {
    const sealed = sealAndaaz(auto, auto.andaaz[0].id, null, "dadi", at);
    expect(sealable(auto, auto.andaaz[0].id)).toBe(true);
    expect(sealable(sealed, auto.andaaz[0].id)).toBe(false);
    expect(() => sealAndaaz(sealed, auto.andaaz[0].id, "r1", "dadi", at)).toThrow(/locked/);
    expect(() => sealAndaaz(manual, manual.andaaz[0].id, null, "dadi", at)).toThrow(/no AI estimate/i);
    expect(sealAndaaz(manual, manual.andaaz[0].id, "r2", "dadi", at).andaaz[0].keeperSealed!.via).toBe("sealed");
  });

  it("she can still add her own choice to an amount that is only an estimate", () => {
    const rounds = auto.andaaz.map((a) => ({ andaazId: a.id, spokenPhrase: a.spokenPhrase, ladder: a.ladder }));
    const room = newRoom("X", "f", rounds, emptyLedger());
    const a = auto.andaaz[0];
    const r = addChoice(auto, room, a.id, a.ladder[0].unit === "tbsp" ? 6 : 3, a.ladder[0].unit, defaultSettings());
    expect(r.ok).toBe(true);
    const sealed = sealAndaaz(auto, a.id, null, "dadi", at);
    expect(addChoice(sealed, room, a.id, 6, "tbsp", defaultSettings()).ok).toBe(false);
  });
});
