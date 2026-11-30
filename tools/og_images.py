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

sys.path.insert(0, str(Path(__file__).resolve().parent))
import day_rules  # noqa: E402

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
CODE_VERSION = "og-2-palette"  # bump to invalidate the OG cache when this file's drawing rules change
CODE_FILES = ("templates/og.html", "js/core/cardlayout.js", "js/core/roles.js", "js/ui/card.js", "js/ui/share.js")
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


# --- citation rules: Python twin of app/js/core/citation.js ------------------

_LOCATOR_WORDS = re.compile(
    r"\b(?:book|part|ch|chapter|homily|step|letter|discourse|conference|reflection|question|introduction|prologue|"
    r"epilogue|saying)\b|[§¶]", re.I)


def _norm(t: Any) -> str:
    return re.sub(r"\s+", " ", str(t or "").lower()).strip()


def _title_needles(work: dict | None) -> list[str]:
    out: list[str] = []
    for t in ((work or {}).get("title"), (work or {}).get("short_title")):
        if not t:
            continue
        words = str(t).strip().split()
        for n in range(len(words), 0, -1):
            full = n == len(words)
            if not full and (n < 3 or n / len(words) < 0.6):
                break
            cand = _norm(re.sub(r"[\s,:;.]+$", "", " ".join(words[:n])))
            if cand and cand not in out:
                out.append(cand)
    return sorted(out, key=len, reverse=True)


def _strip_author(label: str, names: list[str], kind: str | None) -> str:
    out = label
    for n in names:
        if not n:
            continue
        name = re.escape(str(n).strip())
        out = re.sub(rf"\s*\({name}\)\s*$", "", out, flags=re.I).strip()
        lead = re.match(rf"^{name}(?:,\s*|\s+)(.+)$", out, flags=re.I)
        if lead:
            rest = lead.group(1).strip()
            out = rest
    return out


def clean_label(label: Any, work: dict | None, names: list[str] | None = None, kind: str | None = None) -> str | None:
    """The reference part of ref.label, without the work title or the author (citation.js cleanLabel)."""
    raw = re.sub(r"\s+", " ", str(label or "")).strip()
    if not raw:
        return None
    if work:
        low = raw.lower()
        for needle in _title_needles(work):
            i, hit = low.find(needle), -1
            while i != -1:
                ok_before = i == 0 or re.search(r",\s*$", raw[:i]) is not None
                nxt = raw[i + len(needle):i + len(needle) + 1]
                ok_after = nxt == "" or re.match(r"[\s,:;.)]", nxt) is not None
                if ok_before and ok_after:
                    hit = i
                    break
                i = low.find(needle, i + 1)
            if hit == -1:
                continue
            rest = re.sub(r"^[\s,:;.\u2013\u2014-]+", "", raw[hit + len(needle):]).strip()
            if not rest:
                return None
            m = re.match(r"^(.*?)[\s,]+(\d+(?:\.\d+)*)$", rest)
            if m and m.group(1) and not _LOCATOR_WORDS.search(m.group(1)):
                rest = m.group(2)
            raw = rest
            break
    raw = _strip_author(raw, names or [], kind)
    return raw or None


def _work_title(work: dict | None, fallback: str = "") -> str:
    w = work or {}
    return w.get("short_title") or w.get("title") or w.get("name") or fallback or ""


def _work_full_title(work: dict | None, fallback: str = "") -> str:
    w = work or {}
    return w.get("title") or w.get("short_title") or w.get("name") or fallback or ""


def _title_without_author(title: str, names: list[str]) -> str:
    for n in names:
        if not n:
            continue
        m = re.match(rf"^{re.escape(str(n).strip())},\s*(.+)$", title, flags=re.I)
        if m:
            return m.group(1)
    return title


def editor_names(person: dict | None, work: dict | None) -> str:
    if not person:
        return ""
    ed = person.get("editors")
    if isinstance(ed, list) and ed:
        return f"{', '.join(ed[:-1])} and {ed[-1]}" if len(ed) > 1 else ed[0]
    if isinstance(ed, str) and ed.strip():
        return ed.strip()
    titles = [_norm(t) for t in ((work or {}).get("title"), (work or {}).get("short_title")) if t]
    name = person.get("name_line") or ""
    if name and _norm(name) not in titles:
        return name
    m = re.match(r"^\s*(?:ed\.|edited by|eds\.)\s*(.+)$", person.get("descriptor") or "", flags=re.I)
    if m:
        return m.group(1).strip()
    return name


def _is_editor_descriptor(d: str | None) -> bool:
    return re.match(r"^\s*(?:ed\.|eds\.|edited by)", d or "", flags=re.I) is not None


def attribution(person: dict | None, *, host: dict | None = None, work: dict | None = None, fallback_name: str = "") -> dict:
    if person and person.get("kind") == "editors":
        return {"prefix": "Edited by", "name": editor_names(person, work),
                "descriptor": None if _is_editor_descriptor(person.get("descriptor")) else (person.get("descriptor") or None),
                "descriptor_short": person.get("descriptor_short") or None, "editors": True}
    prefix = (person or {}).get("attribution_prefix") or None
    if not prefix and host and person and host.get("id") != person.get("id") and host.get("name_line"):
        prefix = f"As recounted by {host['name_line']}"
    return {"prefix": prefix, "name": (person or {}).get("name_line") or fallback_name or "",
            "descriptor": (person or {}).get("descriptor") or None,
            "descriptor_short": (person or {}).get("descriptor_short") or (person or {}).get("era") or None,
            "editors": False}


def person_with_prefix(prefix: str | None, name: str) -> str:
    p = str(prefix or "").strip()
    if not p:
        return name
    if re.search(r"\b(to|by)$", p, flags=re.I):
        return f"{p} {name}"
    return f"{name}, {p[0].lower()}{p[1:]}"


def name_forms(person: dict | None) -> list[str]:
    if not person:
        return []
    out = [x for x in [person.get("name_line"), *(person.get("aliases") or [])] if x]
    bare = re.sub(r"^(?:St|Saint|Abba|Fr|Pope|Amma)\s+", "", str(person.get("name_line") or ""))
    if bare and bare != person.get("name_line"):
        out.append(bare)
    return out


_ROMAN = [(1000, "M"), (900, "CM"), (500, "D"), (400, "CD"), (100, "C"), (90, "XC"), (50, "L"), (40, "XL"),
          (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")]


def roman(n: Any) -> str:
    try:
        x = int(n)
    except (TypeError, ValueError):
        return str(n)
    if x <= 0 or str(x) != str(n).strip():
        return str(n)
    out = ""
    for v, r in _ROMAN:
        while x >= v:
            out += r
            x -= v
    return out


def page_text(s: dict, work: dict | None = None) -> str:
    """The page, only where the owner's copy has printed pages (citation.js pageText)."""
    page = (s.get("excerpt") or {}).get("page") or {}
    if (page.get("scheme") or "printed") != "printed" or page.get("printed") is None:
        return ""
    end = page.get("printed_end")
    if end is not None and end != page.get("printed"):
        return f"pp. {page['printed']}–{end}"
    return f"p. {page['printed']}"


def _T(text: Any) -> dict:
    return {"text": str(text)}


def _I(text: Any) -> dict:
    return {"text": str(text), "i": True}


def _num(x: Any) -> Any:
    return None if x is None or x == "" else x


_BOOK_TITLES = {
    "ward": "Sayings of the Desert Fathers", "ladder": "The Ladder", "isaac": "Ascetical Homilies", "cassian": "Conferences",
    "macarius": "Fifty Spiritual Homilies", "silouan": "St Silouan the Athonite", "theophan_spiritual_life": "The Spiritual Life",
    "arena": "The Arena", "unseen_warfare": "Unseen Warfare", "isaiah_scetis": "Ascetic Discourses", "matthew": "Orthodox Prayer Life",
}


def _cite_title(work: dict | None, s: dict) -> str:
    if work and work.get("cite_title"):
        return work["cite_title"]
    book = work and (work.get("book") or work.get("id"))
    if book in _BOOK_TITLES:
        return _BOOK_TITLES[book]
    return _work_title(work, s.get("work_title") or str(s.get("work") or ""))


def _join(section: Any) -> list[dict]:
    if section is None or section == "":
        return []
    return [_T(f" {section}")] if re.match(r"\d|[IVXL]+\.\d", str(section)) else [_T(f", {section}")]


def _reference_parts(s: dict, work: dict | None, person: dict | None) -> tuple[list[dict], Any]:
    ref = s.get("ref") or {}
    book = (work.get("book") or work.get("id")) if work else None
    title = _cite_title(work, s)
    label = str(ref.get("label") or "").strip()
    n, para = _num(ref.get("number")), _num(ref.get("paragraph"))
    dotted = (f"{n}.{para}" if para is not None else f"{n}") if n is not None else None
    if book == "philokalia":
        sec = clean_label(label, work, name_forms(person), ref.get("kind"))
        return [_T(work.get("short_title") or work.get("title")), *_join(sec)], ref.get("volume")
    if book == "ward":
        sec = re.sub(r"^(?:Abba|Amma|St|Saint)\s+", "", label)
        first = str(ref.get("abba") or "").split("-")[0]
        if first and first.lower() not in sec.lower():
            sec = f"{first[0].upper()}{first[1:]}, {sec}"
        return [_I(title), *_join(sec or None)], None
    if book == "ladder":
        m = re.match(r"^Step\s+(\d+)[.,]\s*(\d+)$", label)
        sec = f"Step {m.group(1)}.{m.group(2)}" if m else (label or (f"Step {dotted}" if dotted else None))
        return [_I(title), *_join(sec)], None
    if book in ("isaac", "isaiah_scetis"):
        return [_I(title), *_join(n)], None
    if book == "cassian":
        parts = [_I(title), *_join(dotted if dotted else label)]
        who = re.search(r"\(([^)]+)\)\s*$", label)
        if who and not any(x.lower() == who.group(1).lower() for x in name_forms(person)):
            parts.append(_T(f" ({who.group(1)})"))
        return parts, None
    if book == "macarius":
        return [_I(title), *_join(dotted if dotted else label)], None
    if book == "theophan_spiritual_life":
        return [_I(title), *_join(f"Letter {n}" if n is not None else label)], None
    if book == "arena":
        return [_I(title), *_join(label or None)], None
    if book == "unseen_warfare":
        part = _num(ref.get("part"))
        return [_I(title), *_join(f"{roman(part)}.{n}" if part is not None and n is not None else label)], None
    if book == "mark_counsels":
        m = re.match(r"^(.*?),\s*(Part .+|\S+ Question)$", label) or re.match(r"^(.*?)\s+(\d+(?:\.\d+)*)$", label)
        if m:
            return [_I(m.group(1)), *_join(m.group(2))], None
        return [_I(label or title)], None
    if book == "chryssavgis":
        return [_I("Reflections"), *_join(n), _T(" (in Chryssavgis, "), _I("In the Heart of the Desert"), _T(")")], None
    if re.match(r"^shen_", book or ""):
        return [_I(title)], None
    return [_I(title), *_join(clean_label(label, work, name_forms(person), ref.get("kind")))], None


_TR_SHORT = {
    "philokalia-pswe": "Palmer, Sherrard & Ware", "isaac-htm-1984": "Holy Transfiguration Monastery",
    "ladder-moore-1959": "Moore", "matthew-svs-2003": "Monastery of St Macarius", "ward-1975": "Ward",
    "cassian-gibson-1894": "Gibson", "macarius-mason-1921": "Mason", "silouan-edmonds-1999": "Edmonds",
    "chryssavgis-2003": "Chryssavgis", "arena-lazarus-2012": "Archimandrite Lazarus", "theophan-dockham-1995": "Dockham",
    "mark-vivian-casiday-2009": "Vivian & Casiday", "isaiah-chryssavgis-penkett-2002": "Chryssavgis & Penkett",
    "shenouda-spirit-copt-1998": "E. & R. Bassilious",
}


def _and_list(xs: list[str]) -> str:
    return f"{', '.join(xs[:-1])} & {xs[-1]}" if len(xs) > 1 else (xs[0] if xs else "")


def surnames(translator: Any) -> str:
    people = [x.strip() for x in re.split(r"\s*,\s*|\s+and\s+|\s*&\s*", re.sub(r"\([^)]*\)", " ", str(translator or ""))) if x.strip()]
    out = []
    for p in people:
        if re.search(r"\b(?:Monastery|Brotherhood|Press|Society)\b", p) or re.fullmatch(r"[A-Z.]+", p):
            out.append(p)
            continue
        words = [w for w in p.split() if not re.fullmatch(r"SLG|OSB|SJ|Fr\.?|Dr\.?", w)]
        out.append(words[-1])
    return _and_list(out)


def editors_short(names: Any) -> str:
    people = [x.strip() for x in re.split(r"\s*,\s*|\s+and\s+|\s*&\s*", str(names or "")) if x.strip()]
    all_saints = len(people) > 1 and all(re.match(r"^(?:St|Saint)\s", p) for p in people)
    short = [re.sub(r"^(?:St|Saint)\s+", "", p).split()[0] for p in people]
    lst = _and_list(short)
    return f"Sts {lst}" if all_saints else lst


def translator_line(translation: dict | None, person: dict | None = None, work: dict | None = None) -> str:
    if translation is not None and "credit" in translation:
        c = translation.get("credit")
        if not c:
            return ""
        if re.match(r"^(?:tr|ed)\. ", c):
            return c
    if person and person.get("kind") == "editors":
        return f"ed. {editors_short(editor_names(person, work))}"
    if not translation:
        return ""
    who = translation.get("cite_short") or _TR_SHORT.get(translation.get("id") or "") or surnames(translation.get("translator"))
    return f"tr. {who}" if who else ""


def legacy_label(book: Any, label: str) -> str:
    """Old-style labels in the short form the templates expect (citation.js legacyLabel)."""
    pats = [
        ("cassian", r"^Conference\s+(\d+),\s*ch\.\s*(\d+)(.*)$", lambda m: f"{m.group(1)}.{m.group(2)}{m.group(3)}"),
        ("macarius", r"^Homily\s+(\d+),\s*§\s*(\d+)$", lambda m: f"{m.group(1)}.{m.group(2)}"),
        ("isaiah_scetis", r"^Discourse\s+(\d+)$", lambda m: m.group(1)),
        ("isaac", r"^Homily\s+(\d+)(?:,.*)?$", lambda m: m.group(1)),
        ("unseen_warfare", r"^Part\s+(\d+),\s*ch\.\s*(\d+)$", lambda m: f"{roman(int(m.group(1)))}.{m.group(2)}"),
        ("ward", r"^(?:Abba|Amma)\s+(.+)$", lambda m: m.group(1)),
        ("ladder", r"^Step\s+(\d+),\s*(\d+)$", lambda m: f"Step {m.group(1)}.{m.group(2)}"),
    ]
    for b, pat, fn in pats:
        if book == b:
            m = re.match(pat, label)
            if m:
                return fn(m)
    return label


def is_template(t: Any) -> bool:
    return isinstance(t, str) and re.search(r"\{(?:title|label|pages)\}", t) is not None


def render_template(template: str, *, title: str = "", label: str = "", pages: str = "") -> list[dict]:
    values = {"title": title, "label": label, "pages": pages}
    t = str(template)
    for k in ("label", "pages", "title"):
        if not values[k]:
            t = re.sub(r"(?:,\s*|\s+)?(\*?)\{" + k + r"\}(\*?)", lambda m: "" if (m.group(1) and m.group(2)) else m.group(1) + m.group(2), t)
    t = re.sub(r"\{(title|label|pages)\}", lambda m: values[m.group(1)], t)
    parts, last = [], 0
    for m in re.finditer(r"\*([^*]+)\*", t):
        if m.start() > last:
            parts.append(_T(t[last:m.start()]))
        parts.append(_I(m.group(1)))
        last = m.end()
    if last < len(t):
        parts.append(_T(t[last:]))
    return [p for p in parts if p["text"] != ""]


def _text(parts: list[dict]) -> str:
    return "".join(p["text"] for p in parts)


def credit(s: dict, reg: Registries) -> dict:
    """Name line, line 1 and line 2 (citation.js credit), in the binding CITATION_FORMAT."""
    person = display_person(s, reg)
    host = reg.saints.get(s.get("saint") or "") if s.get("speaker") else None
    work = reg.works.get(s.get("work") or "")
    translation = reg.translations.get(s.get("translation") or "")
    a = attribution(person, host=host, work=work, fallback_name=s.get("saint_name") or str(s.get("speaker") or s.get("saint") or ""))
    page = page_text(s)
    if work and is_template(work.get("citation")):
        title = work.get("short_title") or work.get("title") or ""
        label = legacy_label(work.get("book") or work.get("id"), str((s.get("ref") or {}).get("label") or "").strip())
        if label and any(_norm(x) == _norm(label) for x in (work.get("title"), work.get("short_title")) if x):
            label = ""
        tail = re.search(r"\s*\(([^)]+)\)$", label)
        if tail and any(_norm(n) == _norm(tail.group(1)) for n in name_forms(person)):
            label = label[:tail.start()].strip()
        parts = render_template(work["citation"], title=title, label=label, pages=page)
        parts_np = render_template(work["citation"], title=title, label=label, pages="")
    else:
        ref, volume = _reference_parts(s, work, person)
        book = (work.get("book") or work.get("id")) if work else None
        tail_parts = [_T(" · "), _I("Philokalia"), _T(f" {roman(volume)}" if volume else "")] if book == "philokalia" else []
        parts = [*ref, *tail_parts, *([_T(f", {page}")] if page else [])]
        parts_np = [*ref, *tail_parts]
    line1 = s.get("citation") or _text(parts)
    line1_np = s.get("citation") or _text(parts_np)
    translator = "" if a["editors"] else translator_line(translation, person, work)
    who = person_with_prefix(a["prefix"], a["name"])
    return {**a, "parts": [_T(s["citation"])] if s.get("citation") else parts, "citation": line1,
            "citation_no_page": line1_np, "translator": translator, "who": who,
            "line": f"{who}, {line1}", "line_no_page": f"{who}, {line1_np}"}


def display_name(s: dict, reg: Registries) -> str:
    return credit(s, reg)["name"]


def attribution_prefix(s: dict, reg: Registries) -> str | None:
    return credit(s, reg)["prefix"]


def work_title(s: dict, reg: Registries) -> str:
    return _work_title(reg.works.get(s.get("work") or ""), s.get("work_title") or str(s.get("work") or ""))


def citation(s: dict, reg: Registries) -> str:
    """Line 1 of the citation, as in share.js."""
    return credit(s, reg)["citation"]


def translation_credit(s: dict, reg: Registries) -> str:
    """Line 2: "tr. Ward" / "ed. …"; publisher and year are on the Credits page only."""
    c = credit(s, reg)["translator"]
    return c or (f"tr. {s['translation_credit']}" if s.get("translation_credit") else "")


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

MAX_DESCRIPTION_CHARS = 300


def smart_quotes(text: str) -> str:
    """Curly quotes for straight ones: an opening quote follows a space or an opening bracket."""
    t = re.sub(r'(^|[\s(\[{“‘—–-])"', "\\1“", text)
    t = t.replace('"', "”")
    t = re.sub(r"(^|[\s(\[{“—–-])'", "\\1‘", t)
    return t.replace("'", "’")


def inner_quotes(text: str) -> str:
    """Inside an outer “…”, double quotes become single: “ -> ‘ and ” -> ’."""
    return text.replace("“", "‘").replace("”", "’")


def open_single_quotes(text: str) -> int:
    """How many ‘ are still open at the end (’ between letters is an apostrophe)."""
    depth = 0
    for i, ch in enumerate(text):
        if ch == "‘":
            depth += 1
        elif ch == "’" and depth:
            nxt = text[i + 1:i + 2]
            if not (nxt and nxt.isalpha()):
                depth -= 1
    return depth


def description_excerpt(text: str, limit: int = MAX_DESCRIPTION_CHARS) -> str | None:
    """The saying for a description: whole when it fits, else whole sentences that fit,
    else cut at a word with "…"; inner quotes curly and closed before the outer ”."""
    t = inner_quotes(smart_quotes(re.sub(r"\s+", " ", text).strip()))
    if not t:
        return None
    cut = False
    if len(t) > limit:
        sentences = re.findall(r".+?[.!?][’)\]]*(?=\s|$)", t)
        out = ""
        for sen in sentences:
            nxt = (out + " " + sen.strip()).strip()
            if len(nxt) > limit:
                break
            out = nxt
        if not out:
            out = t[:limit - 1].rsplit(" ", 1)[0].rstrip(",;:—– ")
            cut = True
        t = out
        cut = cut or len(t) < len(re.sub(r"\s+", " ", text).strip())
    closing = "’" * open_single_quotes(t)
    if cut:
        # Close an open inner quote before the ellipsis that marks the cut.
        t = t + closing + (" …" if re.search(r"[.!?][’)\]]*$", t) else "…")
        closing = ""
    return t + closing


def saying_meta(s: dict, reg: Registries) -> dict[str, str]:
    c = credit(s, reg)
    name = c["name"]
    theme = saying_theme_label(s, reg)
    excerpt = description_excerpt(saying_text(s)) if word_count(saying_text(s)) <= MAX_SHARED_SAYING_WORDS else None
    line = smart_quotes(c["line"])
    desc = f"“{excerpt}” — {line}" if excerpt else line
    return {"title": f"{name} on {theme.lower()}", "description": desc, "url": saying_url(s["id"], reg)}


def day_meta(day: dict, reg: Registries) -> dict[str, str]:
    recs = day_sayings(day, reg)
    names = [display_name(s, reg) for s in recs]
    theme = theme_label(day.get("theme"), reg)
    desc = smart_quotes(f"{theme}: {day.get('title', '')}.")
    if recs:
        excerpt = description_excerpt(saying_text(recs[0]), MAX_DESCRIPTION_SENTENCE)
        if excerpt:
            desc += f" “{excerpt}” — {names[0]}"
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
    c = credit(s, reg)
    prefix = c["prefix"]
    text = saying_text(s)
    paras = "".join(f"<p>{esc(p.strip())}</p>" for p in re.split(r"\n\s*\n|\n", text) if p.strip())
    parts = []
    if heading:
        parts.append(heading)
    parts.append(f'<blockquote class="nf-saying-text" cite="s/{esc(s["id"])}/">{paras}</blockquote>')
    cap = []
    if prefix:
        cap.append(f'<span class="nf-attr-prefix">{esc(prefix)}</span>')
    cap.append(f'<span class="nf-saint">{esc(c["name"])}</span>')
    if c["descriptor"]:
        cap.append(f'<span class="nf-descriptor">{esc(c["descriptor"])}</span>')
    if c["citation"]:
        cite_html = "".join(f'<i class="work-title">{esc(x["text"])}</i>' if x.get("i") else esc(x["text"]) for x in c["parts"])
        cap.append(f'<cite class="nf-citation">{cite_html}</cite>')
    tr_credit = translation_credit(s, reg)
    if tr_credit:
        cap.append(f'<span class="nf-credit">{esc(tr_credit)}</span>')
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
                           f'<cite>({esc(credit(rec, reg)["line"])})</cite>')
            else:
                saint = reg.saints.get(f.get("saint") or "")
                work = reg.works.get(f.get("work") or "")
                who = (saint or {}).get("name_line") or f.get("saint") or ""
                fref = f.get("ref") or {}
                ref = (credit({"id": f.get("id"), "saint": f.get("saint"), "work": f.get("work"), "ref": fref,
                               "excerpt": {"page": {}}}, reg)["citation"] if work else fref.get("label")) or ""
                out.append(f"<cite>({esc(', '.join(x for x in (who, ref) if x))})</cite>")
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
        f'<p class="nf-voices">{day_rules.count_word(len(recs)).capitalize()} voices: {esc(", ".join(names))}</p>',
        f'<section class="nf-sayings" aria-label="The {day_rules.count_word(len(recs))} sayings">',
    ]
    order = day_rules.role_order(len(recs))
    for i, (ref, s) in enumerate(zip(day.get("sayings") or [], recs)):
        role = (ref.get("role") if isinstance(ref, dict) else None) or order[min(i, len(order) - 1)]
        numeral, label = day_rules.role_label(role, len(recs))
        numeral = numeral or day_rules.NUMERALS[min(i, day_rules.MAX_SAYINGS - 1)]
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
        parts = [f'<a href="s/{esc(o["id"])}/">{esc(display_name(o, reg))}</a>' for o in others]
        links = " and ".join(parts) if len(parts) <= 2 else ", ".join(parts[:-1]) + " and " + parts[-1]
        h.append(f'<p class="nf-voices">One of {day_rules.count_word(len(others) + 1)} voices on '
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
        raise RuntimeError("Pillow is required to encode the OG images (pip install pillow)") from exc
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
                # Always store a 256-colour palette PNG: the canvas gives RGBA with an all-opaque alpha,
                # 3-4x larger for no visible gain (text on flat parchment quantises cleanly).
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


def site_card_input(n: int = 3) -> dict:
    """The site card's words for days of n sayings (three, or five from the five-saying release)."""
    return {"themeLabel": "Daily wisdom on watchfulness and purity of heart", "title": APP_NAME,
            "names": [f"One theme and {day_rules.count_word(n)} sayings of the Fathers, every day"], "appName": ""}


def site_card_alt(n: int = 3) -> str:
    return (f"{APP_NAME}: daily wisdom on watchfulness and purity of heart. "
            f"One theme and {day_rules.count_word(n)} sayings of the Fathers, every day.")


SITE_CARD_INPUT = site_card_input(3)
SITE_CARD_ALT = site_card_alt(3)


def site_card(registries: Registries | dict | None = None, *, out_dir: Path | str = ROOT / "site",
              cache_dir: Path | str = ROOT / ".cache" / "og", app_dir: Path | str = APP_DIR,
              base_url: str = BASE_URL) -> dict:
    """The site-wide 1200x630 card for pages that have no image of their own (home, Explore,
    theme, saint, work, path, Scripture and the other app pages). Drawn with the same layout
    and fonts as the day images; written to <out_dir>/og/site.<sha8>.png."""
    reg = _reg(registries, base_url)
    app_dir, out_dir, cache_dir = Path(app_dir), Path(out_dir), Path(cache_dir)
    og_dir = out_dir / "og"
    og_dir.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)
    host = urlparse(reg.base_url)
    n = day_rules.predominant_count(reg.days.values())
    inp = dict(site_card_input(n), link=(host.netloc + host.path).rstrip("/") + "/")
    with _Session(reg, app_dir) as session:
        key = hashlib.sha256((_code_hash(app_dir, session.fonts) + session.font_status + "site" +
                              json.dumps(inp, sort_keys=True)).encode()).hexdigest()[:24]
        cached_png = cache_dir / f"{key}.png"
        if cached_png.is_file():
            data = cached_png.read_bytes()
        else:
            url = session.page.evaluate("""async (input) => {
              const { layoutOgDay, FORMATS } = await import(new URL("../js/core/cardlayout.js", location.href));
              const card = await import(new URL("../js/ui/card.js", location.href));
              const canvas = document.getElementById("og");
              const ctx = canvas.getContext("2d");
              const layout = layoutOgDay(input, card.canvasMeasure(ctx));
              if (!layout.ok) throw new Error("site card layout failed: " + layout.reason);
              card.drawLayout(ctx, layout, FORMATS.og);
              return canvas.toDataURL("image/png");
            }""", inp)
            data = _shrink_png(base64.b64decode(url.split(",", 1)[1]))
            cached_png.write_bytes(data)
    if _png_size(data) != (OG_W, OG_H) or len(data) >= MAX_OG_BYTES:
        raise RuntimeError("the site OG card has the wrong size")
    name = f"site.{hashlib.sha256(data).hexdigest()[:8]}.png"
    for stale in og_dir.glob("site.*.png"):
        if stale.name != name:
            stale.unlink()
    (og_dir / name).write_bytes(data)
    return {"path": f"og/{name}", "url": f"{reg.base_url}og/{name}", "width": OG_W, "height": OG_H,
            "bytes": len(data), "mode": "site", "alt": site_card_alt(n)}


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
