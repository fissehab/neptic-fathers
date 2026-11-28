import json
from pathlib import Path

from normalize import normalize, normalize_with_map, word_count

FIX = Path(__file__).resolve().parents[1] / "fixtures" / "normalize_cases.json"


def test_shared_cases():
    for src, want in json.loads(FIX.read_text())["cases"]:
        assert normalize(src) == want, src


def test_map_points_back_to_source():
    src = "alpha  —  bravo self-\ncontrol “quote”"
    key, idx = normalize_with_map(src)
    assert len(key) == len(idx)
    for k, i in zip(key, idx):
        if k.isalpha():
            assert src[i] == k
    assert key == 'alphabravo selfcontrol "quote"'


def test_same_function_for_excerpt_and_source():
    page = "the brother said, ‘Keep watch-\nful and silent’ ; then he left"
    excerpt = "the brother said, 'Keep watchful and silent'; then he left"
    assert normalize(excerpt) == normalize(page)


def test_word_count():
    assert word_count("One, two; three's four-five.") == 5


def test_dash_is_a_removable_joint():
    from normalize import joint_positions
    # a text layer that lost the printed dash still matches the excerpt that restores it
    assert normalize("contrite—I mean") == normalize("contriteI mean")
    assert normalize("parts,—or") == normalize("parts,or")
    assert normalize("everywhere — beneath") == normalize("everywhere-beneath") == normalize("everywherebeneath")
    # ordinary word hyphens keep matching as before
    assert normalize("self-denial") == normalize("self-\ndenial") == "selfdenial"
    # where a dash was removed, the position is a joint (a possible word boundary)
    src = "the soul —and I am"
    key, idx = normalize_with_map(src)
    assert key == "the souland I am"
    assert key.index("and") in joint_positions(src, idx)
    k2, i2 = normalize_with_map("self-denial")
    assert joint_positions("self-denial", i2) == []
