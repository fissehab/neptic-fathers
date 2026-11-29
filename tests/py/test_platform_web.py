"""Platform checks of the built fixture site (fix round 1): head order and hints, Open Graph and
Twitter tags on every page, titles and descriptions of the entity pages, noindex on private pages,
sitemap.xml and robots.txt, the web manifest, the service worker's start-up and notification
rules, and the OG image encoding."""
import io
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
PRIVATE = ("journal", "favorites", "history", "settings", "notebook", "today", "search")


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


def pages(out):
    return [p for p in out.rglob("index.html") if "guide" not in p.parts]


def head(p):
    return re.search(r"<head>(.*?)</head>", p.read_text(encoding="utf-8"), re.S).group(1)


def test_csp_is_first_after_charset_on_every_page(site):
    out, _ = site
    for p in pages(out) + [out / "404.html"]:
        lines = [ln for ln in head(p).split("\n") if ln.strip()]
        assert lines[0].startswith("<meta charset"), p
        assert lines[1].startswith('<meta http-equiv="Content-Security-Policy"'), p
        assert head(p).count("Content-Security-Policy") == 1, p


def test_every_page_has_open_graph_and_twitter_tags(site):
    out, _ = site
    for p in pages(out):
        h = head(p)
        for tag in ('property="og:title"', 'property="og:description"', 'property="og:url"',
                    'property="og:site_name"', 'name="twitter:card"', 'name="twitter:title"'):
            assert tag in h, (p, tag)
        url = re.search(r'property="og:url" content="([^"]+)"', h).group(1)
        canonical = re.search(r'<link rel="canonical" href="([^"]+)"', h).group(1)
        assert url == canonical, p


def test_entity_pages_have_their_own_title_and_description(site):
    out, _ = site
    default = re.search(r'name="description" content="([^"]*)"', (out / "index.html").read_text()).group(1)
    titles = []
    for kind in ("theme", "saint", "work", "path", "scripture"):
        for p in (out / kind).glob("*/index.html"):
            t = p.read_text(encoding="utf-8")
            title = re.search(r"<title>(.*?)</title>", t).group(1)
            desc = re.search(r'name="description" content="([^"]*)"', t).group(1)
            assert title != "The Neptic Fathers" and title.endswith("— The Neptic Fathers"), p
            assert desc and desc != default and len(desc) <= 161, (p, desc)
            titles.append(title)
    assert titles and len(titles) == len(set(titles))


def test_private_pages_are_noindex_and_public_pages_are_not(site):
    out, _ = site
    for name in PRIVATE:
        assert '<meta name="robots" content="noindex">' in (out / name / "index.html").read_text(), name
    for p in (out / "index.html", out / "explore" / "index.html", out / "about" / "index.html"):
        assert 'name="robots"' not in p.read_text(), p


def test_sitemap_and_robots(site):
    out, _ = site
    xml = (out / "sitemap.xml").read_text()
    locs = re.findall(r"<loc>([^<]+)</loc>", xml)
    assert BASE in locs and len(locs) == len(set(locs))
    assert any("/d/" in u for u in locs) and any("/s/" in u for u in locs) and any("/theme/" in u for u in locs)
    for name in PRIVATE:
        assert f"{BASE}{name}/" not in locs, name
    assert not any("fx-hom-003-01" in u for u in locs)            # withdrawn: tombstone only
    for u in locs:
        rel = u[len(BASE):]
        assert (out / rel / "index.html").exists(), u
    robots = (out / "robots.txt").read_text()
    assert f"Sitemap: {BASE}sitemap.xml" in robots and "Disallow: /neptic-fathers/journal/" in robots


def test_head_hints_name_real_files(site):
    out, _ = site
    h = head(out / "index.html")
    mods = re.findall(r'<link rel="modulepreload" href="([^"]+)">', h)
    assert "js/ui/data.js" in mods and "js/core/schedule.js" in mods and "js/ui/app.js" not in mods
    for m in mods:
        assert (out / m).is_file(), m
    pre = re.findall(r'<link rel="preload" href="(data/[^"]+)" as="fetch" crossorigin>', h)
    man = json.loads((out / "data" / "manifest.json").read_text())
    assert pre == [f"data/{man['files']['content']}"]
    # the hints come after the module script, and share pages carry them too
    assert h.index('src="js/ui/app.js"') < h.index("modulepreload")
    share = next((out / "d").glob("*/index.html"))
    assert "modulepreload" in head(share)


def test_module_graph_skips_lazy_imports(tmp_path):
    (tmp_path / "js" / "ui").mkdir(parents=True)
    (tmp_path / "js" / "ui" / "app.js").write_text('import { a } from "./a.js";\nconst v = () => import("./lazy.js");\n')
    (tmp_path / "js" / "ui" / "a.js").write_text('export * from "../b.js";\nexport const a = 1;\n')
    (tmp_path / "js" / "b.js").write_text("export const b = 2;\n")
    (tmp_path / "js" / "ui" / "lazy.js").write_text("export const c = 3;\n")
    assert build_site.module_graph(tmp_path) == ["js/ui/app.js", "js/ui/a.js", "js/b.js"]


def test_web_manifest_platform_fields(site):
    out, _ = site
    m = json.loads((out / "manifest.webmanifest").read_text())
    index = (ROOT / "app" / "index.html").read_text()
    page_theme = re.search(r'<meta name="theme-color" content="([^"]+)">', index).group(1)
    assert m["theme_color"].lower() == page_theme.lower() == m["background_color"].lower()
    assert m["launch_handler"]["client_mode"][0] == "navigate-existing"
    shots = m.get("screenshots")
    if (out / "icons").exists():
        assert {s["form_factor"] for s in shots} == {"narrow", "wide"}
        for s in shots:
            from PIL import Image
            with Image.open(out / s["src"]) as im:
                assert f"{im.size[0]}x{im.size[1]}" == s["sizes"], s
        from PIL import Image
        with Image.open(out / "icons" / "apple-touch-icon.png") as im:
            assert im.convert("RGBA").getpixel((0, 0))[3] == 255           # full bleed, no transparent corner
            assert im.convert("RGB").getpixel((0, 0)) != (255, 255, 255)   # and no white corner
        with Image.open(out / "icons" / "badge-96.png") as im:
            assert im.size == (96, 96) and im.mode == "RGBA" and im.getpixel((0, 0))[3] == 0


def test_service_worker_start_up_and_notifications(site):
    out, _ = site
    sw = (out / "sw.js").read_text()
    pre = json.loads(re.search(r"const PRECACHE = (\[.*?\]);", sw, re.S).group(1))
    assert "icons/badge-96.png" in pre or not (out / "icons").exists()
    # notifications: an icon and a badge, and only this app's windows
    assert 'icon: "icons/icon-192.png"' in sw and 'badge: "icons/badge-96.png"' in sw
    assert "includeUncontrolled" not in sw and "c.url.startsWith(scope)" in sw
    # start-up: the cached shell and this worker's manifest are answered without waiting on the network
    nav = sw[sw.index('req.mode === "navigate"'):]
    assert nav.index("caches.match(SHELL_PAGE") < nav.index("fetch(req")
    man = sw[sw.index('rel === "data/manifest.json"'):]
    assert man.index("caches.match(req, { cacheName: DATA") < man.index("fetch(req")
    assert "self.registration.update()" in sw


SW_HARNESS = r"""
// A tiny service-worker host: runs sw.js with fake caches, fetch and clients, and checks that
// a navigation is answered from the cache even when the network never answers.
const fs = require("fs");
const listeners = {};
const store = new Map([["./", "SHELL"], ["data/manifest.json", "MANIFEST"]]);
let updates = 0;
const keyOf = (r) => (typeof r === "string" ? r : r.url).replace("https://x.test/neptic-fathers/", "") || "./";
globalThis.self = globalThis;
self.location = new URL("https://x.test/neptic-fathers/sw.js");
self.registration = { scope: "https://x.test/neptic-fathers/", update: () => { updates++; return Promise.resolve(); } };
self.addEventListener = (t, f) => { listeners[t] = f; };
self.importScripts = () => {};
self.clients = { claim: async () => {} };
self.caches = { match: async (r) => (store.has(keyOf(r)) ? { body: store.get(keyOf(r)) } : undefined),
                open: async () => ({ put: async () => {} }), keys: async () => [] };
self.fetch = () => new Promise(() => {});           // the network never answers
eval(fs.readFileSync(process.argv[2], "utf8"));
async function ask(url, mode) {
  let answer; const waits = [];
  listeners.fetch({ request: { url, method: "GET", mode }, respondWith: (p) => { answer = p; }, waitUntil: (p) => waits.push(p) });
  const t = setTimeout(() => { console.log("TIMEOUT"); process.exit(1); }, 1000);
  const res = await answer; clearTimeout(t); return res.body;
}
(async () => {
  const a = await ask("https://x.test/neptic-fathers/d/some-day/", "navigate");
  const b = await ask("https://x.test/neptic-fathers/data/manifest.json", "cors");
  console.log(JSON.stringify({ a, b, updates }));
})();
"""


def test_service_worker_never_waits_on_a_hung_network(site, tmp_path):
    out, _ = site
    h = tmp_path / "harness.cjs"
    h.write_text(SW_HARNESS)
    r = subprocess.run(["node", str(h), str(out / "sw.js")], capture_output=True, text=True, timeout=30)
    assert r.returncode == 0, r.stdout + r.stderr
    res = json.loads(r.stdout.strip().splitlines()[-1])
    assert res["a"] == "SHELL" and res["b"] == "MANIFEST"
    assert res["updates"] == 1                     # revalidated in the background, throttled


def test_og_images_are_palette_pngs_under_300_kb():
    pytest.importorskip("PIL")
    from PIL import Image, ImageDraw
    import og_images
    img = Image.new("RGBA", (1200, 630), (248, 244, 236, 255))
    d = ImageDraw.Draw(img)
    for y in range(40, 600, 30):
        d.text((60, y), "Synthetic fixture line for the encoder test " * 3, fill=(40, 30, 25, 255))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    small = og_images._shrink_png(buf.getvalue())
    assert og_images._png_size(small) == (1200, 630)
    with Image.open(io.BytesIO(small)) as im:
        assert im.mode == "P"
    assert len(small) < len(buf.getvalue()) and len(small) < og_images.MAX_OG_BYTES


def test_reminder_copy_is_honest():
    src = (ROOT / "app" / "js" / "ui" / "reminder.js").read_text()
    assert "once a day after" not in src
    assert "never at an exact time" in src and "not available on iPhone" in src


def test_crisis_terms_reach_the_compiled_data(tmp_path):
    src_dir = tmp_path / "c"
    shutil.copytree(FIX, src_dir)
    doc = json.loads((src_dir / "themes.json").read_text())
    doc = doc if isinstance(doc, dict) else {"themes": doc}
    theme = doc["themes"][0]["id"]
    doc.update(crisis_terms=["want to die", "suicide"], crisis_theme=theme)
    (src_dir / "themes.json").write_text(json.dumps(doc))
    content, problems = build_site.compile_content(build_site.load_source(src_dir), version="t")
    assert not problems, problems
    assert content["crisis_terms"] == ["want to die", "suicide"] and content["crisis_theme"] == theme
    doc["crisis_theme"] = "no-such-theme"
    (src_dir / "themes.json").write_text(json.dumps(doc))
    _, problems = build_site.compile_content(build_site.load_source(src_dir), version="t")
    assert any("crisis_theme" in p for p in problems)


def test_ladder_page_note_names_the_digital_copy(tmp_path):
    src = build_site.load_source(FIX)
    src["works"] = list(src["works"]) + [{"id": "ladder-x", "title": "A Synthetic Ladder", "translation": "tr-ladder",
                                          "scheme": "pdf-edition", "citation": "Step {step}.{paragraph} · PDF p. {page}"}]
    src["translations"] = list(src["translations"]) + [{"id": "tr-ladder", "title": "A Synthetic Ladder", "year": "1959"}]
    content, _ = build_site.compile_content(src, version="t")
    note = next(t for t in content["translations"] if t["id"] == "tr-ladder")["page_note"]
    assert "step and paragraph" in note and "PDF p." in note and "1959 printed edition" in note
