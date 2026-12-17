import { useId } from "react";

export type Tint = "ghee" | "haldi" | "milk" | "sugar" | "gajar" | "masala";
const TINT: Record<Tint, { fill: string; top: string }> = {
  ghee: { fill: "#f4be3a", top: "#fbd877" },
  haldi: { fill: "#e0a100", top: "#f2c24a" },
  milk: { fill: "#f5f0e4", top: "#ffffff" },
  sugar: { fill: "#f2efe6", top: "#ffffff" },
  gajar: { fill: "#ee6a12", top: "#f58a45" },
  masala: { fill: "#b8451a", top: "#d4622f" },
};

export function tintFor(ingredient: string | null): Tint {
  const i = (ingredient ?? "").toLowerCase();
  if (/ghee|oil|tel/.test(i)) return "ghee";
  if (/haldi|turmeric/.test(i)) return "haldi";
  if (/doodh|milk/.test(i)) return "milk";
  if (/cheeni|sugar|gud/.test(i)) return "sugar";
  if (/gajar|carrot/.test(i)) return "gajar";
  return "masala";
}

/** A steel katori in side view. `level` runs 0..1 and is what the player is really reading. */
export function Katori({ level, tint = "ghee", title }: { level: number; tint?: Tint; title?: string }) {
  const id = useId().replace(/:/g, "");
  const lv = Math.max(0.06, Math.min(1, level));
  const top = 96 - lv * 54; // y of the surface: bowl interior spans ~42..96
  const c = TINT[tint];
  return (
    <svg viewBox="0 0 160 124" role="img" aria-label={title} className="block w-full h-auto">
      {title ? <title>{title}</title> : null}
      <defs>
        <clipPath id={`bowl-${id}`}>
          <path d="M20 40 Q22 104 80 108 Q138 104 140 40 Z" />
        </clipPath>
      </defs>
      {/* back rim and inside wall */}
      <ellipse cx="80" cy="40" rx="62" ry="12" fill="#7f8c94" />
      <path d="M20 40 Q22 104 80 108 Q138 104 140 40 Z" fill="#c9d1d6" />
      <g clipPath={`url(#bowl-${id})`}>
        <rect x="10" y={top} width="140" height="90" fill={c.fill} />
        <ellipse cx="80" cy={top} rx="64" ry="10" fill={c.top} />
      </g>
      {/* front lip and highlight */}
      <path d="M20 40 Q80 62 140 40" fill="none" stroke="#e9eef0" strokeWidth="4" strokeLinecap="round" opacity=".0" />
      <path d="M20 40 Q22 104 80 108 Q138 104 140 40" fill="none" stroke="#1e2229" strokeWidth="3" strokeLinejoin="round" />
      <ellipse cx="80" cy="40" rx="62" ry="12" fill="none" stroke="#1e2229" strokeWidth="3" />
      <path d="M34 62 Q38 90 62 98" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity=".7" />
      <path d="M62 114 Q80 120 98 114" fill="none" stroke="#1e2229" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
