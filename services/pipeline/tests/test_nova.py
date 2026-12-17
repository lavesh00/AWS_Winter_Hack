import json

import pytest

from thodasa import nova

TRANSCRIPT = {"segments": [{"startMs": 0, "endMs": 5000, "text": "thoda sa ghee daalo"}]}
CUES = [{"text": "thoda sa", "startMs": 0, "endMs": 800, "kind": "quantity"}]
GOOD = {"events": [{"action": "Pour ghee", "startS": 0.5, "endS": 4.0, "category": "add", "ingredient": "ghee",
                    "cue": "thoda sa", "confidence": "medium", "unknownReason": None}]}


def seq(*replies):
    it = iter(replies)
    def invoke(prompt):
        r = next(it)
        if isinstance(r, Exception):
            raise r
        return r
    return invoke


def test_valid_json_in_code_fence():
    out = nova.analyse(seq("```json\n" + json.dumps(GOOD) + "\n```"), TRANSCRIPT, CUES, 10)
    assert out["source"] == "nova" and out["attempts"] == 1 and out["events"][0]["action"] == "Pour ghee"


@pytest.mark.parametrize("bad", [
    "I could not tell what is happening.",                       # no JSON at all
    '{"events": [{"action": "x", "startS": 3, "endS": 1}]}',      # end before start (and short action)
    '{"events": "nope"}',                                          # wrong type
    '{"events": [{"action": "Pour ghee", "startS": 1, "endS": 99}]}',  # beyond clip length
    '{"events": [{"action": "Pour ghee", "startS": 1, "endS": 2, "category": "boil"}]}',  # bad enum
])
def test_malformed_output_retries_once_then_falls_back_to_template(bad):
    out = nova.analyse(seq(bad, bad), TRANSCRIPT, CUES, 10)
    assert out["source"] == "template" and out["attempts"] == 2
    assert out["events"][0]["unknownReason"].startswith("visual analysis unavailable")
    assert out["events"][0]["category"] == "other" and out["events"][0]["confidence"] is None


def test_retry_recovers_after_one_bad_reply():
    out = nova.analyse(seq("not json", json.dumps(GOOD)), TRANSCRIPT, CUES, 10)
    assert out["source"] == "nova" and out["attempts"] == 2


def test_throttle_goes_straight_to_fallback():
    out = nova.analyse(seq(RuntimeError("ThrottlingException")), TRANSCRIPT, CUES, 10)
    assert out["source"] == "template" and "invoke failed" in out["reason"]


def test_prompt_asks_for_an_amount_hint_but_never_for_temperature_time_or_safety():
    p = nova.build_prompt(TRANSCRIPT, CUES)
    assert "[1] 0.0-5.0s thoda sa ghee daalo" in p
    assert "amountHint" in p and "Never state a temperature, a cook time or a safety claim" in p and "no audio" in p


def test_amount_hint_is_validated_and_a_bad_unit_is_rejected():
    ok = nova.parse_model_json('{"events":[{"action":"ghee","startS":0,"endS":2,"amountHint":{"value":2,"unit":"tbsp","confidence":"medium"}}]}')
    assert ok.events[0].amountHint.unit == "tbsp"
    with pytest.raises(Exception):
        nova.parse_model_json('{"events":[{"action":"ghee","startS":0,"endS":2,"amountHint":{"value":2,"unit":"gallon"}}]}')
    with pytest.raises(Exception):
        nova.parse_model_json('{"events":[{"action":"ghee","startS":0,"endS":2,"amountHint":{"value":-1,"unit":"tsp"}}]}')


def _seg(a, b, text):
    return {"startMs": int(a * 1000), "endMs": int(b * 1000), "text": text}


def test_a_sentence_that_transcribe_split_is_one_step():
    segs = [_seg(0, 4, "फिर चीनी डालो और उसे 15 से"), _seg(4.3, 8, "20 मिनट तक चलाते रहो।"), _seg(9, 12, "अब इलायची डालो।")]
    ev = nova.template_events({"segments": segs}, [])
    assert [e["action"] for e in ev] == ["फिर चीनी डालो और उसे 15 से 20 मिनट तक चलाते रहो।", "अब इलायची डालो।"]
    assert ev[0]["startS"] == 0 and ev[0]["endS"] == 8


def test_a_real_pause_or_a_finished_sentence_keeps_steps_apart():
    segs = [_seg(0, 4, "घी डालो।"), _seg(4.2, 8, "गाजर डालो।"), _seg(8.5, 12, "फिर चलाओ और"), _seg(20, 24, "दूध डालो।")]  # 8 s silence
    assert len(nova.template_events({"segments": segs}, [])) == 4


def test_merging_never_makes_an_action_longer_than_the_limit():
    long = "शब्द " * 28 + "और"  # ~140 chars, no sentence end
    segs = [_seg(0, 5, long), _seg(5.2, 9, "और चलाओ।")]
    assert all(len(e["action"]) <= 160 for e in nova.template_events({"segments": segs}, []))


def test_a_transcript_with_no_punctuation_is_left_alone():
    segs = [_seg(0, 3, "घी डालो"), _seg(3.2, 6, "गाजर डालो"), _seg(6.4, 9, "चलाओ")]
    assert len(nova.template_events({"segments": segs}, [])) == 3
