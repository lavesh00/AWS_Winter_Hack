import { useMemo, useState } from "react";
import { AddChoice } from "../components/AddChoice";
import { AmountPicker } from "../components/AmountPicker";
import { ClipPlayer } from "../components/ClipPlayer";
import { ActionButton } from "../components/ui/ActionButton";
import { PageBand } from "../components/ui/PageBand";
import { Stamp } from "../components/Stamp";
import { describeRung } from "../engine/measures";
import { publicView } from "../engine/room";
import { nameOf, useSandbox, useWho } from "../store/sandbox";
import { createRoom, send } from "../store/actions";
import { LIVE } from "../live/config";
import { go } from "../lib/router";
import { ActionContext, useAction } from "../lib/useAction";
import { ofIngredient } from "../lib/phrase";

export function Play() {
  const s = useSandbox();
  const persona = useWho();
  // Live: the server's own view of the room, which already hides the sealed amount and other people's guesses.
  const view = LIVE ? s.view ?? null : publicView(s.room, persona.sub);
  const qa = view?.round ? s.quest.andaaz.find((x) => x.id === view.round!.andaazId) ?? null : null;
  const a = qa && view?.round ? { ...qa, ladder: view.round.ladder.length ? view.round.ladder : qa.ladder } : qa;
  const isKeeper = persona.role === "KEEPER";
  const [pick, setPick] = useState<string | null>(null);
  const [double, setDouble] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sealPick, setSealPick] = useState<string | null>(null);

  // One action at a time. Each one POSTs and then re-reads the family, which takes a few seconds; until it lands the button says what
  // it is doing and the others switch off, so a second click cannot ask the server for something it already did (a 409).
  const action = useAction();
  const { pending, busy, run: flight } = action;
  const btn = (key: string) => ({ pending: pending === key, busy });
  const run = (key: string, cmd: Parameters<typeof send>[0]) => flight(key, async () => {
    setMsg(null);
    const r = await send(cmd);
    setMsg(r.ok ? ("note" in r ? r.note ?? null : null) : r.error);
    if (r.ok) { setPick(null); setDouble(false); setSealPick(null); }
  });
  const makeRoom = () => flight("create", async () => {
    setMsg(null);
    const r = await createRoom();
    setMsg(r.ok ? null : r.error);
  });

  const marks = useMemo(() => {
    const m: Record<string, string[]> = {};
    if (view?.guessesByPlayer) for (const [sub, g] of Object.entries(view.guessesByPlayer)) (m[g.rungId] ??= []).push(nameOf(sub) + (g.double ? " x2" : ""));
    return m;
  }, [view?.guessesByPlayer]);

  if (!view) {
    return (
      <div>
        <PageBand kicker="GUESSING GAME · EK ROOM, KAI LOG">Thoda <span className="aside text-ghee">Sa?</span></PageBand>
        <div className="mx-auto max-w-3xl px-4 py-10">
          {isKeeper ? (
            <div className="card px-6 py-6">
              <p className="text-lg">No game room yet. Every amount that is not sealed becomes one round. Players guess, then you tell the truth.</p>
              <ActionButton className="btn btn-gajar mt-5" {...btn("create")} pendingLabel="Creating the room..." onClick={() => void makeRoom()}>Create the game room</ActionButton>
            </div>
          ) : <p className="card px-6 py-6 text-lg">Waiting for Dadi to create the game room. This page checks every few seconds.</p>}
          {msg && /already sealed/i.test(msg) ? (
            <div role="status" className="card mt-4 px-5 py-4">
              <p className="font-display text-xl">Nothing left to guess.</p>
              <p className="mt-1 text-kadhai-soft">Dadi has already sealed every amount, so there are no rounds to play. Pour them in the arcade instead.</p>
              <button className="btn btn-gajar mt-3" onClick={() => go("arcade")}>Go to the arcade</button>
            </div>
          ) : msg && <p role="alert" className="card mt-4 !border-halwa px-4 py-3 text-halwa">{msg}</p>}
        </div>
      </div>
    );
  }

  const my = view.results?.find((r) => r.sub === persona.sub);
  const sealedRung = a && view.sealedRungId ? a.ladder.find((r) => r.id === view.sealedRungId) : null;
  const sealedLabel = sealedRung ? describeRung(sealedRung, s.settings) : null;
  const lastRound = view.roundIndex >= view.roundCount - 1;

  return (
    <ActionContext.Provider value={action}>
    <div>
      <PageBand kicker={view.phase === "LOBBY" ? `GUESSING GAME · ${view.roundCount} ROUNDS` : view.phase === "DONE" ? "GUESSING GAME · ALL ROUNDS DONE" : `GUESSING GAME · ROUND ${view.roundIndex + 1} OF ${view.roundCount}`}
        aside={<p className="mono rounded border-[3px] border-kadhai bg-paper px-3 py-2 text-sm text-kadhai shadow-[4px_4px_0_0_#22112f]">{LIVE ? <>ROOM <strong>{view.code}</strong> · share this code with the family</> : <>ROOM {view.code} · open a second tab as another person</>}</p>}>
        Thoda <span className="aside text-ghee">Sa?</span>
      </PageBand>
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-8">
      <ol className="m-0 flex list-none gap-2 p-0" aria-label="Rounds">
        {s.room.rounds.map((r, i) => {
          const done = i < view.roundIndex || view.phase === "DONE" || (i === view.roundIndex && view.phase === "REVEALED");
          const now = i === view.roundIndex && !done;
          return (
            <li key={r.andaazId} aria-label={`Round ${i + 1}: ${done ? "done" : now ? "now" : "later"}`}
              className={`grid h-10 flex-1 place-items-center rounded-full border-[3px] font-display text-lg ${done ? "border-kadhai bg-pudina text-[#fff3dc]" : now ? "border-kadhai bg-gajar text-[#22112f] shadow-[3px_3px_0_0_#22112f]" : "border-dashed border-steel-deep/70 bg-paper text-kadhai-soft"}`}>
              {done ? "✓" : i + 1}
            </li>
          );
        })}
      </ol>

      {msg && <p role="alert" className="card mt-4 !border-halwa px-4 py-3 text-halwa">{msg}</p>}

      {view.phase === "LOBBY" && (
        <section className="card mt-8 max-w-[56ch] -rotate-[0.4deg] p-6">
          <h2 className="text-3xl">{s.room.rounds.length} rounds are <span className="aside text-mitti">ready</span></h2>
          <p className="mt-3 text-lg">Each one is a moment where Dadi said &ldquo;thoda sa&rdquo; and showed it with her hand. You will guess how much she meant.</p>
          {isKeeper ? (
            <ActionButton className="btn btn-gajar mt-6" {...btn("open")} pendingLabel="Opening round 1..." onClick={() => void run("open", { type: "OPEN_ROUND" })}>Open round 1</ActionButton>
          ) : (
            <p className="mt-6 rounded-lg border-[3px] border-dashed border-gajar px-4 py-3">{LIVE ? "Waiting for Dadi to open the round." : <>Waiting for Dadi to open the round. Playing alone? Switch to <strong>Dadi (Keeper)</strong> at the top, open it, then switch back.</>}</p>
          )}
        </section>
      )}

      {a && view.phase !== "LOBBY" && view.phase !== "DONE" && (
        <section className="mt-8 grid gap-8 lg:grid-cols-[1fr_1.15fr]">
          <div>
            <ClipPlayer range={a.visualRange} label="Dadi's gesture" />
            <div className="ruled mt-4 -rotate-[0.8deg] rounded-sm border-2 border-kadhai px-4 py-2 shadow-[5px_5px_0_0_rgba(30,34,41,.16)]">
              <p className="font-hand text-2xl leading-[34px]">{a.quote}</p>
              <p className="text-right text-sm text-kadhai-soft">round {view.roundIndex + 1} of {view.roundCount}</p>
            </div>
          </div>

          <div>
            <h2 className="dots rounded-[18px_26px_16px_24px] border-[3px] border-kadhai bg-[#c4175f] px-5 py-4 text-[clamp(1.6rem,3.4vw,2.3rem)] leading-tight text-cream shadow-[5px_5px_0_0_#22112f]">How much is <span className="note text-[1.2em] text-ghee">&ldquo;{a.spokenPhrase}&rdquo;</span>{ofIngredient(a.spokenPhrase, a.ingredient)}?</h2>

            {view.phase === "OPEN" && !isKeeper && (
              <div className="mt-5">
                {view.myGuess ? (
                  <div role="status" className="card !border-pudina px-4 py-3">
                    <p className="font-semibold">Locked in: {a.ladder.find((r) => r.id === view.myGuess!.rungId)?.label}{view.myGuess.double ? ", double or nothing" : ""}.</p>
                    <p className="text-sm text-kadhai-soft">{view.guessCount} guess{view.guessCount === 1 ? "" : "es"} in. Nobody sees them until Dadi reveals.</p>
                  </div>
                ) : (
                  <>
                    <AmountPicker legend="Your guess" ladder={a.ladder} ingredient={a.ingredient} value={pick} onChange={setPick} />
                    <label className="mt-4 flex items-start gap-3">
                      <input type="checkbox" className="mt-1.5 h-5 w-5 accent-gajar" checked={double} onChange={(e) => setDouble(e.target.checked)} />
                      <span><strong>Double or nothing.</strong> Exact is worth 200 XP instead of 100. One step off is worth 0 instead of 50. Without it: 100 for exact, 50 for one step off.</span>
                    </label>
                    <ActionButton className="btn btn-gajar mt-4" {...btn("guess")} pendingLabel="Locking in..." disabled={!pick} onClick={() => void run("guess", { type: "SUBMIT_GUESS", rungId: pick!, double })}>Lock in my guess</ActionButton>
                  </>
                )}
              </div>
            )}

            {view.phase === "OPEN" && isKeeper && (
              <div className="mt-5">
                <p className="mb-3 text-lg"><strong>{view.guessCount}</strong> guess{view.guessCount === 1 ? "" : "es"} locked in. Now tell the truth: how much did you mean?</p>
                <AmountPicker legend="Seal Dadi's true amount" ladder={a.ladder} ingredient={a.ingredient} value={sealPick} onChange={setSealPick} />
                <AddChoice andaazId={a.id} ladderSize={a.ladder.length} />
                <ActionButton className="btn btn-kadhai mt-4" {...btn("seal")} pendingLabel="Sealing..." disabled={!sealPick} onClick={() => void run("seal", { type: "SEAL", rungId: sealPick! })}>Seal my answer</ActionButton>
              </div>
            )}

            {view.phase === "SEALED" && (
              <div className="mt-5">
                <AmountPicker legend="Choices" ladder={a.ladder} ingredient={a.ingredient} value={view.myGuess?.rungId ?? null} disabled />
                {isKeeper ? (
                  <ActionButton className="btn btn-gajar mt-4" {...btn("reveal")} pendingLabel="Revealing..." onClick={() => void run("reveal", { type: "REVEAL" })}>Reveal to everyone</ActionButton>
                ) : (
                  <p role="status" className="card mt-4 px-4 py-3">Dadi has sealed her answer. Waiting for the reveal.</p>
                )}
              </div>
            )}

            {view.phase === "REVEALED" && (
              <div className="mt-5">
                <div className="mb-3 flex items-center gap-4">
                  <Stamp animate size={112} />
                  <p className="text-xl">Dadi&rsquo;s {a.spokenPhrase}{ofIngredient(a.spokenPhrase, a.ingredient)} is <strong>{sealedLabel}</strong>.</p>
                </div>
                <AmountPicker legend="Result" ladder={a.ladder} ingredient={a.ingredient} value={view.myGuess?.rungId ?? null} truth={view.sealedRungId} marks={marks} disabled />
                <div role="status" className="mt-4 text-lg">
                  {my ? (
                    <p>{my.distance === 0 ? "Exact. You read Dadi well." : my.distance === 1 ? `One step off. That is close.` : `Further than you thought, and now you know.`}{" "}
                      <strong>+{my.xp} XP</strong>{view.guessesByPlayer?.[persona.sub]?.double && my.distance !== 0 ? " (the double did not land this time)" : ""}</p>
                  ) : isKeeper ? <p>Your stamp earned <strong>+50 XP</strong>. The amount is now part of the recipe.</p> : <p>You did not guess this round. The amount is still part of the recipe now.</p>}
                </div>
                {isKeeper && (
                  <ActionButton className="btn btn-gajar mt-4" {...btn("next")} pendingLabel={lastRound ? "Finishing..." : `Opening round ${view.roundIndex + 2}...`}
                    onClick={() => void run("next", lastRound ? { type: "COMPLETE" } : { type: "OPEN_ROUND" })}>
                    {lastRound ? "Finish the rounds" : `Open round ${view.roundIndex + 2}`}
                  </ActionButton>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {view.phase === "DONE" && (
        <section className="card mt-8 max-w-[56ch] p-6">
          <h2 className="text-3xl">Every amount is <span className="aside text-mitti">sealed</span></h2>
          <p className="mt-3 text-lg">The recipe now says what Dadi means, in her own words and her own measure.</p>
          <a className="btn btn-gajar mt-6 no-underline" href="#/review">Publish from the review screen</a>
        </section>
      )}
      </div>
    </div>
    </ActionContext.Provider>
  );
}
