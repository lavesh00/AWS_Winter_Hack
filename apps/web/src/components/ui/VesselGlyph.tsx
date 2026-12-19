import { useId } from "react";

export type Vessel = "chutki" | "mutthi" | "chammach" | "katori" | "glass";

/** Which kitchen vessel a ladder unit lives in. Units the app already uses: tbsp, tsp, katori, ml, L, pinch, handful. */
export function vesselFor(unit: string): Vessel {
  const u = unit.toLowerCase();
  if (u.includes("katori")) return "katori";
  if (u === "tbsp" || u === "tsp" || u.includes("spoon") || u.includes("chammach")) return "chammach";
  if (u.includes("pinch") || u.includes("chutki")) return "chutki";
  if (u.includes("hand") || u.includes("mutthi")) return "mutthi";
  return "glass";
}
export const VESSEL_HI: Record<Vessel, string> = { chutki: "चुटकी", mutthi: "मुट्ठी", chammach: "चम्मच", katori: "कटोरी", glass: "गिलास" };

/**
 * A vessel filled to a line. `fill` is 0..1 of the vessel. `dashed` draws the line as an estimate; a solid brass line is someone's word.
 * The number is for people who want it; the glyph is the measure.
 */
export function VesselGlyph({ vessel, fill, tint = "#e5a11c", dashed = false, size = 64, title }: { vessel: Vessel; fill: number; tint?: string; dashed?: boolean; size?: number; title?: string }) {
  const id = useId().replace(/:/g, "");
  const f = Math.max(0, Math.min(1, fill));
  const line = (y: number) => <line x1="8" x2="72" y1={y} y2={y} stroke="#96711f" strokeWidth="2.4" strokeDasharray={dashed ? "4 4" : undefined} strokeLinecap="round" />;
  const common = { width: size, height: size, viewBox: "0 0 80 80", role: "img", "aria-label": title ?? `${vessel} filled to ${Math.round(f * 100)} percent` } as const;
  const ink = "var(--color-kadhai)";
  if (vessel === "katori") {
    const y = 58 - f * 34;
    return (
      <svg {...common}><defs><clipPath id={id}><path d="M10 28 Q12 66 40 68 Q68 66 70 28 Z" /></clipPath></defs>
        <g clipPath={`url(#${id})`}><rect x="8" y={y} width="64" height="60" fill={tint} /></g>
        <path d="M10 28 Q12 66 40 68 Q68 66 70 28 Z" fill="none" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
        <ellipse cx="40" cy="28" rx="30" ry="6" fill="none" stroke={ink} strokeWidth="3" />{line(y)}
      </svg>
    );
  }
  if (vessel === "glass") {
    const y = 66 - f * 52;
    return (
      <svg {...common}><defs><clipPath id={id}><path d="M20 12 L24 68 H56 L60 12 Z" /></clipPath></defs>
        <g clipPath={`url(#${id})`}><rect x="14" y={y} width="52" height="60" fill={tint} /></g>
        <path d="M20 12 L24 68 H56 L60 12" fill="none" stroke={ink} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />{line(y)}
      </svg>
    );
  }
  if (vessel === "chammach") {
    return (
      <svg {...common}><path d="M10 44 H24" stroke={ink} strokeWidth="5" strokeLinecap="round" />
        <defs><clipPath id={id}><ellipse cx="46" cy="44" rx="22" ry="14" /></clipPath></defs>
        <g clipPath={`url(#${id})`}><rect x="22" y={58 - f * 28} width="48" height="40" fill={tint} /></g>
        <ellipse cx="46" cy="44" rx="22" ry="14" fill="none" stroke={ink} strokeWidth="3" /></svg>
    );
  }
  if (vessel === "mutthi") {
    return (
      <svg {...common}><path d="M16 50 Q14 28 32 24 Q46 20 60 28 Q70 36 64 52 Q56 66 36 64 Q20 62 16 50Z" fill="none" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
        <circle cx="40" cy={52 - f * 14} r={6 + f * 12} fill={tint} opacity=".9" />
        <path d="M24 32 q4 -6 8 0 M36 28 q4 -6 8 0 M48 30 q4 -6 8 0" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" /></svg>
    );
  }
  return (
    <svg {...common}><path d="M26 56 Q30 34 40 22 Q50 34 54 56" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
      <g fill={tint}>{Array.from({ length: Math.max(2, Math.round(3 + f * 9)) }, (_, i) => <circle key={i} cx={30 + ((i * 37) % 22)} cy={60 + ((i * 11) % 9)} r={1.8 + (i % 3) * 0.5} />)}</g>
      {line(66)}
    </svg>
  );
}
