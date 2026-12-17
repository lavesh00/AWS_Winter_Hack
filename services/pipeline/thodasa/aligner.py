"""Deterministic aligner: join what Dadi SAYS (audioRange) to what her hands DO (visualRange).

Heuristics only. The +/-3 s window is a starting window, not a claim: speech leads or lags
action and Nova timestamps are approximate. audioRange and visualRange are kept separate.
There is no invented confidence score: we report overlap and gap in seconds and let the
Keeper decide.
"""
from __future__ import annotations

from .translit import levenshtein, skeleton

BASE_WINDOW_S = 3.0
SEGMENT_ONLY_EXTRA_S = 1.5


def _overlap(a0: float, a1: float, b0: float, b1: float) -> float:
    return max(0.0, min(a1, b1) - max(a0, b0))


def _gap(a0: float, a1: float, b0: float, b1: float) -> float:
    if _overlap(a0, a1, b0, b1) > 0:
        return 0.0
    return b0 - a1 if b0 >= a1 else a0 - b1


def _cue_agrees(cue: dict, event: dict) -> bool:
    ev_cue = (event.get("cue") or "").strip()
    if not ev_cue:
        return False
    a, b = skeleton(cue["text"]), skeleton(ev_cue)
    if not a or not b:
        return False
    return a == b or a in b or b in a or (min(len(a), len(b)) >= 5 and levenshtein(a, b, 1) <= 1)


def align(cues: list[dict], events: list[dict], tolerance_extra_s: float = 0.0) -> list[dict]:
    """Return one alignment per cue plus one per unmatched visual event."""
    pad = BASE_WINDOW_S + tolerance_extra_s
    used: set[int] = set()
    out: list[dict] = []
    for cue in cues:
        a0, a1 = cue["startMs"] / 1000, cue["endMs"] / 1000
        ranked = []
        for idx, ev in enumerate(events):
            ov_strict = _overlap(a0, a1, ev["startS"], ev["endS"])
            ov_pad = _overlap(a0 - pad, a1 + pad, ev["startS"], ev["endS"])
            if ov_pad <= 0:
                continue
            ranked.append((_cue_agrees(cue, ev), ov_strict, ov_pad, -_gap(a0, a1, ev["startS"], ev["endS"]), idx))
        ranked.sort(reverse=True)
        base = {"cueId": cue["cueId"], "kind": cue["kind"], "text": cue["text"],
                "audioRange": {"startS": a0, "endS": a1}}
        if not ranked:
            out.append({**base, "status": "speech_only", "eventIndex": None, "visualRange": None,
                        "offsetS": None, "note": "no hands-action inside the search window"})
            continue
        best = ranked[0]
        tied = len(ranked) > 1 and ranked[1][:4] == best[:4]
        ev = events[best[4]]
        used.add(best[4])
        status = "ambiguous" if tied else "matched"
        out.append({**base, "status": status, "eventIndex": best[4],
                    "visualRange": {"startS": ev["startS"], "endS": ev["endS"]},
                    "offsetS": round(ev["startS"] - a0, 3),
                    "overlapS": round(best[1], 3), "cueAgreed": bool(best[0]),
                    "note": "two equally good candidates; Keeper to pick" if tied else ""})
    for idx, ev in enumerate(events):
        if idx not in used:
            out.append({"cueId": None, "kind": None, "text": ev["action"], "status": "visual_only",
                        "eventIndex": idx, "audioRange": None,
                        "visualRange": {"startS": ev["startS"], "endS": ev["endS"]}, "offsetS": None,
                        "note": "no spoken cue matched this action"})
    return out
