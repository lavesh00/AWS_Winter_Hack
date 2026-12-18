"""scripts/forge_real.py on a synthetic Transcribe result. Proves the wiring only; says nothing about accuracy on real speech."""
import importlib.util
import json
from pathlib import Path

_spec = importlib.util.spec_from_file_location("forge_real", Path(__file__).resolve().parents[3] / "scripts" / "forge_real.py")
fr = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(fr)


def _raw():
    words = ["pehle", "kadhai", "mein", "thoda", "sa", "ghee", "daalo", "phir", "gajar", "daalo", "aur", "chalaao"]
    items, t = [], 0.2
    for w in words:
        items.append({"type": "pronunciation", "start_time": f"{t:.2f}", "end_time": f"{t + .4:.2f}", "alternatives": [{"content": w, "confidence": "0.9"}]})
        t += 0.5
    return {"results": {"language_code": "hi-IN", "items": items,
                        "audio_segments": [{"id": 0, "transcript": " ".join(words), "start_time": "0.2", "end_time": f"{t:.2f}", "items": list(range(len(items)))}]}}


def test_a_transcribe_result_becomes_a_transcript_only_quest_with_timed_steps():
    quest, doc = fr.forge(_raw(), "t1", "Test halwa", 7000)
    assert quest["provenance"]["visualSource"] == "template" and quest["scripted"] is False and quest["sourceType"] == "LIVE_UPLOAD"
    assert quest["status"] != "published" and quest["levels"]
    assert all(a["status"] != "sealed" for a in quest["andaaz"])          # nothing is Dadi's until she taps
    assert all(fr.at(L)[0] is not None and fr.at(L)[1] == "spoken" for L in quest["levels"])


def test_the_report_flags_a_clip_that_does_not_match_the_transcript(tmp_path, capsys):
    q, d = fr.forge(_raw(), "t1", "Test halwa", 30000)
    text = fr.report(q, d, 30000)
    assert "may be a different clip" in text and "AI estimates" in text
    assert "not the same clip" in fr.report(q, d, 3000)


def test_main_writes_next_to_the_input_and_prints_ascii(tmp_path, capsys):
    src = tmp_path / "uploads" / "t.json"; src.parent.mkdir(); src.write_text(json.dumps(_raw()), encoding="utf-8")
    assert fr.main(["--transcribe-json", str(src), "--quest-id", "t1"]) == 0
    assert (src.parent / "t1.quest.json").exists() and "Wrote" in capsys.readouterr().out
