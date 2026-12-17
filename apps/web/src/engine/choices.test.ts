import { describe, expect, it } from "vitest";
import questJson from "../data/gajar-halwa.quest.json";
import type { Quest } from "../data/types";
import { addChoice } from "./choices";
import { emptyLedger } from "./ledger";
import { apply, newRoom, publicView, type Actor, type RoomState } from "./room";
import { defaultSettings } from "./measures";
import { sealAndaaz } from "./quest";

const quest = questJson as unknown as Quest;
const S = defaultSettings();
const dadi: Actor = { sub: "dadi", role: "KEEPER", familyId: "f" };
const riya: Actor = { sub: "riya", role: "LEARNER", familyId: "f" };
const fresh = () => newRoom("R", "f", quest.andaaz.map((a) => ({ andaazId: a.id, spokenPhrase: a.spokenPhrase, ladder: a.ladder })), emptyLedger());
let k = 0;
const run = (r: RoomState, actor: Actor, cmd: Parameters<typeof apply>[1]["cmd"]) => apply(r, { key: `k${k++}`, actor, cmd, now: "2026-12-16T00:00:00Z" }).state;
const first = quest.andaaz[0];

describe("adding a choice keeps the quest and the room in step", () => {
  it("changes both copies identically", () => {
    const r = addChoice(quest, fresh(), first.id, 6, "tbsp", S);
    if (!r.ok) throw new Error(r.error);
    expect(r.quest.andaaz[0].ladder).toEqual(r.room.rounds[0].ladder);
    expect(r.quest.andaaz[0].ladder).toHaveLength(first.ladder.length + 1);
    expect(r.quest.revision).toBe(quest.revision + 1);
  });
  it("does not touch other amounts or the original objects", () => {
    const snapQ = JSON.stringify(quest);
    const room = fresh(); const snapR = JSON.stringify(room);
    const r = addChoice(quest, room, first.id, 6, "tbsp", S);
    if (!r.ok) throw new Error(r.error);
    expect(JSON.stringify(quest)).toBe(snapQ); expect(JSON.stringify(room)).toBe(snapR);
    expect(r.quest.andaaz.slice(1)).toEqual(quest.andaaz.slice(1));
  });
});

describe("when a choice may be added", () => {
  it("while a round is open, and learners who already guessed keep a valid guess", () => {
    let room = run(fresh(), dadi, { type: "OPEN_ROUND" });
    room = run(room, riya, { type: "SUBMIT_GUESS", rungId: "r2", double: false });
    const r = addChoice(quest, room, first.id, 6, "tbsp", S);
    if (!r.ok) throw new Error(r.error);
    expect(publicView(r.room, "riya").myGuess?.rungId).toBe("r2");
  });
  it("then the Keeper can seal the new choice, and a guess is scored by distance on the new ladder", () => {
    let room = run(fresh(), dadi, { type: "OPEN_ROUND" });
    room = run(room, riya, { type: "SUBMIT_GUESS", rungId: "r4", double: false }); // the old largest, 4 tbsp
    const r = addChoice(quest, room, first.id, 6, "tbsp", S);
    if (!r.ok) throw new Error(r.error);
    room = run(r.room, dadi, { type: "SEAL", rungId: r.rung.id });
    room = run(room, dadi, { type: "REVEAL" });
    expect(room.results[0][0]).toMatchObject({ sub: "riya", distance: 1, xp: 50 }); // 4 tbsp is one step from 6 tbsp
  });
  it("not after the amount is sealed, not after the round is revealed, not once published", () => {
    const sealedQuest = sealAndaaz(quest, first.id, "r1", "dadi", "t");
    expect(addChoice(sealedQuest, fresh(), first.id, 6, "tbsp", S).ok).toBe(false);
    let room = run(fresh(), dadi, { type: "OPEN_ROUND" });
    room = run(room, dadi, { type: "SEAL", rungId: "r1" });
    expect(addChoice(quest, room, first.id, 6, "tbsp", S)).toMatchObject({ ok: false });
    room = run(room, dadi, { type: "REVEAL" });
    expect(addChoice(quest, room, first.id, 6, "tbsp", S)).toMatchObject({ ok: false });
    expect(addChoice({ ...quest, status: "published" }, fresh(), first.id, 6, "tbsp", S)).toMatchObject({ ok: false });
  });
  it("a later round is still open for new choices while an earlier one finished", () => {
    let room = run(fresh(), dadi, { type: "OPEN_ROUND" });
    room = run(room, dadi, { type: "SEAL", rungId: "r1" });
    room = run(room, dadi, { type: "REVEAL" });
    const later = quest.andaaz[1];
    expect(addChoice(quest, room, later.id, 6, "tbsp", S).ok).toBe(true);
  });
  it("rejects an unknown amount and bad values with the measures' own reasons", () => {
    expect(addChoice(quest, fresh(), "nope", 6, "tbsp", S)).toMatchObject({ ok: false });
    const bad = addChoice(quest, fresh(), first.id, -1, "tbsp", S);
    expect(bad).toMatchObject({ ok: false });
  });
  it("refuses if the two copies already disagree", () => {
    const room = fresh();
    room.rounds[0] = { ...room.rounds[0], ladder: room.rounds[0].ladder.slice(0, 3) };
    expect(addChoice(quest, room, first.id, 6, "tbsp", S)).toMatchObject({ ok: false });
  });
});
