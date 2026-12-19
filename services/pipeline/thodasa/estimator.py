"""Amount estimator: turns evidence about a vague amount into ONE rung on its answer ladder, with the reasons.

Dadi uploads a video and does nothing else, so the app must come up with the amount itself. The order of trust:

  1. SPOKEN  - she said a countable amount ("do chammach", "ek katori", "half a tbsp"). Highest confidence.
  2. VISUAL  - the video model looked at her hand, spoon and bowl and gave a number with units (amountHint).
               Its confidence is capped at "medium" unless the family's own history agrees.
  3. FAMILY  - what this family has measured before for the same phrase and ingredient (Dadi Units calibration).
  4. DEFAULT - a typical reading of the phrase. Always "low".

This module is plain code. The model never picks the rung: it supplies a number, this code checks it is plausible for
the ingredient's ladder, snaps it to the nearest rung, and writes down why. Amounts are labelled "AI estimate" until
Dadi confirms or corrects them. Scores, XP, timers and safety never come from here.

Mirrored in no other language: only this module computes estimates. Java and the web only read and display them.
"""
from __future__ import annotations

import math
import re
import zlib

from .measures import DEFAULT_KATORI_L, to_liters

# litres for hint units that are not exact (a pinch and a handful have no standard size)
PINCH_L = 0.000625  # about 1/8 tsp
HANDFUL_L = 0.075   # about half a katori
LADLE_L = 0.045     # a steel serving ladle, about 3 tablespoons: the model counts scoops, this table does the arithmetic
CUP_L = 0.24
HINT_UNITS = ("tsp", "tbsp", "katori", "ml", "pinch", "handful", "ladle", "cup")

# Answer scales for a ladder built around a video estimate. The fixed ladders top out at 4 tbsp or 2 katori, so a heap of grated
# carrots or half a cup of sugar could not even be written down. A ladder built around the estimate always contains it, with room
# on both sides for Dadi to correct it, and is made of round numbers a person can picture.
TSP_SCALE = (0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3)
TBSP_SCALE = (0.5, 1, 2, 3, 4, 6, 8, 10)
KATORI_SCALE = (0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8)
WINDOW = 5
# The most a ladder of each kind can plausibly hold, litres. A spice answer of 2 litres is the model being wrong, not Dadi being generous.
BOUNDS_L = {"pinch": 0.06, "handful": 0.6, "spoon": 0.6, "katori": 5.0}
_FRAC = {0.125: "\u215b", 0.25: "\u00bc", 0.5: "\u00bd", 0.75: "\u00be", 1.5: "1\u00bd"}

# How far outside a ladder's own range a number can be before we call it implausible and ignore it.
PLAUSIBLE_FACTOR = 3.0
# An amount she actually SAID must sit close to the ladder: one katori is not a spoon-ladder answer.
SPOKEN_FACTOR = 1.5
# An amount in the quote only counts if it is this close (characters) to the vague phrase.
NEAR_CHARS = 18
# A model hint and the family dictionary agree when they are within this ratio of each other.
AGREE_FACTOR = 1.6

# Typical reading of a phrase when nothing else is known: index into the ladder (0 = smallest). Conservative.
DEFAULT_RUNG = {
    "thoda_sa": 1, "thodi_si": 1, "zara_sa": 0, "chutki_bhar": 1, "mutthi_bhar": 1, "ek_chammach": 1, "ek_katori": 1,
    "bas_itna": 1, "andaaz_se": 1,
}

_WORDS = {
    "ek": 1, "एक": 1, "do": 2, "दो": 2, "teen": 3, "तीन": 3, "char": 4, "chaar": 4, "चार": 4, "paanch": 5, "पाँच": 5,
    "aadha": 0.5, "aadhi": 0.5, "adha": 0.5, "आधा": 0.5, "आधी": 0.5, "half": 0.5, "dedh": 1.5, "डेढ़": 1.5, "dhai": 2.5, "ढाई": 2.5,
    "one": 1, "two": 2, "three": 3, "four": 4,
}
_UNITS = {
    "chammach": "spoon", "chamach": "spoon", "chamcha": "spoon", "चम्मच": "spoon", "चमचा": "spoon",
    "katori": "katori", "katora": "katori", "कटोरी": "katori", "कटोरा": "katori",
    "tbsp": "tbsp", "tablespoon": "tbsp", "tablespoons": "tbsp", "tsp": "tsp", "teaspoon": "tsp", "teaspoons": "tsp",
}
_NUM = r"\d+(?:\.\d+)?|" + "|".join(sorted((re.escape(w) for w in _WORDS), key=len, reverse=True))
_SPOKEN = re.compile(rf"(?P<num>{_NUM})\s*(?P<unit>{'|'.join(sorted((re.escape(u) for u in _UNITS), key=len, reverse=True))})",
                     re.IGNORECASE)

_ORDER = {"low": 0, "medium": 1, "high": 2}
_NAME = {0: "low", 1: "medium", 2: "high"}


def _rung_litres(rung: dict, katori_l: float) -> float:
    return to_liters(rung["value"], rung["unit"], katori_l) or 0.0


def _snap(litres: float, ladder: list[dict], katori_l: float, factor: float = PLAUSIBLE_FACTOR) -> tuple[dict, float] | None:
    """Nearest rung by ratio. None when the number is implausible for this ladder."""
    sizes = [(_rung_litres(r, katori_l), r) for r in ladder if _rung_litres(r, katori_l) > 0]
    if not sizes or litres <= 0:
        return None
    lo, hi = min(s for s, _ in sizes), max(s for s, _ in sizes)
    if litres < lo / factor or litres > hi * factor:
        return None
    size, rung = min(sizes, key=lambda p: abs(math.log(litres / p[0])))
    return rung, size


def _fmt(x: float) -> str:
    return _FRAC.get(x) or f"{x:g}"


def pick_unit(kind: str, litres: float) -> str:
    """The unit a person would say this amount in: teaspoons for a little, spoons for some, katoris for a lot."""
    if litres < 0.012:
        return "tsp"
    return "tbsp" if litres < (0.075 if kind in ("katori", "handful") else 0.16) else "katori"


def ladder_around(kind: str, litres: float, katori_l: float, seed: int = 0, wide: bool = False) -> list[dict] | None:
    """Five rungs of round numbers that contain `litres`. Where the estimate sits among them depends on `seed` (1st to 4th place), so
    in the game the right answer is not always in the middle. None when the number is outside what this kind of amount can be.

    wide: nobody has confirmed the estimate, and a model reading the volume of a heap is the least reliable reading there is (on the real
    clip it said 1 katori for what was about 7). So for katori amounts the rungs skip every other round number, which spans 16 times the
    range with the estimate still on the scale, and Dadi can reach the true amount without leaving the list."""
    if not litres or litres <= 0 or litres > BOUNDS_L.get(kind, 5.0):
        return None
    unit = pick_unit(kind, litres)
    scale = {"tsp": TSP_SCALE, "tbsp": TBSP_SCALE, "katori": KATORI_SCALE}[unit]
    unit_l = {"tsp": 0.005, "tbsp": 0.015, "katori": katori_l}[unit]
    v = litres / unit_l
    if v < scale[0] / 1.6 or v > scale[-1] * 1.6:
        return None
    i = min(range(len(scale)), key=lambda k: abs(math.log(v / scale[k])))
    picked = None
    for step in ((2, 1) if wide and unit == "katori" and kind == "katori" else (1,)):   # only bulk food: a handful of nuts is never 8 katori
        span = step * (WINDOW - 1)
        if span > len(scale) - 1:
            continue
        lo = i - step * (1 + seed % 3)
        while lo < 0:
            lo += step          # stepping by `step` keeps the estimate on the grid
        while lo + span > len(scale) - 1:
            lo -= step
        if 0 <= lo <= i <= lo + span:
            picked = scale[lo:lo + span + 1:step]
            break
    if picked is None:
        return None
    return [{"id": f"r{n + 1}", "label": f"{_fmt(x)} {unit}", "value": x, "unit": unit} for n, x in enumerate(picked)]


_COUNT = {"a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "half": 0.5}
_VESSEL = re.compile(r"\b(?P<n>\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|half(?:\s+a)?)\s+(?:(?:level|heaped|full|steel|big|small)\s+)?"
                     r"(?P<v>ladles?|cups?)\b", re.IGNORECASE)


def vessel_litres(how: str | None) -> tuple[float, str, float] | None:
    """(litres, the words, the count) for a count of ladles or cups in the model's own sentence ("one ladle pour of ghee"), by a fixed table.
    On the real clip Nova wrote "one ladle pour" and then gave 1 tbsp: the count of scoops went in as the number, never converted. A ladle
    holds about 3 tablespoons. Models describe well and convert badly, so code does the arithmetic for exactly that slip."""
    m = _VESSEL.search(how or "")
    if not m:
        return None
    n = m.group("n").lower()
    count = float(n) if re.fullmatch(r"\d+(?:\.\d+)?", n) else _COUNT.get(n.split()[0])
    if not count:
        return None
    vessel = "ladle" if m.group("v").lower().startswith("ladle") else "cup"
    return count * (LADLE_L if vessel == "ladle" else CUP_L), f"{m.group(0)}", count


def hint_litres(hint: dict, katori_l: float = DEFAULT_KATORI_L) -> float | None:
    unit, value = hint.get("unit"), hint.get("value")
    if unit not in HINT_UNITS or not isinstance(value, (int, float)) or value <= 0:
        return None
    if unit == "pinch":
        return value * PINCH_L
    if unit == "handful":
        return value * HANDFUL_L
    if unit == "ladle":
        return value * LADLE_L
    if unit == "cup":
        return value * CUP_L
    return to_liters(float(value), unit, katori_l)


def parse_spoken(text: str, ladder_kind: str, near: tuple[int, int] | None = None) -> tuple[float, str, str] | None:
    """A countable amount in Dadi's own words: (value, unit, matched text). 'chammach' is a tsp for spices, else a tbsp.

    near=(start, end) of the cue inside text: only an amount within NEAR_CHARS of it counts, and the closest one wins.
    """
    found = list(_SPOKEN.finditer(text or ""))
    if near is not None:
        found = [m for m in found if min(abs(m.start() - near[1]), abs(near[0] - m.end())) <= NEAR_CHARS or (m.start() <= near[1] and m.end() >= near[0])]
        found.sort(key=lambda m: max(0, m.start() - near[1], near[0] - m.end()))
    m = found[0] if found else None
    if not m:
        return None
    num = m.group("num").lower()
    value = float(num) if re.fullmatch(r"\d+(?:\.\d+)?", num) else _WORDS.get(num)
    if value is None:
        return None
    kind = _UNITS[m.group("unit").lower()]
    unit = ("tsp" if ladder_kind == "pinch" else "tbsp") if kind == "spoon" else kind
    return value, unit, m.group(0)


def _result(rung: dict, confidence: str, source: str, basis: list[str], ladder: list[dict], rebuilt: bool = False) -> dict:
    out = {"rungId": rung["id"], "label": rung["label"], "confidence": confidence, "source": source, "basis": basis,
           "ladderRungs": len(ladder)}
    if rebuilt:
        out["ladder"] = ladder  # the caller swaps it in and removes this key: the quest stores the ladder on the amount, not on the guess
    return out


def estimate(item: dict, hint: dict | None = None, priors: dict | None = None, katori_l: float = DEFAULT_KATORI_L) -> dict:
    """item: an andaaz dict (ladder, ladderKind, cueId, spokenPhrase, quote, ingredient). Returns the estimate dict.

    hint: the video model's {"value","unit","confidence"} for this step, or None.
    priors: {"<cueId>|<ingredient>": litres, "<cueId>|": litres} from the family's own measurements.
    """
    ladder = item["ladder"]
    basis: list[str] = []

    quote, phrase = item.get("quote", ""), item["spokenPhrase"]
    i = quote.lower().find(phrase.lower())
    spoken = parse_spoken(phrase, item["ladderKind"]) or \
        (parse_spoken(quote, item["ladderKind"], (i, i + len(phrase))) if i >= 0 else None)
    if spoken:
        value, unit, said = spoken
        snapped = _snap(to_liters(value, unit, katori_l) or 0, ladder, katori_l, SPOKEN_FACTOR)
        if snapped:
            return _result(snapped[0], "high", "spoken", [f"Dadi said \"{said}\""], ladder)
        basis.append(f"she said \"{said}\" but that size is not on this ladder")

    family_l = None
    if priors:
        key_i = f"{item.get('cueId')}|{(item.get('ingredient') or '').lower()}"
        family_l = priors.get(key_i) or priors.get(f"{item.get('cueId')}|")

    if hint:
        hl = hint_litres(hint, katori_l)
        counted = vessel_litres(hint.get("how"))
        used_vessel = None
        # Only the slip seen for real: the number it gave is just the count of scoops it described ("one ladle", value 1, unit tbsp).
        # A genuine estimate in spoons is left alone even if it differs from what the table would say.
        if counted and hl and hint.get("unit") in ("tsp", "tbsp") and abs(float(hint["value"]) - counted[2]) < 1e-9:
            hl, used_vessel = counted[0], counted[1]
        seed = zlib.crc32(f"{item.get('id')}|{item.get('ingredient')}|{item.get('levelN')}".encode()) if item.get("id") else 0
        # An estimate nobody has corroborated gets the wide scale; one that matches this family's own measurements does not need it.
        agrees = bool(family_l and hl and max(hl, family_l) / min(hl, family_l) <= AGREE_FACTOR)
        built = ladder_around(item["ladderKind"], hl, katori_l, seed, wide=not agrees) if hl else None
        use = built or ladder
        snapped = _snap(hl, use, katori_l) if hl else None
        if snapped:
            rung, _size = snapped
            fam_snap = _snap(family_l, use, katori_l) if family_l else None
            conf = min(_ORDER.get(hint.get("confidence") or "low", 0), 1)
            basis.append(f"the video model read about {hint['value']:g} {hint['unit']} from the hands and the spoon or bowl "
                         f"({hint.get('confidence') or 'low'} confidence)")
            if hint.get("how"):
                basis.append(f"it saw: {hint['how']}")
            if used_vessel:
                basis.append(f"\"{used_vessel}\" is {hl * 1000:g} ml by the kitchen size table, which is what was used instead of its number")
            if fam_snap and family_l and hl and max(hl, family_l) / min(hl, family_l) <= AGREE_FACTOR:
                conf = 2
                basis.append("this family's own measurements agree")
            elif fam_snap and fam_snap[0]["id"] != rung["id"]:
                basis.append(f"this family has measured it as {fam_snap[0]['label']}, which differs")
                conf = min(conf, 1)
            return _result(rung, _NAME[conf], "visual", basis, use, rebuilt=built is not None)
        basis.append("the video model's number was missing or not plausible for this ingredient, so it was ignored")

    fam_snap = _snap(family_l, ladder, katori_l) if family_l else None
    if fam_snap:
        basis.append("this family has measured this phrase before")
        return _result(fam_snap[0], "medium", "family", basis, ladder)

    idx = min(DEFAULT_RUNG.get(item.get("cueId", ""), 1), len(ladder) - 1)
    basis.append("no spoken amount, readable video estimate or family history: a typical reading of the phrase")
    return _result(ladder[idx], "low", "default", basis, ladder)
