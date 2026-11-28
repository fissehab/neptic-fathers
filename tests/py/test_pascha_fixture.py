"""The committed Pascha oracle fixture (DESIGN §5.9, §6).

tests/fixtures/pascha_orthodox_1583_4099.json holds the Gregorian date of
Eastern Orthodox (= Coptic) Pascha for every year 1583-4099, produced by
python-dateutil's easter(year, EASTER_ORTHODOX). The Node calendar suite
(tests/js/coptic.test.mjs) checks app/js/core/coptic.js against it.

This test proves the fixture is exactly dateutil's output. Regenerate with:
    python3 tests/py/test_pascha_fixture.py --write
"""
import json
import pathlib
import sys

import pytest

FIXTURE = pathlib.Path(__file__).resolve().parents[1] / "fixtures" / "pascha_orthodox_1583_4099.json"
FIRST, LAST = 1583, 4099


def oracle():
    from dateutil.easter import EASTER_ORTHODOX, easter
    return [easter(y, EASTER_ORTHODOX).isoformat() for y in range(FIRST, LAST + 1)]


def build():
    import dateutil
    return {
        "description": "Gregorian date of Eastern Orthodox (= Coptic) Pascha, one entry per year from first_year to last_year.",
        "oracle": f"python-dateutil {dateutil.__version__}: dateutil.easter.easter(year, EASTER_ORTHODOX)",
        "first_year": FIRST,
        "last_year": LAST,
        "dates": oracle(),
    }


def test_fixture_matches_dateutil():
    pytest.importorskip("dateutil")
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert data["first_year"] == FIRST and data["last_year"] == LAST
    assert len(data["dates"]) == LAST - FIRST + 1
    assert data["dates"] == oracle()


def test_fixture_anchors():
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    by_year = dict(zip(range(FIRST, LAST + 1), data["dates"]))
    assert by_year[2023] == "2023-04-16"
    assert by_year[2024] == "2024-05-05"
    assert by_year[2025] == "2025-04-20"
    assert by_year[2026] == "2026-04-12"
    assert by_year[2027] == "2027-05-02"


if __name__ == "__main__":
    if "--write" in sys.argv:
        FIXTURE.parent.mkdir(parents=True, exist_ok=True)
        FIXTURE.write_text(json.dumps(build(), indent=0) + "\n", encoding="utf-8")
        print(f"wrote {FIXTURE}")
