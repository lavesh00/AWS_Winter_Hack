import pytest

from thodasa import aligner
from thodasa.evaluate import LabelError, edit_distance, evaluate, score_alignments, score_cues, to_markdown, validate_labels, wer
from thodasa.lexicon import detect_cues, words_from_text


def doc_for(text: str, step_ms: int = 1000) -> dict:
    words = words_from_text(text, step_ms)
    return {"backend": "manual", "text": text, "words": words, "detectedCues": detect_cues(words)}


def labels(**kw) -> dict:
    base = {"schema": "thodasa.labels.v1", "clipId": "t", "labeller": "AB", "provenance": "synthetic", "cues": []}
    return {**base, **kw}


def test_wer_basics():
    assert wer("bas thoda sa ghee", "bas thoda sa ghee") == 0
    assert wer("bas thoda sa ghee", "bas thoda ghee") == 0.25  # one deletion in four words
    assert wer("a b", "a c") == 0.5
    assert wer("", "anything") is None
    assert wer("Thoda, SA ghee!", "thoda sa ghee") == 0  # case and punctuation do not count


def test_edit_distance():
    assert edit_distance(list("kitten"), list("sitting")) == 3


def test_perfect_detection_scores_one():
    d = doc_for("bas thoda sa ghee daalo")
    lab = [{"cueId": "thoda_sa", "startS": 1.0, "endS": 2.9}]
    r = score_cues(lab, d["detectedCues"])
    assert (r["tp"], r["fp"], r["fn"], r["precision"], r["recall"]) == (1, 0, 0, 1.0, 1.0)


def test_miss_and_false_alarm_are_listed_not_hidden():
    d = doc_for("bas thoda sa ghee daalo")
    lab = [{"cueId": "chutki_bhar", "startS": 1.0, "endS": 2.0}]  # labeller heard chutki, system found thoda_sa
    r = score_cues(lab, d["detectedCues"])
    assert (r["tp"], r["fp"], r["fn"]) == (0, 1, 1)
    assert r["misses"][0]["cueId"] == "chutki_bhar" and r["falseAlarms"][0]["cueId"] == "thoda_sa"
    assert r["f1"] == 0.0


def test_start_time_tolerance():
    d = doc_for("bas thoda sa ghee")  # hit starts at 1.0 s
    assert score_cues([{"cueId": "thoda_sa", "startS": 2.2, "endS": 3}], d["detectedCues"], tol_s=1.0)["tp"] == 0
    assert score_cues([{"cueId": "thoda_sa", "startS": 1.8, "endS": 3}], d["detectedCues"], tol_s=1.0)["tp"] == 1


def test_one_to_one_matching():
    d = doc_for("thoda sa thoda sa")
    lab = [{"cueId": "thoda_sa", "startS": 0.0, "endS": 1.0}]
    r = score_cues(lab, d["detectedCues"], tol_s=5.0)
    assert (r["tp"], r["fp"]) == (1, 1)  # the second hit cannot reuse the same label


def test_empty_sets_do_not_divide_by_zero():
    r = score_cues([], [])
    assert r["precision"] is None and r["recall"] is None and r["f1"] is None


def test_alignment_accuracy():
    d = doc_for("bas thoda sa ghee daalo")
    events = [{"startS": 1.2, "endS": 3.0, "action": "pours ghee", "cue": "thoda sa"}]
    al = aligner.align(d["detectedCues"], events)
    good = [{"cueId": "thoda_sa", "cueStartS": 1.0, "expect": "matched", "visualStartS": 1.2, "visualEndS": 3.0}]
    assert score_alignments(good, al)["accuracy"] == 1.0
    wrong_place = [{"cueId": "thoda_sa", "cueStartS": 1.0, "expect": "matched", "visualStartS": 8.0, "visualEndS": 9.0}]
    assert score_alignments(wrong_place, al)["accuracy"] == 0.0
    claim_none = [{"cueId": "thoda_sa", "cueStartS": 1.0, "expect": "speech_only"}]
    assert score_alignments(claim_none, al)["accuracy"] == 0.0


def test_undetected_cue_counts_as_alignment_failure():
    r = score_alignments([{"cueId": "thoda_sa", "cueStartS": 1.0, "expect": "speech_only"}], [])
    assert r["accuracy"] == 0.0 and "not detected" in r["rows"][0]["why"]


@pytest.mark.parametrize("bad", [
    {"schema": "x"}, {"provenance": "guess"}, {"labeller": ""},
    {"cues": [{"cueId": "a", "startS": 5, "endS": 1}]},
    {"alignments": [{"cueId": "a", "expect": "maybe"}]},
    {"alignments": [{"cueId": "a", "expect": "matched"}]},
])
def test_label_validation(bad):
    with pytest.raises(LabelError):
        validate_labels(labels(**bad))


def test_synthetic_labels_are_never_claimable_even_with_many_cues():
    d = doc_for("bas thoda sa ghee daalo")
    many = [{"cueId": "thoda_sa", "startS": float(i), "endS": float(i) + 1} for i in range(30)]
    r = evaluate(labels(cues=many, provenance="synthetic"), d)
    assert r["claimable"] is False and "Not a claim" in r["claimNote"]


def test_hand_labels_need_enough_cues_to_be_claimable():
    d = doc_for("bas thoda sa ghee")
    few = evaluate(labels(provenance="hand_labelled", cues=[{"cueId": "thoda_sa", "startS": 1.0, "endS": 2.0}]), d)
    assert few["claimable"] is False
    many = [{"cueId": "thoda_sa", "startS": float(i), "endS": float(i) + 1} for i in range(20)]
    assert evaluate(labels(provenance="hand_labelled", cues=many), d)["claimable"] is True


def test_report_includes_wer_and_markdown_has_no_unmeasured_numbers():
    d = doc_for("bas thoda sa ghee daalo")
    r = evaluate(labels(referenceTranscript="bas thoda sa ghee dalo", cues=[{"cueId": "thoda_sa", "startS": 1, "endS": 3}]), d)
    assert r["wer"] == pytest.approx(0.2)
    md = to_markdown(r)
    assert "Alignment accuracy | n/a" in md and "synthetic" in md


def test_suggester_flags_are_reported_separately_from_lexicon_recall():
    from thodasa.suggest import suggest_candidates
    text = "bas thoda sa ghee aur kuch boondein nimbu"
    d = doc_for(text)
    d["suggestedCues"] = suggest_candidates(d["words"], d["detectedCues"])
    lab = [{"cueId": "thoda_sa", "startS": 1.0, "endS": 3.0}, {"cueId": "unlisted", "startS": 5.0, "endS": 7.0},
           {"cueId": "unlisted", "startS": 40.0, "endS": 41.0}]  # the last one is nowhere near anything flagged
    r = score_cues(lab, d["detectedCues"])
    assert r["recall"] == pytest.approx(1 / 3)  # the lexicon found one of three: its own number is not flattered
    rep = evaluate(labels(cues=lab), d)
    s = rep["cues"]["suggester"]
    assert (s["lexiconMisses"], s["flaggedForKeeper"], s["silentMisses"]) == (2, 1, 1)
    assert "flagged for the Keeper" in to_markdown(rep)
