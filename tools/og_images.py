#!/usr/bin/env python3
"""Share pages, Open Graph images and the card-fit precheck (DESIGN §5.13, §5.14).

Public interface (DESIGN §11.9):

    build(items, registries=..., ...)   render 1200x630 OG PNGs, hash-named
    precheck(registries, ...)           run cardlayout.js in Chromium; which cards fit
    render_share_page(...)              a pre-rendered /d/<id>/ or /s/<id>/ page
    render_tombstone(...)               the 200 + noindex page for a withdrawn ID

`items` is a list of {"kind": "day" | "saying", "record": <day or saying record>}.
`registries` is {"saints", "works", "translations", "themes", "sayings", "days"};
each value may be a list of records with "id" or a dict keyed by id.

OG images and the precheck are drawn by the device's own JavaScript
(app/js/core/cardlayout.js, app/js/ui/card.js, app/js/ui/share.js) inside
Playwright Chromium, through app/templates/og.html, so the build and the
phone agree. Fonts are the bundled files in app/fonts/; if they are absent
the run still works with a fallback serif and reports `fonts: "fallback"`.

The Python citation helpers below mirror share.js (tests/py/test_og_images.py
checks parity with node) because share pages are also written when OG=0 and
no browser runs.

CLI:
    python3 tools/og_images.py precheck --content content/ [--out .cache/cardfit.json]
    python3 tools/og_images.py build --content content/ --site site [--cache .cache/og]
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import html
import io
import json
import mimetypes
import re
import sys
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
APP_DIR = ROOT / "app"
APP_NAME = "The Neptic Fathers"
BASE_URL = "https://fissehab.github.io/neptic-fathers/"
BASE_PATH = "/neptic-fathers/"
OG_W, OG_H = 1200, 630
MAX_OG_BYTES = 300 * 1024
MAX_DESCRIPTION_SENTENCE = 150
MAX_SHARED_SAYING_WORDS = 120
RENDER_ORIGIN = "https://nf-build.invalid"
CODE_VERSION = "og-1"  # bump to invalidate the OG cache when this file's drawing rules change
CODE_FILES = ("templates/og.html", "js/core/cardlayout.js", "js/ui/card.js", "js/ui/share.js")
ROLE_LABELS = {"core": ("I", "The teaching"), "deepening": ("II", "Going deeper"), "application": ("III", "In practice")}
MIME = {".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css",
        ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf",
        ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml"}

esc = html.escape


# ---------------------------------------------------------------------------
# Registries
# ---------------------------------------------------------------------------

class Registries:
    """Lookup tables keyed by id, built from lists or dicts."""

    KEYS = ("saints", "works", "translations", "themes", "sayings", "days")

    def __init__(self, raw: dict[str, Any] | None = None, base_url: str = BASE_URL):
        raw = raw or {}
        self.base_url = base_url if base_url.endswith("/") else base_url + "/"
        for key in self.KEYS:
            setattr(self, key, _to_map(raw.get(key)))

    def as_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {k: list(getattr(self, k).values()) for k in self.KEYS}
        out["baseUrl"] = self.base_url
        return out


def _to_map(value: Any) -> dict[str, dict]:
    if not value:
        return {}
    if isinstance(value, dict):
        if all(isinstance(v, dict) for v in value.values()):
            return {str(k): v for k, v in value.items()}
        lists = [v for v in value.values() if isinstance(v, list)]
        if len(lists) == 1:
            value = lists[0]
    if isinstance(value, list):
        return {r["id"]: r for r in value if isinstance(r, dict) and r.get("id")}
    raise TypeError(f"cannot read registry of type {type(value).__name__}")


def _reg(registries: Registries | dict | None, base_url: str = BASE_URL) -> Registries:
    if isinstance(registries, Registries):
        return registries
    return Registries(registries, base_url)


# ---------------------------------------------------------------------------
# Text helpers (Python twin of share.js)
# ---------------------------------------------------------------------------

def saying_text(s: dict) -> str:
    return str(((s.get("excerpt") or {}).get("text")) or s.get("text") or "").strip()


def word_count(text: str) -> int:
    return len(text.split())


def display_person(s: dict, reg: Registries) -> dict | None:
    return reg.saints.get(s.get("speaker") or "") or reg.saints.get(s.get("saint") or "")


def display_name(s: dict, reg: Registries) -> str:
    p = display_person(s, reg)
    if p and p.get("name_line"):
        return p["name_line"]
    return s.get("saint_name") or str(s.get("speaker") or s.get("saint") or "")


def attribution_prefix(s: dict, reg: Registries) -> str | None:
    p = display_person(s, reg)
    return (p or {}).get("attribution_prefix") or None


def work_title(s: dict, reg: Registries) -> str:
    w = reg.works.get(s.get("work") or "") or {}
    return w.get("short_title") or w.get("title") or w.get("name") or s.get("work_title") or str(s.get("work") or "")


def page_text(s: dict) -> str:
    page = (s.get("excerpt") or {}).get("page") or {}
    ref = s.get("ref") or {}
    scheme = page.get("scheme") or "printed"
    num = page.get("printed") if page.get("printed") is not None else page.get("pdf")
    if num is None:
        return ""
    end = page.get("printed_end")
    end = end if end is not None and end != page.get("printed") else None
    rng = f"pp. {num}–{end}" if end is not None and scheme != "pdf-edition" else f"p. {num}"
    if scheme == "pdf-edition":
        return f"p. {page.get('pdf') if page.get('pdf') is not None else num} of this edition"
    if scheme == "ccel":
        return f"{rng} (CCEL edition)"
    if scheme == "mason":
        return f"{rng} (Mason)"
    return f"vol. {ref['volume']}, {rng}" if ref.get("volume") else rng


def citation(s: dict, reg: Registries) -> str:
    """"Work, Reference, page": the display citation, as in share.js."""
    if s.get("citation"):
        return s["citation"]
    ref = s.get("ref") or {}
    scheme = ((s.get("excerpt") or {}).get("page") or {}).get("scheme")
    page = page_text(s)
    head = ", ".join(x for x in (work_title(s, reg), ref.get("label")) if x)
    if not page:
        return head
    return f"{head} · {page}" if scheme == "pdf-edition" and ref.get("label") else f"{head}, {page}"


def translation_credit(s: dict, reg: Registries) -> str:
    t = reg.translations.get(s.get("translation") or "")
    if not t:
        return f"Translation: {s['translation_credit']}" if s.get("translation_credit") else ""
    if t.get("credit"):
        return t["credit"] if t["credit"].startswith("Translation") else f"Translation: {t['credit']}"
    who = t.get("translator") or t.get("publisher") or ""
    pub = ", ".join(str(x) for x in (t.get("publisher") if t.get("translator") else None, t.get("year")) if x)
    return f"Translation: {who}{f' ({pub})' if pub else ''}"


def theme_label(theme_id: str | None, reg: Registries) -> str:
    t = reg.themes.get(theme_id or "") or {}
    return t.get("label") or str(theme_id or "")


def day_of(s: dict, reg: Registries) -> dict | None:
    d = s.get("day")
    if isinstance(d, dict):
        return reg.days.get(d.get("id") or "") or d
    if d:
        return reg.days.get(d)
    for day in reg.days.values():
        if day.get("status", "published") == "published" and any(
                (x if isinstance(x, str) else x.get("id")) == s.get("id") for x in day.get("sayings") or []):
            return day
    return None


def saying_theme_label(s: dict, reg: Registries) -> str:
    d = day_of(s, reg)
    if d and d.get("theme"):
        return theme_label(d["theme"], reg)
    return theme_label((s.get("themes") or [None])[0], reg)


def day_sayings(day: dict, reg: Registries) -> list[dict]:
    out = []
    for ref in day.get("sayings") or []:
        sid = ref if isinstance(ref, str) else ref.get("id")
        rec = reg.sayings.get(sid)
        if rec is None:
            raise KeyError(f"saying {sid} of day {day.get('id')} is not registered")
        out.append(rec)
    return out


def first_sentence(text: str, limit: int = MAX_DESCRIPTION_SENTENCE) -> str | None:
    """The first complete sentence if it is `limit` characters or fewer, else None."""
    m = re.match(r"\s*(.+?[.!?][”’\"')\]]*)(?=\s|$)", text, flags=re.S)
    if not m:
        return None
    sentence = re.sub(r"\s+", " ", m.group(1)).strip()
    return sentence if len(sentence) <= limit else None


def saying_url(sid: str, reg: Registries) -> str:
    return f"{reg.base_url}s/{sid}/"


def day_url(did: str, reg: Registries) -> str:
    return f"{reg.base_url}d/{did}/"


# ---------------------------------------------------------------------------
# Meta tags
# ---------------------------------------------------------------------------

def saying_meta(s: dict, reg: Registries) -> dict[str, str]:
    name = display_name(s, reg)
    theme = saying_theme_label(s, reg)
    cite = citation(s, reg)
    sentence = first_sentence(saying_text(s)) if word_count(saying_text(s)) <= MAX_SHARED_SAYING_WORDS else None
    desc = f"“{sentence}” — {name}, {cite}" if sentence else f"{name}, {cite}"
    return {"title": f"{name} on {theme.lower()}", "description": desc, "url": saying_url(s["id"], reg)}


def day_meta(day: dict, reg: Registries) -> dict[str, str]:
    recs = day_sayings(day, reg)
    names = [display_name(s, reg) for s in recs]
    theme = theme_label(day.get("theme"), reg)
    desc = f"{theme}: {day.get('title', '')}."
    if recs:
        sentence = first_sentence(saying_text(recs[0]))
        if sentence:
            desc += f" “{sentence}” — {names[0]}"
    return {"title": f"{theme} — {', '.join(names)}", "description": desc, "url": day_url(day["id"], reg)}


def social_meta(meta: dict[str, str], image: dict | None, *, og_type: str = "article") -> str:
    tags = [
        ("property", "og:site_name", APP_NAME),
        ("property", "og:type", og_type),
        ("property", "og:locale", "en_GB"),
        ("property", "og:title", meta["title"]),
        ("property", "og:description", meta["description"]),
        ("property", "og:url", meta["url"]),
    ]
    if image:
        tags += [
            ("property", "og:image", image["url"]),
            ("property", "og:image:secure_url", image["url"]),
            ("property", "og:image:type", "image/png"),
            ("property", "og:image:width", str(image.get("width", OG_W))),
            ("property", "og:image:height", str(image.get("height", OG_H))),
            ("property", "og:image:alt", image.get("alt") or meta["title"]),
        ]
    tags += [
        ("name", "twitter:card", "summary_large_image" if image else "summary"),
        ("name", "twitter:title", meta["title"]),
        ("name", "twitter:description", meta["description"]),
    ]
    if image:
        tags += [("name", "twitter:image", image["url"]),
                 ("name", "twitter:image:alt", image.get("alt") or meta["title"])]
    return "\n".join(f'<meta {attr}="{esc(key)}" content="{esc(val)}">' for attr, key, val in tags)


# ---------------------------------------------------------------------------
# Share pages
# ---------------------------------------------------------------------------

def _template(app_dir: Path) -> str:
    return (app_dir / "templates" / "share.html").read_text(encoding="utf-8")


RAW_SLOTS = {"robots", "social_meta", "shell_head", "shell_body_start", "shell_body_end", "content"}


def fill_template(template: str, values: dict[str, str]) -> str:
    """Replace {{name}} slots. Raw slots are inserted as HTML; all others are escaped."""
    def sub(m: re.Match) -> str:
        key = m.group(1)
        if key not in values:
            raise KeyError(f"share template slot {{{{{key}}}}} has no value")
        val = values[key] or ""
        return val if key in RAW_SLOTS else esc(val)
    return re.sub(r"\{\{\s*([a-z_]+)\s*\}\}", sub, template)


def _figure(s: dict, reg: Registries, *, heading: str | None = None, hid: str | None = None, link_self: bool) -> str:
    person = display_person(s, reg) or {}
    prefix = attribution_prefix(s, reg)
    text = saying_text(s)
    paras = "".join(f"<p>{esc(p.strip())}</p>" for p in re.split(r"\n\s*\n|\n", text) if p.strip())
    parts = []
    if heading:
        parts.append(heading)
    parts.append(f'<blockquote class="nf-saying-text" cite="s/{esc(s["id"])}/">{paras}</blockquote>')
    cap = []
    if prefix:
        cap.append(f'<span class="nf-attr-prefix">{esc(prefix)}</span>')
    cap.append(f'<span class="nf-saint">{esc(display_name(s, reg))}</span>')
    if person.get("descriptor"):
        cap.append(f'<span class="nf-descriptor">{esc(person["descriptor"])}</span>')
    cap.append(f'<cite class="nf-citation">{esc(citation(s, reg))}</cite>')
    credit = translation_credit(s, reg)
    if credit:
        cap.append(f'<span class="nf-credit">{esc(credit)}</span>')
    if link_self:
        cap.append(f'<a class="nf-saying-link" href="s/{esc(s["id"])}/">This saying on its own page</a>')
    parts.append(f'<figcaption>{" ".join(cap)}</figcaption>')
    labelled = f' aria-labelledby="{hid}"' if hid else ""
    return f'<figure class="nf-saying" data-saying="{esc(s["id"])}"{labelled}>{"".join(parts)}</figure>'


def _meditation_paragraph(text: str, day: dict, reg: Registries) -> str:
    med = day.get("meditation") or {}
    scripture = {x.get("id"): x for x in med.get("scripture") or []}
    fathers = {x.get("id"): x for x in med.get("fathers") or []}
    out, pos = [], 0
    for m in re.finditer(r"\[\[([sf]\d+)\]\]", text):
        out.append(esc(text[pos:m.start()]))
        key = m.group(1)
        if key in scripture:
            sc = scripture[key]
            quote = sc.get("quote")
            ref = esc(sc.get("ref", ""))
            out.append(f'<q class="nf-scripture">{esc(quote)}</q> <cite>({ref})</cite>' if quote else f"<cite>({ref})</cite>")
        elif key in fathers:
            f = fathers[key]
            rec = reg.sayings.get(f.get("saying") or "")
            if f.get("mode") == "quote" and rec:
                out.append(f'<q class="nf-father-quote">{esc(saying_text(rec))}</q> '
                           f'<cite>({esc(display_name(rec, reg))}, {esc(citation(rec, reg))})</cite>')
            else:
                who = (reg.saints.get(f.get("saint") or "") or {}).get("name_line") or f.get("saint") or ""
                label = (f.get("ref") or {}).get("label") or ""
                wt = (reg.works.get(f.get("work") or "") or {}).get("title") or ""
                out.append(f"<cite>({esc(', '.join(x for x in (who, wt, label) if x))})</cite>")
        pos = m.end()
    out.append(esc(text[pos:]))
    return "".join(out)


def day_content(day: dict, reg: Registries) -> str:
    recs = day_sayings(day, reg)
    theme_id = day.get("theme") or ""
    theme = theme_label(theme_id, reg)
    names = [display_name(s, reg) for s in recs]
    h = [
        '<article class="nf-day">',
        f'<p class="nf-dateline">A day on {esc(theme.lower())}</p>',
        f'<p class="nf-theme-label"><a href="theme/{esc(theme_id)}/">{esc(theme)}</a></p>',
        f'<h1 class="nf-day-title">{esc(day.get("title", ""))}</h1>',
        f'<p class="nf-voices">Three voices: {esc(", ".join(names))}</p>',
        '<section class="nf-sayings" aria-label="The three sayings">',
    ]
    for i, (ref, s) in enumerate(zip(day.get("sayings") or [], recs)):
        role = (ref.get("role") if isinstance(ref, dict) else None) or ("core", "deepening", "application")[min(i, 2)]
        numeral, label = ROLE_LABELS.get(role, (("I", "II", "III")[min(i, 2)], role.title()))
        if i == 0 and day.get("feast_for"):
            label += " · on his feast"
        hid = f"nf-saying-{i + 1}"
        heading = (f'<h2 class="nf-role" id="{hid}"><span class="nf-sr">Saying {i + 1} of {len(recs)}, </span>'
                   f'<span aria-hidden="true">{numeral} · </span>{esc(label)}</h2>')
        if i:
            h.append('<p class="nf-ornament" aria-hidden="true">· ✠ ·</p>')
        h.append(_figure(s, reg, heading=heading, hid=hid, link_self=True))
    h.append("</section>")
    if day.get("context_note"):
        h.append(f'<section class="nf-context"><h2>Context</h2><p>{esc(day["context_note"])}</p></section>')
    med = day.get("meditation") or {}
    if med.get("paragraphs"):
        paras = "".join(f"<p>{_meditation_paragraph(p, day, reg)}</p>" for p in med["paragraphs"])
        h.append('<aside class="nf-meditation" aria-labelledby="nf-med-h"><h2 id="nf-med-h">For Meditation</h2>'
                 f'<p class="nf-our-words">Written for this app as an aid to reflection</p>{paras}</aside>')
    if day.get("question"):
        h.append(f'<section class="nf-question"><h2>For today</h2><p>{esc(day["question"])}</p></section>')
    h.append(f'<p class="nf-more"><a href="theme/{esc(theme_id)}/">More on {esc(theme.lower())}</a></p>')
    h.append("</article>")
    return "\n".join(h)


def saying_content(s: dict, reg: Registries) -> str:
    day = day_of(s, reg)
    h = ['<article class="nf-saying-view">', _figure(s, reg, link_self=False)]
    if day:
        theme_id = day.get("theme") or ""
        others = [o for o in day_sayings(day, reg) if o.get("id") != s.get("id")]
        links = " and ".join(f'<a href="s/{esc(o["id"])}/">{esc(display_name(o, reg))}</a>' for o in others)
        h.append(f'<p class="nf-voices">One of three voices on '
                 f'<a href="theme/{esc(theme_id)}/">{esc(theme_label(theme_id, reg).lower())}</a>'
                 f'{": " + links if links else ""}.</p>')
        h.append(f'<p class="nf-day-link"><a href="d/{esc(day["id"])}/">Read the whole day and its meditation</a></p>')
    h.append("</article>")
    return "\n".join(h)


def render_share_page(kind: str, record: dict, registries: Registries | dict, *, image: dict | None = None,
                      shell: dict[str, str] | None = None, base_path: str = BASE_PATH,
                      app_dir: Path = APP_DIR) -> str:
    """A pre-rendered /d/<id>/ or /s/<id>/ page with full Open Graph and Twitter tags.

    `image` is an entry from build() (or any {"url", "width", "height", "alt"});
    `shell` supplies the app shell's own blocks: shell_head (CSS, manifest,
    icons, CSP, boot script), shell_body_start and shell_body_end.
    """
    reg = _reg(registries)
    if record.get("status") == "withdrawn":
        return render_tombstone(kind, record["id"], reg, shell=shell, base_path=base_path, app_dir=app_dir)
    if kind == "day":
        meta, content = day_meta(record, reg), day_content(record, reg)
    elif kind == "saying":
        meta, content = saying_meta(record, reg), saying_content(record, reg)
    else:
        raise ValueError(f"unknown share page kind {kind!r}")
    shell = shell or {}
    return fill_template(_template(app_dir), {
        "base_path": base_path, "title": f"{meta['title']} — {APP_NAME}", "description": meta["description"],
        "robots": "", "canonical": meta["url"], "social_meta": social_meta(meta, image),
        "shell_head": shell.get("shell_head", ""), "shell_body_start": shell.get("shell_body_start", ""),
        "shell_body_end": shell.get("shell_body_end", ""), "kind": kind, "id": record["id"], "content": content,
    })


def render_tombstone(kind: str, item_id: str, registries: Registries | dict | None = None, *,
                     shell: dict[str, str] | None = None, base_path: str = BASE_PATH, app_dir: Path = APP_DIR) -> str:
    """The page kept (with status 200) for a withdrawn ID: noindex, no saying text."""
    reg = _reg(registries)
    noun = "day" if kind == "day" else "saying"
    url = day_url(item_id, reg) if kind == "day" else saying_url(item_id, reg)
    meta = {"title": f"This {noun} is no longer available", "url": url,
            "description": f"This {noun} has been withdrawn from {APP_NAME}. Today's reading is waiting."}
    content = (f'<article class="nf-tombstone"><h1>This {noun} is no longer available</h1>'
               f'<p>It has been withdrawn from {APP_NAME}.</p>'
               f'<p><a href="./">Go to today’s reading</a></p></article>')
    shell = shell or {}
    return fill_template(_template(app_dir), {
        "base_path": base_path, "title": f"{meta['title']} — {APP_NAME}", "description": meta["description"],
        "robots": '<meta name="robots" content="noindex">', "canonical": url,
        "social_meta": social_meta(meta, None, og_type="website"),
        "shell_head": shell.get("shell_head", ""), "shell_body_start": shell.get("shell_body_start", ""),
        "shell_body_end": shell.get("shell_body_end", ""), "kind": f"{kind}-tombstone", "id": item_id,
        "content": content,
    })


# ---------------------------------------------------------------------------
# Chromium session running the device code
# ---------------------------------------------------------------------------

def discover_fonts(app_dir: Path = APP_DIR) -> dict[str, list[str]]:
    """Find the bundled card fonts in app/fonts/ by file name. Missing roles are empty."""
    found: dict[str, list[str]] = {"saying": [], "body": [], "bodyItalic": []}
    fonts = app_dir / "fonts"
    if not fonts.is_dir():
        return found
    files = sorted(p for p in fonts.iterdir() if p.suffix.lower() in (".woff2", ".woff", ".ttf", ".otf"))
    files.sort(key=lambda p: (p.suffix.lower() != ".woff2", p.name))
    for p in files:
        n = p.name.lower().replace("-", "").replace("_", "")
        url = f"{RENDER_ORIGIN}/fonts/{p.name}"
        if "garamond" in n and "italic" not in n:
            found["saying"].append(url)
        elif "literata" in n and "italic" in n:
            found["bodyItalic"].append(url)
        elif "literata" in n:
            found["body"].append(url)
    return found


class _Session:
    """One Chromium page with og.html loaded and content registered."""

    def __init__(self, registries: Registries, app_dir: Path = APP_DIR):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as exc:  # pragma: no cover - depends on the environment
            raise RuntimeError("Playwright is required for OG images and the card precheck "
                               "(pip install playwright && playwright install chromium)") from exc
        self.app_dir = app_dir.resolve()
        self._pw = sync_playwright().start()
        try:
            self._browser = self._pw.chromium.launch()
            self.page = self._browser.new_page(viewport={"width": OG_W, "height": OG_H})
            self.page.route(f"{RENDER_ORIGIN}/**", self._serve)
            self.page.goto(f"{RENDER_ORIGIN}/templates/og.html")
            self.page.wait_for_function("window.nfOgReady === true")
            self.fonts = discover_fonts(self.app_dir)
            self.font_status = self.page.evaluate(
                "(a) => window.nfOg.init(a)", {"registries": registries.as_json(), "fonts": self.fonts})
        except Exception:
            self.close()
            raise

    def _serve(self, route, request):
        rel = urlparse(request.url).path.lstrip("/")
        target = (self.app_dir / rel).resolve()
        if self.app_dir not in target.parents or not target.is_file():
            route.fulfill(status=404, body="not found")
            return
        ctype = MIME.get(target.suffix.lower()) or mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        route.fulfill(status=200, body=target.read_bytes(), headers={"content-type": ctype})

    def close(self):
        try:
            if getattr(self, "_browser", None):
                self._browser.close()
        finally:
            self._pw.stop()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def _code_hash(app_dir: Path, fonts: dict[str, list[str]]) -> str:
    h = hashlib.sha256(CODE_VERSION.encode())
    for rel in CODE_FILES:
        h.update((app_dir / rel).read_bytes())
    for role in sorted(fonts):
        for url in fonts[role]:
            h.update(role.encode())
            h.update((app_dir / "fonts" / url.rsplit("/", 1)[-1]).read_bytes())
    return h.hexdigest()


def _png_size(data: bytes) -> tuple[int, int]:
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")


def _shrink_png(data: bytes) -> bytes:
    """Quantise to a 256-colour palette PNG (text on flat parchment survives this well)."""
    try:
        from PIL import Image
    except ImportError as exc:  # pragma: no cover
        raise RuntimeError("an OG image exceeded 300 KB and Pillow is not installed to shrink it") from exc
    img = Image.open(io.BytesIO(data)).convert("RGB")
    out = io.BytesIO()
    img.quantize(colors=256, method=Image.Quantize.MEDIANCUT).save(out, format="PNG", optimize=True)
    return out.getvalue()


def _alt(kind: str, inp: dict, mode: str) -> str:
    if kind == "day":
        names = inp.get("names") or []
        joined = ", ".join(names[:-1]) + (f" and {names[-1]}" if len(names) > 1 else (names[0] if names else ""))
        return f"{inp.get('themeLabel')}: {inp.get('title')}. Sayings of {joined}. {APP_NAME}."
    if mode == "full":
        return f"A saying of {inp.get('name')} on {str(inp.get('themeLabel', '')).lower()}, with its citation. {APP_NAME}."
    return f"{inp.get('name')} on {str(inp.get('themeLabel', '')).lower()}. {APP_NAME}."


def build(items: Iterable[dict], registries: Registries | dict | None = None, *, out_dir: Path | str = ROOT / "site",
          cache_dir: Path | str = ROOT / ".cache" / "og", app_dir: Path | str = APP_DIR,
          base_url: str = BASE_URL) -> dict[str, dict]:
    """Render the OG image of every item. Returns {id: image entry}.

    Images go to <out_dir>/og/<id>.<sha8>.png (sha8 of the PNG bytes); renders
    are cached in cache_dir keyed by the drawn input, the drawing code and the
    fonts, so unchanged items are not re-rendered. An entry is
    {"path", "url", "width", "height", "bytes", "mode" ("day"|"full"|"fallback"),
     "alt", "cached"}.
    """
    items = list(items)
    reg = _reg(registries, base_url)
    app_dir, out_dir, cache_dir = Path(app_dir), Path(out_dir), Path(cache_dir)
    og_dir = out_dir / "og"
    og_dir.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)
    results: dict[str, dict] = {}
    if not items:
        return results
    with _Session(reg, app_dir) as session:
        code = _code_hash(app_dir, session.fonts)
        for item in items:
            kind, record = item["kind"], item["record"]
            if kind not in ("day", "saying"):
                raise ValueError(f"unknown OG item kind {kind!r}")
            if record.get("status") == "withdrawn":
                continue
            inp = session.page.evaluate("([k, r]) => window.nfOg.input(k, r)", [kind, record])
            key = hashlib.sha256((code + session.font_status + json.dumps([kind, inp], sort_keys=True))
                                 .encode()).hexdigest()[:24]
            cached_png, cached_meta = cache_dir / f"{key}.png", cache_dir / f"{key}.json"
            cached = cached_png.is_file() and cached_meta.is_file()
            if cached:
                data = cached_png.read_bytes()
                mode = json.loads(cached_meta.read_text())["mode"]
            else:
                drawn = session.page.evaluate("([k, r]) => window.nfOg.render(k, r)", [kind, record])
                data = base64.b64decode(drawn["dataUrl"].split(",", 1)[1])
                mode = drawn["mode"]
                if len(data) >= MAX_OG_BYTES:
                    data = _shrink_png(data)
                if len(data) >= MAX_OG_BYTES:
                    raise RuntimeError(f"OG image for {record['id']} is {len(data)} bytes (limit {MAX_OG_BYTES})")
                cached_png.write_bytes(data)
                cached_meta.write_text(json.dumps({"mode": mode, "id": record["id"]}))
            if _png_size(data) != (OG_W, OG_H):
                raise RuntimeError(f"OG image for {record['id']} is not {OG_W}x{OG_H}")
            sha8 = hashlib.sha256(data).hexdigest()[:8]
            name = f"{record['id']}.{sha8}.png"
            for stale in og_dir.glob(f"{record['id']}.*.png"):
                if stale.name != name and re.fullmatch(re.escape(record["id"]) + r"\.[0-9a-f]{8}\.png", stale.name):
                    stale.unlink()
            (og_dir / name).write_bytes(data)
            results[record["id"]] = {
                "path": f"og/{name}", "url": f"{reg.base_url}og/{name}", "width": OG_W, "height": OG_H,
                "bytes": len(data), "mode": mode, "alt": _alt(kind, inp, mode), "cached": cached,
            }
    return results


# ---------------------------------------------------------------------------
# Card-fit precheck
# ---------------------------------------------------------------------------

def precheck(registries: Registries | dict, *, app_dir: Path | str = APP_DIR) -> dict[str, Any]:
    """Run cardlayout.js in Chromium for every published main saying and day.

    Returns {"fonts", "sayings": {id: {"square", "portrait"}}, "days": {id: {"portrait"}},
             "summary": {"sayings", "square", "portrait", "days", "theme_cards", "theme_card_rate"}}.
    """
    reg = _reg(registries)
    sayings = [s for s in reg.sayings.values()
               if s.get("status", "published") == "published" and s.get("use", "main") == "main"]
    days = [d for d in reg.days.values() if d.get("status", "published") == "published"]
    with _Session(reg, Path(app_dir)) as session:
        res = session.page.evaluate("([s, d]) => window.nfOg.precheck(s, d)", [sayings, days])
        fonts = session.font_status
    n_days = len(res["days"])
    theme = sum(1 for v in res["days"].values() if v.get("portrait"))
    summary = {
        "sayings": len(res["sayings"]),
        "square": sum(1 for v in res["sayings"].values() if v.get("square")),
        "portrait": sum(1 for v in res["sayings"].values() if v.get("portrait")),
        "days": n_days, "theme_cards": theme,
        "theme_card_rate": round(theme / n_days, 4) if n_days else 0.0,
    }
    return {"fonts": fonts, "sayings": res["sayings"], "days": res["days"], "summary": summary}


def apply_precheck(content: dict[str, Any], result: dict[str, Any]) -> None:
    """Store the computed `card` and `theme_card` fields on compiled display records."""
    for s in _to_map(content.get("sayings")).values():
        if s["id"] in result["sayings"]:
            s["card"] = dict(result["sayings"][s["id"]])
    for d in _to_map(content.get("days")).values():
        if d["id"] in result["days"]:
            d["theme_card"] = dict(result["days"][d["id"]])


def precheck_report(result: dict[str, Any]) -> str:
    s = result["summary"]
    pct = lambda a, b: f"{(100 * a / b):.1f}%" if b else "n/a"  # noqa: E731
    lines = [
        f"Card-fit precheck (fonts: {result['fonts']})",
        f"  single cards: {s['sayings']} sayings; square fits {s['square']} ({pct(s['square'], s['sayings'])}), "
        f"portrait fits {s['portrait']} ({pct(s['portrait'], s['sayings'])})",
        f"  theme card:   {s['theme_cards']} of {s['days']} days ({pct(s['theme_cards'], s['days'])}); "
        "expected 20-35%, reported only, never optimised for",
    ]
    if result["fonts"] != "bundled":
        lines.append("  WARNING: bundled fonts were not all found in app/fonts/; results use a fallback serif")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Content loading and CLI
# ---------------------------------------------------------------------------

def load_content(path: Path | str) -> dict[str, Any]:
    """Read content/ (records + registries) or a single compiled JSON file."""
    path = Path(path)
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, Any] = {}
    for key in ("sayings", "days"):
        d = path / key
        out[key] = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(d.glob("*.json"))] if d.is_dir() else []
    for key in ("saints", "works", "translations", "themes"):
        f = path / f"{key}.json"
        out[key] = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else []
    return out


def items_from(reg: Registries) -> list[dict]:
    items = [{"kind": "day", "record": d} for d in reg.days.values()]
    items += [{"kind": "saying", "record": s} for s in reg.sayings.values() if s.get("use", "main") == "main"]
    return items


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p1 = sub.add_parser("precheck", help="card-fit precheck in Chromium")
    p1.add_argument("--content", default=str(ROOT / "content"))
    p1.add_argument("--out", help="write the JSON result here")
    p2 = sub.add_parser("build", help="render OG images")
    p2.add_argument("--content", default=str(ROOT / "content"))
    p2.add_argument("--site", default=str(ROOT / "site"))
    p2.add_argument("--cache", default=str(ROOT / ".cache" / "og"))
    p2.add_argument("--base-url", default=BASE_URL)
    args = ap.parse_args(argv)

    if args.cmd == "precheck":
        result = precheck(load_content(args.content))
        if args.out:
            Path(args.out).parent.mkdir(parents=True, exist_ok=True)
            Path(args.out).write_text(json.dumps(result, indent=1, sort_keys=True))
        print(precheck_report(result))
        return 0
    reg = Registries(load_content(args.content), args.base_url)
    res = build(items_from(reg), reg, out_dir=args.site, cache_dir=args.cache, base_url=args.base_url)
    fresh = sum(1 for v in res.values() if not v["cached"])
    print(f"OG images: {len(res)} ({fresh} rendered, {len(res) - fresh} from cache); "
          f"largest {max((v['bytes'] for v in res.values()), default=0)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
