import { useEffect, useRef, useState } from "react";
import { CONSENTS, LIMITS, canUpload, consentComplete, validateCandidate, type Candidate, type ConsentId, type MediaRecord } from "../engine/media";
import { useSandbox, useWho } from "../store/sandbox";
import { addMedia, deleteMedia, replayDemo } from "../store/actions";
import { LIVE } from "../live/config";
import { Bunting } from "../components/ui/Marks";
import { go } from "../lib/router";
import { useAction } from "../lib/useAction";
import { ActionButton } from "../components/ui/ActionButton";

/** Read the length with the browser's own decoder. The file never leaves the page. */
function readDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const done = (n: number | null) => { URL.revokeObjectURL(url); v.removeAttribute("src"); v.load(); resolve(n); };
    const t = window.setTimeout(() => done(null), 8000);
    v.preload = "metadata";
    v.onloadedmetadata = () => { window.clearTimeout(t); done(Number.isFinite(v.duration) ? v.duration : null); };
    v.onerror = () => { window.clearTimeout(t); done(null); };
    v.src = url;
  });
}

const STATUS_LABEL: Record<MediaRecord["status"], { text: string; color: string }> = {
  ready_to_upload: { text: LIVE ? "waiting for the file" : "held in this browser", color: "var(--color-pudina)" },
  uploaded: { text: "uploaded, being made into a quest", color: "var(--color-pudina)" },
  deleted: { text: "deleted", color: "var(--color-kadhai-soft)" },
  expired: { text: "expired after 7 days", color: "var(--color-kadhai-soft)" },
};

function daysLeft(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "less than a day";
  const d = Math.ceil(ms / 86_400_000);
  return `${d} day${d === 1 ? "" : "s"}`;
}

export function Upload() {
  const s = useSandbox();
  const who = useWho();
  const role = who.role;
  const allowed = canUpload(role);
  const [ticked, setTicked] = useState<ConsentId[]>([]);
  const [cand, setCand] = useState<Candidate | null>(null);
  const [file, setFile] = useState<File | null>(null);
  // One action at a time: upload, the sample run and delete each say what they are doing, and the others wait (see useAction).
  const { pending, busy, run } = useAction();
  const btn = (key: string) => ({ pending: pending === key, busy });
  const [reading, setReading] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<{ id: string; why: "delete" | "revoke" } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { setMsg(null); }, [who.sub]);

  const toggle = (id: ConsentId) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const check = cand ? validateCandidate(cand) : null;
  const consented = consentComplete(ticked);
  const ready = allowed && consented && check?.ok === true;

  async function onFile(f: File | undefined) {
    setMsg(null);
    if (!f) { setCand(null); setFile(null); return; }
    setFile(f);
    setReading(true);
    const durationSec = await readDuration(f);
    setReading(false);
    setCand({ name: f.name, mime: f.type, sizeBytes: f.size, durationSec });
  }

  const submit = () => run("upload", async () => {
    if (!cand) return;
    setMsg(null);
    const r = await addMedia(cand, ticked, file);
    if (r.ok) {
      setMsg({ kind: "ok", text: LIVE ? "Uploaded. QuestForge is turning it into a quest. This page updates when it is ready. The clip is deleted after 7 days." : "Added. It stays in this browser and expires in 7 days. Nothing was uploaded." });
      setCand(null); setFile(null); setTicked([]); if (input.current) input.current.value = "";
    } else setMsg({ kind: "err", text: r.error });
  });

  // The sample run starts a Step Functions execution, so the server answers at once but the recipe appears about a minute later.
  // Say so, instead of leaving "Starting..." on screen with nothing to show it worked.
  const demo = () => run("demo", async () => {
    setMsg(null);
    const r = await replayDemo();
    setMsg(r.ok ? { kind: "ok", text: "Started on the team's own sample clip. The same pipeline runs and the new recipe appears in about a minute; watch the Forge page." } : { kind: "err", text: r.error });
  });

  const removeClip = (id: string, why: "delete" | "revoke") => run(`del:${id}`, async () => {
    setMsg(null);
    const r = await deleteMedia(id, why);
    setConfirmDel(null);
    setMsg(r.ok ? { kind: "ok", text: why === "delete" ? "Clip deleted." : "Consent withdrawn and the clip removed." }
      : { kind: "err", text: why === "delete" ? "Only the person who added it, or the Keeper, can delete this clip." : "Only the person who added it, or the Keeper, can withdraw consent." });
  });

  const clips = [...s.media].reverse();

  const STEPS = [
    { hi: "सुनना", t: "It is transcribed", d: "Hindi and Hinglish, with timings.", c: "bg-[#c4175f] text-cream" },
    { hi: "पकड़ना", t: "Vague phrases are found", d: "Such as “thoda sa”, including ones it has never seen.", c: "bg-[#ff9f1c] text-[#22112f]" },
    { hi: "देखना", t: "The video is watched", d: "What her hands do, how much goes in, how the food looks at each step's end.", c: "bg-[#0b6f7a] text-cream" },
    { hi: "मिलाना", t: "Words meet actions", d: "Each amount is estimated and labelled AI estimate.", c: "bg-[#1b7a49] text-cream" },
    { hi: "खेलना", t: "Recipe and arcade appear", d: "Dadi taps yes or no on each estimate whenever she likes.", c: "bg-[#6a2c91] text-cream" },
  ];

  return (
    <div>
      <header className="night-sky relative overflow-hidden text-cream">
        <Bunting className="absolute inset-x-0 top-0 h-9" />
        <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-16">
          <h1 className="mt-1 max-w-[16ch] text-[clamp(2.4rem,6.5vw,4.8rem)] leading-[1.02]">Add a video of <span className="aside text-ghee">Dadi cooking</span></h1>
          <p className="mt-4 max-w-[60ch] text-lg text-cream/90">
            Film the hands, not the face. A clip is kept for 7 days, you can delete it any time, and nothing is read
            until every box below is ticked.
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-10">
      <section aria-labelledby="after">
        <h2 id="after" className="text-2xl">After you upload, nobody has to do anything else</h2>
        <ol className="m-0 mt-4 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((x, i) => (
            <li key={x.t} className={`${x.c} relative rounded-[16px_24px_14px_22px] border-[3px] border-kadhai p-4 shadow-[5px_5px_0_0_#22112f]`} style={{ transform: `rotate(${[-1.2, 0.8, -0.6, 1, -0.9][i]}deg)` }}>
              <span aria-hidden="true" className="deva font-display text-3xl leading-none opacity-90">{x.hi}</span>
              <p className="mono mt-2 text-xs">{i + 1} OF {STEPS.length}</p>
              <p className="mt-1 font-semibold leading-tight">{x.t}</p>
              <p className="mt-1 text-sm leading-snug">{x.d}</p>
            </li>
          ))}
        </ol>
        {s.quest.status === "published" && <button className="btn btn-gajar mt-5" onClick={() => go("arcade")}>{LIVE ? "Play the latest recipe" : "The sample recipe is ready: play it"}</button>}
      </section>
      {LIVE ? (
        <p className="card mt-6 max-w-[64ch] px-4 py-3 text-sm">
          <strong>Live.</strong> The server checks your consent before it gives this page a place to send the file. The file goes straight to the
          family&rsquo;s private storage, and is erased after 7 days or the moment you delete it.
        </p>
      ) : (
        <p className="card mt-6 max-w-[64ch] px-4 py-3 text-sm">
          <strong>Sandbox note.</strong> This screen runs every check the deployed app runs, then stops. No AWS backend is
          connected, so the file is not uploaded, not transcribed and not stored. Only its name, size and length are kept in this browser.
        </p>
      )}
      {/* The one-click path for judges: the team's own clip is copied inside AWS and the real pipeline runs on it, exactly as for an upload. */}
      <section className="ticket mt-6 max-w-[64ch] bg-paper px-5 py-4" aria-labelledby="demo-run">
        <h2 id="demo-run" className="text-2xl">No video handy? Run the demo video</h2>
        {LIVE ? (
          <>
            <p className="mt-1 text-[0.95rem]">One click starts the same pipeline a real upload starts (Step Functions, Transcribe, Bedrock Nova), on the team&rsquo;s own test clip, which is stored in this deployment. It takes under a minute; watch the Forge page, then play the recipe. Each family can run it 3 times a day, because every run costs a few cents.</p>
            <ActionButton className="btn btn-gajar mt-3" {...btn("demo")} pendingLabel="Starting..." disabled={!allowed} onClick={() => void demo()}>Run the demo video</ActionButton>
            {!allowed && <p className="mt-2 text-sm text-kadhai-soft">Only a Keeper or family admin can start it.</p>}
          </>
        ) : (
          <>
            <p className="mt-1 text-[0.95rem]">This sandbox has no AWS behind it, so it cannot run the pipeline. To see the real thing, open the live app, sign in with the judge login from the submission, come back to this page and press <strong>Run the demo video</strong>.</p>
            <a className="btn btn-gajar mt-3 no-underline" href="/">Open the live app</a>
          </>
        )}
      </section>
      {!allowed && (
        <p role="status" className="card mt-4 max-w-[64ch] !border-halwa px-4 py-3 text-halwa">
          {LIVE ? <>{who.name} is a Learner, so adding clips is switched off. The family&rsquo;s <strong>Keeper</strong> adds clips.</> : <>{who.name} is a Learner, so adding clips is switched off. Switch to <strong>Dadi (Keeper)</strong> at the top.</>}
        </p>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1.1fr_1fr]">
        <fieldset className="ticket m-0 min-w-0 bg-paper px-6 py-5" disabled={!allowed}>
          {/* float keeps the legend inside the ticket's clipped edge instead of sitting on its border line */}
          <legend className="float-left mb-3 w-full p-0 font-display text-2xl">Before you add it</legend>
          <ul className="m-0 clear-both list-none space-y-3 p-0">
            {CONSENTS.map((c) => (
              <li key={c.id}>
                <label className="flex min-h-11 cursor-pointer items-start gap-3">
                  <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[#c4175f]" checked={ticked.includes(c.id)} onChange={() => toggle(c.id)} />
                  <span>{c.text}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-kadhai-soft" aria-live="polite">
            {consented ? "All four ticked." : `${ticked.length} of ${CONSENTS.length} ticked.`}
          </p>
        </fieldset>

        <div>
          <label htmlFor="clip" className="block text-lg font-semibold">Choose an MP4 clip</label>
          <p className="text-sm text-kadhai-soft">Up to {LIMITS.maxSeconds / 60} minutes and {LIMITS.maxBytes / 1_048_576} MB. Hands and ingredients only.</p>
          <input id="clip" ref={input} type="file" accept="video/mp4" disabled={!allowed}
            onChange={(e) => void onFile(e.target.files?.[0])}
            className="mt-3 block w-full rounded-[16px_24px_14px_22px] border-[3px] border-dashed border-gajar bg-paper p-6 file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-full file:border-2 file:border-kadhai file:bg-kohra file:px-4 file:font-semibold" />

          <div aria-live="polite" className="mt-4 min-h-16">
            {reading && <p>Reading the clip length...</p>}
            {cand && !reading && (
              <ul className="m-0 list-none space-y-1 p-0 text-sm">
                <li className="font-semibold">{cand.name}</li>
                <li>{(cand.sizeBytes / 1_048_576).toFixed(1)} MB, {cand.durationSec === null ? "length unknown" : `${Math.round(cand.durationSec)} s`}</li>
                {check && check.ok ? <li style={{ color: "var(--color-pudina)" }}>Passes the size, length and type checks.</li>
                  : check && check.reasons.map((r) => <li key={r} className="border-l-4 border-halwa pl-2 text-halwa">{r}</li>)}
              </ul>
            )}
          </div>

          <ActionButton className="btn btn-gajar mt-2" {...btn("upload")} pendingLabel={LIVE ? "Uploading..." : "Adding..."} disabled={!ready} onClick={() => void submit()}>{LIVE ? "Check and upload" : "Check and add to sandbox"}</ActionButton>
          {!ready && (
            <p className="mt-2 text-sm text-kadhai-soft">
              {!allowed ? "Switch to a Keeper to add clips." : !consented ? "Tick every box first." : !cand ? "Choose a clip." : "Fix the problems above."}
            </p>
          )}
          {msg && <p role={msg.kind === "err" ? "alert" : "status"} className="mt-3 rounded-lg border-2 bg-paper px-4 py-3"
            style={{ borderColor: msg.kind === "err" ? "var(--color-halwa)" : "var(--color-pudina)" }}>{msg.text}</p>}
        </div>
      </div>

      <section className="mt-14 border-t-2 border-kadhai pt-8" aria-labelledby="mine">
        <h2 id="mine" className="text-3xl">Your clips</h2>
        {clips.length === 0 ? <p className="mt-3 text-kadhai-soft">None yet.</p> : (
          <ul className="m-0 mt-4 list-none divide-y divide-steel-deep/40 p-0">
            {clips.map((m) => {
              const st = STATUS_LABEL[m.status];
              const live = m.status === "ready_to_upload" || m.status === "uploaded";
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{live ? m.fileName : "Clip removed"}</p>
                    <p className="text-sm text-kadhai-soft">
                      {live ? `${(m.sizeBytes / 1_048_576).toFixed(1)} MB, ${Math.round(m.durationSec)} s, ${m.addedBy ? `added by ${m.addedBy}. ` : ""}Deleted automatically in ${daysLeft(m.expiresAt)}.`
                        : `Ended ${new Date(m.endedAt ?? m.addedAt).toLocaleDateString()}. Consent record ${m.consent.version} kept, file name erased.`}
                    </p>
                  </div>
                  <span className="chip" style={{ color: st.color }}>{st.text}</span>
                  {live && (
                    confirmDel?.id === m.id ? (
                      <div role="group" aria-label="Confirm" className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">{confirmDel.why === "delete" ? "Delete this clip for good?" : "Withdraw consent and remove the clip?"}</span>
                        <ActionButton className="btn btn-kadhai !min-h-10" {...btn(`del:${m.id}`)} pendingLabel={confirmDel.why === "delete" ? "Deleting..." : "Withdrawing..."} onClick={() => void removeClip(m.id, confirmDel.why)}>{confirmDel.why === "delete" ? "Yes, delete" : "Yes, withdraw"}</ActionButton>
                        <ActionButton className="btn btn-ghost !min-h-10" busy={busy} onClick={() => setConfirmDel(null)}>Keep it</ActionButton>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button className="btn btn-ghost !min-h-10" onClick={() => setConfirmDel({ id: m.id, why: "delete" })}>Delete</button>
                        <button className="btn btn-ghost !min-h-10" onClick={() => setConfirmDel({ id: m.id, why: "revoke" })}>Withdraw consent</button>
                      </div>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
}
