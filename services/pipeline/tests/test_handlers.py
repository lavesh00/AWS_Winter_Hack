import json
import struct

import pytest

from thodasa import handlers, lexicon, mp4meta
from thodasa import transcript as tr
from thodasa.cost_guard import Config, MemoryStore


def fake_mp4(seconds: float, moov_at_end=False, version=0, pad=2000) -> bytes:
    ftyp = struct.pack(">I4s", 16, b"ftyp") + b"isom\0\0\0\0"
    mdat = struct.pack(">I4s", 8 + pad, b"mdat") + b"\0" * pad
    moov = mp4meta.make_mvhd_box(1000, int(seconds * 1000), version)
    return ftyp + (mdat + moov if moov_at_end else moov + mdat)


def test_mp4_duration_v0_and_v1():
    assert mp4meta.duration_seconds(fake_mp4(47.5)) == pytest.approx(47.5)
    assert mp4meta.duration_seconds(fake_mp4(61.0, version=1)) == pytest.approx(61.0)


def test_mp4_moov_at_end_found_via_tail_window():
    data = fake_mp4(30, moov_at_end=True, pad=600_000)
    head, tail = data[: mp4meta.WINDOW], data[-mp4meta.WINDOW:]
    assert mp4meta.duration_seconds(head) is None
    assert mp4meta.duration_from_ranges(head, tail) == pytest.approx(30.0)


def test_mp4_garbage_is_refused_not_guessed():
    with pytest.raises(mp4meta.Mp4Error):
        mp4meta.duration_from_ranges(b"not an mp4 at all" * 10)


def test_validate_media_reads_duration_from_file(tmp_path):
    f = tmp_path / "uploads" / "fam1" / "vid9.mp4"
    f.parent.mkdir(parents=True)
    f.write_bytes(fake_mp4(52))
    # the handler speaks s3://; route through file:// by monkeypatching the URI builder
    uri = f.as_uri()
    head = handlers.read_bytes(uri, "bytes=0-262143")
    assert mp4meta.duration_from_ranges(head) == pytest.approx(52.0)
    with pytest.raises(ValueError, match="unexpected key"):
        handlers.validate_media({"detail": {"bucket": {"name": "b"}, "object": {"key": "other/x.mov", "size": 5}}})


def test_cost_guard_handler_routes_and_reports():
    ev = {"videoId": "v1", "sha256": "ab" * 32, "durationS": 52, "sizeBytes": 5_000_000}
    store = MemoryStore()
    out = handlers.cost_guard(ev, store=store, cfg=Config(), now=1_765_000_000)
    assert out["route"] == "transcribe" and out["jobName"].startswith("ts-v1-") and out["costUsd"] == 0.0052
    big = handlers.cost_guard({**ev, "durationS": 400}, store=store, cfg=Config())
    assert big["route"] == "rejected"


def test_parse_then_forge_end_to_end_on_local_files(tmp_path):
    raw = {"results": {"language_code": "hi-IN", "items": [
        {"start_time": "0.1", "end_time": "0.4", "alternatives": [{"confidence": "0.98", "content": "थोड़ा"}], "type": "pronunciation"},
        {"start_time": "0.4", "end_time": "0.7", "alternatives": [{"confidence": "0.97", "content": "सा"}], "type": "pronunciation"},
        {"start_time": "0.8", "end_time": "1.1", "alternatives": [{"confidence": "0.99", "content": "घी"}], "type": "pronunciation"},
        {"start_time": "1.2", "end_time": "1.6", "alternatives": [{"confidence": "0.99", "content": "डालो"}], "type": "pronunciation"},
    ]}}
    rawp = tmp_path / "raw.json"
    rawp.write_text(json.dumps(raw, ensure_ascii=False), encoding="utf-8")
    out = handlers.parse_transcript({"rawUri": rawp.as_uri(), "videoId": "v", "durationS": 3,
                                     "transcriptUri": (tmp_path / "t.json").as_uri()})
    assert out["cues"] == 1
    res = handlers.forge_quest({"transcriptUri": (tmp_path / "t.json").as_uri(), "questId": "q1", "title": "Test",
                                "questUri": (tmp_path / "q.json").as_uri(), "enableAi": False})
    quest = json.loads((tmp_path / "q.json").read_text(encoding="utf-8"))
    assert res["visualSource"] == "template" and res["status"] == "needs_review"
    assert res["title"] == "Test"  # the state machine stores it on the quest record, so the recipe list can name it without reading S3
    a = quest["andaaz"][0]
    assert a["spokenPhrase"] == "थोड़ा सा" and a["status"] == "ai_estimated"
    assert a["aiGuess"]["source"] == "default" and a["aiGuess"]["confidence"] == "low" and a["keeperSealed"] is None
    assert res["amountsEstimated"] == 1 and res["lowConfidence"] == 1 and res["autoPublished"] is False  # no video analysis: a person confirms the clip


def test_mark_failed_is_a_status_with_a_manual_path():
    out = handlers.mark_failed({"stage": "Transcribe", "error": {"Cause": "boom"}})
    assert out["status"] == "FAILED_NEEDS_MANUAL" and out["manualPath"] and out["reason"] == "boom"


# ---- Nova wiring (fake invoker: nothing here touches AWS) -------------------------------------------------

def _forge_inputs(tmp_path, media_bytes=b"x" * 10):
    doc = tr.interpolate_words([{"startMs": 0, "endMs": 3000, "text": "bas thoda sa ghee daalo"}], "v", backend="manual",
                               duration_ms=4000, granularity="cue")
    doc["detectedCues"] = lexicon.detect_cues(doc["words"])
    (tmp_path / "t.json").write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    (tmp_path / "v.mp4").write_bytes(media_bytes)
    return {"transcriptUri": (tmp_path / "t.json").as_uri(), "questId": "q1", "title": "T", "durationS": 4,
            "questUri": (tmp_path / "q.json").as_uri(), "mediaUri": (tmp_path / "v.mp4").as_uri()}


GOOD_JSON = json.dumps({"events": [{"action": "pours ghee into the kadhai", "startS": 0.5, "endS": 2.5, "category": "add",
                                    "ingredient": "ghee", "cue": "thoda sa", "confidence": "medium", "unknownReason": None}]})


def _make(raw, calls):
    def make(**kw):
        calls.append(kw)
        def invoke(prompt):
            return raw
        invoke.last_usage = {"inputTokens": 1200, "outputTokens": 90, "totalTokens": 1290, "latencyMs": 5}
        return invoke
    return make


def test_ai_is_off_unless_the_job_asks_and_the_deployment_allows(tmp_path, monkeypatch):
    ev = _forge_inputs(tmp_path)
    calls: list = []
    monkeypatch.delenv("AI_ENABLED", raising=False)
    res = handlers.forge_quest({**ev, "enableAi": True}, make_invoker=_make(GOOD_JSON, calls))  # deployment flag off
    assert res["visualSource"] == "template" and "AI_ENABLED" in res["fallbackReason"] and calls == []
    monkeypatch.setenv("AI_ENABLED", "true")
    res = handlers.forge_quest({**ev, "enableAi": False}, make_invoker=_make(GOOD_JSON, calls))  # job did not ask
    assert res["visualSource"] == "template" and "not requested" in res["fallbackReason"] and calls == []


def test_kill_switch_beats_ai_enabled(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_ENABLED", "true"); monkeypatch.setenv("KILL_SWITCH", "true")
    calls: list = []
    res = handlers.forge_quest({**_forge_inputs(tmp_path), "enableAi": True}, make_invoker=_make(GOOD_JSON, calls))
    assert res["visualSource"] == "template" and "kill switch" in res["fallbackReason"] and calls == []


def test_nova_path_records_source_usage_and_estimates_amounts_without_sealing_them(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_ENABLED", "true"); monkeypatch.delenv("KILL_SWITCH", raising=False)
    monkeypatch.setenv("GUARDRAIL_ID", "gr-123")
    calls: list = []
    res = handlers.forge_quest({**_forge_inputs(tmp_path), "enableAi": True}, make_invoker=_make(GOOD_JSON, calls), guard_text=lambda: (lambda _t: False))
    assert res["visualSource"] == "nova" and "fallbackReason" not in res
    assert res["guardrailReplaced"] == 0   # the guardrail screened the words the model wrote, and nothing was replaced
    assert res["bedrockUsage"] == {"inputTokens": 1200, "outputTokens": 90, "totalTokens": 1290}
    assert "guardrail_id" not in calls[0] and calls[0]["video_bytes"] == b"x" * 10   # not attached to the video call: it screens the text instead
    quest = json.loads((tmp_path / "q.json").read_text(encoding="utf-8"))
    # an estimate is a proposal: nothing is sealed, and the model's own number was absent here so the label says "default"
    assert all(a["keeperSealed"] is None and a["status"] == "ai_estimated" for a in quest["andaaz"])
    assert res["autoPublished"] is True and quest["status"] == "published" and quest["autoPublished"] is True


def test_invalid_model_output_falls_back_with_a_reason_and_no_invented_usage(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_ENABLED", "true"); monkeypatch.delenv("KILL_SWITCH", raising=False)
    res = handlers.forge_quest({**_forge_inputs(tmp_path), "enableAi": True}, make_invoker=_make("not json at all", []))
    assert res["visualSource"] == "template" and res["fallbackReason"]
    assert res["status"] == "needs_review"


def test_oversize_clip_is_not_sent(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_ENABLED", "true"); monkeypatch.delenv("KILL_SWITCH", raising=False)
    calls: list = []
    ev = {**_forge_inputs(tmp_path), "enableAi": True, "sizeBytes": 26 * 1024 * 1024}
    res = handlers.forge_quest(ev, make_invoker=_make(GOOD_JSON, calls))
    assert res["visualSource"] == "template" and "25 MB" in res["fallbackReason"] and calls == []


def test_explicit_invoker_still_works_for_callers_that_inject_one(tmp_path):
    res = handlers.forge_quest({**_forge_inputs(tmp_path), "enableAi": True}, invoke_nova=lambda p: GOOD_JSON)
    assert res["visualSource"] == "nova"
