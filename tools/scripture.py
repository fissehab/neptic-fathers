#!/usr/bin/env python3
"""Scripture for the meditations (DESIGN 3.6, 5.6, Addendum D).

Texts:
  * Old Testament: vendor/scripture/brenton_lxx_vpl.txt (Brenton's Septuagint, public domain),
    an eBible.org VPL file "BOOK C:V text". CI-safe.
  * New Testament: the Revised Standard Version (copyrighted; Addendum D). Only the owner's local
    copy holds it: source_books/rsv_nt_verses.txt (pasted from Bible Gateway), parsed by
    `scripture.py ingest-rsv` into work/scripture/rsv_nt.json (book -> chapter -> verse -> text;
    NF_RSV overrides the path). Neither is ever committed; CI checks RSV quotations against the
    hash manifest content/scripture_verification.json (tools/verify_scripture.py).
  * vendor/scripture/kjv_vpl.txt (King James Version) stays for the Psalm map (Hebrew numbering)
    and is available as --tr kjv.
"[...]" marks translators' italics and is stripped before matching. Psalms are cited in the
traditional LXX numbering (printed Brenton numbering without superscriptions); the Psalm map
(vendor/scripture/psalm_map.json, tools/psalm_map.py) turns them into file verses and Hebrew
(KJV/RSV) numbers.

Lookup, for the commentary writers (the only way Scripture enters a meditation):
    .venv/bin/python tools/scripture.py lookup "Ps 50:17"            # Brenton (OT default)
    .venv/bin/python tools/scripture.py lookup "Mt 5:8"              # RSV (NT default; local only)
    .venv/bin/python tools/scripture.py lookup "Ps 50:17" --tr kjv   # the Hebrew numbering 51:17
    .venv/bin/python tools/scripture.py lookup "1 Kgdms 3:10" --json
    .venv/bin/python tools/scripture.py verify "Mt 5:8" "Blessed are the pure in heart"
    .venv/bin/python tools/scripture.py ingest-rsv                   # re-parse the owner's RSV copy
It prints the verse text, the display form ("Ps 50:17 (51:17 Hebrew)"; "1 Kingdoms (1 Samuel) 3:10")
and the "tr" to record.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import SOURCE_BOOKS, VENDOR_SCRIPTURE, WORK, read_json, write_json  # noqa: E402

TR_LABEL = {"brenton": "Brenton LXX", "kjv": "KJV", "rsv": "RSV"}
TRANSLATIONS = tuple(TR_LABEL)
RSV_SOURCE = SOURCE_BOOKS / "rsv_nt_verses.txt"


def rsv_path() -> Path:
    """The parsed local RSV (work/scripture/rsv_nt.json); NF_RSV overrides it (tests)."""
    return Path(os.environ.get("NF_RSV", WORK / "scripture" / "rsv_nt.json"))


def default_tr(code: str) -> str:
    """The translation a book is quoted in: RSV for the New Testament, Brenton for the Old."""
    return "rsv" if BOOK[code]["testament"] == "NT" else "brenton"

# code, LXX display name, Western name (or None), testament, aliases
BOOKS = [
    ("GEN", "Genesis", None, "OT", ["gen", "gn", "genesis"]),
    ("EXO", "Exodus", None, "OT", ["ex", "exod", "exo", "exodus"]),
    ("LEV", "Leviticus", None, "OT", ["lev", "lv", "leviticus"]),
    ("NUM", "Numbers", None, "OT", ["num", "nm", "numbers"]),
    ("DEU", "Deuteronomy", None, "OT", ["deut", "dt", "deu", "deuteronomy"]),
    ("JOS", "Joshua", None, "OT", ["josh", "jos", "joshua", "jesus navi"]),
    ("JDG", "Judges", None, "OT", ["judg", "jdg", "jgs", "judges"]),
    ("RUT", "Ruth", None, "OT", ["ruth", "ru", "rut"]),
    ("1SA", "1 Kingdoms", "1 Samuel", "OT", ["1 kgdms", "1 kingdoms", "1 sam", "1 sm", "1 samuel", "1 reigns", "i kingdoms"]),
    ("2SA", "2 Kingdoms", "2 Samuel", "OT", ["2 kgdms", "2 kingdoms", "2 sam", "2 sm", "2 samuel", "2 reigns", "ii kingdoms"]),
    ("1KI", "3 Kingdoms", "1 Kings", "OT", ["3 kgdms", "3 kingdoms", "1 kgs", "1 kings", "3 reigns", "iii kingdoms"]),
    ("2KI", "4 Kingdoms", "2 Kings", "OT", ["4 kgdms", "4 kingdoms", "2 kgs", "2 kings", "4 reigns", "iv kingdoms"]),
    ("1CH", "1 Chronicles", None, "OT", ["1 chr", "1 chron", "1 chronicles", "1 paralipomenon", "1 par"]),
    ("2CH", "2 Chronicles", None, "OT", ["2 chr", "2 chron", "2 chronicles", "2 paralipomenon", "2 par"]),
    ("EZR", "2 Esdras", "Ezra", "OT", ["ezra", "ezr", "2 esdras"]),
    ("NEH", "Nehemiah", None, "OT", ["neh", "nehemiah"]),
    ("ESG", "Esther", None, "OT", ["esth", "est", "esther"]),
    ("JOB", "Job", None, "OT", ["job", "jb"]),
    ("PSA", "Psalms", None, "OT", ["ps", "psa", "pss", "psalm", "psalms"]),
    ("PRO", "Proverbs", None, "OT", ["prov", "prv", "pro", "proverbs"]),
    ("ECC", "Ecclesiastes", None, "OT", ["eccl", "eccles", "ecc", "qoh", "ecclesiastes"]),
    ("SOL", "Song of Songs", None, "OT", ["song", "sg", "song of songs", "song of solomon", "cant", "canticles"]),
    ("ISA", "Isaiah", None, "OT", ["isa", "is", "isaiah", "esaias"]),
    ("JER", "Jeremiah", None, "OT", ["jer", "jeremiah", "jeremias"]),
    ("LAM", "Lamentations", None, "OT", ["lam", "lamentations"]),
    ("EZE", "Ezekiel", None, "OT", ["ezek", "ez", "eze", "ezekiel", "iezekiel"]),
    ("DNG", "Daniel", None, "OT", ["dan", "dn", "daniel"]),
    ("HOS", "Hosea", None, "OT", ["hos", "hosea", "osee"]),
    ("JOE", "Joel", None, "OT", ["joel", "jl"]),
    ("AMO", "Amos", None, "OT", ["amos", "am"]),
    ("OBA", "Obadiah", None, "OT", ["obad", "ob", "obadiah", "abdiou"]),
    ("JON", "Jonah", None, "OT", ["jonah", "jon", "jonas"]),
    ("MIC", "Micah", None, "OT", ["mic", "micah", "michaeas"]),
    ("NAH", "Nahum", None, "OT", ["nah", "nahum", "naoum"]),
    ("HAB", "Habakkuk", None, "OT", ["hab", "habakkuk", "ambakoum"]),
    ("ZEP", "Zephaniah", None, "OT", ["zeph", "zep", "zephaniah", "sophonias"]),
    ("HAG", "Haggai", None, "OT", ["hag", "haggai", "aggaeus"]),
    ("ZEC", "Zechariah", None, "OT", ["zech", "zec", "zechariah", "zacharias"]),
    ("MAL", "Malachi", None, "OT", ["mal", "malachi", "malachias"]),
    ("TOB", "Tobit", None, "OT", ["tob", "tobit", "tobias"]),
    ("JDT", "Judith", None, "OT", ["jdt", "judith"]),
    ("WIS", "Wisdom of Solomon", None, "OT", ["wis", "wisdom", "wisdom of solomon"]),
    ("SIR", "Sirach", None, "OT", ["sir", "sirach", "ecclus", "ecclesiasticus"]),
    ("BAR", "Baruch", None, "OT", ["bar", "baruch"]),
    ("EPJ", "Epistle of Jeremiah", None, "OT", ["epjer", "ep jer", "epistle of jeremiah", "letter of jeremiah"]),
    ("SUS", "Susanna", None, "OT", ["sus", "susanna"]),
    ("BEL", "Bel and the Dragon", None, "OT", ["bel", "bel and the dragon"]),
    ("1MA", "1 Maccabees", None, "OT", ["1 macc", "1 mac", "1 maccabees"]),
    ("2MA", "2 Maccabees", None, "OT", ["2 macc", "2 mac", "2 maccabees"]),
    ("3MA", "3 Maccabees", None, "OT", ["3 macc", "3 mac", "3 maccabees"]),
    ("4MA", "4 Maccabees", None, "OT", ["4 macc", "4 mac", "4 maccabees"]),
    ("1ES", "1 Esdras", None, "OT", ["1 esd", "1 esdras"]),
    ("PRM", "Prayer of Manasseh", None, "OT", ["pr man", "prayer of manasseh", "manasseh"]),
    ("MAT", "Matthew", None, "NT", ["mt", "matt", "mat", "matthew"]),
    ("MAR", "Mark", None, "NT", ["mk", "mar", "mark", "mrk"]),
    ("LUK", "Luke", None, "NT", ["lk", "luk", "luke"]),
    ("JOH", "John", None, "NT", ["jn", "joh", "john", "jhn"]),
    ("ACT", "Acts", None, "NT", ["acts", "act", "ac"]),
    ("ROM", "Romans", None, "NT", ["rom", "rm", "romans"]),
    ("1CO", "1 Corinthians", None, "NT", ["1 cor", "1 co", "1 corinthians"]),
    ("2CO", "2 Corinthians", None, "NT", ["2 cor", "2 co", "2 corinthians"]),
    ("GAL", "Galatians", None, "NT", ["gal", "galatians"]),
    ("EPH", "Ephesians", None, "NT", ["eph", "ephesians"]),
    ("PHI", "Philippians", None, "NT", ["phil", "php", "philippians"]),
    ("COL", "Colossians", None, "NT", ["col", "colossians"]),
    ("1TH", "1 Thessalonians", None, "NT", ["1 thess", "1 thes", "1 th", "1 thessalonians"]),
    ("2TH", "2 Thessalonians", None, "NT", ["2 thess", "2 thes", "2 th", "2 thessalonians"]),
    ("1TI", "1 Timothy", None, "NT", ["1 tim", "1 tm", "1 timothy"]),
    ("2TI", "2 Timothy", None, "NT", ["2 tim", "2 tm", "2 timothy"]),
    ("TIT", "Titus", None, "NT", ["tit", "ti", "titus"]),
    ("PHM", "Philemon", None, "NT", ["phlm", "philem", "phm", "philemon"]),
    ("HEB", "Hebrews", None, "NT", ["heb", "hebrews"]),
    ("JAM", "James", None, "NT", ["jas", "jm", "james"]),
    ("1PE", "1 Peter", None, "NT", ["1 pet", "1 pt", "1 peter"]),
    ("2PE", "2 Peter", None, "NT", ["2 pet", "2 pt", "2 peter"]),
    ("1JO", "1 John", None, "NT", ["1 jn", "1 john", "1 jo"]),
    ("2JO", "2 John", None, "NT", ["2 jn", "2 john", "2 jo"]),
    ("3JO", "3 John", None, "NT", ["3 jn", "3 john", "3 jo"]),
    ("JUD", "Jude", None, "NT", ["jude", "jud"]),
    ("REV", "Revelation", None, "NT", ["rev", "rv", "revelation", "apocalypse", "apoc"]),
]
BOOK = {b[0]: {"code": b[0], "name": b[1], "western": b[2], "testament": b[3]} for b in BOOKS}
ORDER = [b[0] for b in BOOKS]
ALIAS = {}
for code, name, western, _, aliases in BOOKS:
    for a in aliases + [name.lower(), code.lower()] + ([western.lower()] if western else []):
        ALIAS[re.sub(r"[.\s]+", " ", a).strip()] = code

REF_RE = re.compile(r"^\s*(?P<book>(?:[1-4]|i{1,3}|iv)?\s*[A-Za-z][A-Za-z. ]*?)\.?\s+(?P<c>\d+)(?::(?P<v>\d+)"
                    r"(?:\s*[-–]\s*(?:(?P<c2>\d+):)?(?P<v2>\d+))?)?\s*$")
ROMAN_PREFIX = {"i": "1", "ii": "2", "iii": "3", "iv": "4"}


class RefError(ValueError):
    pass


def parse_ref(ref: str) -> dict:
    """'Ps 50:17-19' -> {book: 'PSA', c: 50, v: 17, c2: 50, v2: 19}. Chapter-only refs have v None."""
    m = REF_RE.match(ref.replace(" ", " "))
    if not m:
        raise RefError(f"not a Scripture reference: {ref!r}")
    b = re.sub(r"[.\s]+", " ", m.group("book")).strip().lower()
    parts = b.split(" ", 1)
    if parts[0] in ROMAN_PREFIX and len(parts) == 2:
        b = ROMAN_PREFIX[parts[0]] + " " + parts[1]
    b = re.sub(r"^([1-4])(?=[a-z])", r"\1 ", b)
    code = ALIAS.get(b)
    if not code:
        raise RefError(f"unknown book {m.group('book')!r} in {ref!r}")
    c = int(m.group("c"))
    v = int(m.group("v")) if m.group("v") else None
    c2 = int(m.group("c2")) if m.group("c2") else c
    v2 = int(m.group("v2")) if m.group("v2") else v
    if v is not None and (c2, v2) < (c, v):
        raise RefError(f"reversed range in {ref!r}")
    return {"book": code, "c": c, "v": v, "c2": c2, "v2": v2}


def strip_italics(t: str) -> str:
    return re.sub(r"[\[\]]", "", t)


@lru_cache(maxsize=None)
def load_vpl(tr: str) -> dict[tuple[str, int, int], str]:
    if tr == "rsv":
        return load_rsv(str(rsv_path()))
    fn = {"brenton": "brenton_lxx_vpl.txt", "kjv": "kjv_vpl.txt"}[tr]
    out = {}
    with open(VENDOR_SCRIPTURE / fn, encoding="utf-8-sig") as f:
        for line in f:
            # Brenton has lettered additions (e.g. "PRO 4:27a", "4:27b"). They belong to the
            # base verse: append them to it instead of letting them overwrite it.
            m = re.match(r"^(\S+) (\d+):(\d+)([a-z]?) ?(.*)$", line.rstrip("\n"))
            if m:
                key = (m.group(1), int(m.group(2)), int(m.group(3)))
                if m.group(4) and key in out:
                    out[key] = f"{out[key]} {m.group(5)}".strip()
                else:
                    out[key] = m.group(5)
    return out


# ---------------------------------------------------------------- the RSV (local only)

class RsvMissing(RefError):
    """The local RSV (work/scripture/rsv_nt.json) is absent: CI, or `ingest-rsv` not run yet."""


@lru_cache(maxsize=None)
def load_rsv(path: str) -> dict[tuple[str, int, int], str]:
    p = Path(path)
    if not p.exists():
        raise RsvMissing(f"the RSV is local only and {p} does not exist "
                         f"(run `tools/scripture.py ingest-rsv` with {RSV_SOURCE.relative_to(SOURCE_BOOKS.parent)})")
    data = json.loads(p.read_text(encoding="utf-8"))
    out = {}
    for code, chapters in data["verses"].items():
        for c, vs in chapters.items():
            for v, t in vs.items():
                out[(code, int(c), int(v))] = t
    return out


def rsv_available() -> bool:
    return rsv_path().exists()


_PASTE_HEADER = re.compile(r"^\s*(?P<ref>(?:[1-3] )?[A-Z][A-Za-z]+(?: of [A-Z][a-z]+)? \d+:\d+(?:\s*[-–]\s*(?:\d+:)?\d+)?)\s*$")
_PASTE_FOOTNOTE = re.compile(r"^\s*(?:[1-3] )?[A-Z][A-Za-z]+ \d+:\d+\s+\S")
_FOOTNOTE_MARK = re.compile(r"\[[a-z]{1,2}\]")
_XREF_MARK = re.compile(r"\([A-Z]{1,2}\)")


def _split_verses(ref: str, text: str) -> tuple[dict[tuple[str, int, int], str], list[str]]:
    """'41 But ... 42 one thing ...' -> {(LUK, 10, 41): 'But ...', (LUK, 10, 42): 'one thing ...'}.
    Bible Gateway prints a chapter's first verse with the chapter number instead of '1'."""
    r = parse_ref(ref)
    if r["v"] is None:
        return {}, [f"{ref}: a passage needs chapter and verse"]
    seq, c, v = [], r["c"], r["v"]
    while True:
        seq.append((c, v))
        if (c, v) == (r["c2"], r["v2"]):
            break
        if c < r["c2"] and v >= 200:
            return {}, [f"{ref}: cannot walk the range"]
        v += 1
        if c < r["c2"] and f" {c + 1} " in f" {text} " and f" {v} " not in f" {text} ":
            c, v = c + 1, 1
    starts, pos, problems = [], 0, []
    for (c, v) in seq:
        num = c if v == 1 else v
        m = re.compile(rf"(?:^|(?<=\s)){num}\s+(?=\S)").search(text, pos)
        if not m:
            problems.append(f"{ref}: verse number {num} ({c}:{v}) not found")
            return {}, problems
        starts.append((m.start(), m.end(), c, v))
        pos = m.end()
    if text[:starts[0][0]].strip():
        problems.append(f"{ref}: text before the first verse number: {text[:starts[0][0]].strip()[:60]!r}")
    out = {}
    for i, (s0, e0, c, v) in enumerate(starts):
        end = starts[i + 1][0] if i + 1 < len(starts) else len(text)
        t = re.sub(r"\s+", " ", text[e0:end]).strip()
        if not t:
            problems.append(f"{ref}: verse {c}:{v} is empty")
        out[(r["book"], c, v)] = t
    return out, problems


def parse_rsv_paste(raw: str) -> tuple[dict[tuple[str, int, int], str], list[str]]:
    """Parse passages pasted from Bible Gateway: a reference line ('1 Corinthians 13:4'), then
    'Revised Standard Version', then the text with leading verse numbers; section headings, footnote
    markers ([a]), cross-reference markers ((A)), footnote lines ('Luke 10:42 Other ancient ...')
    and the copyright footer are dropped. Returns the verses and a list of problems."""
    lines = raw.replace(" ", " ").replace("﻿", "").split("\n")
    blocks, cur = [], None
    for ln in lines:
        m = _PASTE_HEADER.match(ln)
        if m:
            try:
                parse_ref(m.group("ref"))
                cur = {"ref": m.group("ref"), "lines": []}
                blocks.append(cur)
                continue
            except RefError:
                pass
        if cur is not None:
            cur["lines"].append(ln)
    verses_out: dict[tuple[str, int, int], str] = {}
    problems: list[str] = []
    for b in blocks:
        body, started = [], False
        for ln in b["lines"]:
            t = ln.strip()
            if not t or t.startswith("Revised Standard Version") or "copyright ©" in t.lower():
                continue
            if _PASTE_FOOTNOTE.match(t):
                break                       # footnotes follow the text; nothing after them is verse text
            if not started:
                if not re.match(r"^\d+\s", t):
                    continue                # a section heading ("Testing the Spirits")
                started = True
            body.append(t)
        if not body:
            problems.append(f"{b['ref']}: no verse text")
            continue
        text = _XREF_MARK.sub("", _FOOTNOTE_MARK.sub("", " ".join(body)))
        vs, probs = _split_verses(b["ref"], re.sub(r"\s+", " ", text).strip())
        problems += probs
        for k, t in vs.items():
            if k in verses_out and verses_out[k] != t:
                problems.append(f"{b['ref']}: {k[0]} {k[1]}:{k[2]} differs from an earlier copy")
            verses_out[k] = t
    return verses_out, problems


def rsv_json(vs: dict[tuple[str, int, int], str], source: str) -> dict:
    tree: dict = {}
    for (code, c, v) in sorted(vs, key=lambda k: (ORDER.index(k[0]), k[1], k[2])):
        tree.setdefault(code, {}).setdefault(str(c), {})[str(v)] = vs[(code, c, v)]
    return {"translation": "Revised Standard Version (copyrighted; local only, never committed)",
            "source": source, "verse_count": len(vs), "verses": tree}


def ingest_rsv(src: Path = RSV_SOURCE, dest: Path | None = None) -> tuple[int, list[str]]:
    dest = dest or rsv_path()
    vs, problems = parse_rsv_paste(src.read_text(encoding="utf-8"))
    try:
        label = src.resolve().relative_to(SOURCE_BOOKS.parent).as_posix()
    except ValueError:
        label = src.name
    dest.parent.mkdir(parents=True, exist_ok=True)
    write_json(dest, rsv_json(vs, label))
    load_rsv.cache_clear()
    load_vpl.cache_clear()
    return len(vs), problems


@lru_cache(maxsize=None)
def psalm_map() -> dict | None:
    return read_json(VENDOR_SCRIPTURE / "psalm_map.json")


def lxx_psalm_to_file(c: int, v: int) -> tuple[int, int]:
    """Traditional LXX Ps c:v -> Brenton file verse."""
    pm = psalm_map()
    if pm is None:
        raise RefError("vendor/scripture/psalm_map.json is not built yet (make psalm-map)")
    ps = pm["psalms"].get(str(c))
    if ps is None:
        raise RefError(f"Psalm {c} is not in the Psalm map")
    fv = ps["lxx_to_file"].get(str(v))
    if fv is None:
        raise RefError(f"Ps {c}:{v} does not exist in the traditional LXX numbering")
    return c, int(fv)


def lxx_psalm_to_kjv(c: int, v: int) -> tuple[int, int] | None:
    pm = psalm_map()
    if pm is None:
        return None
    ps = pm["psalms"].get(str(c))
    if not ps:
        return None
    k = ps["lxx_to_kjv"].get(str(v))
    if not k:
        return None
    kc, kv = k.split(":")
    return int(kc), int(kv)


def verses(ref: str, tr: str | None = None) -> dict:
    """Resolve a reference to its verses in the given translation."""
    r = parse_ref(ref)
    code = r["book"]
    t = tr or default_tr(code)
    if t not in TRANSLATIONS:
        raise RefError(f"unknown translation {t!r}")
    if t == "rsv" and BOOK[code]["testament"] != "NT":
        raise RefError(f"{ref!r}: the RSV is used for the New Testament only")
    if r["v"] is None:
        raise RefError(f"{ref!r}: cite chapter and verse")
    text = load_vpl(t)
    keys = []
    if code == "PSA":
        if r["c"] != r["c2"]:
            raise RefError("a Psalm citation stays within one psalm")
        for v in range(r["v"], r["v2"] + 1):
            if t == "brenton":
                keys.append(("PSA",) + lxx_psalm_to_file(r["c"], v))
            else:
                k = lxx_psalm_to_kjv(r["c"], v)
                if k is None:
                    raise RefError(f"Ps {r['c']}:{v} (LXX) has no Hebrew-numbered verse")
                keys.append(("PSA",) + k)
    else:
        c, v = r["c"], r["v"]
        while True:
            keys.append((code, c, v))
            if (c, v) == (r["c2"], r["v2"]):
                break
            if (code, c, v + 1) in text:
                v += 1
            elif (code, c + 1, 1) in text and c < r["c2"]:
                c, v = c + 1, 1
            else:
                raise RefError(f"{ref!r}: verse {c}:{v + 1} does not exist in {t}")
    missing = [k for k in keys if k not in text]
    if missing:
        if t == "rsv":
            raise RefError(f"{ref!r}: {missing[0][0]} {missing[0][1]}:{missing[0][2]} is not in the local RSV "
                           f"(the RSV omits some verses, e.g. Mt 17:21; otherwise add the passage to "
                           f"{RSV_SOURCE.relative_to(SOURCE_BOOKS.parent)} and run ingest-rsv)")
        raise RefError(f"{ref!r}: {missing[0][0]} {missing[0][1]}:{missing[0][2]} does not exist in {t}")
    return {"ref": ref, "tr": t, "parsed": r, "keys": keys, "text": " ".join(strip_italics(text[k]) for k in keys),
            "display": display_ref(ref)}


def norm_text(t: str) -> str:
    """The form quotations are compared and hashed in: italics brackets dropped, curly quotes
    straightened, whitespace collapsed."""
    t = strip_italics(t)
    t = t.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return re.sub(r"\s+", " ", t).strip()


def quote_matches(quote: str, text: str) -> bool:
    """A quotation is a contiguous run of the passage; a partial verse, a capitalised first letter
    and a dropped final punctuation mark are allowed."""
    q = norm_text(quote).rstrip(".,;:!?")
    t = norm_text(text)
    if not q:
        return False
    if q in t:
        return True
    return bool(q[0].isupper() and (q[0].lower() + q[1:]) in t)


def display_ref(ref: str) -> str:
    """'Ps 50:17' -> 'Ps 50:17 (51:17 Hebrew)'; '1 Kgdms 3:10' -> '1 Kingdoms (1 Samuel) 3:10'.
    The bracketed number is the Hebrew numbering, which the RSV and the KJV share."""
    r = parse_ref(ref)
    b = BOOK[r["book"]]
    cv = f"{r['c']}" + (f":{r['v']}" if r["v"] is not None else "")
    if r["v2"] is not None and (r["c2"], r["v2"]) != (r["c"], r["v"]):
        cv += f"-{r['c2']}:{r['v2']}" if r["c2"] != r["c"] else f"-{r['v2']}"
    if r["book"] == "PSA":
        out = f"Ps {cv}"
        k1 = lxx_psalm_to_kjv(r["c"], r["v"]) if r["v"] is not None else None
        if k1:
            kcv = f"{k1[0]}:{k1[1]}"
            if r["v2"] != r["v"]:
                k2 = lxx_psalm_to_kjv(r["c2"], r["v2"])
                if k2:
                    kcv += f"-{k2[1]}" if k2[0] == k1[0] else f"-{k2[0]}:{k2[1]}"
            out += f" ({kcv} Hebrew)" if kcv != cv else ""
        return out
    name = b["name"] + (f" ({b['western']})" if b["western"] else "")
    return f"{name} {cv}"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    lk = sub.add_parser("lookup", help="print a passage")
    lk.add_argument("ref")
    lk.add_argument("--tr", choices=list(TRANSLATIONS))
    lk.add_argument("--json", action="store_true")
    vf = sub.add_parser("verify", help="check that a quotation is a contiguous run of the passage")
    vf.add_argument("ref")
    vf.add_argument("quote")
    vf.add_argument("--tr", choices=list(TRANSLATIONS))
    ig = sub.add_parser("ingest-rsv", help="parse the owner's RSV copy into work/scripture/rsv_nt.json")
    ig.add_argument("--src", type=Path, default=RSV_SOURCE)
    ig.add_argument("--dest", type=Path)
    a = ap.parse_args(argv)
    if a.cmd == "ingest-rsv":
        if not a.src.exists():
            print(f"error: {a.src} does not exist", file=sys.stderr)
            return 1
        n, problems = ingest_rsv(a.src, a.dest)
        for p in problems:
            print(f"warning: {p}", file=sys.stderr)
        print(f"ingest-rsv: {n} verses -> {a.dest or rsv_path()}")
        return 0
    try:
        res = verses(a.ref, a.tr)
    except RefError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    if a.cmd == "verify":
        if quote_matches(a.quote, res["text"]):
            print(f"ok: {res['display']} [{TR_LABEL[res['tr']]}]")
            return 0
        print(f"error: not a contiguous part of {res['display']} [{TR_LABEL[res['tr']]}]: {res['text']}", file=sys.stderr)
        return 1
    if a.json:
        print(json.dumps({k: res[k] for k in ("ref", "tr", "display", "text", "keys")}, ensure_ascii=False))
    else:
        print(f"{res['display']}  [{TR_LABEL[res['tr']]}; record \"tr\": \"{res['tr']}\"]")
        print(res["text"])
        if res["parsed"]["book"] == "PSA" and res["tr"] == "brenton":
            print("(file verses: " + ", ".join(f"{k[1]}:{k[2]}" for k in res["keys"]) + ")")
    return 0


if __name__ == "__main__":
    sys.exit(main())
