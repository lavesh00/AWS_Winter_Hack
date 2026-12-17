"""Accuracy evaluation against hand-made labels (spec S8).

This module only measures. It never tunes the detector to a label set, and it refuses to describe a
synthetic label set as accuracy: a report carries its label provenance and its sample size, and
`claimable` is true only for human-made labels with enough cues to mean something.

Label file (thodasa.labels.v1), written by a person who watched and listened to the clip:
{
  "schema": "thodasa.labels.v1", "clipId": "...", "labeller": "initials",
  "provenance": "hand_labelled" | "synthetic",
  "referenceTranscript": "optional, the words as actually said",
  "cues": [{"cueId": "thoda_sa", "startS": 12.3, "endS": 13.1}],
  "alignments": [{"cueId": "thoda_sa", "cueStartS": 12.3, "expect": "matched",
                  "visualStartS": 12.8, "visualEndS": 15.0}]     # expect: matched | speech_only
}
"""
from __future__ import annotations

import re
import statistics
from typing import Any

SCHEMA = "thodasa.labels.v1"
MIN_CLAIMABLE_CUES = 20
_PUNCT = re.compile(r"[\s,.;:!?।॥\"'()\-]+")


class LabelError(ValueError):
    pass


def validate_labels(doc: dict) -> None:
    if doc.get("schema") != SCHEMA:
        raise LabelError(f"schema must be {SCHEMA}")
    if doc.get("provenance") not in ("hand_labelled", "synthetic"):
        raise LabelError("provenance must be hand_labelled or synthetic")
    if not doc.get("labeller"):
        raise LabelError("labeller is required: say who made these labels")
    for c in doc.get("cues", []):
        if not {"cueId", "startS", "endS"} <= c.keys() or c["endS"] < c["startS"]:
            raise LabelError(f"bad cue label: {c}")
    for a in doc.get("alignments", []):
        if a.get("expect") not in ("matched", "speech_only"):
            raise LabelError(f"alignment expect must be matched or speech_only: {a}")
        if a["expect"] == "matched" and not {"visualStartS", "visualEndS"} <= a.keys():
            raise LabelError(f"a matched alignment needs visualStartS and visualEndS: {a}")


def tokens(text: str) -> list[str]:
    return [t for t in _PUNCT.split(text.lower()) if t]


def edit_distance(a: list[str], b: list[str]) -> int:
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


def wer(reference: str, hypothesis: str) -> float | None:
    """Word error rate. None when there is no reference to compare against."""
    ref = tokens(reference)
    if not ref:
        return None
    return edit_distance(ref, tokens(hypothesis)) / len(ref)


def score_cues(labelled: list[dict], detected: list[dict], tol_s: float = 1.0) -> dict[str, Any]:
    """One-to-one match by cueId and start time within tol_s. Unmatched labels are misses, unmatched hits are false alarms."""
    used: set[int] = set()
    errors: list[float] = []
    misses: list[dict] = []
    for lab in sorted(labelled, key=lambda c: c["startS"]):
        best, best_d = None, None
        for i, hit in enumerate(detected):
            if i in used or hit["cueId"] != lab["cueId"]:
                continue
            d = abs(hit["startMs"] / 1000 - lab["startS"])
            if d <= tol_s and (best_d is None or d < best_d):
                best, best_d = i, d
        if best is None:
            misses.append(lab)
        else:
            used.add(best)
            errors.append(best_d)  # type: ignore[arg-type]
    false_alarms = [h for i, h in enumerate(detected) if i not in used]
    tp, fn, fp = len(errors), len(misses), len(false_alarms)
    precision = tp / (tp + fp) if tp + fp else None
    recall = tp / (tp + fn) if tp + fn else None
    f1 = 2 * precision * recall / (precision + recall) if precision and recall else (0.0 if tp + fp and tp + fn else None)
    return {
        "tp": tp, "fp": fp, "fn": fn, "precision": precision, "recall": recall, "f1": f1,
        "startErrorS": {"mean": statistics.fmean(errors), "median": statistics.median(errors), "max": max(errors)} if errors else None,
        "misses": [{"cueId": m["cueId"], "startS": m["startS"]} for m in misses],
        "falseAlarms": [{"cueId": h["cueId"], "text": h["text"], "startS": h["startMs"] / 1000} for h in false_alarms],
    }


def _visual_overlap_fraction(lab: dict, got: dict) -> float:
    """Share of the labelled visual range that the system's range covers."""
    span = lab["visualEndS"] - lab["visualStartS"]
    if span <= 0:
        return 0.0
    ov = max(0.0, min(lab["visualEndS"], got["endS"]) - max(lab["visualStartS"], got["startS"]))
    return ov / span


def score_suggestions(misses: list[dict], suggested: list[dict], tol_s: float = 1.0) -> dict[str, Any]:
    """Of the labelled cues the lexicon missed, how many did the suggester at least flag for the Keeper?

    A flagged miss is not a detection: the Keeper still has to add it. It only means it was not silent.
    """
    caught = [m for m in misses if any(abs(c["startMs"] / 1000 - m["startS"]) <= tol_s for c in suggested)]
    silent = [m for m in misses if m not in caught]
    return {"lexiconMisses": len(misses), "flaggedForKeeper": len(caught), "silentMisses": len(silent),
            "silent": [{"cueId": m["cueId"], "startS": m["startS"]} for m in silent]}


def score_alignments(labelled: list[dict], alignments: list[dict], tol_s: float = 1.0, min_cover: float = 0.5) -> dict[str, Any]:
    """Did the aligner pair each labelled cue with the right hands-action (or correctly say there was none)?"""
    correct, rows = 0, []
    for lab in labelled:
        cands = [a for a in alignments if a.get("cueId") == lab["cueId"] and a.get("audioRange")
                 and abs(a["audioRange"]["startS"] - lab["cueStartS"]) <= tol_s]
        if not cands:
            rows.append({"cueId": lab["cueId"], "ok": False, "why": "cue was not detected, so nothing to align"})
            continue
        a = min(cands, key=lambda x: abs(x["audioRange"]["startS"] - lab["cueStartS"]))
        if lab["expect"] == "speech_only":
            ok = a["status"] == "speech_only"
            why = "" if ok else f"system said {a['status']}"
        else:
            vr = a.get("visualRange")
            cover = _visual_overlap_fraction(lab, vr) if vr else 0.0
            ok = a["status"] in ("matched", "ambiguous") and cover >= min_cover
            why = "" if ok else (f"system said {a['status']}" if not vr else f"visual range covers {cover:.0%} of the labelled range")
        correct += ok
        rows.append({"cueId": lab["cueId"], "ok": ok, "why": why})
    n = len(labelled)
    return {"n": n, "correct": correct, "accuracy": correct / n if n else None, "rows": rows}


def evaluate(labels: dict, transcript: dict, alignments: list[dict] | None = None, tol_s: float = 1.0) -> dict[str, Any]:
    validate_labels(labels)
    cues = score_cues(labels.get("cues", []), transcript.get("detectedCues", []), tol_s)
    cues["suggester"] = score_suggestions(cues["misses"], transcript.get("suggestedCues", []), tol_s)
    n_cues = len(labels.get("cues", []))
    report: dict[str, Any] = {
        "clipId": labels.get("clipId"), "labeller": labels["labeller"], "provenance": labels["provenance"],
        "nCuesLabelled": n_cues, "toleranceS": tol_s,
        "transcriptBackend": transcript.get("backend"),
        "wer": wer(labels["referenceTranscript"], transcript.get("text", "")) if labels.get("referenceTranscript") else None,
        "cues": cues,
        "alignment": score_alignments(labels["alignments"], alignments, tol_s) if labels.get("alignments") and alignments is not None else None,
    }
    report["claimable"] = labels["provenance"] == "hand_labelled" and n_cues >= MIN_CLAIMABLE_CUES
    report["claimNote"] = (
        "Human-made labels with enough cues to report." if report["claimable"]
        else "Not a claim. Synthetic labels only show the code does what it says, and a small hand-labelled set is anecdote."
    )
    return report


def to_markdown(r: dict[str, Any]) -> str:
    pct = lambda x: "n/a" if x is None else f"{x:.1%}"  # noqa: E731
    c = r["cues"]
    lines = [
        f"### Evaluation: {r['clipId']}",
        f"Labels by **{r['labeller']}** ({r['provenance']}), {r['nCuesLabelled']} cues, start tolerance {r['toleranceS']} s. Transcript: {r['transcriptBackend']}.",
        "", "| Measure | Result |", "|---|---|",
        f"| Cue precision | {pct(c['precision'])} (tp {c['tp']}, fp {c['fp']}) |",
        f"| Cue recall (lexicon alone) | {pct(c['recall'])} (fn {c['fn']}) |",
        f"| Misses flagged for the Keeper by the suggester | {c['suggester']['flaggedForKeeper']} of {c['suggester']['lexiconMisses']} (silent: {c['suggester']['silentMisses']}) |",
        f"| Cue start error (median) | {'n/a' if not c['startErrorS'] else format(c['startErrorS']['median'], '.2f') + ' s'} |",
        f"| Word error rate | {pct(r['wer'])} |",
        f"| Alignment accuracy | {pct(r['alignment']['accuracy']) if r['alignment'] else 'n/a'} |",
        "", f"**{r['claimNote']}**",
    ]
    return "\n".join(lines)
