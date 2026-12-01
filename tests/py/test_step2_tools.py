"""Leak guard (synthetic corpus), Scripture verification, reports and the snapshot tool."""
import json
import shutil
from pathlib import Path

import pytest

import corpus
import leak_guard
import registry
import reports
import verify_scripture
from synth import WORDS, saying, write_content

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def synth_corpus(monkeypatch, tmp_path):
    """A synthetic ingested 'book' in a temporary work/corpus."""
    import random
    from normalize import normalize
    rng = random.Random(5)
    text = " ".join(rng.choice(WORDS) for _ in range(3000))
    norm = normalize(text)
    d = tmp_path / "corpus"
    d.mkdir()
    (d / "synthbook.json").write_text(json.dumps({"key": "synthbook", "norm": norm, "norm_sha256": "a" * 64,
                                                  "units": [], "scheme": "printed", "status": "copyrighted"}))
    monkeypatch.setenv("NF_CORPUS", str(d))
    monkeypatch.setenv("NF_CONTENT", str(tmp_path / "content"))
    write_content(tmp_path / "content")
    corpus.load.cache_clear()
    return norm, tmp_path


def test_leak_guard_finds_book_text(synth_corpus):
    norm, tmp = synth_corpus
    leak = tmp / "leak.html"
    words = norm.split()
    leak.write_text("<p>Our own words here. " + " ".join(words[500:520]) + " and more of ours.</p>")
    clean = tmp / "clean.html"
    clean.write_text("<p>" + "entirely our own commentary words " * 10 + "</p>")
    assert leak_guard.main([str(leak)]) == 1
    assert leak_guard.main([str(clean)]) == 0


def test_leak_guard_passes_verified_spans(synth_corpus):
    norm, tmp = synth_corpus
    words = norm.split()
    span = " ".join(words[100:130])
    start = norm.find(span)
    ver = {"entries": {"synth-p0001": {"id": "synth-p0001", "book": "synthbook", "src_start": start,
                                         "src_end": start + len(span)}}}
    (tmp / "content" / "verification.json").write_text(json.dumps(ver))
    page = tmp / "page.html"
    page.write_text("<blockquote>" + span + "</blockquote>")
    assert leak_guard.main([str(page)]) == 0
    page.write_text("<blockquote>" + " ".join(words[100:145]) + "</blockquote>")   # runs past the verified span
    assert leak_guard.main([str(page)]) == 1


def test_leak_guard_passes_scripture_quotes(synth_corpus):
    _, tmp = synth_corpus
    page = tmp / "s.html"
    page.write_text("<p>Blessed are the pure in heart: for they shall see God (Mt 5:8).</p>")
    assert leak_guard.main([str(page)]) == 0


def test_reduced_guard_rejected_text(tmp_path, monkeypatch):
    monkeypatch.setenv("NF_CONTENT", str(tmp_path))
    s = saying("ward-a-001", "ward", "Synthetic text of a rejected candidate.")
    s["review"]["reviewer"] = "reject"
    write_content(tmp_path, sayings=[s])
    monkeypatch.setattr(leak_guard, "tracked_files", lambda: [])
    assert any("rejected" in p for p in leak_guard.reduced())


def day_with(scripture=(), paragraphs=("Our own words [[s1]].",)):
    return {"id": "humility-01", "status": "published", "meditation": {"paragraphs": list(paragraphs),
                                                                       "scripture": list(scripture), "fathers": []}}


def test_scripture_rules():
    ok = {"id": "s1", "ref": "Ps 50:17", "tr": "brenton", "quote": "A broken and humbled heart God will not despise"}
    assert verify_scripture.check_entry(ok) == []
    assert verify_scripture.check_entry(dict(ok, tr="kjv"))                     # OT must be Brenton
    assert verify_scripture.check_entry(dict(ok, quote="a contrite heart"))     # not in Brenton
    nt = {"id": "s2", "ref": "Mt 5:8", "tr": "kjv", "quote": "Blessed are the pure in heart"}
    assert any("use tr 'rsv'" in e for e in verify_scripture.check_entry(nt))   # NT must be RSV (Addendum D)
    # (the RSV checks themselves, synthetic and real, are in test_rsv.py)
    assert verify_scripture.check_paragraphs(day_with(paragraphs=["He said “hello” to us."]))
    assert verify_scripture.check_paragraphs(day_with(paragraphs=["As in Ps 50:17 we read."]))
    assert verify_scripture.check_paragraphs(day_with(paragraphs=["Our own words, and the Father's [[s1]]."])) == []


def test_reports_rejected_is_locator_only(tmp_path, monkeypatch):
    shutil.copytree(ROOT / "tests" / "fixtures" / "site_content", tmp_path / "c")
    rej = {"sayings": [{"candidate": "ward-x-001", "book": "ward", "reference": "Abba X 1", "pdf_page": 40,
                        "printed_page": 6, "span_sha256": "b" * 64, "words": 55, "code": "fragmentary",
                        "reasons": {"curator": "ok", "reviewer": "it depends on the previous saying"}}],
           "sets": [{"sayings": ["a-b-001", "c-d-002"], "code": "keyword-only", "reason": "shared word only"}]}
    (tmp_path / "c" / "rejected.json").write_text(json.dumps(rej))
    c = registry.Content(tmp_path / "c")
    text = reports.rejected(c)
    assert "Abba X 1" in text and "bbbbbbbbbbbbbbbb" in text and "keyword-only" in text
    sel = reports.selected(c)
    assert "2 days built" in sel and "Fixture saying fx-desert-alpha-001" in sel
    assert "Theology: **" in reports.commentary(c) and "priest" not in reports.commentary(c)


def test_schedule_snapshot_appends_once(tmp_path, monkeypatch):
    import schedule_snapshot
    shutil.copytree(ROOT / "tests" / "fixtures" / "site_content", tmp_path / "c")
    monkeypatch.setenv("NF_CONTENT", str(tmp_path / "c"))
    # A snapshot is due only when the roster changes (here: a day is re-tagged).
    day = tmp_path / "c" / "days" / "humility-01.json"
    d = json.loads(day.read_text())
    d["seasons"] = ["great-lent"]
    day.write_text(json.dumps(d))
    assert schedule_snapshot.main(["--date", "2026-12-01"]) == 0
    st = json.loads((tmp_path / "c" / "schedule_state.json").read_text())
    assert len(st["snapshots"]) == 2 and st["snapshots"][-1]["effective_date"] == "2026-12-01"
    assert schedule_snapshot.main(["--date", "2026-12-05"]) == 0
    assert len(json.loads((tmp_path / "c" / "schedule_state.json").read_text())["snapshots"]) == 2


def test_leak_guard_cross_book_and_boundaries(synth_corpus):
    """A verified excerpt passes even where another book quotes it, and when it runs into our own words
    (an attribution, a reference); a dash read as a joint or a space makes no difference."""
    norm, tmp = synth_corpus
    words = norm.split()
    span = " ".join(words[200:230])
    # a second "book" that quotes the same words followed by an attribution
    other = {"key": "otherbook", "norm": span + " st alpha the homilies 48 in the ascetical collection and more words here",
             "norm_sha256": "b" * 64, "units": [], "scheme": "printed", "status": "copyrighted"}
    (tmp / "corpus" / "otherbook.json").write_text(json.dumps(other))
    rec = saying("synth-p0002", "synth", span)
    write_content(tmp / "content", sayings=[rec])
    from normalize import normalize
    import hashlib
    start = norm.find(span)
    ver = {"entries": {"synth-p0002": {"id": "synth-p0002", "book": "synthbook", "src_start": start,
                                         "src_end": start + len(span),
                                         "sha256": hashlib.sha256(normalize(span).encode()).hexdigest()}}}
    (tmp / "content" / "verification.json").write_text(json.dumps(ver))
    leak_guard._SCRIPTURE = None
    page = tmp / "p.html"
    page.write_text(f"<blockquote>{span}</blockquote><p>St Alpha the Bravo, bishop of Charlie</p>")
    assert leak_guard.main([str(page)]) == 0
    page.write_text("<p>" + " ".join(words[600:640]) + "</p>")      # unverified text: still a leak
    assert leak_guard.main([str(page)]) == 1
