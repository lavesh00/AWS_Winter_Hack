"""Lambda entry points for the QuestForge state machine (Python 3.12).

Each handler is small: read inputs, call the pure code in this package, write results, return a
small dict. Large JSON never travels through Step Functions (256 KiB limit): only S3 URIs do.
`file://` URIs are accepted so every handler can run locally in tests with no AWS.

STATUS: written and unit-tested against file:// storage. NOT yet run against real S3, DynamoDB,
Transcribe or Bedrock: Gate 0 is blocked (no AWS credentials in the build session).
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
from pathlib import Path
from urllib.parse import urlparse

from . import aligner, history, lexicon, mp4meta, nova, quest_builder, suggest, transcript as tr
from .cost_guard import Config, CostGuardReject, decide
from .measures import DEFAULT_KATORI_L

# ---------------------------------------------------------------- storage (s3:// and file://)


def _split(uri: str):
    u = urlparse(uri)
    return u.scheme, u.netloc, u.path.lstrip("/")


def read_bytes(uri: str, byte_range: str | None = None) -> bytes:
    scheme, bucket, key = _split(uri)
    if scheme == "file":
        data = Path(_file_path(uri)).read_bytes()
        if byte_range:  # "bytes=0-1023" or "bytes=-1024"
            a, b = byte_range.split("=")[1].split("-")
            return data[-int(b):] if a == "" else data[int(a): int(b) + 1]
        return data
    import boto3  # lazy
    kw = {"Bucket": bucket, "Key": key}
    if byte_range:
        kw["Range"] = byte_range
    return boto3.client("s3").get_object(**kw)["Body"].read()


def write_json(uri: str, obj: dict) -> str:
    body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    scheme, bucket, key = _split(uri)
    if scheme == "file":
        p = Path(_file_path(uri)); p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(body)
    else:
        import boto3
        boto3.client("s3").put_object(Bucket=bucket, Key=key, Body=body, ContentType="application/json")
    return uri


def _file_path(uri: str) -> str:
    p = urlparse(uri).path
    return p[1:] if re.match(r"^/[A-Za-z]:", p) else p


def read_json(uri: str) -> dict:
    return json.loads(read_bytes(uri).decode("utf-8"))


# ---------------------------------------------------------------- handlers


def validate_media(event: dict, _ctx=None) -> dict:
    """EventBridge 'Object Created' -> {videoId, uri, sha256, sizeBytes, durationS}.

    Key layout: uploads/<familyId>/<videoId>.mp4 . Duration is read from the file's own mvhd box.
    """
    d = event["detail"]
    bucket, key, size = d["bucket"]["name"], d["object"]["key"], int(d["object"]["size"])
    m = re.match(r"^uploads/([^/]+)/([^/]+)\.mp4$", key)
    if not m:
        raise ValueError("unexpected key; only uploads/<family>/<video>.mp4 is processed")
    uri = f"s3://{bucket}/{key}"
    head = read_bytes(uri, f"bytes=0-{mp4meta.WINDOW - 1}")
    tail = read_bytes(uri, f"bytes=-{mp4meta.WINDOW}") if size > mp4meta.WINDOW else None
    dur = mp4meta.duration_from_ranges(head, tail)
    # sha256 of the object comes from the S3 checksum header set at upload; fall back to etag+size
    sha = d["object"].get("sha256") or hashlib.sha256(f"{d['object'].get('etag', '')}|{size}".encode()).hexdigest()
    return {"familyId": m.group(1), "videoId": m.group(2), "uri": uri, "sizeBytes": size,
            "durationS": round(dur, 2), "sha256": sha}


class DynamoReserver:  # pragma: no cover - needs AWS
    """CostGuard Store on DynamoDB. reserve_* are conditional ADDs: they either fit under the cap or fail."""

    def __init__(self, table: str):
        import boto3
        self.t = boto3.client("dynamodb")
        self.table = table

    def _add(self, pk: str, field: str, n: int, cap: int) -> bool:
        from botocore.exceptions import ClientError
        try:
            self.t.update_item(
                TableName=self.table, Key={"PK": {"S": pk}, "SK": {"S": "TOTAL"}},
                UpdateExpression="ADD #f :n", ConditionExpression="attribute_not_exists(#f) OR #f <= :room",
                ExpressionAttributeNames={"#f": field},
                ExpressionAttributeValues={":n": {"N": str(n)}, ":room": {"N": str(cap - n)}})
            return True
        except ClientError as e:
            if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return False
            raise

    def reserve_seconds(self, month, seconds, cap): return self._add(f"COST#MONTH#{month}", "seconds", seconds, cap)
    def reserve_job(self, day, cap): return self._add(f"COST#DAY#{day}", "jobs", 1, cap)

    def release_job(self, day):
        self.t.update_item(TableName=self.table, Key={"PK": {"S": f"COST#DAY#{day}"}, "SK": {"S": "TOTAL"}},
                           UpdateExpression="ADD jobs :m", ExpressionAttributeValues={":m": {"N": "-1"}})

    def attempts(self, asset_key):
        r = self.t.get_item(TableName=self.table, Key={"PK": {"S": f"ASSET#{asset_key}"}, "SK": {"S": "ATTEMPTS"}})
        return int(r.get("Item", {}).get("n", {"N": "0"})["N"])

    def add_attempt(self, asset_key):
        self.t.update_item(TableName=self.table, Key={"PK": {"S": f"ASSET#{asset_key}"}, "SK": {"S": "ATTEMPTS"}},
                           UpdateExpression="ADD n :one", ExpressionAttributeValues={":one": {"N": "1"}})

    def cache_get(self, key):
        r = self.t.get_item(TableName=self.table, Key={"PK": {"S": f"CACHE#{key}"}, "SK": {"S": "TRANSCRIPT"}})
        return {"uri": r["Item"]["uri"]["S"]} if "Item" in r else None

    def cache_put(self, key, value):
        self.t.put_item(TableName=self.table, Item={"PK": {"S": f"CACHE#{key}"}, "SK": {"S": "TRANSCRIPT"}, "uri": {"S": value["uri"]}})


def cost_guard(event: dict, _ctx=None, store=None, cfg: Config | None = None, now: float | None = None) -> dict:
    cfg = cfg or Config.from_env()
    store = store or DynamoReserver(os.environ["TABLE_NAME"])
    t = time.gmtime(now if now is not None else time.time())
    month, day = time.strftime("%Y-%m", t), time.strftime("%Y-%m-%d", t)
    try:
        out = decide(event, cfg, store, month, day)
    except CostGuardReject as e:
        return {"route": "rejected", "reason": str(e)}
    res = {**{k: v for k, v in out.items() if k != "result"}, "videoId": event["videoId"]}
    if out.get("route") == "cache":
        res["transcriptUri"] = out["result"]["uri"]
    return res


def parse_transcript(event: dict, _ctx=None) -> dict:
    """Transcribe wrote results to S3. Turn them into transcript.v1 and return only the URI."""
    raw = read_json(event["rawUri"])
    doc = tr.parse_transcribe(raw, event["videoId"], int(event["durationS"] * 1000), event.get("vocabName"))
    doc["detectedCues"] = lexicon.detect_cues(doc["words"])
    doc["suggestedCues"] = suggest.suggest_candidates(doc["words"], doc["detectedCues"])
    return {"transcriptUri": write_json(event["transcriptUri"], doc), "cues": len(doc["detectedCues"]),
            "warnings": doc["warnings"]}


def transcribe_whisper(event: dict, _ctx=None, transcribe=None) -> dict:
    """Whisper route (D-061): the clip -> transcript.v1 on S3. Replaces Start/Poll/ParseTranscribe in one step.

    event: {mediaUri, transcriptUri, videoId, durationS}. `transcribe(path, duration_ms) -> (segments, seconds)` is
    injectable so tests need no model. The model is read from WHISPER_MODEL_PATH (a folder on the Lambda).
    """
    import tempfile
    from . import whisper_backend as wb
    media = read_bytes(event["mediaUri"])
    if transcribe is None:
        model_path = os.environ.get("WHISPER_MODEL_PATH")
        if not model_path:
            raise RuntimeError("WHISPER_MODEL_PATH is not set: the Whisper model is not deployed")
        transcribe = lambda path, _ms: wb.transcribe_file(path, model_path, wb.initial_prompt())  # noqa: E731
    with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as f:
        f.write(media)
        path = f.name
    try:
        segments, seconds = transcribe(path, int(event["durationS"] * 1000))
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass
    duration_ms = int(event["durationS"] * 1000)  # from the file's own mvhd box; word times past it are clamped
    doc = wb.to_transcript(segments, event["videoId"], duration_ms, os.environ.get("WHISPER_MODEL", wb.DEFAULT_MODEL))
    doc["detectedCues"] = lexicon.detect_cues(doc["words"])
    doc["suggestedCues"] = suggest.suggest_candidates(doc["words"], doc["detectedCues"])
    return {"transcriptUri": write_json(event["transcriptUri"], doc), "cues": len(doc["detectedCues"]),
            "warnings": doc["warnings"], "backend": wb.BACKEND, "decodedSeconds": round(seconds, 2)}


def _ai_invoker(event: dict, make_invoker=None):
    """(invoke, reason). invoke is None whenever Nova must not run; reason says why, for the Keeper and the drawer.

    Nova costs money, so it needs all of: the job asked for it, AI_ENABLED=true (a deployment flag the team sets
    after approving spend), the kill switch off, a media URI, and a clip small enough to send inline (25 MB).
    """
    if not event.get("enableAi"):
        return None, "AI was not requested for this job"
    if os.environ.get("AI_ENABLED", "false").lower() != "true":
        return None, "AI_ENABLED is false in this deployment (spend needs team approval)"
    if os.environ.get("KILL_SWITCH", "false").lower() == "true":
        return None, "kill switch is on"
    uri = event.get("mediaUri")
    if not uri:
        return None, "no media URI to analyse"
    size = event.get("sizeBytes")
    if size is not None and int(size) > nova.MAX_INLINE_BYTES:
        return None, "clip is over 25 MB; chunked analysis is not built"
    video = read_bytes(uri)
    if len(video) > nova.MAX_INLINE_BYTES:
        return None, "clip is over 25 MB; chunked analysis is not built"
    make = make_invoker or nova.bedrock_invoker
    # The guardrail is not attached to the video call (guardrails read text and images, not video). It screens the words the
    # model wrote instead: see _guard_text and nova.screen_events.
    return make(profile=os.environ.get("BEDROCK_INFERENCE_PROFILE", nova.DEFAULT_PROFILE), video_bytes=video), None


def _guard_text():  # pragma: no cover - needs AWS
    """A function text -> blocked? backed by the Bedrock Guardrail in GUARDRAIL_ID, or None when none is set. Fails closed."""
    gid = os.environ.get("GUARDRAIL_ID")
    if not gid:
        return None
    import boto3
    client = boto3.client("bedrock-runtime", region_name=os.environ["AWS_REGION"])

    def blocked(text: str) -> bool:
        try:
            r = client.apply_guardrail(guardrailIdentifier=gid, guardrailVersion=os.environ.get("GUARDRAIL_VERSION", "DRAFT"), source="OUTPUT",
                                       content=[{"text": {"text": text[:1000]}}])
            return r.get("action") == "GUARDRAIL_INTERVENED"
        except Exception:  # noqa: BLE001  (cannot check: do not let the text through)
            return True
    return blocked


def forge_quest(event: dict, _ctx=None, invoke_nova=None, make_invoker=None, load_history=None, guard_text=None) -> dict:
    """Visual analysis (optional) + deterministic align + quest build. Output: S3 URI of quest JSON."""
    doc = read_json(event["transcriptUri"])
    cues = doc.get("detectedCues") or lexicon.detect_cues(doc["words"])
    reason: str | None = None
    if invoke_nova is None:
        invoke_nova, reason = _ai_invoker(event, make_invoker)
    if invoke_nova is not None:
        res = nova.analyse(invoke_nova, doc, cues, event.get("durationS"))
        reason = res.get("reason")  # set only when the model path fell back
    else:
        res = {"source": "template", "events": nova.template_events(doc, cues)}
    guard = guard_text() if guard_text is not None else _guard_text()
    if res["source"] == "nova" and guard is not None:
        res["events"], res["guardrailReplaced"] = nova.screen_events(res["events"], guard)
    if res["source"] == "nova":
        res["events"] = quest_builder.tidy_events(res["events"])  # one step per thing a cook does, not one per sentence
    al = aligner.align(cues, res["events"], tr.tolerance_ms(doc) / 1000)
    auto = event.get("autoAmounts", True) is not False  # the upload path estimates amounts itself; Dadi only verifies
    priors, katori = event.get("amountPriors"), event.get("katoriL")
    if priors is None and event.get("familyId"):  # the family's verified amounts so far, and the size of her katori
        priors, katori = (load_history or history.load)(event["familyId"])
    title = (res.get("dish") or "").strip() or event.get("title", "Untitled recipe")  # the model names the dish; the upload name is a file id
    quest = quest_builder.build_quest(event["questId"], title, doc, cues, res["events"],
                                      al, res["source"], "LIVE_UPLOAD", suggested=doc.get("suggestedCues", []),
                                      auto_amounts=auto, priors=priors,
                                      katori_l=float(katori or DEFAULT_KATORI_L))
    write_json(event["questUri"], quest)
    estimated = [a for a in quest["andaaz"] if a["status"] == "ai_estimated"]
    out = {"questUri": event["questUri"], "title": quest["title"], "status": quest["status"], "visualSource": res["source"],
           "levels": len(quest["levels"]), "amountsToSeal": len(quest["andaaz"]) - len(estimated),
           "amountsEstimated": len(estimated), "autoPublished": bool(quest.get("autoPublished")),
           "lowConfidence": sum(1 for a in estimated if a["aiGuess"]["confidence"] == "low")}
    if res.get("guardrailReplaced") is not None:
        out["guardrailReplaced"] = res["guardrailReplaced"]
    if res["source"] != "nova":
        out["fallbackReason"] = reason or "AI unavailable; quest needs Keeper review"
    usage = getattr(invoke_nova, "last_usage", None)
    if usage:  # token counts for the Under the Hood drawer; only real calls set this
        out["bedrockUsage"] = {k: usage[k] for k in ("inputTokens", "outputTokens", "totalTokens") if k in usage}
    return out


def mark_failed(event: dict, _ctx=None) -> dict:
    """Catch target: a failed branch becomes a status the UI can show, not a crash."""
    err = event.get("error", {})
    return {"status": "FAILED_NEEDS_MANUAL", "stage": event.get("stage", "unknown"),
            "reason": str(err.get("Cause") or err.get("Error") or "unknown")[:300],
            "manualPath": "/manual"}
