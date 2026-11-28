#!/usr/bin/env python3
"""Verify the Scripture in every meditation (DESIGN 3.6, 5.6). CI-safe (vendor/scripture only).

For each day's meditation.scripture entry:
  * the reference exists (Psalms in the traditional LXX numbering, via the Psalm map);
  * Old Testament uses tr "brenton", New Testament "kjv";
  * a `quote` is a contiguous run of the mapped verse text ("[...]" italics stripped); a partial
    verse, a capitalised first letter and a dropped final punctuation mark are allowed;
  * `allusion_keywords` are all found in the verse;
  * the cited psalm is confirmed in the Psalm map.
In the meditation paragraphs, quotation marks and reference-like strings ("Ps 50:17") are not
allowed: quotations and references go through [[sN]] / [[fN]] markers and their records.
The front end's parser (app/js/ui/format.js parseRef) must read every reference the same way.

    .venv/bin/python tools/verify_scripture.py
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import APP  # noqa: E402
import registry  # noqa: E402
import scripture  # noqa: E402

QUOTE_CHARS = re.compile(r"[\"“”«»]|(?:(?<=\s)|^)[‘'](?=\w)")
REF_LIKE = re.compile(r"\b(?:[1-4]\s)?[A-Z][a-z]{1,12}\.?\s\d{1,3}:\d{1,3}\b")
MARK = re.compile(r"\[\[[sf]\d+\]\]")


def norm(t: str) -> str:
    t = scripture.strip_italics(t)
    t = t.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return re.sub(r"\s+", " ", t).strip()


def quote_ok(quote: str, text: str) -> bool:
    q = norm(quote).rstrip(".,;:!?")
    t = norm(text)
    if q in t:
        return True
    if q and q[0].isupper() and (q[0].lower() + q[1:]) in t:
        return True
    return False


def check_entry(sc: dict) -> list[str]:
    errs = []
    try:
        r = scripture.parse_ref(sc["ref"])
    except scripture.RefError as e:
        return [str(e)]
    want = "kjv" if scripture.BOOK[r["book"]]["testament"] == "NT" else "brenton"
    if sc.get("tr") != want:
        errs.append(f"{sc['ref']}: {'New' if want == 'kjv' else 'Old'} Testament quotations use tr '{want}'")
    try:
        v = scripture.verses(sc["ref"], sc.get("tr") or want)
    except scripture.RefError as e:
        return errs + [str(e)]
    if r["book"] == "PSA":
        pm = scripture.psalm_map() or {"psalms": {}}
        if not pm["psalms"].get(str(r["c"]), {}).get("confirmed"):
            errs.append(f"{sc['ref']}: Psalm {r['c']} is not confirmed in the Psalm map")
    q = sc.get("quote")
    kw = sc.get("allusion_keywords")
    if not q and not kw:
        errs.append(f"{sc['ref']}: needs a quote or allusion_keywords")
    if q and not quote_ok(q, v["text"]):
        errs.append(f"{sc['ref']}: quote is not a contiguous part of {v['tr']} {', '.join(f'{k[1]}:{k[2]}' for k in v['keys'])}")
    for k in kw or []:
        if k.lower() not in norm(v["text"]).lower():
            errs.append(f"{sc['ref']}: allusion keyword '{k}' is not in the verse")
    return errs


def check_paragraphs(day: dict) -> list[str]:
    errs = []
    for i, p in enumerate((day.get("meditation") or {}).get("paragraphs") or []):
        t = MARK.sub(" ", p)
        if QUOTE_CHARS.search(t):
            errs.append(f"paragraph {i + 1}: undeclared quotation marks (quote through a [[sN]] or [[fN]] record)")
        m = REF_LIKE.search(t)
        if m:
            errs.append(f"paragraph {i + 1}: reference-like string '{m.group(0)}' (cite through a [[sN]] record)")
    return errs


def frontend_parity(refs: list[str]) -> list[str]:
    """app/js/ui/format.js parseRef must give the same book and chapter."""
    if not refs or not (APP / "js" / "ui" / "format.js").exists():
        return []
    script = ("import { parseRef } from %s;\nimport { readFileSync } from 'node:fs';\nconst refs = JSON.parse(readFileSync(0, 'utf8'));\n"
              "console.log(JSON.stringify(refs.map((r) => { const p = parseRef(r); return p ? [p.book.slug, p.chapter] : null; })));\n"
              % json.dumps((APP / "js" / "ui" / "format.js").as_uri()))
    try:
        res = subprocess.run(["node", "--input-type=module", "-e", script], input=json.dumps(refs),
                             capture_output=True, text=True)
    except FileNotFoundError:
        return []
    if res.returncode != 0:
        return [f"could not run the front-end parser: {res.stderr.strip()[:300]}"]
    from build_site import SCRIPTURE_SLUG
    out = []
    for ref, got in zip(refs, json.loads(res.stdout)):
        r = scripture.parse_ref(ref)
        if got is None or got[0] != SCRIPTURE_SLUG.get(r["book"]) or got[1] != r["c"]:
            out.append(f"{ref}: the front end reads it as {got}, the tools as {SCRIPTURE_SLUG.get(r['book'])} {r['c']}")
    return out


def main(argv=None) -> int:
    c = registry.Content()
    n = bad = 0
    refs = []
    for d in sorted(c.days.values(), key=lambda x: x["id"]):
        if d.get("status") == "withdrawn":
            continue
        errs = check_paragraphs(d)
        for sc in (d.get("meditation") or {}).get("scripture") or []:
            n += 1
            errs += check_entry(sc)
            refs.append(sc.get("ref", ""))
        if errs:
            bad += 1
            print(f"FAIL  {d['id']}")
            for e in errs:
                print(f"      - {e}")
    good_refs = []
    for r in dict.fromkeys(refs):
        try:
            scripture.parse_ref(r)
            good_refs.append(r)
        except scripture.RefError:
            pass
    par = frontend_parity(good_refs)
    for e in par:
        print(f"FAIL  parity: {e}")
    print(f"verify_scripture: {n} references in {len(c.days)} days, {bad} day(s) failing, {len(par)} parity problem(s)")
    return 1 if bad or par else 0


if __name__ == "__main__":
    sys.exit(main())
