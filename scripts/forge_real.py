"""Forge a quest from a REAL clip's Amazon Transcribe output, on this machine. No AWS call, no network, no spend.

  python scripts/forge_real.py --transcribe-json uploads/real/transcribe.json --video uploads/MicrosoftTeams-video.mp4 --title "Dadi's gajar halwa"

Input: the raw Transcribe result JSON you download yourself from the job you already ran (Transcribe console, "Download transcript",
or the S3 object the pipeline wrote). It is private family data, so keep it under uploads/ (git-ignored).
Output: uploads/real/<name>.quest.json (a quest, schema thodasa.quest.v1) and a plain-text check of what the demo will show.

What this is: the same deterministic stages the deployed pipeline runs (lexicon, suggester, aligner, estimator, quest builder), with the
TRANSCRIPT-ONLY visual path, because no model has read the video. Every amount is therefore an AI estimate from speech and a typical
reading, and the visual source is `template`. Nothing here claims the video was understood.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Devanagari titles on a Windows console
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "pipeline"))
from thodasa import aligner, lexicon, mp4meta, nova, quest_builder, suggest, transcript as tr  # noqa: E402


def video_duration_ms(path: Path) -> int | None:
    """Clip length from the mp4's own header (first and last 2 MB are enough); None if unreadable."""
    try:
        size = path.stat().st_size
        with path.open("rb") as f:
            head = f.read(2_000_000)
            tail = None
            if size > 2_000_000:
                f.seek(max(0, size - 2_000_000)); tail = f.read()
        s = mp4meta.duration_seconds(head) or (mp4meta.duration_seconds(tail) if tail else None)
        return None if not s else int(round(s * 1000))
    except OSError:
        return None


def forge(raw: dict, quest_id: str, title: str, duration_ms: int | None) -> tuple[dict, dict]:
    doc = tr.parse_transcribe(raw, quest_id, duration_ms)
    cues = lexicon.detect_cues(doc["words"])
    doc["detectedCues"] = cues
    doc["suggestedCues"] = suggest.suggest_candidates(doc["words"], cues)
    res = {"source": "template", "events": nova.template_events(doc, cues)}
    al = aligner.align(cues, res["events"], tr.tolerance_ms(doc) / 1000)
    quest = quest_builder.build_quest(quest_id, title, doc, cues, res["events"], al, res["source"], "LIVE_UPLOAD",
                                      suggested=doc["suggestedCues"], auto_amounts=True)
    return quest, doc


def at(L: dict, visual_source: str = "template") -> tuple[float | None, str]:
    """The second the web app will show for a step, same rule as apps/web/src/engine/evidence.ts."""
    v, a, c = L.get("visualRange"), L.get("audioRange"), L.get("clip")
    if v and visual_source != "template": return round((v["startS"] + v["endS"]) / 2, 1), "seen"
    if a: return a["startS"], "spoken"
    if c: return c["startS"], "clip"
    return None, "none"


def report(quest: dict, doc: dict, video_ms: int | None) -> str:
    L = [f"Words {len(doc['words'])}, mean word confidence {sum(w['confidence'] for w in doc['words']) / max(1, len(doc['words'])):.2f}, "
         f"transcript length {doc['durationMs'] / 1000:.1f} s" + (f", video {video_ms / 1000:.1f} s" if video_ms else ", video length unknown"),
         f"Cues found {len(doc['detectedCues'])}, unlisted phrases flagged {len(doc['suggestedCues'])}, levels {len(quest['levels'])}, "
         f"amounts {len(quest['andaaz'])}, status {quest['status']}, visual source {quest['provenance']['visualSource']}", ""]
    for w in doc["warnings"]: L.append(f"WARNING: {w}")
    L.append("Steps (what the web app will show):")
    for lv in quest["levels"]:
        t, basis = at(lv, quest["provenance"]["visualSource"])
        out = "" if t is None or not video_ms or t <= video_ms / 1000 else "  <-- PAST THE END OF THE VIDEO"
        L.append(f"  {lv['n']:>2}. {lv['title'][:44]:<44} frame at {('?' if t is None else f'{t:.1f}s'):>6} ({basis}){out}")
    last = doc["words"][-1]["endMs"] if doc["words"] else 0
    if video_ms and last > video_ms + 1000:
        L.append(f"WARNING: the transcript has speech until {last / 1000:.1f} s but the video is only {video_ms / 1000:.1f} s. This is not the same clip.")
    elif video_ms and last < video_ms * 0.5:
        L.append(f"WARNING: speech ends at {last / 1000:.1f} s in a {video_ms / 1000:.1f} s video. It may be a different clip, or the end is silent.")
    L.append("Amounts (all AI estimates until Dadi taps):")
    for a in quest["andaaz"]:
        g = a.get("aiGuess") or {}
        L.append(f"  {a['id']} {a['spokenPhrase']!r:<14} {a.get('ingredient') or '?':<9} step {a['levelN']:>2}  guess {g.get('label', 'none'):<10} {g.get('confidence', '-'):<6} from {g.get('source', '-')}")
    return "\n".join(L)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--transcribe-json", required=True, type=Path)
    ap.add_argument("--video", type=Path, help="the same clip; only its length is read, to catch a wrong pairing")
    ap.add_argument("--title", default="My family's recipe")
    ap.add_argument("--quest-id", default="real-clip")
    ap.add_argument("--out", type=Path)
    a = ap.parse_args(argv)
    raw = json.loads(a.transcribe_json.read_text(encoding="utf-8"))
    vms = video_duration_ms(a.video) if a.video else None
    quest, doc = forge(raw, a.quest_id, a.title, vms)
    out = a.out or a.transcribe_json.with_name(f"{a.quest_id}.quest.json")
    out.write_text(json.dumps(quest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(report(quest, doc, vms))
    print(f"\nWrote {out}")
    tracked = "uploads" not in out.resolve().parts
    if tracked:
        print("NOTE: this is outside uploads/, which is git-ignored. It holds the family's words; do not commit it.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
