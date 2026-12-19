"""Whisper backend (D-061). No model is loaded anywhere here: segments are written by hand.
That proves the plumbing and the repairs, not Whisper's accuracy on real Hindi (unmeasured)."""
import pytest

from thodasa import handlers, lexicon, whisper_backend as wb
from thodasa import transcript as tr
from thodasa.cost_guard import Config, MemoryStore, decide

ASSET = {"videoId": "v1", "sha256": "ab" * 32, "durationS": 20, "sizeBytes": 3_000_000}


def w(word, s, e, p=0.9):
    return {"word": word, "start": s, "end": e, "probability": p}


SEGMENTS = [
    {"start": 0.1, "end": 1.4, "text": " थोड़ा सा घी डालो", "words": [
        w(" थोड़ा", 0.1, 0.4), w(" सा", 0.4, 0.7), w(" घी", 0.8, 1.0), w(" डालो", 1.0, 1.4)]},
    {"start": 2.0, "end": 3.0, "text": " चुटकी भर हल्दी", "words": [
        w(" चुटकी", 2.0, 2.3), w(" भर", 2.3, 2.5), w(" हल्दी", 2.6, 3.0)]},
]


def test_segments_become_a_valid_transcript_v1():
    doc = wb.to_transcript(SEGMENTS, "v1", 20_000)
    assert doc["schema"] == tr.SCHEMA and doc["backend"] == "whisper" and doc["timing_granularity"] == "word"
    assert [x["text"] for x in doc["words"]][:3] == ["थोड़ा", "सा", "घी"]
    assert doc["words"][0]["startMs"] == 100 and doc["words"][3]["endMs"] == 1400
    assert doc["cost"]["estimateUsd"] == 0.0
    assert wb.WORD_TIME_WARNING in doc["warnings"]          # the honest limit travels with the data
    assert doc["segments"][0]["text"] == "थोड़ा सा घी डालो"
    assert lexicon.detect_cues(doc["words"]), "the same lexicon that reads Transcribe output must find thoda sa"


def test_overlap_and_overrun_are_repaired_and_reported_never_zeroed():
    segs = [{"start": 0, "end": 5, "text": "a b c", "words": [
        w("a", 1.0, 1.5), w("b", 0.9, 1.2),      # starts before the previous word
        w("c", 4.9, 6.5)]}]                      # runs past a 5 s clip
    doc = wb.to_transcript(segs, "v1", 5000)
    starts = [x["startMs"] for x in doc["words"]]
    assert starts == sorted(starts) and doc["words"][1]["startMs"] == 1000
    assert doc["words"][2]["endMs"] == 5000
    assert any("adjusted" in x for x in doc["warnings"])


def test_a_word_with_no_time_is_dropped_not_given_zero():
    segs = [{"start": 0, "end": 2, "text": "x y", "words": [w("x", None, None), w("y", 1.0, 1.2)]}]
    doc = wb.to_transcript(segs, "v1", 5000)
    assert [x["text"] for x in doc["words"]] == ["y"] and doc["words"][0]["startMs"] == 1000
    assert any("dropped" in x for x in doc["warnings"])


def test_word_after_the_clip_ends_is_dropped():
    doc = wb.to_transcript([{"start": 0, "end": 9, "text": "a b", "words": [w("a", 1, 1.2), w("b", 8, 8.5)]}], "v1", 5000)
    assert [x["text"] for x in doc["words"]] == ["a"]


def test_silence_gives_an_empty_but_valid_transcript():
    doc = wb.to_transcript([], "v1", 5000)
    assert doc["words"] == [] and doc["segments"] == [] and doc["text"] == ""


def test_initial_prompt_is_the_kitchen_vocabulary_without_hyphens():
    p = wb.initial_prompt()
    assert "थोड़ा सा" in p and "-" not in p and "घी" in p


# ---------------------------------------------------------------- the Lambda handler


def _event(tmp_path):
    media = tmp_path / "uploads" / "fam" / "v1.mp4"
    media.parent.mkdir(parents=True)
    media.write_bytes(b"not a real mp4: the fake transcriber never decodes it")
    return {"mediaUri": media.as_uri(), "transcriptUri": (tmp_path / "t" / "v1.json").as_uri(),
            "videoId": "v1", "durationS": 20.0}


def test_handler_writes_transcript_with_cues_and_cleans_up_its_temp_file(tmp_path):
    seen = {}

    def fake(path, duration_ms):
        import os
        seen["path"], seen["ms"] = path, duration_ms
        assert os.path.exists(path)                 # the clip is on disk while the model runs
        return SEGMENTS, 3.0

    ev = _event(tmp_path)
    out = handlers.transcribe_whisper(ev, transcribe=fake)
    import os
    assert seen["ms"] == 20_000 and not os.path.exists(seen["path"])
    assert out["backend"] == "whisper" and out["cues"] >= 1 and out["transcriptUri"] == ev["transcriptUri"]
    doc = handlers.read_json(out["transcriptUri"])
    assert doc["schema"] == tr.SCHEMA and doc["detectedCues"] and "suggestedCues" in doc


def test_handler_fails_loudly_when_the_model_is_not_deployed(tmp_path, monkeypatch):
    monkeypatch.delenv("WHISPER_MODEL_PATH", raising=False)
    with pytest.raises(RuntimeError, match="WHISPER_MODEL_PATH"):
        handlers.transcribe_whisper(_event(tmp_path))


def test_whisper_transcript_goes_through_forge_like_a_transcribe_one(tmp_path):
    ev = _event(tmp_path)
    t = handlers.transcribe_whisper(ev, transcribe=lambda p, ms: (SEGMENTS, 3.0))
    q = handlers.forge_quest({"transcriptUri": t["transcriptUri"], "questId": "q-v1", "questUri": (tmp_path / "q.json").as_uri(),
                              "durationS": 20, "title": "t"})
    assert q["status"] and q["levels"] >= 1


# ---------------------------------------------------------------- routing and cache


def test_whisper_backend_routes_to_whisper_only_when_enabled():
    on = decide(ASSET, Config(transcription_backend="whisper", fallback_chain=("whisper", "manual"), enable_whisper=True),
                MemoryStore(), "2026-12", "2026-12-17")
    assert on["route"] == "whisper" and on["costUsd"] == 0.0
    off = decide(ASSET, Config(transcription_backend="whisper", fallback_chain=("whisper", "manual"), enable_whisper=False),
                 MemoryStore(), "2026-12", "2026-12-17")
    assert off["route"] == "manual"


def test_whisper_and_transcribe_never_share_a_cache_entry():
    a = decide(ASSET, Config(transcription_backend="whisper", fallback_chain=("whisper", "manual"), enable_whisper=True),
               MemoryStore(), "2026-12", "2026-12-17")
    b = decide(ASSET, Config(), MemoryStore(), "2026-12", "2026-12-17")
    assert a["cacheKey"] != b["cacheKey"] and "|whisper|" in a["cacheKey"]
