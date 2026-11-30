"""lint_excerpts, lint_days, ID patterns and the ledger on synthetic content."""
import json
from pathlib import Path

import pytest

import lint_days
import lint_excerpts
import quote_ledger
import registry
from synth import saying, write_content

ROOT = Path(__file__).resolve().parents[2]
REAL_WORKS = json.loads((ROOT / "content" / "works.json").read_text())

W = lambda n, word="lamp": " ".join([word] * n)  # noqa: E731  (synthetic filler)

SAINTS = {"saints": [
    {"id": "abba-a", "kind": "father", "name_line": "Abba A", "descriptor": "test", "tradition_bucket": "egyptian-desert",
     "modern": False, "feast_core_allowed": True},
    {"id": "abba-b", "kind": "father", "name_line": "Abba B", "descriptor": "test", "tradition_bucket": "syriac",
     "modern": False, "feast_core_allowed": True},
    {"id": "abba-c", "kind": "father", "name_line": "Abba C", "descriptor": "test", "tradition_bucket": "byzantine-neptic",
     "modern": False, "feast_core_allowed": True},
    {"id": "shenouda-iii", "kind": "father", "name_line": "Pope Shenouda III", "descriptor": "test",
     "tradition_bucket": "modern", "modern": True, "feast_core_allowed": False},
    {"id": "matthew-poor", "kind": "father", "name_line": "Fr Matthew the Poor", "descriptor": "test",
     "tradition_bucket": "modern", "modern": True, "feast_core_allowed": False},
]}
TRANS = json.loads((ROOT / "content" / "translations.json").read_text())
# The three-saying release's limits (before the five-saying release raised them), for the cap tests.
TRANS3 = json.loads((ROOT / "tests" / "fixtures" / "translations_three_saying.json").read_text())


def content(tmp_path, sayings=(), days=(), **extra):
    reg = {"works": REAL_WORKS, "translations": TRANS, "saints": SAINTS}
    reg.update(extra)
    write_content(tmp_path, sayings=sayings, days=days, **reg)
    return registry.Content(tmp_path)


def s(sid, work, text, **kw):
    kw.setdefault("saint", "abba-a")
    kw.setdefault("translation", next(w["translation"] for w in REAL_WORKS["works"] if w["id"] == work))
    return saying(sid, work, text, **kw)


# --------------------------------------------------------------------------- ID patterns

@pytest.mark.parametrize("sid,work,ok", [
    ("hesychios-watchfulness-005", "philokalia", True),
    ("hesychios-watchfulness-p0123", "philokalia", True),
    ("isaac-hom-064-12", "isaac", True),
    ("isaac-hom-64-12", "isaac", False),
    ("climacus-ladder-25-03", "ladder", True),
    ("ward-poemen-021", "ward", True),
    ("ward-syncletica-005-b", "ward", True),
    ("cassian-conf-01-04", "cassian", True),
    ("macarius-hom-15-20", "macarius", True),
    ("silouan-p0301", "silouan", True),
    ("matthew-prayer-p0199", "matthew", True),
    ("chryssavgis-sisoes-p0071", "chryssavgis", True),
    ("zosimas-refl-07", "zosimas-reflections", True),
    ("shenouda-rep-p0123", "shen_rep", True),
    ("shenouda-rep-p0123", "shen_spirit", False),
    ("brianchaninov-arena-33-p0245", "arena", True),
    ("unseen-warfare-1-13-p0060", "unseen_warfare", True),
    ("unseen-warfare-3-13-p0060", "unseen_warfare", False),
    ("theophan-sl-12-03", "theophan_spiritual_life", True),
    ("mark-law-12", "mark_counsels", True),
    ("isaiah-disc-08-03", "isaiah_scetis", True),
    ("Ward-Poemen-021", "ward", False),
])
def test_id_patterns(tmp_path, sid, work, ok):
    c = content(tmp_path)
    f = lint_excerpts.Findings()
    lint_excerpts.check_id(s(sid, work, W(50)), c, f)
    assert (not f.errors) == ok, f.errors


def test_every_work_example_matches_its_pattern():
    import re
    for w in REAL_WORKS["works"]:
        assert re.match(w["id_pattern"], w["id_example"]), w["id"]
        assert len(w["id_example"]) <= 40


def test_commentary_ids(tmp_path):
    c = content(tmp_path)
    c.days["humility-07"] = {"id": "humility-07"}
    c.day_files = [(None, c.days["humility-07"])]
    f = lint_excerpts.Findings()
    lint_excerpts.check_id(s("humility-07-c1", "cassian", W(10), use="commentary"), c, f)
    assert not f.errors
    f = lint_excerpts.Findings()
    lint_excerpts.check_id(s("humility-08-c1", "cassian", W(10), use="commentary"), c, f)
    assert f.errors


# --------------------------------------------------------------------------- excerpt lint

def test_lengths(tmp_path):
    c = content(tmp_path)
    assert lint_excerpts.lint_saying(s("ward-a-001", "ward", W(101)), c).errors
    assert not lint_excerpts.lint_saying(s("ward-a-001", "ward", W(85)), c).errors
    assert lint_excerpts.lint_saying(s("ward-a-001", "ward", W(85)), c).warnings
    assert not lint_excerpts.lint_saying(s("cassian-conf-01-01", "cassian", W(115)), c).errors
    assert lint_excerpts.lint_saying(s("cassian-conf-01-01", "cassian", W(121)), c).errors
    com = s("x-01-c1", "ladder", W(20), use="commentary")
    assert any("Ladder" in e for e in lint_excerpts.lint_saying(com, c).errors)


def test_opening_words_and_override(tmp_path):
    c = content(tmp_path)
    bad = s("ward-a-001", "ward", "But " + W(50) + ".")
    assert any("opens with 'But'" in e for e in lint_excerpts.lint_saying(bad, c).errors)
    bad["review"]["lint_override"] = "the saying is complete in itself: the 'but' answers the question in the title"
    assert not lint_excerpts.lint_saying(bad, c).errors
    colon = s("ward-a-002", "ward", "Abba A said " + W(50) + ":")
    assert any("ends with ':'" in e for e in lint_excerpts.lint_saying(colon, c).errors)
    tr = s("ward-a-003", "ward", "As we said " + W(50) + ".")
    assert lint_excerpts.lint_saying(tr, c).errors


def test_seventy_percent_rule(tmp_path):
    c = content(tmp_path)
    own = W(30)
    quoted = '"' + W(20, "quote") + '"'
    bad = s("shenouda-rep-p0010", "shen_rep", own + " " + quoted + ".", saint="shenouda-iii")
    assert any("70%" in e for e in lint_excerpts.lint_saying(bad, c).errors)
    ok = s("shenouda-rep-p0010", "shen_rep", W(45) + " " + '"' + W(10, "quote") + '" (Mt 5:8).', saint="shenouda-iii")
    assert not [e for e in lint_excerpts.lint_saying(ok, c).errors if "70%" in e]
    starts = s("brianchaninov-arena-01-p0050", "arena", "“" + W(5, "quote") + "” " + W(45) + ".")
    assert any("begins with quoted words" in e for e in lint_excerpts.lint_saying(starts, c).errors)


def test_catholic_terms(tmp_path):
    c = content(tmp_path)
    base = dict(review_flag="catholic-origin")
    for bad in ("a mortal sin " + W(45), "to merit " + W(45), "imagine yourself " + W(45), "venial sins " + W(45)):
        r = lint_excerpts.lint_saying(s("unseen-warfare-1-01-p0010", "unseen_warfare", bad + ".", **base), c)
        assert any("Catholic" in e for e in r.errors), bad
    noflag = s("unseen-warfare-1-01-p0010", "unseen_warfare", W(50) + ".")
    assert any("catholic-origin" in e for e in lint_excerpts.lint_saying(noflag, c).errors)


# --------------------------------------------------------------------------- days

def good_day(**over):
    d = {
        "id": "humility-01", "status": "published", "kind": "ordinary", "title": "Synthetic Day", "theme": "humility",
        "day_theme": "not-judging",
        "sayings": [{"id": "ward-a-001", "role": "core"}, {"id": "isaac-hom-001-01", "role": "deepening"},
                    {"id": "hesychios-watch-001", "role": "application"}],
        "feast_for": None, "holy_week_position": None, "seasons": [],
        "context_note": W(80, "context"),
        "meditation": {"meanings": {"ward-a-001": "m", "isaac-hom-001-01": "m", "hesychios-watch-001": "m"},
                       "paragraphs": [W(140, "med"), W(130, "med")], "scripture": [], "fathers": []},
        "question": W(14, "ask") + "?",
        "coherence": {"agreement": "The three agree on a synthetic teaching about the lamp.", "roles":
                      {"core": "c", "deepening": "d", "application": "a"},
                      "no_distortion": "No shared term changes meaning here at all.",
                      "curator": {k: 5 for k in lint_days.JUDGE_KEYS} | {"why": {k: "a reason that is long enough" for k in lint_days.JUDGE_KEYS}},
                      "reviewer": {k: 4 for k in lint_days.JUDGE_KEYS} | {"why": {k: "a reason that is long enough" for k in lint_days.JUDGE_KEYS}}},
        "review": {"selection": {"curator": "accept", "reviewer": "accept"}, "priest": "awaiting"},
        "audio": {"intro": None, "notes": None},
    }
    d.update(over)
    return d


def day_sayings():
    return [s("ward-a-001", "ward", W(50, "teach"), saint="abba-a", teaching="lamp watch heart"),
            s("isaac-hom-001-01", "isaac", W(50, "teach"), saint="abba-b", teaching="lamp watch silence"),
            s("hesychios-watch-001", "philokalia", W(50, "teach"), saint="abba-c", teaching="watch heart prayer")]


def test_good_day_passes(tmp_path):
    c = content(tmp_path, sayings=day_sayings(), days=[good_day()])
    f = lint_days.lint_day(c.days["humility-01"], c)
    assert f.errors == [], f.errors


def test_day_rules(tmp_path):
    ss = day_sayings()
    ss[2]["saint"] = "abba-a"
    c = content(tmp_path, sayings=ss, days=[good_day()])
    assert any("three different Fathers" in e for e in lint_days.lint_day(c.days["humility-01"], c).errors)
    ss = day_sayings()
    ss[0]["saint"] = "shenouda-iii"
    ss[0]["work"] = "shen_rep"
    c = content(tmp_path, sayings=ss, days=[good_day()])
    assert any("never the core" in e for e in lint_days.lint_day(c.days["humility-01"], c).errors)
    ss = day_sayings()
    ss[1]["saint"], ss[2]["saint"] = "shenouda-iii", "matthew-poor"
    c = content(tmp_path, sayings=ss, days=[good_day()])
    errs = lint_days.lint_day(c.days["humility-01"], c).errors
    assert any("Shenouda" in e for e in errs) and any("at most one 20th-century" in e for e in errs)
    d = good_day()
    d["coherence"]["reviewer"]["fit"] = 3
    c = content(tmp_path, sayings=day_sayings(), days=[d])
    assert any("reviewer coherence 3" in e for e in lint_days.lint_day(c.days["humility-01"], c).errors)
    d = good_day(question="not a question")
    c = content(tmp_path, sayings=day_sayings(), days=[d])
    assert any("ends with '?'" in e for e in lint_days.lint_day(c.days["humility-01"], c).errors)
    ss = day_sayings()
    ss[0]["senses"] = {"fear": "fear-of-god"}
    ss[1]["senses"] = {"fear": "fear-passion"}
    c = content(tmp_path, sayings=ss, days=[good_day()])
    assert any("mixed senses" in e for e in lint_days.lint_day(c.days["humility-01"], c).errors)
    d = good_day(id="watchfulness-01")
    c = content(tmp_path, sayings=day_sayings(), days=[d])
    assert any("<primary-theme>-<nn>" in e for e in lint_days.lint_day(c.days["watchfulness-01"], c).errors)


def test_each_saying_in_one_day_and_feast_gate(tmp_path):
    d2 = good_day(id="humility-02")
    feasts = {"feasts": [{"saint": "abba-a", "status": "verified", "coptic": {"month": 1, "day": 1},
                          "evidence": [{"source": "a"}, {"source": "b"}], "feast_day": "feast-abba-a"}]}
    c = content(tmp_path, sayings=day_sayings(), days=[good_day(), d2], feasts=feasts)
    n_err, _, out = lint_days.lint_all(c, release=True)
    assert any("is in 2 days" in o for o in out)
    assert any("feast gate" in o for o in out)
    _, n_warn, out = lint_days.lint_all(c, release=False)
    assert any("feast gate (release)" in o for o in out)


# --------------------------------------------------------------------------- ledger

def test_union_length():
    assert quote_ledger.union_length([(0, 10), (5, 15), (20, 25)]) == 20


def test_ledger_caps(tmp_path):
    ss = []
    ver = {}
    for i, n in enumerate([1, 2, 10, 20, 30]):
        sid = f"ward-poemen-{n:03d}"
        ss.append(s(sid, "ward", W(50), saint="poemen", ref={"kind": "saying", "volume": None, "part": None,
                    "number": n, "paragraph": None, "abba": "poemen", "label": f"Abba Poemen {n}"}))
        ver[sid] = {"id": sid, "book": "ward", "w_start": i * 100, "w_end": i * 100 + 50}
    stats = {"books": {"ward": {"words_body": 10000, "words_total": 12000, "pages": 10}}}
    c = content(tmp_path, sayings=ss, verification={"entries": ver}, book_stats=stats, translations=TRANS3)
    led = quote_ledger.build(c)
    errs = " | ".join(led["errors"])
    assert "consecutive" in errs                 # Poemen 1 and 2
    assert "source words apart" not in errs      # Addendum B: no spacing rule inside Ward
    assert "% of body words" in errs             # 250 / 10000 = 2.5%
    row = next(r for r in led["books"] if r["book"] == "ward")
    assert row["union_words"] == 250


def test_ledger_needs_verification(tmp_path):
    c = content(tmp_path, sayings=[s("ward-a-001", "ward", W(50))])
    led = quote_ledger.build(c)
    assert any("no verification entry" in e for e in led["errors"])


def test_own_words_ratio(tmp_path):
    d = good_day(context_note=W(80, "c"), meditation={"meanings": {}, "paragraphs": [W(150, "m")], "scripture": [], "fathers": []},
                 question=W(10, "q") + "?")
    ss = day_sayings()
    ver = {x["id"]: {"id": x["id"], "book": "x", "w_start": 0, "w_end": 1} for x in ss}
    c = content(tmp_path, sayings=ss, days=[d], verification={"entries": ver})
    led = quote_ledger.build(c)
    assert not any("own words" in e for e in led["errors"])   # 240 own >= 1.5 x 150
    d["meditation"]["paragraphs"] = [W(40, "m")]
    c = content(tmp_path, sayings=ss, days=[d], verification={"entries": ver})
    assert any("own words" in e for e in quote_ledger.build(c)["errors"])


def test_review_flag_forms(tmp_path):
    import validate
    from pathlib import Path as P
    c = content(tmp_path)
    for flag in (None, "catholic-origin", "ocr", ["catholic-origin", "ocr"]):
        rec = s("unseen-warfare-1-01-p0010", "unseen_warfare", W(50) + ".", review_flag=flag, ocr=flag is not None and "ocr" in flag)
        assert validate.errors_for(P("content/sayings/unseen-warfare-1-01-p0010.json"), rec) == [], flag
        errs = lint_excerpts.lint_saying(rec, c).errors
        assert any("catholic-origin" in e for e in errs) == (flag in (None, "ocr")), flag
    bad = s("ward-a-001", "ward", W(50) + ".", review_flag="maybe")
    assert validate.errors_for(P("content/sayings/ward-a-001.json"), bad)
    ocr_no_flag = s("ward-a-002", "ward", W(50) + ".", ocr=True)
    assert any("review_flag" in w for w in lint_excerpts.lint_saying(ocr_no_flag, c).warnings)


def test_addendum_b_spacing_and_abba_rules(tmp_path):
    """Ward and Zosimas: no 1,500-word spacing; per-Abba rules instead. Other books keep spacing."""
    ss, ver = [], {}
    for i, n in enumerate([3, 9]):
        sid = f"ward-poemen-{n:03d}"
        ss.append(s(sid, "ward", W(40), saint="poemen", ref={"kind": "saying", "volume": None, "part": None,
                    "number": n, "paragraph": None, "abba": "poemen", "label": f"Abba Poemen {n}"}))
        ver[sid] = {"id": sid, "book": "ward", "w_start": i * 60, "w_end": i * 60 + 40}
    for i, n in enumerate([2, 3]):
        sid = f"zosimas-refl-{n:02d}"
        ss.append(s(sid, "zosimas-reflections", W(40), saint="zosimas", ref={"kind": "reflection", "volume": None,
                    "part": None, "number": n, "paragraph": None, "abba": None, "label": f"Reflections {n}"}))
        ver[sid] = {"id": sid, "book": "chryssavgis", "w_start": 5000 + i * 60, "w_end": 5000 + i * 60 + 40}
    for i in range(2):
        sid = f"isaac-hom-00{i + 1}-01"
        ss.append(s(sid, "isaac", W(40), saint="abba-b"))
        ver[sid] = {"id": sid, "book": "isaac", "w_start": i * 100, "w_end": i * 100 + 40}
    stats = {"books": {b: {"words_body": 10 ** 6, "words_total": 10 ** 6, "pages": 1} for b in ("ward", "chryssavgis", "isaac")}}
    c = content(tmp_path, sayings=ss, verification={"entries": ver}, book_stats=stats)
    errs = " | ".join(quote_ledger.build(c)["errors"])
    assert "ward:" not in errs and "chryssavgis:" not in errs     # no spacing rule there
    assert "isaac:" in errs and "source words apart" in errs       # kept elsewhere
    assert "Reflections 2 and 3 are consecutive" in errs
    ss2 = [x for x in ss if x["work"] == "ward"]
    for x in ss2:
        x["excerpt"]["text"] = W(50)
    c = content(tmp_path / "b", sayings=ss2, verification={"entries": ver}, book_stats=stats)
    assert any("average 50.0 words (at most 43)" in e for e in quote_ledger.build(c)["errors"])


def test_shared_theophan_cap(tmp_path):
    """St Theophan's book and Unseen Warfare share one cap of 40 (Addendum B)."""
    ss, ver = [], {}
    for i in range(25):
        sid = f"theophan-sl-{i + 1:02d}-01"
        ss.append(s(sid, "theophan_spiritual_life", W(40), saint="abba-a"))
        ver[sid] = {"id": sid, "book": "theophan_spiritual_life", "w_start": i * 2000, "w_end": i * 2000 + 40}
    for i in range(16):
        sid = f"unseen-warfare-1-{i + 1:02d}-p{i + 10:04d}"
        ss.append(s(sid, "unseen_warfare", W(40), saint="abba-b", review_flag="catholic-origin"))
        ver[sid] = {"id": sid, "book": "unseen_warfare", "w_start": i * 2000, "w_end": i * 2000 + 40}
    c = content(tmp_path, sayings=ss, verification={"entries": ver}, translations=TRANS3)
    errs = quote_ledger.build(c)["errors"]
    assert any("author quota theophan-recluse: 41" in e for e in errs)
    assert any("unseen-warfare-op-2020: 16 sayings (at most 15)" in e for e in errs)


@pytest.mark.parametrize("sid,work", [
    ("climacus-ladder-07-105", "ladder"), ("mark-law-120", "mark_counsels"), ("mark-works-197", "mark_counsels"),
    ("isaac-hom-064-112", "isaac"), ("cassian-conf-09-110", "cassian"), ("macarius-hom-15-101", "macarius"),
    ("theophan-sl-52-104", "theophan_spiritual_life"), ("isaiah-disc-08-110", "isaiah_scetis"),
])
def test_three_digit_paragraph_numbers(tmp_path, sid, work):
    c = content(tmp_path)
    f = lint_excerpts.Findings()
    lint_excerpts.check_id(s(sid, work, W(50)), c, f)
    assert not f.errors, f.errors


def test_aliases_and_sense_registry(tmp_path):
    c = content(tmp_path)
    assert c.canonical("mark-ascetic") == "mark-monk" and c.canonical("makarios") == "macarius-homilies"
    assert c.author({"saint": "macarius-egyptian", "speaker": None}) == "macarius-homilies"
    assert lint_excerpts.canonical_sense(c, "fear", "passion") == "fear-passion"
    assert lint_excerpts.canonical_sense(c, "hell", "hades-judgment") == "hades-judgment"
    ok = s("ward-a-001", "ward", "The fear of God " + W(45) + ".", senses={"fear": "of-god"})
    assert not [e for e in lint_excerpts.lint_saying(ok, c).errors if "sense" in e]
    bad = s("ward-a-002", "ward", "The fear of God " + W(45) + ".", senses={"fear": "awe-ish"})
    assert any("not registered" in e for e in lint_excerpts.lint_saying(bad, c).errors)
    ss = day_sayings()
    ss[0]["senses"] = {"fear": "fear-of-god"}
    ss[1]["senses"] = {"fear": "of-god"}          # the same sense, short form
    c = content(tmp_path / "d", sayings=ss, days=[good_day()])
    assert not any("mixed senses" in e for e in lint_days.lint_day(c.days["humility-01"], c).errors)


def test_suffixes_and_index_files_skipped(tmp_path, capsys):
    c = content(tmp_path)
    for sid in ("silouan-p0301-r", "ward-poemen-021-b", "isaac-hom-064-12-c"):
        f = lint_excerpts.Findings()
        lint_excerpts.check_id(s(sid, sid.split("-")[0] if sid.startswith(("silouan", "ward", "isaac")) else sid, W(50)), c, f)
        assert not f.errors, (sid, f.errors)
    d = tmp_path / "batch"
    d.mkdir()
    (d / "_index.json").write_text(json.dumps([{"id": "x"}]))
    (d / "ward-a-001.json").write_text(json.dumps(s("ward-a-001", "ward", W(50) + ".")))
    import os
    os.environ["NF_CONTENT"] = str(tmp_path)
    try:
        assert lint_excerpts.run([d]) in (0, 1)
        assert "1 sayings" in capsys.readouterr().out
    finally:
        del os.environ["NF_CONTENT"]
