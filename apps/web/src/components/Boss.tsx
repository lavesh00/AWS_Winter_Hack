import { useEffect, useState } from "react";
import { bossXp } from "../engine/rules";
import { nameOf, useSandbox, useWho } from "../store/sandbox";
import { bossPhotoUrl, reviewBoss, submitBossPhoto } from "../store/actions";
import { LIVE } from "../live/config";
import { useScopedAction } from "../lib/useAction";
import { ActionButton } from "./ui/ActionButton";
import { Stamp } from "./Stamp";

const NAME = nameOf;

/** Dadi Approval. The cook sends a photo, only the Keeper gives stars. No model scores anything. */
export function Boss() {
  const s = useSandbox();
  const p = useWho();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [stars, setStars] = useState<Record<string, number>>({});
  const say = (ok: boolean, text: string) => setMsg({ ok, text });
  // One action at a time (see useAction): sending a photo uploads a file, giving stars re-reads the family. Both take seconds.
  // Inside the Cook screen this shares its state, so a photo upload and "I did this step" take turns.
  const { pending, busy, run } = useScopedAction();
  const sendPhoto = (f: File, input: HTMLInputElement) => run("photo", async () => {
    setMsg(null);
    const r = await submitBossPhoto(f);
    say(r.ok, r.ok ? "Sent to Dadi." : r.error);
    input.value = "";
  });
  const giveStars = (sub: string, n: number) => run(`stars:${sub}`, async () => {
    setMsg(null);
    const r = await reviewBoss(sub, n);
    say(r.ok, r.ok ? `Given. ${NAME(sub)} earned +${r.xp ?? 0} XP.` : r.error);
  });
  useEffect(() => { setMsg(null); }, [p.sub]); // a result shown to one persona must not follow a switch to another

  const mine = s.boss[p.sub];
  const finished = s.runs[p.sub]?.finished ?? false;
  const waiting = Object.entries(s.boss).filter(([, b]) => b.pending);

  return (
    <section className="mt-14 border-t-2 border-kadhai pt-8" aria-labelledby="boss">
      <h2 id="boss" className="text-3xl">Dadi Approval</h2>
      <p className="mt-2 max-w-[62ch] text-kadhai-soft">
        The last step. Show Dadi your finished dish. She gives 0 to 3 stars: 50, 100 or 150 XP in total, and a retry only pays for the
        stars you add. A model never gives stars here: the AI second opinion is not connected, and when it is it can give 2 at most.
      </p>

      {p.role === "LEARNER" ? (
        <div className="mt-5">
          {!finished ? <p className="text-lg">Unlocks when you have finished every step.</p>
            : mine?.pending ? (
              <div className="flex flex-wrap items-start gap-5">
                {bossPhotoUrl(p.sub) && <img src={bossPhotoUrl(p.sub)!} alt="Your halwa, waiting for Dadi" className="h-40 w-40 rounded-sm border-2 border-kadhai object-cover" />}
                <p className="max-w-[40ch] text-lg"><strong>{mine.pending.name}</strong> is with Dadi. {LIVE ? "Dadi will give stars." : "Switch to Dadi (Keeper) to give stars."}</p>
              </div>
            ) : (
              <div>
                {mine && mine.best > 0 && <p className="mb-3 text-lg">Your best so far: <strong>{mine.best} of 3 stars</strong>. A retry earns XP only if Dadi gives more.</p>}
                <label htmlFor="boss-photo" className="block text-lg font-semibold">Photo of your halwa</label>
                <p className="text-sm text-kadhai-soft">Hands and the pan, not faces. {LIVE ? "Sent to Dadi over a private link and deleted with the quest." : "Kept in this tab only. Never uploaded in the sandbox."}</p>
                <input id="boss-photo" type="file" accept="image/*" disabled={busy} aria-busy={pending === "photo" || undefined} className="mt-2 block rounded-lg border-2 border-dashed border-kadhai bg-paper p-3 file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-full file:border-2 file:border-kadhai file:bg-kohra file:px-4 file:font-semibold disabled:opacity-50"
                  onChange={(e) => { const f = e.target.files?.[0]; const input = e.target; if (!f) return; void sendPhoto(f, input); }} />
                {pending === "photo" && <p role="status" className="mt-2 flex items-center gap-2 text-lg"><span className="spinner" aria-hidden="true" />Sending your photo to Dadi...</p>}
              </div>
            )}
        </div>
      ) : (
        <div className="mt-5">
          {waiting.length === 0 ? <p className="text-lg">No photos waiting. When a cook finishes and sends one, it appears here.</p> : (
            <ul className="m-0 list-none space-y-8 p-0">
              {waiting.map(([sub, b]) => {
                const url = bossPhotoUrl(sub);
                const pick = stars[sub] ?? -1;
                return (
                  <li key={sub} className="grid gap-5 sm:grid-cols-[10rem_1fr]">
                    {url ? <img src={url} alt={`${NAME(sub)}'s halwa`} className="h-40 w-40 rounded-sm border-2 border-kadhai object-cover" />
                      : <p className="flex h-40 w-40 items-center justify-center rounded-sm border-2 border-dashed border-kadhai p-3 text-center text-sm text-kadhai-soft">{LIVE ? "The photo is on its way. Refresh in a moment." : <>Photo is in {NAME(sub)}&rsquo;s tab. Sandbox tabs do not share photos.</>}</p>}
                    <fieldset className="m-0 min-w-0 border-0 p-0">
                      <legend className="p-0 text-lg"><strong>{NAME(sub)}</strong> sent {b.pending!.name}. How close to your halwa?</legend>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {[0, 1, 2, 3].map((n) => (
                          <label key={n} className="cursor-pointer">
                            <input type="radio" name={`stars-${sub}`} className="peer sr-only" checked={pick === n} onChange={() => setStars({ ...stars, [sub]: n })} />
                            <span className="flex min-h-11 min-w-24 flex-col items-center justify-center rounded-lg border-2 border-kadhai bg-paper px-3 py-1 peer-checked:bg-kadhai peer-checked:text-kohra peer-focus-visible:outline peer-focus-visible:outline-4 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gajar">
                              <span className="font-display text-2xl leading-none">{n}</span>
                              <span className="text-xs">{n === 1 ? "star" : "stars"}, {bossXp(n)} XP</span>
                            </span>
                          </label>
                        ))}
                      </div>
                      <ActionButton className="btn btn-gajar mt-4" pending={pending === `stars:${sub}`} busy={busy} pendingLabel="Giving stars..." disabled={pick < 0}
                        onClick={() => void giveStars(sub, pick)}>Give {pick < 0 ? "stars" : `${pick} star${pick === 1 ? "" : "s"}`}</ActionButton>
                      <p className="mt-2 text-sm text-kadhai-soft">AI second opinion: not available (Bedrock not connected).</p>
                    </fieldset>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {Object.entries(s.boss).some(([, b]) => b.reviews.length) && (
        <ul className="m-0 mt-8 flex list-none flex-wrap gap-6 p-0">
          {Object.entries(s.boss).filter(([, b]) => b.best > 0).map(([sub, b]) => (
            <li key={sub} className="flex items-center gap-3">
              <Stamp size={72} tilt={-5} top="DADI" bottom="APPROVED" hi="पास" />
              <p><strong>{NAME(sub)}</strong><br /><span className="text-sm text-kadhai-soft">best {b.best} of 3 stars</span></p>
            </li>
          ))}
        </ul>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className="mt-4 text-lg font-semibold" style={{ color: msg.ok ? "var(--color-pudina)" : "var(--color-halwa)" }}>{msg.text}</p>}
    </section>
  );
}
