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
  { r: "upload", label: "Add clip" }, { r: "forge", label: "Forge" }, { r: "review", label: "Review" }, { r: "play", label: "Thoda Sa?" },
  { r: "arcade", label: "Arcade" }, { r: "cook", label: "Cook" }, { r: "cookbook", label: "Cookbook" }, { r: "family", label: "Family" },
];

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
            <button className="btn btn-ghost !min-h-11" onClick={() => setDrawer(true)}>Under the hood</button>
          </div>
        </div>
        <div className="bg-kadhai text-kohra">
          <p className="mx-auto max-w-6xl px-4 py-1.5 text-sm">
            {LIVE ? (DEV_AUTH ? <><strong>Local API</strong> on this computer, in memory, with stand-in sign-in. Not AWS.</> : <><strong>Live.</strong> Connected to {l?.apiHost ?? "the API"}. What you do here is saved to the family&rsquo;s own account.</>)
              : <>Judge Demo sandbox. <strong>Curated sample</strong>, scripted by the team (footage pending). Saved in this browser. AWS backend not connected.</>}
          </p>
        </div>
      </header>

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
          {!LIVE && <button className="btn btn-ghost !min-h-10 !text-sm" onClick={() => { if (confirm("Reset the sandbox? Guesses, seals and XP in this browser are cleared.")) reset(); }}>
            Reset sandbox
          </button>}
        </div>
      </footer>
      <Drawer open={drawer} onClose={() => setDrawer(false)} />
    </div>
  );
}
