import { useState } from "react";
import { DEV_AUTH } from "../live/config";
import { chooseFamily, createFamily, joinFamily, leave, signIn, startLive, useStatus } from "../live/store";
import { useSandbox } from "../store/sandbox";

const field = "min-h-11 rounded-lg border-2 border-kadhai bg-paper px-3";

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-4xl">{title}</h1>
      <div className="mt-5 space-y-4 text-lg">{children}</div>
    </div>
  );
}

/** Everything that stands between opening the page and the family's kitchen: connecting, signing in, choosing a family. */
export function LiveGate() {
  const st = useStatus();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [me, setMe] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  if (st.phase === "booting") return <Shell title="Connecting"><p role="status">Reaching the family kitchen...</p></Shell>;

  if (st.phase === "error") {
    return (
      <Shell title="Could not connect">
        <p role="alert" className="rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{st.error}</p>
        <button className="btn btn-gajar" onClick={() => window.location.reload()}>Try again</button>
      </Shell>
    );
  }

  if (st.phase === "signed_out") {
    return (
      <Shell title="Sign in">
        <p>Dadi&rsquo;s kitchen is private to the family. Sign in to see it.</p>
        {st.error && <p role="alert" className="text-halwa">{st.error}</p>}
        <button className="btn btn-gajar" onClick={() => void signIn()}>Sign in</button>
        <p className="text-sm text-kadhai-soft">You sign in on the Amazon Cognito page. This app never sees your password.</p>
      </Shell>
    );
  }

  if (st.phase === "needs_family") {
    return (
      <Shell title="Which family?">
        {st.notice && <p role="status" className="rounded-lg border-2 border-pudina bg-paper px-4 py-3">{st.notice}</p>}
        {st.inviteCode && <p>Invite code to share: <strong className="font-display text-2xl tracking-widest">{st.inviteCode}</strong></p>}
        {st.families.length > 0 && (
          <ul className="m-0 list-none space-y-2 p-0">
            {st.families.map((f) => (
              <li key={f.familyId}><button className="btn btn-kadhai" disabled={st.busy} onClick={() => void chooseFamily(f.familyId)}>{f.name} ({f.role.toLowerCase().replace("_", " ")})</button></li>
            ))}
          </ul>
        )}
        <fieldset className="m-0 space-y-3 border-2 border-kadhai p-4">
          <legend className="px-2 font-display text-xl">Join with an invite code</legend>
          <label className="block text-base">Your first name<input className={`${field} mt-1 block w-full`} value={me} onChange={(e) => setMe(e.target.value)} /></label>
          <label className="block text-base">Invite code<input className={`${field} mt-1 block w-full uppercase`} value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <button className="btn btn-kadhai" disabled={!code.trim() || !me.trim() || st.busy} onClick={() => void joinFamily(code.trim(), me.trim()).then((r) => setMsg(r.ok ? null : r.error))}>Join</button>
        </fieldset>
        <fieldset className="m-0 space-y-3 border-2 border-kadhai p-4">
          <legend className="px-2 font-display text-xl">Start a new family</legend>
          <label className="block text-base">Family name<input className={`${field} mt-1 block w-full`} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="block text-base">Your first name<input className={`${field} mt-1 block w-full`} value={me} onChange={(e) => setMe(e.target.value)} /></label>
          <button className="btn btn-kadhai" disabled={!name.trim() || !me.trim() || st.busy} onClick={() => void createFamily(name.trim(), me.trim()).then((r) => setMsg(r.ok ? null : r.error))}>Create</button>
        </fieldset>
        {msg && <p role="alert" className="text-halwa">{msg}</p>}
        <button className="btn btn-ghost" onClick={leave}>Sign out</button>
      </Shell>
    );
  }
  return null;
}

/** For screens that need a finished quest. Says honestly why there is not one. */
export function NoQuest() {
  const s = useSandbox();
  const l = s.live;
  const processing = l?.questState === "PROCESSING";
  return (
    <Shell title={processing ? "Dadi's quest is being made" : "No quest yet"}>
      {processing ? (
        <p role="status">The clip is uploaded and QuestForge is working on it. This page updates by itself.</p>
      ) : l?.questState ? (
        <>
          <p>This clip could not be turned into a quest automatically ({l.questState.toLowerCase().replace(/_/g, " ")}). Nothing was published.</p>
          <p>Try a shorter or clearer clip, or run the team&rsquo;s sample from Add clip.</p>
        </>
      ) : (
        <p>Add a clip first, and the family&rsquo;s first quest will appear here.</p>
      )}
      <a className="btn btn-gajar no-underline" href="#/upload">Go to Add clip</a>
    </Shell>
  );
}

export { startLive, DEV_AUTH };
