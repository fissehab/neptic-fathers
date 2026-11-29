"""Browser tests for the share sheet (app/js/ui/share.js) in Playwright Chromium.

Checks the tap-safe native share, each fallback, image delivery and the
theme card (offered only when it fits), with navigator.share / canShare / clipboard stubbed.
Synthetic content only. Skips when Chromium is unavailable.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "app"
ORIGIN = "https://nf-test.invalid"
FIXTURE = json.loads((ROOT / "tests" / "fixtures" / "sharing_fixture.json").read_text(encoding="utf-8"))

HARNESS = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="{ORIGIN}/"></head>
<body><div data-live aria-live="polite"></div>
<script type="module">
import * as share from "./js/ui/share.js";
window.share = share;
window.nfReady = true;
</script></body></html>"""

# Installed before any page script: records share calls and whether each one
# happened synchronously inside the click dispatch (the tap-safety rule).
STUBS = """
(opts) => {
  window.__calls = [];
  window.__downloads = [];
  window.__clip = [];
  window.__inClick = false;
  // Set before any handler (window, capture) and cleared after all of them
  // (window, bubble): a share made after an await sees false.
  window.addEventListener("click", () => { window.__inClick = true; }, true);
  window.addEventListener("click", () => { window.__inClick = false; }, false);
  if (opts.share) {
    navigator.share = (data) => {
      window.__calls.push({
        sync: window.__inClick,
        title: data.title || null, text: data.text || null, url: data.url || null,
        files: (data.files || []).map((f) => ({ name: f.name, type: f.type, size: f.size })),
      });
      return opts.abort ? Promise.reject(new DOMException("cancelled", "AbortError")) : Promise.resolve();
    };
  } else {
    delete Navigator.prototype.share;
  }
  navigator.canShare = opts.canShareFiles ? (d) => !!(d && d.files) : () => false;
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: (t) => { window.__clip.push(t); return Promise.resolve(); } }, configurable: true,
  });
  HTMLAnchorElement.prototype.click = function () { window.__downloads.push(this.download); };
}
"""


def _chromium_ok() -> bool:
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            p.chromium.launch().close()
        return True
    except Exception:
        return False


pytestmark = pytest.mark.skipif(not _chromium_ok(), reason="Playwright Chromium not available")


@pytest.fixture(scope="module")
def browser():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        yield b
        b.close()


def _serve(route, request):
    path = request.url[len(ORIGIN):].split("?")[0].lstrip("/")
    if path == "harness.html":
        route.fulfill(status=200, body=HARNESS, headers={"content-type": "text/html"})
        return
    target = (APP / path).resolve()
    if APP.resolve() not in target.parents or not target.is_file():
        route.fulfill(status=404, body="")
        return
    ctype = {"js": "text/javascript", "woff2": "font/woff2"}.get(target.suffix.lstrip("."), "application/octet-stream")
    route.fulfill(status=200, body=target.read_bytes(), headers={"content-type": ctype})


def open_page(browser, **opts):
    page = browser.new_page()
    page.route(f"{ORIGIN}/**", _serve)
    page.add_init_script(f"({STUBS})({json.dumps(opts)})")
    page.goto(f"{ORIGIN}/harness.html")
    page.wait_for_function("window.nfReady === true")
    page.evaluate("(fx) => window.share.configure(fx)", FIXTURE)
    return page


def open_sheet(page, kind, item_id):
    page.evaluate("([k, id]) => { window.__sheet = window.share.open({ kind: k, id }); }", [kind, item_id])
    page.wait_for_selector("dialog.nf-share-sheet[open]")


def test_native_share_is_synchronous_and_complete(browser):
    page = open_page(browser, share=True)
    open_sheet(page, "saying", "test-abba-001")
    page.click("[data-action=share]")
    calls = page.evaluate("window.__calls")
    assert len(calls) == 1
    call = calls[0]
    assert call["sync"] is True, "navigator.share must run inside the tap handler"
    url = "https://fissehab.github.io/neptic-fathers/s/test-abba-001/"
    assert call["url"] == url and url not in call["text"], "the link travels as url only, never twice"
    for piece in ("Synthetic words for a test.", "Abba Testfather", "Synthetic Sayings 1", "p. 10",
                  "tr. Translator", "The Neptic Fathers"):
        assert piece in call["text"], piece
    page.close()


def test_abort_is_ignored_silently(browser):
    page = open_page(browser, share=True, abort=True)
    open_sheet(page, "saying", "test-abba-001")
    page.click("[data-action=share]")
    page.wait_for_timeout(100)
    assert "did not complete" not in page.inner_text("[data-live]")
    page.close()


def test_fallbacks_without_web_share(browser):
    page = open_page(browser, share=False)
    open_sheet(page, "day", "testing-01")
    assert page.locator("[data-action=share]").count() == 0
    page.click("[data-action=copy-link]")
    page.click("[data-action=copy-text]")
    page.wait_for_function("window.__clip.length === 2")
    link, text = page.evaluate("window.__clip")
    assert link == "https://fissehab.github.io/neptic-fathers/d/testing-01/"
    assert text.startswith("Testing: A Synthetic Day") and link in text
    assert "MEDITATION-MARKER" not in text and "CONTEXT-MARKER" not in text
    fb = page.get_attribute("a.nf-share-action", "href")
    assert fb == "https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Ffissehab.github.io%2Fneptic-fathers%2Fd%2Ftesting-01%2F"
    # The confirmation shows inside the sheet (the page toast is behind the modal).
    page.wait_for_function("document.querySelector('dialog.nf-share-sheet .nf-share-note[aria-live]').textContent.includes('copied')")
    assert page.locator("[data-action=copy-text]").inner_text() == "Copied ✓"
    assert page.inner_text("a.nf-share-action") == "Facebook (opens a new tab)"
    page.close()


def test_image_shared_as_file_when_can_share(browser):
    page = open_page(browser, share=True, canShareFiles=True)
    open_sheet(page, "saying", "test-abba-001")
    page.evaluate("window.__sheet.ready")
    page.wait_for_selector("[data-action=image-square]:not([disabled])")
    page.click("[data-action=image-square]")
    calls = page.evaluate("window.__calls")
    assert calls[-1]["sync"] is True
    assert calls[-1]["files"][0]["name"] == "neptic-fathers-test-abba-001-square.png"
    assert calls[-1]["files"][0]["type"] == "image/png" and calls[-1]["files"][0]["size"] > 1000
    page.close()


def test_image_downloads_when_files_cannot_be_shared(browser):
    page = open_page(browser, share=True, canShareFiles=False)
    open_sheet(page, "saying", "test-abba-001")
    page.evaluate("window.__sheet.ready")
    page.click("[data-action=image-square]")
    assert page.evaluate("window.__downloads") == ["neptic-fathers-test-abba-001-square.png"]
    # One image button only (the square card when it fits), labelled plainly.
    assert page.locator("[data-action^=image-]").count() == 1
    assert page.inner_text("[data-action=image-square]") == "Save as image"
    page.close()


def test_long_saying_offers_no_square_card(browser):
    page = open_page(browser, share=True)
    open_sheet(page, "saying", "test-abba-002")
    page.evaluate("window.__sheet.ready")
    assert page.locator("[data-action=image-square]").count() == 0
    # Too long for the square card: the tall card is offered instead, as the one image button.
    if page.locator("[data-action=image-portrait]").count():
        assert page.inner_text("[data-action=image-portrait]") == "Save as image"
    page.close()


def test_facebook_only_without_a_share_sheet(browser):
    page = open_page(browser, share=True)
    open_sheet(page, "saying", "test-abba-001")
    assert page.locator("a.nf-share-action").count() == 0
    page.close()


def test_theme_card_offered_only_when_it_fits(browser):
    page = open_page(browser, share=True, canShareFiles=True)
    open_sheet(page, "day", "testing-01")
    page.evaluate("window.__sheet.ready")
    page.click("[data-action=image-theme]")
    assert page.evaluate("window.__calls")[-1]["files"][0]["name"] == "neptic-fathers-testing-01-theme.png"
    page.evaluate("window.__sheet.close()")
    open_sheet(page, "day", "fixtures-01")
    assert page.locator("[data-action=image-theme]").count() == 0, "no dead, disabled button"
    assert page.locator("dialog.nf-share-sheet [disabled]").count() == 0
    page.close()
