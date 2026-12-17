"""Dual-script normalisation: Devanagari and romanised Hinglish -> one comparable key.

Pipeline: NFC -> strip nukta -> transliterate Devanagari to a roman skeleton ->
collapse long vowels / spelling variants -> strip a trailing 'a'.
Both scripts go through the same final skeleton() so that
"थोड़ा सा", "thoda sa" and "thora sa" can meet in the middle.
"""
from __future__ import annotations

import re
import unicodedata

NUKTA = "़"
VIRAMA = "्"
SCHWA = "ə"  # sentinel for an inherent 'a' that may be deleted at word end

_CONSONANTS = {
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n",
    "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
    "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh",
    "स": "s", "ह": "h", "ळ": "l",
}
_INDEP_VOWELS = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri",
    "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ॲ": "e",
}
_MATRAS = {
    "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
    "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
    "ॉ": "o", "ॅ": "e",
}
_MARKS = {"ं": "n", "ँ": "n", "ः": "h"}
# precomposed nukta letters are composition exclusions: NFC leaves base+nukta, but be safe.
_PRECOMPOSED = {"क़": "क", "ख़": "ख", "ग़": "ग", "ज़": "ज",
                "ड़": "ड", "ढ़": "ढ", "फ़": "फ", "य़": "य"}
_DEVA_DIGITS = {chr(0x0966 + i): str(i) for i in range(10)}

_DEVA_RE = re.compile(r"[ऀ-ॿ]")


def has_devanagari(text: str) -> bool:
    return bool(_DEVA_RE.search(text))


def devanagari_to_roman(text: str) -> str:
    """Transliterate Devanagari runs to a rough roman form; other characters pass through."""
    text = unicodedata.normalize("NFC", text)
    for k, v in _PRECOMPOSED.items():
        text = text.replace(k, v)
    text = text.replace(NUKTA, "")
    out: list[str] = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        if ch in _CONSONANTS:
            out.append(_CONSONANTS[ch])
            nxt = text[i + 1] if i + 1 < n else ""
            if nxt in _MATRAS:
                out.append(_MATRAS[nxt])
                i += 1
            elif nxt == VIRAMA:
                i += 1
            else:
                out.append(SCHWA)
        elif ch in _INDEP_VOWELS:
            out.append(_INDEP_VOWELS[ch])
        elif ch in _MARKS:
            out.append(_MARKS[ch])
        elif ch in _DEVA_DIGITS:
            out.append(_DEVA_DIGITS[ch])
        elif ch == "।" or ch == "॥":  # danda
            out.append(" ")
        else:
            out.append(ch)
        i += 1
    roman = "".join(out)

    # The inherent schwa is dropped at the end of a word and kept (as 'a') elsewhere.
    # A one-consonant word such as न ("na") keeps it, otherwise it would have no vowel.
    def _fix(m: re.Match) -> str:
        tok = m.group(0)
        if tok.endswith(SCHWA):
            stem = tok[:-1]
            tok = stem if re.search("[aeiou" + SCHWA + "]", stem) else stem + "a"
        return tok.replace(SCHWA, "a")

    return re.sub(r"\w+", _fix, roman)


_LONG = [("aa", "a"), ("ee", "i"), ("ii", "i"), ("oo", "u"), ("uu", "u")]
_SPELL = [("ph", "f"), ("w", "v"), ("z", "j"), ("q", "k"), ("x", "ks")]


def skeleton(text: str) -> str:
    """Comparable key for a word or phrase. Spaces and punctuation are removed."""
    # Word by word: schwa deletion and the trailing-'a' rule are per word, so a phrase keyed
    # as one string must not be transliterated as one long Devanagari word.
    roman = devanagari_to_roman(text).lower()
    return "".join(_skeleton_word(w) for w in re.findall(r"[a-z0-9]+", roman))


def _skeleton_word(word: str) -> str:
    for a, b in _SPELL:
        word = word.replace(a, b)
    for a, b in _LONG:
        word = word.replace(a, b)
    word = re.sub(r"(.)\1+", r"\1", word)  # tt -> t, ll -> l
    if len(word) > 3 and word.endswith("a"):
        word = word[:-1]
    return word


def roman_display(text: str) -> str:
    """Human-readable roman form for UI and logs (not for matching)."""
    return re.sub(r"\s+", " ", devanagari_to_roman(text)).strip()


def levenshtein(a: str, b: str, limit: int = 2) -> int:
    """Edit distance with an early exit once it exceeds `limit`."""
    if a == b:
        return 0
    if abs(len(a) - len(b)) > limit:
        return limit + 1
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        if min(cur) > limit:
            return limit + 1
        prev = cur
    return prev[-1]
