"""One command for the real-clip run: check the inputs, forge the quest offline, score it against the labels.

  python scripts/real_run.py              # uses uploads/real/ and uploads/MicrosoftTeams-video.mp4
  python scripts/real_run.py --check      # only say what is missing, run nothing

No AWS call, no network, no spend. Everything it reads and writes is under uploads/ (git-ignored: it holds the family's words).

Inputs (see docs/audit/REAL_RUN.md and docs/audit/LABELLING.md):
  uploads/real/transcribe.json                     the Transcribe result you download from the job you already ran
  uploads/MicrosoftTeams-video.mp4                 the same clip
  uploads/real/dadi-clip1.groundtruth*.json        the labels (the assistant's draft, or your reviewed version)
Outputs: uploads/real/real-clip.quest.json, uploads/real/report.md, uploads/real/report.json
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "eval" / "harness"))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Devanagari on a Windows console

import forge_real  # noqa: E402
import run_eval  # noqa: E402

ARM = "transcript_only"


def find_truth(d: Path) -> Path | None:
    """The reviewed file wins over the draft."""
    for pat in ("*.groundtruth.json", "*.groundtruth.draft.json"):
        hits = sorted(d.glob(pat))
        if hits:
            return hits[0]
    return None


def preflight(d: Path, video: Path, transcribe: Path | None = None) -> tuple[list[str], Path | None]:
    """Everything that stops the run, each with what to do about it. Empty list means go."""
    problems: list[str] = []
    transcribe = transcribe or d / "transcribe.json"
    if not transcribe.exists():
        problems.append(f"Missing {transcribe}: download the Transcribe result for the clip's job (steps in docs/audit/REAL_RUN.md, step 1).")
    else:
        try:
            raw = json.loads(transcribe.read_text(encoding="utf-8"))
            if not isinstance(raw.get("results"), dict) or "items" not in raw["results"]:
                problems.append(f"{transcribe} is JSON but not a Transcribe result (no results.items). Did you save the quest or the status instead?")
        except (OSError, ValueError):
            problems.append(f"{transcribe} could not be read as JSON.")
    if not video.exists():
        problems.append(f"Missing {video}: the clip the transcript was made from.")
    truth = find_truth(d)
    if truth is None:
        problems.append(f"No labels in {d}: expected *.groundtruth.json or *.groundtruth.draft.json (docs/audit/LABELLING.md).")
    return problems, truth


def label_gaps(truth_path: Path) -> list[str]:
    """What is still unfinished in the labels, said plainly, so a number is never read as more than it is."""
    t = json.loads(truth_path.read_text(encoding="utf-8"))
    gaps = []
    if t.get("provenance") != "hand_labelled":
        gaps.append(f"provenance is '{t.get('provenance')}', not 'hand_labelled': the result is an anecdote, never a claim.")
    if not t.get("referenceTranscript"):
        gaps.append("no referenceTranscript: word error rate cannot be computed.")
    ings = t.get("ingredients", [])
    kinds = [i for i in ings if i.get("quantityKind")]
    if not kinds:
        gaps.append("no ingredient has a quantityKind: every quantity metric will read n/a.")
    elif not any(i.get("measuredMl") is not None for i in ings if i.get("quantityKind") == "gesture"):
        gaps.append("no gesture amount has a measuredMl: the 'thoda sa' accuracy has no ground truth.")
    if t.get("unconfirmed"):
        gaps.append(f"{len(t['unconfirmed'])} unidentified item(s) still in 'unconfirmed', so ingredient recall is measured on a partial list.")
    return gaps


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dir", type=Path, default=ROOT / "uploads" / "real")
    ap.add_argument("--video", type=Path, default=ROOT / "uploads" / "MicrosoftTeams-video.mp4")
    ap.add_argument("--title", default="Dadi's gajar halwa")
    ap.add_argument("--check", action="store_true", help="only report what is missing")
    a = ap.parse_args(argv)

    problems, truth = preflight(a.dir, a.video)
    if problems:
        print("Cannot run yet:\n  - " + "\n  - ".join(problems))
        return 1
    print(f"Inputs found. Labels: {truth.name}")
    gaps = label_gaps(truth)
    if a.check:
        print("Label gaps:\n  - " + "\n  - ".join(gaps) if gaps else "Labels look complete.")
        return 0

    raw = json.loads((a.dir / "transcribe.json").read_text(encoding="utf-8"))
    vms = forge_run_duration(a.video)
    quest, doc = forge_real.forge(raw, "real-clip", a.title, vms)
    qpath = a.dir / "real-clip.quest.json"
    qpath.write_text(json.dumps(quest, ensure_ascii=False, indent=2), encoding="utf-8")
    print("\n=== The quest the pipeline logic builds from her transcript ===")
    print(forge_real.report(quest, doc, vms))

    gt = run_eval.load_truth(str(truth))
    _, _, pred = run_eval.load_arm(f"{ARM}={gt['clipId']}:{qpath}")
    res = {ARM: {gt["clipId"]: run_eval.score_clip(gt, pred)}}
    md = run_eval.render([gt], res)
    (a.dir / "report.md").write_text(md, encoding="utf-8")
    (a.dir / "report.json").write_text(json.dumps({"truth": [gt["clipId"]], "results": res}, ensure_ascii=False, indent=2), encoding="utf-8")
    print("\n=== Evaluation (transcript-only arm; no vision, no verifier) ===")
    print(md)
    if gaps:
        print("Read these numbers with the label gaps in mind:\n  - " + "\n  - ".join(gaps))
    print(f"\nWrote {qpath.name}, report.md, report.json in {a.dir}")
    print("To see it in the app: sandbox > Review > 'Have a quest file from the pipeline?' > choose the quest file, then 'Show my video here'.")
    return 0


def forge_run_duration(video: Path) -> int | None:
    return forge_real.video_duration_ms(video)


if __name__ == "__main__":
    sys.exit(main())
