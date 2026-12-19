import { motion, useReducedMotion } from "framer-motion";
import { doorsFor, ROLE_JOB, ROLE_NAME } from "../engine/access";
import { agreement } from "../engine/quest";
import { recipeName, statusWords } from "../engine/recipes";
import { rankFor } from "../engine/rules";
import { href, type Route } from "../lib/router";
import { LIVE } from "../live/config";
import { useSandbox, useWho, xpFor } from "../store/sandbox";

interface Card { r: Route; title: string; why: string; badge?: string; primary?: boolean }

/** What to do next, for THIS person. Every card is a door they are allowed through; nothing else is shown. */
export function Dashboard() {
  const s = useSandbox();
  const who = useWho();
  const calm = useReducedMotion();
  const l = s.live;
  const hasQuest = !LIVE || Boolean(l?.hasQuest);
  const pub = s.quest.status === "published";
  const g = hasQuest ? agreement(s.quest) : { estimated: 0, verified: 0 };
  const waiting = Math.max(0, g.estimated - g.verified);
  const xp = LIVE ? l?.me.xp ?? 0 : xpFor(s, who.sub);
  const rank = rankFor(xp);
  const active = l?.quests.find((q) => q.questId === l.activeQuestId);
  const recipe = LIVE ? (active ? recipeName(active) : null) : s.quest.title;

  const cards: Card[] = [];
  const has = (r: Route) => doorsFor(who.role).some((d) => d.r === r);
  if (who.role === "KEEPER" || who.role === "JUDGE_DEMO") {
    if (!hasQuest) cards.push({ r: "upload", title: "Add Dadi's video", why: "One video is all it takes. The app writes the recipe and builds the game.", primary: true });
    else {
      if (waiting > 0) cards.push({ r: "review", title: `Check ${waiting} amount${waiting === 1 ? "" : "s"}`, why: "Watch the step, then tap Yes if the app got Dadi's amount right.", badge: "waiting for you", primary: true });
      else cards.push({ r: "review", title: "Look at the recipe", why: "Every amount has been checked by Dadi." });
      cards.push({ r: "upload", title: "Add another video", why: "Make a second recipe." });
    }
  }
  if (who.role === "FAMILY_ADMIN") {
    cards.push({ r: "family", title: "People and invite code", why: "See who is in the family, choose the Keeper, share the invite code.", primary: true });
    cards.push({ r: "upload", title: "Add a video", why: "Upload Dadi's cooking video." });
  }
  if (has("arcade") && hasQuest) cards.push({ r: "arcade", title: "Play the recipe", why: "Pour like Dadi did. The closer you are to her amount, the more points.", primary: who.role === "LEARNER" });
  if (has("play") && hasQuest) cards.push({ r: "play", title: "Guess together", why: "Everyone guesses her amount in secret, then she reveals it." });
  if (has("cook") && hasQuest) cards.push({ r: "cook", title: "Cook it for real", why: "Step by step, with a timer and Dadi's words." });
  if (has("cookbook") && hasQuest) cards.push({ r: "cookbook", title: "Cookbook", why: "Recipes Dadi has approved, ready to share." });
  if (who.role !== "FAMILY_ADMIN" && has("family")) cards.push({ r: "family", title: "Family", why: who.role === "KEEPER" ? "People, roles, your own katori and the leaderboard." : "Streaks, badges and the leaderboard." });
  const shown = cards.slice(0, 6);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-hand text-2xl text-halwa">Namaste{who.name ? `, ${who.name}` : ""}!</p>
          <h1 className="text-4xl md:text-5xl">{LIVE && l?.familyName ? l.familyName : "Dadi's kitchen"}</h1>
          <p className="mt-2 max-w-[60ch] text-lg">{ROLE_JOB[who.role]}</p>
        </div>
        <div className="rounded-2xl border-2 border-kadhai bg-paper px-5 py-3 text-right shadow-[4px_4px_0_0_rgba(30,34,41,.18)]">
          <p className="text-xs uppercase tracking-wide text-kadhai-soft">{ROLE_NAME[who.role]}</p>
          <p className="font-display text-3xl tabular-nums leading-none">{xp} XP</p>
          <p className="text-sm text-kadhai-soft">{rank.name}</p>
        </div>
      </div>

      {recipe && (
        <p className="mt-6 inline-flex flex-wrap items-center gap-2 rounded-full border-2 border-kadhai bg-paper px-4 py-2" role="status">
          <span className="text-sm text-kadhai-soft">Current recipe</span>
          <strong>{recipe}</strong>
          <span className="chip" style={{ color: pub ? "#256849" : "#7a5200" }}>{statusWords(LIVE ? active?.status : s.quest.status)}</span>
          {hasQuest && g.estimated > 0 && <span className="chip text-kadhai-soft">{g.verified} of {g.estimated} amounts checked by Dadi</span>}
        </p>
      )}
      {LIVE && !hasQuest && l?.questState === "PROCESSING" && <p role="status" className="mt-6 rounded-lg border-2 border-kadhai bg-paper px-4 py-3">Dadi&rsquo;s video is being turned into a recipe. This page updates by itself.</p>}

      <h2 className="mt-10 text-2xl">What would you like to do?</h2>
      <ul className="m-0 mt-4 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((c, i) => (
          <motion.li key={c.r + c.title} initial={calm ? false : { y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: calm ? 0 : i * 0.06, type: "spring", stiffness: 260, damping: 24 }}>
            <a href={href(c.r)} className={`ticket group block h-full no-underline transition-transform hover:-translate-y-1 ${c.primary ? "bg-gajar text-kohra" : "bg-paper"} p-5`}>
              <span className="font-display text-2xl leading-tight">{c.title}</span>
              {c.badge && <span className="ml-2 rounded-full bg-kohra px-2 py-0.5 text-xs font-semibold text-gajar">{c.badge}</span>}
              <span className={`mt-2 block text-[0.95rem] ${c.primary ? "text-kohra/90" : "text-kadhai-soft"}`}>{c.why}</span>
              <span aria-hidden="true" className="mt-3 block text-xl transition-transform group-hover:translate-x-1">{"\u2192"}</span>
            </a>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
