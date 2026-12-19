import { useEffect, useRef, type ReactNode } from "react";
import { href, type Route } from "../lib/router";

const HI: Partial<Record<Route, string>> = {
  home: "घर", upload: "वीडियो", forge: "भट्टी", review: "जाँच", play: "अंदाज़ा", arcade: "खेल", cook: "पकाओ", cookbook: "किताब", family: "परिवार",
};

const ico = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", viewBox: "0 0 24 24", className: "h-6 w-6", "aria-hidden": true } as const;
const ICON: Record<string, ReactNode> = {
  upload: <svg {...ico}><path d="M12 16V5M7.5 9.5 12 5l4.5 4.5" /><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg>,
  review: <svg {...ico}><path d="M5 4h14v16H5z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></svg>,
  cook: <svg {...ico}><path d="M4 11h16c0 5-3.5 8-8 8s-8-3-8-8z" /><path d="M9 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4" /></svg>,
  arcade: <svg {...ico}><path d="M8 3h8l-1 6c0 3-1 5-3 5s-3-2-3-5z" /><path d="M12 14v5M8 21h8" /></svg>,
  play: <svg {...ico}><circle cx="9" cy="9" r="4" /><circle cx="16" cy="15" r="4" /></svg>,
  cookbook: <svg {...ico}><path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M8 4v13" /></svg>,
  family: <svg {...ico}><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M15 15c3 0 6 1.5 6 5" /></svg>,
  menu: <svg {...ico}><path d="M4 7h16M4 12h16M4 17h16" /></svg>,
};

/** Phone navigation. A bottom bar for the four things people do most, and a sheet with every page and every setting. Hidden from lg up. */
export function MobileNav({ route, open, setOpen, showBar = true, doors, children }: {
  route: Route; open: boolean; setOpen: (v: boolean) => void; showBar?: boolean; children: ReactNode;
  /** The pages this person may open, in their words. Their role decides it, the same list as the desktop header. */
  doors: { r: Route; label: string }[];
}) {
  const ALL: { r: Route; label: string; hi: string }[] = [{ r: "home", label: "Home", hi: HI.home! }, ...doors.map((d) => ({ ...d, hi: HI[d.r] ?? "" })), { r: "forge", label: "How it was made", hi: HI.forge! }];
  const BAR_ORDER: Route[] = ["upload", "review", "arcade", "cook", "cookbook", "family"];
  const bar = BAR_ORDER.filter((r) => doors.some((d) => d.r === r)).slice(0, 4);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => { setOpen(false); }, [route, setOpen]);

  const tab = (r: Route, label: string) => {
    const on = route === r;
    return (
      <a key={r} href={href(r)} aria-current={on ? "page" : undefined}
        className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.72rem] font-bold no-underline ${on ? "text-kadhai" : "text-kadhai-soft"}`}>
        <span className={`flex h-8 w-14 items-center justify-center rounded-full border-2 transition-colors ${on ? "border-kadhai bg-gajar text-[#22112f]" : "border-transparent"}`}>{ICON[r] ?? ICON.play}</span>
        {label}
      </a>
    );
  };

  return (
    <>
      {showBar && route !== "cook" && (
        <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-40 flex border-t-[3px] border-kadhai bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden">
          {bar.map((r) => tab(r, doors.find((d) => d.r === r)!.label))}
          <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
            className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.72rem] font-bold text-kadhai-soft">
            <span className="flex h-8 w-14 items-center justify-center rounded-full border-2 border-transparent">{ICON.menu}</span>Menu
          </button>
        </nav>
      )}
      <dialog ref={ref} aria-label="Menu" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === ref.current) setOpen(false); }}
        className="m-0 mt-auto max-h-[88svh] w-full max-w-none overflow-y-auto rounded-t-3xl border-[3px] border-b-0 border-kadhai bg-paper p-0 text-kadhai backdrop:bg-kadhai/60 lg:hidden">
        <div className="px-4 pb-8 pt-3">
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-kadhai/25" aria-hidden="true" />
          <div className="flex items-center justify-between">
            <h2 className="text-2xl">Kahan jaana hai?</h2>
            <button type="button" className="btn btn-ghost !min-h-11 !px-4" onClick={() => setOpen(false)}>Close</button>
          </div>
          <ul className="mt-3 grid grid-cols-3 gap-2.5">
            {ALL.map(({ r, label, hi }) => (
              <li key={r}>
                <a href={href(r)} aria-current={route === r ? "page" : undefined}
                  className={`flex min-h-[4.5rem] flex-col items-center justify-center rounded-2xl border-[3px] border-kadhai px-1 text-center no-underline shadow-[3px_3px_0_0_var(--color-kadhai)] ${route === r ? "bg-gajar text-[#22112f]" : "bg-kohra text-kadhai"}`}>
                  <span className="deva text-lg leading-tight" lang="hi">{hi}</span>
                  <span className="text-xs font-bold">{label}</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-col gap-3 border-t-2 border-dashed border-kadhai/30 pt-4">{children}</div>
        </div>
      </dialog>
    </>
  );
}
