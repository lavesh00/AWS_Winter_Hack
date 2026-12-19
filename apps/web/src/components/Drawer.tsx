import { useEffect, useRef } from "react";
import { getState, useSandbox, xpFor } from "../store/sandbox";
import { canPublish } from "../engine/quest";
import { LIVE, DEV_AUTH } from "../live/config";

const REGION_ENV = (import.meta.env.VITE_AWS_REGION as string | undefined) ?? null;
const PROFILE = (import.meta.env.VITE_BEDROCK_INFERENCE_PROFILE as string | undefined) ?? "global.amazon.nova-2-lite-v1:0";

function Row({ k, v, tone }: { k: string; v: React.ReactNode; tone?: "real" | "none" }) {
  return (
    <div className="grid grid-cols-[9.5rem_1fr] gap-3 border-b border-kohra-deep py-2">
      <dt className="text-sm text-kadhai-soft">{k}</dt>
      <dd className={`m-0 break-words text-sm ${tone === "none" ? "text-kadhai-soft italic" : ""}`}>{v}</dd>
    </div>
  );
}

/** AWS Under the Hood. Shows the real value where one exists and says "none" where it does not. */
export function Drawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useSandbox();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const gate = canPublish(s.quest);
  // Everything below that says "AWS" comes from the signed-in family's own record, never from a guess.
  const tel = s.live?.telemetry;
  const ran = LIVE && !!tel?.executionArn;
  const prov = tel?.provenance ?? s.quest.provenance;
  const AWS_REGION = REGION_ENV ?? s.live?.apiHost?.match(/execute-api\.([a-z0-9-]+)\.amazonaws/)?.[1] ?? null;
  const transcribed = prov.transcriptBackend?.startsWith("transcribe");
  const usedNova = prov.visualSource === "nova";
  const audit = [...s.room.audit].reverse().slice(0, 10);
  const denied = s.room.audit.filter((a) => !a.allowed).length;
  const total = Object.keys(s.room.ledger.grants).length;
  const amounts = s.quest.andaaz.filter((a) => a.status !== "rejected");
  const total_amounts = amounts.length;
  const estimated = amounts.filter((a) => a.status === "ai_estimated").length;
  const checked = total_amounts - estimated - amounts.filter((a) => a.status === "needs_seal").length;
  void getState; void xpFor;

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="m-0 ml-auto h-full max-h-none w-[min(560px,100vw)] max-w-none bg-paper p-0 text-kadhai backdrop:bg-kadhai/50">
      <div className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-4 border-b-2 border-kadhai px-6 py-4">
          <div>
            <h2 className="text-2xl">AWS under the hood</h2>
            <p className="text-sm text-kadhai-soft">Real values where they exist. &ldquo;None&rdquo; means that call has not happened.</p>
          </div>
          <button className="btn btn-ghost" onClick={onClose} aria-label="Close drawer">Close</button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-8">
          <h3 className="mt-5 text-lg">This build</h3>
          <dl className="m-0">
            <Row k="Mode" v={!LIVE ? "Judge Demo sandbox, stored in this browser, synced between tabs" : DEV_AUTH ? "Live against the local API (in memory, stand-in sign-in). Not AWS." : "Live: signed in with Amazon Cognito"} />
            <Row k="AWS region" v={AWS_REGION ?? "none: the sandbox has no AWS behind it"} tone={AWS_REGION ? "real" : "none"} />
            <Row k="Backend" v={LIVE ? `API at ${s.live?.apiHost ?? "?"}. The server decides roles, amounts, XP and timers.` : "not connected"} tone={LIVE ? "real" : "none"} />
          </dl>

          <h3 className="mt-6 text-lg">QuestForge run</h3>
          <dl className="m-0">
            <Row k="Execution ARN" v={LIVE ? tel?.executionArn ?? "none: this recipe was not made by a Step Functions run" : "none: the sample recipe was not made on AWS"} tone={ran ? "real" : "none"} />
            <Row k="Transcribe job" v={ran && transcribed ? "Amazon Transcribe, Hindi, with the custom vocabulary (it ran inside this execution)" : "none: scripted transcript used"} tone={ran && transcribed ? "real" : "none"} />
            <Row k="Transcript backend" v={`${prov.transcriptBackend} (${prov.timingGranularity} timing)`} />
            <Row k="Visual source" v={prov.visualSource === "manual" ? "scripted events (Nova not called)" : usedNova ? "nova: Amazon Nova watched the video" : prov.visualSource} tone={usedNova ? "real" : undefined} />
            <Row k="Bedrock model" v={usedNova ? PROFILE : "none: not called for this recipe"} tone={usedNova ? "real" : "none"} />
            <Row k="Bedrock tokens" v={usedNova ? "used, about 16 thousand in and under 1 thousand out for a one-minute clip (counted by Bedrock, not by this screen)" : "none: no model call made"} tone={usedNova ? undefined : "none"} />
            <Row k="Estimated cost" v={ran ? "A one-minute clip costs a few cents (Transcribe plus one Nova call). Exact figures are in the AWS billing console, not here." : "$0.00. Nothing in the sandbox calls AWS."} />
            <Row k="Trace link" v="none (X-Ray is not switched on)" tone="none" />
          </dl>

          <h3 className="mt-6 text-lg">Rules enforced in code</h3>
          <dl className="m-0">
            <Row k="XP grants" v={`${total} recorded, each keyed by an action id`} tone="real" />
            <Row k="Duplicates prevented" v={`${s.counters.duplicatesPrevented} of ${s.counters.awardAttempts} award attempts in cook-along`} />
            <Row k="Denied commands" v={LIVE ? "Refused by the server, which does not report them to this browser, so none are counted here." : `${denied} refused in this browser (a role or phase check failed)`} tone={LIVE ? "none" : undefined} />
            <Row k="Publish gate" v={gate.ok ? `open: no amount is waiting for a first answer. ${checked} of ${total_amounts} checked by Dadi${estimated ? `, ${estimated} still AI estimates` : ""}.` : `closed: ${gate.reasons.length} blocker${gate.reasons.length === 1 ? "" : "s"}`} />
            <Row k="AI amount guesses" v={ran ? "The AI estimates each vague amount and it is labelled AI estimate until Dadi taps. Scores, XP and safety are code only." : "0 in the sandbox. Live recipes get AI estimates, labelled until Dadi taps."} />
            <Row k="Clips held" v={LIVE ? "Kept in a private encrypted bucket for 7 days, then deleted. Dadi can delete or withdraw one any time." : `${s.media.filter((m) => m.status === "ready_to_upload").length} in this browser, ${s.media.filter((m) => m.status !== "ready_to_upload").length} deleted or expired. 0 uploaded.`} />
          </dl>

          <h3 className="mt-6 text-lg">Authorization log</h3>
          <p className="mb-2 text-sm text-kadhai-soft">{LIVE ? "The API checks the person's role on every request. A refused request is rejected by the server and is not listed here." : "The sandbox's own rules engine checks every command."}</p>
          {audit.length === 0 ? <p className="text-sm italic text-kadhai-soft">No commands yet. Play a round and they appear here.</p> : (
            <ol className="m-0 list-none space-y-1 p-0 text-sm">
              {audit.map((a, i) => (
                <li key={i} className="flex gap-2 border-l-4 pl-2" style={{ borderColor: a.allowed ? "var(--color-pudina)" : "var(--color-halwa)" }}>
                  <span className="w-14 shrink-0 font-bold">{a.allowed ? "allow" : "deny"}</span>
                  <span>{a.sub} as {a.role}: {a.command}{a.allowed ? "" : `. ${a.reason}`}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </dialog>
  );
}
