import { useEffect, useState } from "react";
import { Drawer } from "./components/Drawer";
import { Preloader } from "./components/Preloader";
import { NavToggles } from "./components/NavToggles";
import { MobileNav } from "./components/MobileNav";
import { Wordmark } from "./components/Wordmark";
import { NotFound } from "./views/NotFound";
import { Home, Landing } from "./views/Home";
import { Forge } from "./views/Forge";
import { Upload } from "./views/Upload";
import { Review } from "./views/Review";
import { Play } from "./views/Play";
import { Cook } from "./views/Cook";
import { Cookbook } from "./views/Cookbook";
import { Family } from "./views/Family";
import { Arcade } from "./views/Arcade";
import { href, useRoute, type Route } from "./lib/router";
import { PERSONAS, reset, setPersona, useSandbox, usePersona, useWho, xpFor, type PersonaId } from "./store/sandbox";
import { LIVE, DEV_AUTH } from "./live/config";
import { leave, selectQuest, signIn, startLive, switchDevUser, useStatus } from "./live/store";
import { LiveGate, NoQuest } from "./views/Live";
import { NotForYou } from "./views/NotForYou";
import { rankFor } from "./engine/rules";
import { canOpen, doorsFor, ROLE_NAME } from "./engine/access";
import { newestFirst, recipeName, statusWords } from "./engine/recipes";

/** One plain sentence on every screen: what to do here and why. Kept short on purpose. */
const HELP: Partial<Record<Route, string>> = {
  upload: "Choose Dadi's cooking video and confirm everyone in it agreed. That is all: the app makes the recipe.",
  play: "Each person guesses Dadi's amount without seeing the others. Then she reveals the answer.",
  cook: "Cook it for real, one step at a time, with the right amounts.",
  cookbook: "Recipes Dadi has approved, ready to share.",
  forge: "How the app turned one video into this recipe.",
};

export default function App() {
  const route = useRoute();
  const s = useSandbox();
  const me = usePersona();
  const who = useWho();
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const st = useStatus();
  useEffect(() => { if (LIVE) void startLive(); }, []);
  const l = s.live;
  const xp = LIVE ? l?.me.xp ?? 0 : xpFor(s, PERSONAS[me].sub);
  const rank = rankFor(xp);
  const needsQuest = route === "forge" || route === "review" || route === "play" || route === "arcade" || route === "cook" || route === "cookbook";
  const gated = LIVE && st.phase !== "ready";
  const doors = doorsFor(who.role);
  const allowed = canOpen(who.role, route);
  const recipes = LIVE && l ? newestFirst(l.quests) : [];

  /** Which backend this is, in one word, with the full honest sentence one hover or tap away. It used to be a banner across the page. */
  const env = LIVE ? (DEV_AUTH
    ? { word: "Local API", dot: "#d98a00", full: "Local API on this computer, in memory, with stand-in sign-in. Not AWS." }
    : { word: "Live", dot: "#1b7a49", full: `Live. Connected to ${l?.apiHost ?? "the API"}. What you do here is saved to the family's own account.` })
    : { word: "Sandbox", dot: "#c4175f", full: "Judge Demo sandbox. Curated sample, scripted by the team (footage pending). Saved in this browser. AWS backend not connected." };
  const envChip = (
    <span className="mono inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border-2 border-kadhai/30 px-2.5 text-xs font-medium" title={env.full} aria-label={env.full}>
      <span className="h-2 w-2 rounded-full" style={{ background: env.dot }} aria-hidden="true" />{env.word}
    </span>
  );
  const xpBlock = gated ? null : (
    <div className="shrink-0 whitespace-nowrap text-right leading-tight" aria-live="polite">
      <div className="mono text-sm font-medium">{xp} XP</div>
      <div className="hidden text-xs text-kadhai-soft 2xl:block">{rank.name}</div>
    </div>
  );
  const controls = (
    <>
      {LIVE && !DEV_AUTH && l && !gated && (
        <div className="flex shrink-0 items-center gap-2 text-sm">
          <span className="whitespace-nowrap leading-tight" title={`${ROLE_NAME[l.me.role]}${l.familyName ? `, ${l.familyName}` : ""}`}>
            <strong>{l.me.name || "You"}</strong><span className="hidden text-xs text-kadhai-soft 2xl:block">{ROLE_NAME[l.me.role].replace(/ \(.*\)/, "")}{l.familyName ? `, ${l.familyName}` : ""}</span>
          </span>
          <button className="btn btn-ghost !min-h-9 !px-3 !text-sm" onClick={leave} aria-label="Sign out" title="Sign out">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 2xl:hidden" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9" /></svg>
            <span className="hidden 2xl:inline">Sign out</span>
          </button>
        </div>
      )}
      {LIVE && !gated && recipes.length > 1 && (
        <label className="flex items-center gap-2 text-sm">
          <span className="text-kadhai-soft lg:sr-only">Recipe</span>
          <select value={l?.activeQuestId ?? ""} onChange={(e) => void selectQuest(e.target.value)} aria-label="Recipe" className="min-h-11 w-full max-w-[16rem] lg:w-28 xl:w-36 2xl:w-44 rounded-lg border-2 border-kadhai bg-paper px-2 font-semibold">
            {recipes.map((q) => <option key={q.questId} value={q.questId}>{recipeName(q)} ({statusWords(q.status)})</option>)}
          </select>
        </label>
      )}
      {(!LIVE || DEV_AUTH) && <label className="flex items-center gap-2 text-sm">
        <span className="text-kadhai-soft lg:sr-only">Playing as</span>
        <select aria-label="Playing as" value={me} onChange={(e) => { setPersona(e.target.value as PersonaId); if (DEV_AUTH) void switchDevUser(); }}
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
        <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 lg:flex-nowrap xl:gap-x-5">
          <a href={href("home")} className="inline-flex min-h-11 items-center no-underline" aria-label="Thoda Sa, home"><Wordmark /></a>
          {!gated && (
            <nav aria-label="Main" className="hidden gap-x-0.5 lg:flex xl:gap-x-1">
              {doors.map(({ r, label }) => (
                <a key={r} href={href(r)} aria-current={route === r ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center whitespace-nowrap border-b-[3px] px-1 text-[0.9rem] xl:px-2.5 xl:text-[0.95rem] font-semibold no-underline transition-colors ${route === r ? "border-gajar text-kadhai" : "border-transparent text-kadhai-soft hover:text-kadhai"}`}>
                  {label}
                </a>
              ))}
            </nav>
          )}
          <div className="ml-auto hidden min-w-0 items-center gap-2.5 xl:gap-3 lg:flex">
            {LIVE && !DEV_AUTH && st.phase === "signed_out" && <button className="btn btn-gajar !min-h-11 !text-sm" onClick={() => void signIn()}>Sign in</button>}
            {controls}
            {envChip}
            {xpBlock}
            <NavToggles />
          </div>
          <div className="ml-auto flex items-center gap-3 lg:hidden">
            {LIVE && !DEV_AUTH && st.phase === "signed_out" && <button className="btn btn-gajar !min-h-11 !px-4 !text-sm" onClick={() => void signIn()}>Sign in</button>}
            {xpBlock}
            {route === "cook" && <button type="button" className="btn btn-ghost !min-h-11 !px-4 !text-sm" onClick={() => setMenu(true)} aria-haspopup="dialog">Menu</button>}
          </div>
        </div>
      </header>
      {HELP[route] && !gated && allowed && <p className="mx-auto max-w-6xl px-4 pt-3 text-[0.95rem] text-kadhai-soft" data-testid="help">{HELP[route]}</p>}

      <main id="main">
        {gated ? (route === "home" && st.phase === "signed_out" ? <Landing onSignIn={() => void signIn()} /> : <LiveGate />) : !allowed ? <NotForYou route={route} role={who.role} /> : (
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
          <div className="flex flex-wrap items-center gap-2">
            <a className="btn btn-ghost !min-h-10 !text-sm no-underline" href={href("forge")}>How the app made this recipe</a>
            <button className="btn btn-ghost !min-h-10 !text-sm" onClick={() => setDrawer(true)}>For judges: AWS details</button>
          </div>
          {!LIVE && <button className="btn btn-ghost !min-h-10 !text-sm" onClick={() => { if (confirm("Reset the sandbox? Guesses, seals and XP in this browser are cleared.")) reset(); }}>
            Reset sandbox
          </button>}
        </div>
      </footer>
      <MobileNav route={route} open={menu} setOpen={setMenu} showBar={!gated} doors={doors}>
        {controls}
        <p className="flex items-start gap-2 text-sm text-kadhai-soft">{envChip}<span>{env.full}</span></p>
        <div className="flex items-center justify-between gap-3">
          <button className="btn btn-ghost !min-h-11 !text-sm" onClick={() => { setMenu(false); setDrawer(true); }}>For judges: AWS details</button>
          <NavToggles />
        </div>
      </MobileNav>
      <Drawer open={drawer} onClose={() => setDrawer(false)} />
    </div>
  );
}
