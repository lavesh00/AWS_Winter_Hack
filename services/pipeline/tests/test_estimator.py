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


def test_a_hint_far_outside_the_ladder_is_clipped_and_low_confidence_even_if_the_model_is_sure():
    # 6 tbsp (90 ml) on a spoon ladder that tops out at 4 tbsp: the live demo showed this as a clean figure
    e = estimator.estimate(item(), {"value": 6, "unit": "tbsp", "confidence": "high"})
    assert e["source"] == "visual" and e["confidence"] == "low" and e["label"] == "4 tbsp"
    assert any("outside the range" in b for b in e["basis"])
    # ... and a family record that agrees with it cannot lift it back up
    e2 = estimator.estimate(item(), {"value": 6, "unit": "tbsp", "confidence": "high"}, {"thoda_sa|ghee": 0.09})
    assert e2["confidence"] == "low"


def test_a_hint_just_inside_or_at_the_end_of_the_ladder_keeps_its_confidence():
    e = estimator.estimate(item(), {"value": 4, "unit": "tbsp", "confidence": "high"})
    assert (e["label"], e["confidence"]) == ("4 tbsp", "medium")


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
