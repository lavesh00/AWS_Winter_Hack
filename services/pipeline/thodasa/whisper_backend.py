"""Whisper backend: the transcript source when Amazon Transcribe is not available (D-061).

Turns Whisper's segments and word times into transcript.v1, the same shape parse_transcribe() produces,
so the lexicon, suggester, aligner and quest builder run unchanged.

Pure code first: to_transcript() has no dependency and is fully unit-tested with fake segments.
transcribe_file() imports faster-whisper lazily (a top-level import would break every Lambda that does not
ship it: see test_packaging.py) and has never been run against real footage or on AWS.

Honest limits, kept in the output so the app can show them:
  * Whisper word times are estimates from the decoder, less exact than a recogniser's. They are marked
    in `warnings`; the accuracy on Hindi kitchen speech is unmeasured (needs hand-labelled clips, S8).
  * There is no custom vocabulary. An initial prompt of the same kitchen words nudges the decoder; it is a
    hint, not a guarantee.
"""
from __future__ import annotations

import unicodedata

from . import transcript as tr
from .translit import roman_display, skeleton
from .vocab import SEED

BACKEND = "whisper"
DEFAULT_MODEL = "small"
LANGUAGE = "hi-IN"

WORD_TIME_WARNING = ("Whisper word times are decoder estimates, not a recogniser's; "
                     "accuracy on Hindi kitchen speech is unmeasured")


def initial_prompt() -> str:
    """The kitchen vocabulary as plain words, so the decoder expects them. A hint only."""
    return " ".join(phrase.replace("-", " ") for phrase, _ in SEED)


def _ms(seconds: float) -> int:
    return int(round(float(seconds) * 1000))


def to_transcript(segments: list[dict], video_id: str, duration_ms: int, model: str = DEFAULT_MODEL) -> dict:
    """segments: [{start, end, text, words: [{word, start, end, probability}]}] in seconds.

    Repairs what Whisper is known to do (a word starting a hair before the last one, or running past
    the clip) and drops a word that has no time. It never invents a time and never uses 0 for a missing one.
    """
    words: list[dict] = []
    warnings = [WORD_TIME_WARNING]
    dropped = clamped = 0
    prev_start = 0
    for seg in segments:
        for w in seg.get("words") or []:
            text = unicodedata.normalize("NFC", str(w.get("word", "")).strip())
            if not text:
                continue
            if w.get("start") is None or w.get("end") is None:
                dropped += 1
                continue
            s, e = _ms(w["start"]), _ms(w["end"])
            fixed = False
            if s < prev_start:            # overlapping words: keep the order, never go backwards
                s, fixed = prev_start, True
            if duration_ms and s > duration_ms:
                dropped += 1              # starts after the clip ends: not a real word
                continue
            if duration_ms and e > duration_ms:
                e, fixed = duration_ms, True
            if e < s:
                e, fixed = s, True
            clamped += fixed
            prev_start = s
            prob = w.get("probability")
            words.append({
                "i": len(words), "text": text, "norm": skeleton(text), "roman": roman_display(text),
                "startMs": s, "endMs": e,
                "confidence": None if prob is None else round(float(prob), 3), "usedAlternative": False,
            })
    if dropped:
        warnings.append(f"{dropped} word(s) had no usable time and were dropped")
    if clamped:
        warnings.append(f"{clamped} word time(s) were adjusted to stay in order and inside the clip")

    segs = []
    for seg in segments:
        t = unicodedata.normalize("NFC", str(seg.get("text", "")).strip())
        if t and seg.get("start") is not None and seg.get("end") is not None:
            segs.append({"startMs": _ms(seg["start"]), "endMs": min(_ms(seg["end"]), duration_ms or _ms(seg["end"])), "text": t})
    if not segs and words:
        segs = tr.group_by_pauses(words)

    doc = {
        "schema": tr.SCHEMA, "videoId": video_id, "backend": BACKEND, "model": model, "language": LANGUAGE,
        "timing_granularity": "word", "durationMs": duration_ms,
        "text": " ".join(w["text"] for w in words), "words": words, "segments": segs,
        "detectedCues": [], "cost": {"estimateUsd": 0.0, "billedSeconds": 0},
        "warnings": warnings, "vocabulary": None,
    }
    tr.validate_transcript(doc)
    return doc


def transcribe_file(media_path: str, model_path: str, prompt: str | None = None,
                    beam_size: int = 5) -> tuple[list[dict], float]:  # pragma: no cover - needs faster-whisper
    """Run faster-whisper on a media file (it decodes MP4 itself). Returns (segments, duration_seconds)."""
    from faster_whisper import WhisperModel  # lazy: not in the plain-zip Lambdas
    model = WhisperModel(model_path, device="cpu", compute_type="int8")
    gen, info = model.transcribe(media_path, language="hi", task="transcribe", word_timestamps=True,
                                 initial_prompt=prompt, beam_size=beam_size, vad_filter=False,
                                 condition_on_previous_text=False)  # stops one bad line from poisoning the rest
    out = []
    for s in gen:
        out.append({"start": s.start, "end": s.end, "text": s.text,
                    "words": [{"word": w.word, "start": w.start, "end": w.end, "probability": w.probability}
                              for w in (s.words or [])]})
    return out, float(info.duration)
