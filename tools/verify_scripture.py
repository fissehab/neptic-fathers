#!/usr/bin/env python3
"""Verify the Scripture in every meditation (DESIGN 3.6, 5.6, Addendum D).

For each day's meditation.scripture entry:
  * the reference exists (Psalms in the traditional LXX numbering, via the Psalm map);
  * Old Testament uses tr "brenton" (Brenton's Septuagint), New Testament "rsv" (the RSV);
  * a `quote` is a contiguous run of the mapped verse text ("[...]" italics stripped); a partial
    verse, a capitalised first letter and a dropped final punctuation mark are allowed;
  * `allusion_keywords` are all found in the verse;
  * the cited psalm is confirmed in the Psalm map.
The RSV is copyrighted and local only (work/scripture/rsv_nt.json, from source_books/ via
`scripture.py ingest-rsv`). Where it is present, RSV quotations are checked against it and the hash
manifest content/scripture_verification.json (ref -> sha256 of the normalised passage text and of
each verified quotation; no text) must be current (`--write` regenerates it). Where it is absent
(CI), each RSV quotation must be one the manifest records as verified. The RSV publisher allows
up to 500 verses: the count of distinct quoted verses is checked against that.
In the meditation paragraphs, quotation marks and reference-like strings ("Ps 50:17") are not
allowed: quotations and references go through [[sN]] / [[fN]] markers and their records.
The front end's parser (app/js/ui/format.js parseRef) must read every reference the same way.

    .venv/bin/python tools/verify_scripture.py            # verify (local: against the RSV; CI: the manifest)
    .venv/bin/python tools/verify_scripture.py --write    # local: verify and rewrite the manifest
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import APP, content_dir, read_json  # noqa: E402
import registry  # noqa: E402
import scripture  # noqa: E402

QUOTE_CHARS = re.compile(r"[\"“”«»]|(?:(?<=\s)|^)[‘'](?=\w)")
REF_LIKE = re.compile(r"\b(?:[1-4]\s)?[A-Z][a-z]{1,12}\.?\s\d{1,3}:\d{1,3}\b")
MARK = re.compile(r"\[\[[sf]\d+\]\]")


RSV_VERSE_LIMIT = 500      # the RSV publisher's allowance without written permission (Addendum D)
MANIFEST_NAME = "scripture_verification.json"

norm = scripture.norm_text
quote_ok = scripture.quote_matches


def sha(t: str) -> str:
    return hashlib.sha256(t.encode("utf-8")).hexdigest()


def claim_key(sc: dict) -> str | None:
    """What a manifest records as verified for an entry: its quotation or its allusion keywords."""
    if sc.get("quote"):
        return sha("quote:" + norm(sc["quote"]))
    if sc.get("allusion_keywords"):
        return sha("keywords:" + "|".join(sorted(norm(k).lower() for k in sc["allusion_keywords"])))
    return None


def manifest_path():
    return content_dir() / MANIFEST_NAME


def load_manifest() -> dict:
    return read_json(manifest_path(), {}) or {}


def check_entry(sc: dict, manifest: dict | None = None) -> list[str]:
    """Errors for one meditation.scripture entry. RSV entries are checked against the local RSV when
    it is present, otherwise against `manifest` (the committed hash manifest; CI)."""
    errs = []
    try:
        r = scripture.parse_ref(sc["ref"])
    except scripture.RefError as e:
        return [str(e)]
    want = scripture.default_tr(r["book"])
    if sc.get("tr") != want:
        errs.append(f"{sc['ref']}: {'New' if want == 'rsv' else 'Old'} Testament quotations use tr '{want}'")
    tr = sc.get("tr") or want
    if tr == "rsv" and not scripture.rsv_available():
        return errs + check_entry_manifest(sc, manifest if manifest is not None else load_manifest())
    try:
        v = scripture.verses(sc["ref"], tr)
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


def check_entry_manifest(sc: dict, manifest: dict) -> list[str]:
    """CI: an RSV quotation passes when the manifest records it as verified against the RSV."""
    if not sc.get("quote") and not sc.get("allusion_keywords"):
        return [f"{sc['ref']}: needs a quote or allusion_keywords"]
    e = (manifest.get("entries") or {}).get(sc["ref"])
    if not e:
        return [f"{sc['ref']}: not in content/{MANIFEST_NAME} (verify it locally: verify_scripture.py --write)"]
    if claim_key(sc) not in (e.get("verified") or []):
        return [f"{sc['ref']}: this {'quote' if sc.get('quote') else 'allusion'} is not recorded as verified against "
                f"the RSV in content/{MANIFEST_NAME} (verify it locally: verify_scripture.py --write)"]
    return []


def build_manifest(entries: list[dict]) -> dict:
    """Local: the hash manifest for every RSV entry that verifies (ref -> passage sha256, verse keys,
    and the sha256 of each verified quotation or allusion). Holds no Scripture text."""
    out: dict[str, dict] = {}
    for sc in entries:
        if sc.get("tr") != "rsv" or check_entry(sc):
            continue
        v = scripture.verses(sc["ref"], "rsv")
        e = out.setdefault(sc["ref"], {"sha256": sha(norm(v["text"])),
                                       "verses": [f"{k[0]} {k[1]}:{k[2]}" for k in v["keys"]], "verified": []})
        k = claim_key(sc)
        if k and k not in e["verified"]:
            e["verified"].append(k)
    for e in out.values():
        e["verified"].sort()
    return {"_note": "Generated by tools/verify_scripture.py --write from the owner's local RSV (never committed). "
                     "ref -> sha256 of the normalised RSV passage text, its verses, and the sha256 of each quotation "
                     "(\"quote:\" + normalised quote) or allusion (\"keywords:\" + sorted keywords) verified against it. "
                     "CI checks the meditations' RSV quotations against these hashes.",
            "translation": "rsv", "entries": dict(sorted(out.items()))}


def rsv_verse_count(entries: list[dict], manifest: dict) -> int:
    """Distinct RSV verses quoted (from the local RSV, or the manifest's verse lists in CI)."""
    keys = set()
    for sc in entries:
        if sc.get("tr") != "rsv":
            continue
        if scripture.rsv_available():
            try:
                keys.update(scripture.verses(sc["ref"], "rsv")["keys"])
            except scripture.RefError:
                pass
        else:
            keys.update((manifest.get("entries") or {}).get(sc["ref"], {}).get("verses") or [])
    return len(keys)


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
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--write", action="store_true", help="local: rewrite content/" + MANIFEST_NAME)
    a = ap.parse_args(argv)
    c = registry.Content()
    manifest = load_manifest()
    local = scripture.rsv_available()
    if a.write and not local:
        print(f"verify_scripture: --write needs the local RSV ({scripture.rsv_path()}); run scripture.py ingest-rsv")
        return 1
    n = bad = 0
    refs = []
    all_entries = []
    for d in sorted(c.days.values(), key=lambda x: x["id"]):
        if d.get("status") == "withdrawn":
            continue
        errs = check_paragraphs(d)
        for sc in (d.get("meditation") or {}).get("scripture") or []:
            n += 1
            errs += check_entry(sc, manifest)
            refs.append(sc.get("ref", ""))
            all_entries.append(sc)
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
    other = []
    if local:
        fresh = build_manifest(all_entries)
        if a.write:
            from common import write_json
            write_json(manifest_path(), fresh)
            manifest = fresh
            print(f"wrote content/{MANIFEST_NAME} ({len(fresh['entries'])} RSV passages)")
        elif fresh.get("entries") != manifest.get("entries"):
            other.append(f"content/{MANIFEST_NAME} is out of date: run tools/verify_scripture.py --write")
    nv = rsv_verse_count(all_entries, manifest)
    if nv > RSV_VERSE_LIMIT:
        other.append(f"{nv} distinct RSV verses quoted; the publisher allows at most {RSV_VERSE_LIMIT}")
    for e in other:
        print(f"FAIL  {e}")
    print(f"verify_scripture: {n} references in {len(c.days)} days, {bad} day(s) failing, {len(par)} parity problem(s); "
          f"{nv} RSV verses quoted (limit {RSV_VERSE_LIMIT}), checked against "
          f"{'the local RSV' if local else 'content/' + MANIFEST_NAME}")
    return 1 if bad or par or other else 0


if __name__ == "__main__":
    sys.exit(main())
