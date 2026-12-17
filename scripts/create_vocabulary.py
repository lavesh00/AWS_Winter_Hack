"""Create (or re-create) the Transcribe custom vocabulary the QuestForge state machine names.

The state machine's StartTranscribe state passes VocabularyName=thodasa-hi-v1. Nothing else creates it, and a job that
names a missing vocabulary fails, so run this once per account and Region BEFORE the first upload.

    python scripts/create_vocabulary.py                  # uses AWS_REGION / your default Region
    python scripts/create_vocabulary.py --region ap-southeast-2 --name thodasa-hi-v1

Free (Transcribe does not charge for vocabularies). Idempotent: a READY vocabulary is left alone. If Transcribe
reports FAILED it prints the FailureReason and retries once without nukta/chandrabindu spellings (vocab.py).
Needs: pip install boto3 awscrt (awscrt only for `aws login` credentials).
"""
from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "pipeline"))
from thodasa import vocab  # noqa: E402


def wait_ready(client, name: str, tries: int = 40, delay: float = 5.0) -> tuple[str, str]:
    for _ in range(tries):
        v = client.get_vocabulary(VocabularyName=name)
        if v["VocabularyState"] in ("READY", "FAILED"):
            return v["VocabularyState"], v.get("FailureReason", "")
        time.sleep(delay)
    return "PENDING", "still pending after waiting"


def ensure(client, name: str, language: str = "hi-IN", log=print) -> str:
    try:
        v = client.get_vocabulary(VocabularyName=name)
        if v["VocabularyState"] == "READY":
            log(f"{name}: already READY ({v['LanguageCode']}), nothing to do")
            return "READY"
        if v["VocabularyState"] == "PENDING":
            state, why = wait_ready(client, name)
            log(f"{name}: {state} {why}")
            return state
        client.delete_vocabulary(VocabularyName=name)       # FAILED: remove and recreate
        log(f"{name}: was FAILED ({v.get('FailureReason', '')}); deleted, recreating")
        time.sleep(2)
    except client.exceptions.BadRequestException:
        pass                                                  # does not exist yet
    for drop in (False, True):
        phrases = vocab.phrases(drop_risky=drop)
        client.create_vocabulary(VocabularyName=name, LanguageCode=language, Phrases=phrases)
        state, why = wait_ready(client, name)
        log(f"{name}: {state} with {len(phrases)} phrases (drop_risky={drop}) {why}")
        if state == "READY":
            return state
        client.delete_vocabulary(VocabularyName=name)
        time.sleep(2)
    return "FAILED"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default=os.environ.get("TRANSCRIBE_VOCAB_NAME", "thodasa-hi-v1"))
    ap.add_argument("--region", default=os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION"))
    args = ap.parse_args()
    import boto3
    client = boto3.Session(region_name=args.region).client("transcribe")
    return 0 if ensure(client, args.name) == "READY" else 1


if __name__ == "__main__":
    sys.exit(main())
