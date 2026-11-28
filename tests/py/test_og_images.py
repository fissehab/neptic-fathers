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
    s = reg.sayings
    assert og.citation(s["test-abba-001"], reg) == "Synthetic Sayings, Testfather 1, p. 10"
    assert og.citation(s["test-conf-01-02"], reg) == "Synthetic Conferences, Conference 1.2, pp. 300–301 (CCEL edition)"
    assert og.citation(s["test-ed-33-p0245"], reg) == "The Synthetic Edition, ch. 33 · p. 245 of this edition"
    assert og.citation(s["test-abba-002"], reg) == "Synthetic Sayings, Testfather 2, vol. 2, p. 12"
    assert og.citation(s["test-mason-01-01"], reg) == "Synthetic Sayings, Homily 1.1, pp. 7–8 (Mason)"
    assert og.translation_credit(s["test-abba-001"], reg) == "Translation: T. Translator (Test Press, 2000)"
    assert og.display_name(s["test-conf-01-02"], reg) == "Abba Testspeaker"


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
              og.saying_theme_label(rec, reg), og.page_text(rec)]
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
    assert m.meta["og:description"] == "“Synthetic words for a test.” — Abba Testfather, Synthetic Sayings, Testfather 1, p. 10"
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


def test_saying_description_falls_back_to_citation(reg):
    long = copy.deepcopy(reg.sayings["test-abba-001"])
    long["excerpt"]["text"] = "word " * 60 + "end."
    assert og.saying_meta(long, reg)["description"] == "Abba Testfather, Synthetic Sayings, Testfather 1, p. 10"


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
    assert "SCRIPTURE-MARKER" in page and "Testfather 9" in page and "[[" not in page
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
