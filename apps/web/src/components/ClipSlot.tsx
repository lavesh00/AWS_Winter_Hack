import type { Range } from "../data/types";

const t = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

/** Where Dadi's hands would be. Shown when there is no video to play (the sample recipe, or a clip that was deleted), and it says which. */
export function ClipSlot({ range, label = "Dadi's hands", className = "", note }: { range: Range | null; label?: string; className?: string; note?: string }) {
  return (
    <figure className={`m-0 ${className}`}>
      <div className="relative aspect-video w-full overflow-hidden rounded-[10px] border-2 border-dashed border-kadhai-soft bg-kohra-deep/60 flex items-center justify-center">
        <svg viewBox="0 0 120 80" className="w-2/5 max-w-[150px]" aria-hidden="true" fill="none" stroke="var(--color-kadhai)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          {/* a cupped palm, fingers together, the thoda-sa gesture */}
          <path d="M18 56 C26 66 52 72 76 62 C90 56 100 44 104 34" />
          <path d="M104 34 C100 28 92 30 90 36" />
          <path d="M90 36 C88 28 80 28 78 35" />
          <path d="M78 35 C76 27 68 28 66 35" />
          <path d="M66 35 C64 29 57 30 56 36 L52 48" />
          <path d="M18 56 C14 50 20 44 28 48 L44 54" />
        </svg>
        <span className="absolute left-2 top-2 chip bg-paper text-kadhai-soft">no video here</span>
        {range ? <span className="absolute bottom-2 right-2 chip bg-paper text-kadhai-soft tabular-nums">{t(range.startS)} to {t(range.endS)}</span> : null}
      </div>
      <figcaption className="mt-1 text-sm text-kadhai-soft">{label}. {note ?? "The video plays here once Dadi's clip is uploaded."}</figcaption>
    </figure>
  );
}
