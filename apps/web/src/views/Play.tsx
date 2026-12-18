import { useMemo, useState } from "react";
import { AddChoice } from "../components/AddChoice";
import { AmountPicker } from "../components/AmountPicker";
import { ClipPlayer } from "../components/ClipPlayer";
import { Stamp } from "../components/Stamp";
import { describeRung } from "../engine/measures";
import { publicView } from "../engine/room";
import { nameOf, useSandbox, useWho } from "../store/sandbox";
import { createRoom, send } from "../store/actions";
import { LIVE } from "../live/config";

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

  const run = async (cmd: Parameters<typeof send>[0]) => {
    const r = await send(cmd);
    setMsg(r.ok ? ("note" in r ? r.note ?? null : null) : r.error);
    if (r.ok) { setPick(null); setDouble(false); setSealPick(null); }
  };

  const marks = useMemo(() => {
    const m: Record<string, string[]> = {};
    if (view?.guessesByPlayer) for (const [sub, g] of Object.entries(view.guessesByPlayer)) (m[g.rungId] ??= []).push(nameOf(sub) + (g.double ? " x2" : ""));
    return m;
  }, [view?.guessesByPlayer]);

  if (!view) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14">
        <h1 className="text-4xl">Thoda Sa?</h1>
        {isKeeper ? (
          <>
            <p className="mt-4 text-lg">No game room yet. Every amount that is not sealed becomes one round. Players guess, then you tell the truth.</p>
            <button className="btn btn-gajar mt-6" onClick={() => { void createRoom().then((r) => setMsg(r.ok ? null : r.error)); }}>Create the game room</button>
          </>
        ) : <p className="mt-4 text-lg">Waiting for Dadi to create the game room. This page checks every few seconds.</p>}
        {msg && <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{msg}</p>}
      </div>
    );
  }

  const my = view.results?.find((r) => r.sub === persona.sub);
  const sealedRung = a && view.sealedRungId ? a.ladder.find((r) => r.id === view.sealedRungId) : null;
  const sealedLabel = sealedRung ? describeRung(sealedRung, s.settings) : null;
  const lastRound = view.roundIndex >= view.roundCount - 1;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-4xl">Thoda Sa?</h1>
        <p className="text-sm text-kadhai-soft">{LIVE ? <>Room <strong>{view.code}</strong>. Share this code with the family.</> : <>Room {view.code}. Open a second tab as another person to play from two screens.</>}</p>
      </div>

      <ol className="m-0 mt-4 flex list-none gap-2 p-0" aria-label="Rounds">
        {s.room.rounds.map((r, i) => {
          const done = i < view.roundIndex || view.phase === "DONE" || (i === view.roundIndex && view.phase === "REVEALED");
          const now = i === view.roundIndex && !done;
          return <li key={r.andaazId} className="h-2 flex-1 rounded-full"
            style={{ background: done ? "#256849" : now ? "#ee6a12" : "#aeb8be" }} aria-label={`Round ${i + 1}: ${done ? "done" : now ? "now" : "later"}`} />;
        })}
      </ol>

      {msg && <p role="alert" className="mt-4 rounded-lg border-2 border-halwa bg-paper px-4 py-3 text-halwa">{msg}</p>}

      {view.phase === "LOBBY" && (
        <section className="mt-10 max-w-[56ch]">
          <h2 className="text-3xl">{s.room.rounds.length} rounds are ready</h2>
          <p className="mt-3 text-lg">Each one is a moment where Dadi said &ldquo;thoda sa&rdquo; and showed it with her hand. You will guess how much she meant.</p>
          {isKeeper ? (
            <button className="btn btn-gajar mt-6" onClick={() => void run({ type: "OPEN_ROUND" })}>Open round 1</button>
          ) : (
            <p className="mt-6 rounded-lg border-2 border-kadhai bg-paper px-4 py-3">{LIVE ? "Waiting for Dadi to open the round." : <>Waiting for Dadi to open the round. Playing alone? Switch to <strong>Dadi (Keeper)</strong> at the top, open it, then switch back.</>}</p>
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
            <h2 className="text-3xl">How much is <span className="font-hand text-4xl text-halwa">&ldquo;{a.spokenPhrase}&rdquo;</span>{a.ingredient ? ` of ${a.ingredient}` : ""}?</h2>

            {view.phase === "OPEN" && !isKeeper && (
              <div className="mt-5">
                {view.myGuess ? (
                  <div role="status" className="rounded-lg border-2 border-pudina bg-paper px-4 py-3">
                    <p className="font-semibold">Locked in: {a.ladder.find((r) => r.id === view.myGuess!.rungId)?.label}{view.myGuess.double ? ", double or nothing" : ""}.</p>
                    <p className="text-sm text-kadhai-soft">{view.guessCount} guess{view.guessCount === 1 ? "" : "es"} in. Nobody sees them until Dadi reveals.</p>
                  </div>
                ) : (
                  <>
                    <AmountPicker legend="Your guess" ladder={a.ladder} ingredient={a.ingredient} value={pick} onChange={setPick} />
                    <label className="mt-4 flex items-start gap-3">
                      <input type="checkbox" className="mt-1.5 h-5 w-5 accent-gajar" checked={double} onChange={(e) => setDouble(e.target.checked)} />
                      <span><strong>Double or nothing.</strong> Exact is worth 200 XP. One step off is worth 0.</span>
                    </label>
                    <button className="btn btn-gajar mt-4" disabled={!pick} onClick={() => void run({ type: "SUBMIT_GUESS", rungId: pick!, double })}>Lock in my guess</button>
                  </>
                )}
              </div>
            )}

            {view.phase === "OPEN" && isKeeper && (
              <div className="mt-5">
                <p className="mb-3 text-lg"><strong>{view.guessCount}</strong> guess{view.guessCount === 1 ? "" : "es"} locked in. Now tell the truth: how much did you mean?</p>
                <AmountPicker legend="Seal Dadi's true amount" ladder={a.ladder} ingredient={a.ingredient} value={sealPick} onChange={setSealPick} />
                <AddChoice andaazId={a.id} ladderSize={a.ladder.length} />
                <button className="btn btn-kadhai mt-4" disabled={!sealPick} onClick={() => void run({ type: "SEAL", rungId: sealPick! })}>Seal my answer</button>
              </div>
            )}

            {view.phase === "SEALED" && (
              <div className="mt-5">
                <AmountPicker legend="Choices" ladder={a.ladder} ingredient={a.ingredient} value={view.myGuess?.rungId ?? null} disabled />
                {isKeeper ? (
                  <button className="btn btn-gajar mt-4" onClick={() => void run({ type: "REVEAL" })}>Reveal to everyone</button>
                ) : (
                  <p role="status" className="mt-4 rounded-lg border-2 border-kadhai bg-paper px-4 py-3">Dadi has sealed her answer. Waiting for the reveal.</p>
                )}
              </div>
            )}

            {view.phase === "REVEALED" && (
              <div className="mt-5">
                <div className="mb-3 flex items-center gap-4">
                  <Stamp animate size={112} />
                  <p className="text-xl">Dadi&rsquo;s {a.spokenPhrase}{a.ingredient ? ` of ${a.ingredient}` : ""} is <strong>{sealedLabel}</strong>.</p>
                </div>
                <AmountPicker legend="Result" ladder={a.ladder} ingredient={a.ingredient} value={view.myGuess?.rungId ?? null} truth={view.sealedRungId} marks={marks} disabled />
                <div role="status" className="mt-4 text-lg">
                  {my ? (
                    <p>{my.distance === 0 ? "Exact. You read Dadi well." : my.distance === 1 ? `One step off. That is close.` : `Further than you thought, and now you know.`}{" "}
                      <strong>+{my.xp} XP</strong>{view.guessesByPlayer?.[persona.sub]?.double && my.distance !== 0 ? " (the double did not land this time)" : ""}</p>
                  ) : isKeeper ? <p>Your stamp earned <strong>+50 XP</strong>. The amount is now part of the recipe.</p> : <p>You did not guess this round. The amount is still part of the recipe now.</p>}
                </div>
                {isKeeper && (
                  <button className="btn btn-gajar mt-4" onClick={() => void run(lastRound ? { type: "COMPLETE" } : { type: "OPEN_ROUND" })}>
                    {lastRound ? "Finish the rounds" : `Open round ${view.roundIndex + 2}`}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {view.phase === "DONE" && (
        <section className="mt-10 max-w-[56ch]">
          <h2 className="text-3xl">Every amount is sealed</h2>
          <p className="mt-3 text-lg">The recipe now says what Dadi means, in her own words and her own measure.</p>
          <a className="btn btn-gajar mt-6 no-underline" href="#/review">Publish from the review screen</a>
        </section>
      )}
    </div>
  );
}
