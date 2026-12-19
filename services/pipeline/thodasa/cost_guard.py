"""CostGuard: runs before ANY paid call. Pure logic + an injectable store.

Production store: DynamoDB conditional ADD (see handlers.DynamoReserver).
Tests use MemoryStore. Nothing in this file talks to AWS.
"""
from __future__ import annotations

import hashlib
import os
from dataclasses import dataclass, field
from typing import Protocol


class CostGuardReject(Exception):
    """Media refused outright (too big or too long). Surfaces as a 413-style status."""


@dataclass
class Config:
    transcription_backend: str = "transcribe"
    fallback_chain: tuple[str, ...] = ("transcribe", "whisper", "manual")
    transcribe_mode: str = "hi_only"
    vocab_name: str = "thodasa-hi-v1"
    vocab_version: str = "1"
    max_media_seconds: int = 180
    max_upload_bytes: int = 104_857_600
    monthly_seconds_cap: int = 6000
    daily_job_cap: int = 40
    max_attempts_per_asset: int = 2
    enable_whisper: bool = False  # off until the container image is built and benchmarked
    kill_switch: bool = False
    demo_fixture_fallback: bool = True
    golden_prefix: str = "golden/"

    @classmethod
    def from_env(cls, env: dict | None = None) -> "Config":
        e = os.environ if env is None else env
        b = lambda k, d: str(e.get(k, d)).lower() in ("1", "true", "yes")  # noqa: E731
        return cls(
            transcription_backend=e.get("TRANSCRIPTION_BACKEND", "transcribe"),
            fallback_chain=tuple(x.strip() for x in e.get("TRANSCRIPTION_FALLBACK_CHAIN", "transcribe,whisper,manual").split(",")),
            transcribe_mode=e.get("TRANSCRIBE_MODE", "hi_only"),
            vocab_name=e.get("TRANSCRIBE_VOCAB_NAME", "thodasa-hi-v1"),
            max_media_seconds=int(e.get("MAX_MEDIA_SECONDS", 180)),
            max_upload_bytes=int(e.get("MAX_UPLOAD_BYTES", 104_857_600)),
            monthly_seconds_cap=int(e.get("MONTHLY_SECONDS_CAP_TRANSCRIBE", 6000)),
            daily_job_cap=int(e.get("DAILY_JOB_CAP", 40)),
            enable_whisper=b("ENABLE_WHISPER", "false"),
            kill_switch=b("KILL_SWITCH", "false"),
            demo_fixture_fallback=b("DEMO_FIXTURE_FALLBACK", "true"),
            golden_prefix=e.get("GOLDEN_PREFIX", "golden/"),
        )


class Store(Protocol):
    def cache_get(self, key: str) -> dict | None: ...
    def cache_put(self, key: str, value: dict) -> None: ...
    def reserve_seconds(self, month: str, seconds: int, cap: int) -> bool: ...
    def reserve_job(self, day: str, cap: int) -> bool: ...
    def release_job(self, day: str) -> None: ...
    def attempts(self, asset_key: str) -> int: ...
    def add_attempt(self, asset_key: str) -> None: ...


@dataclass
class MemoryStore:
    cache: dict = field(default_factory=dict)
    seconds: dict = field(default_factory=dict)
    jobs: dict = field(default_factory=dict)
    tries: dict = field(default_factory=dict)

    def cache_get(self, key): return self.cache.get(key)
    def cache_put(self, key, value): self.cache[key] = value

    def reserve_seconds(self, month, seconds, cap):
        if self.seconds.get(month, 0) + seconds > cap:
            return False
        self.seconds[month] = self.seconds.get(month, 0) + seconds
        return True

    def reserve_job(self, day, cap):
        if self.jobs.get(day, 0) + 1 > cap:
            return False
        self.jobs[day] = self.jobs.get(day, 0) + 1
        return True

    def release_job(self, day): self.jobs[day] = max(0, self.jobs.get(day, 0) - 1)
    def attempts(self, asset_key): return self.tries.get(asset_key, 0)
    def add_attempt(self, asset_key): self.tries[asset_key] = self.tries.get(asset_key, 0) + 1


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def cache_key(sha256: str, backend: str, mode: str, vocab_version: str) -> str:
    return f"{sha256}|{backend}|{mode}|v{vocab_version}"


def job_name(video_id: str, sha256: str) -> str:
    """Idempotent Transcribe job name: the same file always maps to the same job."""
    safe = "".join(c if c.isalnum() or c in "-_." else "-" for c in video_id)
    return f"ts-{safe}-{sha256[:8]}"


def decide(asset: dict, cfg: Config, store: Store, month: str, day: str) -> dict:
    """asset: {videoId, sha256, durationS, sizeBytes}. Returns {route, reason, cacheKey, ...}."""
    if asset["sizeBytes"] > cfg.max_upload_bytes:
        raise CostGuardReject(f"file is {asset['sizeBytes']} bytes; limit is {cfg.max_upload_bytes}")
    if asset["durationS"] > cfg.max_media_seconds:
        raise CostGuardReject(f"clip is {asset['durationS']} s; limit is {cfg.max_media_seconds} s")

    # a Whisper transcript and a Transcribe transcript of the same file are different results: never share a cache entry
    key = cache_key(asset["sha256"], "whisper" if cfg.transcription_backend == "whisper" else "transcribe",
                    cfg.transcribe_mode, cfg.vocab_version)
    hit = store.cache_get(key)
    if hit:
        return {"route": "cache", "reason": "same file, backend, mode and vocabulary already transcribed",
                "cacheKey": key, "costUsd": 0.0, "result": hit}

    def next_free(why: str) -> dict:
        for backend in cfg.fallback_chain:
            if backend == "whisper" and cfg.enable_whisper:
                return {"route": "whisper", "reason": why, "cacheKey": key, "costUsd": 0.0}
            if backend == "manual":
                break
        return {"route": "manual", "reason": why, "cacheKey": key, "costUsd": 0.0}

    wants_paid = cfg.transcription_backend == "transcribe" and "transcribe" in cfg.fallback_chain
    if cfg.transcription_backend in ("whisper", "manual", "lex", "voxtral"):
        return next_free(f"backend set to {cfg.transcription_backend}")
    if cfg.kill_switch:
        return next_free("kill switch is on: paid backends disabled")
    if not wants_paid:
        return next_free("transcribe not in fallback chain")
    ak = f"{asset['videoId']}|{asset['sha256']}"
    if store.attempts(ak) >= cfg.max_attempts_per_asset:
        return next_free(f"already attempted {cfg.max_attempts_per_asset} times")
    if not store.reserve_job(day, cfg.daily_job_cap):
        return next_free("daily job cap reached")
    billed = int(-(-asset["durationS"] // 1))  # ceil
    if not store.reserve_seconds(month, billed, cfg.monthly_seconds_cap):
        store.release_job(day)
        return next_free("monthly Transcribe seconds cap reached")
    store.add_attempt(ak)
    return {"route": "transcribe", "reason": "within caps", "cacheKey": key, "billedSeconds": billed,
            "costUsd": round(billed * 0.0001, 4), "jobName": job_name(asset["videoId"], asset["sha256"])}
