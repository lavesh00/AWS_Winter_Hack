import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from thodasa import aligner, quest_builder as qb
from thodasa.forge import forge_from_script

ROOT = Path(__file__).resolve().parents[3]
SCRIPT = json.loads((ROOT / "fixtures/synthetic/gajar-halwa.script.json").read_text(encoding="utf-8"))
SCHEMA = json.loads((ROOT / "contracts/quest.schema.json").read_text(encoding="utf-8"))


def dismiss_open(q):
    """The sample has one phrase the lexicon does not list; the Keeper must decide on it before publishing."""
    for c in q.get("candidates", []):
        if c["status"] == "suggested":
            q = qb.dismiss_candidate(q, c["id"])
    return q


@pytest.fixture(scope="module")
def forged():
    return forge_from_script(SCRIPT, "q-sample-gajar-halwa")


def test_quest_matches_contract_schema(forged):
    quest, _doc, _log = forged
    Draft202012Validator(SCHEMA).validate(quest)


def test_every_level_has_evidence_and_nothing_is_invented(forged):
    quest, _doc, _log = forged
    assert len(quest["levels"]) == 7
    for L in quest["levels"]:
        assert L["quote"], f"level {L['n']} has no transcript quote"
        assert L["visualRange"]
    for a in quest["andaaz"]:
        assert a["aiGuess"] is None and a["keeperSealed"] is None and a["status"] == "needs_seal"


def test_vague_quantities_become_rounds_with_four_rung_ladders(forged):
    quest, _doc, _log = forged
    cues = {a["cueId"] for a in quest["andaaz"]}
    assert {"thoda_sa", "bas_itna", "ek_katori", "andaaz_se", "chutki_bhar"} <= cues
    assert all(len(a["ladder"]) == 4 for a in quest["andaaz"])
    assert next(a for a in quest["andaaz"] if a["cueId"] == "chutki_bhar")["ladderKind"] == "pinch"


def test_timer_comes_from_dadis_step_length_only(forged):
    quest, _doc, _log = forged
    stir = next(L for L in quest["levels"] if L["category"] == "stir" and L["ingredient"] == "gajar")
    assert stir["timerSec"] == 12 and stir["timerSource"] == "dadi_step_length"
    assert all(L["timerSec"] is None for L in quest["levels"] if L["category"] == "add")


def test_doneness_cue_becomes_checkpoint_labelled_as_hint(forged):
    quest, _doc, _log = forged
    cps = [L["checkpoint"] for L in quest["levels"] if L["checkpoint"]]
    assert cps and all(c["label"] == "visual match hint" for c in cps)


def test_cannot_publish_until_every_amount_is_sealed(forged):
    quest, _doc, _log = forged
    ok, reasons = qb.can_publish(quest)
    assert not ok and any("not sealed" in r for r in reasons)
    q = quest
    for a in quest["andaaz"]:
        q = qb.seal_andaaz(q, a["id"], "r2", "keeper-sub-1", "2026-12-16T10:00:00Z")
    ok, reasons = qb.can_publish(q)
    assert not ok and any("might be a vague amount" in r for r in reasons)  # sealed everything, one suggestion still open
    q = dismiss_open(q)
    ok, reasons = qb.can_publish(q)
    assert ok, reasons
    assert q["status"] == "ready" and q["revision"] == quest["revision"] + len(quest["andaaz"]) + 1


def test_seal_rejects_rung_not_on_ladder(forged):
    quest, _doc, _log = forged
    with pytest.raises(ValueError):
        qb.seal_andaaz(quest, quest["andaaz"][0]["id"], "r9", "k", "t")


def test_keeper_can_reject_a_level_and_publish_without_it(forged):
    quest, _doc, _log = forged
    q = quest
    for a in quest["andaaz"]:
        q = qb.seal_andaaz(q, a["id"], "r1", "k", "t")
    q = dismiss_open(q)
    q = qb.keeper_edit_level(q, 7, reject=True)
    assert qb.can_publish(q)[0] and q["levels"][-1]["status"] == "rejected"


def test_template_fallback_forces_keeper_review_of_every_level():
    from thodasa import nova
    quest, _doc, _log = forge_from_script(SCRIPT, "q-t", invoke_nova=lambda p: "garbage")
    assert quest["provenance"]["visualSource"] == "template"
    assert all(L["status"] == "needs_review" for L in quest["levels"])
    q = quest
    for a in quest["andaaz"]:
        q = qb.seal_andaaz(q, a["id"], "r1", "k", "t")
    assert not qb.can_publish(q)[0]            # sealed amounts alone are not enough
    still, _ = qb.can_publish(
        qb.keeper_edit_level(q, 1, confirm_clip=True))
    assert not still                           # one confirmed level is not enough
    # the template path knows no ingredients, so the Keeper must name them where an amount is involved
    for L in quest["levels"]:
        q = qb.keeper_edit_level(q, L["n"], confirm_clip=True,
                                 ingredient="ghee" if L["andaazRefs"] else None)
    assert not qb.can_publish(q)[0]            # still blocked by the open suggestion
    q = dismiss_open(q)
    assert qb.can_publish(q)[0], qb.can_publish(q)[1]


def test_forge_log_has_all_six_helpers_and_is_honest(forged):
    _q, _d, log = forged
    assert [s["helper"] for s in log] == ["Munshi", "Shabd-Khoji", "Nazar", "Jodi", "Sur", "Pehredar", "Tijori"]
    status = {s["helper"]: s["status"] for s in log}
    assert status["Munshi"] == "fixture" and status["Nazar"] == "fixture"
    assert status["Jodi"] == "ran_local" and status["Sur"] == "not_run"


def test_aligner_reports_speech_only_and_visual_only():
    cues = [{"cueId": "thoda_sa", "kind": "quantity", "text": "thoda sa", "startMs": 40_000, "endMs": 41_000}]
    events = [{"action": "Stir", "startS": 0, "endS": 5, "category": "stir"}]
    al = aligner.align(cues, events)
    assert [a["status"] for a in al] == ["speech_only", "visual_only"]
    assert al[0]["visualRange"] is None and al[0]["offsetS"] is None


def test_aligner_keeps_audio_and_visual_ranges_separate_and_reports_offset():
    cues = [{"cueId": "thoda_sa", "kind": "quantity", "text": "थोड़ा सा", "startMs": 1000, "endMs": 2000}]
    events = [{"action": "Pour ghee", "startS": 3.0, "endS": 6.0, "category": "add", "cue": "थोड़ा सा"}]
    a = aligner.align(cues, events)[0]
    assert a["status"] == "matched" and a["audioRange"] == {"startS": 1.0, "endS": 2.0}
    assert a["visualRange"] == {"startS": 3.0, "endS": 6.0} and a["offsetS"] == 2.0 and a["cueAgreed"]


def test_aligner_flags_ties_for_keeper():
    cues = [{"cueId": "aise", "kind": "reference", "text": "aise", "startMs": 5000, "endMs": 5500}]
    events = [{"action": "A", "startS": 3.0, "endS": 4.0}, {"action": "B", "startS": 3.0, "endS": 4.0}]
    assert aligner.align(cues, events)[0]["status"] == "ambiguous"
