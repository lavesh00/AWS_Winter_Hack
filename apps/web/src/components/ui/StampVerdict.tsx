import { motion, useReducedMotion } from "framer-motion";

export type VerdictTone = "good" | "near" | "far";
const COLOR: Record<VerdictTone, string> = { good: "var(--color-pudina)", near: "var(--warn)", far: "var(--color-halwa)" };

/** A rubber stamp, struck onto the page. Text only: the words carry the verdict, the colour only agrees. No emoji. */
export function StampVerdict({ text, hi, tone, size = 150, tilt = -9 }: { text: string; hi?: string; tone: VerdictTone; size?: number; tilt?: number }) {
  const calm = useReducedMotion();
  const c = COLOR[tone];
  return (
    <motion.div role="status" aria-label={`${text}${hi ? `, ${hi}` : ""}`} className="inline-block select-none"
      initial={calm ? false : { scale: 1.9, opacity: 0, rotate: tilt - 14 }} animate={{ scale: 1, opacity: 0.94, rotate: tilt }}
      transition={{ type: "spring", stiffness: 520, damping: 20, mass: 0.7 }}>
      <svg width={size * 1.9} height={size} viewBox="0 0 285 150" aria-hidden="true" style={{ overflow: "visible", mixBlendMode: "multiply" }}>
        <rect x="4" y="4" width="277" height="142" rx="16" fill="none" stroke={c} strokeWidth="6" />
        <rect x="14" y="14" width="257" height="122" rx="10" fill="none" stroke={c} strokeWidth="2" />
        <text x="142.5" y={hi ? 72 : 88} textAnchor="middle" fontFamily="'Yatra One', serif" fontSize={text.length > 14 ? 30 : 38} fill={c}>{text.toUpperCase()}</text>
        {hi && <text x="142.5" y="116" textAnchor="middle" fontFamily="'Tiro Devanagari Hindi', serif" fontSize="30" fill={c}>{hi}</text>}
      </svg>
    </motion.div>
  );
}
