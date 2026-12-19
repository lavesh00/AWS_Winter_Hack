import type { Route } from "../lib/router";
import type { Role } from "./room";

/**
 * Who sees what. This only decides which doors are SHOWN: the server still checks every call, so hiding a door is for clarity, not
 * for safety. The rules mirror what the API already enforces (upload and role changes: Keeper and Admin; checking and publishing
 * amounts: Keeper only; cooking, the arcade and the cookbook: everyone in the family).
 */
export interface Door { r: Route; label: string; job: string; roles: readonly Role[] }

const EVERYONE: readonly Role[] = ["KEEPER", "FAMILY_ADMIN", "LEARNER", "JUDGE_DEMO"];

export const DOORS: readonly Door[] = [
  { r: "upload", label: "Add video", job: "Upload Dadi's cooking video. The app makes the recipe.", roles: ["KEEPER", "FAMILY_ADMIN", "JUDGE_DEMO"] },
  { r: "review", label: "Check recipe", job: "Watch each step, then tap Yes or fix the amount.", roles: ["KEEPER", "JUDGE_DEMO"] },
  { r: "arcade", label: "Play", job: "Cook the recipe as a game and learn Dadi's amounts.", roles: EVERYONE },
  { r: "play", label: "Guess together", job: "Everyone guesses Dadi's amount, then she reveals it.", roles: EVERYONE },
  { r: "cook", label: "Cook", job: "Cook it for real, one step at a time.", roles: EVERYONE },
  { r: "cookbook", label: "Cookbook", job: "Recipes Dadi has approved.", roles: EVERYONE },
  { r: "family", label: "Family", job: "People, streaks and the leaderboard.", roles: EVERYONE },
];

/** Screens open to everybody: the home page, the page that explains how the recipe was made, and the not-found page. */
const OPEN: readonly Route[] = ["home", "forge", "notfound"];

export const doorsFor = (role: Role): Door[] => DOORS.filter((d) => d.roles.includes(role));
export const canOpen = (role: Role, route: Route): boolean => OPEN.includes(route) || DOORS.some((d) => d.r === route && d.roles.includes(role));
export const doorFor = (route: Route): Door | undefined => DOORS.find((d) => d.r === route);

export const ROLE_NAME: Record<Role, string> = {
  KEEPER: "Keeper (Dadi)", FAMILY_ADMIN: "Family admin", LEARNER: "Learner", JUDGE_DEMO: "Judge demo",
};

/** One plain line on what this person does in the family. */
export const ROLE_JOB: Record<Role, string> = {
  KEEPER: "You are the Keeper. You add the video and check the amounts, because only you know what \u201cthoda sa\u201d means.",
  FAMILY_ADMIN: "You look after the family: who is in it, who is the Keeper, and the invite code. You can also add videos.",
  LEARNER: "You learn Dadi's amounts: play the recipe, guess with the family and cook it for real.",
  JUDGE_DEMO: "You are viewing the sandbox with every door open. Switch person at the top to see what each role sees.",
};

/** Who can do the thing a locked screen is for, in words. */
export const WHO_CAN: Partial<Record<Route, string>> = {
  upload: "the Keeper (Dadi) and the family admin",
  review: "the Keeper (Dadi), because only she knows the real amounts",
};
