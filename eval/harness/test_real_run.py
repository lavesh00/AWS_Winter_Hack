"""scripts/real_run.py on synthetic files in a temp folder. Proves the wiring; says nothing about accuracy on real speech."""
import importlib.util
import json
from pathlib import Path

_root = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("real_run", _root / "scripts" / "real_run.py")
rr = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(rr)

WORDS = ["pehle", "kadhai", "mein", "thoda", "sa", "ghee", "daalo", "phir", "gajar", "daalo", "aur", "chalaao"]


def _raw():
    items, t = [], 0.2
    for w in WORDS:
        items.append({"type": "pronunciation", "start_time": f"{t:.2f}", "end_time": f"{t + .4:.2f}", "alternatives": [{"content": w, "confidence": "0.9"}]})
        t += 0.5
    return {"results": {"language_code": "hi-IN", "items": items,
                        "audio_segments": [{"id": 0, "transcript": " ".join(WORDS), "start_time": "0.2", "end_time": f"{t:.2f}", "items": list(range(len(items)))}]}}


GT = {"schema": "thodasa.groundtruth.v2", "clipId": "c", "labeller": "draft", "provenance": "assistant_draft",
      "ingredients": [{"name": "ghee", "quantityKind": None, "quantity": None, "atS": 3.0}, {"name": "gajar", "atS": 4.5}],
      "unconfirmed": [{"candidate": "?", "atS": 5}],
      "steps": [{"order": 1, "text": "ghee", "startS": 2, "endS": 4, "cues": []}, {"order": 2, "text": "gajar", "startS": 4, "endS": 6.5, "cues": []}]}


def _folder(tmp_path, *, transcribe=True, video=True, truth=True):
    d = tmp_path / "uploads" / "real"; d.mkdir(parents=True)
    if transcribe: (d / "transcribe.json").write_text(json.dumps(_raw()), encoding="utf-8")
    v = tmp_path / "uploads" / "clip.mp4"
    if video: v.write_bytes(b"not a real mp4")
    if truth: (d / "c.groundtruth.draft.json").write_text(json.dumps(GT), encoding="utf-8")
    return d, v


def test_it_says_everything_that_is_missing_and_runs_nothing(tmp_path, capsys):
    d, v = _folder(tmp_path, transcribe=False, video=False, truth=False)
    assert rr.main(["--dir", str(d), "--video", str(v)]) == 1
    out = capsys.readouterr().out
    assert "transcribe.json" in out and "clip the transcript was made from" in out and "No labels" in out
    assert not list(d.glob("*.quest.json"))


def test_a_file_that_is_not_a_transcribe_result_is_caught(tmp_path, capsys):
    d, v = _folder(tmp_path)
    (d / "transcribe.json").write_text(json.dumps({"status": "COMPLETED"}), encoding="utf-8")
    assert rr.main(["--dir", str(d), "--video", str(v)]) == 1
    assert "not a Transcribe result" in capsys.readouterr().out


def test_a_full_run_writes_the_quest_and_report_and_names_the_label_gaps(tmp_path, capsys):
    d, v = _folder(tmp_path)
    assert rr.main(["--dir", str(d), "--video", str(v), "--title", "T"]) == 0
    out = capsys.readouterr().out
    assert (d / "real-clip.quest.json").exists() and (d / "report.md").exists() and (d / "report.json").exists()
    assert "Claimable: **NO**" in out and "not 'hand_labelled'" in out and "no referenceTranscript" in out
    assert "1 unidentified item" in out and "no ingredient has a quantityKind" in out


def test_a_reviewed_file_wins_over_the_draft(tmp_path):
    d, v = _folder(tmp_path)
    (d / "c.groundtruth.json").write_text(json.dumps({**GT, "provenance": "hand_labelled"}), encoding="utf-8")
    assert rr.find_truth(d).name == "c.groundtruth.json"
