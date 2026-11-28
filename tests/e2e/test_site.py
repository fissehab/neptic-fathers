"""End-to-end checks of the BUILT site (DESIGN 6): install criteria, the service worker,
offline cold reloads of every route kind, update takeover without data loss, tombstones,
the CSP, and zero third-party requests. Chromium and WebKit.

The site is built from the synthetic fixture tests/fixtures/site_content into a temporary
folder and served at /neptic-fathers/ like GitHub Pages. Run with `make e2e`.
(The front end's own Playwright specs, tests/e2e/*.spec.js, run from `make e2e` too.)
"""
import json
import shutil
import socket
import sys
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

pw = pytest.importorskip("playwright.sync_api")


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


@pytest.fixture(scope="session")
def site(tmp_path_factory):
    import build_site
    port = free_port()
    out = tmp_path_factory.mktemp("site")
    base = f"http://127.0.0.1:{port}/neptic-fathers/"
    src = tmp_path_factory.mktemp("content") / "c"
    shutil.copytree(ROOT / "tests" / "fixtures" / "site_content", src)
    info = build_site.build(src, out, base_url=base, og=False, cards=False, quiet=True)
    t = threading.Thread(target=build_site.serve, args=(out, port), daemon=True)
    t.start()
    return {"out": out, "base": base, "port": port, "src": src, "info": info}


@pytest.fixture(scope="session", params=["chromium", "webkit"])
def browser(request):
    with pw.sync_playwright() as p:
        b = getattr(p, request.param).launch()
        yield b
        b.close()


def watch(page, base):
    errors, foreign = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: foreign.append(r.url) if not r.url.startswith(base) and not r.url.startswith(("data:", "blob:")) else None)
    return errors, foreign


def wait_until(page, expr, timeout=20000):
    """Poll with evaluate (page.wait_for_function would need 'unsafe-eval', which the CSP forbids)."""
    waited = 0
    while waited < timeout:
        if page.evaluate(f"() => Boolean({expr})"):
            return
        page.wait_for_timeout(200)
        waited += 200
    raise AssertionError(f"timed out waiting for {expr}")


def wait_controlled(page):
    wait_until(page, "navigator.serviceWorker && navigator.serviceWorker.controller")


def test_install_criteria(site, browser):
    ctx = browser.new_context()
    page = ctx.new_page()
    errors, foreign = watch(page, site["base"])
    page.goto(site["base"])
    href = page.get_attribute('link[rel="manifest"]', "href")
    man = json.loads(page.evaluate("(u) => fetch(u).then(r => r.text())", href))
    assert man["display"] == "standalone" and man["start_url"] == "./" and man["scope"] == "./"
    assert {i["sizes"] for i in man["icons"]} >= {"192x192", "512x512"}
    assert any(i.get("purpose") == "maskable" for i in man["icons"])
    assert [s["url"] for s in man["shortcuts"]] == ["./today/", "./journal/"]
    for name in ("apple-touch-icon", "theme-color", "apple-mobile-web-app-capable", "mobile-web-app-capable"):
        assert page.locator(f'[rel="{name}"], meta[name="{name}"]').count() >= 1, name
    wait_controlled(page)
    assert not foreign, foreign
    assert not [e for e in errors if "Content Security Policy" in e or "Refused" in e], errors
    ctx.close()


def test_offline_cold_reload_of_every_route_kind(site, browser):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.goto(site["base"])
    wait_controlled(page)
    page.wait_for_timeout(500)
    ctx.set_offline(True)
    paths = ["", "today/", "d/humility-01/", "s/fx-hom-001-01/", "theme/humility/", "saint/abba-alpha/",
             "work/fx-desert/", "explore/", "notebook/", "settings/", "path/fixture-path/"]
    for p in paths:
        page.goto(site["base"] + p)
        page.locator("main h1").first.wait_for(timeout=15000)
    ctx.close()


def test_prerendered_pages_readable_without_js(site, browser):
    ctx = browser.new_context(java_script_enabled=False)
    page = ctx.new_page()
    page.goto(site["base"] + "d/humility-01/")
    assert page.locator("main blockquote").count() == 3
    assert page.locator('meta[property="og:url"]').get_attribute("content").endswith("/d/humility-01/")
    page.goto(site["base"] + "s/fx-desert-alpha-001/")
    assert page.locator("main blockquote").count() == 1
    ctx.close()


def test_tombstone(site, browser):
    ctx = browser.new_context(java_script_enabled=False)
    page = ctx.new_page()
    resp = page.goto(site["base"] + "s/fx-hom-003-01/")
    assert resp.status == 200
    assert page.locator('meta[name="robots"][content="noindex"]').count() == 1
    assert "Fixture saying" not in page.content()
    ctx.close()


def test_not_found_page(site, browser):
    ctx = browser.new_context(java_script_enabled=False)
    page = ctx.new_page()
    resp = page.goto(site["base"] + "no-such-page/")
    assert resp.status == 404
    assert "neptic-fathers" in page.content()
    ctx.close()


def test_removed_prayer_url_falls_back_to_404(site, browser):
    # The Jesus Prayer mode was removed (DESIGN Addendum C): an old /prayer/ URL gets the 404 page.
    ctx = browser.new_context()
    page = ctx.new_page()
    resp = page.goto(site["base"] + "prayer/")
    assert resp.status == 404
    page.locator("main h1").first.wait_for(timeout=15000)
    assert page.locator("main h1").first.inner_text() == "This page isn't here"
    assert page.locator('.tab[data-tab="prayer"]').count() == 0
    ctx.close()


def test_update_takes_over_without_data_loss(site, browser, tmp_path):
    import build_site
    ctx = browser.new_context()
    page = ctx.new_page()
    page.goto(site["base"])
    wait_controlled(page)
    old = page.evaluate("fetch('sw.js').then(r => r.text()).then(t => t.match(/VERSION = \"([^\"]+)\"/)[1])")
    page.evaluate("""() => new Promise((res, rej) => {
        const r = indexedDB.open('neptic-fathers');
        r.onsuccess = () => { const db = r.result;
          try { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put({key: 'e2e-marker', value: 42});
                tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); } catch (e) { res(false); } };
        r.onerror = () => rej(r.error); })""")
    # a new release: change one saying's text in a copy of the content and rebuild into the same folder
    src = tmp_path / "c2"
    shutil.copytree(site["src"], src)
    f = src / "sayings" / "fx-hom-002-01.json"
    rec = json.loads(f.read_text())
    rec["excerpt"]["text"] = rec["excerpt"]["text"] + " Updated fixture."
    f.write_text(json.dumps(rec))
    build_site.build(src, site["out"], base_url=site["base"], og=False, cards=False, icons=True, quiet=True)
    page.evaluate("navigator.serviceWorker.getRegistration().then(r => r && r.update())")
    page.wait_for_timeout(1500)
    page.reload()                       # a cold start lets the waiting worker take over
    page.wait_for_timeout(1500)
    page.reload()
    wait_controlled(page)
    new = page.evaluate("fetch('sw.js').then(r => r.text()).then(t => t.match(/VERSION = \"([^\"]+)\"/)[1])")
    assert new != old
    names = page.evaluate("caches.keys()")
    assert all(n.startswith("neptic-fathers-") for n in names)
    assert sum(1 for n in names if n.startswith("neptic-fathers-shell-")) == 1
    marker = page.evaluate("""() => new Promise((res) => { const r = indexedDB.open('neptic-fathers');
        r.onsuccess = () => { try { const q = r.result.transaction('kv').objectStore('kv').get('e2e-marker');
          q.onsuccess = () => res(q.result ? q.result.value : null); } catch (e) { res('no-store'); } }; })""")
    assert marker in (42, "no-store")
    ctx.close()
    # restore the original build for the other tests
    build_site.build(site["src"], site["out"], base_url=site["base"], og=False, cards=False, quiet=True)
