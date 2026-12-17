import { useEffect, useRef, useState } from "react";
import { CONSENTS, LIMITS, canUpload, consentComplete, validateCandidate, type Candidate, type ConsentId, type MediaRecord } from "../engine/media";
import { useSandbox, useWho } from "../store/sandbox";
import { addMedia, deleteMedia, replayDemo } from "../store/actions";
import { LIVE } from "../live/config";
import { go } from "../lib/router";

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
  ready_to_upload: { text: LIVE ? "waiting for the file" : "held in this browser", color: "#256849" },
  uploaded: { text: "uploaded, being made into a quest", color: "#256849" },
  deleted: { text: "deleted", color: "#3a414b" },
  expired: { text: "expired after 7 days", color: "#3a414b" },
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
  const [working, setWorking] = useState(false);
  const [reading, setReading] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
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

  async function submit() {
    if (!cand) return;
    setWorking(true);
    const r = await addMedia(cand, ticked, file);
    setWorking(false);
    if (r.ok) {
      setMsg({ kind: "ok", text: LIVE ? "Uploaded. QuestForge is turning it into a quest. This page updates when it is ready. The clip is deleted after 7 days." : "Added. It stays in this browser and expires in 7 days. Nothing was uploaded." });
      setCand(null); setFile(null); setTicked([]); if (input.current) input.current.value = "";
    } else setMsg({ kind: "err", text: r.error });
  }

  async function demo() {
    setWorking(true);
    const r = await replayDemo();
    setWorking(false);
    setMsg(r.ok ? { kind: "ok", text: "Started on the team's own sample clip. The same pipeline runs; watch the Forge page." } : { kind: "err", text: r.error });
  }

  const clips = [...s.media].reverse();

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-4xl">Add a video of Dadi cooking</h1>
      <p className="mt-3 max-w-[64ch] text-lg">
        Film the hands, not the face. A clip is kept for 7 days, you can delete it any time, and nothing is read
        until every box below is ticked.
      </p>
      <section className="mt-5 max-w-[64ch]" aria-labelledby="after">
        <h2 id="after" className="text-xl">After you upload, nobody has to do anything else</h2>
        <ol className="mt-2 list-decimal pl-6 text-[0.95rem]">
          <li>It is transcribed (Hindi and Hinglish, with timings).</li>
          <li>Vague phrases such as &ldquo;thoda sa&rdquo; are found, including ones it has never seen.</li>
          <li>The video is watched: what her hands do, how much goes in, how the food looks at the end of each step.</li>
          <li>What she says and what she does are lined up, and each amount is estimated and labelled <strong>AI estimate</strong>.</li>
          <li>The recipe and the arcade appear. Dadi taps yes or no on each estimate whenever she likes.</li>
        </ol>
        {s.quest.status === "published" && <button className="btn btn-gajar mt-3" onClick={() => go("arcade")}>{LIVE ? "Play the latest recipe" : "The sample recipe is ready: play it"}</button>}
      </section>
      {LIVE ? (
        <p className="mt-3 max-w-[64ch] rounded-lg border-2 border-kadhai bg-paper px-4 py-3 text-sm">
          <strong>Live.</strong> The server checks your consent before it gives this page a place to send the file. The file goes straight to the
          family&rsquo;s private storage, and is erased after 7 days or the moment you delete it.
        </p>
      ) : (
        <p className="mt-3 max-w-[64ch] rounded-lg border-2 border-kadhai bg-paper px-4 py-3 text-sm">
          <strong>Sandbox note.</strong> This screen runs every check the deployed app runs, then stops. No AWS backend is
          connected, so the file is not uploaded, not transcribed and not stored. Only its name, size and length are kept in this browser.
        </p>
      )}
      {!allowed && (
        <p role="status" className="mt-4 max-w-[64ch] rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">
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
                  <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[#a1271d]" checked={ticked.includes(c.id)} onChange={() => toggle(c.id)} />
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
            className="mt-3 block w-full rounded-lg border-2 border-dashed border-kadhai bg-paper p-4 file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-full file:border-2 file:border-kadhai file:bg-kohra file:px-4 file:font-semibold" />

          <div aria-live="polite" className="mt-4 min-h-16">
            {reading && <p>Reading the clip length...</p>}
            {cand && !reading && (
              <ul className="m-0 list-none space-y-1 p-0 text-sm">
                <li className="font-semibold">{cand.name}</li>
                <li>{(cand.sizeBytes / 1_048_576).toFixed(1)} MB, {cand.durationSec === null ? "length unknown" : `${Math.round(cand.durationSec)} s`}</li>
                {check && check.ok ? <li style={{ color: "#256849" }}>Passes the size, length and type checks.</li>
                  : check && check.reasons.map((r) => <li key={r} className="border-l-4 border-halwa pl-2 text-halwa">{r}</li>)}
              </ul>
            )}
          </div>

          <button className="btn btn-gajar mt-2" disabled={!ready || working} onClick={() => void submit()}>{working ? "Working..." : LIVE ? "Check and upload" : "Check and add to sandbox"}</button>
          {LIVE && allowed && <button className="btn btn-ghost ml-3 mt-2" disabled={working} onClick={() => void demo()}>No clip yet? Run the team&rsquo;s sample</button>}
          {!ready && (
            <p className="mt-2 text-sm text-kadhai-soft">
              {!allowed ? "Switch to a Keeper to add clips." : !consented ? "Tick every box first." : !cand ? "Choose a clip." : "Fix the problems above."}
            </p>
          )}
          {msg && <p role={msg.kind === "err" ? "alert" : "status"} className="mt-3 rounded-lg border-2 bg-paper px-4 py-3"
            style={{ borderColor: msg.kind === "err" ? "#a1271d" : "#256849", color: msg.kind === "err" ? "#a1271d" : "#1e2229" }}>{msg.text}</p>}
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
                    <div className="flex gap-2">
                      <button className="btn btn-ghost !min-h-10" onClick={() => { void deleteMedia(m.id, "delete").then((r) => setMsg(r.ok ? { kind: "ok", text: "Clip deleted." } : { kind: "err", text: "Only the person who added it, or the Keeper, can delete this clip." })); }}>Delete</button>
                      <button className="btn btn-ghost !min-h-10" onClick={() => { void deleteMedia(m.id, "revoke").then((r) => setMsg(r.ok ? { kind: "ok", text: "Consent withdrawn and the clip removed." } : { kind: "err", text: "Only the person who added it, or the Keeper, can withdraw consent." })); }}>Withdraw consent</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
