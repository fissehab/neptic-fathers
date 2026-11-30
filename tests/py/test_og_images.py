"""Tests for tools/og_images.py: share pages, meta tags, OG images and the card precheck.

All content is synthetic (tests/fixtures/sharing_fixture.json). Browser tests
skip cleanly when Playwright or Chromium is unavailable; they do not need the
bundled fonts (a fallback serif is reported instead).
"""
from __future__ import annotations

import copy
import hashlib
import json
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import og_images as og  # noqa: E402

FIXTURE = json.loads((ROOT / "tests" / "fixtures" / "sharing_fixture.json").read_text(encoding="utf-8"))
BASE = "https://fissehab.github.io/neptic-fathers/"


@pytest.fixture()
def reg():
    return og.Registries(copy.deepcopy(FIXTURE))


class Meta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta, self.links, self.text = {}, {}, []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta":
            key = a.get("property") or a.get("name")
            if key:
                self.meta[key] = a.get("content")
        if tag == "link" and a.get("rel"):
            self.links[a["rel"]] = a.get("href")

    def handle_data(self, data):
        self.text.append(data)


def parse(page: str) -> Meta:
    p = Meta()
    p.feed(page)
    return p


# --- citation rules and parity with share.js --------------------------------

def test_citations(reg):
    """The binding CITATION_FORMAT: line 1 without the saint, the page only for printed copies; line 2 "tr. …"."""
    s = reg.sayings
    assert og.citation(s["test-abba-001"], reg) == "Synthetic Sayings 1, p. 10"
    assert og.citation(s["test-conf-01-02"], reg) == "Synthetic Conferences, Conference 1.2"
    assert og.citation(s["test-ed-33-p0245"], reg) == "The Synthetic Edition, ch. 33"
    assert og.citation(s["test-abba-002"], reg) == "Synthetic Sayings 2, p. 12"
    assert og.citation(s["test-mason-01-01"], reg) == "Synthetic Sayings, Homily 1.1"
    assert og.translation_credit(s["test-abba-001"], reg) == "tr. Translator"
    assert "2000" not in og.translation_credit(s["test-abba-001"], reg) and "Press" not in og.translation_credit(s["test-abba-001"], reg)
    assert og.display_name(s["test-conf-01-02"], reg) == "Abba Testspeaker"


def test_citation_templates():
    parts = og.render_template("{title} {label} · *Philokalia* II, {pages}", title="A Century", label="27", pages="p. 19")
    assert og._text(parts) == "A Century 27 · Philokalia II, p. 19"
    assert [p for p in parts if p.get("i")] == [{"text": "Philokalia", "i": True}]
    assert og._text(og.render_template("*{title}*, {label}, {pages}", title="Sayings", label="Poemen 21", pages="")) == "Sayings, Poemen 21"
    assert og._text(og.render_template("*{title}* {label}", title="Unseen Warfare", label="I.26")) == "Unseen Warfare I.26"
    assert og.surnames("G. E. H. Palmer, Philip Sherrard, Kallistos Ware") == "Palmer, Sherrard & Ware"
    assert og.surnames("Benedicta Ward SLG") == "Ward"
    assert og.editors_short("St Nicodemus the Hagiorite and St Theophan the Recluse") == "Sts Nicodemus & Theophan"
    assert og.roman(4) == "IV"


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_citation_parity_with_share_js(reg):
    script = f"""
import * as s from {json.dumps((ROOT / 'app/js/ui/share.js').as_uri())};
import {{ readFileSync }} from "node:fs";
const fx = JSON.parse(readFileSync({json.dumps(str(ROOT / 'tests/fixtures/sharing_fixture.json'))}, "utf8"));
s.configure(fx);
const out = {{}};
for (const r of fx.sayings) out[r.id] = [s.citation(r), s.translationCredit(r), s.displayName(r), s.sayingThemeLabel(r), s.pageText(r)];
console.log(JSON.stringify(out));
"""
    res = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, check=True)
    js = json.loads(res.stdout)
    for sid, rec in reg.sayings.items():
        py = [og.citation(rec, reg), og.translation_credit(rec, reg), og.display_name(rec, reg),
              og.saying_theme_label(rec, reg), og.page_text(rec, reg.works.get(rec.get("work") or ""))]
        assert js[sid] == py, sid


def test_first_sentence():
    assert og.first_sentence("One short line. Then more.") == "One short line."
    assert og.first_sentence("Is it so? Yes.") == "Is it so?"
    assert og.first_sentence("No terminal punctuation here") is None
    assert og.first_sentence("x " * 100 + "end.") is None  # over 150 characters
    assert og.first_sentence("He said “stay.” Then left.") == "He said “stay.”"


# --- share pages -------------------------------------------------------------

IMAGE = {"url": BASE + "og/x.abcdef12.png", "width": 1200, "height": 630, "alt": "Alt text"}


def test_saying_page_tags_and_content(reg):
    s = reg.sayings["test-abba-001"]
    page = og.render_share_page("saying", s, reg, image=IMAGE)
    m = parse(page)
    url = BASE + "s/test-abba-001/"
    assert m.meta["og:title"] == "Abba Testfather on testing"
    # the whole saying when it is 300 characters or fewer
    assert m.meta["og:description"] == ("“Synthetic words for a test. A second synthetic sentence follows it here.” — "
                                        "Abba Testfather, Synthetic Sayings 1, p. 10")
    assert m.meta["og:url"] == url and m.links["canonical"] == url
    assert m.meta["og:image"] == IMAGE["url"] and m.meta["og:image:width"] == "1200" and m.meta["og:image:height"] == "630"
    assert m.meta["twitter:card"] == "summary_large_image" and m.meta["twitter:image"] == IMAGE["url"]
    for key in ("og:site_name", "og:type", "og:image:alt", "twitter:title", "twitter:description", "description"):
        assert m.meta.get(key), key
    assert '<base href="/neptic-fathers/">' in page
    assert "robots" not in m.meta
    assert "<blockquote" in page and "<figcaption>" in page
    assert s["excerpt"]["text"] in page
    assert 'href="d/testing-01/"' in page  # "Read the whole day"
    assert "MEDITATION-MARKER" not in page  # the saying view never shows the meditation
    assert not re.search(r"\{\{", page)


def test_saying_description_is_cut_with_an_ellipsis_when_long(reg):
    long = copy.deepcopy(reg.sayings["test-abba-001"])
    long["excerpt"]["text"] = "word " * 60 + "end."
    desc = og.saying_meta(long, reg)["description"]
    assert desc.startswith("“word word") and "…” — Abba Testfather, Synthetic Sayings 1, p. 10" in desc
    assert len(desc.split("”")[0]) <= 301


def test_day_page_tags_and_content(reg):
    d = reg.days["testing-01"]
    page = og.render_share_page("day", d, reg, image=IMAGE)
    m = parse(page)
    assert m.meta["og:title"] == "Testing — Abba Testfather, Abba Testspeaker, Fr Testmodern"
    assert m.meta["og:description"].startswith("Testing: A Synthetic Day.")
    assert "MEDITATION-MARKER" not in m.meta["og:description"]
    assert m.meta["og:url"] == BASE + "d/testing-01/" == m.links["canonical"]
    assert page.count("<figure") == 3 and page.count("<blockquote") == 3
    assert "Saying 1 of 3" in page and "The teaching" in page
    assert "MEDITATION-MARKER" in page and "Written for this app as an aid to reflection" in page
    assert "SCRIPTURE-MARKER" in page and "Abba Testfather, Synthetic Sayings 9" in page and "[[" not in page
    # HTML in content is escaped, never injected
    assert "&lt;angle&gt; &amp; ampersand" in page and "<angle>" not in page


def test_escaping_in_meta(reg):
    d = reg.days["fixtures-01"]
    page = og.render_share_page("day", d, reg, image=IMAGE)
    assert "Fixtures &amp; &lt;Markup&gt;" in page
    assert parse(page).meta["og:title"].startswith("Fixtures & <Markup> —")


def test_shell_blocks_are_inserted(reg):
    shell = {"shell_head": '<link rel="stylesheet" href="css/app.css">', "shell_body_end": '<script src="js/boot.js"></script>'}
    page = og.render_share_page("saying", reg.sayings["test-abba-001"], reg, image=IMAGE, shell=shell)
    assert shell["shell_head"] in page and shell["shell_body_end"] in page


def test_tombstone(reg):
    page = og.render_share_page("saying", reg.sayings["test-abba-003"], reg, image=IMAGE)
    m = parse(page)
    assert m.meta["robots"] == "noindex"
    assert "WITHDRAWN-MARKER" not in page
    assert m.links["canonical"] == BASE + "s/test-abba-003/"
    assert "og:image" not in m.meta
    assert 'href="./"' in page
    day_page = og.render_tombstone("day", "gone-01", reg)
    assert "This day is no longer available" in day_page and 'content="noindex"' in day_page


def test_template_rejects_unknown_slot():
    with pytest.raises(KeyError):
        og.fill_template("{{nope}}", {})


def test_font_discovery(tmp_path):
    fonts = tmp_path / "fonts"
    fonts.mkdir()
    for n in ("EBGaramond-Regular.woff2", "Literata-Regular.woff2", "Literata-Italic.woff2", "readme.txt"):
        (fonts / n).write_bytes(b"x")
    found = og.discover_fonts(tmp_path)
    assert [u.rsplit("/", 1)[-1] for u in found["saying"]] == ["EBGaramond-Regular.woff2"]
    assert [u.rsplit("/", 1)[-1] for u in found["body"]] == ["Literata-Regular.woff2"]
    assert [u.rsplit("/", 1)[-1] for u in found["bodyItalic"]] == ["Literata-Italic.woff2"]
    assert og.discover_fonts(tmp_path / "missing") == {"saying": [], "body": [], "bodyItalic": []}


def test_apply_precheck():
    content = {"sayings": [{"id": "a-b"}], "days": [{"id": "c-d"}]}
    og.apply_precheck(content, {"sayings": {"a-b": {"square": False, "portrait": True}}, "days": {"c-d": {"portrait": False}}})
    assert content["sayings"][0]["card"] == {"square": False, "portrait": True}
    assert content["days"][0]["theme_card"] == {"portrait": False}


# --- browser: OG images and precheck -----------------------------------------

def _chromium_available() -> bool:
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            p.chromium.launch().close()
        return True
    except Exception:
        return False


browser = pytest.mark.skipif(not _chromium_available(), reason="Playwright Chromium not available")


@browser
def test_build_og_images(tmp_path, reg):
    items = [{"kind": "day", "record": reg.days["testing-01"]},
             {"kind": "saying", "record": reg.sayings["test-abba-001"]},
             {"kind": "saying", "record": reg.sayings["test-abba-002"]},
             {"kind": "saying", "record": reg.sayings["test-abba-003"]}]  # withdrawn: skipped
    out, cache = tmp_path / "site", tmp_path / "cache"
    res = og.build(items, reg, out_dir=out, cache_dir=cache)
    assert set(res) == {"testing-01", "test-abba-001", "test-abba-002"}
    assert res["testing-01"]["mode"] == "day"
    assert res["test-abba-001"]["mode"] == "full"
    assert res["test-abba-002"]["mode"] == "fallback"  # too long for 44 px: saint and theme only
    for sid, e in res.items():
        data = (out / e["path"]).read_bytes()
        assert re.fullmatch(re.escape(sid) + r"\.([0-9a-f]{8})\.png", Path(e["path"]).name)
        assert Path(e["path"]).name.split(".")[-2] == hashlib.sha256(data).hexdigest()[:8]
        assert og._png_size(data) == (1200, 630)
        assert len(data) < 300 * 1024
        assert e["url"] == BASE + e["path"]
        assert e["cached"] is False
    again = og.build(items, reg, out_dir=out, cache_dir=cache)
    assert all(e["cached"] for e in again.values())
    assert {k: v["path"] for k, v in again.items()} == {k: v["path"] for k, v in res.items()}
    # A changed saying gets a new image, and the stale file is removed.
    changed = copy.deepcopy(reg.sayings["test-abba-001"])
    changed["excerpt"]["text"] = "A different short synthetic line."
    reg.sayings["test-abba-001"] = changed
    third = og.build([{"kind": "saying", "record": changed}], reg, out_dir=out, cache_dir=cache)
    assert third["test-abba-001"]["path"] != res["test-abba-001"]["path"]
    assert len(list((out / "og").glob("test-abba-001.*.png"))) == 1


@browser
def test_precheck(reg):
    result = og.precheck(reg)
    assert result["fonts"] in ("bundled", "partial", "fallback")
    assert result["sayings"]["test-abba-001"] == {"square": True, "portrait": True}
    assert result["sayings"]["test-abba-002"]["square"] is False  # 90 words cannot fit square at 44 px
    assert "test-abba-003" not in result["sayings"]  # withdrawn
    assert result["days"]["testing-01"] == {"portrait": True}
    assert result["days"]["fixtures-01"] == {"portrait": False}
    s = result["summary"]
    assert s["days"] == 2 and s["theme_cards"] == 1 and s["theme_card_rate"] == 0.5
    report = og.precheck_report(result)
    assert "theme card:   1 of 2 days (50.0%)" in report


@browser
def test_cli_precheck(tmp_path):
    content = tmp_path / "content.json"
    content.write_text(json.dumps(FIXTURE))
    out = tmp_path / "fit.json"
    assert og.main(["precheck", "--content", str(content), "--out", str(out)]) == 0
    assert json.loads(out.read_text())["summary"]["days"] == 2


@browser
def test_precheck_without_bundled_fonts(tmp_path, reg):
    app = tmp_path / "app"
    shutil.copytree(ROOT / "app" / "js", app / "js")
    shutil.copytree(ROOT / "app" / "templates", app / "templates")
    result = og.precheck(reg, app_dir=app)
    assert result["fonts"] == "fallback"
    assert result["sayings"]["test-abba-001"]["portrait"] is True
    assert "WARNING" in og.precheck_report(result)
    res = og.build([{"kind": "day", "record": reg.days["testing-01"]}], reg,
                   out_dir=tmp_path / "site", cache_dir=tmp_path / "cache", app_dir=app)
    assert res["testing-01"]["bytes"] < 300 * 1024


# --- every real saying: JS/Python parity and citation completeness ----------

def _real_registries() -> dict:
    content = ROOT / "content"
    reg = {}
    for name in ("saints", "works", "translations", "themes"):
        reg[name] = json.loads((content / f"{name}.json").read_text(encoding="utf-8"))[name]
    reg["sayings"] = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((content / "sayings").glob("*.json"))]
    reg["days"] = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((content / "days").glob("*.json"))]
    return reg


# The binding table (work/reviews/CITATION_FORMAT.md): line 1 and line 2 by book.
P = r"pp?\. \d+(?:–\d+)?"
FORMAT = {
    "philokalia": (rf"^.+ · Philokalia(?: [IVX]+)?, {P}$", r"^tr\. Palmer, Sherrard & Ware$"),
    "ward": (rf"^Sayings of the Desert Fathers, .+ \d+, {P}$", r"^tr\. Ward$"),
    "ladder": (r"^The Ladder, Step \d+(?:\.\d+|, Summary \d+)$", r"^tr\. Moore$"),
    "isaac": (rf"^Ascetical Homilies \d+, {P}$", r"^tr\. Holy Transfiguration Monastery$"),
    "cassian": (r"^Conferences \d+\.\d+(?: \(Abba [A-Z][a-z]+\))?$", r"^tr\. Gibson$"),
    "macarius": (r"^Fifty Spiritual Homilies \d+\.\d+$", r"^tr\. Mason$"),
    "silouan": (rf"^St Silouan the Athonite, {P}$", r"^tr\. Edmonds$"),
    "theophan_spiritual_life": (rf"^The Spiritual Life, Letter \d+, {P}$", r"^tr\. Dockham$"),
    "arena": (r"^The Arena, (?:ch\. \d+|Introduction|Part [IVX]+, rule \d+)$", r"^tr\. Archimandrite Lazarus$"),
    "unseen_warfare": (r"^Unseen Warfare [IVX]+\.\d+$", r"^$"),
    "mark_counsels": (rf"^[A-Z][^,]+ [\d.]+(?:, Part .+)?, {P}$|^[A-Z][^,]+, (?:Part .+|\S+ Question), {P}$", r"^tr\. Vivian & Casiday$"),
    "isaiah_scetis": (rf"^Ascetic Discourses \d+, {P}$", r"^tr\. Chryssavgis & Penkett$"),
    "matthew": (rf"^Orthodox Prayer Life, {P}$", r"^tr\. Monastery of St Macarius$"),
    "chryssavgis": (rf"^Reflections \d+ \(in In the Heart of the Desert\), {P}$|^In the Heart of the Desert, {P}$", r"^tr\. Chryssavgis$"),
    "thaddeus": (r"^Our Thoughts Determine Our Lives, Part (?:One|Two)\b.+$", r"^tr\. Ana Smiljanic$"),
    "shen": (rf"^[A-Z][^,]+, {P}$", r"^(?:tr\. [A-Z].*)?$"),
}


def _ngrams(text: str, n: int = 3) -> list[tuple]:
    words = re.findall(r"[a-z0-9’']+", text.lower())
    return [tuple(words[i:i + n]) for i in range(len(words) - n + 1)]


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_every_saying_citation_parity_and_format(tmp_path):
    raw = _real_registries()
    assert len(raw["sayings"]) >= 426
    fx = tmp_path / "content.json"
    fx.write_text(json.dumps(raw), encoding="utf-8")
    script = f"""
import * as s from {json.dumps((ROOT / 'app/js/ui/share.js').as_uri())};
import {{ readFileSync }} from "node:fs";
const fx = JSON.parse(readFileSync({json.dumps(str(fx))}, "utf8"));
s.configure(fx);
const out = {{}};
for (const r of fx.sayings) {{
  const c = s.credit(r);
  out[r.id] = {{ line: c.line, citation: c.citation, name: c.name, prefix: c.prefix, descriptor: c.descriptor,
    translator: c.translator, parts: c.parts, payload: s.sayingPayload(r).text, card: s.cardInput(r) }};
}}
console.log(JSON.stringify(out));
"""
    res = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, check=True)
    js = json.loads(res.stdout)
    reg = og.Registries(raw)
    problems = []
    for s in raw["sayings"]:
        sid = s["id"]
        j = js[sid]
        c = og.credit(s, reg)
        for k in ("line", "citation", "name", "prefix", "descriptor", "translator", "parts"):
            if j[k] != c[k]:
                problems.append(f"{sid}: {k} differs: JS {j[k]!r} / PY {c[k]!r}")
        work = reg.works.get(s["work"]) or {}
        book = work.get("book") or work.get("id")
        key = "shen" if str(book).startswith("shen_") else book
        line1, line2 = c["citation"], c["translator"]
        # no token sequence of 3+ words repeats within a citation (line 1 and line 2)
        grams = _ngrams(f"{line1} {line2}")
        if len(grams) != len(set(grams)):
            problems.append(f"{sid}: a 3-word sequence repeats in {line1!r} / {line2!r}")
        # the saint is not repeated in the citation (unless the book is named after him, as the table has it)
        name = c["name"]
        title = work.get("short_title") or work.get("title") or ""
        if name and name.lower() in line1.lower() and name.lower() not in title.lower():
            problems.append(f"{sid}: the saint {name!r} is repeated in {line1!r}")
        # the format of the table, for each book
        if key not in FORMAT:
            problems.append(f"{sid}: no table row for book {book!r}")
            continue
        r1, r2 = FORMAT[key]
        if not re.match(r1, line1):
            problems.append(f"{sid}: line 1 {line1!r} does not match the {key} row")
        if not re.match(r2, line2):
            problems.append(f"{sid}: line 2 {line2!r} does not match the {key} row")
        # publisher and years only on Credits
        tr = reg.translations.get(s.get("translation") or "") or {}
        for bad in (tr.get("publisher"), str(tr.get("year") or "")):
            if bad and len(bad) > 3 and (bad in line1 or bad in line2):
                problems.append(f"{sid}: {bad!r} belongs on Credits only")
        # the same text in the shared text and on the card
        if c["line"] not in j["payload"] or (line2 and line2 not in j["payload"]):
            problems.append(f"{sid}: shared text lacks the citation")
        if j["card"]["citation"] != line1 or j["card"]["credit"] != line2:
            problems.append(f"{sid}: card citation differs")
    assert not problems, "\n".join(problems[:40])


# --- descriptions: curly, balanced quotes for every saying and day ------------

def _balanced(text: str) -> bool:
    if "'" in text or '"' in text:
        return False
    if text.count("“") != text.count("”"):
        return False
    depth = 0
    for i, ch in enumerate(text):
        if ch == "“":
            depth += 1
        elif ch == "”":
            depth -= 1
            if depth < 0:
                return False
    return depth == 0 and og.open_single_quotes(text) == 0


def test_description_excerpt_rules():
    short = "Abba Testius said, 'I no longer fear, but I love.' And he was silent."
    assert og.description_excerpt(short) == "Abba Testius said, ‘I no longer fear, but I love.’ And he was silent."
    cut = og.description_excerpt("He said, 'one synthetic thought. " + "word " * 80 + "end.'")
    assert cut.endswith("’ …") and og.open_single_quotes(cut) == 0
    words = og.description_excerpt("word " * 100)
    assert words.endswith("…") and len(words) <= 300
    nested = og.description_excerpt('He said, "Watch." Then he left.')
    assert nested == "He said, ‘Watch.’ Then he left."


def test_every_description_has_balanced_curly_quotes():
    raw = _real_registries()
    reg = og.Registries(raw)
    bad = []
    for kind, records in (("saying", raw["sayings"]), ("day", raw["days"])):
        for rec in records:
            if rec.get("status", "published") != "published":
                continue
            if kind == "saying" and rec.get("use", "main") != "main":
                continue
            m = parse(og.render_share_page(kind, rec, reg))
            for key in ("og:description", "twitter:description", "description"):
                if not _balanced(m.meta.get(key) or ""):
                    bad.append(f"{rec['id']} {key}: {m.meta.get(key)!r}")
    assert not bad, "\n".join(bad[:20])
