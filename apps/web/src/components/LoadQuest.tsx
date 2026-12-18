import { useState } from "react";
import { parseQuestFile } from "../engine/importQuest";
import { LIVE } from "../live/config";
import { loadQuestInTab } from "../store/sandbox";

/** For the team: show a quest file the pipeline made on this machine from a real clip. Tab only; nothing is uploaded or saved. */
export function LoadQuest({ current }: { current: { questId: string; scripted: boolean } }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (LIVE) return null;
  return (
    <details className="card mt-4 max-w-[64ch] px-4 py-3 no-print">
      <summary className="cursor-pointer font-semibold">Have a quest file from the pipeline? Load it here</summary>
      <p className="mt-2 text-sm text-kadhai-soft">
        Showing: {current.scripted ? "the scripted sample" : `a quest from a real clip (${current.questId})`}. A file chosen here is read in this tab only. It is not uploaded or saved, and a reload brings the sample back.
      </p>
      <label className="btn btn-ghost !min-h-10 mt-2 cursor-pointer">
        Choose a .quest.json
        <input type="file" accept="application/json,.json" className="sr-only" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
          const r = parseQuestFile(await f.text());
          if (r.ok) { loadQuestInTab(r.quest); setMsg({ ok: true, text: `Loaded "${r.quest.title}": ${r.quest.levels.length} steps, ${r.quest.andaaz.length} amounts.` }); }
          else setMsg({ ok: false, text: r.error });
        }} />
      </label>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-2 text-sm font-semibold ${msg.ok ? "text-pudina" : "text-halwa"}`}>{msg.text}</p>}
    </details>
  );
}
