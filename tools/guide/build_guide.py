#!/usr/bin/env python3
"""Build the install guide: an HTML deck of 1920x1080 slides, shot to PNG and printed to PDF, a
PowerPoint of the slide images, and the guide page (guide/index.html) with its QR code.

    .venv/bin/python tools/guide/build_guide.py            # deck, PNGs, PDF, PPTX, guide/index.html
    .venv/bin/python tools/guide/build_guide.py --shots    # first retake the screenshots of the live app

Inputs: work/guide/shots/*.png (tools/guide/shots.py), app/fonts, site/icons (make site).
Work files: work/guide/deck/ (the deck), work/guide/slides/slide-NN.png.
Outputs: guide/Neptic-Fathers-Install-Guide.pdf, guide/Neptic-Fathers-Install-Guide.pptx, guide/index.html.
"""
from __future__ import annotations

import argparse
import html
import io
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
WORK = ROOT / "work" / "guide"
DECK = WORK / "deck"
SLIDES = WORK / "slides"
SHOTS = WORK / "shots"
GUIDE = ROOT / "guide"
PDF = GUIDE / "Neptic-Fathers-Install-Guide.pdf"
PPTX = GUIDE / "Neptic-Fathers-Install-Guide.pptx"
URL = "https://fissehab.github.io/neptic-fathers/"
SHORT = "fissehab.github.io/neptic-fathers"
ILL = "Illustration: your screen may look slightly different."
MAX_BYTES = 5 * 1024 * 1024

# =========================================================================== QR code


def qr_matrix(data: str) -> list[list[bool]]:
    import qrcode
    q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=0)
    q.add_data(data)
    q.make(fit=True)
    return q.get_matrix()


def qr_svg(data: str, size: int | None, fg: str = "#1B2140", bg: str = "#FFFFFF", quiet: int = 3,
           label: str = "QR code") -> str:
    """An SVG QR code made of one path (no style attributes, so it passes a strict CSP)."""
    m = qr_matrix(data)
    n = len(m) + 2 * quiet
    d = []
    for y, row in enumerate(m):
        x = 0
        while x < len(row):
            if row[x]:
                s = x
                while x < len(row) and row[x]:
                    x += 1
                d.append(f"M{s + quiet} {y + quiet}h{x - s}v1h{s - x}z")
            else:
                x += 1
    dims = f' width="{size}" height="{size}"' if size else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}"{dims} role="img" aria-label="{label}" '
            f'shape-rendering="crispEdges"><rect width="{n}" height="{n}" fill="{bg}"/>'
            f'<path fill="{fg}" d="{"".join(d)}"/></svg>')


# =========================================================================== small parts

ICON = {
    "window": '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9h18M6 6.8h.01M8.5 6.8h.01"/>',
    "phone": '<rect x="6.5" y="2.5" width="11" height="19" rx="2.4"/><path d="M10.5 18.5h3"/>',
    "offline": '<path d="M4 6.5c2.6-1 5.4-.8 8 .9 2.6-1.7 5.4-1.9 8-.9v12c-2.6-1-5.4-.8-8 .9-2.6-1.7-5.4-1.9-8-.9z"/><path d="M12 7.4v12"/>',
    "shield": '<path d="M12 3l7 2.8v5.4c0 4.6-3 8.1-7 9.8-4-1.7-7-5.2-7-9.8V5.8z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
    "refresh": '<path d="M20 11a8 8 0 0 0-14.6-4.5M4 13a8 8 0 0 0 14.6 4.5"/><path d="M5 3v4h4M19 21v-4h-4"/>',
    "lock": '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    "trash": '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
    "export": '<path d="M12 15V3M7.5 7.5L12 3l4.5 4.5M5 13v6.5h14V13"/>',
    "laptop": '<rect x="4.5" y="5" width="15" height="10.5" rx="1.4"/><path d="M2.5 19h19"/>',
    "terminal": '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M7 10l3 2.5L7 15M12.5 15.5H17"/>',
    "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 3 2.6 15 0 18M12 3c-2.6 3-2.6 15 0 18"/>',
    "nobrowser": '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    "tablet": '<rect x="4" y="3" width="16" height="18" rx="2.2"/><path d="M11 18h2"/>',
    "question": '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9v.6M12 17h.01"/>',
    "bell": '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5h4"/>',
    "key": '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2 2"/>',
    "move": '<rect x="3" y="6" width="8" height="12" rx="1.6"/><rect x="13" y="6" width="8" height="12" rx="1.6"/><path d="M9 12h6M13.5 10.5L15 12l-1.5 1.5"/>',
    "wifi": '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.3a9.5 9.5 0 0 1 13 0M8.6 15.6a5 5 0 0 1 6.8 0M12 19h.01"/>',
    "private": '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><path d="M4 4l16 16"/>',
    "check": '<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.6L16 9.5"/>',
}


def ico(name: str) -> str:
    return f'<span class="ico"><svg viewBox="0 0 24 24">{ICON[name]}</svg></span>'


SVG = {  # device-UI glyphs (stroke icons, 24 box)
    "share": '<path d="M8 9.5H6.2v11h11.6v-11H16"/><path d="M12 15V3.2M8.4 6.6L12 3l3.6 3.6"/>',
    "back": '<path d="M15 5l-7 7 7 7"/>', "fwd": '<path d="M9 5l7 7-7 7"/>',
    "book": '<path d="M3.5 6c2.8-1 5.6-.8 8.5.9 2.9-1.7 5.7-1.9 8.5-.9v12c-2.8-1-5.6-.8-8.5.9-2.9-1.7-5.7-1.9-8.5-.9z"/><path d="M12 7v12"/>',
    "tabs": '<rect x="4" y="7" width="12" height="12" rx="2"/><path d="M8 4h10a2 2 0 0 1 2 2v10"/>',
    "reload": '<path d="M19 12a7 7 0 1 1-2.1-5M19 4v4h-4"/>', "lock": '<rect x="6" y="11" width="12" height="9" rx="1.5"/><path d="M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11"/>',
    "copy": '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
    "glasses": '<circle cx="7" cy="14" r="3.5"/><circle cx="17" cy="14" r="3.5"/><path d="M10.5 14h3M3.5 14l1.8-6M20.5 14l-1.8-6"/>',
    "star": '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
    "search": '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
    "plusbox": '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7M8.5 12h7"/>',
    "pen": '<path d="M4 20l1-4L16 5l3 3L8 19z"/>', "print": '<path d="M7 9V4h10v5M7 17H4.5V9h15v8H17M7 14h10v6H7z"/>',
    "dots": '<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>',
    "dotsh": '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    "home": '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', "tune": '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    "install": '<rect x="3" y="4" width="18" height="12" rx="1.6"/><path d="M8 20h8M12 7v6M9.3 10.5L12 13.2l2.7-2.7"/>',
    "plus": '<path d="M12 5v14M5 12h14"/>', "dl": '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
    "info": '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 8h.01"/>', "arrowr": '<path d="M5 12h14M13 6l6 6-6 6"/>',
    "clock": '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', "dlbox": '<path d="M12 4v10M8 10l4 4 4-4M4 16v4h16v-4"/>',
    "incog": '<path d="M3 11h18M6 11l1.5-5h9L18 11"/><circle cx="7.5" cy="16" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path d="M10 16h4"/>',
    "bookmark": '<path d="M6 3.5h12v17l-6-4-6 4z"/>', "history": '<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4.5l3 1.8"/>',
    "translate": '<path d="M4 6h9M8.5 4v2M6 6c.6 3.4 2.6 6 5.5 7.5M11 6c-.7 3.6-3 6.4-6.5 8M13 20l3.8-9 3.8 9M14.4 17h4.8"/>',
    "desktop": '<rect x="3" y="4" width="18" height="12" rx="1.6"/><path d="M8 20h8M12 16v4"/>',
    "gear": '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
    "apps": '<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><path d="M16.75 13.5v6.5M13.5 16.75H20"/>',
    "sidebar": '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M9 5v14"/>', "x": '<path d="M6 6l12 12M18 6L6 18"/>',
    "person": '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1-3.6 3.8-5.5 7-5.5s6 1.9 7 5.5"/>',
}


def g(name: str) -> str:
    return f'<svg viewBox="0 0 24 24">{SVG[name]}</svg>'


SIGNAL = ('<svg viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx=".6"/><rect x="5" y="5.5" width="3" height="6.5" rx=".6"/>'
          '<rect x="10" y="3" width="3" height="9" rx=".6"/><rect x="15" y="0" width="3" height="12" rx=".6"/></svg>')
WIFI = ('<svg viewBox="0 0 16 12"><path d="M8 11.5l2.4-2.9a3.6 3.6 0 0 0-4.8 0z"/><path d="M3.6 6.3a6.5 6.5 0 0 1 8.8 0l-1.3 1.6a4.5 4.5 0 0 0-6.2 0z"/>'
        '<path d="M1.2 3.5a10 10 0 0 1 13.6 0l-1.3 1.6a8 8 0 0 0-11 0z"/></svg>')
BATT = ('<svg viewBox="0 0 27 12"><rect x=".6" y=".6" width="22.5" height="10.8" rx="3" fill="none" stroke="currentColor" stroke-width="1.1" opacity=".45"/>'
        '<rect x="2.2" y="2.2" width="19.3" height="7.6" rx="1.7"/><path d="M24.6 4v4c.9-.3 1.5-1.1 1.5-2s-.6-1.7-1.5-2z" opacity=".5"/></svg>')
ICON_IMG = "img/icon.png"
PALETTE = ["#5B8DEF", "#F2B544", "#5DBB7A", "#E8705F", "#9B7BE0", "#4FB3C8", "#F08BB0", "#8E9AAF",
           "#F4A259", "#6CC4A1", "#7C9CD4", "#D9A35B", "#B4C7D9", "#C98BB9", "#78B37A", "#E5C15A"]


def esc(s: str) -> str:
    return html.escape(s, quote=True)



def shot(name: str, top: float, extra: str = "") -> str:
    return f'<img class="shot" src="img/{name}.jpg" style="top:{top}em{extra}" alt="">'


def sbar(light=False, time="9:41") -> str:
    return (f'<div class="sbar{" light" if light else ""}"><span class="t">{time}</span>'
            f'<span class="ic">{SIGNAL}{WIFI}{BATT}</span></div>')


def marks(m) -> str:
    """data-marks for a mock-up: [(css selector inside it, number or "" for a ring only, circle position, radius)].
    MARKS_JS draws the gold ring round each element and the numbered circle beside it, from the real layout."""
    if not m:
        return ""
    import json
    rows = [list(x) + [None] * (4 - len(x)) for x in m]
    return f" data-marks='{esc(json.dumps(rows))}'"


def phone(screen: str, w: int = 360, android: bool = False, over: str = "", cls: str = "", m=None) -> str:
    """A phone frame; `m` are its marks (see marks())."""
    cam = '<div class="punch"></div>' if android else '<div class="island"></div>'
    return (f'<div class="phone{" android" if android else ""} {cls}" data-mock{marks(m)} style="--w:{w}px">'
            f'<div class="screen">{cam}{screen}</div>{over}</div>')


def safari_bar(share_ring=False) -> str:
    sh = '<span>' + g("share") + "</span>"
    return ('<div class="saf"><div class="pill"><span class="aa">AA</span>'
            f'<span class="addr">{g("lock")}fissehab.github.io</span>{g("reload")}</div>'
            f'<div class="row"><span>{g("back")}</span><span class="off">{g("fwd")}</span>{sh}'
            f'<span>{g("book")}</span><span>{g("tabs")}</span></div></div><div class="homebar"></div>')


def ios_safari_screen() -> str:
    return sbar() + shot("iphone_safari", 5.4) + safari_bar()


def ios_share_sheet() -> str:
    items1 = [("Copy", "copy"), ("Add to Reading List", "glasses"), ("Add Bookmark", "book"), ("Add to Favorites", "star"),
              ("Find on Page", "search"), ("Add to Home Screen", "plusbox")]
    items2 = [("Markup", "pen"), ("Print", "print")]
    grp1 = "".join(f'<div class="it{" ahs" if t == "Add to Home Screen" else ""}"><span>{t}</span>{g(i)}</div>' for t, i in items1)
    grp2 = "".join(f'<div class="it"><span>{t}</span>{g(i)}</div>' for t, i in items2)
    apps = "".join(f'<div><i style="background:{c}"></i>{t}</div>' for c, t in
                   [("#3b82f6", "AirDrop"), ("#34c759", "Messages"), ("#1e88e5", "Mail"), ("#f6c344", "Notes"), ("#c7c7cc", "More")])
    return (sbar() + shot("iphone_safari", 5.4) + safari_bar() + '<div class="dim"></div>'
            f'<div class="sheet"><div class="hd"><img src="{ICON_IMG}" alt=""><div><div class="nm">The Neptic Fathers</div>'
            f'<div class="sm">fissehab.github.io</div></div><div class="x">✕</div></div>'
            f'<div class="apps">{apps}</div><div class="grp">{grp1}</div><div class="grp">{grp2}</div></div>')


def ios_add_screen() -> str:
    rows = ["qwertyuiop", "asdfghjkl", "zxcvbnm"]
    kb = "".join("<div>" + "".join("<i></i>" for _ in r) + "</div>" for r in rows)
    kb += '<div><i class="g"></i><i class="g"></i><i class="w"></i><i class="g"></i></div>'
    return (sbar() + '<div class="addv"><div class="nav"><span class="c">Cancel</span><span class="ttl">Add to Home Screen</span>'
            '<span class="a">Add</span></div>'
            f'<div class="box"><img src="{ICON_IMG}" alt=""><div class="f"><div class="f1">Neptic Fathers</div>'
            '<div class="f2">fissehab.github.io/neptic-fathers/</div></div></div>'
            '<div class="hint">An icon will be added to your Home Screen so you can quickly access this website.</div>'
            f'<div class="kbd">{kb}</div></div><div class="homebar"></div>')


def home_screen(android=False, highlight=True, names=None) -> str:
    names = names or ["Mail", "Calendar", "Photos", "Camera", "Notes", "Clock", "Weather", "Maps",
                      "Music", "Podcasts", "Books", "Settings"]
    cells = []
    for i, nm in enumerate(names[:11]):
        cells.append(f'<div class="app"><i style="background:{PALETTE[i]}"></i><span>{nm}</span></div>')
    cells.append(f'<div class="app ours"><img src="{ICON_IMG}" alt=""><span>Neptic Fathers</span></div>')
    dock = "".join(f'<i style="background:{c}"></i>' for c in ["#34c759", "#3b82f6", "#f2994a", "#e85d75"])
    bottom = f'<div class="dock">{dock}</div>' if not android else '<div class="search-pill"></div>'
    cls = "and" if android else "ios"
    bar = '<div class="gesture light"></div>' if android else '<div class="homebar light"></div>'
    return f'<div class="home {cls}">{sbar(light=True)}<div class="grid4">{"".join(cells)}</div>{bottom}</div>{bar}'


def android_chrome_screen(menu=False, dialog=False) -> str:
    s = (sbar() + f'<div class="cbar"><span class="home-i">{g("home")}</span><div class="omni">{g("tune")}<span>fissehab.github.io/neptic-fathers</span></div>'
         f'<span class="tabs"><b>1</b></span><span class="dots">{g("dots")}</span></div>' + shot("android_chrome", 10.4)
         + '<div class="gesture"></div>')
    if menu:
        top = "".join(g(x) for x in ["arrowr", "star", "dlbox", "info", "reload"])
        items = [("New tab", "plusbox"), ("New Incognito tab", "incog"), ("History", "history"), ("Downloads", "dlbox"),
                 ("Bookmarks", "star"), ("Share…", "share"), ("Find in page", "search"), ("Translate…", "translate"),
                 ("Install app", "install"), ("Desktop site", "desktop"), ("Settings", "gear")]
        mi = "".join(f'<div class="mi{" inst" if t == "Install app" else ""}">{g(i)}<span>{t}</span></div>' for t, i in items)
        s += f'<div class="amenu"><div class="top">{top}</div>{mi}</div>'
    if dialog:
        s += ('<div class="dim"></div><div class="adlg"><div class="h">Install app</div>'
              f'<div class="r"><img src="{ICON_IMG}" alt=""><div><div class="a">The Neptic Fathers</div><div class="b">fissehab.github.io</div></div></div>'
              '<div class="btns"><span>Cancel</span><span class="p">Install</span></div></div>')
    return s


def ios_app_screen(name="iphone_app", toast=None) -> str:
    t = f'<div class="toast">{toast}</div>' if toast else ""
    return sbar() + shot(name, 5.4) + t + '<div class="homebar"></div>'


# ---- desktop windows (1em = 10 px of a 1280 window)

def chrome_window(w=1100, edge=False, prompt=False, over="", m=None) -> str:
    tab = (f'<div class="ctab"><img src="{ICON_IMG}" alt=""><span>The Neptic Fathers</span><span class="x">✕</span></div>')
    if edge:
        strip = f'<div class="tabstrip edge">{tab}<div class="wctl"><span>—</span><span>▢</span><span>✕</span></div></div>'
        end = (f'<span class="appavail">{g("apps")}</span><span>{g("star")}</span>')
        right = g("dotsh")
    else:
        strip = f'<div class="tabstrip"><div class="lights"><i></i><i></i><i></i></div>{tab}</div>'
        end = f'<span class="insticon">{g("install")}</span><span>{g("star")}</span>'
        right = g("person") + g("dots")
    tb = (f'<div class="tbar{" edge" if edge else ""}">{g("back")}{g("fwd")}{g("reload")}<div class="omni">{g("tune")}'
          f'<span>fissehab.github.io/neptic-fathers</span><div class="end">{end}</div></div>{right}</div>')
    p = ""
    if prompt and not edge:
        p = ('<div class="prompt" style="right:9em;top:9.4em"><div class="h">Install app?</div>'
             f'<div class="r"><img src="{ICON_IMG}" alt=""><div><div class="a">The Neptic Fathers</div><div class="b">fissehab.github.io</div></div></div>'
             '<div class="btns"><span>Cancel</span><span class="p">Install</span></div></div>')
    if prompt and edge:
        p = ('<div class="prompt edge" style="right:12em;top:9.4em"><div class="h">Install The Neptic Fathers app</div>'
             f'<div class="r"><img src="{ICON_IMG}" alt=""><div><div class="a">The Neptic Fathers</div><div class="b">Publisher: fissehab.github.io</div></div></div>'
             '<div class="btns"><span class="p">Install</span><span>Not now</span></div></div>')
    return (f'<div class="win" data-mock{marks(m)} style="--w:{w}px"><div class="clip">{strip}{tb}'
            f'<img class="shot" src="img/desktop_browser.jpg" alt=""></div>{p}{over}</div>')


def safari_mac_window(w=1100, over="", m=None) -> str:
    menu = ("<b>Safari</b><span class='fsel'>File</span><span>Edit</span><span>View</span><span>History</span>"
            "<span>Bookmarks</span><span>Window</span><span>Help</span>")
    items = [("New Window", "⌘N"), ("New Private Window", "⇧⌘N"), ("New Tab", "⌘T"), ("Open File…", "⌘O"),
             ("Open Location…", "⌘L"), None, ("Close Window", "⇧⌘W"), ("Close Tab", "⌘W"), ("Save As…", "⌘S"), None,
             ("Share", "›"), ("Add to Dock…", ""), None, ("Export as PDF…", ""), ("Print…", "⌘P")]
    mi = "".join("<hr>" if it is None else
                 f'<div class="mi{" sel" if it[0].startswith("Add to Dock") else ""}"><span>{it[0]}</span><kbd>{it[1]}</kbd></div>'
                 for it in items)
    return (f'<div class="win" data-mock{marks(m)} style="--w:{w}px"><div class="clip"><div class="macbar">{menu}</div>'
            f'<div class="safbar"><div class="lights"><i></i><i></i><i></i></div>{g("sidebar")}{g("back")}{g("fwd")}'
            f'<div class="pill">fissehab.github.io</div>{g("share")}{g("plus")}{g("tabs")}</div>'
            f'<img class="shot" src="img/desktop_browser.jpg" alt=""></div>'
            f'<div class="fmenu" style="left:9.6em;top:3em">{mi}</div>'
            '<div class="macdlg" style="left:52em;top:22em"><div class="h">Add to Dock</div>'
            f'<div class="r"><img src="{ICON_IMG}" alt=""><div class="fld"><div>The Neptic Fathers</div><small>https://fissehab.github.io/neptic-fathers/</small></div></div>'
            '<div class="btns"><span>Cancel</span><span class="p">Add</span></div></div>'
            f'{over}</div>')


def app_window(w=820, mac=True, img="desktop_app", over="") -> str:
    if mac:
        bar = '<div class="apptitle"><div class="lights"><i></i><i></i><i></i></div><span class="mid">The Neptic Fathers</span><span>⋮</span></div>'
    else:
        bar = (f'<div class="apptitle"><img src="{ICON_IMG}" alt=""><span>The Neptic Fathers</span>'
               '<span class="mid"></span><span>⋯</span><span>&nbsp;&nbsp;—&nbsp;&nbsp;</span><span>▢&nbsp;&nbsp;</span><span>✕</span></div>')
    return f'<div class="win" data-mock style="--w:{w}px"><div class="clip">{bar}<img class="shot" src="img/{img}.jpg" alt=""></div>{over}</div>'


def tablet_ipad(w=1000, over="", m=None) -> str:
    bar = (f'<div class="ipadbar"><span>{g("sidebar")}</span><span>{g("back")}</span><span>{g("fwd")}</span>'
           f'<div class="pill">fissehab.github.io</div><span class="ipshare">{g("share")}</span><span>{g("plus")}</span><span>{g("tabs")}</span></div>')
    return (f'<div class="tablet" data-mock{marks(m)} style="--w:{w}px"><div class="screen">{sbar()}{bar}'
            f'<img class="shot" src="img/tablet_safari.jpg" style="top:7.4em;width:118em" alt=""></div>{over}</div>')


def tablet_android(w=1000, over="") -> str:
    bar = (f'<div class="cbar" style="top:2.4em;height:4.8em;font-size:.8em"><span class="home-i">{g("home")}</span><div class="omni">{g("tune")}'
           f'<span>fissehab.github.io/neptic-fathers</span></div><span class="tabs"><b>1</b></span><span class="dots">{g("dots")}</span></div>')
    return (f'<div class="tablet" data-mock style="--w:{w}px;font-size:calc({w}px / 133.6);width:133.6em;height:85.6em">'
            f'<div class="screen" style="width:128em;height:80em">{sbar()}'
            f'<div class="cbar" style="top:2.4em;height:4.8em"><span class="home-i">{g("home")}</span><div class="omni">{g("tune")}'
            f'<span>fissehab.github.io/neptic-fathers</span></div><span class="tabs"><b>1</b></span><span class="dots">{g("dots")}</span></div>'
            f'<img class="shot" src="img/atablet_chrome.jpg" style="top:7.2em;width:128em" alt=""></div>{over}</div>')


# =========================================================================== slides

def orn() -> str:
    return ('<svg class="orn" viewBox="0 0 260 18"><path d="M0 9h108M152 9h108" stroke="#B8923F" stroke-width="1.5"/>'
            '<path d="M130 1l8 8-8 8-8-8z" fill="#C9973A"/><circle cx="114" cy="9" r="2.2" fill="#C9973A"/><circle cx="146" cy="9" r="2.2" fill="#C9973A"/></svg>')


def frame(n: int, title: str, body: str, lead: str = "", dark=False) -> str:
    ld = f'<p class="lead">{lead}</p>' if lead else ""
    return (f'<section class="slide" id="s{n}"><h2 class="title">{title}</h2>{orn()}{ld}{body}'
            f'<div class="foot"><span>The Neptic Fathers · {SHORT}</span><span class="pg">{n}</span></div></section>')


def steps(items: list[tuple[str, str]], top=250, left=110, width=700, gap=40, start=1) -> str:
    s = "".join(f'<div class="step"><span class="n">{i + start}</span><div><h3>{h}</h3><p>{p}</p></div></div>'
                for i, (h, p) in enumerate(items))
    return f'<div class="steps" style="top:{top}px;left:{left}px;width:{width}px;gap:{gap}px">{s}</div>'


def at(x, y, inner, w=None, extra="") -> str:
    ws = f"width:{w}px;" if w else ""
    return f'<div style="position:absolute;left:{x}px;top:{y}px;{ws}{extra}">{inner}</div>'


def s_cover(n, P, qr):
    lap = (f'<div class="laptop" data-mock style="width:820px"><div class="lid"><img src="img/desktop_app.jpg" alt=""></div>'
           '<div class="base"></div></div>')
    return (f'<section class="slide dark" id="s{n}"><div class="brand"><img src="{ICON_IMG}" alt="">The Neptic Fathers</div>'
            + at(110, 300, '<h1>Install The Neptic Fathers on any device</h1>'
                 '<p class="sub" style="margin:34px 0 40px">A step-by-step guide for iPhone, iPad, Android phones and tablets, '
                 'Mac, Windows and Chromebook. Free, no app store, about a minute.</p>'
                 '<div class="chips"><span class="chip">Free</span><span class="chip">No account</span>'
                 '<span class="chip">Works offline</span><span class="chip">Stays on your device</span></div>', w=800)
            + at(110, 940, f'<span class="gold" style="font:600 30px/1 var(--body)">{SHORT}</span>')
            + at(1030, 250, lap) + at(1430, 650, tablet_ipad(w=440)) + at(960, 540, phone(ios_app_screen(), w=230))
            + "</section>")


def s_why(n, P, qr):
    rows = [("window", "Its own window, or the whole screen",
             "No address bar or browser tabs: just the day’s reading, with its own icon."),
            ("offline", "It works offline",
             "After one visit with a connection, every day and every saying opens without one."),
            ("shield", "Your journal is kept safe",
             "On iPhone and iPad, Safari can clear a website’s data after 7 days without a visit. "
             "An installed app keeps your journal and favorites."),
            ("refresh", "Updates arrive by themselves",
             "New days and fixes come on their own. There is nothing to download again.")]
    lst = "".join(f'<div style="display:grid;grid-template-columns:70px 1fr;gap:28px;align-items:start">{ico(i)}'
                  f'<div><h3 style="margin:4px 0 6px;font:700 30px/1.2 var(--body)">{h}</h3>'
                  f'<p style="margin:0;font:400 25px/1.42 var(--body);color:var(--muted)">{p}</p></div></div>' for i, h, p in rows)
    left = f'<div style="display:flex;flex-direction:column;gap:36px">{lst}</div>'
    box = (f'<div class="card" style="padding:44px 50px;text-align:center"><h3 style="justify-content:center;margin-bottom:10px">Start here</h3>'
           '<p style="margin-bottom:26px">Open this address in your web browser, or scan the code with your phone’s camera:</p>'
           f'<div class="qrbox">{qr(330)}<div class="u" style="margin-top:22px">{SHORT}</div></div>'
           '<p style="margin-top:26px;font-size:22px">Free. No account, no sign-up, no tracking.</p></div>')
    return frame(n, "Why install it instead of using a browser tab",
                 at(120, 270, left, w=1020) + at(1250, 262, box, w=550),
                 lead="Installing puts The Neptic Fathers on your device like any other app. It takes about a minute and costs nothing.")


def s_find(n, P, qr):
    rows = [("Mac or Windows computer", "Chrome", "Install icon in the address bar, then <b>Install</b>", P["chrome"]),
            ("Mac (macOS Sonoma or later)", "Safari", "<b>File</b> menu, then <b>Add to Dock</b>", P["safari"]),
            ("Windows computer", "Microsoft Edge", "<b>App available</b> icon in the address bar, then <b>Install</b>", P["edge"]),
            ("iPhone", "Safari", "<b>Share</b>, then <b>Add to Home Screen</b>, then <b>Add</b>", P["iphone"]),
            ("Android phone", "Chrome, Edge or Samsung Internet", "<b>Install app</b>, or menu ⋮ then <b>Install app</b>", P["android"]),
            ("iPad or Android tablet", "Safari or Chrome", "The same as on the phone", P["tablet"]),
            ("Chromebook, Linux, others", "Chrome or Edge", "Install icon in the address bar", P["others"])]
    tr = "".join(f"<tr><td>{a}</td><td>{b}</td><td>{c}</td><td class='pg'><span>{d}</span></td></tr>" for a, b, c, d in rows)
    t = (f'<table class="dev"><tr><th style="width:430px">Device</th><th style="width:380px">Browser</th><th>What to tap</th>'
         f'<th class="pg">Page</th></tr>{tr}</table>')
    return frame(n, "Find your device", t,
                 lead="Every device installs from its own web browser. Find your row, then turn to that page for pictures.")


def s_divider(n, num, title, sub, art):
    return (f'<section class="slide dark" id="s{n}">'
            + at(130, 250, f'<div class="sec-num">{num}</div><div class="sec-title">{title}</div><p class="sub">{sub}</p>', w=720)
            + art + "</section>")


def s_div_computer(n, P, qr):
    art = at(930, 230, f'<div class="scene mac" data-mock style="width:860px;height:600px">'
             + at(50, 40, app_window(w=760, img="desktop_app"))
             + f'<div class="mdock">{"".join(f"<i style=background:{c}></i>" for c in PALETTE[:5])}<img src="{ICON_IMG}" alt=""></div></div>')
    return s_divider(n, "01", "On a computer", "Mac and Windows: install from Chrome, Microsoft Edge or Safari. "
                     "The Neptic Fathers then opens in its own window.", art)


def s_chrome(n, P, qr):
    win = chrome_window(w=1000, prompt=True, m=[(".tbar .omni > span", 1, "l", "10px"), (".insticon", 2, "t", "10px"),
                                                (".prompt .btns .p", 3, "b", "20px")])
    body = (steps([("Open Chrome and go to the site", f"Type <span class='url'>{SHORT}</span> in the address bar and press Enter."),
                   ("Click the install icon", "A small screen with a down arrow, at the right end of the address bar."),
                   ("Click Install", "A small box asks “Install app?”. Click the blue <b>Install</b> button."),
                   ("That’s it", "It opens in its own window and appears in the Start menu, Launchpad or app list. "
                    "No icon? Click ⋮ (top right) › <b>Install The Neptic Fathers</b>; in newer Chrome it is under "
                    "<b>Cast, save, and share</b>.")], width=700)
            + at(860, 290, win) + at(860, 935, f'<div class="note-ill" style="width:1000px">{ILL} The numbered circles match the steps.</div>'))
    return frame(n, "Mac or Windows: Google Chrome", body)


def s_safari(n, P, qr):
    win = safari_mac_window(w=1000, m=[(".safbar .pill", 1, "b", "10px"), (".macbar .fsel", "", "", "8px"),
                                       (".fmenu .sel", 2, "r", "8px"), (".macdlg .btns .p", 3, "b", "10px")])
    body = (steps([("Open Safari and go to the site", f"Type <span class='url'>{SHORT}</span> and press Return."),
                   ("Open the File menu", "At the top of the screen, click <b>File</b>, then <b>Add to Dock…</b>"),
                   ("Click Add", "Keep the name The Neptic Fathers and click <b>Add</b>."),
                   ("Open it from the Dock", "Its icon now sits in your Dock and in Launchpad. "
                    "This needs macOS Sonoma (14) or later.")], width=700)
            + at(860, 290, win) + at(860, 935, f'<div class="note-ill" style="width:1000px">{ILL} The numbered circles match the steps.</div>'))
    return frame(n, "Mac: Safari", body)


def s_edge(n, P, qr):
    win = chrome_window(w=1000, edge=True, prompt=True, m=[(".tbar .omni > span", 1, "l", "8px"), (".appavail", 2, "t", "10px"),
                                                           (".prompt .btns .p", 3, "b", "8px")])
    body = (steps([("Open Edge and go to the site", f"Type <span class='url'>{SHORT}</span> in the address bar and press Enter."),
                   ("Click “App available”", "A small icon of squares appears at the right end of the address bar."),
                   ("Click Install", "In the box “Install The Neptic Fathers app”, click <b>Install</b>."),
                   ("Pin it if you like", "Windows offers to pin it to the taskbar and Start. "
                    "No icon? Click ··· › <b>Apps</b> › <b>Install The Neptic Fathers</b>.")], width=700)
            + at(860, 290, win) + at(860, 935, f'<div class="note-ill" style="width:1000px">{ILL} Chrome on Windows works as on page {P["chrome"]}.</div>'))
    return frame(n, "Windows: Microsoft Edge", body)


def s_desk_look(n, P, qr):
    dock = "".join(f"<i style='background:{c}'></i>" for c in PALETTE[:5])
    mac = (f'<div class="scene mac" data-mock style="width:820px;height:540px">' + at(40, 30, app_window(w=740, img="desktop_day"))
           + f'<div class="mdock">{dock}<span style="position:relative;display:block"><img src="{ICON_IMG}" alt="">'
           '<div class="ring" style="left:-8px;top:-8px;width:72px;height:72px;border-radius:18px"></div></span></div></div>')
    tbi = "".join(f"<i style='background:{c}'></i>" for c in PALETTE[5:9])
    win = (f'<div class="scene winbg" data-mock style="width:820px;height:540px">' + at(40, 26, app_window(w=740, mac=False, img="desktop_explore"))
           + f'<div class="taskbar"><span class="start"><b></b><b></b><b></b><b></b></span>{tbi}'
           f'<span style="position:relative;display:block"><img src="{ICON_IMG}" alt="">'
           '<div class="ring" style="left:-7px;top:-7px;width:54px;height:54px;border-radius:12px"></div></span></div></div>')
    body = (at(120, 270, mac) + at(980, 270, win)
            + at(120, 838, '<p class="caption" style="width:820px;margin:0"><b>Mac:</b> the icon sits in the Dock. To keep it there, '
                 'right-click it › <b>Options</b> › <b>Keep in Dock</b>.</p>')
            + at(980, 838, '<p class="caption" style="width:820px;margin:0"><b>Windows:</b> find it in the Start menu. '
                 'Right-click the taskbar icon › <b>Pin to taskbar</b>.</p>'))
    return frame(n, "What it looks like on a computer", body,
                 lead="The Neptic Fathers opens in its own window, with no address bar or tabs. The circle shows its icon.")


def s_div_phone(n, P, qr):
    art = at(1010, 150, phone(ios_app_screen(), w=330)) + at(1420, 210, phone(sbar() + shot("android_explore", 4) + '<div class="gesture"></div>', w=330, android=True))
    return s_divider(n, "02", "On a phone", "iPhone: add it from Safari. Android: install it from Chrome. "
                     "The icon then sits on your Home Screen next to your other apps.", art)


def caps_html(items):
    return "".join(f'<div class="cap-n"><span class="n sm">{a}</span><div>{b}</div></div>' for a, b in items)


def four_phones(phones, caps):
    xs = [180, 585, 990, 1395]
    body = "".join(at(x, 254, p) for x, p in zip(xs, phones))
    for x, c in zip(xs, caps):
        body += at(x - 14, 842, f'<div style="display:flex;flex-direction:column;gap:8px">{caps_html(c)}</div>', w=350)
    return body


def s_iphone(n, P, qr):
    W = 272
    p1 = phone(ios_safari_screen(), w=W, m=[(".saf .pill", 1, "tl", "14px"), (".saf .row span:nth-child(3)", 2, "r", "10px")])
    p2 = phone(ios_share_sheet(), w=W, m=[(".sheet .ahs", 3, "tr", "8px")])
    p3 = phone(ios_add_screen(), w=W, m=[(".addv .nav .a", 3, "b", "10px")])
    p4 = phone(home_screen(), w=W, m=[(".ours img", 4, "tr", "16px")])
    caps = [[("1", "Open the address in <b>Safari</b>."), ("2", "Tap <b>Share</b>, the square with an arrow.")],
            [("3", "Scroll down and tap <b>Add to Home Screen</b>…")],
            [("3", "…then tap <b>Add</b>.")],
            [("4", "Open <b>Neptic Fathers</b> from the Home Screen.")]]
    lead = (f"Open Safari and go to <span class='url'>{SHORT}</span>. Then:")
    return frame(n, "iPhone: add it from Safari", four_phones([p1, p2, p3, p4], caps)
                 , lead=lead).replace("</section>", f'<div class="note-ill" style="position:absolute;right:120px;bottom:84px">{ILL}</div></section>')


def s_iphone_more(n, P, qr):
    items = [("Keep it connected the first time",
              "Open <b>Neptic Fathers</b> from the Home Screen while you are online, and wait until the message "
              "<b>“Ready to read offline”</b> appears. From then on it opens without a connection."),
             ("Install before you start a journal",
              "Safari can clear data kept by websites that are not installed. Started one in Safari already? "
              "Use <b>Settings › Export</b> there, then <b>Import</b> in the installed app."),
             ("Newer iPhones (iOS 26)",
              "The Share button may be inside the <b>•••</b> button at the bottom right of Safari. If you see "
              "<b>Open as Web App</b>, leave it switched on."),
             ("Can’t see Add to Home Screen?",
              "Scroll down the list of actions. Still missing? Tap <b>Edit Actions</b> at the bottom to add it.")]
    cards = "".join(f'<div class="card" style="padding:24px 34px"><h3 style="font-size:29px;margin-bottom:8px">{h}</h3>'
                    f'<p style="font-size:24px">{p}</p></div>' for h, p in items)
    left = f'<div style="display:flex;flex-direction:column;gap:20px">{cards}</div>'
    ph = phone(ios_app_screen("iphone_toast"), w=330)
    body = (at(120, 236, left, w=1110) + at(1390, 226, ph)
            + at(1290, 930, '<div class="note-ill" style="width:530px;font-size:20px">The installed app the first time, '
                 'with no Safari bars.</div>'))
    return frame(n, "iPhone: good to know", body)


def s_android(n, P, qr):
    W = 272
    names = ["Phone", "Messages", "Gallery", "Camera", "Clock", "Calendar", "Files", "Weather", "Contacts", "Calculator", "Notes"]
    p1 = phone(android_chrome_screen(), w=W, android=True, m=[(".cbar .omni", 1, "b", "30px")])
    p2 = phone(android_chrome_screen(menu=True), w=W, android=True,
               m=[(".cbar .dots", 2, "l", "20px"), (".amenu .inst", 2, "l", "8px")])
    p3 = phone(android_chrome_screen(dialog=True), w=W, android=True, m=[(".adlg .btns .p", 2, "b", "22px")])
    p4 = phone(home_screen(android=True, names=names), w=W, android=True, m=[(".ours img", 3, "tr", "50%")])
    caps = [[("1", "Open the address in Chrome, Edge or Samsung Internet.")],
            [("2", "Tap <b>Install app</b> when offered, or menu ⋮ › <b>Install app</b> or <b>Add to Home screen</b>.")],
            [("2", "If asked, tap <b>Install</b>.")],
            [("3", "Open <b>Neptic Fathers</b> from the home screen or app drawer.")]]
    lead = f"Open Chrome and go to <span class='url'>{SHORT}</span>. Then:"
    return frame(n, "Android: install it from Chrome", four_phones([p1, p2, p3, p4], caps), lead=lead).replace(
        "</section>", f'<div class="note-ill" style="position:absolute;right:120px;bottom:84px">{ILL}</div></section>')


def s_android_more(n, P, qr):
    items = [("Microsoft Edge", "Tap the menu (☰ at the bottom) › <b>Add to phone</b> › <b>Install</b>."),
             ("Samsung Internet", "Tap the install icon in the address bar if you see one, or the menu (☰) › "
                                  "<b>Add page to</b> › <b>Home screen</b>."),
             ("An “Install” banner", "Some phones show a bar at the bottom offering to install The Neptic Fathers. "
                                     "Tapping it does the same thing."),
             ("Shortcuts", "Press and hold the icon for two shortcuts: <b>Today</b> and <b>Journal</b>.")]
    cards = "".join(f'<div class="card" style="padding:24px 34px"><h3 style="font-size:29px;margin-bottom:8px">{h}</h3>'
                    f'<p style="font-size:24px">{p}</p></div>' for h, p in items)
    left = f'<div style="display:flex;flex-direction:column;gap:20px">{cards}</div>'
    lp = (f'<div class="lpmenu" style="left:14em;top:42.6em"><div class="mi"><img src="{ICON_IMG}" alt=""><span>Today</span></div>'
          f'<div class="mi"><img src="{ICON_IMG}" alt=""><span>Journal</span></div><div class="mi">{g("info")}<span>App info</span></div></div>')
    names = ["Phone", "Messages", "Gallery", "Camera", "Clock", "Calendar", "Files", "Weather", "Contacts", "Calculator", "Notes"]
    scr = home_screen(android=True, names=names).replace('<div class="gesture light">', '<div class="dim" style="z-index:3"></div><div class="gesture light">')
    ph = phone(scr + lp, w=330, android=True, m=[(".ours img", "", "", "50%")])
    body = (at(120, 236, left, w=1110) + at(1390, 226, ph)
            + at(1290, 930, f'<div class="note-ill" style="width:530px;font-size:20px">Press and hold the icon. {ILL}</div>'))
    return frame(n, "Android: other browsers, and shortcuts", body)


def s_div_tablet(n, P, qr):
    art = at(900, 290, tablet_ipad(w=900))
    return s_divider(n, "03", "Tablets and more", "iPad, Android tablets, Chromebooks and Linux: the same few taps, "
                     "on a bigger screen.", art)


def s_tablets(n, P, qr):
    ip = tablet_ipad(w=860, m=[(".ipadbar .pill", 1, "b", "10px"), (".ipadbar .ipshare", 2, "b", "10px")])
    at_ = tablet_android(w=700)
    body = (at(110, 250, ip)
            + at(110, 880, '<div class="cap-n" style="width:860px"><span class="n sm">2</span><div><b>iPad (Safari):</b> the same steps as on the '
                 f'iPhone (page {P["iphone"]}), but the <b>Share</b> button is at the top right, next to the address bar. '
                 'Then <b>Add to Home Screen</b>, then <b>Add</b>.</div></div>')
            + at(1100, 300, at_)
            + at(1100, 790, f'<p class="caption" style="width:700px;margin:0"><b>Android tablet (Chrome):</b> exactly as on an Android phone '
                 f'(page {P["android"]}): <b>Install app</b>, or the menu ⋮ at the top right › <b>Install app</b>.</p>')
            + at(1100, 940, f'<div class="note-ill" style="width:700px;text-align:left;font-size:20px">{ILL}</div>'))
    return frame(n, "iPad and Android tablets", body)


def s_others(n, P, qr):
    cards = [("laptop", "Chromebook", "Open Chrome, go to the site and click the install icon in the address bar › <b>Install</b>. "
              "It appears in your launcher."),
             ("terminal", "Linux", "Use Chrome or Edge: the install icon in the address bar › <b>Install</b>."),
             ("globe", "Brave, Opera, Vivaldi", "These are built on the same engine as Chrome. Look for an install icon in the "
              "address bar, or for <b>Install</b> in the main menu."),
             ("nobrowser", "Firefox on a computer", "Firefox does not install web apps. Use the site in a tab: everything "
              "works except the morning reminder. Or install from Chrome, Edge or Safari.")]
    g_ = "".join(f'<div class="card"><h3>{ico(i)}{h}</h3><p>{p}</p></div>' for i, h, p in cards)
    return frame(n, "Chromebook, Linux and other browsers", f'<div class="cardgrid" style="top:270px">{g_}</div>',
                 lead="Most modern browsers can install The Neptic Fathers. One cannot.")


def s_offline(n, P, qr):
    items = [("wifi", "Open it once with a connection", "The first time you open the installed app, keep it online until "
              "<b>“Ready to read offline”</b> appears at the top."),
             ("offline", "Then read anywhere", "Every day and every saying opens without a connection: Today, Explore, "
              "the reading paths, the Lives and the Glossary. Search works offline too."),
             ("phone", "Your journal is always there", "Your journal, favorites and history are kept on the device, so they "
              "open offline as well.")]
    lst = "".join(f'<div style="display:grid;grid-template-columns:70px 1fr;gap:28px">{ico(i)}<div>'
                  f'<h3 style="margin:4px 0 8px;font:700 30px/1.2 var(--body)">{h}</h3>'
                  f'<p style="margin:0;font:400 25px/1.45 var(--body);color:var(--muted)">{p}</p></div></div>' for i, h, p in items)
    p1 = phone(ios_app_screen("iphone_explore"), w=330)
    p2 = phone(ios_app_screen("iphone_day_meditation"), w=330)
    body = (at(120, 280, f'<div style="display:flex;flex-direction:column;gap:44px">{lst}</div>', w=980)
            + at(1130, 240, p1) + at(1500, 240, p2)
            + at(1130, 960, '<div class="note-ill" style="width:700px;font-size:19px">Explore, and a day’s meditation, in the installed app.</div>'))
    return frame(n, "After installing: using it offline", body)


def s_updates(n, P, qr):
    cards = [("refresh", "Updates come by themselves", "A new version downloads quietly and takes over the next time you open "
              "the app, or at a calm moment: never in the middle of a reading. You never reinstall."),
             ("lock", "Private by design", "No account, no tracking, no adverts. Your journal, favorites and history stay "
              "on this device and are never uploaded."),
             ("export", "Keep a copy of your journal", "It stays on each device and does not sync. <b>Settings</b> (⚙) › "
              "<b>Export</b> saves a file; <b>Import</b> on another device adds it there, never overwriting."),
             ("bell", "Morning reminder, where offered", "In the installed app on Android, and from Chrome or Edge on a "
              "computer, you can turn on a daily reminder in Settings. iPhone and iPad do not offer free reminders.")]
    g_ = "".join(f'<div class="card"><h3>{ico(i)}{h}</h3><p>{p}</p></div>' for i, h, p in cards)
    return frame(n, "After installing: updates and your data", f'<div class="cardgrid" style="top:300px;gap:44px 34px">{g_}</div>')


def s_remove(n, P, qr):
    cards = [("phone", "iPhone and iPad", "Press and hold the <b>Neptic Fathers</b> icon, tap the red <b>Remove</b> or <b>Delete</b> "
              "option, then confirm."),
             ("phone", "Android", "Press and hold the icon, then tap <b>Uninstall</b> (or drag it to <b>Uninstall</b>)."),
             ("laptop", "Chrome or Edge on a computer", "Open The Neptic Fathers, click ⋮ or ··· at the top of its window, "
              "then <b>Uninstall</b>."),
             ("trash", "Safari on a Mac", "Right-click the icon in the Dock › <b>Options</b> › <b>Show in Finder</b>, "
              "then move it to the Trash.")]
    g_ = "".join(f'<div class="card" style="padding:28px 38px 30px"><h3>{ico(i)}{h}</h3><p>{p}</p></div>' for i, h, p in cards)
    warn = ('<div class="callout warn"><span class="ci">!</span><div><b>Removing the app also removes your journal, favorites and '
            'history from that device.</b> Export them first (Settings › Export) if you want to keep them.</div></div>')
    return frame(n, "How to remove it", f'<div class="cardgrid" style="top:260px;gap:30px">{g_}</div>' + at(120, 800, warn, w=1680),
                 lead="")


def s_trouble(n, P, qr):
    items = [("You opened the link inside Facebook, Instagram, Messenger or WhatsApp",
              "Those apps show pages in their own small browser, which can’t install apps. Tap ••• or the compass icon › "
              "<b>Open in Safari</b>, <b>Open in Chrome</b> or <b>Open in browser</b>. Or copy the link and paste it there."),
             ("On iPhone or iPad, you are not in Safari",
              "Install from <b>Safari</b>: open the address there, then <b>Share</b> › <b>Add to Home Screen</b>."),
             ("There is no install icon in Chrome or Edge",
              "Let the page finish loading, then use the menu: ⋮ › <b>Install The Neptic Fathers</b> (Chrome) or "
              "··· › <b>Apps</b> (Edge). Private and incognito windows cannot install: open a normal window."),
             ("It is already installed",
              "The browser offers <b>Open in app</b> instead of Install. Look for the Neptic Fathers icon on your device.")]
    lst = "".join(f'<div class="qa"><span class="qi">!</span><div><h3>{h}</h3><p>{p}</p></div></div>' for h, p in items)
    return frame(n, "Don’t see Install or Add to Home Screen?",
                 at(150, 262, f'<div style="display:flex;flex-direction:column;gap:38px">{lst}</div>', w=1620),
                 lead="Almost always one of these. Fix it and try again.")


def s_questions(n, P, qr):
    items = [("Does it cost anything? Do I need an account?", "No. It is free, with no account, no sign-up and no adverts."),
             ("It doesn’t open without a connection",
              "Open it once while online and wait for “Ready to read offline”. On iPhone, open it from the Home Screen icon, "
              "not from a Safari tab."),
             ("I have a new phone", "Export on the old one (<b>Settings › Export</b>), install on the new one, then <b>Import</b> the file."),
             ("Do I need to update it?", "No. New days and fixes arrive by themselves the next time you open it.")]
    lst = "".join(f'<div class="qa"><span class="qi q">?</span><div><h3>{h}</h3><p>{p}</p></div></div>' for h, p in items)
    ph = phone(ios_app_screen("iphone_settings_data"), w=330, m=[])
    return frame(n, "Other questions", at(130, 262, f'<div style="display:flex;flex-direction:column;gap:44px">{lst}</div>', w=1120)
                 + at(1390, 226, ph)
                 + at(1290, 930, '<div class="note-ill" style="width:530px;font-size:20px">Settings › Your data, '
                      'in the installed app.</div>'))


def s_qr(n, P, qr):
    return (f'<section class="slide dark" id="s{n}"><div class="brand"><img src="{ICON_IMG}" alt="">The Neptic Fathers</div>'
            + at(110, 330, '<h1>Scan, install, and keep watch</h1>'
                 '<p class="sub" style="margin-top:36px">Point your phone’s camera at the code to open The Neptic Fathers, '
                 'then follow the steps for your device. Each morning: one theme and three sayings of the Fathers, '
                 'with a short meditation.</p>', w=880)
            + at(1180, 170, f'<div class="qrbox" style="padding:50px 56px 40px">{qr(560)}<div class="u" style="margin-top:28px;font-size:32px">{SHORT}</div></div>')
            + "</section>")


SLIDES_ORDER = [
    ("cover", s_cover), ("why", s_why), ("find", s_find), ("div1", s_div_computer), ("chrome", s_chrome), ("safari", s_safari),
    ("edge", s_edge), ("desklook", s_desk_look), ("div2", s_div_phone), ("iphone", s_iphone), ("iphonemore", s_iphone_more),
    ("android", s_android), ("androidmore", s_android_more), ("div3", s_div_tablet), ("tablet", s_tablets), ("others", s_others),
    ("offline", s_offline), ("updates", s_updates), ("remove", s_remove), ("trouble", s_trouble), ("questions", s_questions),
    ("qr", s_qr),
]


MARKS_JS = """
for (const host of document.querySelectorAll('[data-marks]')) {
  const hr = host.getBoundingClientRect();
  for (const [sel, n, pos, rad] of JSON.parse(host.dataset.marks)) {
    const el = host.querySelector(sel);
    if (!el) throw new Error('no element for mark ' + sel);
    const r = el.getBoundingClientRect(), pad = 5, s = 46, gap = 8;
    const x = r.left - hr.left - pad, y = r.top - hr.top - pad, w = r.width + 2 * pad, h = r.height + 2 * pad;
    const ring = document.createElement('div');
    ring.className = 'ring';
    Object.assign(ring.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', borderRadius: rad || '12px' });
    host.appendChild(ring);
    if (n === '' || n === null) continue;
    const at = { r: [x + w + gap, y + h / 2 - s / 2], l: [x - s - gap, y + h / 2 - s / 2], t: [x + w / 2 - s / 2, y - s - gap],
                 b: [x + w / 2 - s / 2, y + h + gap], tr: [x + w - s / 2 - 4, y - s / 2 - 2], tl: [x - s / 2 + 4, y - s / 2 - 2],
                 br: [x + w - s / 2 - 4, y + h - s / 2 + 2], bl: [x - s / 2 + 4, y + h - s / 2 + 2] }[pos || 'r'];
    const m = document.createElement('div');
    m.className = 'mk';
    Object.assign(m.style, { left: at[0] + 'px', top: at[1] + 'px' });
    m.innerHTML = '<span class="n sm">' + n + '</span>';
    host.appendChild(m);
  }
}
document.documentElement.dataset.marked = '1';
"""


def build_deck() -> list[str]:
    """Write work/guide/deck/index.html; return the slide ids in order."""
    if DECK.exists():
        shutil.rmtree(DECK)
    (DECK / "img").mkdir(parents=True)
    (DECK / "fonts").mkdir()
    for f in (ROOT / "app" / "fonts").glob("*.woff2"):
        shutil.copy2(f, DECK / "fonts" / f.name)
    shutil.copy2(HERE / "deck.css", DECK / "deck.css")
    shutil.copy2(ROOT / "site" / "icons" / "icon-192.png" if (ROOT / "site" / "icons" / "icon-192.png").exists()
                 else ROOT / "guide" / "icon.png", DECK / ICON_IMG)
    from PIL import Image
    for p in sorted(SHOTS.glob("*.png")):
        im = Image.open(p).convert("RGB")
        im.save(DECK / "img" / (p.stem + ".jpg"), "JPEG", quality=80, optimize=True, progressive=False)
    P = {k: i + 1 for i, (k, _) in enumerate(SLIDES_ORDER)}
    P["tablet"] = P["tablet"]
    def qr(size):
        return qr_svg(URL, size, label=f"QR code for {URL}")
    body = "\n".join(fn(i + 1, P, qr) for i, (_, fn) in enumerate(SLIDES_ORDER))
    page = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Install The Neptic Fathers</title>'
            f'<link rel="stylesheet" href="deck.css"></head><body>{body}<script>{MARKS_JS}</script></body></html>')
    (DECK / "index.html").write_text(page, encoding="utf-8")
    return [k for k, _ in SLIDES_ORDER]


# =========================================================================== render

def render(ids: list[str]) -> list[dict]:
    from playwright.sync_api import sync_playwright
    if SLIDES.exists():
        shutil.rmtree(SLIDES)
    SLIDES.mkdir(parents=True)
    out = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto((DECK / "index.html").as_uri(), wait_until="load")
        pg.evaluate("document.fonts.ready")
        if errors or not pg.evaluate("document.documentElement.dataset.marked"):
            raise SystemExit(f"deck script failed: {errors}")
        pg.wait_for_timeout(400)
        bad = pg.evaluate("""() => [...document.images].filter(i => !i.complete || !i.naturalWidth).map(i => i.src)""")
        if bad:
            raise SystemExit(f"images failed to load: {bad}")
        n = pg.locator("section.slide").count()
        for i in range(n):
            el = pg.locator("section.slide").nth(i)
            path = SLIDES / f"slide-{i + 1:02d}.png"
            el.screenshot(path=str(path))
            text = pg.evaluate("""(i) => {
                const s = document.querySelectorAll('section.slide')[i];
                const hidden = [...s.querySelectorAll('[data-mock], .orn, .qrbox svg')];
                hidden.forEach(e => e.style.display = 'none');
                const t = s.innerText;
                hidden.forEach(e => e.style.display = '');
                return t; }""", i)
            lines = [re.sub(r"\s+", " ", ln).strip() for ln in text.split("\n")]
            lines = [ln for ln in lines if ln]
            title = pg.evaluate("(i) => { const s = document.querySelectorAll('section.slide')[i];"
                                " const h = s.querySelector('.title, h1'); return h ? h.innerText : ''; }", i)
            out.append({"png": path, "text": "\n".join(lines), "title": re.sub(r"\s+", " ", title).strip()})
        pg.emulate_media(media="print")
        pg.pdf(path=str(PDF), width="1920px", height="1080px", print_background=True, prefer_css_page_size=True)
        b.close()
    return out


def build_pptx(slides: list[dict]) -> None:
    from PIL import Image
    from pptx import Presentation
    from pptx.util import Emu
    prs = Presentation()
    prs.slide_width, prs.slide_height = Emu(12192000), Emu(6858000)
    blank = prs.slide_layouts[6]
    prs.core_properties.title = "Install The Neptic Fathers"
    prs.core_properties.subject = "How to install The Neptic Fathers on a phone, tablet or computer"
    prs.core_properties.author = "The Neptic Fathers"
    for i, s in enumerate(slides, 1):
        buf = io.BytesIO()
        Image.open(s["png"]).convert("RGB").save(buf, "JPEG", quality=82, optimize=True)
        buf.seek(0)
        sl = prs.slides.add_slide(blank)
        pic = sl.shapes.add_picture(buf, 0, 0, prs.slide_width, prs.slide_height)
        c = pic._element.nvPicPr.cNvPr
        c.set("name", f"Slide {i}: {s['title']}"[:250])
        c.set("descr", s["text"])
        sl.notes_slide.notes_text_frame.text = s["text"]
    prs.save(str(PPTX))


def write_index() -> None:
    tpl = (HERE / "index.template.html").read_text(encoding="utf-8")
    svg = qr_svg(URL, None, fg="#1B2140", bg="#FFFFFF", quiet=4, label=f"QR code for {URL}")
    (GUIDE / "index.html").write_text(tpl.replace("{{QR}}", svg), encoding="utf-8")


def verify_qr(png: Path) -> str:
    try:
        import cv2
    except ImportError:
        return "(opencv not installed: QR not decoded)"
    img = cv2.imread(str(png))
    val, _, _ = cv2.QRCodeDetector().detectAndDecode(img)
    return val


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", action="store_true", help="retake the screenshots of the live app first")
    a = ap.parse_args()
    if a.shots or not list(SHOTS.glob("*.png")):
        subprocess.run([sys.executable, str(HERE / "shots.py")], check=True)
    ids = build_deck()
    slides = render(ids)
    build_pptx(slides)
    write_index()
    (WORK / "notes.txt").write_text("\n\n".join(f"--- {i}\n{s['text']}" for i, s in enumerate(slides, 1)), encoding="utf-8")
    ok = True
    for f in (PDF, PPTX):
        size = f.stat().st_size
        print(f"{f.relative_to(ROOT)}: {size / 1048576:.2f} MB")
        if size >= MAX_BYTES:
            print(f"  too big: every deployed file must be under 5 MB", file=sys.stderr)
            ok = False
    for i in (2, len(slides)):
        v = verify_qr(SLIDES / f"slide-{i:02d}.png")
        print(f"QR on slide {i}: {v!r}")
        ok &= v == URL
    total = sum(p.stat().st_size for p in GUIDE.rglob("*") if p.is_file())
    print(f"guide/ total: {total / 1048576:.2f} MB; {len(slides)} slides in {SLIDES.relative_to(ROOT)}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
