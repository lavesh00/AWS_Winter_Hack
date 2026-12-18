import { useSyncExternalStore } from "react";

export type Theme = "light" | "night";
const KEY = "thodasa.theme";
const listeners = new Set<() => void>();

const read = (): Theme => (document.documentElement.dataset.theme === "night" ? "night" : "light");

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(KEY, t); } catch { /* private mode: fine */ }
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "night" ? "#14100d" : "#f3e9d2");
  listeners.forEach((l) => l());
}

/** Light or night ("raat ki rasoi"). The pre-paint script in index.html has already set it, so there is no flash. */
export function useTheme(): [Theme, () => void] {
  const t = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, read, () => "light" as Theme);
  return [t, () => setTheme(t === "night" ? "light" : "night")];
}
