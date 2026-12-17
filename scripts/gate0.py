"""Gate 0: confirm the account, the home Region and the services the build depends on.

READ-ONLY by default: it lists things and spends nothing. Paid smoke tests (a few cents at most)
only run with --i-approve-spend, and the team lead should decide that, not this script.

    python scripts/gate0.py                                  # free, read-only
    python scripts/gate0.py --i-approve-spend                # + Polly and Bedrock one-line calls
    python scripts/gate0.py --i-approve-spend --clip s3://bucket/key.mp4   # + one Transcribe job (hi-IN)

Needs: pip install boto3, and credentials for the deployment identity.
STATUS: written but NOT yet run against a real account (no credentials in the session that wrote it).
Paste the output into docs/verification-log.md.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time

PROFILE = os.environ.get("BEDROCK_INFERENCE_PROFILE", "global.amazon.nova-2-lite-v1:0")
# Nova Lite cannot be called by its plain model id in ap-southeast-2 (inference-profile only): use the APAC profile.
# Set BEDROCK_FALLBACK_PROFILE for a Region whose profile prefix differs (us., eu., apac.).
FALLBACK_MODEL = os.environ.get("BEDROCK_FALLBACK_PROFILE", "apac.amazon.nova-lite-v1:0")
results: list[dict] = []


def record(name: str, ok: bool | None, detail: str) -> None:
    results.append({"check": name, "ok": ok, "detail": detail})
    mark = {True: "PASS", False: "FAIL", None: "SKIP"}[ok]
    print(f"[{mark}] {name}: {detail}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--i-approve-spend", action="store_true", help="allow tiny paid calls (Polly, Bedrock, Transcribe)")
    ap.add_argument("--clip", help="s3://bucket/key.mp4 of a neutral 10-20 s clip, for the Transcribe test")
    ap.add_argument("--region", default=os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION"))
    args = ap.parse_args()

    try:
        import boto3
        from botocore.exceptions import BotoCoreError, ClientError
    except ImportError:
        print("boto3 is not installed. Run: pip install boto3")
        return 2

    session = boto3.Session(region_name=args.region)
    region = session.region_name
    try:
        ident = session.client("sts").get_caller_identity()
        record("sts get-caller-identity", True, f"account {ident['Account']}, {ident['Arn']}")
    except (BotoCoreError, ClientError) as e:
        record("sts get-caller-identity", False, f"{type(e).__name__}: no usable credentials. Stop here.")
        return 1
    record("home region", bool(region), region or "none set: set AWS_REGION to the Region in Settings > Project > Overview")
    if not region:
        return 1

    def attempt(name, fn):
        try:
            record(name, True, fn())
        except (BotoCoreError, ClientError) as e:
            code = getattr(e, "response", {}).get("Error", {}).get("Code", type(e).__name__)
            record(name, False, f"{code}: {str(e)[:160]}")

    attempt("transcribe list-vocabularies (plan check)", lambda:
            f"reachable, {len(session.client('transcribe').list_vocabularies(MaxResults=5).get('Vocabularies', []))} vocabularies")

    def profiles():
        ids = []
        c = session.client("bedrock")
        for t in ("SYSTEM_DEFINED",):
            for p in c.list_inference_profiles(typeEquals=t, maxResults=100).get("inferenceProfileSummaries", []):
                ids.append(p["inferenceProfileId"])
        if PROFILE not in ids:
            raise ClientError({"Error": {"Code": "ProfileNotListed", "Message": f"{PROFILE} is not listed in this Region"}},
                              "ListInferenceProfiles")
        return f"{PROFILE} listed: True; fallback {FALLBACK_MODEL} listed: {FALLBACK_MODEL in ids}"
    attempt("bedrock inference profiles", profiles)

    def polly_hindi():
        # Kajal's primary language is en-IN; hi-IN is an ADDITIONAL language, so a LanguageCode="hi-IN"
        # filter returns nothing. List all voices and match either field. An empty result is a FAIL.
        voices = session.client("polly").describe_voices()["Voices"]
        hi = [f"{v['Name']}({','.join(v['SupportedEngines'])})" for v in voices
              if v["LanguageCode"] == "hi-IN" or "hi-IN" in v.get("AdditionalLanguageCodes", [])]
        if not hi:
            raise RuntimeError("no voice lists hi-IN in this Region")
        return ", ".join(hi)

    def polly_hindi_checked():
        try:
            return polly_hindi()
        except RuntimeError as e:
            raise ClientError({"Error": {"Code": "NoHindiVoice", "Message": str(e)}}, "DescribeVoices")
    attempt("polly hi-IN voices", polly_hindi_checked)

    if not args.i_approve_spend:
        record("paid smoke tests", None, "skipped: pass --i-approve-spend after the team agrees")
    else:
        def polly():
            r = session.client("polly").synthesize_speech(Text="शाबाश", VoiceId="Kajal", Engine="neural",
                                                           LanguageCode="hi-IN", OutputFormat="mp3")
            return f"Kajal neural ok, {len(r['AudioStream'].read())} bytes"
        attempt("polly synthesize (Kajal neural)", polly)

        def bedrock(model):
            r = session.client("bedrock-runtime").converse(
                modelId=model, messages=[{"role": "user", "content": [{"text": "Reply with the single word: ok"}]}],
                inferenceConfig={"maxTokens": 8, "temperature": 0})
            u = r["usage"]
            return f"{model} replied, tokens in/out {u['inputTokens']}/{u['outputTokens']}"
        attempt(f"bedrock converse {PROFILE}", lambda: bedrock(PROFILE))
        if not results[-1]["ok"]:
            attempt(f"bedrock converse {FALLBACK_MODEL} (fallback)", lambda: bedrock(FALLBACK_MODEL))

        if args.clip:
            def transcribe():
                name = f"gate0-{int(time.time())}"
                t = session.client("transcribe")
                t.start_transcription_job(TranscriptionJobName=name, LanguageCode="hi-IN", Media={"MediaFileUri": args.clip})
                for _ in range(40):
                    j = t.get_transcription_job(TranscriptionJobName=name)["TranscriptionJob"]
                    if j["TranscriptionJobStatus"] in ("COMPLETED", "FAILED"):
                        return f"{name}: {j['TranscriptionJobStatus']} {j.get('FailureReason', '')}"
                    time.sleep(6)
                return f"{name}: still running after 4 minutes"
            attempt("transcribe hi-IN job on your clip", transcribe)
        else:
            record("transcribe hi-IN job", None, "skipped: pass --clip s3://bucket/key.mp4")

    record("whisper container", None, "not built yet: run only if Transcribe is blocked")
    print("\n" + json.dumps(results, ensure_ascii=False, indent=2))
    return 0 if all(r["ok"] in (True, None) for r in results) else 1


if __name__ == "__main__":
    sys.exit(main())
