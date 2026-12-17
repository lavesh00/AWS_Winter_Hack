import copy

import pytest

from thodasa import transcript as tr
from thodasa.cost_guard import job_name


def item(word, s, e, conf="0.99", alts=None):
    a = [{"confidence": conf, "content": word}]
    for w, c in alts or []:
        a.append({"confidence": c, "content": w})
    return {"start_time": str(s), "end_time": str(e), "alternatives": a, "type": "pronunciation"}


RAW = {
    "jobName": "ts-demo-abcdef12", "status": "COMPLETED",
    "results": {
        "language_code": "hi-IN",
        "transcripts": [{"transcript": "थोड़ा सा घी डालो ।"}],
        "items": [
            item("थोड़ा", 0.10, 0.52), item("सा", 0.52, 0.80),
            item("घी", 0.95, 1.20, conf="0.55", alts=[("घी", "0.91")]),
            item("डालो", 1.30, 1.70),
            {"alternatives": [{"confidence": "0.0", "content": "।"}], "type": "punctuation"},
        ],
        "audio_segments": [{"id": 0, "transcript": "थोड़ा सा घी डालो।", "start_time": "0.10", "end_time": "1.70", "items": [0, 1, 2, 3]}],
    },
}


def test_parse_word_times_and_punctuation():
    doc = tr.parse_transcribe(RAW, "demo", duration_ms=2000)
    assert doc["schema"] == tr.SCHEMA and doc["timing_granularity"] == "word"
    assert [w["startMs"] for w in doc["words"]] == [100, 520, 950, 1300]
    assert doc["words"][-1]["text"].endswith("।")  # punctuation attached to previous word
    assert doc["segments"][0]["startMs"] == 100


def test_alternative_used_only_when_more_confident():
    doc = tr.parse_transcribe(RAW, "demo", duration_ms=2000)
    ghee = doc["words"][2]
    assert ghee["usedAlternative"] is True and ghee["confidence"] == pytest.approx(0.91)
    raw2 = copy.deepcopy(RAW)
    raw2["results"]["items"][2]["alternatives"][1]["confidence"] = "0.30"
    assert tr.parse_transcribe(raw2, "demo", duration_ms=2000)["words"][2]["usedAlternative"] is False


def test_missing_time_is_dropped_never_zero():
    raw = copy.deepcopy(RAW)
    del raw["results"]["items"][1]["start_time"]
    doc = tr.parse_transcribe(raw, "demo", duration_ms=2000)
    assert len(doc["words"]) == 3
    assert all(w["startMs"] > 0 for w in doc["words"])
    assert any("no timestamp" in w for w in doc["warnings"])


@pytest.mark.parametrize("mutate,msg", [
    (lambda r: r["results"]["items"][0].update(start_time="-0.5"), "negative"),
    (lambda r: r["results"]["items"][0].update(start_time="0.9", end_time="0.5"), "reversed"),
    (lambda r: r["results"]["items"][1].update(start_time="0.02", end_time="0.30"), "non-monotonic"),
    (lambda r: r["results"]["items"][3].update(end_time="9.0"), "after media duration"),
])
def test_bad_times_rejected(mutate, msg):
    raw = copy.deepcopy(RAW)
    mutate(raw)
    with pytest.raises(tr.TranscriptError, match=msg):
        tr.parse_transcribe(raw, "demo", duration_ms=2000)


def test_interpolation_is_monotonic_and_flags_widened_tolerance():
    doc = tr.interpolate_words([{"startMs": 0, "endMs": 4000, "text": "ek do teen chaar"}], "v", "lex", 4000)
    starts = [w["startMs"] for w in doc["words"]]
    assert starts == sorted(starts) and doc["words"][-1]["endMs"] == 4000
    assert tr.tolerance_ms(doc) == 1500


def test_job_name_is_idempotent_and_safe():
    a = job_name("vid 1/2", "deadbeefcafe0000")
    assert a == job_name("vid 1/2", "deadbeefcafe0000") and "/" not in a and " " not in a
