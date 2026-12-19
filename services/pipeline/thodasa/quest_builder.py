"""Quest builder: deterministic. Turns alignments into levels and Thoda Sa? items.

AI proposes (visual events and an amount reading). Code decides structure and snaps the reading to a rung. Dadi has the last word.
 - amounts: with auto_amounts=True (the upload pipeline) every vague-quantity cue gets an "AI estimate" (estimator.py) and the
   item is status "ai_estimated". Dadi confirms or corrects it later; only her tap makes it "sealed". With auto_amounts=False
   (the manual path and tests) a cue becomes an andaaz item that needs a Keeper seal and gets no estimate.
 - timers: taken from the length of Dadi's own step (visual range), never from a model.
 - publish: blocked while any level lacks evidence or any required amount is unsealed.
"""
from __future__ import annotations

from copy import deepcopy

from . import estimator
from .measures import DEFAULT_KATORI_L, add_rung

SCHEMA = "thodasa.quest.v1"
MIN_TIMER_S = 10
QUOTE_LEAD_S = 3.0   # how far before a step's hands-action Dadi's words for it may start

# Unit-normalised answer ladders. The Keeper seals one rung; learners guess among the same rungs.
LADDERS: dict[str, list[tuple[str, float, str]]] = {
    "spoon":   [("½ tbsp", 0.5, "tbsp"), ("1 tbsp", 1, "tbsp"), ("2 tbsp", 2, "tbsp"), ("4 tbsp", 4, "tbsp")],
    "pinch":   [("⅛ tsp", 0.125, "tsp"), ("¼ tsp", 0.25, "tsp"), ("½ tsp", 0.5, "tsp"), ("1 tsp", 1, "tsp")],
    "handful": [("¼ katori", 0.25, "katori"), ("½ katori", 0.5, "katori"), ("¾ katori", 0.75, "katori"), ("1 katori", 1, "katori")],
    "katori":  [("½ katori", 0.5, "katori"), ("1 katori", 1, "katori"), ("1½ katori", 1.5, "katori"), ("2 katori", 2, "katori")],
}
CUE_LADDER = {"chutki_bhar": "pinch", "mutthi_bhar": "handful", "ek_chammach": "spoon", "ek_katori": "katori"}
SPICES = ("haldi", "jeera", "hing", "mirch", "namak", "elaichi", "garam masala", "turmeric", "cumin", "salt", "cardamom",
          "dalchini", "cinnamon", "laung", "clove", "ajwain", "kasuri", "methi", "sarson", "mustard", "rai", "masala", "kesar", "saffron",
          "pepper", "chaat", "amchur", "dhaniya powder", "powder")
NUTS = ("kaju", "badam", "almond", "cashew", "pista", "pistachio", "kishmish", "raisin", "akhrot", "walnut", "makhana", "nuts", "dry fruit")
BULK = ("gajar", "carrot", "doodh", "milk", "atta", "flour", "maida", "sooji", "suji", "rava", "besan", "chawal", "rice", "dal", "lentil",
        "paani", "pani", "water", "aloo", "potato", "pyaz", "onion", "tamatar", "tomato", "palak", "spinach", "dahi", "curd", "yogurt",
        "khoya", "mawa", "paneer", "sabzi", "vegetable", "cream", "malai", "coconut", "nariyal", "lauki", "gobi", "matar", "peas", "stock")


def ladder_for(cue_id: str, ingredient: str | None) -> str:
    """Which answer ladder fits. A cue that names its own unit wins; otherwise the ingredient decides, so any recipe works:
    spices are measured in pinches and fractions of a teaspoon, nuts by the handful, bulky things (vegetables, milk, flour) in
    katoris, and everything else (ghee, oil, sugar) by the spoon."""
    if cue_id in CUE_LADDER:
        return CUE_LADDER[cue_id]
    ing = (ingredient or "").lower()
    if any(s in ing for s in SPICES):
        return "pinch"
    if any(s in ing for s in NUTS):
        return "handful"
    if any(s in ing for s in BULK):
        return "katori"
    return "spoon"


def _ladder(kind: str) -> list[dict]:
    return [{"id": f"r{i + 1}", "label": lab, "value": val, "unit": unit}
            for i, (lab, val, unit) in enumerate(LADDERS[kind])]


GENERIC_VERBS = {"add", "stir", "wait", "prep", "prepare", "serve", "pour", "mix", "cook", "other", "chop", "heat", "put", "grate", "cut"}


def step_text(ev: dict) -> str:
    """One readable instruction for a step. The video model is asked for a full sentence; when it answers with a bare verb
    ("add", "stir") the sentence is built here from the category and the ingredient, so a level is never just a word."""
    action = " ".join((ev.get("action") or "").split())
    cat, ing = ev.get("category", "other"), (ev.get("ingredient") or "").strip()
    if len(action.split()) >= 2 and action.lower() not in GENERIC_VERBS:
        return action[0].upper() + action[1:]
    if cat == "add":
        return f"Add the {ing}" if ing else "Add the next ingredient"
    if cat == "stir":
        return "Keep stirring"
    if cat == "wait":
        return "Let it cook"
    if cat == "prep":
        return f"Prepare the {ing}" if ing else "Prepare the ingredients"
    if cat == "serve":
        return "Serve it"
    return action.capitalize() if action and action.lower() not in GENERIC_VERBS else "Next step"


def tidy_events(events: list[dict]) -> list[dict]:
    """Turn the video model's events into steps a cook would count as steps.

    A stir, wait or unnamed event that happens entirely inside the previous event (the model saw "stir the carrots" while it was
    already describing "add the carrots") is not a new step: its words are added to the previous one as "then ...". Events are
    returned in time order, as copies.
    """
    out: list[dict] = []
    for ev in sorted((dict(e) for e in events), key=lambda e: (e["startS"], e["endS"])):
        prev = out[-1] if out else None
        inside = prev is not None and ev["startS"] >= prev["startS"] - 0.5 and ev["endS"] <= prev["endS"] + 1.0
        if inside and ev.get("category") in ("stir", "wait", "other") and not ev.get("ingredient"):
            then = " ".join((ev.get("action") or "").split())
            if len(then.split()) >= 2 and then.lower() not in GENERIC_VERBS and then.lower() not in prev["action"].lower():
                prev["action"] = f"{prev['action'].rstrip('. ')}, then {then[0].lower() + then[1:]}"
            if ev.get("lookFor") and not prev.get("lookFor"):
                prev["lookFor"] = ev["lookFor"]
            continue
        out.append(ev)
    return out


def build_quest(quest_id: str, title: str, transcript: dict, cues: list[dict], events: list[dict],
                alignments: list[dict], visual_source: str, source_type: str = "LIVE_UPLOAD",
                title_hi: str | None = None, scripted: bool = False, suggested: list[dict] | None = None,
                auto_amounts: bool = False, priors: dict | None = None, katori_l: float = DEFAULT_KATORI_L) -> dict:
    segments = transcript.get("segments", [])

    def quote_for(a0: float, a1: float) -> str:
        parts = [s["text"] for s in segments if s["endMs"] / 1000 > a0 and s["startMs"] / 1000 < a1]
        return " ".join(parts)

    order = sorted(range(len(events)), key=lambda i: events[i]["startS"])
    level_of_event = {ev_i: n for n, ev_i in enumerate(order, start=1)}
    event_of_level = {n: events[ev_i] for ev_i, n in level_of_event.items()}
    levels = []
    for ev_i in order:
        ev = events[ev_i]
        n = level_of_event[ev_i]
        dur = ev["endS"] - ev["startS"]
        timer = round(dur) if ev.get("category") in ("stir", "wait") and dur >= MIN_TIMER_S else None
        levels.append({
            "n": n, "title": step_text(ev)[:80], "instruction": step_text(ev), "category": ev.get("category", "other"),
            "ingredient": ev.get("ingredient"), "quote": "", "audioRange": None,
            "visualRange": {"startS": ev["startS"], "endS": ev["endS"]},
            "clip": {"startS": max(0.0, ev["startS"] - 0.5), "endS": ev["endS"] + 0.5},
            "timerSec": timer, "timerSource": "dadi_step_length" if timer else None,
            "andaazRefs": [], "checkpoint": None, "reviewReasons": [], "status": "needs_review",
        })
    if not levels:
        return _finish({"questId": quest_id, "title": title, "levels": [], "andaaz": [], "candidates": []},
                       title_hi, source_type, scripted, transcript, visual_source,
                       ["no levels could be built; use the manual Keeper path"])

    andaaz = []
    hint_of_level: dict[int, dict | None] = {}
    for al in alignments:
        if al["status"] == "visual_only" or al.get("cueId") is None:
            continue
        a0, a1 = al["audioRange"]["startS"], al["audioRange"]["endS"]
        if al["eventIndex"] is not None:
            lvl = levels[level_of_event[al["eventIndex"]] - 1]
        else:  # speech-only: attach to the nearest level in time, and say so
            lvl = min(levels, key=lambda L: abs(((L["visualRange"]["startS"] + L["visualRange"]["endS"]) / 2) - (a0 + a1) / 2))
            lvl["reviewReasons"].append(f"'{al['text']}' has no matching hands-action; check the clip range")
        if al["kind"] == "quantity" and al["eventIndex"] is not None and lvl["andaazRefs"]:
            # "this much" said right after an amount that is already on this step belongs to the NEXT step that adds something
            # ("a little ghee, this much carrot"): speech leads the hands, so the next adding step starts just after it.
            nxt = next((L for L in levels[lvl["n"]:] if L["category"] == "add" and L.get("ingredient") and not L["andaazRefs"]
                        and 0 <= L["visualRange"]["startS"] - a0 <= 6.0), None)
            if nxt is not None:
                lvl = nxt
        rng = lvl["audioRange"] or {"startS": a0, "endS": a1}
        lvl["audioRange"] = {"startS": min(rng["startS"], a0), "endS": max(rng["endS"], a1)}
        if al["status"] == "ambiguous":
            lvl["reviewReasons"].append(f"'{al['text']}' fits two actions; Keeper to pick")
        if al["kind"] == "quantity":
            item_id = f"a{len(andaaz) + 1:02d}"
            kind = ladder_for(al["cueId"], lvl.get("ingredient"))
            if not lvl.get("ingredient"):
                lvl["reviewReasons"].append("ingredient not identified; Keeper to name it")
            andaaz.append({
                "id": item_id, "n": len(andaaz) + 1, "cueId": al["cueId"], "spokenPhrase": al["text"],
                "quote": quote_for(a0, a1), "audioRange": al["audioRange"],
                "visualRange": al["visualRange"], "ingredient": lvl.get("ingredient"),
                "ladderKind": kind, "ladder": _ladder(kind), "aiGuess": None,
                "keeperSealed": None, "status": "needs_seal", "levelN": lvl["n"], "origin": "lexicon",
            })
            lvl["andaazRefs"].append(item_id)
            hint_of_level[lvl["n"]] = event_of_level[lvl["n"]].get("amountHint")
            if auto_amounts:
                _apply_estimate(andaaz[-1], hint_of_level.get(lvl["n"]), priors, katori_l)
        elif al["kind"] == "doneness" and lvl["checkpoint"] is None:
            lvl["checkpoint"] = {"cueId": al["cueId"], "text": al["text"], "label": "visual match hint"}
    for ev_i, ev in enumerate(events):  # what the food looks like at the end of the step, read from the video, never a safety claim
        look = (ev.get("lookFor") or "").strip()
        if not look or ev_i not in level_of_event:
            continue
        lvl = levels[level_of_event[ev_i] - 1]
        if lvl["checkpoint"] is None:
            lvl["checkpoint"] = {"cueId": "visual", "text": look, "label": "visual match hint"}
        else:
            lvl["checkpoint"]["seen"] = look

    for lvl in levels:
        a0 = lvl["audioRange"]["startS"] if lvl["audioRange"] else lvl["visualRange"]["startS"]
        a1 = lvl["audioRange"]["endS"] if lvl["audioRange"] else lvl["visualRange"]["endS"]
        a0 = max(a0, lvl["visualRange"]["startS"] - QUOTE_LEAD_S)  # speech leads the hands a little; it does not belong to the step before
        lvl["quote"] = quote_for(a0, a1)
        if visual_source == "template":
            lvl["reviewReasons"].append("visual analysis unavailable; Keeper confirms the clip range")
        if not lvl["quote"] and not lvl["audioRange"]:
            lvl["reviewReasons"].append("no spoken evidence for this step")
        if any(a["id"] in lvl["andaazRefs"] and a["status"] == "needs_seal" for a in andaaz):
            lvl["reviewReasons"].append("amount needs Dadi's seal")
        _refresh_status(lvl, {a["id"]: a for a in andaaz})

    candidates = []
    temp = {"levels": levels, "andaaz": andaaz}
    if auto_amounts:
        # An ingredient goes in at this step but Dadi said nothing vague about it ("add the carrots"). The video still shows how
        # much, so the step gets an estimated amount too: every step that ADDS something is measurable, and no other step ever is.
        for ev_i, ev in enumerate(events):
            lvl = levels[level_of_event[ev_i] - 1]
            hint = ev.get("amountHint")
            if lvl["category"] != "add" or not lvl.get("ingredient") or lvl["andaazRefs"] or not hint:
                continue
            kind = ladder_for("visual_amount", lvl["ingredient"])
            new_id = _new_amount(temp, lvl["ingredient"], lvl["n"], kind, lvl["ingredient"], lvl["quote"], lvl["audioRange"], "video")
            _apply_estimate(next(a for a in andaaz if a["id"] == new_id), hint, priors, katori_l)
            andaaz[-1]["cueId"] = "visual_amount"
            hint_of_level[lvl["n"]] = hint
    for c in suggested or []:
        a0, a1 = c["startMs"] / 1000, c["endMs"] / 1000
        near = min(levels, key=lambda L: abs(((L["visualRange"]["startS"] + L["visualRange"]["endS"]) / 2) - (a0 + a1) / 2))
        candidates.append({
            "id": f"c{len(candidates) + 1:02d}", "text": c["text"], "pattern": c["pattern"], "reason": c["reason"],
            "quote": quote_for(a0, a1), "audioRange": {"startS": a0, "endS": a1}, "levelN": near["n"],
            "suggestedLadder": c["suggestedLadder"], "status": "suggested", "addedAs": None,
        })
        taken = bool(near["andaazRefs"]) or near["category"] in ("serve", "prep")
        if auto_amounts:  # nobody is there to add or dismiss it, so it is settled here and Dadi can still look at it later
            cand = candidates[-1]
            if taken:   # the step already has its one amount (or adds nothing, D-063): this phrase is the same thing said twice
                cand["status"] = "dismissed"
                continue
            new_id = _new_amount(temp, cand["text"], cand["levelN"], cand["suggestedLadder"], None, cand["quote"], cand["audioRange"], "suggested")
            _apply_estimate(next(a for a in andaaz if a["id"] == new_id), hint_of_level.get(cand["levelN"]), priors, katori_l)
            cand["status"], cand["addedAs"] = "added", new_id
    for lvl in levels:
        _refresh_status(lvl, {a["id"]: a for a in andaaz})
    q = _finish({"questId": quest_id, "title": title, "levels": levels, "andaaz": andaaz, "candidates": candidates},
                title_hi, source_type, scripted, transcript, visual_source, list(transcript.get("warnings", [])))
    if auto_amounts:
        _auto_publish(q)
    return q


def _apply_estimate(item: dict, hint: dict | None, priors: dict | None, katori_l: float) -> None:
    """Fill the AI estimate. The item stays unsealed: only Dadi's tap makes it sealed."""
    guess = estimator.estimate(item, hint, priors, katori_l)
    rebuilt = guess.pop("ladder", None)
    if rebuilt:  # five round numbers around what the video shows, so a big amount can be written down and Dadi can correct either way
        item["ladder"] = rebuilt
    item["aiGuess"] = guess
    item["status"] = "ai_estimated"


def _auto_publish(q: dict) -> None:
    """The upload path has no human in it. If the evidence is complete the quest opens for play, labelled as automatic.

    It is NOT blocked by estimated amounts (that is the point), but it is still blocked by everything else: a step with no
    evidence, an unconfirmed clip range, a missing ingredient. Those stay for a person.
    """
    if q["levels"] and can_publish(q)[0]:
        q["status"] = "published"
        q["autoPublished"] = True
        q["warnings"].append("amounts are AI estimates until Dadi confirms them")
    else:
        q["autoPublished"] = False


def _finish(q: dict, title_hi, source_type, scripted, transcript, visual_source, warnings) -> dict:
    q.update({
        "schema": SCHEMA, "titleHi": title_hi, "sourceType": source_type, "scripted": scripted,
        "provenance": {"transcriptBackend": transcript.get("backend"),
                       "timingGranularity": transcript.get("timing_granularity"),
                       "visualSource": visual_source},
        "warnings": warnings, "status": "needs_review", "revision": 1,
    })
    q["status"] = "ready" if can_publish(q)[0] else "needs_review"
    return q


def _refresh_status(level: dict, andaaz_by_id: dict) -> None:
    """A level is ready only when evidence exists, no review reason is open, and all its amounts are sealed."""
    if level["status"] == "rejected":
        return
    reasons = [r for r in level["reviewReasons"] if r != "amount needs Dadi's seal"]
    unsealed = [r for r in level["andaazRefs"] if andaaz_by_id[r]["status"] == "needs_seal"]
    has_evidence = bool(level["quote"]) or bool(level["audioRange"])
    level["status"] = "ready" if (has_evidence and not reasons and not unsealed) else "needs_review"
    level["reviewReasons"] = reasons + (["amount needs Dadi's seal"] if unsealed else [])


def can_publish(quest: dict) -> tuple[bool, list[str]]:
    reasons: list[str] = []
    live = [L for L in quest["levels"] if L["status"] != "rejected"]
    if not live:
        reasons.append("no levels")
    for L in live:
        if L["status"] != "ready":
            reasons.append(f"level {L['n']} needs review: " + "; ".join(L["reviewReasons"] or ["unresolved"]))
    ref = {r for L in live for r in L["andaazRefs"]}
    for a in quest["andaaz"]:
        if a["id"] in ref and a["status"] == "needs_seal":
            reasons.append(f"amount for '{a['spokenPhrase']}' not sealed by the Keeper")
    for c in quest.get("candidates", []):
        if c["status"] == "suggested":
            reasons.append(f"'{c['text']}' might be a vague amount; add it or dismiss it")
    return (not reasons, reasons)


def seal_andaaz(quest: dict, andaaz_id: str, rung_id: str, keeper_sub: str, sealed_at: str) -> dict:
    """Keeper-only. Returns a new quest dict; caller enforces the KEEPER role."""
    q = deepcopy(quest)
    a = next(x for x in q["andaaz"] if x["id"] == andaaz_id)
    if rung_id not in {r["id"] for r in a["ladder"]}:
        raise ValueError("rung not on this ladder")
    a["keeperSealed"] = {"rungId": rung_id, "sealedBy": keeper_sub, "sealedAt": sealed_at}
    a["status"] = "sealed"
    by_id = {x["id"]: x for x in q["andaaz"]}
    for L in q["levels"]:
        _refresh_status(L, by_id)
    q["revision"] += 1
    q["status"] = "ready" if can_publish(q)[0] else "needs_review"
    return q


def keeper_edit_level(quest: dict, n: int, confirm_clip: bool = False, reject: bool = False,
                      title: str | None = None, instruction: str | None = None,
                      ingredient: str | None = None) -> dict:
    q = deepcopy(quest)
    L = next(x for x in q["levels"] if x["n"] == n)
    if reject:
        L["status"] = "rejected"
    else:
        if title:
            L["title"] = title[:80]
        if instruction:
            L["instruction"] = instruction
        if ingredient:
            L["ingredient"] = ingredient
            L["reviewReasons"] = [r for r in L["reviewReasons"] if not r.startswith("ingredient not identified")]
            for a in q["andaaz"]:
                if a["levelN"] == n and not a["ingredient"]:
                    a["ingredient"] = ingredient
        if confirm_clip:
            L["reviewReasons"] = [r for r in L["reviewReasons"]
                                  if not r.startswith("visual analysis unavailable") and "clip range" not in r
                                  and "fits two actions" not in r]
        _refresh_status(L, {x["id"]: x for x in q["andaaz"]})
    q["revision"] += 1
    q["status"] = "ready" if can_publish(q)[0] else "needs_review"
    return q


def _new_amount(q: dict, phrase: str, level_n: int, ladder_kind: str, ingredient: str | None,
                quote: str, audio: dict, origin: str) -> str:
    if ladder_kind not in LADDERS:
        raise ValueError("unknown ladder")
    phrase = phrase.strip()
    if not phrase:
        raise ValueError("phrase is empty")
    lvl = next((L for L in q["levels"] if L["n"] == level_n), None)
    if lvl is None:
        raise ValueError("no such step")
    item_id = f"a{len(q['andaaz']) + 1:02d}"
    ing = (ingredient or "").strip() or lvl.get("ingredient")
    q["andaaz"].append({
        "id": item_id, "n": len(q["andaaz"]) + 1, "cueId": "keeper_added", "spokenPhrase": phrase[:80], "quote": quote,
        "audioRange": audio, "visualRange": lvl.get("visualRange"), "ingredient": ing, "ladderKind": ladder_kind,
        "ladder": _ladder(ladder_kind), "aiGuess": None, "keeperSealed": None, "status": "needs_seal",
        "levelN": level_n, "origin": origin,
    })
    lvl["andaazRefs"].append(item_id)
    return item_id


def _recount(q: dict) -> dict:
    by_id = {x["id"]: x for x in q["andaaz"]}
    for L in q["levels"]:
        _refresh_status(L, by_id)
    q["revision"] += 1
    if q["status"] != "published":
        q["status"] = "ready" if can_publish(q)[0] else "needs_review"
    return q


def promote_candidate(quest: dict, candidate_id: str, ladder_kind: str, ingredient: str | None = None) -> dict:
    """Keeper-only (caller enforces the role). A suggested phrase becomes a Thoda Sa? amount that still needs her seal."""
    q = deepcopy(quest)
    c = next((x for x in q.get("candidates", []) if x["id"] == candidate_id), None)
    if c is None or c["status"] != "suggested":
        raise ValueError("no such open suggestion")
    c["addedAs"] = _new_amount(q, c["text"], c["levelN"], ladder_kind, ingredient, c["quote"], c["audioRange"], "suggested")
    c["status"] = "added"
    return _recount(q)


def dismiss_candidate(quest: dict, candidate_id: str) -> dict:
    """Keeper-only. 'This is not an amount.' The suggestion stays on record as dismissed."""
    q = deepcopy(quest)
    c = next((x for x in q.get("candidates", []) if x["id"] == candidate_id), None)
    if c is None or c["status"] != "suggested":
        raise ValueError("no such open suggestion")
    c["status"] = "dismissed"
    return _recount(q)


def add_manual_amount(quest: dict, phrase: str, level_n: int, ladder_kind: str, ingredient: str | None = None) -> dict:
    """Keeper-only. For a vague amount the lexicon and the suggester both missed."""
    q = deepcopy(quest)
    lvl = next((L for L in q["levels"] if L["n"] == level_n), None)
    if lvl is None:
        raise ValueError("no such step")
    _new_amount(q, phrase, level_n, ladder_kind, ingredient, lvl["quote"], lvl.get("audioRange") or lvl["visualRange"], "keeper_added")
    return _recount(q)


def add_choice(quest: dict, andaaz_id: str, value: float, unit: str, katori_l: float = DEFAULT_KATORI_L) -> dict:
    """Keeper-only (caller enforces the role). Adds her own answer choice, e.g. 6 tbsp, before the amount is sealed."""
    q = deepcopy(quest)
    if q["status"] == "published":
        raise ValueError("This quest is published. Its choices are locked.")
    a = next((x for x in q["andaaz"] if x["id"] == andaaz_id), None)
    if a is None:
        raise ValueError("No such amount.")
    if a["status"] != "needs_seal":
        raise ValueError("That amount is already sealed. Choices can only be added before sealing.")
    a["ladder"], _rung = add_rung(a["ladder"], value, unit, katori_l)
    q["revision"] += 1
    return q
