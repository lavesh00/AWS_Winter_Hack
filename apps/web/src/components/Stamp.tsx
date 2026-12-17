import { motion } from "framer-motion";
import { useId } from "react";

/** Rubber stamp. The rough edge is an SVG displacement filter, not an image. */
export function Stamp({ top = "DADI", bottom = "VERIFIED", hi = "दादी की मुहर", size = 120, animate = false, tilt = -9 }:
  { top?: string; bottom?: string; hi?: string; size?: number; animate?: boolean; tilt?: number }) {
  const id = useId().replace(/:/g, "");
  const ring = (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`${top} ${bottom} stamp`} style={{ color: "#a1271d" }}>
      <defs>
        <filter id={`rough-${id}`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" />
        </filter>
        <path id={`arc-t-${id}`} d="M25 60 A35 35 0 0 1 95 60" />
        <path id={`arc-b-${id}`} d="M14 60 A46 46 0 0 0 106 60" />
      </defs>
      <g filter={`url(#rough-${id})`} fill="currentColor" stroke="currentColor" opacity=".92">
        <circle cx="60" cy="60" r="55" fill="none" strokeWidth="3.5" />
        <circle cx="60" cy="60" r="50" fill="none" strokeWidth="1.2" />
        <circle cx="60" cy="60" r="30" fill="none" strokeWidth="1.2" />
        <text fontFamily="Yatra One, serif" fontSize="13" stroke="none" letterSpacing="2.5">
          <textPath href={`#arc-t-${id}`} startOffset="50%" textAnchor="middle">{top}</textPath>
        </text>
        <text fontFamily="Yatra One, serif" fontSize="13" stroke="none" letterSpacing="1.5">
          <textPath href={`#arc-b-${id}`} startOffset="50%" textAnchor="middle">{bottom}</textPath>
        </text>
        <text x="60" y="65" textAnchor="middle" fontFamily="Yatra One, 'Noto Sans Devanagari', serif" fontSize="11" stroke="none">{hi}</text>
      </g>
    </svg>
  );
  if (!animate) return <span style={{ display: "inline-block", transform: `rotate(${tilt}deg)` }}>{ring}</span>;
  return (
    <motion.span style={{ display: "inline-block" }}
      initial={{ scale: 2.2, opacity: 0, rotate: tilt - 14 }} animate={{ scale: 1, opacity: 1, rotate: tilt }}
      transition={{ type: "spring", stiffness: 420, damping: 24, mass: 0.7 }}>
      {ring}
    </motion.span>
  );
}
