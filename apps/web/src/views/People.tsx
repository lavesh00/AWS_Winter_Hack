import { useState } from "react";
import { ApiError } from "../live/client";
import * as F from "../live/features";
import { refresh } from "../live/store";
import { useWho } from "../store/sandbox";
import { useLoad } from "./useLoad";

const problem = (e: unknown) => (e instanceof ApiError ? e.message : "Could not reach the server.");

/** Role names in plain words, with what each one can do. This is the single place the app explains roles. */
export const ROLES: { id: string; name: string; can: string }[] = [
  { id: "FAMILY_ADMIN", name: "Admin", can: "Runs the family: shares the invite code, adds and removes people, changes roles, uploads videos." },
  { id: "KEEPER", name: "Keeper", can: "Usually Dadi. Knows the real amounts: confirms what the app guessed, opens and reveals rounds, rates the dishes, uploads videos." },
  { id: "LEARNER", name: "Learner", can: "Plays the recipe, guesses amounts, cooks and earns XP." },
];
const roleName = (id: string) => ROLES.find((r) => r.id === id)?.name ?? id;

const when = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

/** Who is in the family, the invite code, and (for Admins and Keepers) who can do what. */
export function People() {
  const who = useWho();
  const list = useLoad(F.members, [who.sub, who.role]); // asks again when the signed-in person or their role changes
  const manager = list.data?.canManage ?? false;
  const iAmAdmin = who.role === "FAMILY_ADMIN";
  const code = useLoad(async () => (manager ? F.inviteCode() : null), [manager, who.sub]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); list.reload(); code.reload(); void refresh(); }
    catch (e) { setMsg({ ok: false, text: problem(e) }); list.reload(); }
    finally { setBusy(false); setConfirm(null); }
  };
  const copy = async () => {
    if (!code.data) return;
    try { await navigator.clipboard.writeText(code.data.inviteCode); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* the code is on screen to read out */ }
  };

  return (
    <section aria-labelledby="ppl">
      <h2 id="ppl" className="text-2xl">People in this family</h2>
      <p className="mt-2 max-w-[62ch]">Everyone who joined with the family&rsquo;s invite code is listed here, with their role.</p>
      {list.err && <p role="alert" className="mt-3 text-halwa">{list.err}</p>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 rounded-lg border-2 bg-paper px-4 py-2 ${msg.ok ? "border-pudina" : "border-halwa text-halwa"}`}>{msg.text}</p>}

      {manager && (
        <div className="mt-5 rounded-2xl border-2 border-kadhai bg-paper p-4" data-testid="invite">
          <h3 className="text-xl">Invite code</h3>
          <p className="mt-1 text-sm text-kadhai-soft">Tell this code to anyone you want in the family. They open the app, sign in, choose &ldquo;Join with an invite code&rdquo; and type it. They join as Learners.</p>
          <p className="mt-2 flex flex-wrap items-center gap-3">
            <strong className="font-display text-4xl tracking-[0.3em]" aria-label="Invite code">{code.data?.inviteCode ?? "......"}</strong>
            <button className="btn btn-kadhai !min-h-11" onClick={() => void copy()} disabled={!code.data}>{copied ? "Copied" : "Copy"}</button>
            <button className="btn btn-ghost !min-h-11" disabled={busy} onClick={() => setConfirm("code")}>Make a new code</button>
          </p>
          {confirm === "code" && (
            <p className="mt-3 rounded-lg border-2 border-halwa px-3 py-2" role="alertdialog" aria-label="Make a new code?">
              The old code stops working right away. People already in the family stay in.{" "}
              <button className="btn btn-gajar !min-h-10" disabled={busy} onClick={() => void run(F.newInviteCode, "New code ready. The old one no longer works.")}>Yes, make a new code</button>{" "}
              <button className="btn btn-ghost !min-h-10" onClick={() => setConfirm(null)}>Keep this one</button>
            </p>
          )}
        </div>
      )}

      {list.data && (
        <ul className="m-0 mt-5 list-none space-y-2 p-0" aria-label="Family members">
          {list.data.members.map((m) => {
            const key = m.sub ?? m.name;
            const canEdit = manager && !!m.sub && (iAmAdmin || m.role !== "FAMILY_ADMIN");
            const roleChoices = ROLES.filter((r) => iAmAdmin || r.id !== "FAMILY_ADMIN");
            return (
              <li key={key} className="rounded-2xl border-2 border-kadhai bg-paper p-3" data-testid="member">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <strong className="text-lg">{m.name || "Someone"}{m.you ? " (you)" : ""}</strong>
                  <span className="rounded-full border border-kadhai px-3 py-0.5 text-sm">{roleName(m.role)}</span>
                  {m.joinedAt && <span className="text-sm text-kadhai-soft">joined {when(m.joinedAt)}</span>}
                  {typeof m.xp === "number" && <span className="text-sm text-kadhai-soft">{m.xp} XP</span>}
                  <span className="ml-auto flex flex-wrap items-center gap-2">
                    {canEdit && m.sub && (
                      <label className="text-sm">Role{" "}
                        <select className="min-h-10 rounded-lg border-2 border-kadhai bg-paper px-2" value={m.role} disabled={busy}
                          onChange={(e) => void run(() => F.setMemberRole(m.sub!, e.target.value), `${m.name || "They"} is now ${roleName(e.target.value)}.`)}>
                          {roleChoices.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </select>
                      </label>
                    )}
                    {m.sub && (m.you || canEdit) && <button className="btn btn-ghost !min-h-10 !text-sm" disabled={busy} onClick={() => setConfirm(m.sub!)}>{m.you ? "Leave family" : "Remove"}</button>}
                  </span>
                </div>
                {confirm === m.sub && m.sub && (
                  <p className="mt-3 rounded-lg border-2 border-halwa px-3 py-2" role="alertdialog" aria-label={m.you ? "Leave the family?" : `Remove ${m.name}?`}>
                    {m.you ? "You will leave this family and lose your XP in it." : `${m.name || "They"} will lose access and their XP in this family.`}{" "}
                    <button className="btn btn-gajar !min-h-10" disabled={busy}
                      onClick={() => void run(async () => { await F.removeMember(m.sub!); if (m.you) { sessionStorage.removeItem("thodasa.family"); window.location.reload(); } }, `${m.name || "They"} is out.`)}>
                      {m.you ? "Yes, leave" : "Yes, remove"}</button>{" "}
                    <button className="btn btn-ghost !min-h-10" onClick={() => setConfirm(null)}>Cancel</button>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.data && list.data.members.length === 1 && manager && <p className="mt-3 text-kadhai-soft">You are the only one here so far. Share the invite code above.</p>}

      <h3 className="mt-8 text-xl">How roles are decided</h3>
      <ol className="mt-2 max-w-[66ch] list-decimal space-y-1 pl-5">
        <li>The person who starts the family becomes its <strong>Admin</strong>.</li>
        <li>Everyone who joins with the invite code starts as a <strong>Learner</strong>.</li>
        <li>An Admin (or Keeper) then gives people the right role here. Dadi should be the <strong>Keeper</strong>, because she is the one who knows the real amounts.</li>
        <li>A change works on the person&rsquo;s very next tap. Nobody has to sign out. A family always keeps at least one Admin or Keeper.</li>
      </ol>
      <dl className="mt-4 max-w-[66ch] space-y-2">
        {ROLES.map((r) => <div key={r.id}><dt className="font-semibold">{r.name}</dt><dd className="m-0 text-kadhai-soft">{r.can}</dd></div>)}
      </dl>
    </section>
  );
}
