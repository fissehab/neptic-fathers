#!/usr/bin/env python3
"""Build the static site into site/ (DESIGN 5.3). LexiMaster's approach: one Python script,
plain files, one index.html per route, deployed as one commit to gh-pages.

    .venv/bin/python tools/build_site.py                 # content/ -> site/
    OG=0 .venv/bin/python tools/build_site.py            # skip OG images (CI)
    .venv/bin/python tools/build_site.py --content tests/fixtures/site_content --out /tmp/site --base-url http://127.0.0.1:4180/neptic-fathers/
    .venv/bin/python tools/build_site.py --budgets-only  # measure an existing site/
    .venv/bin/python tools/build_site.py --serve         # serve site/ locally

Steps:
 1. Validate: schemas and ID patterns (tools/validate.py, tools/lint_excerpts.py ID check).
    The full gate is `make check`.
 2. Compile site/data/: content.<h8>.json (display fields only: no scores, reasons, review
    records or internal teaching notes), search.<h8>.json (buildAskIndex from app/js/core/search.js,
    run in node) and manifest.json {version, content_hash, withdrawn, files, days}.
 3. Pages: a shell per route in app/routes.json; a pre-rendered /d/ and /s/ page per published ID
    (tools/og_images.render_share_page); a tombstone per withdrawn ID; 404.html.
 4. Assets: CSS/JS/fonts copied with comments stripped, manifest.webmanifest (app/manifest.template.json),
    sw.js (app/sw.template.js) plus sw-core.js (the schedule module as a classic script),
    icons rendered with Playwright from app/templates/icon.html, OG images (OG=0 skips them),
    the card-fit precheck (CARDS=0 skips it), the CSP stamped with the hash of each page's inline script.
    app/templates/ is never deployed.
 5. Budgets (DESIGN 7). Any failure fails the build.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import APP, CONTENT, ROOT, SITE, read_json, sha256_text  # noqa: E402
import day_rules  # noqa: E402

BASE_URL = "https://fissehab.github.io/neptic-fathers/"
BASE_PATH = "/neptic-fathers/"
KB = 1024
BUDGETS = {"shell_gz": 150 * KB, "fonts": 150 * KB, "icons_precache": 40 * KB, "data_base_gz": 50 * KB,
           "data_per_day_gz": int(2.5 * KB), "data_per_five_day_gz": 4 * KB, "audio_meta_gz": 200 * KB, "precache_base": 320 * KB, "og": 300 * KB, "file": 5 * KB * KB}
SAYING_DROP = {"teaching", "senses", "scores", "review"}
DAY_DROP = {"coherence", "review"}
CSP = ("default-src 'self'; script-src 'self'{hashes}; style-src 'self'; img-src 'self' data: blob:; "
       "media-src 'self' blob:; connect-src 'self'; font-src 'self'; worker-src 'self'; manifest-src 'self'; "
       "object-src 'none'; base-uri 'self'; form-action 'none'")
# app/js/ui/format.js BOOKS slugs, by SIL code (the /scripture/<slug>/ routes)
SCRIPTURE_SLUG = {
    "GEN": "genesis", "EXO": "exodus", "LEV": "leviticus", "NUM": "numbers", "DEU": "deuteronomy", "JOS": "joshua",
    "JDG": "judges", "RUT": "ruth", "1SA": "1-kingdoms", "2SA": "2-kingdoms", "1KI": "3-kingdoms", "2KI": "4-kingdoms",
    "1CH": "1-chronicles", "2CH": "2-chronicles", "1ES": "ezra", "EZR": "nehemiah", "NEH": "nehemiah", "ESG": "esther",
    "TOB": "tobit", "JDT": "judith", "1MA": "1-maccabees", "2MA": "2-maccabees", "PSA": "psalms", "JOB": "job",
    "PRO": "proverbs", "ECC": "ecclesiastes", "SOL": "song", "WIS": "wisdom", "SIR": "sirach", "HOS": "hosea",
    "AMO": "amos", "MIC": "micah", "JOE": "joel", "OBA": "obadiah", "JON": "jonah", "NAH": "nahum", "HAB": "habakkuk",
    "ZEP": "zephaniah", "HAG": "haggai", "ZEC": "zechariah", "MAL": "malachi", "ISA": "isaiah", "JER": "jeremiah",
    "BAR": "baruch", "LAM": "lamentations", "EZE": "ezekiel", "DNG": "daniel", "MAT": "matthew", "MAR": "mark",
    "LUK": "luke", "JOH": "john", "ACT": "acts", "ROM": "romans", "1CO": "1-corinthians", "2CO": "2-corinthians",
    "GAL": "galatians", "EPH": "ephesians", "PHI": "philippians", "COL": "colossians", "1TH": "1-thessalonians",
    "2TH": "2-thessalonians", "1TI": "1-timothy", "2TI": "2-timothy", "TIT": "titus", "PHM": "philemon", "HEB": "hebrews",
    "JAM": "james", "1PE": "1-peter", "2PE": "2-peter", "1JO": "1-john", "2JO": "2-john", "3JO": "3-john", "JUD": "jude",
    "REV": "revelation",
}


class BuildError(Exception):
    pass


# --------------------------------------------------------------------------- minification

def strip_js_comments(src: str) -> str:
    """Remove // and /* */ comments from JavaScript, leaving strings, template literals and
    regular-expression literals alone; keeps line breaks (so ASI is unchanged) and drops
    indentation and blank lines."""
    out = []
    i, n = 0, len(src)
    last_sig = ""          # last significant character, to tell a regex literal from division
    tmpl_depth = []        # brace depth stack inside template literal substitutions
    while i < n:
        c = src[i]
        nxt = src[i + 1] if i + 1 < n else ""
        if c == "/" and nxt == "/":
            j = src.find("\n", i)
            i = n if j == -1 else j
            continue
        if c == "/" and nxt == "*":
            j = src.find("*/", i + 2)
            i = n if j == -1 else j + 2
            out.append(" ")
            continue
        if c in "'\"":
            j = i + 1
            while j < n and src[j] != c:
                if src[j] == "\\":
                    j += 1
                elif src[j] == "\n":
                    break
                j += 1
            out.append(src[i:j + 1])
            i = j + 1
            last_sig = c
            continue
        if c == "`" or (c == "}" and tmpl_depth and tmpl_depth[-1] == 0):
            if c == "}":
                tmpl_depth.pop()
            j = i + 1
            while j < n:
                if src[j] == "\\":
                    j += 2
                    continue
                if src[j] == "`":
                    break
                if src[j] == "$" and j + 1 < n and src[j + 1] == "{":
                    break
                j += 1
            if j < n and src[j] == "$":
                out.append(src[i:j + 2])
                tmpl_depth.append(0)
                i = j + 2
            else:
                out.append(src[i:j + 1])
                i = j + 1
            last_sig = "`"
            continue
        if c == "/" and (last_sig == "" or last_sig in "(,=:[!&|?{};+-*%<>~^" or
                         re.search(r"(?:^|[^\w$])(return|typeof|case|do|else|in|of|void|yield|await|delete|throw)\s*$",
                                   "".join(out[-3:]) if out else "")):
            # a regular-expression literal
            j = i + 1
            in_class = False
            while j < n:
                ch = src[j]
                if ch == "\\":
                    j += 2
                    continue
                if ch == "[":
                    in_class = True
                elif ch == "]":
                    in_class = False
                elif ch == "/" and not in_class:
                    break
                elif ch == "\n":
                    break
                j += 1
            j += 1
            while j < n and src[j].isalpha():
                j += 1
            out.append(src[i:j])
            i = j
            last_sig = "/"
            continue
        if tmpl_depth:
            if c == "{":
                tmpl_depth[-1] += 1
            elif c == "}":
                tmpl_depth[-1] -= 1
        out.append(c)
        if not c.isspace():
            last_sig = c if not (c.isalnum() or c in "_$") else "a"
        i += 1
    text = "".join(out)
    lines = [ln.strip() for ln in text.split("\n")]
    return "\n".join(ln for ln in lines if ln) + "\n"


def strip_css_comments(src: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    lines = [ln.strip() for ln in text.split("\n")]
    return "\n".join(ln for ln in lines if ln) + "\n"


def strip_html_comments(src: str) -> str:
    return re.sub(r"<!--(?!\[).*?-->\n?", "", src, flags=re.S)


# --------------------------------------------------------------------------- helpers

def h8(data: str | bytes) -> str:
    b = data.encode() if isinstance(data, str) else data
    return hashlib.sha256(b).hexdigest()[:8]


def gz(data: bytes) -> int:
    return len(gzip.compress(data, 9, mtime=0))


def dumps(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def items(data, key):
    if data is None:
        return []
    if isinstance(data, list):
        return data
    return data.get(key, [])


def node(script: str, *args: str, cwd: Path = ROOT, stdin: str | None = None) -> str:
    with tempfile.NamedTemporaryFile("w", suffix=".mjs", dir=ROOT / "tools", delete=False, prefix=".nfbuild-") as f:
        f.write(script)
        path = f.name
    try:
        res = subprocess.run(["node", path, *args], cwd=cwd, input=stdin, capture_output=True, text=True)
    finally:
        os.unlink(path)
    if res.returncode != 0:
        raise BuildError(f"node failed: {res.stderr.strip()[:2000]}")
    return res.stdout


# --------------------------------------------------------------------------- content

def load_source(content_dir: Path) -> dict:
    src = {"sayings": [], "days": []}
    for kind in ("sayings", "days"):
        d = content_dir / kind
        if d.is_dir():
            src[kind] = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(d.glob("*.json"))]
    for name, key in (("saints", "saints"), ("works", "works"), ("translations", "translations"), ("themes", "themes"),
                      ("feasts", "feasts"), ("seasons", "seasons"), ("paths", "paths"), ("glossary", "terms"),
                      ("withdrawn", "withdrawn")):
        src[name] = items(read_json(content_dir / f"{name}.json"), key)
    themes_doc = read_json(content_dir / "themes.json")
    themes_doc = themes_doc if isinstance(themes_doc, dict) else {}
    src["crisis_terms"] = [str(x) for x in themes_doc.get("crisis_terms") or []]
    src["crisis_theme"] = themes_doc.get("crisis_theme")
    src["site_text"] = read_json(content_dir / "site_text.json", {}) or {}
    src["pronunciations"] = read_json(content_dir / "pronunciations.json", {}) or {}
    src["schedule_state"] = read_json(content_dir / "schedule_state.json", {"snapshots": []}) or {"snapshots": []}
    src["translations_policy"] = (read_json(content_dir / "translations.json", {}) or {}).get("policy") \
        if isinstance(read_json(content_dir / "translations.json", {}), dict) else None
    return src


def word_count(text: str) -> int:
    from normalize import normalize, words
    return len(words(normalize(text or "")))


MARK_RE = re.compile(r"\[\[([sf]\d+)\]\]")


def compile_content(src: dict, version: str) -> tuple[dict, list[str]]:
    """Display records only. Returns (content, problems)."""
    from registry import own_words, rsv_quote_words
    import scripture
    problems = []
    withdrawn_ids = {w["id"] for w in src["withdrawn"]}
    sayings = [s for s in src["sayings"] if s.get("status") == "published" and s["id"] not in withdrawn_ids]
    days = [d for d in src["days"] if d.get("status") == "published" and d["id"] not in withdrawn_ids]
    say_by = {s["id"]: s for s in sayings}
    trans_by = {t["id"]: t for t in src["translations"]}
    work_by = {w["id"]: w for w in src["works"]}
    day_of = {}
    for d in days:
        for sl in d["sayings"]:
            day_of[sl["id"]] = d["id"]
            if sl["id"] not in say_by:
                problems.append(f"day {d['id']}: saying {sl['id']} is not published")
    out_s = []
    for s in sayings:
        r = {k: v for k, v in s.items() if k not in SAYING_DROP}
        r["excerpt"] = {k: v for k, v in s["excerpt"].items() if k not in ("ocr_corrections", "layer_corrections")}
        r["words"] = word_count(s["excerpt"]["text"])
        if s.get("use", "main") == "main":
            r["day"] = day_of.get(s["id"])
        out_s.append(r)
    out_d = []
    for d in days:
        r = {k: v for k, v in d.items() if k not in DAY_DROP}
        med = json.loads(json.dumps(d.get("meditation") or {}))
        ids = {x["id"] for x in med.get("scripture", [])} | {x["id"] for x in med.get("fathers", [])}
        for p in med.get("paragraphs", []):
            for m in MARK_RE.findall(p):
                if m not in ids:
                    problems.append(f"day {d['id']}: meditation marker [[{m}]] has no scripture/fathers entry")
        for sc in med.get("scripture", []):
            try:
                sc["display_ref"] = scripture.display_ref(sc["ref"])
                code = scripture.parse_ref(sc["ref"])["book"]
                sc["book_slug"] = SCRIPTURE_SLUG.get(code)
                if code == "PSA":
                    p = scripture.parse_ref(sc["ref"])
                    k = scripture.lxx_psalm_to_kjv(p["c"], p["v"]) if p["v"] else None
                    if k:
                        sc["kjv_ref"] = f"Ps {k[0]}:{k[1]}"   # Hebrew numbering (KJV and RSV share it)
            except scripture.RefError as e:
                problems.append(f"day {d['id']}: {e}")
        for fa in med.get("fathers", []):
            if fa.get("mode") == "quote" and fa.get("saying") not in say_by:
                problems.append(f"day {d['id']}: commentary quotation {fa.get('saying')} is not published")
            fa.pop("anchor_sha", None)
        r["meditation"] = med
        sw = sum(word_count(say_by[x["id"]]["excerpt"]["text"]) for x in d["sayings"] if x["id"] in say_by)
        r["own_words"] = own_words(d)
        r["words"] = sw + r["own_words"]
        cw = 0
        for x in d["sayings"]:
            s = say_by.get(x["id"])
            if s and trans_by.get(s.get("translation"), {}).get("status", work_by.get(s.get("work"), {}).get("status")) != "public-domain":
                cw += word_count(s["excerpt"]["text"])
        r["copyrighted_words"] = cw + rsv_quote_words(d)   # the RSV (New Testament) is copyrighted too
        out_d.append(r)
    trans = []
    for t in src["translations"]:
        t = dict(t)
        t.pop("limits", None)
        w = next((w for w in src["works"] if w.get("translation") == t["id"]), None)
        if w and w.get("scheme") == "pdf-edition" and not t.get("page_note"):
            if "PDF p." in str(w.get("citation") or ""):
                # a copy without the printed pagination (the Ladder): cited by step and paragraph
                year = f" {t['year']}" if t.get("year") else ""
                t["page_note"] = (f"{w.get('title') or t.get('title')} is cited by step and paragraph; its "
                                  f"“PDF p.” counts pages of the digital copy used here, not the{year} printed edition.")
            else:
                t["page_note"] = ("Page numbers for this book count the pages of the edition used for this app; "
                                  "printed editions differ, so use the chapter.")
        trans.append(t)
    works = [{k: v for k, v in w.items() if k not in ("id_pattern", "id_example")} for w in src["works"]]
    theme_ids = {t["id"] for t in src["themes"]}
    if src.get("crisis_theme") and src["crisis_theme"] not in theme_ids:
        problems.append(f"themes.json crisis_theme {src['crisis_theme']!r} is not a theme")
    bad_terms = [x for x in src.get("crisis_terms") or [] if x != x.lower().strip() or not x]
    if bad_terms:
        problems.append(f"themes.json crisis_terms must be lower-case, trimmed phrases: {bad_terms[:5]}")
    content = {
        "version": version,
        "days": sorted(out_d, key=lambda x: x["id"]),
        "sayings": sorted(out_s, key=lambda x: x["id"]),
        "saints": src["saints"], "works": works, "translations": trans, "themes": src["themes"],
        "feasts": [{k: v for k, v in f.items() if k not in ("evidence",)} for f in src["feasts"]],
        "seasons": src["seasons"], "paths": src["paths"], "glossary": src["glossary"],
        "site_text": src["site_text"], "schedule_state": src["schedule_state"],
        "pronunciations": src["pronunciations"],
        # Ask's safety card (top level of content/themes.json, read by app/js/core/search.js)
        "crisis_terms": src.get("crisis_terms") or [],
        "crisis_theme": src.get("crisis_theme"),
        # Dated, so the scheduler excludes a withdrawn day only from its withdrawal date on and the dates
        # already shown replay unchanged (an undated entry counts as withdrawn since the schedule start).
        "withdrawn": sorted(({"id": w["id"], "kind": w.get("kind", "saying"), "date": w["date"]}
                             for w in src["withdrawn"]), key=lambda w: w["id"]),
    }
    return content, problems


# --------------------------------------------------------------------------- shell and pages

class Shell:
    def __init__(self, index_html: str):
        self.src = index_html
        m = re.search(r"<head>(.*?)</head>", index_html, re.S)
        head = m.group(1)
        drop = re.compile(r'^\s*<(meta charset|meta name="viewport"|base |title>|meta name="description"|'
                          r'meta name="robots"|link rel="canonical")')
        self.head_lines = [ln for ln in head.split("\n") if ln.strip()]
        self.shell_head = "\n".join(ln for ln in self.head_lines if not drop.match(ln))
        body = index_html
        self.body_start = self._between(body, "<!-- shell:body-start -->", "<!-- shell:main -->")
        self.body_end = self._between(body, "<!-- shell:after-main -->", "<!-- shell:body-end -->")

    @staticmethod
    def _between(s, a, b):
        i, j = s.find(a), s.find(b)
        if i < 0 or j < 0:
            raise BuildError(f"app/index.html lacks the shell markers {a} / {b}")
        return s[i + len(a):j].strip("\n")

    def page(self, *, title: str, canonical: str, robots: str | None = None, description: str | None = None,
             social: str | None = None) -> str:
        """One shell page. `social` is the Open Graph and Twitter block (og_images.social_meta),
        placed after the canonical link. Without `robots` the page is indexable (the default),
        so the shell's own robots tag is dropped."""
        out = self.src
        out = re.sub(r"<title>.*?</title>", lambda _: f"<title>{html.escape(title)}</title>", out, count=1, flags=re.S)
        out = re.sub(r'<link rel="canonical" href="[^"]*">', lambda _: f'<link rel="canonical" href="{canonical}">', out,
                     count=1)
        if robots:
            if re.search(r'<meta name="robots" content="[^"]*">', out):
                out = re.sub(r'<meta name="robots" content="[^"]*">', lambda _: f'<meta name="robots" content="{robots}">',
                             out, count=1)
            else:
                out = out.replace("</title>", f'</title>\n<meta name="robots" content="{robots}">', 1)
        else:
            out = re.sub(r'<meta name="robots" content="[^"]*">\n?', "", out, count=1)
        if description:
            out = re.sub(r'<meta name="description" content="[^"]*">',
                         lambda _: f'<meta name="description" content="{html.escape(description)}">', out, count=1)
        if social:
            out = re.sub(r'(<link rel="canonical" href="[^"]*">)', lambda m: m.group(1) + "\n" + social, out, count=1)
        return out

    def parts(self) -> dict:
        return {"shell_head": self.shell_head, "shell_body_start": self.body_start, "shell_body_end": self.body_end}


INLINE_SCRIPT_RE = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.S)
CSP_RE = re.compile(r'<meta http-equiv="Content-Security-Policy" content="[^"]*">')


def stamp_csp(page: str) -> str:
    hashes = []
    for body in INLINE_SCRIPT_RE.findall(page):
        if not body.strip():
            continue
        import base64
        hashes.append("'sha256-" + base64.b64encode(hashlib.sha256(body.encode()).digest()).decode() + "'")
    csp = CSP.format(hashes="".join(" " + x for x in dict.fromkeys(hashes)))
    tag = f'<meta http-equiv="Content-Security-Policy" content="{csp}">'
    # The policy governs only what follows it, so it goes first in <head>, right after the charset
    # (in share pages the shell's copy would otherwise land after the title and the OG tags).
    page = re.sub(CSP_RE.pattern + r"\n?", "", page)
    m = re.search(r"<meta charset=[^>]*>", page)
    if m:
        return page[:m.end()] + "\n" + tag + page[m.end():]
    return page.replace("<head>", "<head>\n" + tag, 1)


def route_dir(out: Path, path: str) -> Path:
    rel = path.strip("/")
    return out / rel if rel else out


def write_page(out: Path, path: str, text: str) -> Path:
    d = route_dir(out, path)
    d.mkdir(parents=True, exist_ok=True)
    p = d / "index.html"
    p.write_text(stamp_csp(strip_html_comments(text)), encoding="utf-8")
    return p


# --------------------------------------------------------------------------- assets

def copy_app(app: Path, out: Path) -> list[str]:
    """Copy CSS, JS, fonts and routes.json (comments stripped). Returns the copied paths."""
    copied = []
    for sub in ("css", "js", "fonts"):
        for p in sorted((app / sub).rglob("*")):
            if not p.is_file() or p.name.startswith("."):
                continue
            rel = p.relative_to(app)
            dst = out / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            if p.suffix == ".js":
                dst.write_text(strip_js_comments(p.read_text(encoding="utf-8")), encoding="utf-8")
            elif p.suffix == ".css":
                dst.write_text(strip_css_comments(p.read_text(encoding="utf-8")), encoding="utf-8")
            else:
                shutil.copy2(p, dst)
            copied.append(str(rel))
    (out / "routes.json").write_text(dumps(json.loads((app / "routes.json").read_text())), encoding="utf-8")
    copied.append("routes.json")
    return copied


def check_js(out: Path) -> None:
    bad = []
    for p in sorted((out / "js").rglob("*.js")):
        r = subprocess.run(["node", "--check", str(p)], capture_output=True, text=True)
        if r.returncode != 0:
            bad.append(f"{p.relative_to(out)}: {r.stderr.strip()[:300]}")
    if bad:
        raise BuildError("minified JavaScript does not parse:\n" + "\n".join(bad))


def sw_core(app: Path) -> str:
    """app/js/core/coptic.js + schedule.js as one classic script exposing self.NFCore."""
    def module_body(path: Path) -> tuple[str, list[str], list[str]]:
        src = path.read_text(encoding="utf-8")
        imports = []
        for m in re.finditer(r"import\s*\{([^}]*)\}\s*from\s*['\"][^'\"]+['\"];?", src):
            imports += [x.strip() for x in m.group(1).split(",") if x.strip()]
        src = re.sub(r"import\s*\{[^}]*\}\s*from\s*['\"][^'\"]+['\"];?", "", src)
        if re.search(r"^\s*import\s", src, re.M):
            raise BuildError(f"{path.name}: only named imports can be bundled for the service worker")
        exports = re.findall(r"^export\s+(?:async\s+)?(?:const|let|function\*?|class)\s+([A-Za-z_$][\w$]*)", src, re.M)
        src = re.sub(r"^export\s+", "", src, flags=re.M)
        return src, imports, exports
    cop, _, cop_ex = module_body(app / "js/core/coptic.js")
    sch, sch_im, sch_ex = module_body(app / "js/core/schedule.js")
    missing = [x for x in sch_im if x not in cop_ex]
    if missing:
        raise BuildError(f"schedule.js imports {missing} that coptic.js does not export")
    return ("/* Built from app/js/core/coptic.js and schedule.js for the service worker (classic script). */\n"
            "(function () {\n\"use strict\";\n"
            f"const NFCoptic = (function () {{\n{cop}\nreturn {{ {', '.join(cop_ex)} }};\n}})();\n"
            f"const NFCore = (function ({{ {', '.join(sch_im)} }}) {{\n{sch}\nreturn {{ {', '.join(sch_ex)} }};\n}})(NFCoptic);\n"
            "self.NFCore = NFCore;\n})();\n")


def render_icons(app: Path, out: Path, cache: Path) -> list[str]:
    """PNG icons from app/templates/icon.html via Playwright (cached by the template hash)."""
    tpl = app / "templates" / "icon.html"
    key = h8(tpl.read_bytes() + b"icons-v2")
    specs = [("icon-192.png", 192, False), ("icon-512.png", 512, False), ("icon-maskable-512.png", 512, True),
             ("apple-touch-icon.png", 180, True)]  # full bleed: iOS applies its own mask
    cache.mkdir(parents=True, exist_ok=True)
    need = [s for s in specs if not (cache / f"{key}-{s[0]}").exists()]
    if need:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            b = p.chromium.launch()
            page = b.new_page(device_scale_factor=1)
            for name, size, mask in need:
                page.set_viewport_size({"width": size, "height": size})
                page.goto(tpl.as_uri() + f"?size={size}" + ("&maskable=1" if mask else ""))
                page.wait_for_timeout(50)
                el = page.locator("#icon")
                el.screenshot(path=str(cache / f"{key}-{name}"), omit_background=not mask)
            b.close()
    (out / "icons").mkdir(parents=True, exist_ok=True)
    for name, size, _ in specs:
        shutil.copy2(cache / f"{key}-{name}", out / "icons" / name)
        from PIL import Image
        with Image.open(out / "icons" / name) as im:
            if im.size != (size, size):
                raise BuildError(f"icon {name} is {im.size}, expected {size}x{size}")
    return [f"icons/{n}" for n, _, _ in specs]


# --------------------------------------------------------------------------- head hints, SEO

DYNAMIC_IMPORT_RE = re.compile(r"""["'](\.{1,2}/[^"'\s]+\.js)["']""")
# Modules whose dynamic imports run on every start (ui/services.js imports the calendar, audio and
# sharing modules at boot, by relative paths passed to import()), so every relative ".js" path named
# in them is preloaded too. Other import()s stay lazy.
BOOT_LOADERS = {"js/ui/services.js"}
IMPORT_RE = re.compile(r"""(?:^|[;\n])\s*(?:import|export)\s+(?:[\w*{}\s,$]+?\s+from\s+)?["']([^"']+)["']""", re.S)
# Pages that hold only device-private data (or an empty search box): never indexed.
PRIVATE_ROUTES = {"today-alias", "journal", "favorites", "history", "settings", "notebook", "search"}


def module_graph(app: Path, entry: str = "js/ui/app.js") -> list[str]:
    """Every module reachable from `entry` through static imports (dynamic import() is left out,
    so lazily loaded views are never preloaded). Paths relative to app/, entry first."""
    seen: list[str] = []
    todo = [entry]
    while todo:
        rel = todo.pop(0)
        if rel in seen:
            continue
        path = app / rel
        if not path.is_file():
            raise BuildError(f"{rel} is imported but does not exist")
        seen.append(rel)
        src = strip_js_comments(path.read_text(encoding="utf-8"))
        specs = IMPORT_RE.findall(src) + (DYNAMIC_IMPORT_RE.findall(src) if rel in BOOT_LOADERS else [])
        for spec in specs:
            if spec.startswith("."):
                todo.append(os.path.normpath(os.path.join(os.path.dirname(rel), spec)).replace(os.sep, "/"))
    return seen


def head_hints(app: Path, content_file: str) -> str:
    """<link> hints placed after the module script: the content bundle (fetched by data.js with the
    default cache mode, so the preload is reused) and the whole static module graph, so the browser
    fetches the modules in parallel instead of discovering them level by level."""
    lines = [f'<link rel="preload" href="data/{content_file}" as="fetch" crossorigin>',
             '<link rel="preload" href="routes.json" as="fetch" crossorigin>']
    lines += [f'<link rel="modulepreload" href="{m}">' for m in module_graph(app)[1:]]
    return "\n".join(lines)


def clip(text: str, limit: int = 160) -> str:
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(text) <= limit:
        return text
    cut = text[:limit - 1].rsplit(" ", 1)[0].rstrip(",;:·—-")
    return cut + "…"


def first_sentences(text: str, limit: int = 160) -> str:
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    out = ""
    for sent in re.split(r"(?<=[.!?])\s+", text):
        if len(out) + len(sent) + 1 > limit:
            break
        out = (out + " " + sent).strip()
    return out or clip(text, limit)


def scripture_name(slug: str) -> str:
    special = {"song": "Song of Songs", "wisdom": "Wisdom of Solomon", "psalms": "Psalms"}
    return special.get(slug) or " ".join(w.capitalize() for w in slug.split("-"))


def lower_first(label: str) -> str:
    """'Asceticism' -> 'asceticism', but 'Kinship with God' keeps 'God' and 'GOD'-like words keep their case."""
    return label[:1].lower() + label[1:] if len(label) > 1 and label[1:2].islower() else label


def entity_meta(kind: str, i: str, content: dict) -> tuple[str, str]:
    """(title, description) for a /theme/, /saint/, /work/, /path/ or /scripture/ page. Records that
    share a label (two saints named alike, two themes with one label) get a distinguishing suffix."""
    by = lambda key: {r["id"]: r for r in content.get(key) or []}  # noqa: E731
    if kind == "themes":
        themes = by("themes")
        t = themes.get(i) or {}
        label = t.get("label") or i.replace("-", " ")
        parent = (themes.get(t.get("parent") or "") or {}).get("label")
        twin = sum(1 for x in themes.values() if x.get("label") == label) > 1
        shown = f"{label} ({i.replace('-', ' ')})" if twin and i.replace("-", " ") != label.lower() else label
        desc = t.get("definition") or ""
        tail = f"Days and sayings of the Fathers on {lower_first(label)}" + \
            (f", within {lower_first(parent)}." if parent and parent != label else ".")
        return (f"{shown}: the Fathers on {lower_first(label)}",
                clip(f"{desc} {tail}" if desc and len(desc) + len(tail) < 159 else desc or tail))
    if kind == "saints":
        saints = by("saints")
        p = saints.get(i) or {}
        name = p.get("name_line") or i.replace("-", " ")
        twin = sum(1 for x in saints.values() if x.get("name_line") == name) > 1
        shown = f"{name} ({p.get('descriptor_short') or p.get('era') or i})" if twin else name
        lead = f"{name} ({p['descriptor']})" if p.get("descriptor") else name
        life = first_sentences(p.get("life") or "", 150 - len(lead))
        return (f"{shown}: sayings and life", clip(f"{lead}. {life}" if life else
                                                    f"{lead}: sayings in The Neptic Fathers, with a short life."))
    if kind == "works":
        w = by("works").get(i) or {}
        tr = by("translations").get(w.get("translation") or "") or {}
        title = w.get("title") or i
        who = tr.get("translator") or tr.get("publisher")
        by_line = f", translated by {who}" if who and tr.get("translator") else (f" ({who})" if who else "")
        return (title, clip(f"Sayings from {title}{by_line}, read in The Neptic Fathers, with full citations."))
    if kind == "paths":
        pth = by("paths").get(i) or {}
        title = pth.get("title") or i
        return (f"{title}: a reading path", clip(first_sentences(pth.get("intro") or "", 160) or
                                                  f"{title}: a short guided series of readings from the Fathers."))
    if kind == "scripture_books":
        name = scripture_name(i)
        return (f"{name} in the meditations",
                f"The verses of {name} cited in the daily meditations of The Neptic Fathers, with the days that cite them.")
    return ("The Neptic Fathers", "")


def sitemap_xml(urls: list[str]) -> str:
    body = "\n".join(f"<url><loc>{html.escape(u)}</loc></url>" for u in urls)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + "\n</urlset>\n")


def robots_txt(base_url: str, base_path: str) -> str:
    """Served at <base>/robots.txt. Crawlers read robots.txt only at the origin root, so on a
    project site (fissehab.github.io/neptic-fathers/) this file is informative; it takes effect
    when the app moves to its own origin. The private pages also carry <meta name="robots" noindex>."""
    lines = ["User-agent: *", "Allow: /"]
    lines += [f"Disallow: {base_path}{p}/" for p in ("journal", "favorites", "history", "settings", "notebook", "today")]
    lines += ["", f"Sitemap: {base_url}sitemap.xml", ""]
    return "\n".join(lines)


# --------------------------------------------------------------------------- install screenshots

def in_thread(fn):
    """Run fn() in a fresh thread: Playwright's sync API refuses to start inside a thread that
    already runs it (the e2e tests build the site from inside a Playwright session)."""
    import threading
    box = {}

    def run():
        try:
            box["value"] = fn()
        except BaseException as e:  # noqa: BLE001 - re-raised below
            box["error"] = e
    t = threading.Thread(target=run)
    t.start()
    t.join()
    if "error" in box:
        raise box["error"]
    return box.get("value")


SCREENSHOTS = [  # (file, css width, css height, scale, form factor, label, path or None for a day page)
    ("screenshot-day.png", 360, 640, 3, "narrow", "A day's theme and the first of its sayings", "day"),
    ("screenshot-saying.png", 360, 640, 3, "narrow", "A single saying with its full citation", "saying"),
    ("screenshot-wide.png", 1280, 720, 1.5, "wide", "The day's reading on a wide screen", "day"),
]


def render_screenshots(out: Path, base_path: str, day_id: str, saying_id: str, cache: Path, key: str) -> list[dict]:
    """Manifest screenshots for the richer install sheet, taken with Playwright from the built
    site itself (light theme, no service worker). Cached by the build version."""
    import threading
    import http.server
    import functools
    cache.mkdir(parents=True, exist_ok=True)
    (out / "icons").mkdir(parents=True, exist_ok=True)
    need = [s for s in SCREENSHOTS if not (cache / f"{key}-{s[0]}").exists()]
    if need:
        root = out

        class H(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def translate_path(self, path):
                p = path.split("?", 1)[0]
                p = "/" + p[len(base_path):] if p.startswith(base_path) else p
                return str(root) + p

        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root)))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        def shoot():
            from playwright.sync_api import sync_playwright
            from PIL import Image
            with sync_playwright() as p:
                b = p.chromium.launch()
                for name, w, h, scale, _, _, what in need:
                    ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=scale,
                                        service_workers="block", color_scheme="light", reduced_motion="reduce")
                    ctx.add_init_script("try{localStorage.setItem('neptic-fathers:theme','\"light\"')}catch(e){}")
                    page = ctx.new_page()
                    rel = f"d/{day_id}/" if what == "day" else f"s/{saying_id}/"
                    page.goto(f"http://127.0.0.1:{srv.server_address[1]}{base_path}{rel}", wait_until="networkidle")
                    page.wait_for_timeout(600)
                    raw = cache / f"{key}-{name}.raw.png"
                    page.screenshot(path=str(raw))
                    ctx.close()
                    with Image.open(raw) as im:
                        im.convert("RGB").quantize(256, method=Image.Quantize.MEDIANCUT).save(
                            cache / f"{key}-{name}", format="PNG", optimize=True)
                    raw.unlink()
                b.close()
        try:
            in_thread(shoot)
        finally:
            srv.shutdown()
    shots = []
    for name, w, h, scale, ff, label, _ in SCREENSHOTS:
        shutil.copy2(cache / f"{key}-{name}", out / "icons" / name)
        shots.append({"src": f"icons/{name}", "sizes": f"{int(w * scale)}x{int(h * scale)}", "type": "image/png",
                      "form_factor": ff, "label": label})
    return shots


BADGE_SVG = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="96" height="96">'
             '<path d="M32 4c7.5 9.5 12 17 12 23.5a12 12 0 0 1-24 0C20 21 24.5 13.5 32 4Z" fill="#fff"/>'
             '<path d="M6 42c9-3 18-2 26 3 8-5 17-6 26-3v14c-9-3-18-2-26 3-8-5-17-6-26-3Z" fill="#fff"/></svg>')


def render_badge(out: Path, cache: Path) -> str:
    """icons/badge-96.png: the monochrome (white on transparent) notification badge Android
    shows in the status bar; only the alpha channel is used."""
    key = h8(BADGE_SVG)
    cached = cache / f"{key}-badge-96.png"
    cache.mkdir(parents=True, exist_ok=True)
    def shoot():
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            b = p.chromium.launch()
            page = b.new_page(viewport={"width": 96, "height": 96})
            page.set_content(f"<html><body style='margin:0;background:transparent'>{BADGE_SVG}</body></html>")
            page.locator("svg").screenshot(path=str(cached), omit_background=True)
            b.close()
    if not cached.exists():
        in_thread(shoot)
    (out / "icons").mkdir(parents=True, exist_ok=True)
    shutil.copy2(cached, out / "icons" / "badge-96.png")
    return "icons/badge-96.png"


# --------------------------------------------------------------------------- budgets

def measure(out: Path, n_days: int) -> tuple[dict, list[str]]:
    errs = []
    files = [p for p in out.rglob("*") if p.is_file()]
    for p in files:
        if p.stat().st_size >= BUDGETS["file"]:
            errs.append(f"{p.relative_to(out)} is {p.stat().st_size} bytes (every file < 5 MB)")
    shell_files = [out / "index.html"] + list((out / "css").rglob("*.css")) + list((out / "js").rglob("*.js")) + \
        [out / "sw.js", out / "sw-core.js"]
    shell = sum(gz(p.read_bytes()) for p in shell_files if p.exists())
    fonts = sum(p.stat().st_size for p in (out / "fonts").rglob("*.woff2")) if (out / "fonts").exists() else 0
    manifest = read_json(out / "data" / "manifest.json", {}) or {}
    data_files = [out / "data" / f for f in (manifest.get("files") or {}).values()]
    data = sum(gz(p.read_bytes()) for p in data_files if p.exists())
    sw = (out / "sw.js").read_text() if (out / "sw.js").exists() else ""
    m = re.search(r"const PRECACHE = (\[.*?\]);", sw, re.S)
    pre = json.loads(m.group(1)) if m else []
    icons = sum((out / u.lstrip("./")).stat().st_size for u in pre if u.startswith("icons/") and (out / u).exists())
    precache_bytes = 0
    for u in pre:
        p = out / ("index.html" if u in ("./", "") else u + "index.html" if u.endswith("/") else u)
        if p.is_file():
            precache_bytes += gz(p.read_bytes()) if p.suffix in (".html", ".js", ".css", ".json", ".webmanifest") else p.stat().st_size
    # The recordings' records (src, sha256, duration, cues) have their own allowance (DESIGN Addendum G):
    # measured as the gzipped size they add to the content file, checked against audio_meta_gz.
    audio_meta = 0
    n_five = 0  # five-saying days (Addendum H) have their own, larger per-day allowance
    for p in data_files:
        if p.exists() and p.name.startswith("content."):
            c = json.loads(p.read_text(encoding="utf-8"))
            n_five = sum(1 for x in c.get("days", []) if day_rules.format_count(len(x.get("sayings") or [])) == 5)
            bare = dict(c, sayings=[dict(x, audio=None) for x in c.get("sayings", [])],
                        days=[dict(x, audio=None) for x in c.get("days", [])])
            audio_meta = max(0, gz(p.read_bytes()) - gz(dumps(bare).encode()))
    n_five = min(n_five, n_days)
    data_budget = BUDGETS["data_base_gz"] + BUDGETS["data_per_day_gz"] * (n_days - n_five) + \
        BUDGETS["data_per_five_day_gz"] * n_five + min(audio_meta, BUDGETS["audio_meta_gz"])
    og = [p for p in (out / "og").glob("*.png")] if (out / "og").exists() else []
    for p in og:
        if p.stat().st_size >= BUDGETS["og"]:
            errs.append(f"{p.name} is {p.stat().st_size} bytes (OG images < 300 KB)")
    rep = {"shell_gz": shell, "fonts": fonts, "icons_precache": icons, "data_gz": data, "data_budget": data_budget,
           "audio_meta_gz": audio_meta,
           "precache": precache_bytes + data, "precache_budget": BUDGETS["precache_base"] + data_budget,
           "pages": sum(1 for p in files if p.suffix == ".html"), "og_images": len(og),
           "site_bytes": sum(p.stat().st_size for p in files)}
    if shell > BUDGETS["shell_gz"]:
        errs.append(f"shell {shell / KB:.1f} KB gzipped (budget 150 KB)")
    if fonts > BUDGETS["fonts"]:
        errs.append(f"fonts {fonts / KB:.1f} KB (budget 150 KB)")
    if icons > BUDGETS["icons_precache"]:
        errs.append(f"precached icons {icons / KB:.1f} KB (budget 40 KB)")
    if audio_meta > BUDGETS["audio_meta_gz"]:
        errs.append(f"recorded-audio records {audio_meta / KB:.1f} KB gzipped (budget 200 KB)")
    if data > data_budget:
        errs.append(f"data {data / KB:.1f} KB gzipped (budget {data_budget / KB:.1f} KB for {n_days} days)")
    if rep["precache"] > rep["precache_budget"]:
        errs.append(f"first install {rep['precache'] / KB:.1f} KB (budget {rep['precache_budget'] / KB:.1f} KB)")
    return rep, errs


def budget_report(rep: dict) -> str:
    return (f"budgets: shell {rep['shell_gz'] / KB:.1f}/150 KB gz · fonts {rep['fonts'] / KB:.1f}/150 KB · "
            f"icons {rep['icons_precache'] / KB:.1f}/40 KB · data {rep['data_gz'] / KB:.1f}/{rep['data_budget'] / KB:.1f} KB gz "
            f"(audio records {rep.get('audio_meta_gz', 0) / KB:.1f}/200 KB) · "
            f"first install {rep['precache'] / KB:.1f}/{rep['precache_budget'] / KB:.1f} KB · "
            f"{rep['pages']} pages · {rep['og_images']} OG images · site {rep['site_bytes'] / KB / KB:.1f} MB")


# --------------------------------------------------------------------------- audio cues

def check_cues(content: dict, app: Path) -> list[str]:
    has_audio = any(s.get("audio") for s in content["sayings"]) or \
        any((d.get("audio") or {}).get("intro") or (d.get("audio") or {}).get("notes") for d in content["days"])
    if not has_audio:
        return []
    script = """
import { readFileSync } from "node:fs";
import * as st from "%s/js/core/speechtext.js";
import { cueMismatch } from "%s/js/audio/RecordedProvider.js";
const content = JSON.parse(readFileSync(0, "utf8"));
st.configure({ content, pronunciations: content.pronunciations });
const out = [];
for (const s of content.sayings) {
  if (!s.audio || s.use === "commentary") continue;
  const segs = st.segments({ kind: "saying", id: s.id }, "sayings");
  const block = (segs.find((x) => x.kind === "speech") || {}).block || "s1";
  for (const p of cueMismatch(s.audio, segs, [block])) out.push(`saying ${s.id}: ${p}`);
}
for (const d of content.days) {
  const a = d.audio || {};
  const segs = st.segments({ kind: "day", id: d.id }, "full");
  if (a.intro) for (const p of cueMismatch(a.intro, segs, ["theme"])) out.push(`day ${d.id} intro: ${p}`);
  const notes = ["context", "meditation", "question"].filter((b) => segs.some((x) => x.kind === "speech" && x.block === b));
  if (a.notes) for (const p of cueMismatch(a.notes, segs, notes)) out.push(`day ${d.id} notes: ${p}`);
}
console.log(JSON.stringify(out));
""" % (app.as_posix(), app.as_posix())
    return json.loads(node(script, stdin=dumps(content)))


def attach_recorded_audio(content: dict, app: Path, log=print) -> list[Path]:
    """Fills the compiled records' `audio` fields from the files tools/gen_audio.py made (work/tts/out,
    work/tts/audio_manifest.json; never committed). Only files whose text still matches the content are
    used; any other part keeps `audio: null` and is read by the device voice. Returns the files to publish."""
    import audio_text
    # AUDIO_KINDS: which parts get recordings (default all; e.g. AUDIO_KINDS=saying for the sayings only).
    kinds = tuple(k.strip() for k in os.environ.get("AUDIO_KINDS", "all").split(",") if k.strip())
    files, stats = audio_text.attach_audio(content, app=app, kinds=None if "all" in kinds else kinds)
    if stats["units"]:
        log(f"recorded audio: {stats['attached']}/{stats['units']} files attached"
            + (f", {len(stats['stale'])} stale (device voice): {', '.join(stats['stale'][:5])}" if stats["stale"] else "")
            + (f", {len(stats['unverified'])} not verified (device voice): {', '.join(stats['unverified'][:5])}"
               if stats["unverified"] else "")
            + (f", {stats['missing']} not generated" if stats["missing"] else ""))
    return files


# --------------------------------------------------------------------------- main build

def build(content_dir: Path = CONTENT, out: Path = SITE, app: Path = APP, base_url: str = BASE_URL,
          og: bool = True, cards: bool = True, icons: bool = True, check: bool = True, quiet: bool = False,
          audio: bool | None = None) -> dict:
    import og_images
    if audio is None:   # generated recordings belong to the real content only; AUDIO=0 leaves them out
        audio = content_dir.resolve() == CONTENT.resolve() and os.environ.get("AUDIO", "1") != "0"
    log = (lambda *a: None) if quiet else print
    base_url = base_url if base_url.endswith("/") else base_url + "/"
    base_path = "/" + base_url.split("://", 1)[-1].split("/", 1)[1] if "://" in base_url else BASE_PATH
    if check:
        os.environ["NF_CONTENT"] = str(content_dir)
        import validate
        import lint_excerpts
        import registry
        if validate.run(None) != 0:
            raise BuildError("schema validation failed")
        c = registry.Content(content_dir)
        bad = []
        for _, s in c.saying_files:
            f = lint_excerpts.Findings()
            lint_excerpts.check_id(s, c, f)
            bad += [f"{s['id']}: {e}" for e in f.errors]
        if bad:
            raise BuildError("ID pattern failures:\n" + "\n".join(bad))
    src = load_source(content_dir)
    routes = json.loads((app / "routes.json").read_text())
    code_hash = h8("".join(p.read_text(encoding="utf-8") for p in sorted(app.rglob("*"))
                           if p.is_file() and p.suffix in (".js", ".css", ".html", ".json")))

    # ---- content (version is fixed after the content hash is known)
    content, problems = compile_content(src, version="")
    if problems:
        raise BuildError("content problems:\n" + "\n".join(problems))
    if cards:
        reg = {k: content[k] for k in ("saints", "works", "translations", "themes", "sayings", "days")}
        try:
            res = og_images.precheck(reg, app_dir=app)
            og_images.apply_precheck(content, res)
            log(og_images.precheck_report(res))
        except Exception as e:  # pragma: no cover - needs a browser
            raise BuildError(f"card-fit precheck failed: {e} (CARDS=0 skips it)")
    audio_files = attach_recorded_audio(content, app, log) if audio else []
    cue_problems = check_cues(content, app)
    if cue_problems:
        raise BuildError("audio cue mismatches:\n" + "\n".join(cue_problems))
    body = dumps({k: v for k, v in content.items() if k != "version"})
    content_hash = hashlib.sha256(body.encode()).hexdigest()
    version = f"{content_hash[:8]}-{code_hash}"
    content["version"] = version
    content["content_hash"] = content_hash

    # ---- fresh output folder
    if out.exists():
        for p in sorted(out.iterdir()):
            if p.name in ("og",) and og is False:
                continue          # keep existing OG images when they are not rebuilt
            if p.is_dir():
                shutil.rmtree(p)
            else:
                p.unlink()
    out.mkdir(parents=True, exist_ok=True)
    (out / "data").mkdir()
    cstr = dumps(content)
    cfile = f"content.{h8(cstr)}.json"
    (out / "data" / cfile).write_text(cstr, encoding="utf-8")
    search = node("""
import { readFileSync } from "node:fs";
import { buildAskIndex } from "%s/js/core/search.js";
const content = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(buildAskIndex(content)));
""" % app.as_posix(), stdin=cstr)
    sfile = f"search.{h8(search)}.json"
    (out / "data" / sfile).write_text(search, encoding="utf-8")
    manifest = {"version": version, "content_hash": content_hash, "withdrawn": content["withdrawn"],
                "files": {"content": cfile, "search": sfile}, "days": len(content["days"])}
    (out / "data" / "manifest.json").write_text(dumps(manifest), encoding="utf-8")
    index_src = (app / "index.html").read_text(encoding="utf-8")
    entry = re.search(r'<script type="module" src="js/ui/app.js"></script>', index_src)
    if not entry:
        raise BuildError('app/index.html has no <script type="module" src="js/ui/app.js">')
    index_src = index_src[:entry.end()] + "\n" + head_hints(app, cfile) + index_src[entry.end():]
    shell = Shell(index_src)

    # ---- assets
    copied = copy_app(app, out)
    check_js(out)
    icon_files = render_icons(app, out, ROOT / ".cache" / "icons") if icons else []
    if icons:
        icon_files.append(render_badge(out, ROOT / ".cache" / "icons"))
    shortcuts = [{"name": s["name"], "short_name": s["name"], "url": s["url"],
                  "icons": [{"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png"}]}
                 for s in routes.get("shortcuts", [])]
    wm = json.loads((app / "manifest.template.json").read_text())
    wm["shortcuts"] = shortcuts
    wm["id"] = base_path
    (out / "sw-core.js").write_text(strip_js_comments(sw_core(app)), encoding="utf-8")
    r = subprocess.run(["node", "--check", str(out / "sw-core.js")], capture_output=True, text=True)
    if r.returncode:
        raise BuildError(f"sw-core.js does not parse: {r.stderr[:500]}")

    # ---- pages
    reg = og_images.Registries({k: content[k] for k in ("saints", "works", "translations", "themes", "sayings", "days")},
                               base_url)
    images = {}
    if og:
        og_items = [{"kind": "day", "record": d} for d in content["days"]] + \
                   [{"kind": "saying", "record": s} for s in content["sayings"] if s.get("use", "main") == "main"]
        images = og_images.build(og_items, reg, out_dir=out, cache_dir=ROOT / ".cache" / "og", app_dir=app,
                                 base_url=base_url)
    elif (out / "og").exists():
        for p in sorted((out / "og").glob("*.png")):
            m = re.fullmatch(r"(.+)\.[0-9a-f]{8}\.png", p.name)
            if m:
                images[m.group(1)] = {"path": f"og/{p.name}", "url": f"{base_url}og/{p.name}", "width": 1200,
                                      "height": 630, "alt": "", "mode": "cached"}
    site_image = images.get("site")
    if og:
        site_image = og_images.site_card(reg, out_dir=out, cache_dir=ROOT / ".cache" / "og", app_dir=app,
                                         base_url=base_url)
    if site_image:
        site_image = dict(site_image, alt=og_images.site_card_alt(day_rules.predominant_count(reg.days.values())))

    def social(title: str, description: str, url: str) -> str:
        return og_images.social_meta({"title": title, "description": description, "url": url}, site_image,
                                     og_type="website")

    default_desc = re.search(r'<meta name="description" content="([^"]*)">', shell.src)
    default_desc = html.unescape(default_desc.group(1)) if default_desc else ""
    pages = []
    sitemap = []
    enum = {
        "days": [d["id"] for d in content["days"]],
        "sayings": [s["id"] for s in content["sayings"] if s.get("use", "main") == "main"],
        "themes": [t["id"] for t in content["themes"]],
        "saints": [s["id"] for s in content["saints"]],
        "works": [w["id"] for w in content["works"]],
        "paths": [p["id"] for p in content["paths"]],
        "scripture_books": sorted({sc["book_slug"] for d in content["days"] for sc in d["meditation"].get("scripture", [])
                                   if sc.get("book_slug")}),
    }
    for route in routes["routes"]:
        path = route["path"]
        if ":" not in path:
            title = f"{route.get('title')} — The Neptic Fathers" if path != "/" else "The Neptic Fathers"
            private = route.get("noindex") or route.get("name") in PRIVATE_ROUTES
            robots = "noindex" if private else None
            canonical = base_url if route.get("shareable") is False else base_url + path.lstrip("/")
            pages.append(write_page(out, path, shell.page(
                title=title, canonical=canonical, robots=robots,
                social=social(route.get("title") if path != "/" else "The Neptic Fathers", default_desc, canonical))))
            if not private:
                sitemap.append(canonical)
            continue
        ids = enum.get(route.get("enumerate"), [])
        for i in ids:
            p = re.sub(r":(id|book)", i, path)
            if route.get("prerender") == "day":
                rec = next(d for d in content["days"] if d["id"] == i)
                text = og_images.render_share_page("day", rec, reg, image=images.get(i), shell=shell.parts(),
                                                   base_path=base_path, app_dir=app)
            elif route.get("prerender") == "saying":
                rec = next(s for s in content["sayings"] if s["id"] == i)
                text = og_images.render_share_page("saying", rec, reg, image=images.get(i), shell=shell.parts(),
                                                   base_path=base_path, app_dir=app)
            else:
                etitle, edesc = entity_meta(route.get("enumerate"), i, content)
                url = base_url + p.lstrip("/")
                text = shell.page(title=f"{etitle} — The Neptic Fathers", canonical=url, description=edesc or None,
                                  social=social(etitle, edesc or default_desc, url))
            pages.append(write_page(out, p, text))
            sitemap.append(base_url + p.lstrip("/"))
    for w in src["withdrawn"]:
        kind = "day" if w.get("kind") == "day" else "saying"
        p = f"/{'d' if kind == 'day' else 's'}/{w['id']}/"
        pages.append(write_page(out, p, og_images.render_tombstone(kind, w["id"], reg, shell=shell.parts(),
                                                                    base_path=base_path, app_dir=app)))
    nf = shell.page(title="This page isn't here — The Neptic Fathers", canonical=base_url, robots="noindex")
    (out / "404.html").write_text(stamp_csp(strip_html_comments(nf)), encoding="utf-8")
    (out / "sitemap.xml").write_text(sitemap_xml(list(dict.fromkeys(sitemap))), encoding="utf-8")
    (out / "robots.txt").write_text(robots_txt(base_url, base_path), encoding="utf-8")
    # guide (network-only; not precached)
    if (ROOT / "guide").is_dir():
        shutil.copytree(ROOT / "guide", out / "guide", ignore=shutil.ignore_patterns(".*", "*.md"))
    # recorded audio, when present (not precached)
    if (content_dir / "audio").is_dir():
        shutil.copytree(content_dir / "audio", out / "audio")
    if audio_files:
        (out / "audio").mkdir(exist_ok=True)
        for f in audio_files:
            shutil.copy2(f, out / "audio" / f.name)

    # ---- web manifest (screenshots are taken from the pages just written)
    shots_on = icons and os.environ.get("SCREENSHOTS", "1") != "0"
    if shots_on and enum["days"] and enum["sayings"]:
        ordinary = [d["id"] for d in content["days"] if d.get("kind") == "ordinary"] or enum["days"]
        wm["screenshots"] = render_screenshots(out, base_path, ordinary[0], enum["sayings"][0],
                                               ROOT / ".cache" / "screenshots", version)
    (out / "manifest.webmanifest").write_text(json.dumps(wm, ensure_ascii=False, indent=1), encoding="utf-8")

    # ---- service worker
    precache = ["./", "manifest.webmanifest", "routes.json", "sw-core.js"] + \
        [c for c in copied if c.startswith(("css/", "js/", "fonts/")) and not c.endswith((".txt", ".md"))] + \
        [i for i in icon_files if i != "icons/icon-512.png" and i != "icons/icon-maskable-512.png"] + \
        [u for u, f in (("guide/", "guide/index.html"), ("guide/guide.css", "guide/guide.css")) if (out / f).exists()]
    data_files = ["data/manifest.json", f"data/{cfile}", f"data/{sfile}"]
    for u in precache + data_files:
        p = out / ("index.html" if u == "./" else u + "index.html" if u.endswith("/") else u)
        if not p.exists():
            raise BuildError(f"service worker lists {u}, which does not exist")
    sw = (app / "sw.template.js").read_text(encoding="utf-8")
    sw = sw.replace("__VERSION__", version).replace("__DATA_HASH__", content_hash[:8])
    sw = sw.replace("__PRECACHE__", json.dumps(precache)).replace("__DATA_FILES__", json.dumps(data_files))
    (out / "sw.js").write_text(strip_js_comments(sw), encoding="utf-8")
    r = subprocess.run(["node", "--check", str(out / "sw.js")], capture_output=True, text=True)
    if r.returncode:
        raise BuildError(f"sw.js does not parse: {r.stderr[:500]}")
    (out / ".nojekyll").write_text("")

    # ---- checks
    for p in out.rglob("*.html"):
        t = p.read_text(encoding="utf-8")
        if re.search(r'\sstyle="', t):
            raise BuildError(f"{p.relative_to(out)} has an inline style (the CSP allows none)")
    if (out / "templates").exists():
        raise BuildError("app/templates/ must not be deployed")
    rep, errs = measure(out, len(content["days"]))
    log(budget_report(rep))
    if errs:
        raise BuildError("budget failures:\n" + "\n".join(errs))
    info = {"version": version, "content_hash": content_hash, "days": len(content["days"]),
            "sayings": len(enum["sayings"]), "pages": len(pages) + 1, "og_images": len(images), "budgets": rep}
    (ROOT / ".cache").mkdir(exist_ok=True)
    (ROOT / ".cache" / "last_build.json").write_text(json.dumps(info, indent=1))
    log(f"site built: {out} · version {version} · {info['days']} days · {info['sayings']} sayings · {info['pages']} pages")
    return info


def serve(root: Path, port: int) -> None:
    """Serve root at /neptic-fathers/ like GitHub Pages (404.html for unknown paths)."""
    import http.server
    import functools

    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def translate_path(self, path):
            p = path.split("?", 1)[0]
            if p.startswith(BASE_PATH):
                p = "/" + p[len(BASE_PATH):]
            return str(root) + p

        def send_error(self, code, message=None, explain=None):
            if code == 404 and (root / "404.html").exists():
                body = (root / "404.html").read_bytes()
                self.send_response(404)
                self.send_header("content-type", "text/html; charset=utf-8")
                self.end_headers()
                self.wfile.write(body)
                return
            super().send_error(code, message, explain)

    http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(H, directory=str(root))).serve_forever()


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--content", type=Path, default=Path(os.environ.get("NF_CONTENT", CONTENT)))
    ap.add_argument("--out", type=Path, default=SITE)
    ap.add_argument("--app", type=Path, default=APP)
    ap.add_argument("--base-url", default=BASE_URL)
    ap.add_argument("--budgets-only", action="store_true")
    ap.add_argument("--no-icons", action="store_true")
    ap.add_argument("--serve", action="store_true")
    ap.add_argument("--port", type=int, default=8766)
    a = ap.parse_args(argv)
    if a.serve:
        print(f"http://127.0.0.1:{a.port}{BASE_PATH}")
        serve(a.out, a.port)
        return 0
    if a.budgets_only:
        man = read_json(a.out / "data" / "manifest.json", {}) or {}
        rep, errs = measure(a.out, int(man.get("days", 0)))
        print(budget_report(rep))
        for e in errs:
            print("FAIL", e)
        return 1 if errs else 0
    og = os.environ.get("OG", "1") != "0"
    cards = os.environ.get("CARDS", "1") != "0"
    try:
        build(a.content.resolve(), a.out.resolve(), a.app.resolve(), a.base_url, og=og, cards=cards,
              icons=not a.no_icons)
    except BuildError as e:
        print(f"BUILD FAILED: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
