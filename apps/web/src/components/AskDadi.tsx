import { useState } from "react";
import type { Quest } from "../data/types";
import { askDadi, askDadiText } from "../engine/askDadi";

const KIND = { amount: "amount", unlisted_phrase: "new phrase", look_for: "what it should look like", not_seen: "not seen on camera" } as const;

/** The questions the app could not settle, ready to read out to Dadi or send to a cousin. Honest: it lists doubt, it never fills it in. */
export function AskDadi({ quest }: { quest: Quest }) {
  const items = askDadi(quest);
  const [note, setNote] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  const text = askDadiText(quest.title, items);
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: `Questions for Dadi: ${quest.title}`, text }); return; }
      await navigator.clipboard.writeText(text); setNote("Copied. Paste it into WhatsApp.");
    } catch { setNote("Could not copy. Select the list and copy it by hand."); }
  };
  return (
    <section className="card dots mt-6 !bg-[#0b6f7a] px-5 py-5 text-cream print:!bg-white print:text-black" aria-labelledby="ask-dadi">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mono text-xs text-cream/80">WHAT THE APP COULD NOT SETTLE · {items.length}</p>
          <h2 id="ask-dadi" className="text-3xl">Ask <span className="aside text-ghee">Dadi</span></h2>
          <p className="mt-1 max-w-[60ch] text-cream/90">Read these out to her. Her answer becomes the recipe; until then the app only guesses, and it says so.</p>
        </div>
        <div className="no-print flex gap-2">
          <button className="btn btn-light !min-h-11" onClick={() => void share()}>Send to the family</button>
          <button className="btn btn-light !min-h-11" onClick={() => window.print()}>Print</button>
        </div>
      </div>
      {note && <p role="status" className="mt-2 text-sm">{note}</p>}
      <ol className="m-0 mt-4 list-none space-y-3 p-0">
        {items.map((it, i) => (
          <li key={it.id} className={`${!all && i >= 3 ? "hidden print:block " : ""}rounded-xl border-[3px] border-kadhai bg-paper px-4 py-3 text-kadhai`}>
            <p className="mono text-[0.72rem] text-kadhai-soft">{i + 1} · STEP {it.levelN} · {KIND[it.kind].toUpperCase()}</p>
            <p className="mt-0.5 text-lg font-semibold">{it.en}</p>
            <p className="deva text-lg" lang="hi">{it.hi}</p>
            <p className="mt-1 text-sm text-kadhai-soft">{it.why}</p>
          </li>
        ))}
      </ol>
      {items.length > 3 && (
        <button className="btn btn-light no-print mt-4 !min-h-11" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${items.length}`}</button>
      )}
    </section>
  );
}
