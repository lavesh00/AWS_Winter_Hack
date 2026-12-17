import json
from pathlib import Path

import pytest

from thodasa import quest_builder as qb
from thodasa.measures import DEFAULT_KATORI_L, MAX_RUNGS, SPOON_ML, add_rung, to_liters, valid_katori
from thodasa.quest_builder import LADDERS, _ladder

ROOT = Path(__file__).resolve().parents[3]
V = json.loads((ROOT / "contracts" / "measures-vectors.json").read_text(encoding="utf-8"))
LADDERS_FILE = json.loads((ROOT / "contracts" / "ladders.json").read_text(encoding="utf-8"))


def test_constants_match_the_shared_file():
    assert SPOON_ML == V["spoonMl"] and DEFAULT_KATORI_L == V["defaultKatoriL"]


@pytest.mark.parametrize("c", V["toLiters"], ids=lambda c: f"{c['value']} {c['unit']}")
def test_to_liters_vectors(c):
    got = to_liters(c["value"], c["unit"], c["katoriL"])
    if c["liters"] is None:
        assert got is None
    else:
        assert got == pytest.approx(c["liters"], abs=1e-9)


@pytest.mark.parametrize("c", V["addRung"], ids=lambda c: c["name"])
def test_add_rung_vectors(c):
    ladder = _ladder(c["ladder"])
    if not c["ok"]:
        with pytest.raises(ValueError):
            add_rung(ladder, c["value"], c["unit"])
        return
    out, rung = add_rung(ladder, c["value"], c["unit"])
    assert [r["id"] for r in out] == c["order"]
    assert (rung["id"], rung["label"], rung["custom"]) == (c["newId"], c["newLabel"], True)


def test_ladders_file_is_what_the_code_uses():
    for kind, rungs in LADDERS_FILE.items():
        assert [(r["label"], r["value"], r["unit"]) for r in rungs] == LADDERS[kind]


def test_original_ladder_untouched_and_cap_enforced():
    ladder = _ladder("spoon")
    snap = json.dumps(ladder)
    out, _ = add_rung(ladder, 6, "tbsp")
    assert json.dumps(ladder) == snap and len(out) == len(ladder) + 1
    for v in (5, 7, 8):
        out, _ = add_rung(out, v, "tbsp")
    assert len(out) == MAX_RUNGS
    with pytest.raises(ValueError):
        add_rung(out, 10, "tbsp")


def test_katori_range():
    assert [valid_katori(x) for x in (0.04, 0.05, 0.15, 0.5, 0.51)] == [False, True, True, True, False]


# ---- the quest-level action ---------------------------------------------------------------------------

def sample():
    from thodasa.forge import forge_from_script
    script = json.loads((ROOT / "fixtures" / "synthetic" / "gajar-halwa.script.json").read_text(encoding="utf-8"))
    return forge_from_script(script, "q-m")[0]


def test_add_choice_on_a_quest_then_seal_it():
    q = sample()
    a = q["andaaz"][0]
    q2 = qb.add_choice(q, a["id"], 6, "tbsp")
    added = q2["andaaz"][0]["ladder"]
    assert len(added) == len(a["ladder"]) + 1 and added[-1]["custom"] is True and q2["revision"] == q["revision"] + 1
    assert len(a["ladder"]) == 4  # the original is untouched
    q3 = qb.seal_andaaz(q2, a["id"], added[-1]["id"], "dadi", "t")  # the new rung can be sealed
    assert q3["andaaz"][0]["keeperSealed"]["rungId"] == added[-1]["id"]


def test_add_choice_refused_when_sealed_published_or_unknown():
    q = sample()
    a = q["andaaz"][0]
    sealed = qb.seal_andaaz(q, a["id"], "r1", "dadi", "t")
    with pytest.raises(ValueError):
        qb.add_choice(sealed, a["id"], 6, "tbsp")
    with pytest.raises(ValueError):
        qb.add_choice({**q, "status": "published"}, a["id"], 6, "tbsp")
    with pytest.raises(ValueError):
        qb.add_choice(q, "nope", 6, "tbsp")
