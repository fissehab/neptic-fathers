"""Build smoke test on the synthetic fixture (DESIGN 6): routes, OG tags, CSP hashes, the
service worker, the web manifest, storage prefixes, display-only data, budgets."""
import base64
import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

import build_site

ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "tests" / "fixtures" / "site_content"
BASE = "https://fissehab.github.io/neptic-fathers/"


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    out = tmp_path_factory.mktemp("site")
    src = tmp_path_factory.mktemp("c") / "content"
    shutil.copytree(FIX, src)
    try:
        import playwright  # noqa: F401
        icons = True
    except ImportError:
        icons = False
    info = build_site.build(src, out, base_url=BASE, og=False, cards=False, icons=icons, quiet=True)
    return out, info


def test_every_route_exists(site):
    out, _ = site
    routes = json.loads((ROOT / "app" / "routes.json").read_text())
    for r in routes["routes"]:
        if ":" not in r["path"]:
            assert (out / r["path"].strip("/") / "index.html").exists(), r["path"]
    for did in ("humility-01", "watchfulness-01"):
        assert (out / "d" / did / "index.html").exists()
    for sid in ("fx-desert-alpha-001", "fx-modern-p0010"):
        assert (out / "s" / sid / "index.html").exists()
    for p in ("theme/humility", "saint/abba-alpha", "work/fx-desert", "path/fixture-path", "scripture/psalms",
              "scripture/matthew"):
        assert (out / p / "index.html").exists(), p
    assert (out / "404.html").exists()
    assert not (out / "templates").exists()


def test_prayer_mode_is_gone(site):
    # DESIGN Addendum C: no /prayer/ shell, no Prayer tab in any shell, nothing about it in the worker.
    out, _ = site
    assert not (out / "prayer").exists()
    assert "prayer/" not in (out / "sw.js").read_text()
    for page in (out / "index.html", out / "404.html", out / "explore" / "index.html"):
        html = page.read_text()
        assert 'data-tab="prayer"' not in html and 'href="prayer/"' not in html, page
        assert html.count('class="tab"') == 5, page


def test_calm_mode_is_gone(site):
    # DESIGN Addendum E: no calm reading module, styles or settings in the built shell.
    out, _ = site
    assert not (out / "js" / "ui" / "calm.js").exists()
    assert "calm.js" not in (out / "sw.js").read_text()
    for css in (out / "css").glob("*.css"):
        assert ".calm" not in css.read_text(), css
    assert "themeOverride" not in (out / "index.html").read_text()


def test_share_pages_have_complete_og_tags(site):
    out, _ = site
    for p in ["d/humility-01", "s/fx-desert-alpha-001"]:
        t = (out / p / "index.html").read_text()
        for prop in ("og:title", "og:description", "og:url"):
            m = re.search(rf'<meta property="{prop}" content="([^"]+)"', t)
            assert m and m.group(1), (p, prop)
        assert re.search(r'<meta property="og:url" content="https://', t)
        # OG=0 here (no image), so the card is "summary"; with OG images it is summary_large_image
        assert re.search(r'<meta name="twitter:card" content="summary(_large_image)?">', t)
        assert f'<link rel="canonical" href="{BASE}{p}/">' in t
        assert '<base href="/neptic-fathers/">' in t


def test_csp_hash_matches_each_page(site):
    out, _ = site
    pages = list(out.rglob("*.html"))
    assert len(pages) > 30
    for p in pages:
        t = p.read_text()
        csp = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', t)
        assert csp, p
        inline = [b for b in re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", t, re.S) if b.strip()]
        for body in inline:
            h = "'sha256-" + base64.b64encode(hashlib.sha256(body.encode()).digest()).decode() + "'"
            assert h in csp.group(1), p
        assert "unsafe-inline" not in csp.group(1) and "style-src 'self'" in csp.group(1)
        assert not re.search(r'\sstyle="', t)


def test_service_worker_lists_existing_files_and_prefixes(site):
    out, _ = site
    sw = (out / "sw.js").read_text()
    pre = json.loads(re.search(r"const PRECACHE = (\[.*?\]);", sw, re.S).group(1))
    data = json.loads(re.search(r"const DATA_FILES = (\[.*?\]);", sw, re.S).group(1))
    for u in pre + data:
        assert (out / ("index.html" if u == "./" else u + "index.html" if u.endswith("/") else u)).exists(), u
    assert not any(u.startswith(("audio/", "og/")) for u in pre)
    # the install guide is precached so that it opens offline
    assert {"guide/", "guide/guide.css"} <= set(pre)
    assert '"neptic-fathers-shell-"' in sw and '"neptic-fathers-data-"' in sw and '"neptic-fathers-audio-v1"' in sw
    assert "SKIP_WAITING" in sw
    # activate deletes only stale shell/data caches, never the audio cache
    assert re.search(r"OWNED = /\^neptic-fathers-\(shell\|data\)-/", sw)
    for f in ("sw.js", "sw-core.js"):
        assert subprocess.run(["node", "--check", str(out / f)]).returncode == 0
    names = set(re.findall(r'"(neptic-fathers[-:][a-z0-9-]*)', sw))
    assert all(n.startswith("neptic-fathers-") for n in names)


def test_sw_core_exposes_day_for(site):
    out, _ = site
    script = ("globalThis.self = globalThis; require(%s); console.log(typeof self.NFCore.dayFor)"
              % json.dumps(str(out / "sw-core.js")))
    r = subprocess.run(["node", "-e", script], capture_output=True, text=True)
    assert r.stdout.strip() == "function", r.stderr


def test_web_manifest(site):
    out, _ = site
    m = json.loads((out / "manifest.webmanifest").read_text())
    assert m["id"] == "/neptic-fathers/" and m["start_url"] == "./" and m["scope"] == "./"
    assert m["display"] == "standalone" and m["name"] == "The Neptic Fathers" and m["short_name"] == "Neptic Fathers"
    assert [s["url"] for s in m["shortcuts"]] == ["./today/", "./journal/"]
    for i in m["icons"]:
        if (out / "icons").exists():
            assert (out / i["src"]).exists()


def test_data_is_display_only(site):
    out, info = site
    man = json.loads((out / "data" / "manifest.json").read_text())
    assert set(man) >= {"version", "content_hash", "withdrawn", "files"}
    assert [w["id"] for w in man["withdrawn"]] == ["fx-hom-003-01"]
    assert all(set(w) == {"id", "kind", "date"} for w in man["withdrawn"])
    content = json.loads((out / "data" / man["files"]["content"]).read_text())
    assert re.fullmatch(r"content\.[0-9a-f]{8}\.json", man["files"]["content"])
    for s in content["sayings"]:
        assert not set(s) & {"scores", "review", "teaching", "senses"}
        assert "ocr_corrections" not in s["excerpt"]
        assert isinstance(s["words"], int)
    assert all(s["id"] != "fx-hom-003-01" for s in content["sayings"])
    for d in content["days"]:
        assert "coherence" not in d and "review" not in d
        assert d["meditation"]["scripture"][0]["display_ref"] == "Ps 50:17 (51:17 Hebrew)"
        assert d["own_words"] > 0 and d["copyrighted_words"] >= 0
    assert "pronunciations" in content and "schedule_state" in content
    for w in content["works"]:
        assert "id_pattern" not in w
    search = json.loads((out / "data" / man["files"]["search"]).read_text())
    assert search


def test_tombstone_has_no_text(site):
    out, _ = site
    t = (out / "s" / "fx-hom-003-01" / "index.html").read_text()
    assert 'content="noindex"' in t and "Fixture saying" not in t


def test_budgets_measured(site):
    out, info = site
    rep = info["budgets"]
    assert rep["shell_gz"] <= 150 * 1024 and rep["fonts"] <= 150 * 1024
    assert rep["data_gz"] <= rep["data_budget"]
    assert build_site.main(["--budgets-only", "--out", str(out)]) == 0


@pytest.mark.parametrize("src,expect_kept,expect_gone", [
    ("const a = 'x // not a comment'; // gone\n", ["'x // not a comment'"], ["gone"]),
    ("const r = /\\/\\*not*\\//g; /* gone */ const b = 1;\n", ["/\\/\\*not*\\//g"], ["gone"]),
    ("const t = `a ${b /* gone */} // kept`;\n", ["// kept`"], ["gone"]),
    ("x = a / b; // gone\ny = c / d;\n", ["a / b", "c / d"], ["gone"]),
    ("return /ab+c/.test(s); // gone\n", ["/ab+c/.test"], ["gone"]),
])
def test_strip_js_comments(src, expect_kept, expect_gone):
    out = build_site.strip_js_comments(src)
    for k in expect_kept:
        assert k in out
    for g in expect_gone:
        assert g not in out


def test_build_rejects_bad_ids(tmp_path):
    src = tmp_path / "content"
    shutil.copytree(FIX, src)
    p = src / "sayings" / "fx-desert-alpha-001.json"
    rec = json.loads(p.read_text())
    rec["id"] = "fx-desert-alpha-1"
    p.unlink()
    (src / "sayings" / "fx-desert-alpha-1.json").write_text(json.dumps(rec))
    with pytest.raises(build_site.BuildError):
        build_site.build(src, tmp_path / "site", og=False, cards=False, icons=False, quiet=True)
