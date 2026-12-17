import { useState } from "react";
import { Stamp } from "../components/Stamp";
import { amountOf } from "../engine/quest";
import { buildDictionary, describe as describeUnit, type UnitSample } from "../engine/units";
import { go } from "../lib/router";
import { drawShareCard } from "../lib/shareCard";
import { useSandbox, useWho } from "../store/sandbox";

export function Cookbook() {
  const s = useSandbox();
  const who = useWho();
  const unlocked = Object.values(s.runs).some((r) => r.finished);
  const mine = s.runs[who.sub]?.finished ?? false;
  const [busy, setBusy] = useState(false);

  const rows = s.quest.andaaz.map((a) => { const am = amountOf(a); return { a, r: am?.rung ?? null, ai: am?.source === "ai_estimate" }; });
  const anyAi = rows.some((x) => x.ai);
  // Dadi Units are built ONLY from amounts Dadi herself sealed: an AI estimate never teaches the dictionary.
  const samples: UnitSample[] = rows.filter((x) => x.r && !x.ai).map(({ a, r }) => ({
    cueId: a.cueId, ingredient: a.ingredient, value: r!.value, unit: r!.unit, questId: s.quest.questId }));
  const dict = buildDictionary(samples);

  const download = async () => {
    setBusy(true);
    try {
      const blob = await drawShareCard(s.quest.title, s.quest.titleHi ?? "", rows.filter((x) => x.r).map(({ a, r, ai }) => ({
        phrase: a.spokenPhrase, ingredient: a.ingredient ?? "", amount: r!.label + (ai ? " (AI estimate)" : "") })));
      const url = URL.createObjectURL(blob);
      const el = document.createElement("a"); el.href = url; el.download = `${s.quest.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "recipe"}-dadi-card.png`; el.click();
      URL.revokeObjectURL(url);
    } finally { setBusy(false); }
  };

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14">
        <h1 className="text-4xl">Family cookbook</h1>
        <div className="ticket mt-8 flex items-center gap-5 bg-paper px-8 py-8">
          <div className="steel-rim flex h-20 w-20 shrink-0 items-center justify-center rounded-full font-display text-3xl">गा</div>
          <div>
            <h2 className="text-2xl">{s.quest.title} card is locked</h2>
            <p className="mt-1">Finish every step in the cook-along to unlock Dadi&rsquo;s verified card.</p>
          </div>
        </div>
        <button className="btn btn-gajar mt-6" onClick={() => go("cook")}>Go cook</button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl">Family cookbook</h1>
        <div className="flex gap-2">
          <button className="btn btn-ghost" onClick={() => window.print()}>Print the card</button>
          <button className="btn btn-gajar" onClick={download} disabled={busy}>{busy ? "Drawing..." : "Download share image"}</button>
        </div>
      </div>
      {!mine && <p className="no-print mt-3 text-sm text-kadhai-soft">Unlocked by another family member&rsquo;s finished run. Finish your own to earn your XP.</p>}

      <article className="print-card ruled relative mt-6 border-2 border-kadhai px-6 py-8 shadow-[8px_8px_0_0_rgba(30,34,41,.16)] sm:px-12" aria-label={`${s.quest.title} recipe card`}>
        <h2 className="text-5xl">{s.quest.titleHi}</h2>
        <p className="font-display text-2xl text-gajar">{s.quest.title}</p>
        <p className="mt-1 text-sm text-kadhai-soft">{anyAi ? "Amounts marked * are the app's AI estimate from the video, not yet checked by Dadi." : "Dadi's own measures."}{s.quest.scripted ? " Curated sample, scripted by the team." : ""}</p>

        <h3 className="mt-8 text-2xl">दादी का अंदाज़</h3>
        <table className="mt-2 w-full border-collapse text-left">
          <thead className="sr-only"><tr><th>What she said</th><th>Ingredient</th><th>Amount</th></tr></thead>
          <tbody>
            {rows.map(({ a, r, ai }) => (
              <tr key={a.id} className="border-b border-steel align-baseline">
                <td className="py-1 pr-3 font-hand text-xl">{a.spokenPhrase}</td>
                <td className="py-1 pr-3">{a.ingredient ?? ""}</td>
                <td className="py-1 text-right text-lg font-bold tabular-nums">{r ? `${r.label}${ai ? " *" : ""}` : "no amount"}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h3 className="mt-8 text-2xl">Steps</h3>
        <ol className="mt-2 list-decimal pl-6">
          {s.quest.levels.filter((L) => L.status !== "rejected").map((L) => (
            <li key={L.n} className="py-0.5">{L.instruction}{L.timerSec ? ` (about ${L.timerSec} seconds, as Dadi did)` : ""}
              {L.checkpoint ? <span className="block text-sm text-kadhai-soft">Look for: {L.checkpoint.seen ?? L.checkpoint.text}{L.checkpoint.seen && L.checkpoint.cueId !== "visual" ? ` (Dadi: "${L.checkpoint.text}")` : ""}</span> : null}
            </li>
          ))}
        </ol>

        {dict.length > 0 && (
          <>
            <h3 className="mt-8 text-2xl">Dadi Units</h3>
            <ul className="mt-1 list-none p-0">
              {dict.map((e) => <li key={e.key}>{describeUnit(e, e.cueId.replace(/_/g, " "))}</li>)}
            </ul>
            <p className="text-sm text-kadhai-soft">From amounts Dadi sealed. One sample each so far; more recipes tighten the range.</p>
          </>
        )}
        <div className="absolute right-6 top-6"><Stamp size={110} animate /></div>
      </article>
    </div>
  );
}
