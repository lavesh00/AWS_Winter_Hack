"""Deterministic Andaaz lexicon detector.

Finds vague-measure and doneness phrases in a word-timed transcript. No model is
involved: exact skeleton match, then Levenshtein <= 1 for keys of 5+ characters.
Multi-word cues use a 1-4 token sliding window (start of first, end of last).
"""
from __future__ import annotations

from dataclasses import dataclass

from .translit import levenshtein, skeleton

FUZZY_MIN_KEY = 5
_EDGE_PUNCT = " ,.;:!?\u0964\u0965\"'()-"
# The spec suggests 2-4 tokens; "jab tak rang na badle" is 5, so the window is derived from the lexicon.
HARD_MAX_WINDOW = 6

# kind: quantity (a vague amount -> Thoda Sa? round), doneness (a visual endpoint -> checkpoint),
#       pace (how long / how hard to cook), reference ("aise" - needs the video to resolve)
LEXICON: list[dict] = [
    {"id": "thoda_sa", "kind": "quantity", "forms": ["thoda sa", "thora sa", "थोड़ा सा", "थोड़ा-सा", "thodasa", "thoda saa"]},
    {"id": "thodi_si", "kind": "quantity", "forms": ["thodi si", "थोड़ी सी", "thodi-si"]},
    {"id": "zara_sa", "kind": "quantity", "forms": ["zara sa", "jara sa", "ज़रा सा", "जरा सा"]},
    {"id": "chutki_bhar", "kind": "quantity", "forms": ["chutki bhar", "chutki", "चुटकी भर", "चुटकी-भर", "चुटकी"]},
    {"id": "mutthi_bhar", "kind": "quantity", "forms": ["mutthi bhar", "mutthi", "muthi", "मुट्ठी भर", "मुट्ठी"]},
    {"id": "ek_chammach", "kind": "quantity", "forms": ["ek chammach", "ek chamach", "ek chamcha", "एक चम्मच", "एक चमचा"]},
    {"id": "ek_katori", "kind": "quantity", "forms": ["ek katori", "ek katora", "एक कटोरी", "एक कटोरा"]},
    {"id": "bas_itna", "kind": "quantity", "forms": ["bas itna", "बस इतना", "itna", "इतना"]},
    {"id": "andaaz_se", "kind": "quantity", "forms": ["andaaz se", "andaz se", "अंदाज़ से", "अंदाज से", "अंदाजे से"]},
    {"id": "jab_tak_rang", "kind": "doneness", "forms": ["jab tak rang na badle", "jab tak rang badle", "rang badalne tak", "रंग बदलने तक", "जब तक रंग न बदले", "रंग बदले"]},
    {"id": "khushboo", "kind": "doneness", "forms": ["khushboo aane tak", "khushbu aane tak", "khushboo", "खुशबू आने तक", "खुशबू"]},
    {"id": "sunehra", "kind": "doneness", "forms": ["sunehra", "sunahra", "sunehra hone tak", "सुनहरा", "सुनहरा होने तक"]},
    {"id": "tel_chhode", "kind": "doneness", "forms": ["tel chhodne tak", "ghee chhodne tak", "तेल छोड़ने तक", "घी छोड़ने तक"]},
    {"id": "gaadha", "kind": "doneness", "forms": ["gaadha hone tak", "gadha hone tak", "गाढ़ा होने तक", "गाढ़ा"]},
    {"id": "chalati_raho", "kind": "pace", "forms": ["chalati raho", "chalate raho", "chalte raho", "चलाती रहो", "चलाते रहो"]},
    {"id": "dheemi_aanch", "kind": "pace", "forms": ["dheemi aanch", "dhimi aanch", "dheemi aanch par", "धीमी आँच", "धीमी आंच"]},
    {"id": "tez_aanch", "kind": "pace", "forms": ["tez aanch", "तेज़ आँच", "तेज आंच"]},
    {"id": "aise", "kind": "reference", "forms": ["aise", "aisa", "ऐसे", "ऐसा"]},
    {"id": "bhuno", "kind": "pace", "forms": ["bhuno", "bhoono", "भूनो", "भूनना"]},
]


@dataclass(frozen=True)
class _Form:
    cue_id: str
    kind: str
    key: str
    ntokens: int


def _build_index() -> list[_Form]:
    forms: list[_Form] = []
    for entry in LEXICON:
        for text in entry["forms"]:
            ntok = len(text.replace("-", " ").split())
            forms.append(_Form(entry["id"], entry["kind"], skeleton(text), ntok))
    return forms


_INDEX = _build_index()
_KINDS = {e["id"]: e["kind"] for e in LEXICON}
MAX_WINDOW = min(HARD_MAX_WINDOW, max(f.ntokens for f in _INDEX))


def cue_kind(cue_id: str) -> str:
    return _KINDS[cue_id]


def _score(window_key: str, form: _Form) -> str | None:
    if window_key == form.key:
        return "exact"
    if len(form.key) >= FUZZY_MIN_KEY and len(window_key) >= FUZZY_MIN_KEY:
        if levenshtein(window_key, form.key, 1) <= 1:
            return "fuzzy"
    return None


def detect_cues(words: list[dict]) -> list[dict]:
    """words: transcript.v1 words ({i,text,startMs,endMs,...}). Returns non-overlapping cue hits."""
    candidates: list[tuple[int, int, int, int, _Form, str]] = []
    n = len(words)
    for start in range(n):
        for size in range(1, MAX_WINDOW + 1):
            end = start + size
            if end > n:
                break
            key = skeleton(" ".join(w["text"] for w in words[start:end]))
            if not key:
                continue
            for form in _INDEX:
                # window tokens are joined before keying, so "thoda"+"sa" and a single
                # token "thodasa" meet at the same key regardless of tokenisation.
                how = _score(key, form)
                if how:
                    candidates.append((size, 0 if how == "exact" else 1, start, end, form, how))
    # longest window first, exact before fuzzy, earliest first
    candidates.sort(key=lambda c: (-c[0], c[1], c[2]))
    taken = [False] * n
    hits: list[dict] = []
    for size, _rank, start, end, form, how in candidates:
        if any(taken[start:end]):
            continue
        for k in range(start, end):
            taken[k] = True
        seg = words[start:end]
        hits.append({
            "cueId": form.cue_id,
            "kind": form.kind,
            "text": " ".join(w["text"] for w in seg).strip(_EDGE_PUNCT),
            "wordIndexStart": seg[0]["i"],
            "wordIndexEnd": seg[-1]["i"],
            "startMs": seg[0]["startMs"],
            "endMs": seg[-1]["endMs"],
            "match": how,
        })
    hits.sort(key=lambda h: h["startMs"])
    return hits


def words_from_text(text: str, step_ms: int = 400) -> list[dict]:
    """Build a toy word list from plain text (tests and the manual path)."""
    out = []
    for i, tok in enumerate(text.split()):
        out.append({"i": i, "text": tok, "startMs": i * step_ms, "endMs": i * step_ms + step_ms - 50})
    return out
