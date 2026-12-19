// One action at a time per screen. Every live action is "POST, then re-read the whole family", which takes a few seconds, and
// the screen used to look unchanged while it ran. People clicked again and the server answered 409 ("not waiting for a check",
// "cannot open a round while OPEN"). A second call while one is in flight is dropped here, not queued: the first click already
// said what the person wanted, and replaying a stale click against a changed screen is how the wrong amount gets sealed.
export type Run = <T>(key: string, fn: () => Promise<T>) => Promise<T | undefined>;

/** `onChange` gets the key of the action in flight, or null when it ends (also when it throws). */
export function createSingleFlight(onChange: (key: string | null) => void): Run {
  let current: string | null = null;
  return async function run<T>(key: string, fn: () => Promise<T>): Promise<T | undefined> {
    if (current !== null) return undefined;
    current = key;
    onChange(key);
    try { return await fn(); }
    finally { current = null; onChange(null); }
  };
}
