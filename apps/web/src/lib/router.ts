import { useSyncExternalStore } from "react";

export type Route = "notfound" | "home" | "upload" | "forge" | "review" | "play" | "cook" | "cookbook" | "family" | "arcade";
export const ROUTES: Route[] = ["home", "upload", "forge", "review", "play", "cook", "cookbook", "family", "arcade"];

const parse = (): Route => {
  const h = window.location.hash.replace(/^#\/?/, "");
  if (h === "") return "home";
  return ROUTES.includes(h as Route) ? (h as Route) : "notfound"; // an address that is not a page used to show Home silently
};
const subscribe = (cb: () => void) => { window.addEventListener("hashchange", cb); return () => window.removeEventListener("hashchange", cb); };

export const useRoute = () => useSyncExternalStore(subscribe, parse);
export const go = (r: Route) => { window.location.hash = r === "home" ? "#/" : `#/${r}`; window.scrollTo({ top: 0 }); };
export const href = (r: Route) => (r === "home" ? "#/" : `#/${r}`);
