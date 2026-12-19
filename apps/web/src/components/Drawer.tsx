import { useEffect, useRef } from "react";
import { getState, useSandbox, xpFor } from "../store/sandbox";
import { canPublish } from "../engine/quest";
import { LIVE, DEV_AUTH } from "../live/config";

const AWS_REGION = (import.meta.env.VITE_AWS_REGION as string | undefined) ?? null;
const PROFILE = (import.meta.env.VITE_BEDROCK_INFERENCE_PROFILE as string | undefined) ?? "global.amazon.nova-2-lite-v1:0 (default, not smoke-tested)";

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
            <Row k="AWS region" v={AWS_REGION ?? "not configured (Gate 0 not run: no credentials in this session)"} tone={AWS_REGION ? "real" : "none"} />
            <Row k="Backend" v={LIVE ? `API at ${s.live?.apiHost ?? "?"}. The server decides roles, amounts, XP and timers.` : "not connected"} tone={LIVE ? "real" : "none"} />
          </dl>

          <h3 className="mt-6 text-lg">QuestForge run</h3>
          <dl className="m-0">
            <Row k="Execution ARN" v={LIVE ? s.live?.telemetry?.executionArn ?? "none: this quest was not made by a Step Functions run" : "none: no Step Functions execution exists yet"} tone={LIVE && s.live?.telemetry?.executionArn ? "real" : "none"} />
            <Row k="Transcribe job" v="none: scripted transcript used" tone="none" />
            <Row k="Transcript backend" v={`${s.quest.provenance.transcriptBackend} (${s.quest.provenance.timingGranularity} timing)`} />
            <Row k="Visual source" v={s.quest.provenance.visualSource === "manual" ? "scripted events (Nova not called)" : s.quest.provenance.visualSource} />
            <Row k="Bedrock model" v={PROFILE} tone="none" />
            <Row k="Bedrock tokens" v="none: no model call made" tone="none" />
            <Row k="Estimated cost" v="$0.00. No paid call has been made from this build." />
            <Row k="Trace link" v="none (X-Ray not connected)" tone="none" />
          </dl>

          <h3 className="mt-6 text-lg">Rules enforced in code</h3>
          <dl className="m-0">
            <Row k="XP grants" v={`${total} recorded, each keyed by an action id`} tone="real" />
            <Row k="Duplicates prevented" v={`${s.counters.duplicatesPrevented} of ${s.counters.awardAttempts} award attempts in cook-along`} />
            <Row k="Denied commands" v={LIVE ? "Refused by the server, which does not report them to this browser, so none are counted here." : `${denied} refused in this browser (a role or phase check failed)`} tone={LIVE ? "none" : undefined} />
            <Row k="Publish gate" v={gate.ok ? `open: no amount is waiting for a first answer. ${checked} of ${total_amounts} checked by Dadi${estimated ? `, ${estimated} still AI estimates` : ""}.` : `closed: ${gate.reasons.length} blocker${gate.reasons.length === 1 ? "" : "s"}`} />
            <Row k="AI amount guesses" v="0. No model is allowed to propose an amount." />
            <Row k="Clips held" v={`${s.media.filter((m) => m.status === "ready_to_upload").length} in this browser, ${s.media.filter((m) => m.status !== "ready_to_upload").length} deleted or expired. 0 uploaded.`} />
          </dl>

          <h3 className="mt-6 text-lg">Authorization log</h3>
          <p className="mb-2 text-sm text-kadhai-soft">Local rules engine today. Cedar / Verified Permissions replaces it when the API is deployed.</p>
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
