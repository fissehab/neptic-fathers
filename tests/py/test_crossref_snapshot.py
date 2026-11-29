"""validate.py cross-references and the schedule-snapshot gate, on mutated copies of the
synthetic fixture content (tests/fixtures/site_content)."""
import json
import shutil

import pytest

from conftest import ROOT

FIX = ROOT / "tests" / "fixtures" / "site_content"


@pytest.fixture
def content(tmp_path, monkeypatch):
    c = tmp_path / "c"
    shutil.copytree(FIX, c)
    monkeypatch.setenv("NF_CONTENT", str(c))
    return c


def edit(path, fn):
    data = json.loads(path.read_text())
    fn(data)
    path.write_text(json.dumps(data, indent=1))


def xref(c):
    import validate
    return validate.crossref(c)


def test_fixture_is_clean(content):
    import validate
    assert xref(content) == ([], [])
    assert validate.run(None) == 0


@pytest.mark.parametrize("mutate, expect", [
    (lambda c: edit(c / "paths.json", lambda d: d["paths"][0]["days"].__setitem__(0, "zz-ghost-01")),
     "names day 'zz-ghost-01', which does not exist"),
    (lambda c: edit(c / "sayings" / "fx-desert-alpha-001.json", lambda d: d["subthemes"].append("no-such-theme")),
     "subthemes 'no-such-theme' is not in themes.json"),
    (lambda c: edit(c / "sayings" / "fx-desert-alpha-001.json", lambda d: d["day_themes"].append("no-such-theme")),
     "day_themes 'no-such-theme' is not in themes.json"),
    (lambda c: edit(c / "days" / "humility-01.json", lambda d: d.__setitem__("day_theme", "no-such-theme")),
     "day humility-01: day_theme 'no-such-theme'"),
    (lambda c: edit(c / "days" / "humility-01.json", lambda d: d["seasons"].append("no-such-season")),
     "season 'no-such-season' is not in seasons.json"),
    (lambda c: edit(c / "themes.json", lambda d: d["themes"][0].__setitem__("opposite", "no-such-theme")),
     "opposite 'no-such-theme'"),
    (lambda c: edit(c / "sayings" / "fx-desert-alpha-001.json", lambda d: d.__setitem__("work", "no-such-work")),
     "work 'no-such-work' is not in works.json"),
])
def test_broken_references_are_errors(content, mutate, expect):
    import validate
    mutate(content)
    errors, _ = xref(content)
    assert any(expect in e for e in errors), errors
    assert validate.run(None) == 1


def test_withdrawn_path_day_is_an_error(content):
    edit(content / "days" / "humility-01.json", lambda d: d.__setitem__("status", "withdrawn"))
    assert any("which is not published" in e for e in xref(content)[0])


def test_seasons_days_must_match_the_day_tags(content):
    # watchfulness-01 is tagged great-lent
    edit(content / "seasons.json", lambda d: d["seasons"][0].__setitem__("days", ["humility-01", "zz-ghost-01"]))
    errors, _ = xref(content)
    assert any("lists 'zz-ghost-01', which does not exist" in e for e in errors)
    assert any("lists 'humility-01', which is not a published ordinary day tagged" in e for e in errors)
    assert any("'watchfulness-01' is tagged with the season but not listed" in e for e in errors)
    edit(content / "seasons.json", lambda d: d["seasons"][0].__setitem__("days", ["watchfulness-01"]))
    assert xref(content)[0] == []


def test_verified_feast_needs_its_feast_day(content):
    (content / "feasts.json").write_text(json.dumps([{"saint": "abba-test", "status": "verified",
                                                       "coptic": {"month": 5, "day": 22}}]))
    assert any("has no published day 'feast-abba-test'" in e for e in xref(content)[0])
    (content / "feasts.json").write_text(json.dumps([{"saint": "abba-test", "status": "uncertain-identity", "coptic": None}]))
    assert xref(content)[0] == []


def test_unused_pronunciation_is_a_warning(content):
    (content / "pronunciations.json").write_text(json.dumps({"version": 1, "entries": [
        {"term": "Zyxwvut", "kind": "saint", "spoken": "Zyx"},
        {"term": "Humility", "kind": "word", "spoken": "Humility"}]}))
    errors, warnings = xref(content)
    assert errors == []
    assert warnings == ["pronunciations.json: 'Zyxwvut' occurs nowhere in the content"]


# --------------------------------------------------------------------------- schedule snapshot gate

def snap(*args):
    import schedule_snapshot
    return schedule_snapshot.main(list(args))


def state(c):
    return json.loads((c / "schedule_state.json").read_text())


def test_snapshot_check_passes_on_current_roster(content):
    assert snap("--check") == 0


def test_text_edit_needs_no_snapshot(content):
    edit(content / "days" / "humility-01.json", lambda d: d.__setitem__("title", "A retitled fixture day"))
    assert snap("--check") == 0
    assert snap("--date", "2026-12-01") == 0
    assert len(state(content)["snapshots"]) == 1


def test_roster_change_fails_check_until_snapshot(content, capsys):
    edit(content / "days" / "humility-01.json", lambda d: d.__setitem__("seasons", ["great-lent"]))
    assert snap("--check") == 1
    assert "changed: humility-01 seasons" in capsys.readouterr().out
    assert snap("--date", "2026-12-01") == 0
    st = state(content)
    assert [s["effective_date"] for s in st["snapshots"]] == ["2026-01-01", "2026-12-01"]
    assert all("day_theme" in r for r in st["snapshots"][-1]["roster"])
    assert snap("--check") == 0
    # append-only after the first release: --rebase is refused
    assert snap("--rebase") == 1
    assert len(state(content)["snapshots"]) == 2


def test_deleted_day_without_withdrawal_fails(content, capsys):
    (content / "days" / "humility-01.json").unlink()
    edit(content / "paths.json", lambda d: d["paths"][0].__setitem__("days", ["watchfulness-01"]))
    assert snap("--check") == 1
    assert "humility-01 is in the schedule history but is no longer published" in capsys.readouterr().out


def test_withdrawn_day_with_record_passes_after_snapshot(content):
    edit(content / "days" / "humility-01.json", lambda d: d.__setitem__("status", "withdrawn"))
    assert snap("--check") == 1  # no withdrawn.json record yet
    edit(content / "withdrawn.json", lambda d: d["withdrawn"].append(
        {"id": "humility-01", "kind": "day", "date": "2026-12-01", "reason": "fixture", "replaced_by": None}))
    assert snap("--check") == 1  # roster changed: a snapshot is due
    assert snap("--date", "2026-12-03") == 0
    assert snap("--check") == 0


def test_legacy_base_is_regenerated_in_place(content):
    edit(content / "schedule_state.json", lambda d: [r.pop("day_theme") for r in d["snapshots"][0]["roster"]])
    assert snap("--check") == 1
    assert snap() == 0
    st = state(content)
    assert len(st["snapshots"]) == 1 and st["snapshots"][0]["effective_date"] == "2026-01-01"
    assert all("day_theme" in r for r in st["snapshots"][0]["roster"])
    assert snap("--check") == 0


def test_rebase_regenerates_the_single_base(content):
    edit(content / "days" / "humility-01.json", lambda d: d.__setitem__("seasons", ["great-lent"]))
    assert snap("--rebase") == 0
    st = state(content)
    assert len(st["snapshots"]) == 1 and st["snapshots"][0]["effective_date"] == "2026-01-01"
    assert snap("--check") == 0
