"""Nova visual-analysis adapter.

Facts this module is built around: Nova 2 Lite takes no audio, samples ~1 fps, and has no
structured-output mode. So: send the transcript with the video, ask for JSON, validate it with
plain-Python checks, retry once with the validation error, then fall back to a labelled template.
The model proposes visual events and, for steps that add an ingredient, an ESTIMATE of the amount (amountHint). The
estimate is only an input: thodasa/estimator.py checks it is plausible and snaps it to a rung, and the quest labels it
"AI estimate" until Dadi confirms. It never decides timers, scores, XP, allergens or safety.
"""
from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, field
from typing import Callable

# Plain-Python validation on purpose. The pipeline Lambdas are deployed as a zip with no third-party packages (boto3 is
# in the runtime), so a pydantic import here would fail every handler at import time on AWS.
CATEGORIES = ("prep", "add", "stir", "wait", "serve", "other")
CONFIDENCE = ("low", "medium", "high")
HINT_UNITS = ("tsp", "tbsp", "katori", "ml", "pinch", "handful", "ladle", "cup")

DEFAULT_PROFILE = os.environ.get("BEDROCK_INFERENCE_PROFILE", "global.amazon.nova-2-lite-v1:0")
MAX_OUTPUT_TOKENS = 1000
MAX_CHUNK_SECONDS = 60
MAX_INLINE_BYTES = 25 * 1024 * 1024


class ValidationError(ValueError):
    """The model's JSON does not match the schema. A ValueError so callers can treat it like any other bad output."""


def _num(v, name: str, lo: float | None = None, hi: float | None = None, gt: float | None = None) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v:
        raise ValidationError(f"{name} must be a number")
    if lo is not None and v < lo:
        raise ValidationError(f"{name} must be at least {lo}")
    if hi is not None and v > hi:
        raise ValidationError(f"{name} must be at most {hi}")
    if gt is not None and v <= gt:
        raise ValidationError(f"{name} must be greater than {gt}")
    return float(v)


def _text(v, name: str, lo: int = 0, hi: int = 1000) -> str | None:
    if v is None:
        return None
    if not isinstance(v, str):
        raise ValidationError(f"{name} must be text")
    if not lo <= len(v) <= hi:
        raise ValidationError(f"{name} must be {lo} to {hi} characters")
    return v


@dataclass
class AmountHint:
    """The model's reading of how much was added. Units are the ones a kitchen uses; code converts them."""
    value: float
    unit: str
    confidence: str = "low"
    how: str | None = None   # what the model saw, in a few words ("three spoonfuls from the steel ladle"); shown as the reason

    @classmethod
    def parse(cls, d) -> "AmountHint":
        if not isinstance(d, dict):
            raise ValidationError("amountHint must be an object")
        unit = d.get("unit")
        if unit not in HINT_UNITS:
            raise ValidationError(f"amountHint.unit must be one of {', '.join(HINT_UNITS)}")
        conf = d.get("confidence") or "low"
        if conf not in CONFIDENCE:
            raise ValidationError("amountHint.confidence must be low, medium or high")
        return cls(_num(d.get("value"), "amountHint.value", gt=0, hi=1000), unit, conf, _text(d.get("how"), "amountHint.how", 0, 120))


@dataclass
class VisualEvent:
    action: str
    startS: float
    endS: float
    category: str = "other"
    ingredient: str | None = None
    cue: str | None = None
    confidence: str | None = None
    unknownReason: str | None = None
    amountHint: AmountHint | None = None
    lookFor: str | None = None

    @classmethod
    def parse(cls, d) -> "VisualEvent":
        if not isinstance(d, dict):
            raise ValidationError("each event must be an object")
        action = _text(d.get("action"), "action", 2, 160)
        if action is None:
            raise ValidationError("action is required")
        start, end = _num(d.get("startS"), "startS", lo=0), _num(d.get("endS"), "endS", lo=0)
        if end < start:
            raise ValidationError("endS before startS")
        cat = d.get("category", "other")
        if cat not in CATEGORIES:
            raise ValidationError("category must be one of " + ", ".join(CATEGORIES))
        conf = d.get("confidence")
        if conf is not None and conf not in CONFIDENCE:
            raise ValidationError("confidence must be low, medium or high")
        hint = d.get("amountHint")
        return cls(action, start, end, cat, _text(d.get("ingredient"), "ingredient", 0, 60), _text(d.get("cue"), "cue", 0, 120), conf,
                   _text(d.get("unknownReason"), "unknownReason", 0, 160), AmountHint.parse(hint) if hint is not None else None,
                   _text(d.get("lookFor"), "lookFor", 0, 120))

    def model_dump(self) -> dict:
        out = {"action": self.action, "startS": self.startS, "endS": self.endS, "category": self.category, "ingredient": self.ingredient,
               "cue": self.cue, "confidence": self.confidence, "unknownReason": self.unknownReason, "lookFor": self.lookFor,
               "amountHint": None if self.amountHint is None else {"value": self.amountHint.value, "unit": self.amountHint.unit,
                                                                    "confidence": self.amountHint.confidence, "how": self.amountHint.how}}
        return out


@dataclass
class NovaOutput:
    events: list[VisualEvent] = field(default_factory=list)
    dish: str | None = None

    @classmethod
    def model_validate(cls, d) -> "NovaOutput":
        if not isinstance(d, dict) or not isinstance(d.get("events"), list):
            raise ValidationError("events must be a list")
        if len(d["events"]) > 40:
            raise ValidationError("at most 40 events")
        return cls([VisualEvent.parse(e) for e in d["events"]], _text(d.get("dish"), "dish", 0, 80))


_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.M)


def parse_model_json(text: str, duration_s: float | None = None) -> NovaOutput:
    """Strip code fences, parse, validate. Raises ValueError/ValidationError on bad output."""
    cleaned = _FENCE.sub("", text.strip())
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start < 0 or end < start:
        raise ValueError("no JSON object in model output")
    out = NovaOutput.model_validate(json.loads(cleaned[start:end + 1]))
    if duration_s is not None:
        for ev in out.events:
            if ev.endS > duration_s + 1.0:
                raise ValueError(f"event ends after the clip ({ev.endS}s > {duration_s}s)")
    return out


def build_prompt(transcript: dict, cues: list[dict]) -> str:
    lines = [f"[{i + 1}] {s['startMs'] / 1000:.1f}-{s['endMs'] / 1000:.1f}s {s['text']}"
             for i, s in enumerate(transcript.get("segments", []))]
    flagged = [f"{c['startMs'] / 1000:.1f}-{c['endMs'] / 1000:.1f}s \"{c['text']}\" ({c['kind']})" for c in cues]
    return (
        "You are watching a home cook make a recipe with hands visible. The video has no audio.\n"
        "A separate speech-to-text system produced this numbered, timestamped transcript (Hindi/Hinglish):\n"
        + "\n".join(lines)
        + "\n\nPhrases flagged as vague by a rule-based detector:\n" + ("\n".join(flagged) or "(none)")
        + "\n\nList what the hands visibly do, in order. Reply with ONLY a JSON object: "
          '{"dish":str|null,"events":[{"action":str,"startS":number,"endS":number,'
          '"category":"prep|add|stir|wait|serve|other","ingredient":str|null,'
          '"cue":str|null,"confidence":"low|medium|high"|null,"unknownReason":str|null,'
          '"amountHint":{"value":number,"unit":"tsp|tbsp|katori|ml|pinch|handful|ladle|cup","confidence":"low|medium|high","how":str}|null,'
          '"lookFor":str|null}]}.\n'
          "Rules: timestamps are seconds from the start of the clip and are approximate. "
          "dish: the name of the recipe in plain English, for example \"Gajar ka halwa\" (null when you cannot tell). "
          "action: ONE complete instruction a first-time cook can follow, in English, starting with a verb, naming the ingredient and the "
          "vessel or tool when you can see it, for example \"Pour ghee into the kadhai\", \"Add the grated carrots\", "
          "\"Stir on a low flame until the carrots change colour\", \"Turn off the gas\". Never a single word like \"add\" or \"stir\". "
          "Make one event for each separate thing the hands do: one event per ingredient added (never two ingredients in one event), and "
          "separate events for stirring, waiting, turning the flame off and serving. "
          "ingredient: the name of what is being added in this event, null for steps that add nothing (stirring, waiting, serving). "
          "category add means an ingredient goes into the pan or bowl. Stirring, chopping, grating and waiting are never add. "
          "For a step that ADDS an ingredient, estimate the TOTAL that goes into the pan during that step as amountHint: your best "
          "number with a kitchen unit, low confidence when you cannot see well, null when nothing is added. Never give an amountHint "
          "for a step that adds nothing. Measure against things you can see. Size guide: 1 tablespoon = 15 ml; a steel ladle or "
          "serving spoon holds about 3 tablespoons (45 ml); a katori (small steel bowl) holds about 150 ml; a cup is 240 ml; a "
          "large kadhai or pan is about 30 cm wide and holds about 3 litres. If the cook pours or spoons several times, COUNT them "
          "and give the sum, not the size of one scoop. When she uses a ladle or serving spoon, use unit ladle and the NUMBER OF SCOOPS "
          "(value 3, unit ladle for three scoops); the app turns that into millilitres, so do not convert it yourself. For bulky food (grated carrots, milk, flour, water, vegetables) say how many "
          "katori or ml, judged against how full the pan or bowl gets, for example a pan two thirds full of grated carrot is about "
          "1 litre, which is about 7 katori. Use tsp or pinch for spices, tbsp for ghee, oil and sugar, handful for nuts. Do not "
          "under-estimate: a heap is much more than it looks. In how, write what you saw in under 15 words, for example "
          "\"three ladle pours of ghee\". "
          "lookFor: what the food visibly looks like at the END of this step (colour, texture, how much it has reduced), in plain words, "
          "only when you can see it; this is what a first-time cook should compare against. "
          "Never state a temperature, a cook time or a safety claim, and never say food is safe or done. "
          "If you cannot tell what is happening, say so in unknownReason."
    )


def analyse(invoke: Callable[[str], str], transcript: dict, cues: list[dict],
            duration_s: float | None = None) -> dict:
    """invoke(prompt) -> raw model text. Retries once on invalid output, then falls back."""
    prompt = build_prompt(transcript, cues)
    error: str | None = None
    for attempt in (1, 2):
        ask = prompt if error is None else (
            prompt + f"\n\nYour previous reply was invalid ({error}). Reply with valid JSON only.")
        try:
            raw = invoke(ask)
            parsed = parse_model_json(raw, duration_s)
            return {"source": "nova", "attempts": attempt, "events": [e.model_dump() for e in parsed.events], "dish": parsed.dish}
        except (ValueError, json.JSONDecodeError) as exc:  # noqa: PERF203
            error = str(exc).splitlines()[0][:200]
        except Exception as exc:  # throttling, timeouts: no point retrying the prompt
            error = f"invoke failed: {type(exc).__name__}"
            break
    return {"source": "template", "attempts": 2, "reason": error,
            "events": template_events(transcript, cues)}


def screen_events(events: list[dict], blocked: Callable[[str], bool]) -> tuple[list[dict], int]:
    """Run the words the model wrote (action, lookFor and the "how" behind an amount) through a safety check before anything is built from them.

    blocked(text) -> True when the check refuses the text. A refused action becomes the plain label of its category and a
    refused lookFor is dropped, so a step is never lost and nothing the check refused reaches the family. If the check cannot
    run, the caller treats it as refusing everything (fail closed). Returns (events, how many fields were replaced).
    """
    out, replaced = [], 0
    for ev in events:
        ev = dict(ev)
        if ev.get("action") and blocked(ev["action"]):
            ev["action"] = ev.get("category", "other"); replaced += 1   # a bare label: the builder turns it into "Add the <ingredient>"
        if ev.get("lookFor") and blocked(ev["lookFor"]):
            ev["lookFor"] = None; replaced += 1
        hint = ev.get("amountHint")
        if isinstance(hint, dict) and hint.get("how") and blocked(hint["how"]):
            ev["amountHint"] = {**hint, "how": None}; replaced += 1   # the number stays: it is checked in code, only the model's words are refused
        out.append(ev)
    return out, replaced


SENTENCE_END = ("।", ".", "!", "?", "॥", "|")
MERGE_GAP_S = 1.5      # a longer silence is a real pause between two steps
MERGE_MAX_CHARS = 160  # the action text limit
MERGE_MAX_S = 25.0     # a step this long is already long


def _is_fragment(text: str) -> bool:
    """A segment that stops mid-sentence: no closing mark. A short finished instruction ('घी डालो।') is a whole step."""
    return not text.strip().endswith(SENTENCE_END)


def merge_fragments(segments: list[dict]) -> list[dict]:
    """Transcribe breaks segments at pauses, not at sentences, so one sentence can arrive as two ('...15 से' then 'ज़्यादा
    चलाओ'). Join a fragment to the next segment when the pause is short and the result is still one readable step."""
    if not any(s["text"].strip().endswith(SENTENCE_END) for s in segments):
        return [dict(s) for s in segments]  # no punctuation at all: "fragment" would mean everything, so change nothing
    out: list[dict] = []
    for seg in segments:
        prev = out[-1] if out else None
        if (prev is not None and _is_fragment(prev["text"])
                and (seg["startMs"] - prev["endMs"]) / 1000 <= MERGE_GAP_S
                and len(prev["text"]) + 1 + len(seg["text"]) <= MERGE_MAX_CHARS
                and (seg["endMs"] - prev["startMs"]) / 1000 <= MERGE_MAX_S):
            out[-1] = {**prev, "text": prev["text"].rstrip() + " " + seg["text"].lstrip(), "endMs": seg["endMs"]}
        else:
            out.append(dict(seg))
    return out


def template_events(transcript: dict, cues: list[dict]) -> list[dict]:
    """Labelled fallback: one event per sentence (fragments joined), no visual claims."""
    events = []
    for seg in merge_fragments(transcript.get("segments", [])):
        events.append({
            "action": seg["text"][:160], "startS": seg["startMs"] / 1000, "endS": seg["endMs"] / 1000,
            "category": "other", "ingredient": None, "cue": None, "confidence": None,
            "unknownReason": "visual analysis unavailable; step taken from transcript only",
        })
    return events


def bedrock_invoker(profile: str = DEFAULT_PROFILE, video_bytes: bytes | None = None,
                    guardrail_id: str | None = None, guardrail_version: str = "DRAFT",
                    region: str | None = None) -> Callable[[str], str]:  # pragma: no cover - needs AWS
    """Real Converse call. Region and profile come from config, never hardcoded."""
    import boto3  # lazy: unit tests never import it

    if video_bytes is not None and len(video_bytes) > MAX_INLINE_BYTES:
        raise ValueError("chunk over 25 MB; split into <=60 s chunks first")
    client = boto3.client("bedrock-runtime", region_name=region or os.environ["AWS_REGION"])

    def _invoke(prompt: str) -> str:
        content: list[dict] = []
        if video_bytes is not None:
            content.append({"video": {"format": "mp4", "source": {"bytes": video_bytes}}})
        content.append({"text": prompt})
        kwargs: dict = dict(modelId=profile, messages=[{"role": "user", "content": content}],
                            inferenceConfig={"maxTokens": MAX_OUTPUT_TOKENS, "temperature": 0.0})
        if guardrail_id:
            kwargs["guardrailConfig"] = {"guardrailIdentifier": guardrail_id, "guardrailVersion": guardrail_version}
        resp = client.converse(**kwargs)
        usage = resp.get("usage", {})
        _invoke.last_usage = usage  # surfaced in the Under the Hood drawer
        return resp["output"]["message"]["content"][0]["text"]

    _invoke.last_usage = {}
    return _invoke
