"""The first real clip (Dadi's gajar ka halwa, 59 s) gave levels called just "add" and "stir", the carrot and sugar steps
no amount, and amounts hung on stirring. These tests build a quest from the REAL Transcribe output of that clip.

The visual events below are written by hand to match what happens in the clip: Nova's raw reply was not saved, so this does
not claim to be a Nova result. It checks what the builder does with events like the ones Nova returned.
"""
import json
from pathlib import Path

from jsonschema import Draft202012Validator

from thodasa import aligner, lexicon, nova, quest_builder as qb, transcript as tr

ROOT = Path(__file__).resolve().parents[3]
SCHEMA = json.loads((ROOT / "contracts/quest.schema.json").read_text(encoding="utf-8"))

SEGMENTS = [
    (0.0, 3.7, "देखो बेटा पहले कढ़ाई में थोड़ा सा घी डालो ।"), (6.8, 9.4, "इतना ही अब गाजर डालो"),
    (12.3, 18.8, "अब चलाते-रहो धनी आंच पे जब तक रंग बदल ना जाए ।"), (21.6, 24.0, "अब दूध डालो एक कटोरी ।"),
    (25.7, 27.0, "चलाते-रहो ।"), (30.5, 33.4, "अब चीनी डालो 15 से"), (34.1, 35.9, "ज्यादा मीठा नहीं करना ।"),
    (39.1, 41.0, "चुटकी-भर इलायची डालो ।"), (41.7, 43.5, "खुशबू आने तक बुनो ।"), (44.2, 46.6, "गाढ़ा होने तो बोलो ।"),
    (47.6, 49.7, "और गैस बंद कर दो ।"), (50.5, 52.0, "थोड़ा ड्राई फ्रूट डाल दो ।"), (53.7, 55.4, "बस बन गया आपका ।"),
]


def ev_(action, a, b, cat, ing=None, hint=None, look=None):
    return {"action": action, "startS": a, "endS": b, "category": cat, "ingredient": ing, "cue": None, "confidence": "medium",
            "unknownReason": None, "lookFor": look, "amountHint": hint}


ev = ev_
H = lambda v, u: {"value": v, "unit": u, "confidence": "medium"}  # noqa: E731
# Terse on purpose: this is the shape of the reply that produced levels titled "add" and "stir".
TERSE = [
    ev("add", 2, 5, "add", "ghee", H(2, "tbsp")), ev("add", 6, 10, "add", "carrot", H(1.5, "katori")),
    ev("stir", 11, 20, "stir", look="carrot turns orange"), ev("add", 21, 25, "add", "milk", H(1, "katori")),
    ev("stir", 26, 29, "stir"), ev("add", 30, 36, "add", "sugar", H(2, "tbsp")), ev("add", 38, 42, "add", "cardamom", H(0.25, "tsp")),
    ev("stir", 43, 49, "stir", look="mixture thickens"), ev("other", 47, 50, "other"), ev("add", 50, 56, "add", "dry fruit", H(1, "handful")),
]


def build(events):
    segs = [{"startMs": int(a * 1000), "endMs": int(b * 1000), "text": t} for a, b, t in SEGMENTS]
    doc = tr.interpolate_words(segs, "v", backend="transcribe", duration_ms=59000, granularity="word")
    cues = lexicon.detect_cues(doc["words"])
    al = aligner.align(cues, events, tr.tolerance_ms(doc) / 1000)
    return qb.build_quest("q-real", "Gajar ka halwa", doc, cues, events, al, "nova", auto_amounts=True)


def test_a_bare_verb_from_the_model_becomes_a_sentence_a_cook_can_follow():
    q = build(TERSE)
    titles = [L["title"] for L in q["levels"]]
    assert "add" not in titles and "stir" not in titles
    assert titles[0] == "Add the ghee" and titles[2] == "Keep stirring"
    assert all(len(L["instruction"].split()) >= 2 for L in q["levels"])


def test_a_full_sentence_from_the_model_is_kept_as_it_is():
    events = [dict(e) for e in TERSE]
    events[0] = ev("pour ghee into the kadhai", 2, 5, "add", "ghee", H(2, "tbsp"))
    assert build(events)["levels"][0]["title"] == "Pour ghee into the kadhai"


def test_every_step_that_adds_an_ingredient_has_an_amount_and_no_other_step_does():
    q = build(TERSE)
    for L in q["levels"]:
        if L["category"] == "add":
            assert L["andaazRefs"], f"step {L['n']} adds {L['ingredient']} but has no amount"
        else:
            assert not L["andaazRefs"], f"step {L['n']} ({L['category']}) must not have an amount"
    by_level = {a["levelN"]: a for a in q["andaaz"]}
    sugar = next(L for L in q["levels"] if L["ingredient"] == "sugar")  # Dadi said nothing vague about the sugar; the video shows how much
    assert by_level[sugar["n"]]["status"] == "ai_estimated" and by_level[sugar["n"]]["keeperSealed"] is None  # Dadi still has to verify
    assert by_level[sugar["n"]]["origin"] == "video" and by_level[sugar["n"]]["aiGuess"]["source"] == "visual"


def test_without_a_reading_from_the_video_nothing_is_invented():
    events = [dict(e) for e in TERSE]
    events[5] = ev("add", 30, 36, "add", "sugar", None)  # the video model could not read how much sugar
    q = build(events)
    assert next(L for L in q["levels"] if L["ingredient"] == "sugar")["andaazRefs"] == []


def test_the_quest_still_matches_its_contract_and_opens_for_play():
    q = build(TERSE)
    Draft202012Validator(SCHEMA).validate(q)
    assert q["title"] == "Gajar ka halwa"


def test_the_prompt_asks_for_a_sentence_a_dish_name_and_one_ingredient_per_step():
    p = nova.build_prompt({"segments": [{"startMs": 0, "endMs": 1000, "text": "x"}]}, [])
    assert "ONE complete instruction" in p and "Never a single word" in p
    assert "dish" in p and "one event per ingredient" in p and "never add" in p


def test_the_dish_name_the_model_gives_is_carried_out():
    reply = '{"dish": "Gajar ka halwa", "events": [{"action": "Pour ghee into the kadhai", "startS": 1, "endS": 4, "category": "add", "ingredient": "ghee"}]}'
    out = nova.analyse(lambda _p: reply, {"segments": []}, [], 10)
    assert out["source"] == "nova" and out["dish"] == "Gajar ka halwa"


# ---- the real Nova reply for this clip (one Converse call on the stored upload, new prompt) -----------------------------
NOVA_REPLY = json.loads((Path(__file__).parent / "fixtures" / "nova_halwa_reply.json").read_text(encoding="utf-8"))


def build_from_nova(suggested=None):
    out = nova.analyse(lambda _p: json.dumps(NOVA_REPLY), {"segments": []}, [], 59)
    events = qb.tidy_events(out["events"])
    segs = [{"startMs": int(a * 1000), "endMs": int(b * 1000), "text": t} for a, b, t in SEGMENTS]
    doc = tr.interpolate_words(segs, "v", backend="transcribe", duration_ms=59000, granularity="word")
    cues = lexicon.detect_cues(doc["words"])
    al = aligner.align(cues, events, tr.tolerance_ms(doc) / 1000)
    return out, qb.build_quest("q-real", out["dish"], doc, cues, events, al, "nova", auto_amounts=True, suggested=suggested)


def test_the_real_nova_reply_becomes_seven_clean_steps_named_after_the_dish():
    out, q = build_from_nova()
    assert out["dish"] == "Gajar ka Halwa" and q["title"] == "Gajar ka Halwa"
    assert [L["title"] for L in q["levels"]] == [
        "Pour ghee into the kadhai", "Add the grated carrots", "Add milk to the kadhai", "Add sugar to the kadhai",
        "Add cardamom powder to the kadhai", "Stir the mixture in the kadhai", "Add dry fruits to the kadhai"]
    Draft202012Validator(SCHEMA).validate(q)
    assert q["status"] == "published" and q["autoPublished"] is True


def test_each_ingredient_step_has_exactly_one_amount_and_the_stir_has_none():
    _out, q = build_from_nova()
    for L in q["levels"]:
        assert len(L["andaazRefs"]) == (1 if L["category"] == "add" else 0), (L["n"], L["title"], L["andaazRefs"])
    by_level = {a["levelN"]: a for a in q["andaaz"]}
    assert by_level[2]["cueId"] == "bas_itna" and by_level[2]["ingredient"] == "carrots"   # "itna ... gajar daalo" is about the carrots, not the ghee
    assert by_level[1]["cueId"] == "thoda_sa" and by_level[1]["ingredient"] == "ghee"
    assert by_level[3]["cueId"] == "ek_katori" and by_level[3]["aiGuess"]["source"] == "spoken"
    assert all(a["status"] == "ai_estimated" and a["keeperSealed"] is None for a in q["andaaz"])


def test_a_stir_the_model_saw_inside_an_add_step_is_folded_into_it_not_made_a_new_step():
    ev = [ev_("Add the grated carrots", 8, 20, "add", "carrots"), ev_("Stir on a low flame until they change colour", 13, 20, "stir"), ev_("Turn off the gas", 21, 22, "other")]
    tidy = qb.tidy_events(ev)
    assert len(tidy) == 2 and tidy[1]["action"] == "Turn off the gas"
    assert tidy[0]["action"] == "Add the grated carrots, then stir on a low flame until they change colour"


def test_words_the_guardrail_refuses_never_reach_a_step_and_no_step_is_lost():
    events = [dict(e) for e in NOVA_REPLY["events"]]
    events[3]["action"] = "Add sugar and insult the cook"   # pretend the check refuses this sentence
    events[1]["lookFor"] = "something refused"
    out, replaced = nova.screen_events(events, lambda t: "insult" in t or "refused" in t)
    assert replaced == 2 and len(out) == len(events)
    assert out[3]["action"] == "add" and out[1]["lookFor"] is None
    assert qb.step_text(out[3]) == "Add the sugar"          # the builder writes a clean sentence from the category and ingredient
    assert nova.screen_events(events, lambda t: False)[1] == 0


def test_a_spoken_phrase_next_to_a_step_that_already_has_its_amount_does_not_become_a_second_one():
    q = build_from_nova(suggested=[{"text": "थोड़ा ड्राई", "pattern": "x", "reason": "r", "suggestedLadder": "spoon", "startMs": 50500, "endMs": 51500}])[1]
    dry = [L for L in q["levels"] if L.get("ingredient") == "dry fruits"][0]
    assert len(dry["andaazRefs"]) == 1, "one amount per adding step"
    assert [c["status"] for c in q["candidates"]] == ["dismissed"]   # settled on the record, so it never blocks the automatic publish
    assert q["status"] == "published" and q["autoPublished"] is True


def test_amounts_the_size_of_the_real_clip_can_be_written_down_and_stay_valid():
    """In the real clip the ghee is a few ladle pours, the carrots fill a big kadhai and the sugar is about half a cup. The old ladders
    topped out at 4 tbsp and 2 katori, so the AI's amounts were wrong by construction. Hints at the real sizes must now be kept."""
    real = [dict(e) for e in TERSE]
    real[0] = ev("add", 2, 5, "add", "ghee", H(4, "tbsp"))
    real[1] = ev("add", 6, 10, "add", "carrot", H(7, "katori"))
    real[5] = ev("add", 30, 36, "add", "sugar", H(8, "tbsp"))
    q = build(real)
    Draft202012Validator(SCHEMA).validate(q)
    by_ing = {a["ingredient"]: a for a in q["andaaz"] if a["ingredient"]}
    assert by_ing["ghee"]["aiGuess"]["label"] == "4 tbsp"
    assert by_ing["carrot"]["aiGuess"]["label"] in ("6 katori", "8 katori")  # 7 katori sits between two round numbers
    assert by_ing["sugar"]["aiGuess"]["label"] == "8 tbsp"
    for a in by_ing.values():
        labels = {r["id"]: r["label"] for r in a["ladder"]}
        assert a["aiGuess"]["rungId"] in labels and 4 <= len(a["ladder"]) <= 8
        assert a["aiGuess"]["label"] == labels[a["aiGuess"]["rungId"]]
