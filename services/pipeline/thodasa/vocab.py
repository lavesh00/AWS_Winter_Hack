"""Transcribe custom vocabulary (hi-IN) for kitchen Hindi.

Table format: UTF-8 TSV with header Phrase<TAB>SoundsLike<TAB>IPA<TAB>DisplayAs.
Phrase: Devanagari only, words joined by hyphens, no digits. SoundsLike and IPA stay empty.
If CreateVocabulary FAILS, read FailureReason and drop nukta/chandrabindu spellings.
"""
from __future__ import annotations

import re

HEADER = "Phrase\tSoundsLike\tIPA\tDisplayAs"
_OK = re.compile(r"^[ऀ-ॿ]+(?:-[ऀ-ॿ]+)*$")
_DIGIT = re.compile(r"[0-9०-९]")

# (phrase, displayAs or None)
SEED: list[tuple[str, str | None]] = [
    ("घी", "ghee"), ("थोड़ा-सा", None), ("चुटकी-भर", None), ("जीरा", None), ("हल्दी", None),
    ("लाल-मिर्च", None), ("धनिया", None), ("हींग", None), ("राई", None), ("कसूरी-मेथी", None),
    ("गरम-मसाला", None), ("अदरक", None), ("लहसुन", None), ("बेसन", None), ("कड़ाही", None),
    ("तवा", None), ("तड़का", None), ("छौंक", None), ("भूनो", None), ("सुनहरा", None),
    ("रंग-बदले", None), ("धीमी-आँच", None), ("तेज़-आँच", None), ("चम्मच", None), ("कटोरी", None),
    ("चलाते-रहो", None), ("खुशबू", None), ("तेल-छोड़ने-तक", None), ("मीडियम-फ्लेम", "medium flame"),
    ("गाजर", None), ("दूध", None), ("खोया", None), ("चीनी", None), ("इलायची", None),
    ("काजू", None), ("किशमिश", None), ("बादाम", None), ("मावा", None), ("गुड़", None),
    ("तिल", None), ("सरसों", None), ("पिन्नी", None), ("मुट्ठी-भर", None),
]


def validate_phrase(phrase: str) -> None:
    if _DIGIT.search(phrase):
        raise ValueError(f"digits not allowed: {phrase!r}")
    if not _OK.match(phrase):
        raise ValueError(f"phrase must be Devanagari words joined by hyphens: {phrase!r}")


def strip_risky_marks(phrase: str) -> str:
    """Fallback after a FAILED vocabulary: drop nukta and chandrabindu."""
    return phrase.replace("़", "").replace("ँ", "ं")


def phrases(seed: list[tuple[str, str | None]] = SEED, drop_risky: bool = False) -> list[str]:
    """The inline phrase list for CreateVocabulary (list format: no S3 file needed). It has no DisplayAs column,
    so 'ghee' and 'medium flame' keep their Devanagari spelling; the lexicon matches on a transliterated skeleton."""
    out: list[str] = []
    for phrase, _ in seed:
        p = strip_risky_marks(phrase) if drop_risky else phrase
        validate_phrase(p)
        if p not in out:
            out.append(p)
    return out


def build_tsv(seed: list[tuple[str, str | None]] = SEED, drop_risky: bool = False) -> str:
    rows, seen = [HEADER], set()
    for phrase, display in seed:
        p = strip_risky_marks(phrase) if drop_risky else phrase
        validate_phrase(p)
        if p in seen:
            continue
        seen.add(p)
        rows.append(f"{p}\t\t\t{display or p.replace('-', ' ')}")
    return "\n".join(rows) + "\n"
