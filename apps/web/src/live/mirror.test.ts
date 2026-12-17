import { describe, expect, it } from "vitest";
import questJson from "../data/gajar-halwa.quest.json";
import type { Quest } from "../data/types";
import { defaultSettings } from "../engine/measures";
import type { Sandbox } from "../store/sandbox";
import { buildMirror, emptyQuest, type LiveInputs, type MeDto, type ServerView } from "./mirror";

const quest = questJson as unknown as Quest;
const prev = { v: 1, seedFp: "x", rev: 1, quest, runs: {}, counters: { awardAttempts: 0, duplicatesPrevented: 0 }, forgeReplays: 0, media: [], boss: {}, settings: defaultSettings() } as unknown as Sandbox;
const riya: MeDto = { sub: "riya", role: "LEARNER", name: "Riya", familyId: "f", xp: 100, rank: "Hostel Maggi Survivor" };
const dadi: MeDto = { sub: "dadi", role: "KEEPER", name: "Dadi", familyId: "f", xp: 50, rank: "Hostel Maggi Survivor" };
const first = quest.andaaz[0];

const view = (over: Partial<ServerView> = {}): ServerView => ({
  code: "ABC123", version: 3, phase: "OPEN", roundIndex: 0, roundCount: quest.andaaz.length,
  rounds: quest.andaaz.map((a) => ({ andaazId: a.id, spokenPhrase: a.spokenPhrase })),
  round: { andaazId: first.id, spokenPhrase: first.spokenPhrase, ladder: first.ladder },
  guessCount: 2, myGuess: null, sealedRungId: null, guessesByPlayer: null, results: null, ...over,
});
const inputs = (over: Partial<LiveInputs> = {}): LiveInputs => ({
  mode: "dev", apiHost: "localhost:8787", me: riya, quests: [{ questId: quest.questId }], activeQuestId: quest.questId, quest, view: view(),
  katoriL: 0.15, leaderboard: [], run: null, boss: null, media: null, telemetry: null, ...over,
});

describe("the mirror shows what the server said, and invents nothing", () => {
  it("a quest still being made is a placeholder, not an empty recipe", () => {
    const s = buildMirror(prev, inputs({ quest: { questId: "q-1", status: "PROCESSING" }, view: null }));
    expect(s.live?.hasQuest).toBe(false);
    expect(s.live?.questState).toBe("PROCESSING");
    expect(s.quest.levels).toEqual([]);
    expect(s.live?.noRoom).toBe(true);
  });

  it("an empty quest has no steps and no amounts", () => {
    const q = emptyQuest();
    expect(q.levels).toHaveLength(0);
    expect(q.andaaz).toHaveLength(0);
  });

  it("while a round is open the browser holds only my own guess and no sealed amount", () => {
    const s = buildMirror(prev, inputs({ view: view({ myGuess: { rungId: "r2", double: false, at: "t" } }) }));
    expect(Object.keys(s.room.guesses[0])).toEqual(["riya"]);
    expect(s.room.sealed).toEqual({});
    expect(s.view?.guessCount).toBe(2); // the server's count, which the browser could not work out itself
  });

  it("a revealed round carries the sealed rung, every guess and the XP results", () => {
    const s = buildMirror(prev, inputs({ view: view({
      phase: "REVEALED", sealedRungId: "r3", myGuess: { rungId: "r3", double: false, at: "t" },
      guessesByPlayer: { riya: { rungId: "r3", double: false, at: "t" }, kabir: { rungId: "r2", double: true, at: "t" } },
      results: [{ sub: "riya", distance: 0, xp: 100, duplicate: false }, { sub: "kabir", distance: 1, xp: 0, duplicate: false }],
    }) }));
    expect(s.room.sealed[0].rungId).toBe("r3");
    expect(Object.keys(s.room.guesses[0]).sort()).toEqual(["kabir", "riya"]);
    expect(s.room.results[0].map((r) => r.xp)).toEqual([100, 0]);
  });

  it("the room's own ladder wins for the round being played, so a choice added a moment ago is there", () => {
    const extra = { id: "r9", label: "6 tbsp", value: 6, unit: "tbsp" };
    const s = buildMirror(prev, inputs({ view: view({ round: { andaazId: first.id, spokenPhrase: first.spokenPhrase, ladder: [...first.ladder, extra] } }) }));
    expect(s.room.rounds[0].ladder.at(-1)?.id).toBe("r9");
    expect(s.room.rounds[1].ladder).toEqual(quest.andaaz[1].ladder);
  });

  it("XP comes from the server's totals, one entry per person, and includes me even if the board missed me", () => {
    const s = buildMirror(prev, inputs({ leaderboard: [{ rank: 1, sub: "kabir", name: "Kabir", xp: 250, title: "t" }] }));
    const g = Object.values(s.room.ledger.grants);
    expect(g.find((x) => x.sub === "kabir")?.amount).toBe(250);
    expect(g.find((x) => x.sub === "riya")?.amount).toBe(100);
    expect(s.live?.names).toMatchObject({ kabir: "Kabir", riya: "Riya" });
  });

  it("a step's start time is the server's, never in the future, so a reload does not restart the timer", () => {
    const past = Date.now() - 20_000;
    const s = buildMirror(prev, inputs({ run: { n: 1, done: [], onPaceStreak: 0, finished: false, startedAt: { "3": past, "4": Date.now() + 99_000 } } }));
    expect(s.runs.riya.startedAt[3]).toBe(past);
    expect(s.runs.riya.startedAt[4]).toBeLessThanOrEqual(Date.now());
  });

  it("the Keeper sees each learner's photo state; a learner sees only their own", () => {
    const pending = { name: "halwa.jpg", at: "t" };
    const k = buildMirror(prev, inputs({ me: dadi, boss: { best: 0, reviews: [] }, bossByLearner: { riya: { best: 1, pending, reviews: [] } } }));
    expect(k.boss.riya.pending?.name).toBe("halwa.jpg");
    const l = buildMirror(prev, inputs({ boss: { best: 2, reviews: [{ stars: 2, by: "dadi", at: "t", grant: 100 }] } }));
    expect(Object.keys(l.boss)).toEqual(["riya"]);
    expect(l.boss.riya.reviews[0].aiStars).toBeNull(); // no model ever gave a star
  });

  it("the katori size is the family's, from the server", () => {
    expect(buildMirror(prev, inputs({ katoriL: 0.2 })).settings.katoriL).toBe(0.2);
  });

  it("an uploaded clip says it was uploaded; a deleted one says it was deleted", () => {
    const base = { questId: "q", fileName: "a.mp4", sizeBytes: 1, durationSec: 1, addedAt: "t", expiresAt: "t", consentVersion: "v1" };
    const s = buildMirror(prev, inputs({ me: dadi, media: [{ ...base, id: "1", status: "uploaded" }, { ...base, id: "2", status: "deleted", endedAt: "t2" }] }));
    expect(s.media.map((m) => [m.status, m.uploaded])).toEqual([["uploaded", true], ["deleted", false]]);
  });

  it("learners do not get a media list at all", () => {
    expect(buildMirror(prev, inputs({ media: null })).media).toEqual([]);
  });
});
