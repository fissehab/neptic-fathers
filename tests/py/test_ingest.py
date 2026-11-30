"""Page-sequence detectors and cleaning on synthetic books (DESIGN 6: every page scheme)."""
import json

import pytest

import ingest
from synth import make_pages


def run(monkeypatch, tmp_path, cfg, pages):
    monkeypatch.setenv("NF_CORPUS", str(tmp_path / "corpus"))
    monkeypatch.setattr(ingest, "extract", lambda book: pages)
    monkeypatch.setattr(ingest, "sha256_file", lambda p: "0" * 64)
    base = {"title": "Synthetic", "file": "source_books/none.pdf", "status": "copyrighted", "scheme": "printed"}
    base.update(cfg)
    return ingest.ingest_book(base, write=False)


def unit_for(res, needle):
    pos = res["norm"].find(needle)
    assert pos >= 0, needle
    for u in res["units"]:
        if u["ns"] <= pos < u["ne"]:
            return u
    raise AssertionError("no unit")


def test_footer_detection_with_offset(monkeypatch, tmp_path):
    pages = make_pages(30, footer=lambda p: str(p - 4) if p > 4 else None)
    cfg = {"key": "t1", "page_map": {"method": "detect", "detect": ["footer"], "ranges": [{"pdf": "5-30", "offset": -4}]}}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert res["errors"] == []
    assert res["page_map"]["detected_agree"] == 26
    p10 = next(p for p in res["pages"] if p["pdf"] == 10)
    assert p10["printed"] == 6
    assert "6" not in p10["text"].split("\n")[-1:]  # the page number line is stripped


def test_detected_number_disagreeing_fails_unless_tolerated(monkeypatch, tmp_path):
    pages = make_pages(12, footer=lambda p: "99" if p == 7 else str(p))
    cfg = {"key": "t2", "page_map": {"method": "detect", "detect": ["footer"], "ranges": [{"pdf": "1-12", "offset": 0}]}}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert any("pdf 7" in e for e in res["errors"])
    cfg["page_map"]["tolerate"] = {"7": "OCR misread '99'"}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert res["errors"] == []


def test_ward_style_headers(monkeypatch, tmp_path):
    def header(p):
        n = p - 34
        if n < 1:
            return None
        return f"{n}]             The Synthetic Collection" if n % 2 == 0 else f"Abba Synthetic              [{n}"
    pages = make_pages(60, header=header)
    cfg = {"key": "t3", "page_map": {"method": "detect", "detect": ["header", "footer"],
                                      "ranges": [{"pdf": "35-60", "offset": -34}]},
           "exclude": [{"pdf": "1-34", "why": "front"}]}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert res["errors"] == []
    assert res["page_map"]["detected_agree"] == 26
    p40 = next(p for p in res["pages"] if p["pdf"] == 40)
    assert "Synthetic Collection" not in p40["text"]


def test_two_offsets_with_plate_gap(monkeypatch, tmp_path):
    # Chryssavgis-like: printed = pdf-24 for 26-67, plates 68-84, printed = pdf-40 from 85
    def footer(p):
        if 26 <= p <= 67:
            return str(p - 24)
        if p >= 85:
            return str(p - 40)
        return None
    pages = make_pages(100, footer=footer)
    cfg = {"key": "t4", "page_map": {"method": "detect", "detect": ["footer"],
                                      "ranges": [{"pdf": "26-67", "offset": -24}, {"pdf": "85-100", "offset": -40}]},
           "exclude": [{"pdf": "68-84", "why": "plates"}]}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert res["errors"] == []
    plate = next(p for p in res["pages"] if p["pdf"] == 70)
    assert plate["excluded"] and plate["printed"] is None
    assert next(p for p in res["pages"] if p["pdf"] == 90)["printed"] == 50


def test_ccel_and_mason_style(monkeypatch, tmp_path):
    pages = make_pages(10, header=lambda p: f"{p + 100}  SYNTHETIC HOMILIES" if p % 2 == 0 else f"HOMILY X      {p + 100}")
    cfg = {"key": "t5", "page_map": {"method": "detect", "detect": [],
                                      "detect_regex": [r"^\s*(\d+)\s+SYNTHETIC HOMILIES", r"^\s*HOMILY\s+[IVXLC]+\s+(\d+)\s*$"],
                                      "ranges": [{"pdf": "1-10", "offset": 100}]}}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert res["errors"] == [] and res["page_map"]["detected_agree"] == 10
    assert all("SYNTHETIC HOMILIES" not in p["text"] for p in res["pages"])


def test_inline_markers(monkeypatch, tmp_path):
    pages = [(1, "[V1] 11\n                    Author Line\nfirst page words alpha bravo\n[V1] 12\nsecond printed page charlie"),
             (2, "delta echo continues\n[V1] 13\n                    Author Line\nthird page foxtrot")]
    cfg = {"key": "t6", "page_map": {"method": "markers", "marker": r"^\s*\[V([1-4])\]\s+(\d+)\b(?!\s*,)", "head_indent": 12}}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert res["errors"] == []
    assert unit_for(res, "alpha bravo")["printed"] == 11
    assert unit_for(res, "charlie")["printed"] == 12
    assert unit_for(res, "delta echo")["printed"] == 12 and unit_for(res, "delta echo")["pdf"] == 2
    assert unit_for(res, "foxtrot")["printed"] == 13
    assert "Author Line" not in res["norm"]


def test_markers_must_rise(monkeypatch, tmp_path):
    pages = [(1, "[V1] 20\nalpha\n[V1] 19\nbravo")]
    cfg = {"key": "t7", "page_map": {"method": "markers", "marker": r"^\s*\[V([1-4])\]\s+(\d+)\b"}}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert res["errors"]


def test_pdf_edition_and_superscripts(monkeypatch, tmp_path):
    pages = [(1, "CHAPTER 3\nthe brother kept watch¹² over the lamp"), (2, "and the lamp³ burned")]
    cfg = {"key": "t8", "strip_superscripts": True, "page_map": {"method": "pdf"},
           "sections": [{"regex": r"^\s*CHAPTER\s+(\d+)\s*$", "label": "ch. {}"}]}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert "watch over the lamp and the lamp burned" in res["norm"]
    u = unit_for(res, "burned")
    assert u["printed"] == 2 and u["section"] == "ch. 3"


def test_footnotes_and_callouts(monkeypatch, tmp_path):
    body = ["line one alpha bravo charlie delta echo"] * 8 + ["the end of the body text.3 more words"]
    notes = ["3 Synthetic note body that is editorial.", "continuation of the note"]
    pages = [(1, "\n".join(body + notes + ["7"]))]
    cfg = {"key": "t9", "callouts": ["attached-digits"], "footnotes": {"style": "numbered-bottom"},
           "page_map": {"method": "detect", "detect": ["footer"], "ranges": [{"pdf": "1", "offset": 6}]}}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert "Synthetic note" not in res["norm"]
    assert "body text. more words" in res["norm"]


def test_editorial_spans_and_missing_barrier(monkeypatch, tmp_path):
    pages = [(1, "alpha bravo\n12. A quoted item from another father\nends here (Source, 1)\ncharlie delta"),
             (2, "echo foxtrot")]
    cfg = {"key": "t10", "page_map": {"method": "pdf"}, "barrier_after_pdf": [1],
           "editorial_spans": [{"start": r"^\s*\d{1,3}\s?\.\s+\S", "end": r"\)\s*$", "end_inclusive": True}]}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert unit_for(res, "quoted item")["editorial"] is True
    assert unit_for(res, "charlie")["editorial"] is False
    assert "delta echo" not in res["norm"]          # no match can cross the missing pages
    assert res["words_body"] == res["words_total"] - len("12. A quoted item from another father ends here (Source, 1)".split()) - 0 \
        or res["words_body"] < res["words_total"]


def test_small_caps_openings_and_letter_spacing(monkeypatch, tmp_path):
    pages = [(1, "T\n       HOSE W H O W I S H T O STAY should listen\nsomeone w h o has been captured")]
    cfg = {"key": "t11", "page_map": {"method": "pdf"}, "small_caps_openings": True, "join_spaced_lower": True}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert res["norm"].startswith("should listen")
    assert "someone who has been captured" in res["norm"]


def test_barsanuphius_is_refused():
    assert ingest.main(["--book", "barsanuphius_letters_sample"]) == 3
    with pytest.raises(ingest.IngestError):
        ingest.ingest_book({"key": "barsanuphius_letters_sample", "refuse": True})


def test_books_toml_declares_all_usable_books():
    from common import load_books
    books = load_books()
    usable = [k for k, b in books.items() if not b.get("refuse")]
    assert len(usable) == 21  # thaddeus added 2026-11-29
    for k in ("philokalia", "isaac", "ladder", "matthew", "ward", "cassian", "macarius", "silouan", "chryssavgis",
              "shen_rep", "shen_spirit", "shen_wars", "shen_disc", "shen_thanks", "shen_faith", "arena",
              "unseen_warfare", "theophan_spiritual_life", "mark_counsels", "isaiah_scetis"):
        assert k in usable
    assert books["isaac"]["missing_printed"] == "185-196"
    assert books["barsanuphius_letters_sample"]["refuse"] is True
    ex = {k: [e["pdf"] for e in b.get("exclude", [])] for k, b in books.items()}
    assert "1-39" in ex["arena"] and "437-619" in ex["arena"]
    assert "377-720" in ex["unseen_warfare"] and "68-84" in ex["chryssavgis"]


def test_sayings_subsection_span_is_narrow(monkeypatch, tmp_path):
    """Matthew the Poor: only the numbered items of the "Sayings of the Fathers" subsections are
    editorial. His own connecting prose, prose after the last item, and numbered lists under a
    mixed-case subheading stay quotable."""
    from common import load_books
    span = load_books()["matthew"]["item_spans"][0]
    pages = [(1, "1. Our own numbered point alpha bravo\n2. Another own point charlie delta\n"
                 "        SAYINGS OF THE FATHERS ON THE SYNTHETIC THEME\n"
                 "                 AND ITS SECOND HEADING LINE\n"
                 "12. A quoted father echo foxtrot\nsecond line of the item (Source 1)\n"
                 "Our connecting sentence lima mike concurs:\n"
                 "13. Another quoted golf hotel (Source 2)\n"
                 "      Own prose resumes india juliet without any heading.\n"
                 "Voluntary Contemplation\n"
                 "1. Our own list under a subheading kilo\n"
                 "        SAYINGS  OF THE  FATHERS ON A SECOND THEME\n"
                 "14. A third quoted november (Source 3)\n"
                 "                  TH E N EXT SECTION\n15. Our own point after it oscar (an aside)")]
    cfg = {"key": "t12", "page_map": {"method": "pdf"}, "item_spans": [span]}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert unit_for(res, "Our own numbered point")["editorial"] is False
    assert unit_for(res, "quoted father echo")["editorial"] is True
    assert unit_for(res, "second line of the item")["editorial"] is True
    assert unit_for(res, "connecting sentence lima")["editorial"] is False
    assert unit_for(res, "Another quoted golf")["editorial"] is True
    assert unit_for(res, "Own prose resumes")["editorial"] is False
    assert unit_for(res, "own list under a subheading")["editorial"] is False
    assert unit_for(res, "third quoted november")["editorial"] is True
    assert unit_for(res, "own point after it")["editorial"] is False


def test_letters_from_table_of_contents(monkeypatch, tmp_path):
    """Theophan: the letter in force comes from the book's contents and its capitalised headings,
    not from OCR'd roman numerals; running heads naming an earlier letter never move it back."""
    pages = [(1, "CONTENTS\n1. The First Synthetic Letter      3\n2. Second Synthetic Letter Title    4\n"
                 "     The Third Wrapped Letter Title\n 3 .        5"),
             (2, "front matter"),
             (3, "THE FIRST SYNTHETIC LETTER\nalpha bravo charlie"),
             (4, "delta echo before the heading\nSECOND SYNTHETIC LETTER TITLE\nfoxtrot golf"),
             (5, "THE FIRST SYNTHETIC LETTER\nhotel india continues the second letter\nTHE THIRD WRAPPED LETTER TITLE\njuliet kilo")]
    cfg = {"key": "t13", "page_map": {"method": "pdf"}, "toc": {"pdf": "1", "label": "Letter {}"},
           "exclude": [{"pdf": "1-2", "why": "front"}]}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert res["toc_entries"] == 3
    assert unit_for(res, "alpha bravo")["section"] == "Letter 1"
    assert unit_for(res, "delta echo before")["section"] == "Letter 1"
    assert unit_for(res, "foxtrot golf")["section"] == "Letter 2"
    assert unit_for(res, "hotel india")["section"] == "Letter 2"
    assert unit_for(res, "juliet kilo")["section"] == "Letter 3"


def test_ocr_tolerant_forward_only_headings(monkeypatch, tmp_path):
    """Isaac: garbled homily headings are read ("HOMIL Y ELEVEN", "TIVENTY -TWO*"); a running head of an
    earlier homily never moves the label back. Ladder: "STEP 16" in capitals counts like "Step 15"."""
    from common import load_books
    books = load_books()
    pages = [(1, "HOMILY TEN\nalpha bravo"), (2, "HOMIL Y ELEVEN\ncharlie delta"),
             (3, "HOMILY TEN\necho foxtrot under a stale running head"), (4, "HOMIL Y TIVENTY -TWO*\ngolf hotel")]
    cfg = {"key": "t14", "page_map": {"method": "pdf"}, "sections": books["isaac"]["sections"]}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert unit_for(res, "alpha bravo")["section"] == "Homily 10"
    assert unit_for(res, "charlie delta")["section"] == "Homily 11"
    assert unit_for(res, "echo foxtrot")["section"] == "Homily 11"
    assert unit_for(res, "golf hotel")["section"] == "Homily 22"
    pages = [(1, "            Step 15\nindia juliet"), (2, "            STEP 16\nkilo lima")]
    cfg = {"key": "t15", "page_map": {"method": "pdf"}, "sections": books["ladder"]["sections"]}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert unit_for(res, "india juliet")["section"] == "Step 15"
    assert unit_for(res, "kilo lima")["section"] == "Step 16"


def test_mark_notes_versus_numbered_chapters(monkeypatch, tmp_path):
    """Mark the Monk: '11 Do not ...' is the text's own numbered chapter; '2Energemata ...' is a note."""
    from common import load_books
    fn = load_books()["mark_counsels"]["footnotes"]
    body = ["body line alpha bravo charlie delta echo"] * 6 + ["11 Do not grieve over this, says the text itself."]
    pages = [(1, "\n".join(body + ["12 Another numbered chapter of the text.", "2Energemata; a synthetic note."]))]
    cfg = {"key": "t16", "page_map": {"method": "pdf"}, "footnotes": fn}
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert "Do not grieve over this" in res["norm"] and "Another numbered chapter" in res["norm"]
    assert "Energemata" not in res["norm"]


def test_mark_numbered_chapter_at_page_top_is_kept(monkeypatch, tmp_path):
    """Mark the Monk: '102    The source ...' just under the running head is text, not a second head line."""
    from common import load_books
    b = load_books()["mark_counsels"]
    pages = [(104, "102         MARK THE MONK: COUNSELS ON THE S PIRITUAL LIFE\n"
                   "      102    The synthetic chapter at the top of the page alpha bravo.\nmore body charlie")]
    cfg = {"key": "t17", "page_map": dict(b["page_map"]), "header_regex": b["header_regex"],
           "header_max": b["header_max"], "title_head": b.get("title_head", False)}
    cfg["page_map"]["ranges"] = [{"pdf": "104", "offset": -2}]
    res = run(monkeypatch, tmp_path, cfg, pages)
    assert "synthetic chapter at the top of the page" in res["norm"]
    assert "MARK THE MONK" not in res["norm"]
