import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from thodasa import estimator, quest_builder as qb
from thodasa.forge import forge_from_script

ROOT = Path(__file__).resolve().parents[3]
SCRIPT = json.loads((ROOT / "fixtures/synthetic/gajar-halwa.script.json").read_text(encoding="utf-8"))
SCHEMA = json.loads((ROOT / "contracts/quest.schema.json").read_text(encoding="utf-8"))


def item(kind="spoon", cue="thoda_sa", phrase="thoda sa", quote="", ingredient="ghee"):
    return {"ladder": qb._ladder(kind), "ladderKind": kind, "cueId": cue, "spokenPhrase": phrase, "quote": quote, "ingredient": ingredient}


def test_a_spoken_amount_wins_and_is_high_confidence():
    e = estimator.estimate(item(cue="ek_chammach", phrase="ek chammach", quote="ek chammach ghee daalo"), {"value": 4, "unit": "tbsp", "confidence": "high"})
    assert (e["label"], e["confidence"], e["source"]) == ("1 tbsp", "high", "spoken")


def test_spoken_words_and_digits_in_hindi_and_english():
    for text, label in [("do chammach", "2 tbsp"), ("आधा चम्मच", "½ tbsp"), ("2 tbsp ghee", "2 tbsp"), ("ek katori doodh", None)]:
        e = estimator.estimate(item(phrase=text.split()[0] + " " + text.split()[1], quote=text))
        if label:
            assert e["label"] == label and e["source"] == "spoken", text
        else:
            assert e["source"] != "spoken"  # a katori is not a rung on a spoon ladder: say so, do not guess
            assert any("not on this ladder" in b for b in e["basis"])


def test_a_chammach_for_a_spice_is_a_teaspoon():
    e = estimator.estimate(item(kind="pinch", cue="ek_chammach", phrase="ek chammach", quote="ek chammach haldi", ingredient="haldi"))
    assert e["label"] == "1 tsp" and e["source"] == "spoken"


def test_only_the_amount_near_the_cue_is_used():
    quote = "do chammach cheeni daalo aur phir thoda sa ghee " + "bhuno " * 12
    e = estimator.estimate(item(quote=quote))
    assert e["source"] == "default"  # "do chammach" is about the sugar, far from "thoda sa"


def test_video_hint_snaps_to_the_nearest_rung_and_is_capped_at_medium():
    e = estimator.estimate(item(), {"value": 28, "unit": "ml", "confidence": "high"})  # 28 ml ~ 2 tbsp
    assert (e["label"], e["source"], e["confidence"]) == ("2 tbsp", "visual", "medium")


def test_family_history_that_agrees_lifts_a_video_hint_to_high_and_one_that_disagrees_lowers_it():
    hint = {"value": 2, "unit": "tbsp", "confidence": "medium"}
    agree = estimator.estimate(item(), hint, {"thoda_sa|ghee": 0.032})
    assert (agree["label"], agree["confidence"]) == ("2 tbsp", "high")
    clash = estimator.estimate(item(), hint, {"thoda_sa|ghee": 0.0075})  # half a tbsp
    assert clash["label"] == "2 tbsp" and clash["confidence"] == "medium" and any("differs" in b for b in clash["basis"])


def test_an_implausible_hint_is_ignored_and_said_so():
    e = estimator.estimate(item(kind="pinch", cue="chutki_bhar", phrase="chutki bhar"), {"value": 2, "unit": "katori", "confidence": "high"})
    assert e["source"] == "default" and any("not plausible" in b for b in e["basis"])


def test_family_history_alone_is_medium_and_default_is_low():
    fam = estimator.estimate(item(), None, {"thoda_sa|": 0.015})
    assert (fam["label"], fam["confidence"], fam["source"]) == ("1 tbsp", "medium", "family")
    assert estimator.estimate(item())["confidence"] == "low"


def test_every_estimate_is_a_rung_that_exists_on_the_ladder():
    for kind in ("spoon", "pinch", "handful", "katori"):
        it = item(kind=kind)
        for hint in (None, {"value": 1, "unit": "tsp", "confidence": "low"}, {"value": 40, "unit": "ml", "confidence": "medium"}, {"value": 3, "unit": "handful", "confidence": "high"}):
            assert estimator.estimate(it, hint)["rungId"] in {r["id"] for r in it["ladder"]}


def test_an_estimate_never_seals_and_the_quest_matches_the_contract():
    quest, _doc, _log = forge_from_script(SCRIPT, "q-x")
    assert all(a["status"] == "needs_seal" for a in quest["andaaz"])  # the scripted sample path is unchanged
    events = [dict(e) for e in SCRIPT["events"]]
    for e in events:
        if e.get("ingredient") == "ghee":
            e["amountHint"] = {"value": 2, "unit": "tbsp", "confidence": "medium"}
    from thodasa import aligner, lexicon, transcript as tr
    segs = [{"startMs": int(s["startS"] * 1000), "endMs": int(s["endS"] * 1000), "text": s["text"]} for s in SCRIPT["segments"]]
    doc = tr.interpolate_words(segs, "v", backend="manual", duration_ms=int(SCRIPT["durationS"] * 1000), granularity="cue")
    cues = lexicon.detect_cues(doc["words"])
    al = aligner.align(cues, events, tr.tolerance_ms(doc) / 1000)
    q = qb.build_quest("q-auto", "T", doc, cues, events, al, "nova", auto_amounts=True)
    Draft202012Validator(SCHEMA).validate(q)
    assert q["andaaz"] and all(a["status"] == "ai_estimated" and a["keeperSealed"] is None and a["aiGuess"] for a in q["andaaz"])
    assert {a["aiGuess"]["source"] for a in q["andaaz"]} <= {"spoken", "visual", "family", "default"}
    assert q["autoPublished"] is True and q["status"] == "published"
    assert all(c["status"] != "suggested" for c in q.get("candidates", []))  # nobody is there to decide, so they became estimated amounts


def test_no_video_analysis_means_no_auto_publish():
    from thodasa import aligner, lexicon, nova, transcript as tr
    segs = [{"startMs": int(s["startS"] * 1000), "endMs": int(s["endS"] * 1000), "text": s["text"]} for s in SCRIPT["segments"]]
    doc = tr.interpolate_words(segs, "v", backend="manual", duration_ms=int(SCRIPT["durationS"] * 1000), granularity="cue")
    cues = lexicon.detect_cues(doc["words"])
    events = nova.template_events(doc, cues)
    al = aligner.align(cues, events, tr.tolerance_ms(doc) / 1000)
    q = qb.build_quest("q-t", "T", doc, cues, events, al, "template", auto_amounts=True)
    assert q["autoPublished"] is False and q["status"] != "published"


# ---- ladders built around the estimate (a heap of carrots and half a cup of sugar must be writable) ----------------------

def _labels(ladder):
    return [r["label"] for r in ladder]


def test_a_big_amount_gets_a_ladder_that_contains_it():
    built = estimator.ladder_around("katori", 1.0, 0.15)  # about a litre of grated carrot: the old 2-katori ladder topped out at 0.3 L
    assert built and len(built) == 5 and all(r["unit"] == "katori" for r in built)
    assert 6 in [r["value"] for r in built]
    assert [r["id"] for r in built] == ["r1", "r2", "r3", "r4", "r5"]
    assert [r["value"] for r in built] == sorted(r["value"] for r in built)


def test_the_unit_follows_the_size():
    assert estimator.pick_unit("spoon", 0.0025) == "tsp"
    assert estimator.pick_unit("spoon", 0.045) == "tbsp"
    assert estimator.pick_unit("spoon", 0.12) == "tbsp"      # half a cup of sugar is 8 tbsp
    assert estimator.pick_unit("katori", 0.12) == "katori"   # milk or carrots that size are counted in katoris
    assert estimator.pick_unit("pinch", 0.0006) == "tsp"


def test_the_estimate_is_on_its_own_ladder_and_not_always_in_the_middle():
    spots = set()
    for seed in range(6):
        built = estimator.ladder_around("spoon", 0.06, 0.15, seed)  # 4 tbsp
        values = [r["value"] for r in built]
        assert 4 in values and 4 <= len(built) <= 8
        spots.add(values.index(4))
    assert len(spots) >= 2, "the right answer would be at the same place every time"


def test_an_impossible_number_is_refused_not_snapped():
    assert estimator.ladder_around("pinch", 2.0, 0.15) is None   # two litres of a spice
    assert estimator.ladder_around("spoon", 0.0, 0.15) is None


def test_a_visual_estimate_swaps_in_the_ladder_and_leaves_the_guess_clean():
    it = item(kind="spoon", cue="visual_amount", phrase="ghee", ingredient="ghee")
    it.update({"id": "a01", "levelN": 1})
    guess = estimator.estimate(it, {"value": 4, "unit": "tbsp", "confidence": "medium", "how": "three ladle pours"})
    assert guess["source"] == "visual" and guess["label"] == "4 tbsp"
    assert [r for r in guess["ladder"] if r["id"] == guess["rungId"]][0]["label"] == "4 tbsp"
    assert any("three ladle pours" in b for b in guess["basis"])


def test_the_quest_stores_the_new_ladder_and_validates():
    it = item(kind="katori", cue="visual_amount", phrase="gajar", ingredient="gajar")
    it.update({"id": "a02", "levelN": 2, "status": "needs_seal", "aiGuess": None})
    qb._apply_estimate(it, {"value": 7, "unit": "katori", "confidence": "medium"}, None, 0.15)
    assert "ladder" not in it["aiGuess"] and it["status"] == "ai_estimated"
    assert it["aiGuess"]["rungId"] in [r["id"] for r in it["ladder"]]
    assert it["aiGuess"]["ladderRungs"] == len(it["ladder"]) == 5
    assert any(r["value"] >= 6 for r in it["ladder"])


# ---- what the deployed run on the real clip showed (2026-12-18): Nova said "one ladle pour" of ghee and "one katori" of carrots ---------

def test_scoops_of_a_ladle_are_counted_by_the_model_and_converted_by_code():
    assert estimator.hint_litres({"value": 1, "unit": "ladle"}) == pytest.approx(0.045)     # 3 tbsp
    assert estimator.hint_litres({"value": 3, "unit": "ladle"}) == pytest.approx(0.135)
    assert estimator.hint_litres({"value": 1, "unit": "cup"}) == pytest.approx(0.24)
    it = item(kind="spoon", cue="visual_amount", phrase="ghee", ingredient="ghee")
    it.update({"id": "a01", "levelN": 1})
    guess = estimator.estimate(it, {"value": 1, "unit": "ladle", "confidence": "high", "how": "one ladle pour of ghee"})
    assert guess["label"] == "3 tbsp", "the real clip's ghee is 3 to 4 tbsp, not 1"


def test_an_unconfirmed_katori_estimate_gets_a_scale_wide_enough_to_reach_a_heap():
    narrow = estimator.ladder_around("katori", 0.15, 0.15)           # 1 katori, narrow
    wide = estimator.ladder_around("katori", 0.15, 0.15, wide=True)
    assert 1 in [r["value"] for r in wide], "the estimate itself stays on the scale"
    assert max(r["value"] for r in wide) >= 6, "a heap of carrots (about 7 katori) can be written down"
    assert max(r["value"] for r in wide) / min(r["value"] for r in wide) > 2 * max(r["value"] for r in narrow) / max(r["value"] for r in narrow)
    assert [r["value"] for r in wide] == sorted(r["value"] for r in wide) and len(wide) == 5


def test_the_wide_scale_always_contains_the_estimate_whatever_the_size_or_seed():
    for katori in (0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8):   # below half a katori the unit is tablespoons (pick_unit)
        for seed in range(6):
            built = estimator.ladder_around("katori", katori * 0.15, 0.15, seed, wide=True)
            assert built and len(built) == 5, (katori, seed)
            assert katori in [r["value"] for r in built], (katori, seed, _labels(built))


def test_spoons_are_never_widened_and_an_agreeing_family_keeps_the_narrow_scale():
    assert estimator.ladder_around("spoon", 0.06, 0.15, 0, wide=True) == estimator.ladder_around("spoon", 0.06, 0.15, 0)
    it = item(kind="katori", cue="visual_amount", phrase="gajar", ingredient="gajar")
    it.update({"id": "a02", "levelN": 2})
    alone = estimator.estimate(it, {"value": 1, "unit": "katori", "confidence": "high"})
    agreed = estimator.estimate(it, {"value": 1, "unit": "katori", "confidence": "high"}, {"visual_amount|gajar": 0.15})
    assert max(r["value"] for r in alone["ladder"]) >= 6
    assert max(r["value"] for r in agreed["ladder"]) <= 2, "the family already confirmed about this much"


def test_the_models_own_sentence_checks_its_number_for_ladles_and_cups():
    assert estimator.vessel_litres("one ladle pour of ghee")[0] == pytest.approx(0.045)
    assert estimator.vessel_litres("three level ladles of ghee")[0] == pytest.approx(0.135)
    assert estimator.vessel_litres("half a cup of sugar")[0] == pytest.approx(0.12)
    assert estimator.vessel_litres("2 cups of milk")[0] == pytest.approx(0.48)
    assert estimator.vessel_litres("one katori of grated carrots") is None   # a katori's size is Dadi's, never the table's
    assert estimator.vessel_litres("three tablespoons of sugar") is None and estimator.vessel_litres(None) is None
    it = item(kind="spoon", cue="visual_amount", phrase="ghee", ingredient="ghee")
    it.update({"id": "a01", "levelN": 1})
    # exactly what the deployed Nova returned for the real clip
    g = estimator.estimate(it, {"value": 1, "unit": "tbsp", "confidence": "high", "how": "one ladle pour of ghee"})
    assert g["label"] == "3 tbsp" and any("kitchen size table" in b for b in g["basis"])
    # a real estimate in spoons is left alone, even when it differs from the table: only "the count went in as the number" is fixed
    ok = estimator.estimate(it, {"value": 4, "unit": "tbsp", "confidence": "high", "how": "three ladle pours of ghee"})
    assert ok["label"] == "4 tbsp" and not any("kitchen size table" in b for b in ok["basis"])
    ok = estimator.estimate(it, {"value": 3, "unit": "tbsp", "confidence": "high", "how": "one ladle pour of ghee"})
    assert ok["label"] == "3 tbsp" and not any("kitchen size table" in b for b in ok["basis"])


def test_a_handful_of_nuts_never_gets_the_wide_katori_scale():
    it = item(kind="handful", cue="visual_amount", phrase="dry fruits", ingredient="dry fruits")
    it.update({"id": "a06", "levelN": 6})
    g = estimator.estimate(it, {"value": 1, "unit": "handful", "confidence": "high"})
    assert max(r["value"] for r in g["ladder"]) <= 2, [r["label"] for r in g["ladder"]]
