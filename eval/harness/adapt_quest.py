"""Turn the app's quest JSON (thodasa.quest.v1) into a prediction (thodasa.prediction.v1) the metrics can score.

Evaluation conventions, stated here because they are choices, not facts about the app:
  * An amount counts as ABSTAINED when the app's own confidence in it is `low` (or it has no estimate). The app never refuses to show a
    number; it labels it. Treating "low" as "unsure" is how we test whether its own confidence means anything.
  * A sealed amount (Dadi's tap) is her answer; otherwise the AI estimate is used.
  * claimedAtS is where the app says the amount was added: the visual range start if the video was read, else the spoken range start.
"""
from __future__ import annotations

import json
import sys


def _rung(a: dict) -> tuple[dict | None, str, str]:
    sealed = (a.get("keeperSealed") or {}).get("rungId")
    g = a.get("aiGuess") or {}
    rid = sealed or g.get("rungId")
    r = next((x for x in a.get("ladder", []) if x["id"] == rid), None)
    return r, ("high" if sealed else g.get("confidence", "low")), ("dadi" if sealed else g.get("source", "none"))


def from_quest(q: dict, arm: str, clip_id: str | None = None) -> dict:
    ings, seen = [], set()
    for a in q.get("andaaz", []):
        if a.get("status") == "rejected" or not a.get("ingredient"):
            continue
        r, conf, src = _rung(a)
        rng = a.get("visualRange") or a.get("audioRange") or {}
        ings.append({"name": a["ingredient"], "quantity": None if not r else {"value": r["value"], "unit": r["unit"]},
                     "abstained": conf == "low" or r is None, "confidence": conf, "source": src, "claimedAtS": rng.get("startS")})
        seen.add(a["ingredient"])
    steps = []
    for L in q.get("levels", []):
        if L.get("status") == "rejected":
            continue
        if L.get("ingredient") and L["ingredient"] not in seen and L.get("category") == "add":
            rng = L.get("visualRange") or L.get("audioRange") or {}
            ings.append({"name": L["ingredient"], "quantity": None, "abstained": True, "confidence": "low", "source": "none", "claimedAtS": rng.get("startS")})
            seen.add(L["ingredient"])
        rng = L.get("visualRange") or L.get("audioRange") or L.get("clip") or {}
        cp = L.get("checkpoint")
        mid = None if not rng else round((rng["startS"] + rng["endS"]) / 2, 3)
        steps.append({"order": L["n"], "text": L.get("instruction") or L.get("title", ""), "startS": rng.get("startS"), "endS": rng.get("endS"),
                      "cues": [] if not cp else [{"text": cp["text"], "atS": mid}]})
    return {"schema": "thodasa.prediction.v1", "arm": arm, "clipId": clip_id or q.get("questId"), "ingredients": ings, "steps": steps,
            "claims": [], "latencyS": None, "costUsd": None}


if __name__ == "__main__":
    src, arm = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "app")
    print(json.dumps(from_quest(json.load(open(src, encoding="utf-8")), arm), ensure_ascii=False, indent=2))
