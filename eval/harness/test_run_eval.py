import json
from pathlib import Path

import run_eval

GT = {"schema": "thodasa.groundtruth.v2", "clipId": "c1", "labeller": "XX", "provenance": "synthetic", "katoriMl": 150,
      "ingredients": [{"name": "ghee", "quantityKind": "explicit", "quantity": {"value": 2, "unit": "tbsp"}, "atS": 3},
                      {"name": "cheeni", "quantityKind": "gesture", "measuredMl": 40, "atS": 30}],
      "steps": [{"order": 1, "text": "melt ghee", "startS": 0, "endS": 5, "cues": []},
                {"order": 2, "text": "add sugar", "startS": 28, "endS": 33, "cues": [{"text": "sugar melts to syrup", "atS": 31}]}]}
PRED = {"schema": "thodasa.prediction.v1", "arm": "a", "clipId": "c1",
        "ingredients": [{"name": "ghee", "quantity": {"value": 2, "unit": "tbsp"}, "claimedAtS": 3.2},
                        {"name": "sugar", "quantity": {"value": 3, "unit": "tbsp"}, "abstained": True, "claimedAtS": 31}],
        "steps": [{"order": 1, "text": "melt ghee", "startS": 0, "endS": 5, "cues": []},
                  {"order": 2, "text": "add sugar", "startS": 28, "endS": 33, "cues": [{"text": "sugar melts", "atS": 31}]}],
        "claims": [{"text": "x", "supported": True}]}


def test_report_refuses_to_call_a_synthetic_single_clip_claimable(tmp_path: Path, capsys):
    g, p = tmp_path / "g.json", tmp_path / "p.json"
    g.write_text(json.dumps(GT)); p.write_text(json.dumps(PRED))
    assert run_eval.main(["--truth", str(g), "--arm", f"a=c1:{p}"]) == 0
    out = capsys.readouterr().out
    assert "Claimable: **NO**" in out and "95% CI" in out and "anecdote" in out
    assert "Quantity within 25%, explicit" in out and "1.00 (1/1" in out      # ghee: exact
    assert "Cue captured on the correct step | 1.00 (1/1" in out
