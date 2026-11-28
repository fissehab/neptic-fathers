import json
from pathlib import Path

import validate
from synth import saying

ROOT = Path(__file__).resolve().parents[2]


def errs(kind, data, name=None):
    p = Path("content") / kind / f"{data.get('id', 'x')}.json" if kind in ("sayings", "days") else Path("content") / name
    return validate.errors_for(p, data)


def test_saying_schema():
    s = saying("ward-poemen-021", "ward", "Synthetic text.")
    assert errs("sayings", s) == []
    bad = dict(s, id="Bad_ID")
    assert errs("sayings", bad)
    bad = dict(s)
    bad["excerpt"] = dict(s["excerpt"], page={"printed": 1, "pdf": 1, "scheme": "folio"})
    assert errs("sayings", bad)
    extra = dict(s, words=12)              # computed fields are never stored
    assert errs("sayings", extra)


def test_day_schema_roles_and_ids():
    d = json.loads((ROOT / "tests" / "fixtures" / "day_example.json").read_text())
    assert errs("days", d) == []
    bad = json.loads(json.dumps(d))
    bad["sayings"][0]["role"] = "application"
    assert errs("days", bad)
    for good_id in ("pascha", "holyweek-3", "feast-antony-great", "humility-07"):
        assert errs("days", dict(d, id=good_id)) == [] or "file name" not in " ".join(errs("days", dict(d, id=good_id)))


def test_registries_in_repo_are_valid():
    for name in ("works.json", "translations.json", "book_stats.json"):
        p = ROOT / "content" / name
        assert validate.errors_for(p, json.loads(p.read_text())) == [], name


def test_verification_entries_carry_no_text():
    data = {"entries": {"a-b": {"id": "a-b", "book": "x", "sha256": "0" * 64, "book_sha256": "0" * 64, "pdf_page": 1,
                                "printed_page": 1, "src_start": 0, "src_end": 1, "w_start": 0, "w_end": 1,
                                "verifier_sha256": "v", "text": "leak"}}}
    assert validate.errors_for(Path("content/verification.json"), data)


def test_validate_skips_index_files_in_directories(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("NF_CONTENT", str(tmp_path))
    d = tmp_path / "sayings"
    d.mkdir()
    (d / "_index.json").write_text(json.dumps([{"id": "x"}]))
    (d / "ward-poemen-021.json").write_text(json.dumps(saying("ward-poemen-021", "ward", "Synthetic text.")))
    assert validate.run([d]) == 0
    assert "1 files" in capsys.readouterr().out
