// Adding a choice to an amount's ladder. A ladder exists twice in the sandbox: on the quest's amount (what Review and the
// cook-along show) and on the room's round (what guesses are checked against). They must never disagree, so both change here
// or neither does. The caller checks the Keeper role. Nothing here sets an amount or seals anything.
import type { Quest, Rung } from "../data/types";
import { addRung, type Settings } from "./measures";
import type { RoomState } from "./room";

export type ChoiceResult = { ok: true; quest: Quest; room: RoomState; rung: Rung } | { ok: false; error: string };

export function addChoice(quest: Quest, room: RoomState, andaazId: string, value: number, unit: string, s: Settings): ChoiceResult {
  const a = quest.andaaz.find((x) => x.id === andaazId);
  if (!a) return { ok: false, error: "No such amount." };
  // A published quest is locked, except for an amount that is still only an AI estimate.
  if (quest.status === "published" && a.status !== "ai_estimated") return { ok: false, error: "This quest is published. Its choices are locked." };
  if (a.status !== "needs_seal" && a.status !== "ai_estimated") return { ok: false, error: "That amount is already sealed. Choices can only be added before sealing." };

  const idx = room.rounds.findIndex((r) => r.andaazId === andaazId);
  if (idx >= 0) {
    const finished = idx < room.roundIndex || (idx === room.roundIndex && room.phase !== "OPEN");
    if (finished) return { ok: false, error: "That round is already sealed. Choices can only be added before sealing." };
    const same = JSON.stringify(room.rounds[idx].ladder.map((r) => r.id)) === JSON.stringify(a.ladder.map((r) => r.id));
    if (!same) return { ok: false, error: "The round and the quest disagree about this amount's choices. Reset the sandbox." };
  }

  const r = addRung(a.ladder, value, unit, s);
  if (!r.ok) return r;
  const quest2: Quest = { ...quest, revision: quest.revision + 1, andaaz: quest.andaaz.map((x) => (x.id === andaazId ? { ...x, ladder: r.ladder } : x)) };
  const room2: RoomState = idx < 0 ? room : { ...room, rounds: room.rounds.map((x, i) => (i === idx ? { ...x, ladder: r.ladder } : x)) };
  return { ok: true, quest: quest2, room: room2, rung: r.rung };
}
