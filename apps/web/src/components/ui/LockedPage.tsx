import type { ReactNode } from "react";
import { PageBand } from "./PageBand";

/** A page that cannot open yet: the same banner as every other page, then one card that says why and what to do next. */
export function LockedPage({ kicker, title, tone = "status", children, action }: {
  kicker: string; title: ReactNode; tone?: "status" | "alert"; children: ReactNode; action: ReactNode;
}) {
  return (
    <div>
      <PageBand kicker={kicker}>{title}</PageBand>
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div role={tone === "alert" ? "alert" : undefined} className={`card flex flex-col gap-5 px-6 py-7 sm:flex-row sm:items-center ${tone === "alert" ? "!border-halwa" : ""}`}>
          <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0" aria-hidden="true">
            <path d="M10 26h44c0 14-9 26-22 26S10 40 10 26z" fill="var(--color-paper)" stroke="var(--color-kadhai)" strokeWidth="3" strokeLinejoin="round" />
            <path d="M10 26h44" stroke="var(--color-kadhai)" strokeWidth="3" />
            <path d="M20 21c0-6 4-7 4-12M32 21c0-6 4-7 4-12M44 21c0-6 4-7 4-12" fill="none" stroke="var(--color-mitti)" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 6" />
          </svg>
          <div className="min-w-0 flex-1">
            <div className="text-lg">{children}</div>
            <div className="mt-4">{action}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
