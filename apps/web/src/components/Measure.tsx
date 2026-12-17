import type { Item } from "../engine/scene";
import { Katori } from "./Katori";

/**
 * The measuring tool for a pour, drawn the way the amount is really measured: a spoon row for tbsp and tsp, a measuring cup with
 * millilitre marks for ml and L, a katori bowl, a pinch of fingers, or a palm for a handful. It fills as the player pours.
 * `hidden` is for "watch Dadi" moments: the tool is shown but not filled, so the gesture cannot give the answer away.
 */
const nice = (ml: number) => { const steps = [5, 10, 25, 50, 100, 250, 500, 1000]; return steps.find((s) => ml / s <= 5) ?? 1000; };

export function Measure({ unit, value, max, item, katoriL, hidden = false }: { unit: string; value: number; max: number; item: Item | null; katoriL: number; hidden?: boolean }) {
  const f = hidden || max <= 0 ? 0 : Math.max(0, Math.min(1, value / max));
  const col = item?.color ?? "#f4be3a", top = item?.top ?? "#fbd877";

  if (unit === "katori") {
    return (
      <figure className="m-0 text-center">
        <div className="mx-auto w-44"><Katori level={f} tint="ghee" title={`Katori, ${Math.round(f * 100)}% full`} /></div>
        <figcaption className="text-xs text-kadhai-soft">1 katori = {Math.round(katoriL * 1000)} ml. Full here is {max} katori.</figcaption>
      </figure>
    );
  }

  if (unit === "tbsp" || unit === "tsp") {
    const n = Math.max(1, Math.min(10, Math.ceil(max)));
    const w = unit === "tbsp" ? 1 : 0.7;
    return (
      <figure className="m-0 text-center">
        <svg viewBox={`0 0 ${n * 44 + 8} 80`} role="img" aria-label={`${value} ${unit} measured with spoons`} className="mx-auto block h-auto w-full max-w-[22rem]">
          {Array.from({ length: n }, (_, i) => {
            const fill = hidden ? 0 : Math.max(0, Math.min(1, value - i));
            return (
              <g key={i} transform={`translate(${8 + i * 44} 6) scale(${w})`}>
                <rect x="16" y="34" width="6" height="34" rx="3" fill="#b9895a" />
                <ellipse cx="19" cy="26" rx="17" ry="22" fill="#e9eef0" stroke="#1e2229" strokeWidth="2.5" />
                <clipPath id={`sp${unit}${i}`}><ellipse cx="19" cy="26" rx="15.5" ry="20.5" /></clipPath>
                <rect x="0" y={46 - fill * 41} width="40" height="44" fill={col} clipPath={`url(#sp${unit}${i})`} />
                <ellipse cx="19" cy={46 - fill * 41} rx="15" ry="3" fill={top} clipPath={`url(#sp${unit}${i})`} />
              </g>
            );
          })}
        </svg>
        <figcaption className="text-xs text-kadhai-soft">each spoon is one {unit === "tbsp" ? "tablespoon (15 ml)" : "teaspoon (5 ml)"}</figcaption>
      </figure>
    );
  }

  if (unit === "pinch") {
    const n = Math.max(1, Math.min(6, Math.ceil(max)));
    return (
      <figure className="m-0 text-center">
        <svg viewBox={`0 0 ${n * 52 + 8} 80`} role="img" aria-label={`${value} pinch`} className="mx-auto block h-auto w-full max-w-[22rem]">
          {Array.from({ length: n }, (_, i) => {
            const fill = hidden ? 0 : Math.max(0, Math.min(1, value - i));
            return (
              <g key={i} transform={`translate(${10 + i * 52} 6)`}>
                <path d="M6 12 q14 -10 28 0 l-4 38 q-10 8 -20 0z" fill="#d8a073" stroke="#1e2229" strokeWidth="2.5" />
                <path d="M12 52 q8 -16 16 0" fill="none" stroke="#1e2229" strokeWidth="2" />
                {Array.from({ length: Math.round(fill * 9) }, (_, k) => <circle key={k} cx={14 + (k % 3) * 6} cy={60 + Math.floor(k / 3) * 5} r="2.4" fill={col} />)}
              </g>
            );
          })}
        </svg>
        <figcaption className="text-xs text-kadhai-soft">each hand is one pinch, between thumb and two fingers</figcaption>
      </figure>
    );
  }

  if (unit === "handful") {
    const r = 12 + f * 30;
    return (
      <figure className="m-0 text-center">
        <svg viewBox="0 0 160 100" role="img" aria-label={`${value} handful`} className="mx-auto block h-auto w-44">
          <ellipse cx="80" cy="72" rx="62" ry="18" fill="#d8a073" stroke="#1e2229" strokeWidth="3" />
          <ellipse cx="80" cy={66 - r * 0.25} rx={r * 1.15} ry={r * 0.62} fill={col} />
          <ellipse cx="80" cy={62 - r * 0.45} rx={r * 0.8} ry={r * 0.22} fill={top} />
        </svg>
        <figcaption className="text-xs text-kadhai-soft">one full palm is one handful</figcaption>
      </figure>
    );
  }

  // ml, L and anything else with a volume: a measuring cup with marks.
  const capMl = unit === "L" ? max * 1000 : max;
  const step = nice(capMl);
  const marks: number[] = [];
  for (let m = step; m <= capMl + 1e-6; m += step) marks.push(m);
  const H = 120;
  return (
    <figure className="m-0 text-center">
      <svg viewBox="0 0 160 160" role="img" aria-label={`Measuring cup, ${Math.round(f * capMl)} ml`} className="mx-auto block h-auto w-40">
        <clipPath id="mcup"><path d="M44 24 H116 L108 146 Q80 152 52 146 Z" /></clipPath>
        <path d="M44 24 H116 L108 146 Q80 152 52 146 Z" fill="#fff" fillOpacity=".6" stroke="#1e2229" strokeWidth="3" />
        <g clipPath="url(#mcup)">
          <rect x="30" y={146 - f * H} width="110" height="130" fill={col} />
          <ellipse cx="80" cy={146 - f * H} rx="38" ry="4" fill={top} />
        </g>
        <path d="M116 30 h14 q10 0 10 10 v6" fill="none" stroke="#1e2229" strokeWidth="3" />
        {marks.map((m) => {
          const y = 146 - (m / capMl) * H;
          return <g key={m}><line x1="44" y1={y} x2="58" y2={y} stroke="#1e2229" strokeWidth="2" /><text x="40" y={y + 3} textAnchor="end" fontSize="9" fill="#2a2018">{m}</text></g>;
        })}
        <text x="80" y="14" textAnchor="middle" fontSize="10" fill="#2a2018">ml</text>
      </svg>
      <figcaption className="text-xs text-kadhai-soft">marks every {step} ml</figcaption>
    </figure>
  );
}
