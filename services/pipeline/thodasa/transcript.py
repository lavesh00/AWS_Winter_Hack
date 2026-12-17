"""transcript.v1: the one shape every transcription backend must produce.

parse_transcribe() turns an Amazon Transcribe batch result into transcript.v1 with real
word timestamps. Segment-only backends go through interpolate_words(). Nothing here ever
substitutes 0 for a missing time: a word without a time is dropped and a warning is logged.
"""
from __future__ import annotations

import re
import unicodedata

from .translit import roman_display, skeleton

SCHEMA = "thodasa.transcript.v1"
ALT_CONFIDENCE_THRESHOLD = 0.75
DURATION_TOLERANCE_MS = 500
ARABIC_RE = re.compile(r"[؀-ۿ]")


class TranscriptError(ValueError):
    """The transcript failed validation. The caller routes to the next backend."""


def _ms(value: str | float) -> int:
    return int(round(float(value) * 1000))


def parse_transcribe(raw: dict, video_id: str, duration_ms: int | None = None,
                     vocab_name: str | None = None) -> dict:
    results = raw.get("results") or {}
    items = results.get("items") or []
    warnings: list[str] = []
    words: list[dict] = []
    skipped = 0
    for item in items:
        alts = item.get("alternatives") or []
        if not alts:
            continue
        if item.get("type") == "punctuation":
            if words:
                words[-1]["text"] += unicodedata.normalize("NFC", alts[0].get("content", ""))
            continue
        if "start_time" not in item or "end_time" not in item:
            skipped += 1
            continue
        primary = alts[0]
        chosen, used_alt = primary, False
        conf = float(primary.get("confidence", 0) or 0)
        if conf < ALT_CONFIDENCE_THRESHOLD and len(alts) > 1:
            alt_conf = float(alts[1].get("confidence", 0) or 0)
            # decision D-006: only prefer the alternative if it is actually more confident
            if alt_conf > conf:
                chosen, used_alt, conf = alts[1], True, alt_conf
        text = unicodedata.normalize("NFC", chosen.get("content", ""))
        words.append({
            "i": len(words), "text": text, "norm": skeleton(text), "roman": roman_display(text),
            "startMs": _ms(item["start_time"]), "endMs": _ms(item["end_time"]),
            "confidence": conf, "usedAlternative": used_alt,
        })
    if skipped:
        warnings.append(f"{skipped} word(s) had no timestamp and were dropped")
    for k, w in enumerate(words):
        w["i"] = k

    text = " ".join(w["text"] for w in words)
    if text and len(ARABIC_RE.findall(text)) / max(len(text), 1) > 0.2:
        warnings.append("more than 20% Arabic script; re-run with temperature 0")

    segments = []
    for seg in results.get("audio_segments") or []:
        if "start_time" in seg and "end_time" in seg:
            segments.append({"startMs": _ms(seg["start_time"]), "endMs": _ms(seg["end_time"]),
                             "text": unicodedata.normalize("NFC", seg.get("transcript", ""))})
    if not segments and words:
        segments = group_by_pauses(words)

    dur = duration_ms if duration_ms is not None else (words[-1]["endMs"] if words else 0)
    doc = {
        "schema": SCHEMA, "videoId": video_id, "backend": "transcribe",
        "language": results.get("language_code", "hi-IN"), "timing_granularity": "word",
        "durationMs": dur, "text": text, "words": words, "segments": segments,
        "detectedCues": [], "cost": {"estimateUsd": round(dur / 1000 * 0.0001, 4), "billedSeconds": dur // 1000},
        "warnings": warnings, "vocabulary": vocab_name,
    }
    validate_transcript(doc)
    return doc


def group_by_pauses(words: list[dict], gap_ms: int = 700) -> list[dict]:
    segs, cur = [], []
    for w in words:
        if cur and w["startMs"] - cur[-1]["endMs"] > gap_ms:
            segs.append(cur)
            cur = []
        cur.append(w)
    if cur:
        segs.append(cur)
    return [{"startMs": s[0]["startMs"], "endMs": s[-1]["endMs"], "text": " ".join(w["text"] for w in s)} for s in segs]


def interpolate_words(segments: list[dict], video_id: str, backend: str, duration_ms: int,
                      granularity: str = "segment") -> dict:
    """Segment-only backends: spread words over each segment by character weight."""
    words: list[dict] = []
    for seg in segments:
        toks = seg["text"].split()
        if not toks:
            continue
        weights = [max(len(t), 1) for t in toks]
        total, span, t0 = sum(weights), seg["endMs"] - seg["startMs"], seg["startMs"]
        acc = 0
        for tok, wt in zip(toks, weights):
            s = t0 + int(span * acc / total)
            acc += wt
            e = t0 + int(span * acc / total)
            words.append({"i": len(words), "text": tok, "norm": skeleton(tok), "roman": roman_display(tok),
                          "startMs": s, "endMs": e, "confidence": None})
    doc = {
        "schema": SCHEMA, "videoId": video_id, "backend": backend, "language": "hi-IN",
        "timing_granularity": granularity, "durationMs": duration_ms,
        "text": " ".join(w["text"] for w in words), "words": words, "segments": segments,
        "detectedCues": [], "cost": {"estimateUsd": 0.0, "billedSeconds": 0},
        "warnings": ["word times interpolated; aligner tolerance widened to +/-1.5 s"],
    }
    validate_transcript(doc)
    return doc


def validate_transcript(doc: dict) -> None:
    if doc.get("schema") != SCHEMA:
        raise TranscriptError("wrong schema")
    dur = doc.get("durationMs", 0)
    prev_start = -1
    for w in doc.get("words", []):
        s, e = w["startMs"], w["endMs"]
        if s < 0 or e < 0:
            raise TranscriptError(f"negative time at word {w['i']}")
        if e < s:
            raise TranscriptError(f"reversed time at word {w['i']}")
        if dur and e > dur + DURATION_TOLERANCE_MS:
            raise TranscriptError(f"word {w['i']} ends after media duration")
        if s < prev_start:
            raise TranscriptError(f"non-monotonic start at word {w['i']}")
        prev_start = s


def tolerance_ms(doc: dict) -> int:
    """Aligner tolerance widens when word times are estimates."""
    return 1500 if doc.get("timing_granularity") != "word" else 0
