import type { ReactNode } from "react";
import { Bunting } from "./Marks";

/** The dark banner every inner page opens with: bunting, a small mono kicker, one big title. */
export function PageBand({ kicker, children, aside }: { kicker: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <header className="night-sky relative overflow-hidden text-cream">
      <Bunting className="absolute inset-x-0 top-0 h-9" />
      <div className="relative mx-auto flex max-w-5xl flex-wrap items-end justify-between gap-4 px-4 pb-9 pt-16">
        <div>
          <p className="mono text-xs text-cream/75">{kicker}</p>
          <h1 className="mt-1 text-[clamp(2.6rem,7vw,5rem)] leading-none">{children}</h1>
        </div>
        {aside}
      </div>
    </header>
  );
}
