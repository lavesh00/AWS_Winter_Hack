import type { ReactNode } from "react";

/** A margin note in Dadi's hand. Kalam is for these and nothing else: never a paragraph. */
export function HandNote({ children, tilt = -2, className = "", arrow = false }: { children: ReactNode; tilt?: number; className?: string; arrow?: boolean }) {
  return (
    <span className={`note inline-flex items-start gap-1 text-[1.15em] text-halwa ${className}`} style={{ transform: `rotate(${tilt}deg)` }}>
      {arrow && (
        <svg aria-hidden="true" viewBox="0 0 40 28" className="mt-3 h-5 w-7 shrink-0"><path d="M2 20C12 24 24 18 34 6M34 6l-9 1M34 6l-1 9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      )}
      <span>{children}</span>
    </span>
  );
}
