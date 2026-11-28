#!/usr/bin/env python3
"""Public-domain Scripture for the meditations (DESIGN 3.6, 5.6). CI-safe.

Texts: vendor/scripture/brenton_lxx_vpl.txt (Brenton's Septuagint, Old Testament) and
kjv_vpl.txt (King James Version, New Testament), eBible.org VPL files "BOOK C:V text".
"[...]" marks translators' italics and is stripped before matching. Psalms are cited in the
traditional LXX numbering (printed Brenton numbering without superscriptions); the Psalm map
(vendor/scripture/psalm_map.json, tools/psalm_map.py) turns them into file verses and KJV numbers.

Lookup, for the commentary writers (the only way Scripture enters a meditation):
    .venv/bin/python tools/scripture.py lookup "Ps 50:17"            # Brenton (OT default)
    .venv/bin/python tools/scripture.py lookup "Mt 5:8"              # KJV (NT default)
    .venv/bin/python tools/scripture.py lookup "Ps 50:17" --tr kjv   # the KJV numbering 51:17
    .venv/bin/python tools/scripture.py lookup "1 Kgdms 3:10" --json
It prints the verse text, the display form ("Ps 50:17 (51:17 KJV)"; "1 Kingdoms (1 Samuel) 3:10")
and the "tr" to record.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import VENDOR_SCRIPTURE, read_json  # noqa: E402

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
    t = tr or ("kjv" if BOOK[code]["testament"] == "NT" else "brenton")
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
                    raise RefError(f"Ps {r['c']}:{v} (LXX) has no KJV verse")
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
        raise RefError(f"{ref!r}: {missing[0][0]} {missing[0][1]}:{missing[0][2]} does not exist in {t}")
    return {"ref": ref, "tr": t, "parsed": r, "keys": keys, "text": " ".join(strip_italics(text[k]) for k in keys),
            "display": display_ref(ref)}


def display_ref(ref: str) -> str:
    """'Ps 50:17' -> 'Ps 50:17 (51:17 KJV)'; '1 Kgdms 3:10' -> '1 Kingdoms (1 Samuel) 3:10'."""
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
            if kcv.split("-")[0] != f"{r['c']}:{r['v']}" or True:
                out += f" ({kcv} KJV)" if kcv != cv else ""
        return out
    name = b["name"] + (f" ({b['western']})" if b["western"] else "")
    return f"{name} {cv}"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    lk = sub.add_parser("lookup", help="print a passage")
    lk.add_argument("ref")
    lk.add_argument("--tr", choices=["brenton", "kjv"])
    lk.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)
    try:
        res = verses(a.ref, a.tr)
    except RefError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    if a.json:
        print(json.dumps({k: res[k] for k in ("ref", "tr", "display", "text", "keys")}, ensure_ascii=False))
    else:
        print(f"{res['display']}  [{ 'Brenton LXX' if res['tr'] == 'brenton' else 'KJV'}; record \"tr\": \"{res['tr']}\"]")
        print(res["text"])
        if res["parsed"]["book"] == "PSA" and res["tr"] == "brenton":
            print("(file verses: " + ", ".join(f"{k[1]}:{k[2]}" for k in res["keys"]) + ")")
    return 0


if __name__ == "__main__":
    sys.exit(main())
