import pytest

from thodasa import vocab


def test_seed_builds_valid_tsv():
    tsv = vocab.build_tsv()
    lines = tsv.strip().split("\n")
    assert lines[0] == "Phrase\tSoundsLike\tIPA\tDisplayAs"
    assert len(lines) - 1 >= 40
    for row in lines[1:]:
        phrase, sounds, ipa, display = row.split("\t")
        assert sounds == "" and ipa == "" and display
        vocab.validate_phrase(phrase)


def test_display_as_can_be_latin():
    tsv = vocab.build_tsv()
    assert "घी\t\t\tghee" in tsv and "मीडियम-फ्लेम\t\t\tmedium flame" in tsv


@pytest.mark.parametrize("bad", ["ghee", "घी 2", "घी२", "थोड़ा सा", "-घी", "घी-"])
def test_invalid_phrases_rejected(bad):
    with pytest.raises(ValueError):
        vocab.validate_phrase(bad)


def test_phrases_are_valid_unique_and_match_the_tsv_rows():
    p = vocab.phrases()
    assert p and len(p) == len(set(p))
    assert p == [row.split("\t")[0] for row in vocab.build_tsv().splitlines()[1:]]
    assert all("़" not in x for x in vocab.phrases(drop_risky=True))   # no nukta in the fallback list


def test_drop_risky_marks_fallback_still_valid():
    tsv = vocab.build_tsv(drop_risky=True)
    assert "़" not in tsv.split("\n", 1)[1].split("\t")[0]
    for row in tsv.strip().split("\n")[1:]:
        vocab.validate_phrase(row.split("\t")[0])
