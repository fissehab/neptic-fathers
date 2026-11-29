#!/usr/bin/env python3
"""Screenshots of the live app for the install guide (work/guide/shots/*.png).

    .venv/bin/python tools/guide/shots.py [--base URL] [--day DAY_ID]

Phone 390 wide @2x (WebKit for the iPhone pages, Chromium for Android), tablets landscape @1.5x
and desktop 1280 wide @1.5x (Chromium). Each viewport is the part of a 390x844 phone (or a 1180x820
iPad, or a 1280x800 window) that the page gets inside the browser's bars, or once installed. The first-run note is closed first,
so the screens show the reading itself.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "work" / "guide" / "shots"
BASE = "https://fissehab.github.io/neptic-fathers/"
IOS_UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 "
          "(KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")
IPAD_UA = ("Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 "
           "(KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")
ANDROID_UA = ("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) "
              "Chrome/131.0.0.0 Mobile Safari/537.36")


def settle(page, url: str) -> None:
    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(1200)
    close = page.locator("button[aria-label='Close the introduction'], button[aria-label='Close the install tip']")
    for i in range(close.count()):
        try:
            close.nth(i).click(timeout=1500)
        except Exception:
            pass
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(700)
    # a toast that came with this load (e.g. "Ready to read offline") is shot on purpose only in toast_shot()
    page.evaluate("() => { const t = document.getElementById('toast'); if (t) t.classList.remove('show'); }")
    page.wait_for_timeout(350)


def toast_shot(page, url: str, path: Path) -> bool:
    """A fresh visit to a page other than Today: once the service worker is ready the app shows
    "Ready to read offline" (Today would show the first-run note instead)."""
    page.goto(url, wait_until="networkidle")
    try:
        page.wait_for_selector("#toast.show", timeout=15000)
    except Exception:
        return False
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(500)
    page.screenshot(path=str(path))
    return "offline" in (page.locator("#toast").inner_text() or "")


def scroll_to(page, selector: str, offset: int = 16) -> None:
    page.evaluate("""([sel, off]) => { const el = document.querySelector(sel);
        if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - off); }""", [selector, offset])
    page.wait_for_timeout(500)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=BASE)
    ap.add_argument("--day", default="humility-03")
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    b = a.base
    with sync_playwright() as p:
        wk = p.webkit.launch()
        def ctx(browser, w, h, dsf, ua=None, mobile=True):
            kw = dict(viewport={"width": w, "height": h}, device_scale_factor=dsf)
            if mobile:
                kw.update(is_mobile=True, has_touch=True)
            if ua:
                kw["user_agent"] = ua
            return browser.new_context(**kw)
        # iPhone (WebKit): in Safari (the viewport between Safari's bars) and installed (below the status bar)
        c = ctx(wk, 390, 664, 2, IOS_UA)
        pg = c.new_page()
        settle(pg, b)
        pg.screenshot(path=str(OUT / "iphone_safari.png"))
        c.close()
        c = ctx(wk, 390, 790, 2, IOS_UA)
        pg = c.new_page()
        if not toast_shot(pg, b + "explore/", OUT / "iphone_toast.png"):
            print("warning: no 'Ready to read offline' toast in WebKit", file=sys.stderr)
        settle(pg, b)
        pg.screenshot(path=str(OUT / "iphone_app.png"))
        settle(pg, b + "settings/")
        scroll_to(pg, "h2.section-title", 60)
        pg.wait_for_timeout(1000)
        pg.screenshot(path=str(OUT / "iphone_settings_data.png"))
        settle(pg, b + "explore/")
        pg.screenshot(path=str(OUT / "iphone_explore.png"))
        settle(pg, b + f"d/{a.day}/")
        pg.screenshot(path=str(OUT / "iphone_day.png"))
        scroll_to(pg, "#meditation-h", 60)
        pg.wait_for_timeout(1200)
        pg.screenshot(path=str(OUT / "iphone_day_meditation.png"))
        c.close()
        # iPad, landscape (WebKit): in Safari, below its top bar
        c = ctx(wk, 1180, 746, 1.5, IPAD_UA)
        pg = c.new_page()
        settle(pg, b)
        pg.screenshot(path=str(OUT / "tablet_safari.png"))
        c.close()
        wk.close()

        cr = p.chromium.launch()
        # Android phone (Chromium): in Chrome (below the address bar) and installed
        c = ctx(cr, 390, 732, 2, ANDROID_UA)
        pg = c.new_page()
        settle(pg, b)
        pg.screenshot(path=str(OUT / "android_chrome.png"))
        c.close()
        c = ctx(cr, 390, 800, 2, ANDROID_UA)
        pg = c.new_page()
        if not toast_shot(pg, b + "explore/", OUT / "android_toast.png"):
            print("warning: no 'Ready to read offline' toast in Chromium", file=sys.stderr)
        settle(pg, b + "explore/")
        pg.screenshot(path=str(OUT / "android_explore.png"))
        c.close()
        # Android tablet, landscape (Chromium), below Chrome's bars
        c = ctx(cr, 1280, 728, 1.5, ANDROID_UA.replace(" Mobile", ""))
        pg = c.new_page()
        settle(pg, b)
        pg.screenshot(path=str(OUT / "atablet_chrome.png"))
        c.close()
        # Desktop (Chromium): in a browser window (below its toolbars) and as an app window
        c = ctx(cr, 1280, 714, 1.5, mobile=False)
        pg = c.new_page()
        settle(pg, b)
        pg.screenshot(path=str(OUT / "desktop_browser.png"))
        c.close()
        c = ctx(cr, 1280, 768, 1.5, mobile=False)
        pg = c.new_page()
        settle(pg, b)
        pg.screenshot(path=str(OUT / "desktop_app.png"))
        settle(pg, b + f"d/{a.day}/")
        pg.screenshot(path=str(OUT / "desktop_day.png"))
        settle(pg, b + "explore/")
        pg.screenshot(path=str(OUT / "desktop_explore.png"))
        c.close()
        cr.close()
    for f in sorted(OUT.glob("*.png")):
        print(f.relative_to(ROOT), f.stat().st_size)


if __name__ == "__main__":
    main()
