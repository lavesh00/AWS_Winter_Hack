"""Local QuestForge: the deterministic stages end to end, with measured timings.

This is what runs when there is no AWS: transcript -> cues -> align -> quest.
The Step Functions state machine calls the same functions, one Lambda per stage.
"""
from __future__ import annotations

import time

from . import aligner, lexicon, nova, quest_builder, suggest, transcript as tr


def _timed(log: list, helper: str, service: str, fn, note: str = ""):
    t0 = time.perf_counter()
    out = fn()
    log.append({"helper": helper, "service": service, "status": "ran_local",
                "ms": round((time.perf_counter() - t0) * 1000, 2), "note": note})
    return out


def forge_from_script(script: dict, quest_id: str, source_type: str = "CURATED_SAMPLE",
                      invoke_nova=None, auto_amounts: bool = False) -> tuple[dict, dict, list[dict]]:
    """script: fixtures/synthetic/*.script.json. Returns (quest, transcript, forge_log)."""
    log: list[dict] = []
    segs = [{"startMs": int(s["startS"] * 1000), "endMs": int(s["endS"] * 1000), "text": s["text"]}
            for s in script["segments"]]
    doc = tr.interpolate_words(segs, script["videoId"], backend="manual",
                               duration_ms=int(script["durationS"] * 1000), granularity="cue")
    doc["warnings"].append("scripted sample: transcript was written, not recorded")
    log.append({"helper": "Munshi", "service": "Transcribe", "status": "fixture", "ms": None,
                "note": "scripted transcript used; no AWS call"})
    def find_cues() -> list[dict]:
        hits = lexicon.detect_cues(doc["words"])
        doc["suggestedCues"] = suggest.suggest_candidates(doc["words"], hits)  # looks vague, not in the lexicon
        return hits

    doc["detectedCues"] = _timed(log, "Shabd-Khoji", "Lambda (lexicon + suggester)", find_cues,
                                 "deterministic lexicon, then a pattern net for phrases it does not list")
    if invoke_nova is not None:
        result = nova.analyse(invoke_nova, doc, doc["detectedCues"], script["durationS"])
        events, source = result["events"], result["source"]
        log.append({"helper": "Nazar", "service": "Bedrock Nova", "status": "ran_aws" if source == "nova" else "fallback",
                    "ms": None, "note": f"source={source}"})
    else:
        events, source = script["events"], "manual"
        log.append({"helper": "Nazar", "service": "Bedrock Nova", "status": "fixture", "ms": None,
                    "note": "scripted visual events used; no AWS call"})
    extra = tr.tolerance_ms(doc) / 1000
    al = _timed(log, "Jodi", "Lambda (aligner)", lambda: aligner.align(doc["detectedCues"], events, extra),
                "deterministic aligner")
    quest = _timed(log, "Tijori", "Lambda (quest builder)", lambda: quest_builder.build_quest(
        quest_id, script["title"], doc, doc["detectedCues"], events, al, source, source_type,
        script.get("titleHi"), scripted=True, suggested=doc["suggestedCues"], auto_amounts=auto_amounts),
        "levels, amounts (AI estimates when auto), publish gate")
    if auto_amounts:
        est = [a for a in quest["andaaz"] if a.get("aiGuess")]
        log.append({"helper": "Tola", "service": "Lambda (amount estimator)", "status": "ran_local", "ms": None,
                    "note": f"{len(est)} amounts estimated from speech, the video reading and a typical reading; timed inside Tijori"})
    log.append({"helper": "Sur", "service": "Polly", "status": "not_run", "ms": None,
                "note": "narration is generated after the Keeper publishes"})
    log.append({"helper": "Pehredar", "service": "Bedrock Guardrails", "status": "not_run", "ms": None,
                "note": "attached to live Bedrock calls only"})
    order = ["Munshi", "Shabd-Khoji", "Nazar", "Jodi", "Tola", "Sur", "Pehredar", "Tijori"]
    log.sort(key=lambda s: order.index(s["helper"]))
    return quest, doc, log
