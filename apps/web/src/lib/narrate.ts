// The narration chain: Amazon Polly through the API (live mode) -> the browser's own voice -> nothing.
// It reports which one actually spoke, so the screen never claims a Polly voice when the browser did the talking.
export interface NarrateDeps {
  /** Ask the server for audio of this step. Null when there is no server (sandbox). Throws when the voice is off or refuses. */
  polly: (() => Promise<{ url: string }>) | null;
  play: (url: string) => Promise<void>;
  browser: (() => { voice: string | null } | null) | null;
}

export type Spoken =
  | { source: "polly"; label: string }
  | { source: "browser"; label: string; why?: string }
  | { source: "none"; label: string; why?: string };

export async function narrate(deps: NarrateDeps): Promise<Spoken> {
  let why: string | undefined;
  if (deps.polly) {
    try {
      const { url } = await deps.polly();
      await deps.play(url);
      return { source: "polly", label: "Amazon Polly (Kajal)" };
    } catch (e) {
      why = e instanceof Error ? e.message : "the Polly voice was not available";
    }
  }
  const b = deps.browser?.();
  if (b) return { source: "browser", label: `browser voice: ${b.voice ?? "default"}`, why };
  return { source: "none", label: "no voice available on this device", why };
}
