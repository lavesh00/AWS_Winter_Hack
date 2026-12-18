import { useCallback, useEffect, useRef, useState } from "react";

export const wakeLockSupported = () => typeof navigator !== "undefined" && "wakeLock" in navigator;

/**
 * Screen Wake Lock for cook mode: hands are in the atta, the screen must not go dark.
 * The lock is released by the browser whenever the tab is hidden, so it is asked for again when the tab comes back.
 * `on` is what the cook wants; `held` is whether the browser actually granted it (it may refuse, e.g. on low battery).
 */
export function useWakeLock(initial = true) {
  const [on, setOn] = useState(initial);
  const [held, setHeld] = useState(false);
  const sentinel = useRef<WakeLockSentinel | null>(null);

  const acquire = useCallback(async () => {
    if (!wakeLockSupported() || sentinel.current) return;
    try {
      const s = await navigator.wakeLock.request("screen");
      sentinel.current = s; setHeld(true);
      s.addEventListener("release", () => { sentinel.current = null; setHeld(false); });
    } catch { setHeld(false); }
  }, []);

  useEffect(() => {
    if (!on) { void sentinel.current?.release(); return; }
    void acquire();
    const vis = () => { if (document.visibilityState === "visible") void acquire(); };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); void sentinel.current?.release(); };
  }, [on, acquire]);

  return { on, held, supported: wakeLockSupported(), toggle: () => setOn((v) => !v) };
}
