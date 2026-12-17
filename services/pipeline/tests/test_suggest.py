import json
from pathlib import Path

import pytest

from thodasa import forge, quest_builder as qb
from thodasa.lexicon import detect_cues, words_from_text
from thodasa.suggest import suggest_candidates

SCRIPT = Path(__file__).resolve().parents[3] / "fixtures" / "synthetic" / "gajar-halwa.script.json"


def sugg(text: str) -> list[dict]:
    w = words_from_text(text)
    return suggest_candidates(w, detect_cues(w))


# Phrases the lexicon does NOT list. Each should be suggested, with the right shape.
MISSED = [
    ("kuch boondein pani daalo", "kuch boondein", "opener_noun"),
    ("कुछ बूँदें नींबू", "कुछ बूँदें", "opener_noun"),
    ("thode se kaju daalo", "thode se kaju", "opener_noun"),
    ("swad anusar namak", "swad anusar", "by_feel"),
    ("apne hisaab se mirch", "apne hisaab se", "by_feel"),
    ("jitna ghee chahiye utna", "jitna ghee chahiye utna", "by_feel"),
    ("adha katori doodh", "adha katori", "half_unit"),
    ("do teen chammach cheeni", "do teen chammach", "range_unit"),
    ("glass bhar paani", "glass bhar", "x_bhar"),
]


@pytest.mark.parametrize("text,phrase,pattern", MISSED)
def test_suggests_phrases_the_lexicon_misses(text, phrase, pattern):
    got = sugg(text)
    assert [(c["text"], c["pattern"]) for c in got] == [(phrase, pattern)], got
    assert detect_cues(words_from_text(text)) == [] or pattern == "opener_noun"  # lexicon alone did not claim it


@pytest.mark.parametrize("text", [
    "gajar ko kaddukas karo", "doodh ubaal lo", "kal subah milte hain", "pyaaz kaato",
    "pani daal do teen minute", "pani se bhar do", "ek tukda adrak",
])
def test_ordinary_cooking_talk_is_not_flagged(text):
    assert sugg(text) == []


def test_phrases_the_lexicon_already_found_are_not_suggested_again():
    assert sugg("bas thoda sa ghee daalo") == []
    assert sugg("zara si dhaniya daalo") == []  # lexicon catches this one by fuzzy match
    assert sugg("chutki bhar haldi") == []


def test_ladder_hint_follows_the_measure_word():
    assert sugg("adha katori doodh")[0]["suggestedLadder"] == "katori"
    assert sugg("do teen chammach cheeni")[0]["suggestedLadder"] == "spoon"
    assert sugg("kuch boondein pani")[0]["suggestedLadder"] == "pinch"
    assert sugg("swad anusar namak")[0]["suggestedLadder"] == "spoon"  # no unit: default, Keeper picks


def test_times_span_first_to_last_word_and_results_are_deterministic():
    w = words_from_text("pyaaz kaato kuch boondein pani", step_ms=1000)
    c = suggest_candidates(w, detect_cues(w))[0]
    assert (c["startMs"], c["endMs"]) == (w[2]["startMs"], w[3]["endMs"])
    assert suggest_candidates(w, detect_cues(w)) == suggest_candidates(w, detect_cues(w))


# ---- quest flow: a suggestion blocks publishing until the Keeper decides --------------------------------

def forged():
    script = json.loads(SCRIPT.read_text(encoding="utf-8"))
    return forge.forge_from_script(script, "q-test")


def with_missed_phrase():
    """The scripted recipe with one extra spoken phrase that the lexicon does not list."""
    script = json.loads(SCRIPT.read_text(encoding="utf-8"))
    seg = script["segments"][1]
    seg["text"] = seg["text"] + " kuch boondein nimbu"
    return forge.forge_from_script(script, "q-test")


def sealed_everything(q):
    for a in q["andaaz"]:
        if a["status"] == "needs_seal":
            q = qb.seal_andaaz(q, a["id"], a["ladder"][1]["id"], "dadi", "2026-12-16T00:00:00Z")
    return q


def test_a_suggestion_blocks_publish_until_added_or_dismissed():
    q, _doc, _log = with_missed_phrase()
    open_ = [c for c in q["candidates"] if c["status"] == "suggested"]
    assert any("kuch boondein" in c["text"] for c in open_)
    q = sealed_everything(q)
    ok, reasons = qb.can_publish(q)
    assert not ok and any("might be a vague amount" in r for r in reasons)
    for c in open_:
        q = qb.dismiss_candidate(q, c["id"])
    assert qb.can_publish(q) == (True, [])
    assert q["status"] == "ready"


def test_adding_a_suggestion_makes_a_sealable_amount_that_blocks_until_sealed():
    q, _d, _l = with_missed_phrase()
    q = sealed_everything(q)
    cand = next(c for c in q["candidates"] if "kuch boondein" in c["text"])
    for other in [c for c in q["candidates"] if c["status"] == "suggested" and c["id"] != cand["id"]]:
        q = qb.dismiss_candidate(q, other["id"])
    q = qb.promote_candidate(q, cand["id"], "pinch", "nimbu")
    added = q["andaaz"][-1]
    assert (added["origin"], added["cueId"], added["status"], added["ingredient"], added["aiGuess"]) == ("suggested", "keeper_added", "needs_seal", "nimbu", None)
    assert added["id"] in next(L for L in q["levels"] if L["n"] == added["levelN"])["andaazRefs"]
    ok, reasons = qb.can_publish(q)
    assert not ok and any("not sealed by the Keeper" in r for r in reasons)
    q = qb.seal_andaaz(q, added["id"], added["ladder"][0]["id"], "dadi", "2026-12-16T00:00:00Z")
    assert qb.can_publish(q) == (True, [])


def test_decisions_cannot_be_replayed_or_invented():
    q, _d, _l = with_missed_phrase()
    cid = next(c["id"] for c in q["candidates"] if c["status"] == "suggested")
    q2 = qb.dismiss_candidate(q, cid)
    with pytest.raises(ValueError):
        qb.dismiss_candidate(q2, cid)
    with pytest.raises(ValueError):
        qb.promote_candidate(q2, cid, "spoon")
    with pytest.raises(ValueError):
        qb.promote_candidate(q, "c99", "spoon")
    with pytest.raises(ValueError):
        qb.promote_candidate(q, cid, "bucket")  # not a known ladder


def test_manual_add_for_something_nobody_caught():
    q, _d, _l = forged()
    n_before = len(q["andaaz"])
    q = qb.add_manual_amount(q, "  ek aadh chammach  ", 2, "spoon", "cheeni")
    a = q["andaaz"][-1]
    assert len(q["andaaz"]) == n_before + 1 and a["spokenPhrase"] == "ek aadh chammach" and a["origin"] == "keeper_added"
    assert a["keeperSealed"] is None and a["aiGuess"] is None and q["status"] == "needs_review"
    with pytest.raises(ValueError):
        qb.add_manual_amount(q, "   ", 2, "spoon")
    with pytest.raises(ValueError):
        qb.add_manual_amount(q, "x", 99, "spoon")


def test_original_quest_is_not_mutated():
    q, _d, _l = with_missed_phrase()
    snap = json.dumps(q, sort_keys=True)
    qb.dismiss_candidate(q, next(c["id"] for c in q["candidates"] if c["status"] == "suggested"))
    assert json.dumps(q, sort_keys=True) == snap


def test_old_quests_without_a_candidates_field_still_gate():
    q, _d, _l = forged()
    q.pop("candidates")
    assert isinstance(qb.can_publish(q)[0], bool)
