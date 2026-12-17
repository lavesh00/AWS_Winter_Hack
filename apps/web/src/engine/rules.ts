// Server-authoritative game rules, written as pure functions.
// AI proposes, Dadi decides, code enforces: nothing here is ever computed by a model.

export const RANKS = [
  { xp: 0, name: "Hostel Maggi Survivor" },
  { xp: 300, name: "Chai Intern" },
  { xp: 700, name: "Tadka Scout" },
  { xp: 1300, name: "Kadhai Apprentice" },
  { xp: 2100, name: "Andaaz Master" },
  { xp: 3200, name: "Halwa Legend" },
  { xp: 4500, name: "Khandaani Chef" },
] as const;

export const FLAT_XP = {
  createFamilyQuest: 150,
  finishQuest: 300,
  cookOffWin: 200,
  keeperStamp: 50,
  calibrationRound: 60,
} as const;

export function rankFor(xp: number) {
  let current: (typeof RANKS)[number] = RANKS[0];
  for (const r of RANKS) if (xp >= r.xp) current = r;
  const idx = RANKS.findIndex((r) => r.name === current.name);
  const next = RANKS[idx + 1] ?? null;
  return { name: current.name, floor: current.xp, next: next && { name: next.name, at: next.xp } };
}

/** Ladder distance 0 = exact, 1 = one rung away. Double-or-Nothing doubles only an exact guess. */
export function guessXp(distance: number, double: boolean): number {
  if (distance === 0) return double ? 200 : 100;
  if (distance === 1) return double ? 0 : 50;
  return 0;
}

export function combo(onPaceStreak: number): number {
  return Math.min(3.0, 1.0 + 0.25 * Math.max(0, onPaceStreak));
}
export function levelXp(onPaceStreak: number): number {
  return Math.round(40 * combo(onPaceStreak));
}

export function bossXp(stars: number): number {
  return [0, 50, 100, 150][Math.max(0, Math.min(3, Math.floor(stars)))];
}
/** Retries are allowed; XP is only for improvement over the best result so far. */
export function bossGrant(bestStarsBefore: number, stars: number): number {
  return Math.max(0, bossXp(stars) - bossXp(bestStarsBefore));
}

/** The AI may award at most 2 stars. The 3rd needs the Keeper's tap. */
export function capAiStars(aiStars: number): 0 | 1 | 2 {
  return Math.max(0, Math.min(2, Math.floor(aiStars))) as 0 | 1 | 2;
}

export const actionId = {
  guess: (room: string, round: number, sub: string) => `ROOM#${room}#ROUND#${round}#GUESS#${sub}`,
  stamp: (room: string, round: number) => `ROOM#${room}#ROUND#${round}#STAMP`,
  level: (quest: string, n: number, run: number, sub: string) => `QUEST#${quest}#LEVEL#${n}#RUN#${run}#${sub}`,
  boss: (quest: string, n: number, run: number, stars: number, sub: string) =>
    `QUEST#${quest}#BOSS#${n}#RUN#${run}#STARS#${stars}#${sub}`,
  finish: (quest: string, run: number, sub: string) => `QUEST#${quest}#FINISH#RUN#${run}#${sub}`,
  createQuest: (quest: string) => `QUEST#${quest}#CREATE`,
  calibration: (room: string, round: number) => `ROOM#${room}#ROUND#${round}#CALIBRATION`,
};
