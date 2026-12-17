"""Finds phrases that LOOK like a vague amount but are not in the lexicon.

The lexicon (lexicon.py) is a fixed list, so a speaker who says "kuch boondein" or "swad anusar" would slip past
it. This module casts a wider, grammar-shaped net over the words the lexicon did not claim. It never decides:
every hit is only a *suggestion* that the Keeper must add or dismiss, and it blocks publishing until she does
(a silent miss is the worse failure). No model is involved, so the same words always give the same result.

Patterns (each token is compared as a skeleton, so Devanagari and romanised spellings both work):
  opener_noun   kuch / thoda / thodi / zara / jara + the next word        "kuch boondein"
  half_unit     adha / aadha / dedh / dhai + a measure word               "adha katori"
  range_unit    two number words + a measure word                         "do teen chammach"
  by_feel       swad / hisaab / jitna / zaroorat / anusar ...             "swad anusar", "apne hisaab se"
  x_bhar        any word + bhar                                           "glass bhar"
"""
from __future__ import annotations

from .translit import levenshtein, skeleton

_EDGE = " ,.;:!?।॥\"'()-"


def _keys(*forms: str) -> frozenset[str]:
    return frozenset(k for k in (skeleton(f) for f in forms) if k)


OPENERS = _keys("kuch", "कुछ", "thoda", "थोड़ा", "thodi", "थोड़ी", "thode", "थोड़े", "thora", "thori", "zara", "ज़रा", "jara", "जरा")
HALVES = _keys("adha", "aadha", "आधा", "aadhi", "adhi", "आधी", "dedh", "डेढ़", "dhai", "ढाई", "poora", "pura", "पूरा")
UNITS = _keys("katori", "कटोरी", "katora", "कटोरा", "chammach", "chamach", "चम्मच", "chamcha", "चमचा", "mutthi", "मुट्ठी",
              "chutki", "चुटकी", "boond", "boondein", "boonden", "बूंद", "बूँद", "glass", "gilas", "गिलास", "cup", "कप",
              "bowl", "spoon", "tbsp", "tsp", "karchhi", "कड़छी", "lota", "mug", "handful", "pinch")
NUMBERS = _keys("ek", "एक", "do", "दो", "teen", "तीन", "char", "chaar", "चार", "paanch", "panch", "पाँच", "पांच",
                "chhe", "che", "छह", "saat", "सात", "aath", "आठ", "nau", "नौ", "das", "दस", "2", "3", "4", "5", "6", "10")
BY_FEEL = _keys("swad", "swaad", "स्वाद", "hisaab", "hisab", "हिसाब", "jitna", "jitni", "jitne", "जितना", "जितनी", "जितने",
                "zaroorat", "jarurat", "zarurat", "ज़रूरत", "जरूरत", "anusar", "anusaar", "अनुसार", "mann", "मन")
BHAR = _keys("bhar", "भर")
UTNA = _keys("utna", "utni", "utne", "उतना", "उतनी", "उतने")
JITNA = _keys("jitna", "jitni", "jitne", "जितना", "जितनी", "जितने")
SA_SI = _keys("sa", "si", "se", "saa", "सा", "सी", "से")
# little words that are not the thing being measured ("pani se bhar do" is not "se bhar")
PARTICLES = _keys("se", "से", "ke", "के", "ka", "का", "ki", "की", "ko", "को", "ne", "ne", "mein", "me", "में", "par", "पर", "bhi", "भी", "aur", "और", "to", "तो")
MINE = _keys("apne", "apni", "अपने", "अपनी")

# Which answer ladder fits a measure word. Only a suggestion; the Keeper picks.
UNIT_LADDER = {
    **{k: "katori" for k in _keys("katori", "कटोरी", "katora", "कटोरा", "bowl", "cup", "कप", "glass", "gilas", "गिलास", "mug", "lota")},
    **{k: "spoon" for k in _keys("chammach", "chamach", "चम्मच", "chamcha", "चमचा", "spoon", "tbsp", "tsp", "karchhi", "कड़छी")},
    **{k: "handful" for k in _keys("mutthi", "मुट्ठी", "handful")},
    **{k: "pinch" for k in _keys("chutki", "चुटकी", "pinch", "boond", "boondein", "boonden", "बूंद", "बूँद")},
}


def _in(key: str, group: frozenset[str]) -> bool:
    if not key:
        return False
    if key in group:
        return True
    return len(key) >= 5 and any(len(g) >= 5 and levenshtein(key, g, 1) <= 1 for g in group)


def suggest_candidates(words: list[dict], hits: list[dict]) -> list[dict]:
    """words: transcript.v1 words. hits: what lexicon.detect_cues already found (never re-suggested)."""
    n = len(words)
    taken = [False] * n
    index_of = {w["i"]: pos for pos, w in enumerate(words)}
    for h in hits:
        for pos in range(index_of.get(h["wordIndexStart"], 0), index_of.get(h["wordIndexEnd"], -1) + 1):
            taken[pos] = True
    key = [skeleton(w["text"]) for w in words]
    out: list[dict] = []

    def free(a: int, b: int) -> bool:
        return b <= n and not any(taken[a:b])

    def take(a: int, b: int, pattern: str, reason: str, unit: str | None = None) -> None:
        for k in range(a, b):
            taken[k] = True
        seg = words[a:b]
        out.append({
            "text": " ".join(w["text"] for w in seg).strip(_EDGE), "kind": "quantity", "pattern": pattern, "reason": reason,
            "wordIndexStart": seg[0]["i"], "wordIndexEnd": seg[-1]["i"], "startMs": seg[0]["startMs"], "endMs": seg[-1]["endMs"],
            "suggestedLadder": UNIT_LADDER.get(unit or "", "spoon"),
        })

    for i in range(n):
        if taken[i]:
            continue
        # range_unit: "do teen chammach"
        if i + 2 < n and _in(key[i], NUMBERS) and _in(key[i + 1], NUMBERS) and _in(key[i + 2], UNITS) and free(i, i + 3):
            take(i, i + 3, "range_unit", "a range of numbers with a measure word", key[i + 2]); continue
        # half_unit: "adha katori"
        if i + 1 < n and _in(key[i], HALVES) and _in(key[i + 1], UNITS) and free(i, i + 2):
            take(i, i + 2, "half_unit", "a fraction with a measure word", key[i + 1]); continue
        # x_bhar: "glass bhar"
        if i + 1 < n and _in(key[i + 1], BHAR) and key[i] and not _in(key[i], PARTICLES) and free(i, i + 2):
            take(i, i + 2, "x_bhar", "'... bhar' means a vessel full, of an unstated size", key[i]); continue
        # opener_noun: "kuch boondein" (the next word is the thing being measured)
        if _in(key[i], OPENERS) and i + 1 < n and key[i + 1]:
            # "thode se kaju": skip the little sa/si/se so the thing measured is included
            end = i + 3 if _in(key[i + 1], SA_SI) and i + 2 < n and key[i + 2] else i + 2
            if free(i, end):
                take(i, end, "opener_noun", "a vague quantity word followed by what it measures", key[end - 1]); continue
        # by_feel: "swad anusar", "apne hisaab se"
        if _in(key[i], BY_FEEL):
            start = i - 1 if i > 0 and _in(key[i - 1], MINE) and free(i - 1, i) else i  # "apne hisaab se"
            end = i + 1
            if _in(key[i], JITNA):  # "jitna ghee chahiye utna": run to the matching utna if it is close
                for j in range(i + 1, min(n, i + 5)):
                    if _in(key[j], UTNA):
                        end = j + 1
                        break
            elif i + 1 < n and _in(key[i + 1], BY_FEEL | PARTICLES):
                end = i + 2
            if free(start, end):
                take(start, end, "by_feel", "an amount left to judgement rather than a measure")
    out.sort(key=lambda c: c["startMs"])
    return out
