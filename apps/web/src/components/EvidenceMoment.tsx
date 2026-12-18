import { useEffect, useRef, useState } from "react";
import type { Level, Range } from "../data/types";
import { BASIS_TEXT, evidenceAt, insideClip, listenWindow } from "../engine/evidence";
import { setLocalClip, useLocalClip } from "../lib/localClip";
import { ClipSlot } from "./ClipSlot";

const t = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

/**
 * A still from the family's own video at the second this step was timed, and a button that plays her voice there.
 * Runs entirely in the browser. If the quest is a scripted sample, the times are not from this video, and it says so.
 */
export function EvidenceMoment({ L, scripted, visualSource, label }: { L: Pick<Level, "n" | "audioRange" | "visualRange" | "clip">; scripted: boolean; visualSource: "nova" | "template" | "manual"; label?: string }) {
  const clip = useLocalClip();
  const ev = evidenceAt(L, visualSource);
  const video = useRef<HTMLVideoElement>(null);
  const stopAt = useRef<number | null>(null);
  const [dur, setDur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => { setDur(0); setPlaying(false); }, [clip?.url]);
  useEffect(() => {
    const v = video.current;
    if (v && ev && dur > 0 && insideClip(ev.at, dur) && !playing) v.currentTime = ev.at;
  }, [ev?.at, dur, playing]);

  const pick = (
    <label className="btn btn-ghost !min-h-10 mt-2 cursor-pointer">
      {clip ? "Use a different video" : "Show my video here"}
      <input type="file" accept="video/*" className="sr-only"
        onChange={(e) => { const f = e.target.files?.[0]; if (f && !setLocalClip(f)) setNote("That is not a video file."); else setNote(""); e.target.value = ""; }} />
    </label>
  );

  if (!clip || !ev) {
    return (
      <div>
        <ClipSlot range={L.clip} label={label ?? `Step ${L.n} clip`} />
        {ev ? <p className="mt-1 text-sm text-kadhai-soft">Pick the video on this device to see the frame at {t(ev.at)} and hear her at that moment. Nothing is uploaded; it stays in this tab.</p> : null}
        {ev ? pick : null}
        {note ? <p role="alert" className="mt-1 text-sm font-semibold text-halwa">{note}</p> : null}
      </div>
    );
  }

  const inside = dur > 0 && insideClip(ev.at, dur);
  const listen: Range | null = L.audioRange && dur > 0 ? listenWindow(L.audioRange, dur) : null;
  const play = () => {
    const v = video.current; if (!v || !listen) return;
    v.muted = false; v.currentTime = listen.startS; stopAt.current = listen.endS; setPlaying(true); void v.play().catch(() => setPlaying(false));
  };
  const stop = () => { video.current?.pause(); stopAt.current = null; setPlaying(false); };

  return (
    <figure className="m-0">
      <div className="relative aspect-video w-full overflow-hidden rounded-[10px] border-[3px] border-kadhai bg-kadhai">
        <video ref={video} src={clip.url} preload="auto" playsInline muted={!playing} className="h-full w-full object-cover"
          onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
          onTimeUpdate={(e) => { if (stopAt.current !== null && e.currentTarget.currentTime >= stopAt.current) stop(); }}
          onEnded={stop} aria-label={`Frame from your video for step ${L.n}`} />
        <span className="absolute left-2 top-2 chip bg-paper text-kadhai">your video, {t(ev.at)}</span>
        {!inside && dur > 0 ? <span className="absolute inset-0 grid place-items-center bg-kadhai/80 p-3 text-center text-sm font-semibold text-kohra">This step is timed at {t(ev.at)}, past the end of this {t(dur)} video. Wrong video for this quest?</span> : null}
      </div>
      <figcaption className="mt-1 text-sm text-kadhai-soft">
        Frame at {t(ev.at)}: {ev.basis === "seen" && visualSource === "manual" ? "where the sample script placed it" : BASIS_TEXT[ev.basis]}.
        {scripted ? <strong className="text-halwa"> This quest is a scripted sample, so these times are not from your video and the frame may not match.</strong> : null}
      </figcaption>
      <div className="flex flex-wrap items-center gap-2">
        {listen && inside ? (playing
          ? <button className="btn btn-kadhai !min-h-10 mt-2" onClick={stop}>Stop</button>
          : <button className="btn btn-gajar !min-h-10 mt-2" onClick={play}>Hear her say it ({t(L.audioRange!.startS)} to {t(L.audioRange!.endS)})</button>) : null}
        {pick}
      </div>
      {note ? <p role="alert" className="mt-1 text-sm font-semibold text-halwa">{note}</p> : null}
    </figure>
  );
}
