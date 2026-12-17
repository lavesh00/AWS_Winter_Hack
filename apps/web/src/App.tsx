import { useEffect, useState } from "react";
import { Drawer } from "./components/Drawer";
import { Home } from "./views/Home";
import { Forge } from "./views/Forge";
import { Upload } from "./views/Upload";
import { Review } from "./views/Review";
import { Play } from "./views/Play";
import { Cook } from "./views/Cook";
import { Cookbook } from "./views/Cookbook";
import { Family } from "./views/Family";
import { Arcade } from "./views/Arcade";
import { href, useRoute, type Route } from "./lib/router";
import { PERSONAS, reset, setPersona, useSandbox, usePersona, xpFor, type PersonaId } from "./store/sandbox";
import { LIVE, DEV_AUTH } from "./live/config";
import { leave, selectQuest, startLive, switchDevUser, useStatus } from "./live/store";
import { LiveGate, NoQuest } from "./views/Live";
import { rankFor } from "./engine/rules";

const PATH: { r: Route; label: string }[] = [
  { r: "upload", label: "Add video" }, { r: "review", label: "Check amounts" }, { r: "arcade", label: "Play the recipe" },
  { r: "play", label: "Guess together" }, { r: "cook", label: "Cook for real" }, { r: "cookbook", label: "Cookbook" }, { r: "family", label: "Family" },
];

/** One plain sentence on every screen: what to do here and why. */
const HELP: Partial<Record<Route, string>> = {
  upload: "Step 1. Choose Dadi's cooking video and confirm everyone in it agreed. That is all you have to do: the app makes the recipe.",
  review: "Step 2. The app guessed every \u201cthoda sa\u201d. Dadi taps Yes if the amount is right, or picks the right one. Her answer is the one that counts.",
  arcade: "Step 3. Play the recipe. Do what Dadi did in her kitchen: hold the jar to pour, and see how close you get to her amount.",
  play: "Guess together. Each person guesses Dadi's amount without seeing the others. Dadi reveals the answer.",
  cook: "Cook it for real, one step at a time, with the right amounts.",
  cookbook: "Recipes Dadi has approved, ready to share.",
  forge: "How the app turned one video into this recipe.",
};

export default function App() {
  const route = useRoute();
  const s = useSandbox();
  const me = usePersona();
  const [drawer, setDrawer] = useState(false);
  const st = useStatus();
  useEffect(() => { if (LIVE) void startLive(); }, []);
  const l = s.live;
  const xp = LIVE ? l?.me.xp ?? 0 : xpFor(s, PERSONAS[me].sub);
  const rank = rankFor(xp);
  const needsQuest = route === "forge" || route === "review" || route === "play" || route === "arcade" || route === "cook" || route === "cookbook";
  const gated = LIVE && st.phase !== "ready";

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-2">Skip to content</a>
      <header className="no-print border-b-2 border-kadhai bg-kohra">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <a href={href("home")} className="font-display text-3xl leading-none text-kadhai no-underline" aria-label="Thoda Sa, home">
            थोड़ा सा
          </a>
          <nav aria-label="Quest path" className="order-3 flex w-full flex-wrap gap-1 md:order-none md:w-auto">
            {PATH.map(({ r, label }) => (
              <a key={r} href={href(r)} aria-current={route === r ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 font-semibold no-underline ${route === r ? "bg-kadhai text-kohra" : "text-kadhai hover:bg-kadhai/10"}`}>
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            {LIVE && !DEV_AUTH && l && (
              <div className="flex items-center gap-3 text-sm">
                <span><strong>{l.me.name || "You"}</strong> <span className="text-kadhai-soft">({l.me.role === "KEEPER" ? "Keeper" : l.me.role === "LEARNER" ? "Learner" : l.me.role.toLowerCase().replace("_", " ")}{l.familyName ? `, ${l.familyName}` : ""})</span></span>
                <button className="btn btn-ghost !min-h-10 !text-sm" onClick={leave}>Sign out</button>
              </div>
            )}
            {LIVE && l && l.quests.length > 1 && (
              <label className="flex items-center gap-2 text-sm">
                <span className="text-kadhai-soft">Quest</span>
                <select value={l.activeQuestId ?? ""} onChange={(e) => void selectQuest(e.target.value)} className="min-h-11 rounded-lg border-2 border-kadhai bg-paper px-2 font-semibold">
                  {l.quests.map((q) => <option key={q.questId} value={q.questId}>{q.title || q.questId}</option>)}
                </select>
              </label>
            )}
            {(!LIVE || DEV_AUTH) && <label className="flex items-center gap-2 text-sm">
              <span className="text-kadhai-soft">Playing as</span>
              <select value={me} onChange={(e) => { setPersona(e.target.value as PersonaId); if (DEV_AUTH) void switchDevUser(); }}
                className="min-h-11 rounded-lg border-2 border-kadhai bg-paper px-2 font-semibold">
                {(Object.keys(PERSONAS) as PersonaId[]).map((p) => (
                  <option key={p} value={p}>{PERSONAS[p].name} ({PERSONAS[p].role === "KEEPER" ? "Keeper" : "Learner"})</option>
                ))}
              </select>
            </label>}
            <div className="text-right leading-tight" aria-live="polite">
              <div className="font-bold tabular-nums">{xp} XP</div>
              <div className="text-xs text-kadhai-soft">{rank.name}</div>
            </div>
          </div>
        </div>
        <div className="bg-kadhai text-kohra">
          <p className="mx-auto max-w-6xl px-4 py-1.5 text-sm">
            {LIVE ? (DEV_AUTH ? <><strong>Local API</strong> on this computer, in memory, with stand-in sign-in. Not AWS.</> : <><strong>Live.</strong> Connected to {l?.apiHost ?? "the API"}. What you do here is saved to the family&rsquo;s own account.{st.inviteCode && <> Invite code for the family: <strong className="tracking-widest">{st.inviteCode}</strong></>}</>)
              : <>Judge Demo sandbox. <strong>Curated sample</strong>, scripted by the team (footage pending). Saved in this browser. AWS backend not connected.</>}
          </p>
        </div>
      </header>
      {HELP[route] && !gated && <p className="mx-auto max-w-6xl px-4 pt-3 text-[0.95rem] text-kadhai-soft" data-testid="help">{HELP[route]}</p>}

      <main id="main">
        {gated ? <LiveGate /> : (
          <>
            {route === "home" && <Home />}
            {route === "upload" && <Upload />}
            {route === "family" && <Family />}
            {LIVE && needsQuest && !l?.hasQuest ? <NoQuest /> : (
              <>
                {route === "forge" && <Forge />}
                {route === "review" && <Review />}
                {route === "play" && <Play />}
                {route === "arcade" && <Arcade />}
                {route === "cook" && <Cook />}
                {route === "cookbook" && <Cookbook />}
              </>
            )}
          </>
        )}
      </main>

      <footer className="no-print mt-16 border-t-2 border-kadhai px-4 py-6 text-sm text-kadhai-soft">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl">Dadi says thoda sa. Can you learn what she means? The AI estimates, Dadi verifies, code enforces.</p>
          <div className="flex flex-wrap items-center gap-2">
            <a className="btn btn-ghost !min-h-10 !text-sm no-underline" href={href("forge")}>How the app made this recipe</a>
            <button className="btn btn-ghost !min-h-10 !text-sm" onClick={() => setDrawer(true)}>For judges: AWS details</button>
          </div>
          {!LIVE && <button className="btn btn-ghost !min-h-10 !text-sm" onClick={() => { if (confirm("Reset the sandbox? Guesses, seals and XP in this browser are cleared.")) reset(); }}>
            Reset sandbox
          </button>}
        </div>
      </footer>
      <Drawer open={drawer} onClose={() => setDrawer(false)} />
    </div>
  );
}
