// Hands-free cooking: a few spoken commands for the cook-along ("next", "repeat", "timer", "back").
// The browser's own speech recognition does the listening; nothing is sent to AWS. A voice command can only MOVE around the
// recipe or start the step timer. It can never finish a step, so a stray word in the kitchen cannot earn XP.
export type VoiceCommand = "next" | "back" | "repeat" | "timer";

const WORDS: Record<VoiceCommand, string[]> = {
  next: ["next", "next step", "agla", "agli", "aage", "अगला", "अगली", "आगे"],
  back: ["back", "previous", "go back", "pichla", "pichli", "wapas", "पिछला", "पिछली", "वापस"],
  repeat: ["repeat", "again", "say again", "dobara", "phir se", "phir se bolo", "दोबारा", "फिर से", "दोहराओ"],
  timer: ["timer", "start timer", "timer shuru", "timer chalu", "टाइमर", "टाइमर शुरू"],
};

const clean = (s: string) => s.toLowerCase().replace(/[.,!?।'"]/g, " ").replace(/\s+/g, " ").trim();

/** One command, or null. Whole-phrase matches win; a sentence that mentions two different commands is ignored, not guessed at. */
export function parseCommand(heard: string): VoiceCommand | null {
  const t = clean(heard);
  if (!t || t.length > 40) return null;
  const hits = new Set<VoiceCommand>();
  for (const [cmd, words] of Object.entries(WORDS) as [VoiceCommand, string[]][]) {
    for (const w of words) if (t === w || t.split(" ").includes(w) || t.includes(` ${w} `) || t.startsWith(`${w} `) || t.endsWith(` ${w}`)) hits.add(cmd);
  }
  if (hits.size !== 1) return null;
  return [...hits][0];
}

interface Recognizer { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null }

export function voiceSupported(): boolean {
  const w = window as unknown as Record<string, unknown>;
  return typeof window !== "undefined" && !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}

/** Start listening. Returns a function that stops, or null when this browser cannot listen. Restarts itself until stopped. */
export function listen(onCommand: (c: VoiceCommand, heard: string) => void, onProblem: (msg: string) => void): (() => void) | null {
  const w = window as unknown as Record<string, new () => Recognizer>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;
  let stopped = false;
  const rec = new Ctor();
  rec.lang = "hi-IN"; // understands Hindi and Hinglish; English command words are recognised too
  rec.continuous = true;
  rec.interimResults = false;
  rec.onresult = (e) => {
    const last = e.results[e.results.length - 1];
    const heard = String(last?.[0]?.transcript ?? "");
    const c = parseCommand(heard);
    if (c) onCommand(c, heard);
  };
  rec.onerror = (e) => {
    const code = String(e?.error ?? "");
    if (code === "not-allowed" || code === "service-not-allowed") { stopped = true; onProblem("The microphone is blocked. Allow it in the browser to use voice commands."); }
    else if (code !== "no-speech" && code !== "aborted") onProblem("The voice listener had a problem. Tap the button to try again.");
  };
  rec.onend = () => { if (!stopped) { try { rec.start(); } catch { /* already running */ } } };
  try { rec.start(); } catch { onProblem("Could not start the microphone."); return null; }
  return () => { stopped = true; try { rec.stop(); } catch { /* ignore */ } };
}
