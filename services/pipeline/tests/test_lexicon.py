import pytest

from thodasa.lexicon import detect_cues, words_from_text
from thodasa.translit import has_devanagari, levenshtein, skeleton

# (phrase, expected cue ids in order). 20+ Hindi / Hinglish phrases, both scripts.
CASES = [
    ("bas thoda sa ghee daalo", ["thoda_sa"]),
    ("थोड़ा सा घी डालो", ["thoda_sa"]),
    ("thora sa namak", ["thoda_sa"]),
    ("thodasa ghee", ["thoda_sa"]),
    ("थोड़ी सी चीनी", ["thodi_si"]),
    ("chutki bhar haldi", ["chutki_bhar"]),
    ("चुटकी भर इलायची", ["chutki_bhar"]),
    ("ek mutthi kaju", ["mutthi_bhar"]),
    ("मुट्ठी भर किशमिश", ["mutthi_bhar"]),
    ("ek chammach cheeni", ["ek_chammach"]),
    ("एक चम्मच घी", ["ek_chammach"]),
    ("andaaz se daalna", ["andaaz_se"]),
    ("अंदाज़ से डालना", ["andaaz_se"]),
    ("jab tak rang na badle chalati raho", ["jab_tak_rang", "chalati_raho"]),
    ("जब तक रंग न बदले", ["jab_tak_rang"]),
    ("khushboo aane tak bhuno", ["khushboo", "bhuno"]),
    ("sunehra hone tak", ["sunehra"]),
    ("tel chhodne tak", ["tel_chhode"]),
    ("dheemi aanch par", ["dheemi_aanch"]),
    ("bas itna", ["bas_itna"]),
    ("aise karte raho", ["aise"]),
    ("ek katori doodh", ["ek_katori"]),
]
NEGATIVES = ["gajar ko kaddukas karo", "doodh ubaal lo", "kal subah milte hain", "pyaaz kaato"]


@pytest.mark.parametrize("text,expected", CASES)
def test_detects_cues(text, expected):
    hits = detect_cues(words_from_text(text))
    assert [h["cueId"] for h in hits] == expected, (text, hits)


@pytest.mark.parametrize("text", NEGATIVES)
def test_no_false_positives(text):
    assert detect_cues(words_from_text(text)) == []


def test_precision_recall_on_labelled_set():
    tp = fp = fn = 0
    for text, expected in CASES + [(t, []) for t in NEGATIVES]:
        got = [h["cueId"] for h in detect_cues(words_from_text(text))]
        tp += sum(1 for g in got if g in expected)
        fp += sum(1 for g in got if g not in expected)
        fn += sum(1 for e in expected if e not in got)
    precision, recall = tp / (tp + fp), tp / (tp + fn)
    print(f"cue precision={precision:.3f} recall={recall:.3f} (tp={tp} fp={fp} fn={fn})")
    assert precision >= 0.9 and recall >= 0.85


def test_hit_times_span_first_to_last_word():
    words = words_from_text("bas thoda sa ghee", step_ms=1000)
    hit = detect_cues(words)[0]
    assert (hit["startMs"], hit["endMs"]) == (words[1]["startMs"], words[2]["endMs"])


def test_longest_match_wins():
    hit = detect_cues(words_from_text("chutki bhar"))[0]
    assert hit["text"] == "chutki bhar"


def test_fuzzy_requires_five_chars():
    # 'chutka' is one edit from 'chutki' (6 chars) so it fuzzy-matches ...
    assert detect_cues(words_from_text("chutka"))[0]["match"] == "fuzzy"
    # ... but 'itni' must NOT match the 4-char key 'itna'
    assert detect_cues(words_from_text("itni")) == []


def test_skeleton_meets_in_the_middle():
    assert skeleton("थोड़ा") == skeleton("thoda") == skeleton("thodaa")
    assert skeleton("सा") == skeleton("sa") == "sa"
    assert skeleton("न") == skeleton("na") == "na"
    assert skeleton("अंदाज़") == skeleton("andaaz") == skeleton("andaj")
    assert has_devanagari("घी") and not has_devanagari("ghee")


def test_levenshtein_limit():
    assert levenshtein("chutki", "chutka", 1) == 1
    assert levenshtein("abc", "xyz", 1) > 1


def test_hit_text_has_no_edge_punctuation():
    words = words_from_text("बस इतना, ज़्यादा नहीं")
    assert detect_cues(words)[0]["text"] == "बस इतना"
