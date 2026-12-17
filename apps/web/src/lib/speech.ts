// Last rung of the narration chain: Polly generative -> Polly Kajal neural -> browser speech.
// Only the browser rung exists today, and the UI labels it that way.
export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speak(text: string, lang: "hi-IN" | "en-IN" = "hi-IN"): { voice: string | null } {
  if (!canSpeak()) return { voice: null };
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const v = synth.getVoices().find((x) => x.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
  if (v) u.voice = v;
  u.rate = 0.9;
  synth.speak(u);
  return { voice: v?.name ?? "default voice (no Hindi voice installed)" };
}
