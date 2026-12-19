import type { ReactNode } from "react";

/** A turmeric stain: an organic blob multiplied into the paper. Decorative, so it is hidden from assistive tech. */
export function Stain({ className = "", tone = "haldi", seed = 0 }: { className?: string; tone?: "haldi" | "mirch" | "mitti"; seed?: 0 | 1 | 2 }) {
  const d = [
    "M62 8C96 0 140 14 158 48c14 28 2 60-22 80-24 20-64 26-92 8C14 118-4 84 4 52 12 30 36 14 62 8Z",
    "M80 4c40-8 84 18 92 58 8 36-12 72-50 84-36 12-84 4-106-30C-6 84 4 36 40 16c12-6 26-10 40-12Z",
    "M40 22C70-2 124 0 150 30c22 26 14 66-12 88-28 24-74 30-104 8C4 104-8 62 8 40c8-10 18-14 32-18Z",
  ][seed];
  const fill = { haldi: "#e5a11c", mirch: "#b5341d", mitti: "#a85a32" }[tone];
  return (
    <svg aria-hidden="true" viewBox="0 0 176 150" className={`pointer-events-none absolute mix-blend-multiply ${className}`}>
      <path d={d} fill={fill} opacity=".22" />
      <path d={d} fill="none" stroke={fill} strokeWidth="2" opacity=".35" transform="translate(4 3) scale(.97)" />
    </svg>
  );
}

/** The ring a hot chai leaves on paper. */
export function ChaiRing({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 120 120" className={`pointer-events-none absolute mix-blend-multiply ${className}`}>
      <path d="M60 8C90 6 114 30 112 60c-2 32-26 54-56 52C28 110 6 88 8 58 10 30 32 10 60 8Z" fill="none" stroke="#a85a32" strokeWidth="5" opacity=".28" strokeLinecap="round" strokeDasharray="300 22" />
      <path d="M60 16C86 14 106 34 104 60c-2 28-22 46-48 44" fill="none" stroke="#a85a32" strokeWidth="2" opacity=".2" strokeLinecap="round" />
    </svg>
  );
}

/** A pencil circle that draws itself around its children. */
export function PencilCircle({ children, className = "", color = "#b5341d" }: { children: ReactNode; className?: string; color?: string }) {
  return (
    <span className={`relative inline-block px-[.35em] ${className}`}>
      {children}
      <svg aria-hidden="true" viewBox="0 0 120 50" preserveAspectRatio="none" className="pointer-events-none absolute -inset-x-1 -inset-y-1.5 h-[calc(100%+12px)] w-[calc(100%+8px)] overflow-visible">
        <path className="pencil" pathLength={1} d="M8 28C6 12 36 4 66 5c34 1 56 9 52 22-4 14-34 20-66 18C26 44 2 40 7 24c3-9 20-16 44-18" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** A wobbly hand-drawn underline. */
export function Scribble({ className = "", color = "#e5a11c", delay = 0.9 }: { className?: string; color?: string; delay?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 300 18" preserveAspectRatio="none" className={`pointer-events-none absolute left-0 h-[0.22em] w-full overflow-visible ${className}`}>
      <path className="pencil" pathLength={1} style={{ animationDelay: `${delay}s`, animationDuration: ".9s" }} d="M3 11C50 2 90 16 150 8s100-4 147 2" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

const FLAG = ["#e0307c", "#ffb300", "#0b6f7a", "#ff8a1f", "#3e9b4f", "#d3202f"];
/** Paper bunting strung across the top of a scene, swaying. Decorative: it says "a celebration", nothing else. */
export function Bunting({ className = "", flags = 26 }: { className?: string; flags?: number }) {
  const W = 1200, seg = 3;
  const items = Array.from({ length: flags }, (_, i) => {
    const x = ((i + 0.5) * W) / flags, t = ((x % (W / seg)) / (W / seg));
    const y = 6 + Math.sin(Math.PI * t) * 20;
    return { x, y, c: FLAG[i % FLAG.length], i };
  });
  const string = Array.from({ length: seg }, (_, k) => `M${(k * W) / seg} 6 Q ${((k + 0.5) * W) / seg} 46 ${((k + 1) * W) / seg} 6`).join(" ");
  return (
    <svg aria-hidden="true" viewBox="0 0 1200 78" preserveAspectRatio="none" className={`pointer-events-none block w-full ${className}`}>
      <path d={string} fill="none" stroke="#22112f" strokeWidth="2.4" />
      {items.map((f) => (
        <g key={f.i} className="flag" style={{ animationDelay: `${(f.i % 7) * -0.5}s` }}>
          <path d={`M${f.x - 17} ${f.y} H${f.x + 17} L${f.x} ${f.y + 40} Z`} fill={f.c} stroke="#22112f" strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx={f.x} cy={f.y + 12} r="4" fill="#fff3dc" opacity=".85" />
        </g>
      ))}
    </svg>
  );
}
