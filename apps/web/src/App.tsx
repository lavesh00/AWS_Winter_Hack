import { useEffect, useState } from "react";
import { Drawer } from "./components/Drawer";
import { Preloader } from "./components/Preloader";
import { NavToggles } from "./components/NavToggles";
import { MobileNav } from "./components/MobileNav";
import { Wordmark } from "./components/Wordmark";
import { NotFound } from "./views/NotFound";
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
import { leave, selectQuest, startLive, switchDevUser, useStatus, signIn } from "./live/store";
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
  const [menu, setMenu] = useState(false);
  const st = useStatus();
  useEffect(() => { if (LIVE) void startLive(); }, []);
  const l = s.live;
  const xp = LIVE ? l?.me.xp ?? 0 : xpFor(s, PERSONAS[me].sub);
  const rank = rankFor(xp);
  const needsQuest = route === "forge" || route === "review" || route === "play" || route === "arcade" || route === "cook" || route === "cookbook";
  const gated = LIVE && st.phase !== "ready";

  const xpBlock = (
    <div className="text-right leading-tight" aria-live="polite">
      <div className="mono text-sm font-medium">{xp} XP</div>
      <div className="text-xs text-kadhai-soft">{rank.name}</div>
    </div>
  );
  const controls = (
    <>
            {LIVE && !DEV_AUTH && st.phase === "signed_out" && (
              <button className="btn btn-gajar !min-h-11 !text-sm" onClick={() => void signIn()}>Sign in</button>
            )}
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
    </>
  );

  return (
    <div className="min-h-screen">
      <div className="grain" aria-hidden="true" />
      <Preloader />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-2">Skip to content</a>
      <header className="no-print relative border-b border-steel-deep bg-kohra">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2.5">
          <a href={href("home")} className="inline-flex min-h-11 items-center no-underline" aria-label="Thoda Sa, home"><Wordmark /></a>
          <nav aria-label="Quest path" className="hidden flex-wrap gap-x-1 lg:flex">
            {PATH.map(({ r, label }) => (
              <a key={r} href={href(r)} aria-current={route === r ? "page" : undefined}
                className={`inline-flex min-h-11 items-center border-b-[3px] px-2.5 text-[0.95rem] font-semibold no-underline transition-colors ${route === r ? "border-gajar text-kadhai" : "border-transparent text-kadhai-soft hover:text-kadhai"}`}>
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto hidden flex-wrap items-center gap-3 lg:flex">
            {controls}
            {xpBlock}
            <button className="btn btn-ghost !min-h-11 !text-sm" onClick={() => setDrawer(true)}>Under the hood</button>
            <NavToggles />
          </div>
          <div className="ml-auto flex items-center gap-3 lg:hidden">
            {LIVE && !DEV_AUTH && st.phase === "signed_out" && <button className="btn btn-gajar !min-h-11 !px-4 !text-sm" onClick={() => void signIn()}>Sign in</button>}
            {xpBlock}
            {route === "cook" && <button type="button" className="btn btn-ghost !min-h-11 !px-4 !text-sm" onClick={() => setMenu(true)} aria-haspopup="dialog">Menu</button>}
          </div>
        </div>
        <div className="bg-kadhai text-kohra">
          <p className="mono mx-auto max-w-6xl px-4 py-1 text-[0.7rem] leading-snug md:py-1.5 md:text-[0.78rem]">
            {LIVE ? (DEV_AUTH ? <><strong>Local API</strong> on this computer, in memory, with stand-in sign-in. Not AWS.</> : <><strong>Live.</strong> Connected to {l?.apiHost ?? "the API"}. What you do here is saved to the family&rsquo;s own account.</>)
              : <>Judge Demo sandbox. <strong>Curated sample</strong>, scripted by the team (footage pending). Saved in this browser. AWS backend not connected.</>}
          </p>
        </div>
      </header>

      <main id="main">
        {gated ? <LiveGate /> : (
          <>
            {route === "home" && <Home />}
            {route === "notfound" && <NotFound />}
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

      <footer className="no-print mt-16 border-t-2 border-kadhai px-4 py-6 pb-24 text-sm text-kadhai-soft lg:pb-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl">Dadi says thoda sa. Can you learn what she means? The AI estimates, Dadi verifies, code enforces.</p>
          {!LIVE && <button className="btn btn-ghost !min-h-10 !text-sm" onClick={() => { if (confirm("Reset the sandbox? Guesses, seals and XP in this browser are cleared.")) reset(); }}>
            Reset sandbox
          </button>}
        </div>
      </footer>
      <MobileNav route={route} open={menu} setOpen={setMenu} showBar={!gated}>
        {controls}
        <div className="flex items-center justify-between gap-3">
          <button className="btn btn-ghost !min-h-11 !text-sm" onClick={() => { setMenu(false); setDrawer(true); }}>Under the hood</button>
          <NavToggles />
        </div>
      </MobileNav>
      <Drawer open={drawer} onClose={() => setDrawer(false)} />
    </div>
  );
}
