"""Metrics for Thoda Sa, defined once, stdlib only.

Every function returns plain dicts that always carry `n`, because a rate without its sample size is a claim, not a result.
Nothing here tunes a system. See README.md in this folder for each definition in words.
"""
from __future__ import annotations

import math
import re
import statistics
from typing import Iterable, Sequence

# Litres per unit. Spoons are standard (1 tbsp = 15 ml, 1 tsp = 5 ml). A katori is not: the caller passes the family's measured size.
# Pinch and handful have no standard size; these are the SAME working values the pipeline estimator uses (estimator.py),
# so a pinch scores as the pipeline thinks of it. They are conventions, not measurements.
_ML = {"ml": 1.0, "l": 1000.0, "tsp": 5.0, "tbsp": 15.0, "pinch": 0.625, "handful": 75.0}
DEFAULT_KATORI_ML = 150.0
_NORM = re.compile(r"[^\wऀ-ॿ ]+")
_ALIASES = {"carrot": "gajar", "carrots": "gajar", "milk": "doodh", "dudh": "doodh", "sugar": "cheeni", "shakkar": "cheeni",
            "cardamom": "elaichi", "ilaichi": "elaichi", "cashew": "kaju", "cashews": "kaju", "ghee": "ghee", "clarified butter": "ghee"}


def norm_name(s: str) -> str:
    t = _NORM.sub(" ", (s or "").lower()).strip()
    t = re.sub(r"\s+", " ", t)
    return _ALIASES.get(t, t)


def to_ml(value: float, unit: str, katori_ml: float = DEFAULT_KATORI_ML) -> float | None:
    u = (unit or "").lower()
    if u in ("katori", "katoris"):
        return value * katori_ml
    f = _ML.get(u)
    return None if f is None else value * f


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float] | None:
    """95% Wilson interval for k of n. Shown next to every proportion so a tiny n looks tiny."""
    if n <= 0:
        return None
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (round(max(0.0, c - h), 3), round(min(1.0, c + h), 3))


def _rate(k: int, n: int) -> dict:
    return {"k": k, "n": n, "rate": None if n == 0 else round(k / n, 3), "ci95": wilson(k, n)}


# ---------------------------------------------------------------- ingredients
def ingredient_prf(pred: Iterable[str], truth: Iterable[str]) -> dict:
    p, t = {norm_name(x) for x in pred}, {norm_name(x) for x in truth}
    tp = len(p & t)
    prec, rec = _rate(tp, len(p)), _rate(tp, len(t))
    f1 = None if not tp else round(2 * prec["rate"] * rec["rate"] / (prec["rate"] + rec["rate"]), 3)
    return {"precision": prec, "recall": rec, "f1": f1, "missed": sorted(t - p), "extra": sorted(p - t)}


# ---------------------------------------------------------------- quantities
def _truth_ml(t: dict, katori_ml: float) -> float | None:
    if t.get("measuredMl") is not None:
        return float(t["measuredMl"])
    q = t.get("quantity")
    return None if not q else to_ml(q["value"], q["unit"], t.get("katoriMl") or katori_ml)


def quantity_accuracy(pred_items: Sequence[dict], truth_items: Sequence[dict], katori_ml: float = DEFAULT_KATORI_ML, tol: float = 0.25) -> dict:
    """Per truth ingredient that has a quantity. Split by quantityKind: explicit ("ek katori") vs gesture ("thoda sa").

    exact_unit: same unit and same value. within_tol: |pred_ml - true_ml| <= tol * true_ml. An abstention is NOT counted as wrong:
    it is reported separately as `abstained`, and `answered` is what the accuracy is computed over. `missing` = the system said nothing at all.
    """
    pmap = {norm_name(p["name"]): p for p in pred_items}
    out: dict = {}
    for kind in ("explicit", "gesture"):
        rows = [t for t in truth_items if t.get("quantityKind") == kind and _truth_ml(t, katori_ml) is not None]
        ex = wi = ans = ab = miss = 0
        for t in rows:
            p = pmap.get(norm_name(t["name"]))
            if p is None:
                miss += 1; continue
            if p.get("abstained") or not p.get("quantity"):
                ab += 1; continue
            ans += 1
            q, tq = p["quantity"], t.get("quantity")
            if tq and q["unit"] == tq["unit"] and abs(q["value"] - tq["value"]) < 1e-6:
                ex += 1
            pm, tm = to_ml(q["value"], q["unit"], katori_ml), _truth_ml(t, katori_ml)
            if pm is not None and tm and abs(pm - tm) <= tol * tm:
                wi += 1
        out[kind] = {"n_truth": len(rows), "answered": ans, "abstained": ab, "missing": miss,
                     "exact_unit": _rate(ex, ans), "within_tol": _rate(wi, ans), "tol": tol,
                     "within_tol_over_all_truth": _rate(wi, len(rows))}
    return out


# ---------------------------------------------------------------- order
def kendall_tau(order_a: Sequence[int], order_b: Sequence[int]) -> float | None:
    """Tau-a between two rankings of the same items (order_a[i] and order_b[i] are item i's positions). None if fewer than 2 items."""
    n = len(order_a)
    if n < 2 or n != len(order_b):
        return None
    c = d = 0
    for i in range(n):
        for j in range(i + 1, n):
            s = (order_a[i] - order_a[j]) * (order_b[i] - order_b[j])
            c += s > 0
            d += s < 0
    return round((c - d) / (n * (n - 1) / 2), 3)


def _overlap(a0, a1, b0, b1):
    return max(0.0, min(a1, b1) - max(a0, b0))


def _jaccard(a: str, b: str) -> float:
    x, y = set(norm_name(a).split()), set(norm_name(b).split())
    return len(x & y) / len(x | y) if x | y else 0.0


def match_steps(pred_steps: Sequence[dict], truth_steps: Sequence[dict]) -> list[tuple[int, int]]:
    """Pair each predicted step with the truth step it covers: most time overlap if both have times, else most similar words. One-to-one, greedy."""
    cand = []
    for pi, p in enumerate(pred_steps):
        for ti, t in enumerate(truth_steps):
            if p.get("startS") is not None and t.get("startS") is not None:
                s = _overlap(p["startS"], p["endS"], t["startS"], t["endS"])
            else:
                s = _jaccard(p.get("text", ""), t.get("text", ""))
            if s > 0:
                cand.append((s, pi, ti))
    cand.sort(reverse=True)
    up, ut, out = set(), set(), []
    for _, pi, ti in cand:
        if pi in up or ti in ut:
            continue
        up.add(pi); ut.add(ti); out.append((pi, ti))
    return sorted(out)


def step_order(pred_steps: Sequence[dict], truth_steps: Sequence[dict]) -> dict:
    pairs = match_steps(pred_steps, truth_steps)
    pos_p = [pred_steps[pi].get("order", pi) for pi, _ in pairs]
    pos_t = [truth_steps[ti].get("order", ti) for _, ti in pairs]
    return {"matched": len(pairs), "truth_steps": len(truth_steps), "pred_steps": len(pred_steps), "kendall_tau": kendall_tau(pos_p, pos_t)}


# ---------------------------------------------------------------- cues
def cue_recall(pred_steps: Sequence[dict], truth_steps: Sequence[dict], window_s: float = 5.0, min_words: float = 0.3) -> dict:
    """Of the cues that matter ("carrots should look softer and darker before the milk"), how many were captured, and how many were
    captured on the CORRECT step. Captured = a predicted cue sharing >= min_words of its words, or sharing any word AND lying within window_s seconds, on any step. Time alone never counts."""
    pairs = {ti: pi for pi, ti in match_steps(pred_steps, truth_steps)}
    total = cap = att = 0
    for ti, t in enumerate(truth_steps):
        for tc in t.get("cues", []):
            total += 1
            hit_step = None
            for pi, p in enumerate(pred_steps):
                for pc in p.get("cues", []):
                    sim = _jaccard(pc.get("text", ""), tc.get("text", ""))
                    near = pc.get("atS") is not None and tc.get("atS") is not None and abs(pc["atS"] - tc["atS"]) <= window_s
                    if sim >= min_words or (near and sim > 0):      # being close in time is never enough on its own
                        hit_step = pi if hit_step is None or pairs.get(ti) == pi else hit_step
            if hit_step is not None:
                cap += 1
                att += pairs.get(ti) == hit_step
    return {"captured": _rate(cap, total), "captured_on_correct_step": _rate(att, total)}


# ---------------------------------------------------------------- alignment
def percentile(xs: Sequence[float], q: float) -> float | None:
    """Nearest-rank percentile (q in 0..100). With n < 10 the p90 is just the largest value; the report says so via n."""
    if not xs:
        return None
    s = sorted(xs)
    k = max(1, math.ceil(q / 100 * len(s)))
    return round(s[k - 1], 3)


def alignment_error(pred_items: Sequence[dict], truth_items: Sequence[dict]) -> dict:
    """Seconds between the moment the system claims (`claimedAtS`) and the moment a person saw it (`atS`), matched by ingredient name."""
    pmap = {norm_name(p["name"]): p for p in pred_items if p.get("claimedAtS") is not None}
    errs = [abs(pmap[norm_name(t["name"])]["claimedAtS"] - t["atS"]) for t in truth_items if t.get("atS") is not None and norm_name(t["name"]) in pmap]
    return {"n": len(errs), "median_s": None if not errs else round(statistics.median(errs), 3), "p90_s": percentile(errs, 90), "max_s": None if not errs else round(max(errs), 3)}


# ---------------------------------------------------------------- hallucination
def hallucination_rate(claims: Sequence[dict]) -> dict:
    """claims: [{"text", "supported": true|false|null}] where a person checked each against the transcript and the frames.
    null = not yet audited and is excluded, and counted so nobody mistakes an unaudited set for a clean one."""
    audited = [c for c in claims if c.get("supported") is not None]
    bad = sum(1 for c in audited if c["supported"] is False)
    return {**_rate(bad, len(audited)), "unaudited": len(claims) - len(audited)}


# ---------------------------------------------------------------- abstention
def abstention_calibration(pred_items: Sequence[dict], truth_items: Sequence[dict], katori_ml: float = DEFAULT_KATORI_ML, tol: float = 0.25) -> dict:
    """Is "unsure" actually a better predictor of being wrong? Needs the system's underlying guess even when it abstained (`quantity` kept, `abstained` true).
    coverage = answered / all; accuracy_answered vs accuracy_if_forced_on_abstained. Calibrated only if the second is clearly lower. n is always shown."""
    pmap = {norm_name(p["name"]): p for p in pred_items}
    ans_ok = ans_n = ab_ok = ab_n = 0
    for t in truth_items:
        tm = _truth_ml(t, katori_ml)
        p = pmap.get(norm_name(t["name"]))
        if tm is None or p is None or not p.get("quantity"):
            continue
        pm = to_ml(p["quantity"]["value"], p["quantity"]["unit"], katori_ml)
        ok = pm is not None and abs(pm - tm) <= tol * tm
        if p.get("abstained"):
            ab_n += 1; ab_ok += ok
        else:
            ans_n += 1; ans_ok += ok
    total = ans_n + ab_n
    out = {"coverage": _rate(ans_n, total), "accuracy_answered": _rate(ans_ok, ans_n), "accuracy_if_forced_on_abstained": _rate(ab_ok, ab_n)}
    a, b = out["accuracy_answered"]["rate"], out["accuracy_if_forced_on_abstained"]["rate"]
    out["abstention_is_informative"] = None if a is None or b is None else a > b
    return out


# ---------------------------------------------------------------- transcription
_PUNCT = re.compile(r"[\s,.;:!?।॥\"'()\-]+")


def _tokens(t: str) -> list[str]:
    return [x for x in _PUNCT.split(t.lower()) if x]


def wer(reference: str, hypothesis: str) -> dict:
    r, h = _tokens(reference), _tokens(hypothesis)
    prev = list(range(len(h) + 1))
    for i, x in enumerate(r, 1):
        cur = [i]
        for j, y in enumerate(h, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return {"n_words": len(r), "errors": prev[-1], "wer": None if not r else round(prev[-1] / len(r), 3)}
