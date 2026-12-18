"""Hand-computed expectations. If a number here changes, a definition changed: update README.md in the same commit."""
import pytest

import metrics as m


def test_names_and_units():
    assert m.norm_name("Carrots") == "gajar" and m.norm_name("  Milk ") == "doodh"
    assert m.to_ml(2, "tbsp") == 30 and m.to_ml(1, "katori", 200) == 200 and m.to_ml(1, "cup") is None


def test_wilson_is_wide_for_small_n():
    assert m.wilson(0, 0) is None
    lo, hi = m.wilson(8, 10)
    assert lo == pytest.approx(0.49, abs=0.005) and hi == pytest.approx(0.943, abs=0.005)
    assert (m.wilson(2, 3)[1] - m.wilson(2, 3)[0]) > 0.5      # 3 samples tell you almost nothing, and the interval says so


def test_ingredient_prf():
    r = m.ingredient_prf(["gajar", "milk", "ghee", "salt"], ["Carrot", "doodh", "ghee", "cheeni"])
    assert (r["precision"]["k"], r["precision"]["n"], r["recall"]["n"]) == (3, 4, 4)
    assert r["missed"] == ["cheeni"] and r["extra"] == ["salt"] and r["f1"] == 0.75


TRUTH = [
    {"name": "ghee", "quantityKind": "explicit", "quantity": {"value": 2, "unit": "tbsp"}},
    {"name": "gajar", "quantityKind": "explicit", "quantity": {"value": 1, "unit": "katori"}},
    {"name": "cheeni", "quantityKind": "gesture", "measuredMl": 40},
    {"name": "elaichi", "quantityKind": "gesture", "measuredMl": 1},
]
PRED = [
    {"name": "ghee", "quantity": {"value": 2, "unit": "tbsp"}},
    {"name": "gajar", "quantity": {"value": 1.25, "unit": "katori"}},       # 187.5 ml vs 150 ml: exactly 25% over
    {"name": "cheeni", "quantity": {"value": 3, "unit": "tbsp"}, "abstained": True},
    {"name": "elaichi", "quantity": {"value": 2, "unit": "pinch"}},          # 1.25 ml vs 1 ml: 25% over
]


def test_quantity_accuracy_splits_explicit_from_gesture_and_does_not_punish_abstaining():
    q = m.quantity_accuracy(PRED, TRUTH)
    e, g = q["explicit"], q["gesture"]
    assert (e["n_truth"], e["answered"], e["exact_unit"]["k"], e["within_tol"]["k"]) == (2, 2, 1, 2)
    assert (g["n_truth"], g["answered"], g["abstained"], g["within_tol"]["k"], g["within_tol_over_all_truth"]["n"]) == (2, 1, 1, 1, 2)


def test_missing_is_not_abstained():
    q = m.quantity_accuracy([PRED[0]], TRUTH)
    assert q["explicit"]["missing"] == 1 and q["gesture"]["missing"] == 2 and q["gesture"]["abstained"] == 0


def test_kendall_tau():
    assert m.kendall_tau([1, 2, 3, 4], [1, 2, 3, 4]) == 1.0
    assert m.kendall_tau([1, 2, 3, 4], [1, 2, 4, 3]) == pytest.approx(0.667, abs=0.001)
    assert m.kendall_tau([1, 2, 3, 4], [4, 3, 2, 1]) == -1.0
    assert m.kendall_tau([1], [1]) is None


def test_step_order_matches_by_time_not_by_position():
    truth = [{"order": 1, "startS": 0, "endS": 5}, {"order": 2, "startS": 5, "endS": 10}, {"order": 3, "startS": 10, "endS": 15}]
    pred = [{"order": 2, "startS": 0, "endS": 5}, {"order": 1, "startS": 5, "endS": 10}, {"order": 3, "startS": 10, "endS": 15}]
    r = m.step_order(pred, truth)
    assert r["matched"] == 3 and r["kendall_tau"] == pytest.approx(0.333, abs=0.001)


def test_cue_recall_distinguishes_captured_from_attached_to_the_right_step():
    truth = [{"order": 1, "startS": 0, "endS": 10, "cues": [{"text": "carrots darker orange", "atS": 4}, {"text": "foam settles", "atS": 9}]},
             {"order": 2, "startS": 10, "endS": 20, "cues": []}]
    pred = [{"order": 1, "startS": 0, "endS": 10, "cues": [{"text": "dark orange carrots", "atS": 4.5}]},
            {"order": 2, "startS": 10, "endS": 20, "cues": []}]
    r = m.cue_recall(pred, truth)
    assert (r["captured"]["k"], r["captured"]["n"], r["captured_on_correct_step"]["k"]) == (1, 2, 1)
    wrong = [{"order": 1, "startS": 0, "endS": 10, "cues": []}, {"order": 2, "startS": 10, "endS": 20, "cues": [{"text": "carrots darker orange", "atS": 4}]}]
    assert m.cue_recall(wrong, truth)["captured_on_correct_step"]["k"] == 0   # right words, wrong step: does not count as attached


def test_percentile_is_nearest_rank():
    assert m.percentile(list(range(1, 11)), 90) == 9 and m.percentile([5], 90) == 5 and m.percentile([], 50) is None


def test_alignment_error():
    t = [{"name": "ghee", "atS": 3}, {"name": "gajar", "atS": 8}, {"name": "milk", "atS": 22}, {"name": "nothing claimed", "atS": 40}]
    p = [{"name": "ghee", "claimedAtS": 3.5}, {"name": "gajar", "claimedAtS": 10}, {"name": "doodh", "claimedAtS": 21}]
    r = m.alignment_error(p, t)
    assert (r["n"], r["median_s"], r["p90_s"], r["max_s"]) == (3, 1.0, 2.0, 2.0)


def test_hallucination_excludes_and_counts_unaudited():
    r = m.hallucination_rate([{"supported": True}, {"supported": True}, {"supported": False}, {"supported": None}])
    assert (r["k"], r["n"], r["unaudited"]) == (1, 3, 1) and r["rate"] == pytest.approx(0.333, abs=0.001)


def test_abstention_calibration():
    truth = [{"name": n, "measuredMl": 100} for n in "abcd"]
    pred = [{"name": "a", "quantity": {"value": 100, "unit": "ml"}},
            {"name": "b", "quantity": {"value": 300, "unit": "ml"}},
            {"name": "c", "quantity": {"value": 300, "unit": "ml"}, "abstained": True},
            {"name": "d", "quantity": {"value": 10, "unit": "ml"}, "abstained": True}]
    r = m.abstention_calibration(pred, truth)
    assert (r["coverage"]["k"], r["coverage"]["n"]) == (2, 4)
    assert r["accuracy_answered"]["rate"] == 0.5 and r["accuracy_if_forced_on_abstained"]["rate"] == 0.0
    assert r["abstention_is_informative"] is True


def test_wer():
    assert m.wer("ek katori gajar", "ek katori")["wer"] == pytest.approx(0.333, abs=0.001)
    assert m.wer("", "x")["wer"] is None
