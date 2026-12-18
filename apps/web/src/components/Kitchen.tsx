import { useId } from "react";
import type { Mood } from "../engine/feel";
import type { Item, Scene, Tool } from "../engine/scene";

/**
 * The animated kitchen. Dadi stands at the counter, the stove and pan are in front of her, the tools hang on the wall and one jar
 * per ingredient sits on the shelf. What moves is decided by the scene (the stage's words) and by what the player is doing right now.
 * Everything is plain SVG and CSS, so it is crisp at any size and needs no download. With reduced motion it holds still.
 */
export interface Live {
  /** 0..1: how much has been poured so far in this stage. */
  pour: number;
  pouring: boolean;
  /** Stir game: flame position 0..1 and whether the spoon is moving. */
  heat: number | null;
  stirring: boolean;
}
export const IDLE: Live = { pour: 0, pouring: false, heat: null, stirring: false };

const SKIN = "#c98b5b", SARI = "#a3263f", SARI2 = "#e7b53c", HAIR = "#d9d9d9", WOOD = "#b9895a", STEEL = "#aab4ba", STEEL_D = "#6f7b83";

const CSS = `
.k-flame{transform-box:fill-box;transform-origin:50% 100%;animation:k-flick .5s ease-in-out infinite alternate}
.k-flame.b{animation-duration:.37s;animation-delay:-.2s}.k-flame.c{animation-duration:.61s;animation-delay:-.4s}
@keyframes k-flick{from{transform:scale(1,.82) skewX(-3deg)}to{transform:scale(1,1.08) skewX(3deg)}}
.k-steam{animation:k-steam 2.4s ease-in infinite}.k-steam.b{animation-delay:-.8s}.k-steam.c{animation-delay:-1.6s}
@keyframes k-steam{0%{opacity:0;transform:translateY(8px)}30%{opacity:.7}100%{opacity:0;transform:translateY(-34px)}}
.k-spoon{transform-box:view-box;transform-origin:412px 168px;animation:k-stir .9s ease-in-out infinite alternate}
@keyframes k-stir{from{transform:rotate(-9deg)}to{transform:rotate(9deg)}}
.k-slow{animation-duration:2.2s}
.k-chop{transform-box:view-box;transform-origin:410px 200px;animation:k-chop .45s ease-in infinite alternate}
@keyframes k-chop{from{transform:rotate(-24deg)}to{transform:rotate(6deg)}}
.k-roll{animation:k-roll 1s ease-in-out infinite alternate}
@keyframes k-roll{from{transform:translateX(-26px)}to{transform:translateX(26px)}}
.k-shred{animation:k-fall 1s ease-in infinite}.k-shred.b{animation-delay:-.33s}.k-shred.c{animation-delay:-.66s}
@keyframes k-fall{0%{opacity:0;transform:translateY(-8px)}20%{opacity:1}100%{opacity:0;transform:translateY(34px)}}
.k-blink{animation:k-blink 4s infinite}
@keyframes k-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
.k-bob{animation:k-bob 2.6s ease-in-out infinite alternate}
@keyframes k-bob{from{transform:translateY(0)}to{transform:translateY(-3px)}}
.k-stream{stroke-dasharray:7 6;animation:k-stream .35s linear infinite}
@keyframes k-stream{to{stroke-dashoffset:-13}}
.k-twinkle{transform-box:fill-box;transform-origin:50% 50%;animation:k-twinkle 1.1s ease-in-out infinite}.k-twinkle.b{animation-delay:-.4s}.k-twinkle.c{animation-delay:-.8s}
@keyframes k-twinkle{0%,100%{opacity:.2;transform:scale(.5) rotate(0)}50%{opacity:1;transform:scale(1.15) rotate(25deg)}}
.k-headshake{transform-box:fill-box;transform-origin:50% 100%;animation:k-headshake .5s ease-in-out 2}
@keyframes k-headshake{0%,100%{transform:rotate(0)}25%{transform:rotate(-5deg)}75%{transform:rotate(5deg)}}
.k-sweat{animation:k-sweat 1.2s ease-in infinite}
@keyframes k-sweat{0%{opacity:0;transform:translateY(-4px)}30%{opacity:1}100%{opacity:0;transform:translateY(14px)}}
@media (prefers-reduced-motion:reduce){.k-twinkle,.k-headshake,.k-sweat{animation:none!important}.k-flame,.k-steam,.k-spoon,.k-chop,.k-roll,.k-shred,.k-blink,.k-bob,.k-stream{animation:none!important}.k-steam{opacity:.35}}
`;

function Wall({ tools }: { tools: Tool[] }) {
  const shown = tools.filter((t) => t !== "lid").slice(0, 5);
  return (
    <g aria-hidden="true">
      <rect x="0" y="0" width="700" height="300" fill="#f3e5c8" />
      {Array.from({ length: 7 }, (_, i) => <line key={i} x1={i * 100 + 50} y1="0" x2={i * 100 + 50} y2="300" stroke="#e8d6b0" strokeWidth="2" />)}
      {/* window */}
      <rect x="560" y="40" width="100" height="88" rx="4" fill="#cfe7f3" stroke="#6f5436" strokeWidth="5" />
      <line x1="610" y1="40" x2="610" y2="128" stroke="#6f5436" strokeWidth="4" /><line x1="560" y1="84" x2="660" y2="84" stroke="#6f5436" strokeWidth="4" />
      <path d="M575 60 q15 -8 30 0 M625 100 q15 -8 28 0" stroke="#fff" strokeWidth="3" fill="none" opacity=".8" />
      {/* tool rail */}
      <line x1="30" y1="52" x2="200" y2="52" stroke={STEEL_D} strokeWidth="4" strokeLinecap="round" />
      {shown.map((t, i) => <g key={t} transform={`translate(${46 + i * 36} 52)`}><ToolHang tool={t} /></g>)}
    </g>
  );
}

function ToolHang({ tool }: { tool: Tool }) {
  const hook = <path d="M0 0 v8" stroke={STEEL_D} strokeWidth="2" />;
  switch (tool) {
    case "karchhi": return <g>{hook}<rect x="-2" y="8" width="4" height="46" fill={WOOD} /><ellipse cx="0" cy="64" rx="9" ry="12" fill={STEEL} stroke={STEEL_D} /></g>;
    case "ladle": return <g>{hook}<rect x="-2" y="8" width="4" height="40" fill={STEEL_D} /><path d="M-11 50 h22 a11 11 0 0 1 -22 0z" fill={STEEL} stroke={STEEL_D} /></g>;
    case "knife": return <g>{hook}<rect x="-3" y="8" width="6" height="18" rx="2" fill={WOOD} /><path d="M-3 26 h6 l0 34 l-6 -4z" fill="#dfe6ea" stroke={STEEL_D} /></g>;
    case "grater": return <g>{hook}<path d="M-9 10 h18 l-3 52 h-12z" fill={STEEL} stroke={STEEL_D} />{[0, 1, 2, 3].map((i) => <circle key={i} cx={-3 + (i % 2) * 6} cy={24 + i * 9} r="1.6" fill={STEEL_D} />)}</g>;
    case "rolling-pin": return <g>{hook}<rect x="-5" y="8" width="10" height="52" rx="5" fill={WOOD} stroke="#8a6238" /></g>;
    case "tongs": return <g>{hook}<path d="M-3 8 l-5 50 M3 8 l5 50" stroke={STEEL_D} strokeWidth="3" fill="none" /></g>;
    case "mortar": return <g>{hook}<path d="M-12 24 h24 l-4 22 h-16z" fill="#8f8a84" stroke="#5a5650" /><rect x="-2" y="8" width="4" height="22" fill="#a9a49d" /></g>;
    case "strainer": return <g>{hook}<circle cx="0" cy="30" r="13" fill="none" stroke={STEEL_D} strokeWidth="3" /><path d="M-10 26 h20 M-10 32 h20 M-6 38 h12" stroke={STEEL_D} /></g>;
    case "plate": return <g>{hook}<ellipse cx="0" cy="30" rx="14" ry="12" fill={STEEL} stroke={STEEL_D} /></g>;
    default: return null;
  }
}

function Shelf({ jars, current }: { jars: Item[]; current: Item | null }) {
  const list = jars.slice(0, 7);
  return (
    <g aria-hidden="true">
      <rect x="230" y="108" width="310" height="7" rx="2" fill={WOOD} stroke="#8a6238" />
      {list.map((j, i) => {
        const x = 244 + i * 42, on = current?.key === j.key;
        return (
          <g key={j.key} transform={`translate(${x} ${on ? 64 : 68})`}><g className={on ? "k-bob" : undefined}>
            <rect x="0" y="0" width="34" height="40" rx="6" fill="#fff" fillOpacity=".55" stroke={on ? "#d9560c" : STEEL_D} strokeWidth={on ? 3 : 2} />
            <rect x="3" y="14" width="28" height="23" rx="4" fill={j.color} />
            <rect x="3" y="14" width="28" height="5" rx="2" fill={j.top} />
            <rect x="6" y="-5" width="22" height="7" rx="2" fill={STEEL} stroke={STEEL_D} />
            <text x="17" y="52" textAnchor="middle" fontSize="8.5" fontWeight={on ? 700 : 500} fill="#2a2018">{j.label.slice(0, 9)}</text>
          </g></g>
        );
      })}
    </g>
  );
}

function Dadi({ scene, mood }: { scene: Scene; mood: Mood }) {
  const a = scene.action;
  // The arm turns about the shoulder at (286,206). The hand sits 120 px out along it.
  const lifted = a === "pour" || a === "add" ? -22 : a === "serve" ? -8 : a === "wait" ? 28 : a === "stir" ? 6 : 14;
  return (
    <g>
      {/* sari and body */}
      <path d="M196 300 C196 236 214 196 252 190 C292 196 306 236 306 300 Z" fill={SARI} />
      <path d="M232 192 C248 232 262 262 270 300 L306 300 C306 250 296 214 282 196 Z" fill={SARI2} opacity=".9" />
      <path d="M214 214 C228 232 240 262 244 300" stroke={SARI2} strokeWidth="5" fill="none" opacity=".7" />
      {/* neck, head */}
      <rect x="240" y="170" width="24" height="26" rx="8" fill={SKIN} />
      <circle cx="252" cy="146" r="34" fill={SKIN} />
      {/* hair, bun, parting */}
      <path d="M218 142 C214 104 290 98 286 142 C276 124 232 122 218 142 Z" fill={HAIR} />
      <circle cx="252" cy="98" r="16" fill={HAIR} /><circle cx="252" cy="98" r="9" fill="#c4c4c4" />
      <path d="M252 112 V124" stroke="#b5b5b5" strokeWidth="2" />
      {/* face: the mouth and brows follow how the last pour went */}
      <g className="k-blink" style={{ transformBox: "fill-box", transformOrigin: "50% 50%" }}>
        <ellipse cx="238" cy="148" rx="3.6" ry="4.4" fill="#2a1a10" /><ellipse cx="266" cy="148" rx="3.6" ry="4.4" fill="#2a1a10" />
      </g>
      <circle cx="252" cy="134" r="3.2" fill="#c8102e" />
      {mood === "oops" ? <ellipse cx="252" cy="169" rx="5" ry="6.5" fill="#7a2a1a" />
        : <path d={mood === "proud" ? "M237 162 Q252 183 267 162 Z" : "M241 164 Q252 174 263 164"} stroke="#7a2a1a" strokeWidth="3" fill={mood === "proud" ? "#fff" : "none"} strokeLinecap="round" strokeLinejoin="round" />}
      {(mood === "oops" || mood === "proud") && <path d={mood === "oops" ? "M228 128 q10 -8 20 -2 M256 126 q10 -6 20 2" : "M230 130 q8 -6 16 0 M258 130 q8 -6 16 0"} stroke="#6b6b6b" strokeWidth="2.4" fill="none" strokeLinecap="round" />}
      <circle cx="231" cy="160" r="6" fill="#e0866a" opacity=".45" /><circle cx="273" cy="160" r="6" fill="#e0866a" opacity=".45" />
      {mood === "oops" && <path className="k-sweat" d="M290 124 q-5 9 0 12 q5 -3 0 -12z" fill="#7cc4ef" />}
      {mood === "proud" && [[214, 112, ""], [292, 100, "b"], [300, 150, "c"]].map(([x, y, c]) => (
        <path key={String(x)} className={`k-twinkle ${c}`} d={`M${x} ${Number(y) - 9} l2.6 6.4 6.4 2.6 -6.4 2.6 -2.6 6.4 -2.6 -6.4 -6.4 -2.6 6.4 -2.6z`} fill="#f5c518" />
      ))}
      {/* glasses */}
      <circle cx="238" cy="148" r="10" fill="none" stroke="#5a3a1a" strokeWidth="2" /><circle cx="266" cy="148" r="10" fill="none" stroke="#5a3a1a" strokeWidth="2" /><path d="M248 148 h10" stroke="#5a3a1a" strokeWidth="2" />
      {/* the arm: shoulder at (286,206), the hand holds what the stage needs */}
      <g style={{ transformOrigin: "286px 206px", transformBox: "view-box", transform: `rotate(${lifted}deg)`, transition: "transform .5s ease" }}>
        <path d="M286 206 h96" stroke={SARI} strokeWidth="24" strokeLinecap="round" />
        <path d="M352 206 h34" stroke={SKIN} strokeWidth="18" strokeLinecap="round" />
        <path d="M344 194 v24 M352 194 v24" stroke={SARI2} strokeWidth="3" />
        <circle cx="392" cy="206" r="11" fill={SKIN} />
      </g>
    </g>
  );
}

function Flame({ heat, on }: { heat: Scene["heat"]; on: boolean }) {
  if (!on || heat === "off") return <g aria-hidden="true"><circle cx="470" cy="288" r="4" fill="#5aa7d6" opacity=".8" /></g>;
  const h = heat === "low" ? 0.55 : heat === "medium" ? 0.85 : 1.15;
  const tongue = (x: number, cls: string, s: number) => (
    <g key={x} className={`k-flame ${cls}`}>
      <path d={`M${x} 292 C${x - 9} ${292 - 14 * h * s} ${x - 3} ${292 - 26 * h * s} ${x} ${292 - 38 * h * s} C${x + 3} ${292 - 26 * h * s} ${x + 9} ${292 - 14 * h * s} ${x} 292Z`} fill="#f5a311" />
      <path d={`M${x} 292 C${x - 5} ${292 - 8 * h * s} ${x - 2} ${292 - 16 * h * s} ${x} ${292 - 22 * h * s} C${x + 2} ${292 - 16 * h * s} ${x + 5} ${292 - 8 * h * s} ${x} 292Z`} fill="#4aa3e8" />
    </g>
  );
  return <g aria-hidden="true">{[430, 450, 470, 490, 510].map((x, i) => tongue(x, i % 3 === 0 ? "" : i % 3 === 1 ? "b" : "c", i === 2 ? 1.15 : 0.9))}</g>;
}

function Contents({ scene, level, clipId, live }: { scene: Scene; level: number; clipId: string; live: Live }) {
  // Layers from the bottom: each earlier ingredient, then what is being poured now.
  const layers = [...scene.pan];
  const cur = scene.ingredient;
  const base = scene.fill + (live.pour > 0 && cur ? live.pour * 0.18 : 0);
  const top = 268 - Math.min(0.95, Math.max(0.05, base)) * 48;
  void level;
  return (
    <g clipPath={`url(#${clipId})`}>
      {layers.length === 0 && live.pour === 0 ? null : (
        <>
          <rect x="380" y={top} width="180" height="80" fill={layers[layers.length - 1]?.color ?? cur?.color ?? "#ddd"} />
          {layers.length > 1 && <rect x="380" y={top + 14} width="180" height="80" fill={layers[0].color} opacity=".7" />}
          {live.pour > 0 && cur && <rect x="380" y={Math.min(top + 6, 262)} width="180" height="80" fill={cur.color} opacity=".95" />}
          <ellipse cx="470" cy={top} rx="86" ry="7" fill={(live.pour > 0 && cur ? cur : layers[layers.length - 1])?.top ?? "#fff"} />
          {layers.some((l) => l.form !== "liquid") && [0, 1, 2, 3, 4, 5, 6].map((i) => <circle key={i} cx={410 + i * 22} cy={top + 3 + (i % 2) * 3} r="3.4" fill={layers.find((l) => l.form !== "liquid")?.top} opacity=".85" />)}
        </>
      )}
    </g>
  );
}

function Vessel({ scene, live }: { scene: Scene; live: Live }) {
  const id = useId().replace(/:/g, "");
  const v = scene.vessel;
  if (v === "board") {
    return (
      <g>
        <rect x="380" y="276" width="180" height="20" rx="6" fill="#d9b27a" stroke="#8a6238" strokeWidth="2" />
        {scene.action === "grate" ? <Grating scene={scene} /> : scene.action === "roll" ? <Rolling /> : <Chopping scene={scene} />}
      </g>
    );
  }
  if (v === "bowl") {
    return (
      <g>
        <path d="M392 236 Q394 296 470 298 Q546 296 548 236 Z" fill="#e9eef0" stroke="#1e2229" strokeWidth="3" />
        <ellipse cx="470" cy="236" rx="78" ry="10" fill={scene.ingredient?.top ?? "#f3e8c8"} stroke="#1e2229" strokeWidth="3" />
        <ellipse cx="470" cy="238" rx="64" ry="6" fill={scene.ingredient?.color ?? "#ecd9a8"} opacity=".9" />
      </g>
    );
  }
  const tawa = v === "tawa", cooker = v === "cooker", pot = v === "pot";
  return (
    <g>
      {/* stove */}
      <rect x="372" y="292" width="196" height="12" rx="3" fill="#2f3438" />
      <rect x="400" y="286" width="140" height="8" rx="2" fill="#454c52" />
      {[420, 520].map((x) => <rect key={x} x={x} y="280" width="8" height="8" fill="#454c52" />)}
      <Flame heat={scene.heat} on />
      {/* the vessel */}
      {tawa ? (
        <g>
          <ellipse cx="470" cy="268" rx="96" ry="12" fill="#3a3f44" stroke="#1e2229" strokeWidth="3" />
          <ellipse cx="470" cy="264" rx="90" ry="9" fill="#50565c" />
          <rect x="560" y="260" width="46" height="8" rx="4" fill="#1e2229" />
        </g>
      ) : (
        <g>
          <clipPath id={id}><path d={cooker ? "M410 268 L410 214 H530 L530 268 Z" : pot ? "M416 268 L416 212 H524 L524 268 Q470 280 416 268Z" : "M388 226 Q392 276 470 280 Q548 276 552 226 Z"} /></clipPath>
          <path d={cooker ? "M406 270 L406 210 H534 L534 270 Z" : pot ? "M412 270 L412 208 H528 L528 270 Q470 282 412 270Z" : "M382 224 Q386 282 470 286 Q554 282 558 224 Z"} fill="#7b8790" stroke="#1e2229" strokeWidth="3" />
          <ellipse cx="470" cy={cooker ? 210 : pot ? 208 : 224} rx={cooker ? 64 : pot ? 58 : 88} ry="10" fill="#3a4147" stroke="#1e2229" strokeWidth="3" />
          <Contents scene={scene} level={0} clipId={id} live={live} />
          {/* handles */}
          {v === "kadhai" && <><path d="M382 230 q-22 4 -22 14" stroke="#1e2229" strokeWidth="6" fill="none" strokeLinecap="round" /><path d="M558 230 q22 4 22 14" stroke="#1e2229" strokeWidth="6" fill="none" strokeLinecap="round" /></>}
          {cooker && <><rect x="404" y="200" width="132" height="14" rx="5" fill="#9aa5ad" stroke="#1e2229" strokeWidth="3" /><rect x="456" y="186" width="28" height="14" rx="4" fill="#1e2229" /></>}
          {pot && <><path d="M412 224 q-16 2 -16 10" stroke="#1e2229" strokeWidth="5" fill="none" strokeLinecap="round" /><path d="M528 224 q16 2 16 10" stroke="#1e2229" strokeWidth="5" fill="none" strokeLinecap="round" /></>}
        </g>
      )}
      {scene.lid && !tawa && (
        <g><path d="M396 214 Q470 168 544 214 Z" fill="#aab4ba" stroke="#1e2229" strokeWidth="3" /><circle cx="470" cy="180" r="7" fill="#1e2229" /></g>
      )}
      {scene.heat !== "off" && [452, 470, 488].map((x, i) => <path key={x} className={`k-steam ${i === 1 ? "b" : i === 2 ? "c" : ""}`} d={`M${x} 200 q-8 -12 0 -22 q8 -10 0 -22`} stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" opacity="0" />)}
    </g>
  );
}

function Chopping({ scene }: { scene: Scene }) {
  const col = scene.ingredient?.color ?? "#ee6a12";
  return (
    <g>
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={410 + i * 18} y={262 + (i % 2) * 4} width="14" height="12" rx="3" fill={col} />)}
      <g className="k-chop"><rect x="404" y="206" width="8" height="34" rx="3" fill={WOOD} /><path d="M404 240 h60 l-6 18 h-54z" fill="#e5ebee" stroke={STEEL_D} strokeWidth="2" /></g>
    </g>
  );
}
function Grating({ scene }: { scene: Scene }) {
  const col = scene.ingredient?.color ?? "#ee6a12";
  return (
    <g>
      <path d="M440 214 h46 l10 62 h-66z" fill={STEEL} stroke={STEEL_D} strokeWidth="2" />
      {[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={450 + (i % 3) * 14} cy={226 + Math.floor(i / 3) * 16} r="2.2" fill={STEEL_D} />)}
      <rect x="410" y="226" width="24" height="12" rx="6" fill={col} transform="rotate(-24 422 232)" />
      {[0, 1, 2].map((i) => <path key={i} className={`k-shred ${i === 1 ? "b" : i === 2 ? "c" : ""}`} d={`M${456 + i * 14} 262 q4 8 0 16`} stroke={col} strokeWidth="4" strokeLinecap="round" fill="none" opacity="0" />)}
      {[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={`p${i}`} d={`M${424 + i * 12} 274 q4 -6 8 0`} stroke={col} strokeWidth="4" strokeLinecap="round" fill="none" />)}
    </g>
  );
}
function Rolling() {
  return (
    <g>
      <ellipse cx="470" cy="270" rx="56" ry="8" fill="#f4e6c0" stroke="#c9b27a" />
      <g className="k-roll"><rect x="430" y="250" width="80" height="14" rx="7" fill={WOOD} stroke="#8a6238" strokeWidth="2" /></g>
    </g>
  );
}

/** The thing in Dadi's hand and what it is doing. */
function Held({ scene, live }: { scene: Scene; live: Live }) {
  const a = scene.action, cur = scene.ingredient;
  if (a === "pour" || a === "add") {
    // A jar tipped over the pan. It tilts while the player pours and stays upright when idle.
    const tilt = live.pouring ? -62 : -12;
    return (
      <g>
        <g style={{ transformOrigin: "392px 206px", transformBox: "view-box", transform: `rotate(${tilt}deg)`, transition: "transform .35s ease" }}>
          <rect x="378" y="170" width="38" height="44" rx="7" fill="#fff" fillOpacity=".7" stroke={STEEL_D} strokeWidth="2.5" />
          <rect x="381" y="188" width="32" height="23" rx="4" fill={cur?.color ?? "#f4be3a"} />
          <rect x="382" y="162" width="26" height="9" rx="3" fill={STEEL} stroke={STEEL_D} />
        </g>
        {live.pouring && <line className="k-stream" x1="436" y1="206" x2="456" y2="236" stroke={cur?.color ?? "#f4be3a"} strokeWidth="7" strokeLinecap="round" />}
      </g>
    );
  }
  if (a === "stir" || a === "wait") {
    const moving = a === "stir" && (live.stirring || live.heat === null);
    return (
      <g className={moving ? `k-spoon${live.heat === null ? " k-slow" : ""}` : undefined}>
        <line x1="408" y1="170" x2="452" y2="252" stroke={WOOD} strokeWidth="7" strokeLinecap="round" />
        <ellipse cx="454" cy="256" rx="10" ry="6" fill={STEEL} stroke={STEEL_D} strokeWidth="2" transform="rotate(30 454 256)" />
      </g>
    );
  }
  if (a === "serve") return <g><ellipse cx="420" cy="208" rx="30" ry="8" fill={STEEL} stroke={STEEL_D} strokeWidth="2" /><ellipse cx="420" cy="204" rx="20" ry="5" fill={scene.pan[scene.pan.length - 1]?.color ?? "#ee6a12"} /></g>;
  if (a === "mix" || a === "grind") return <g className="k-spoon k-slow"><line x1="408" y1="176" x2="462" y2="246" stroke={WOOD} strokeWidth="7" strokeLinecap="round" /></g>;
  return null;
}

function Counter() {
  return (
    <g aria-hidden="true">
      <rect x="0" y="300" width="700" height="120" fill={WOOD} />
      <rect x="0" y="300" width="700" height="10" fill="#8a6238" />
      <rect x="0" y="310" width="700" height="110" fill="#a87b4f" />
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={i * 120 + 10} y="326" width="104" height="80" rx="4" fill="#b98a5b" stroke="#8a6238" />)}
    </g>
  );
}

export function Kitchen({ scene, live = IDLE, jars, tools, label, mood = "idle" }: { scene: Scene; live?: Live; jars: Item[]; tools: Tool[]; label: string; mood?: Mood }) {
  return (
    <svg viewBox="0 0 700 420" role="img" aria-label={label} className="mx-auto block h-auto w-full rounded-xl border-2 border-kadhai bg-paper" style={{ maxWidth: "min(100%, calc(58vh * 700 / 420))" }}>
      <title>{label}</title>
      <style>{CSS}</style>
      <Wall tools={tools} />
      <Shelf jars={jars} current={scene.ingredient} />
      <Counter />
      <Vessel scene={scene} live={live} />
      <Dadi scene={scene} mood={mood} />
      <Held scene={scene} live={live} />
      {/* knob on the counter front shows the flame */}
      <g aria-hidden="true">
        <circle cx="360" cy="338" r="18" fill="#2f3438" stroke="#1e2229" strokeWidth="3" />
        <line x1="360" y1="338" x2="360" y2="324" stroke="#f5a311" strokeWidth="4" strokeLinecap="round"
          style={{ transformOrigin: "360px 338px", transformBox: "view-box", transform: `rotate(${(live.heat !== null ? live.heat : scene.heat === "off" ? 0 : scene.heat === "low" ? 0.25 : scene.heat === "medium" ? 0.5 : 0.85) * 270 - 135}deg)`, transition: "transform .3s" }} />
        <text x="360" y="372" textAnchor="middle" fontSize="11" fill="#fff">flame: {scene.heat === "off" ? "off" : live.heat !== null ? `${Math.round(live.heat * 100)}%` : scene.heat}</text>
      </g>
    </svg>
  );
}
