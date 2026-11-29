"""The matcher and verify_quotes on a synthetic book."""
import json

import pytest

import corpus
import ingest
import verify_quotes as vq
from synth import saying, write_content

BOOKS_TOML = """
[[book]]
key = "synth"
title = "Synthetic book"
file = "source_books/synth.pdf"
status = "copyrighted"
scheme = "printed"
missing_printed = "50-51"
[book.page_map]
method = "detect"
detect = ["footer"]
ranges = [{ pdf = "1-6", offset = 40 }]
[[book.exclude]]
pdf = "6"
why = "index"

[[book]]
key = "synthocr"
title = "Synthetic OCR book"
file = "source_books/synthocr.pdf"
status = "copyrighted"
scheme = "printed"
ocr_all = true
[book.page_map]
method = "pdf"

[[book]]
key = "barsanuphius_letters_sample"
title = "refused"
file = "source_books/x.pdf"
status = "excluded"
scheme = "none"
refuse = true
"""

PAGES = {
    "synth": [
        (1, "Alpha bravo charlie said, 'Keep the lamp trimmed and the door shut.'\nDelta echo foxtrot golf hotel.\n41"),
        (2, "India juliet kilo lima mike november oscar papa quebec romeo sierra\ntango uniform victor whiskey.\n42"),
        (3, "Repeated phrase one two three.\nYankee zulu amber.\n43"),
        (4, "Repeated phrase one two three.\nBirch cedar dune ember fern glade har-\n44"),
        (5, "bor iris jasper kelp lantern meadow.\n45"),
        (6, "Index entry nectar orchard pebble quartz.\n46"),
    ],
    "synthocr": [(1, "The brother kept the Iamp burning all night.\nThe lamp 1s lit and the lamp is bright.")],
}


@pytest.fixture
def env(monkeypatch, tmp_path):
    (tmp_path / "books.toml").write_text(BOOKS_TOML)
    monkeypatch.setenv("NF_BOOKS", str(tmp_path / "books.toml"))
    monkeypatch.setenv("NF_CORPUS", str(tmp_path / "corpus"))
    monkeypatch.setenv("NF_CONTENT", str(tmp_path / "content"))
    monkeypatch.setattr(ingest, "extract", lambda book: PAGES[book["key"]])
    monkeypatch.setattr(ingest, "sha256_file", lambda p: "0" * 64)
    corpus.load.cache_clear()
    from common import load_books
    for k, cfg in load_books().items():
        if not cfg.get("refuse"):
            res = ingest.ingest_book(cfg, write=True)
            assert res["errors"] == []
    works = {"works": [
        {"id": "synth", "book": "synth", "title": "S", "translation": "synth-tr", "status": "copyrighted", "scheme": "printed",
         "id_pattern": "^synth-p[0-9]{4}(-[bc])?$", "modern": False, "own_words_rule": False},
        {"id": "synthocr", "book": "synthocr", "title": "S", "translation": "synthocr-tr", "status": "copyrighted",
         "scheme": "printed", "id_pattern": "^synthocr-p[0-9]{4}$", "modern": False, "own_words_rule": False}]}
    write_content(tmp_path / "content", works=works)
    yield tmp_path
    corpus.load.cache_clear()


def test_exact_match_reports_pages(env):
    r = vq.match_excerpt("synth", "Keep the lamp trimmed and the door shut.")
    assert r.ok, r.errors
    assert r.entry["pdf_page"] == 1 and r.entry["printed_page"] == 41
    assert "text" not in r.entry and isinstance(r.entry["src_start"], int)


def test_curly_quotes_and_page_crossing_hyphen(env):
    r = vq.match_excerpt("synth", "Birch cedar dune ember fern glade harbor iris jasper")
    assert r.ok, r.errors
    assert (r.entry["pdf_page"], r.entry["pdf_page_end"]) == (4, 5)
    assert (r.entry["printed_page"], r.entry["printed_page_end"]) == (44, 45)
    r2 = vq.match_excerpt("synth", "charlie said, ‘Keep the lamp trimmed")
    assert r2.ok


def test_failures(env):
    assert not vq.match_excerpt("synth", "Keep the lamp trimmed and the window shut.").ok
    r = vq.match_excerpt("synth", "Keep the lamp trimmed and the door shut.", diagnose=True)
    assert r.ok
    nf = vq.match_excerpt("synth", "Keep the lamp trimmed and the gate shut tight.")
    assert not nf.ok and nf.diagnosis and "nearest window" in nf.diagnosis
    assert not vq.match_excerpt("synth", "Keep the lamp … door shut.").ok
    assert not vq.match_excerpt("synth", "Keep the [oil] lamp").ok
    mid = vq.match_excerpt("synth", "eep the lamp trimmed")
    assert not mid.ok and any("middle of a word" in e for e in mid.errors)
    ed = vq.match_excerpt("synth", "Index entry nectar orchard pebble quartz.")
    assert not ed.ok and any("editorial" in e for e in ed.errors)
    ref = vq.match_excerpt("barsanuphius_letters_sample", "anything")
    assert not ref.ok and any("refused" in e for e in ref.errors)


def test_several_hits_need_the_page(env):
    r = vq.match_excerpt("synth", "Repeated phrase one two three.")
    assert not r.ok and any("2 matches" in e for e in r.errors)
    r = vq.match_excerpt("synth", "Repeated phrase one two three.", want_pdf=4)
    assert r.ok and r.entry["pdf_page"] == 4


def test_record_verification_and_ocr_correction(env):
    good = saying("synth-p0041", "synth", "Keep the lamp trimmed and the door shut.",
                  page={"printed": 41, "printed_end": 41, "pdf": 1, "scheme": "printed"}, translation="synth-tr")
    wrong_page = saying("synth-p0042", "synth", "Delta echo foxtrot golf hotel.",
                        page={"printed": 42, "printed_end": 42, "pdf": 2, "scheme": "printed"})
    ocr = saying("synthocr-p0001", "synthocr", "The brother kept the lamp burning all night.", ocr=True,
                 page={"printed": 1, "printed_end": 1, "pdf": 1, "scheme": "printed"})
    ocr["excerpt"]["ocr_corrections"] = [{"source": "Iamp", "excerpt": "lamp", "pdf_page": 1}]
    write_content(env / "content", sayings=[good, wrong_page, ocr])
    assert vq.main(["--all"]) == 1            # wrong_page fails
    v = json.loads((env / "content" / "verification.json").read_text())
    assert "synth-p0041" in v["entries"] and "synthocr-p0001" in v["entries"]
    assert "synth-p0042" not in v["entries"]
    assert not json.dumps(v).count("lamp")    # numbers only, never text
    # CI freshness
    (env / "content" / "sayings" / "synth-p0042.json").unlink()
    assert vq.main(["--check"]) == 0
    good["excerpt"]["text"] = "Keep the lamp trimmed."
    write_content(env / "content", sayings=[good])
    assert vq.main(["--check"]) == 1


def test_ocr_flag_required(env):
    s = saying("synthocr-p0001", "synthocr", "kept the", ocr=False,
               page={"printed": 1, "printed_end": 1, "pdf": 1, "scheme": "printed"})
    res = vq.verify_saying(s, vq.load_works(), vq.load_books())
    assert not res.ok and any("ocr" in e for e in res.errors)


def test_single_excerpt_cli(env, capsys):
    assert vq.main(["--book", "synth", "--text", "Delta echo foxtrot golf hotel."]) == 0
    out = capsys.readouterr().out
    assert "pdf page 1" in out and "printed page 41" in out and '"page":' in out
    assert vq.main(["--book", "synth", "--text", "not in the book at all here"]) == 1


def test_paraphrase_anchor(env):
    text = "India juliet kilo lima mike november"
    sha = vq.anchor_sha(text)
    span = vq.verify_anchor("synth", 2, sha, vq.load_books())
    assert span is not None
    assert vq.verify_anchor("synth", 3, sha, vq.load_books()) is None


def test_ledger_projects_candidates(env, tmp_path):
    import quote_ledger
    import registry
    cand = tmp_path / "candidates" / "A1"
    cand.mkdir(parents=True)
    rec = saying("synth-p0042", "synth", "India juliet kilo lima mike november oscar papa quebec",
                 page={"printed": 42, "printed_end": 42, "pdf": 2, "scheme": "printed"}, translation="synth-tr")
    (cand / "synth-p0042.json").write_text(json.dumps(rec))
    (cand / "_index.json").write_text(json.dumps([{"id": "x"}]))
    bad = dict(rec, id="synth-p0043")
    bad["excerpt"] = dict(rec["excerpt"], text="words that are not in the synthetic book at all")
    (cand / "synth-p0043.json").write_text(json.dumps(bad))
    c = registry.Content()
    n, probs = quote_ledger.add_candidates(c, tmp_path / "candidates")
    assert n == 1 and any("synth-p0043" in p for p in probs)
    led = quote_ledger.build(c)
    row = next(r for r in led["books"] if r["book"] == "synth")
    assert row["sayings"] == 1 and row["union_words"] == 9


def test_correction_occurrence(env):
    ok = saying("synthocr-p0001", "synthocr", "The lamp is lit and the lamp is bright.", ocr=True,
                page={"printed": 1, "printed_end": 1, "pdf": 1, "scheme": "printed"})
    ok["excerpt"]["ocr_corrections"] = [{"source": "1s", "excerpt": "is", "pdf_page": 1, "occurrence": 1}]
    res = vq.verify_saying(ok, vq.load_works(), vq.load_books())
    assert res.ok, res.errors
    no_occ = json.loads(json.dumps(ok))
    del no_occ["excerpt"]["ocr_corrections"][0]["occurrence"]
    res = vq.verify_saying(no_occ, vq.load_works(), vq.load_books())
    assert not res.ok and any("occurs 2 times" in e for e in res.errors)
    wrong = json.loads(json.dumps(ok))
    wrong["excerpt"]["ocr_corrections"][0]["occurrence"] = 2
    assert not vq.verify_saying(wrong, vq.load_works(), vq.load_books()).ok      # the 2nd "is" is printed correctly
    twice = json.loads(json.dumps(ok))
    twice["excerpt"]["ocr_corrections"].append({"source": "1s", "excerpt": "is", "pdf_page": 1, "occurrence": 1})
    assert any("declared twice" in e for e in vq.correction_problems(twice["excerpt"]["text"], twice["excerpt"]["ocr_corrections"]))
    assert vq.correction_problems("a is b is", [{"source": "1s", "excerpt": "is", "pdf_page": 1, "occurrence": 1},
                                               {"source": "1s", "excerpt": "is", "pdf_page": 1, "occurrence": 2}]) == []
    assert vq.correction_problems("a is b", [{"source": "1s", "excerpt": "is", "pdf_page": 1, "occurrence": 3}])


def test_ccel_capital_first_word(env, monkeypatch, tmp_path):
    """Cassian (CCEL): a chapter's first word is printed in capitals; the excerpt may write it normally."""
    import ingest as ing
    from common import load_books
    toml = (tmp_path / "books.toml")
    toml.write_text(BOOKS_TOML + '\n[[book]]\nkey = "synthccel"\ntitle = "CCEL"\nfile = "source_books/c.pdf"\n'
                    'status = "public-domain"\nscheme = "ccel"\ncaps_first_word = true\ncallouts = ["attached-digits"]\n'
                    '[book.page_map]\nmethod = "pdf"\n')
    monkeypatch.setenv("NF_BOOKS", str(toml))
    monkeypatch.setattr(ing, "extract", lambda b: [(1, 'WHEREFORE the brother kept silence."22 And he rested.')])
    res = ing.ingest_book(load_books()["synthccel"], write=True)
    assert res["errors"] == []
    corpus.load.cache_clear()
    r = vq.match_excerpt("synthccel", 'Wherefore the brother kept silence." And he rested.')
    assert r.ok, r.errors


def test_verify_skips_index_files_in_directories(env, tmp_path, capsys):
    d = tmp_path / "batch"
    d.mkdir()
    (d / "_rejected.json").write_text(json.dumps([{"candidate": "x"}]))
    rec = saying("synth-p0041", "synth", "Keep the lamp trimmed and the door shut.",
                 page={"printed": 41, "printed_end": 41, "pdf": 1, "scheme": "printed"}, translation="synth-tr")
    (d / "synth-p0041.json").write_text(json.dumps(rec))
    assert vq.main(["--no-write", str(d)]) == 0
    assert "1 checked, 0 failed" in capsys.readouterr().out


def test_excerpt_with_restored_dash_matches_a_layer_without_it(env, monkeypatch, tmp_path):
    import ingest as ing
    from common import load_books
    toml = tmp_path / "b.toml"
    toml.write_text(BOOKS_TOML + '\n[[book]]\nkey = "synthdash"\ntitle = "D"\nfile = "source_books/d.pdf"\n'
                    'status = "public-domain"\nscheme = "mason"\n[book.page_map]\nmethod = "pdf"\n')
    monkeypatch.setenv("NF_BOOKS", str(toml))
    monkeypatch.setattr(ing, "extract", lambda b: [(1, "the lowly and contriteI mean the humble ones, and the parts,or the whole of them. "
                                                       "The soul —and I speak of the inner man— rests.")])
    assert ing.ingest_book(load_books()["synthdash"], write=True)["errors"] == []
    corpus.load.cache_clear()
    assert vq.match_excerpt("synthdash", "the lowly and contrite—I mean the humble ones").ok
    assert vq.match_excerpt("synthdash", "the parts,—or the whole of them.").ok
    r = vq.match_excerpt("synthdash", "and I speak of the inner man")      # starts right after a dash
    assert r.ok, r.errors
    assert not vq.match_excerpt("synthdash", "ntrite—I mean").ok           # a real mid-word start still fails


def test_dash_lost_leaving_a_space(env, monkeypatch, tmp_path):
    """Mason: the layer lost the dash but kept a space ("parts, or", "everywhere beneath")."""
    import ingest as ing
    from common import load_books
    toml = tmp_path / "b.toml"
    toml.write_text(BOOKS_TOML + '\n[[book]]\nkey = "synthsp"\ntitle = "S"\nfile = "source_books/s.pdf"\n'
                    'status = "public-domain"\nscheme = "mason"\n[book.page_map]\nmethod = "pdf"\n')
    monkeypatch.setenv("NF_BOOKS", str(toml))
    monkeypatch.setattr(ing, "extract", lambda b: [(1, "no difference between the parts, or the whole; He is everywhere beneath the earth.")])
    assert ing.ingest_book(load_books()["synthsp"], write=True)["errors"] == []
    corpus.load.cache_clear()
    assert vq.match_excerpt("synthsp", "no difference between the parts,—or the whole;").ok
    assert vq.match_excerpt("synthsp", "He is everywhere—beneath the earth.").ok
    assert not vq.match_excerpt("synthsp", "He is everywhere—under the earth.").ok


def _layer_book(monkeypatch, tmp_path, text):
    import ingest as ing
    from common import load_books
    toml = tmp_path / "layer.toml"
    toml.write_text(BOOKS_TOML + '\n[[book]]\nkey = "synthlayer"\ntitle = "L"\nfile = "source_books/l.pdf"\n'
                    'status = "public-domain"\nscheme = "ccel"\ncaps_first_word = true\n[book.page_map]\nmethod = "pdf"\n')
    monkeypatch.setenv("NF_BOOKS", str(toml))
    monkeypatch.setattr(ing, "extract", lambda b: [(1, text)])
    assert ing.ingest_book(load_books()["synthlayer"], write=True)["errors"] == []
    corpus.load.cache_clear()


def _layer_saying(text, corrections):
    s = saying("synthlayer-p0001", "synthlayer", text, page={"printed": 1, "printed_end": 1, "pdf": 1, "scheme": "ccel"})
    s["excerpt"]["layer_corrections"] = corrections
    return s


def test_layer_correction_punctuation_only_on_a_text_page(env, monkeypatch, tmp_path):
    """A text-layer slip of punctuation or case (not OCR) may be declared as a layer_correction, checked
    against the page image; it may never change a letter."""
    _layer_book(monkeypatch, tmp_path, 'The brother said that the master of the house has come" and then he rested.')
    text = "The brother said that the master of the house has come."
    books, works = vq.load_books(), vq.load_works()
    assert not vq.verify_saying(_layer_saying(text, []), works, books).ok           # the layer has come"
    ok = [{"source": 'come"', "excerpt": "come.", "pdf_page": 1, "checked": "page image pdf 1, 2026-11-28"}]
    res = vq.verify_saying(_layer_saying(text, ok), works, books)
    assert res.ok, res.errors
    # a letter change is refused, even when declared
    bad = [dict(ok[0], source='cone"')]
    res = vq.verify_saying(_layer_saying(text, bad), works, books)
    assert not res.ok and any("changes letters" in e for e in res.errors)
    # the page image must be named
    res = vq.verify_saying(_layer_saying(text, [dict(ok[0], checked="looks right")]), works, books)
    assert not res.ok and any("page image" in e for e in res.errors)
    # and the page must be the excerpt's
    res = vq.verify_saying(_layer_saying(text, [dict(ok[0], pdf_page=7)]), works, books)
    assert not res.ok and any("not the excerpt's page" in e for e in res.errors)
    # an OCR correction is still refused on a text page
    s = _layer_saying(text, [])
    s["excerpt"]["ocr_corrections"] = [{"source": 'come"', "excerpt": "come.", "pdf_page": 1}]
    res = vq.verify_saying(s, works, books)
    assert not res.ok and any("only on OCR pages" in e for e in res.errors)


def test_layer_correction_rules_unit():
    probs = vq.layer_correction_problems
    page_image = "page image pdf 3"
    assert probs([{"source": "SHOULD", "excerpt": "should", "pdf_page": 3, "checked": page_image}], (3, 3)) == []
    assert probs([{"source": "deceptions:'", "excerpt": "deceptions.", "pdf_page": 3, "checked": page_image}], (3, 3)) == []
    assert probs([{"source": "lamb", "excerpt": "lamp", "pdf_page": 3, "checked": page_image}], (3, 3))
    assert probs([{"source": "come", "excerpt": "come", "pdf_page": 3, "checked": page_image}], (3, 3))
    assert probs([{"source": "1s", "excerpt": "is", "pdf_page": 3, "checked": page_image}], (3, 3))


def test_caps_leading_run(env, monkeypatch, tmp_path):
    """A chapter opening printed in capitals across a short run ("I SHOULD say ...")."""
    _layer_book(monkeypatch, tmp_path, "I SHOULD say then that the saints kept the fast with joy.")
    r = vq.match_excerpt("synthlayer", "I should say then that the saints kept the fast with joy.")
    assert r.ok, r.errors
    assert not vq.match_excerpt("synthlayer", "I should speak then that the saints kept the fast.").ok
