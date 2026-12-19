/**
 * PLACEHOLDER: a hand-drawn stand-in for a frame of Dadi's real cooking footage (top-down kadhai, her hand with a pinch of haldi).
 * No real footage exists yet. When it does, replace this component's body with a <video>/<canvas> frame sequence; the film around it
 * (timecode, pencil-circled amounts) does not change. Everything here is drawn for this app: no stock imagery.
 */
export function FrameArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 500" role="img" className={className} aria-label="Drawn stand-in for a video frame: a kadhai seen from above, Dadi's hand dropping a pinch of haldi into it">
      <defs>
        <radialGradient id="fa-ghee" cx="45%" cy="40%" r="65%"><stop offset="0" stopColor="#f6c555" /><stop offset="1" stopColor="#c9791a" /></radialGradient>
        <linearGradient id="fa-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8d8470" /><stop offset=".5" stopColor="#d8d0bb" /><stop offset="1" stopColor="#6d6552" /></linearGradient>
        <pattern id="fa-tile" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="#b9783f" /><path d="M0 30H60M30 0V60" stroke="#8e552b" strokeWidth="2" opacity=".5" /></pattern>
      </defs>
      <rect width="400" height="500" fill="url(#fa-tile)" />
      <rect width="400" height="500" fill="#14100d" opacity=".18" />
      {/* the stove ring and the kadhai from above */}
      <circle cx="190" cy="290" r="176" fill="#1c1511" /><circle cx="190" cy="290" r="150" fill="none" stroke="#3a2e24" strokeWidth="10" strokeDasharray="4 14" />
      <circle cx="190" cy="290" r="140" fill="url(#fa-rim)" stroke="#1c1511" strokeWidth="5" />
      <circle cx="190" cy="290" r="116" fill="#2a2018" stroke="#1c1511" strokeWidth="4" />
      <circle cx="190" cy="290" r="100" fill="url(#fa-ghee)" />
      <ellipse cx="156" cy="258" rx="34" ry="14" fill="#fff" opacity=".26" transform="rotate(-24 156 258)" />
      <g fill="#a85a32" opacity=".85"><circle cx="150" cy="312" r="9" /><circle cx="196" cy="330" r="11" /><circle cx="228" cy="298" r="8" /><circle cx="172" cy="284" r="7" /><circle cx="214" cy="344" r="7" /><circle cx="246" cy="326" r="6" /></g>
      {/* kadhai handles */}
      <rect x="-30" y="278" width="62" height="24" rx="12" fill="#1c1511" /><rect x="348" y="278" width="62" height="24" rx="12" fill="#1c1511" />
      {/* Dadi's hand, from the top right, pinching haldi */}
      <path d="M430 120 C 390 130 360 160 330 196 L 318 240" fill="none" stroke="#ee8a1c" strokeWidth="64" strokeLinecap="round" />
      <path d="M430 120 C 390 130 360 160 330 196" fill="none" stroke="#a84300" strokeWidth="3" strokeDasharray="2 14" strokeLinecap="round" />
      <path d="M322 232 L 306 270" fill="none" stroke="#f3b99a" strokeWidth="38" strokeLinecap="round" />
      <path d="M308 262 C 296 268 282 270 276 262" fill="none" stroke="#f3b99a" strokeWidth="15" strokeLinecap="round" />
      <path d="M318 270 C 312 282 298 288 290 282" fill="none" stroke="#e29a7b" strokeWidth="14" strokeLinecap="round" />
      <g fill="none" stroke="#e5a11c" strokeWidth="5" strokeLinecap="round"><path d="M296 214 Q 318 224 338 214" /><path d="M298 202 Q 318 212 336 202" /></g>
      <g fill="#e5a11c">{[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={278 - i * 2 + (i % 2) * 5} cy={284 + i * 9} r={2.6 - (i % 3) * 0.4} opacity={1 - i * 0.12} />)}</g>
    </svg>
  );
}
