import pytest

from thodasa.cost_guard import Config, CostGuardReject, MemoryStore, cache_key, decide

ASSET = {"videoId": "v1", "sha256": "ab" * 32, "durationS": 60, "sizeBytes": 10_000_000}
M, D = "2026-12", "2026-12-16"


def test_normal_job_reserves_and_prices():
    s = MemoryStore()
    out = decide(ASSET, Config(), s, M, D)
    assert out["route"] == "transcribe" and out["billedSeconds"] == 60 and out["costUsd"] == 0.006
    assert s.seconds[M] == 60 and s.jobs[D] == 1


def test_cache_hit_costs_nothing_and_reserves_nothing():
    s = MemoryStore()
    s.cache_put(cache_key(ASSET["sha256"], "transcribe", "hi_only", "1"), {"ok": True})
    out = decide(ASSET, Config(), s, M, D)
    assert out["route"] == "cache" and out["costUsd"] == 0.0 and not s.seconds and not s.jobs


@pytest.mark.parametrize("patch", [{"durationS": 181}, {"sizeBytes": 104_857_601}])
def test_oversize_media_rejected(patch):
    with pytest.raises(CostGuardReject):
        decide({**ASSET, **patch}, Config(), MemoryStore(), M, D)


def test_kill_switch_disables_paid_backend():
    out = decide(ASSET, Config(kill_switch=True), MemoryStore(), M, D)
    assert out["route"] == "manual" and "kill switch" in out["reason"]


def test_kill_switch_routes_to_whisper_when_enabled():
    out = decide(ASSET, Config(kill_switch=True, enable_whisper=True), MemoryStore(), M, D)
    assert out["route"] == "whisper"


def test_monthly_cap_routes_away_and_releases_the_job_slot():
    s = MemoryStore()
    s.seconds[M] = 5990
    out = decide(ASSET, Config(), s, M, D)
    assert out["route"] == "manual" and "monthly" in out["reason"]
    assert s.jobs.get(D, 0) == 0 and s.seconds[M] == 5990


def test_daily_cap():
    s = MemoryStore()
    s.jobs[D] = 40
    assert decide(ASSET, Config(), s, M, D)["route"] == "manual"


def test_max_two_attempts_per_asset():
    s = MemoryStore()
    cfg = Config()
    assert decide(ASSET, cfg, s, M, D)["route"] == "transcribe"
    assert decide(ASSET, cfg, s, M, D)["route"] == "transcribe"
    third = decide(ASSET, cfg, s, M, D)
    assert third["route"] == "manual" and "attempted" in third["reason"]
    assert s.seconds[M] == 120  # the refused third call reserved nothing


def test_config_from_env_matches_spec_names():
    cfg = Config.from_env({"KILL_SWITCH": "true", "MONTHLY_SECONDS_CAP_TRANSCRIBE": "600",
                           "TRANSCRIPTION_FALLBACK_CHAIN": "transcribe,manual"})
    assert cfg.kill_switch and cfg.monthly_seconds_cap == 600 and cfg.fallback_chain == ("transcribe", "manual")
