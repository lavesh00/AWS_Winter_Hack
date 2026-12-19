import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../live/client";

const problem = (e: unknown) => (e instanceof ApiError ? e.message : "Could not reach the server.");

/** Load something from the server, keep the last good answer, and let the screen ask again with reload(). */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const reload = useCallback(() => { fn().then((d) => { setData(d); setErr(null); }).catch((e) => setErr(problem(e))); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload]);
  return { data, err, reload };
}
