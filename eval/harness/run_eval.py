"""Score one or more systems ("arms") against hand-made ground truth.

  python run_eval.py --truth gt/clip1.groundtruth.json [--truth ...] \
      --arm transcript_only=clip1:preds/a.json --arm transcript_vision=clip1:preds/b.json [--arm ...] [--md out.md] [--json out.json]

An arm file is either a prediction (thodasa.prediction.v1) or a quest (thodasa.quest.v1, adapted by adapt_quest.py).
The report is honest by construction: it prints n for every rate, a 95% Wilson interval, the label provenance, and refuses to
call a result claimable unless the truth is hand_labelled and covers at least MIN_CLIPS clips.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import metrics as m
from adapt_quest import from_quest

MIN_CLIPS = 3
SCHEMA_GT = "thodasa.groundtruth.v2"


def load_truth(path: str) -> dict:
    d = json.load(open(path, encoding="utf-8"))
    if d.get("schema") != SCHEMA_GT:
        raise SystemExit(f"{path}: schema must be {SCHEMA_GT}")
    for k in ("clipId", "labeller", "provenance"):
        if not d.get(k):
            raise SystemExit(f"{path}: {k} is required")
    return d


def load_arm(spec: str) -> tuple[str, str, dict]:
    name, rest = spec.split("=", 1)
    clip, path = rest.split(":", 1)
    d = json.load(open(path, encoding="utf-8"))
    if d.get("schema") == "thodasa.quest.v1":
        d = from_quest(d, name, clip)
    return name, clip, d


def score_clip(gt: dict, pred: dict) -> dict:
    ks = gt.get("katoriMl") or m.DEFAULT_KATORI_ML
    steps_gt = gt.get("steps", [])
    out = {
        "ingredients": m.ingredient_prf([p["name"] for p in pred["ingredients"]], [t["name"] for t in gt.get("ingredients", [])]),
        "quantity": m.quantity_accuracy(pred["ingredients"], gt.get("ingredients", []), ks),
        "order": m.step_order(pred["steps"], steps_gt),
        "cues": m.cue_recall(pred["steps"], steps_gt),
        "alignment": m.alignment_error(pred["ingredients"], gt.get("ingredients", [])),
        "hallucination": m.hallucination_rate(pred.get("claims", [])),
        "abstention": m.abstention_calibration(pred["ingredients"], gt.get("ingredients", []), ks),
        "latencyS": pred.get("latencyS"), "costUsd": pred.get("costUsd"),
    }
    if gt.get("referenceTranscript") and pred.get("transcript"):
        out["wer"] = m.wer(gt["referenceTranscript"], pred["transcript"])
    return out


def _fmt(r: dict | None) -> str:
    if not r or r.get("rate") is None:
        return f"n/a (n={0 if not r else r['n']})"
    lo, hi = r["ci95"]
    return f"{r['rate']:.2f} ({r['k']}/{r['n']}, 95% CI {lo:.2f} to {hi:.2f})"


def pool(items: list[dict]) -> dict | None:
    """Sum k and n across clips for a rate dict."""
    items = [i for i in items if i]
    if not items:
        return None
    k, n = sum(i["k"] for i in items), sum(i["n"] for i in items)
    return m._rate(k, n)


def render(truths: list[dict], results: dict[str, dict[str, dict]]) -> str:
    prov = sorted({t["provenance"] for t in truths})
    claimable = prov == ["hand_labelled"] and len(truths) >= MIN_CLIPS
    L = [f"# Evaluation report", "",
         f"- Clips: **{len(truths)}** ({', '.join(t['clipId'] for t in truths)}); labellers: {', '.join(sorted({t['labeller'] for t in truths}))}",
         f"- Ground-truth provenance: **{', '.join(prov)}**",
         f"- Claimable: **{'yes' if claimable else 'NO'}**" + ("" if claimable else f" (needs hand_labelled truth on at least {MIN_CLIPS} clips). Quote these numbers as an anecdote, with n."),
         "- Every rate shows k/n and a 95% Wilson interval. With n this small the interval is the honest part of the number.", ""]
    arms = list(results)
    L += ["| metric | " + " | ".join(arms) + " |", "|---|" + "---|" * len(arms)]
    def row(label, fn):
        L.append(f"| {label} | " + " | ".join(fn(results[a]) for a in arms) + " |")
    P = lambda path: (lambda r: [c for c in (_get(x, path) for x in r.values()) if c])
    row("Ingredient precision", lambda r: _fmt(pool(P(("ingredients", "precision"))(r))))
    row("Ingredient recall", lambda r: _fmt(pool(P(("ingredients", "recall"))(r))))
    for kind in ("explicit", "gesture"):
        row(f"Quantity within 25%, {kind} (of answered)", lambda r, k=kind: _fmt(pool(P(("quantity", k, "within_tol"))(r))))
        row(f"Quantity exact unit+value, {kind}", lambda r, k=kind: _fmt(pool(P(("quantity", k, "exact_unit"))(r))))
        row(f"Quantity within 25%, {kind} (of ALL truth, abstain=miss)", lambda r, k=kind: _fmt(pool(P(("quantity", k, "within_tol_over_all_truth"))(r))))
    row("Cue captured", lambda r: _fmt(pool(P(("cues", "captured"))(r))))
    row("Cue captured on the correct step", lambda r: _fmt(pool(P(("cues", "captured_on_correct_step"))(r))))
    row("Step order, Kendall tau (per clip)", lambda r: ", ".join("n/a" if x["order"]["kendall_tau"] is None else f"{x['order']['kendall_tau']:+.2f} (m={x['order']['matched']})" for x in r.values()))
    row("Alignment error median / p90 (s)", lambda r: ", ".join(f"{x['alignment']['median_s']}/{x['alignment']['p90_s']} (n={x['alignment']['n']})" for x in r.values()))
    row("Hallucination rate (audited claims)", lambda r: _fmt(pool([x["hallucination"] for x in r.values()])) + f", unaudited {sum(x['hallucination']['unaudited'] for x in r.values())}")
    row("Coverage (answered / all)", lambda r: _fmt(pool(P(("abstention", "coverage"))(r))))
    row("Accuracy when answered", lambda r: _fmt(pool(P(("abstention", "accuracy_answered"))(r))))
    row("Accuracy if forced on abstained", lambda r: _fmt(pool(P(("abstention", "accuracy_if_forced_on_abstained"))(r))))
    row("Latency s / cost USD", lambda r: ", ".join(f"{x['latencyS']}/{x['costUsd']}" for x in r.values()))
    return "\n".join(L) + "\n"


def _get(d, path):
    for p in path:
        d = d.get(p) if isinstance(d, dict) else None
    return d


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--truth", action="append", required=True)
    ap.add_argument("--arm", action="append", required=True, help="name=clipId:path")
    ap.add_argument("--md"); ap.add_argument("--json")
    a = ap.parse_args(argv)
    truths = [load_truth(p) for p in a.truth]
    by_clip = {t["clipId"]: t for t in truths}
    results: dict[str, dict[str, dict]] = {}
    for spec in a.arm:
        name, clip, pred = load_arm(spec)
        if clip not in by_clip:
            raise SystemExit(f"arm {name}: no ground truth for clip {clip}")
        results.setdefault(name, {})[clip] = score_clip(by_clip[clip], pred)
    md = render(truths, results)
    print(md)
    if a.md:
        Path(a.md).write_text(md, encoding="utf-8")
    if a.json:
        Path(a.json).write_text(json.dumps({"truth": [t["clipId"] for t in truths], "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
