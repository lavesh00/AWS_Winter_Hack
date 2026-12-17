#!/usr/bin/env python
"""Score the detector and aligner against a hand-labelled clip. Read-only, free, no AWS.

  python scripts/evaluate.py eval/labels/<clip>.labels.json path/to/transcript.json [--events events.json] [--tol 1.0]

transcript.json is a thodasa transcript.v1 document that already has `detectedCues` (the Forge writes it).
events.json is optional: the visual events used for alignment ({startS,endS,action,cue}); needed only if the
labels contain `alignments`. Prints JSON, then a Markdown table you can paste into docs/verification-log.md.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "pipeline"))
from thodasa import aligner  # noqa: E402
from thodasa.evaluate import LabelError, evaluate, to_markdown  # noqa: E402
from thodasa.transcript import tolerance_ms  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("labels"); ap.add_argument("transcript")
    ap.add_argument("--events"); ap.add_argument("--tol", type=float, default=1.0)
    a = ap.parse_args()
    labels = json.loads(Path(a.labels).read_text(encoding="utf-8"))
    doc = json.loads(Path(a.transcript).read_text(encoding="utf-8"))
    alignments = None
    if a.events:
        events = json.loads(Path(a.events).read_text(encoding="utf-8"))
        alignments = aligner.align(doc.get("detectedCues", []), events, tolerance_ms(doc) / 1000)
    elif labels.get("alignments"):
        print("note: labels contain alignments but no --events given; alignment accuracy will be n/a", file=sys.stderr)
    try:
        report = evaluate(labels, doc, alignments, a.tol)
    except LabelError as e:
        print(f"bad label file: {e}", file=sys.stderr)
        return 2
    print(json.dumps(report, indent=2, ensure_ascii=False))
    print()
    print(to_markdown(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
