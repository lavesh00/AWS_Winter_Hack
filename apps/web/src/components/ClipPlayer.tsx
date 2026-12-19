import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import type { Range } from "../data/types";
import { LIVE } from "../live/config";
import { clipUrl } from "../store/actions";
import { ClipSlot } from "./ClipSlot";

type Phase = "loading" | "ready" | "gone";

/** The judge sandbox plays the team's own test clip, a file shipped with the site. A signed-in family plays its own upload instead. */
const SAMPLE_CLIP = `${import.meta.env.BASE_URL}demo/halwa.mp4`;

/** One private link per recipe, shared by every player on the screen. */
function useClip(): { phase: Phase; url: string | null; why: string } {
  const [state, set] = useState<{ phase: Phase; url: string | null; why: string }>(LIVE ? { phase: "loading", url: null, why: "" } : { phase: "ready", url: SAMPLE_CLIP, why: "" });
  useEffect(() => {
    if (!LIVE) return;
    let live = true;
    clipUrl().then((url) => { if (live) set({ phase: "ready", url, why: "" }); })
      .catch((e) => { if (live) set({ phase: "gone", url: null, why: e instanceof Error ? e.message : "The video is not available." }); });
    return () => { live = false; };
  }, []);
  return state;
}

const pad = 0.4;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Dadi's own video, cut to this step. It loops just the seconds where the step happens, muted at first (tap the speaker to hear her),
 * and a slow-motion button for studying the gesture. Raw clips are deleted after 7 days; then this says so instead of showing nothing.
 */
export function ClipPlayer({ range, label = "Dadi's hands", className = "", big = false }: { range: Range | null; label?: string; className?: string; big?: boolean }) {
  const clip = useClip();
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const calm = useReducedMotion();
  const [seen, setSeen] = useState(false); // on screen right now: plays only then
  const [load, setLoad] = useState(false); // has been on screen once: from then on the file stays loaded, so scrolling back is instant
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [slow, setSlow] = useState(false);
  const [broken, setBroken] = useState(false);
  const start = range ? Math.max(0, range.startS - pad) : 0;
  const end = range ? range.endS + pad : null;

  // Only the players on screen load and play, so a long recipe does not start seven downloads at once.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") { setSeen(true); setLoad(true); return; }
    const io = new IntersectionObserver(([e]) => { setSeen(e.isIntersecting); if (e.isIntersecting) setLoad(true); }, { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.muted = muted; // React does not reliably set the muted attribute before load, and a browser only autoplays a video that is muted
    if (seen && !calm) void v.play().catch(() => setPlaying(false)); else v.pause();
  }, [seen, load, calm, muted, clip.url]);
  useEffect(() => { if (video.current) video.current.playbackRate = slow ? 0.5 : 1; }, [slow, clip.url]);

  // One outer box that never changes, so the on-screen check keeps watching the same element while the player switches state.
  if (clip.phase !== "ready" || broken) {
    const why = broken ? "This video can no longer be played. Raw clips are deleted after 7 days." : clip.why;
    return (
      <div ref={box} className={className}>
        {clip.phase === "loading" ? <div className="aspect-video w-full animate-pulse rounded-[10px] border-2 border-kadhai/40 bg-kohra-deep/60" role="status" aria-label="Loading the video" /> : <ClipSlot range={range} label={label} note={why} />}
      </div>
    );
  }

  return (
    <div ref={box} className={className}>
    <figure className="m-0">
      <div className="relative aspect-video w-full overflow-hidden rounded-[10px] border-2 border-kadhai bg-black">
        <video
          ref={video} src={load ? clip.url ?? undefined : undefined} muted={muted} playsInline preload="metadata" aria-label={`${label}, video`}
          className="h-full w-full object-cover"
          onLoadedMetadata={(e) => { const v = e.currentTarget; v.currentTime = start; if (seen && !calm) void v.play().catch(() => setPlaying(false)); }}
          onTimeUpdate={(e) => { const v = e.currentTarget; if (end !== null && v.currentTime >= end) v.currentTime = start; }}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setBroken(true)}
        />
        <button type="button" onClick={() => { const v = video.current; if (!v) return; if (v.paused) { if (end !== null && (v.currentTime < start || v.currentTime >= end)) v.currentTime = start; void v.play(); } else v.pause(); }}
          className="absolute inset-0 grid place-items-center bg-transparent" aria-label={playing ? "Pause the video" : "Play the video"}>
          {!playing && <span className="grid h-14 w-14 place-items-center rounded-full bg-paper/90 text-2xl text-kadhai shadow-lg" aria-hidden="true">{"\u25B6"}</span>}
        </button>
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/70 to-transparent p-2 text-xs text-white">
          {range && <span className="chip bg-paper/90 text-kadhai tabular-nums">{mmss(range.startS)}{"\u2013"}{mmss(range.endS)}</span>}
          <span className="ml-auto flex gap-1">
            <button type="button" className="rounded-full bg-paper/90 px-2.5 py-1 font-semibold text-kadhai" aria-pressed={!muted} onClick={() => setMuted((m) => !m)}>{muted ? "Sound off" : "Sound on"}</button>
            <button type="button" className="rounded-full bg-paper/90 px-2.5 py-1 font-semibold text-kadhai" aria-pressed={slow} onClick={() => setSlow((x) => !x)}>{slow ? "Slow" : "Normal"}</button>
          </span>
        </div>
      </div>
      {!big && <figcaption className="mt-1 text-sm text-kadhai-soft">{label}. {LIVE ? "This is Dadi\u2019s own video, cut to this step." : "This is the team\u2019s test clip, cut to this step by hand."}</figcaption>}
    </figure>
    </div>
  );
}
