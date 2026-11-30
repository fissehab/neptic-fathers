#!/usr/bin/env python3
"""The quotation ledger (DESIGN 3.2, 5.7). CI-safe: it reads content/verification.json
(word offsets, never text), content/book_stats.json and content/translations.json.

Per book it counts the UNION of verified source spans (main sayings and commentary
quotations; a span is counted once; rejected candidates carry no text and count nothing)
and checks:
  * per saying: copyrighted fail above 100 words, public domain above 120;
  * per day (three-saying day; a five-saying day uses 150-450 and 1.0 x, tools/day_rules.py):
    the three sayings together 90-210 words; own words >= 1.5 x the copyrighted
    words quoted that day (copyrighted sayings and commentary quotations, and the meditation's
    New Testament quotations, which are from the copyrighted RSV; Brenton is public domain);
  * per book (copyrighted): warn at 1.5%, fail above 2.0% of body words;
  * spacing (copyrighted): at least 1,500 source words between spans of one book; at most 3
    per chapter, step, homily or conference;
  * Ward: at most 4 per Abba (Anthony, Poemen 6), never consecutive numbers;
  * Ladder: average <= 60 words, at most 26 sayings (22-26 reported), never quoted in commentary;
  * small books and the Shenouda author quota (25), per-translation caps (Unseen Warfare 15,
    Chryssavgis 8), author caps (Evagrios 4, Zosimas 4), Isaac OCR sayings <= 22;
  * every published saying has a verification entry (so every surface reuses counted spans).
Five-saying release (DESIGN Addendum H): once any live day has five sayings, policy.five_sayings in
content/translations.json applies: per-book warn/fail percentages (6% / 10%), the per-Father share
(12%), and the rules it lists in dropped_rules (Ward/Ladder average length, Ward per-Abba,
per-chapter, spacing) are not applied.
Writes content/ledger.json and docs/quotation_totals.md.

    .venv/bin/python tools/quote_ledger.py            # check and write
    .venv/bin/python tools/quote_ledger.py --no-write # check only
    .venv/bin/python tools/quote_ledger.py --check    # check, and fail if ledger.json or quotation_totals.md
                                                  # is stale (what `make check` runs; writes nothing)
    .venv/bin/python tools/quote_ledger.py --candidates work/candidates   # project totals with unpublished
                                                  # candidates (saying records in work/candidates/**/*.json,
                                                  # files not starting with "_"); local, needs work/corpus;
                                                  # nothing is written in this mode
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import DOCS, content_dir, write_json  # noqa: E402
import day_rules  # noqa: E402
import registry  # noqa: E402
from registry import excerpt_words, own_words, rsv_quote_words  # noqa: E402

UNIT_KINDS = {"homily", "step", "conference", "chapter"}
SPACING_EXEMPT_WORKS = {"zosimas-reflections"}


def union_length(spans: list[tuple[int, int]]) -> int:
    total = 0
    cur = None
    for a, b in sorted(spans):
        if cur is None or a > cur[1]:
            if cur:
                total += cur[1] - cur[0]
            cur = [a, b]
        else:
            cur[1] = max(cur[1], b)
    if cur:
        total += cur[1] - cur[0]
    return total


def build(c: registry.Content) -> dict:
    errors: list[str] = []
    warnings: list[str] = []
    pol = c.policy
    if pol is None:
        errors.append("content/translations.json (with its policy) is missing: limits cannot be applied")
        pol = {"saying_words": {"warn": 80, "fail": 100, "fail_pd": 120}, "day_saying_words": {"min": 90, "max": 210},
               "book_percent": {"warn": 1.5, "fail": 2.0}, "spacing_words": 1500, "max_per_unit": 3,
               "own_words_ratio": 1.5, "author_caps": {}}
    five = day_rules.five_saying_release(c.days.values())
    pol5 = (pol.get("five_sayings") or {}) if five else {}
    dropped = set(pol5.get("dropped_rules") or [])
    book_pct = pol5.get("book_percent") or pol["book_percent"]
    father_share = pol5.get("father_share_percent") or pol.get("father_share_percent", 10)
    sayings = [s for s in c.sayings.values() if s.get("status") == "published"]
    per_book = defaultdict(lambda: {"sayings": 0, "saying_words": 0, "commentary_words": 0, "spans": [], "largest": 0,
                                    "ids": []})
    by_translation = Counter()
    by_group = Counter()
    by_author = Counter()
    ocr_isaac = 0
    for s in sayings:
        sid = s["id"]
        book = c.book(s)
        if book is None:
            errors.append(f"{sid}: work '{s.get('work')}' is not in works.json")
            continue
        e = c.verification.get(sid)
        n = excerpt_words(s)
        if not e:
            errors.append(f"{sid}: no verification entry (its span is not counted; run `make verify-quotes`)")
        else:
            per_book[book]["spans"].append((e["w_start"], e["w_end"], sid))
            per_book[book]["largest"] = max(per_book[book]["largest"], e["w_end"] - e["w_start"])
        sw = pol["saying_words"]
        if s.get("use") == "commentary":
            per_book[book]["commentary_words"] += n
            if book == "ladder":
                errors.append(f"{sid}: the Ladder is never quoted in commentary")
            continue
        per_book[book]["sayings"] += 1
        per_book[book]["saying_words"] += n
        per_book[book]["ids"].append(sid)
        if c.is_pd(s):
            if n > sw["fail_pd"]:
                errors.append(f"{sid}: {n} words (public domain fails above {sw['fail_pd']})")
        elif n > sw["fail"]:
            errors.append(f"{sid}: {n} words (copyrighted fails above {sw['fail']})")
        tr = c.translation_of(s)
        by_translation[s.get("translation")] += 1
        if (tr.get("limits") or {}).get("author_quota_group"):
            by_group[tr["limits"]["author_quota_group"]] += 1
        by_author[c.author(s)] += 1
        if book == "isaac" and (s.get("excerpt") or {}).get("ocr"):
            ocr_isaac += 1
    # ---- per translation limits
    for tid, n in by_translation.items():
        lim = (c.translations.get(tid, {}).get("limits") or {})
        if lim.get("max_sayings") and n > lim["max_sayings"]:
            errors.append(f"translation {tid}: {n} sayings (at most {lim['max_sayings']})")
    for g, n in by_group.items():
        cap = (pol.get("author_caps") or {}).get(g)
        if cap and n > cap:
            errors.append(f"author quota {g}: {n} sayings across its books (at most {cap})")
    total_main = sum(by_author.values())
    if total_main >= 100:
        for a, n in by_author.items():
            if n > father_share / 100 * total_main:
                errors.append(f"per-Father balance: {a} has {n} of {total_main} sayings (at most {father_share:g}%)")
    for a, n in by_author.items():
        cap = (pol.get("author_caps") or {}).get(a)
        if cap and a not in by_group and n > cap:
            errors.append(f"author cap {a}: {n} sayings (at most {cap})")
    isaac_lim = (next((t for t in c.translations.values() if t.get("book") == "isaac"), {}).get("limits") or {})
    if isaac_lim.get("max_ocr_sayings") and ocr_isaac > isaac_lim["max_ocr_sayings"]:
        errors.append(f"Isaac: {ocr_isaac} sayings from OCR pages (at most {isaac_lim['max_ocr_sayings']})")
    # ---- Ward
    ward = [s for s in sayings if c.book(s) == "ward" and s.get("use") == "main"]
    ward_lim = next((t.get("limits") or {} for t in c.translations.values() if t.get("book") == "ward"), {})
    per_abba = defaultdict(list)
    for s in ward:
        ref = s.get("ref") or {}
        per_abba[ref.get("abba") or s.get("saint")].append(ref.get("number"))
    for abba, nums in (per_abba.items() if "ward_per_abba" not in dropped else ()):
        cap = (ward_lim.get("max_per_abba_except") or {}).get(abba, ward_lim.get("max_per_abba", 4))
        if len(nums) > cap:
            errors.append(f"Ward: {len(nums)} sayings of {abba} (at most {cap})")
        ns = sorted(n for n in nums if isinstance(n, int))
        for a, b in zip(ns, ns[1:]):
            if b == a + 1 and ward_lim.get("no_consecutive_numbers", True):
                errors.append(f"Ward: {abba} {a} and {b} are consecutive")
    # ---- Zosimas' Reflections: no consecutive numbers (the cap of 4 is in policy.author_caps)
    zn = sorted((s.get("ref") or {}).get("number") for s in sayings
                if s.get("work") == "zosimas-reflections" and s.get("use") == "main"
                and isinstance((s.get("ref") or {}).get("number"), int))
    for a, b in zip(zn, zn[1:]):
        if b == a + 1:
            errors.append(f"Zosimas: Reflections {a} and {b} are consecutive")
    # ---- average length caps (Ladder 60; Ward 43 per Addendum B), from translation limits
    for tid, t in c.translations.items():
        cap = (t.get("limits") or {}).get("avg_words_max")
        ts = [s for s in sayings if s.get("translation") == tid and s.get("use") == "main"]
        if cap and ts and "avg_words_max" not in dropped:
            avg = sum(excerpt_words(s) for s in ts) / len(ts)
            if avg > cap:
                errors.append(f"{t.get('book')}: published sayings average {avg:.1f} words (at most {cap})")
    # ---- Ladder
    lad = [s for s in sayings if c.book(s) == "ladder" and s.get("use") == "main"]
    lad_lim = next((t.get("limits") or {} for t in c.translations.values() if t.get("book") == "ladder"), {})
    if lad:
        if len(lad) < lad_lim.get("count_min", 22):
            warnings.append(f"Ladder: {len(lad)} sayings (release target {lad_lim.get('count_min', 22)}-"
                            f"{lad_lim.get('max_sayings', 26)})")
    # ---- per unit (chapter, step, homily, conference)
    units = Counter()
    for s in sayings:
        if s.get("use") != "main" or c.is_pd(s):
            continue
        ref = s.get("ref") or {}
        if ref.get("kind") in UNIT_KINDS and ref.get("number") is not None:
            units[(s.get("work"), ref["kind"], ref.get("volume"), ref.get("part"), ref["number"])] += 1
    for k, n in units.items():
        if n > pol["max_per_unit"] and "max_per_unit" not in dropped:
            errors.append(f"{k[0]} {k[1]} {k[4]}: {n} sayings (at most {pol['max_per_unit']} per {k[1]})")
    # ---- per book totals and spacing
    rows = []
    stats = c.book_stats
    for book in sorted(set(per_book) | set(stats)):
        b = per_book.get(book) or {"sayings": 0, "saying_words": 0, "commentary_words": 0, "spans": [], "largest": 0}
        body = (stats.get(book) or {}).get("words_body")
        union = union_length([(a, z) for a, z, _ in b["spans"]])
        pd = any(t.get("book") == book and t.get("status") == "public-domain" for t in c.translations.values())
        pct = (100.0 * union / body) if body else None
        status = "ok"
        bp_book = (pol5.get("book_percent_overrides") or {}).get(book) or book_pct if five else book_pct
        if not pd and pct is not None:
            if pct > bp_book["fail"]:
                status = "FAIL"
                errors.append(f"{book}: {pct:.2f}% of body words quoted (fails above {bp_book['fail']}%)")
            elif pct >= bp_book["warn"]:
                status = "warn"
                warnings.append(f"{book}: {pct:.2f}% of body words quoted (warning at {bp_book['warn']}%)")
        if b["spans"] and body is None:
            errors.append(f"{book}: no body word count in book_stats.json (run `make ingest`)")
        if not pd and "spacing_words" not in dropped:
            # Addendum B: no spacing rule inside apophthegmata collections (Ward; Zosimas' Reflections);
            # the per-Abba rules apply there instead
            sp = sorted(x for x in b["spans"] if book != "ward"
                        and c.sayings.get(x[2], {}).get("work") not in SPACING_EXEMPT_WORKS)
            for (a1, z1, i1), (a2, z2, i2) in zip(sp, sp[1:]):
                if a2 - z1 < pol["spacing_words"]:
                    errors.append(f"{book}: {i1} and {i2} are {max(0, a2 - z1)} source words apart "
                                  f"(at least {pol['spacing_words']})")
        headroom = (int(body * bp_book["fail"] / 100) - union) if (body and not pd) else None
        rows.append({"book": book, "body_words": body, "sayings": b["sayings"], "saying_words": b["saying_words"],
                     "commentary_words": b["commentary_words"], "union_words": union,
                     "percent": round(pct, 3) if pct is not None else None, "headroom_words": headroom,
                     "status": "PD (no cap)" if pd else status, "largest_span": b["largest"]})
    # Zosimas as a share of his section
    zos = [s for s in sayings if s.get("work") == "zosimas-reflections" and s.get("use") == "main"]
    zsec = ((stats.get("chryssavgis") or {}).get("sections") or {}).get("zosimas-reflections")
    zosimas = None
    if zsec:
        zw = union_length([(c.verification[s["id"]]["w_start"], c.verification[s["id"]]["w_end"])
                           for s in zos if s["id"] in c.verification])
        zosimas = {"words": zw, "section_words": zsec, "percent": round(100 * zw / zsec, 3)}
    # ---- per day
    days_out = []
    for d in c.days.values():
        if d.get("status") == "withdrawn":
            continue
        ids = [sl["id"] for sl in d.get("sayings") or []]
        ss = [c.sayings[i] for i in ids if i in c.sayings]
        sw = sum(excerpt_words(s) for s in ss)
        cr = sum(excerpt_words(s) for s in ss if not c.is_pd(s))
        com = [s for s in c.sayings.values() if s.get("use") == "commentary" and s["id"].startswith(d["id"] + "-c")]
        cr += sum(excerpt_words(s) for s in com if not c.is_pd(s))
        rsv = rsv_quote_words(d)
        cr += rsv
        own = own_words(d)
        fmt = day_rules.day_format(len(ids), pol)
        lo, hi = fmt["saying_words"]
        ratio = fmt["own_words_ratio"]
        if ss and not lo <= sw <= hi:
            errors.append(f"day {d['id']}: sayings {sw} words ({lo}-{hi})")
        if (d.get("status") != "draft" or own) and own < ratio * cr:
            errors.append(f"day {d['id']}: own words {own} < {ratio} x {cr} copyrighted words")
        days_out.append({"id": d["id"], "saying_words": sw, "copyrighted_words": cr, "rsv_words": rsv, "own_words": own})
    return {"errors": errors, "warnings": warnings, "book_percent": book_pct, "books": rows, "days": sorted(days_out, key=lambda x: x["id"]),
            "zosimas": zosimas, "counts": {"sayings": sum(1 for s in sayings if s.get("use") == "main"),
                                           "commentary": sum(1 for s in sayings if s.get("use") == "commentary"),
                                           "days": len(days_out)}}


def add_candidates(c: registry.Content, folder: Path) -> tuple[int, list[str]]:
    """Add candidate saying records (not yet in content/) to `c` as if published, verifying each
    against the books to get its span. Returns (number added, problems)."""
    import verify_quotes
    from common import load_books
    books = load_books()
    works = verify_quotes.load_works()
    added, problems = 0, []
    for p in sorted(folder.rglob("*.json")):
        if p.name.startswith("_"):
            continue
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            problems.append(f"{p}: invalid JSON ({e})")
            continue
        for rec in (data if isinstance(data, list) else [data]):
            if not isinstance(rec, dict) or "excerpt" not in rec or "id" not in rec or rec["id"] in c.sayings:
                continue
            rv = rec.get("review") or {}
            if "reject" in (rv.get("curator"), rv.get("reviewer")):
                continue
            rec = dict(rec, status="published")
            rec.setdefault("use", "main")
            if rec["id"] not in c.verification:
                res = verify_quotes.verify_saying(rec, works, books)
                if not res.entry:
                    problems.append(f"{rec['id']} ({p.relative_to(folder)}): not verified: {'; '.join(res.errors[:2])}")
                    continue
                c.verification[rec["id"]] = res.entry
            c.sayings[rec["id"]] = rec
            added += 1
    return added, problems


def write_report(led: dict, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(render_report(led), encoding="utf-8")


def ledger_json_text(led: dict) -> str:
    """Exactly what write_json writes for content/ledger.json."""
    return json.dumps({k: led[k] for k in ("books", "days", "zosimas", "counts")}, ensure_ascii=False, indent=2) + "\n"


def render_report(led: dict) -> str:
    bp = led.get("book_percent") or {"warn": 1.5, "fail": 2.0}
    lines = ["# Quotation totals", "",
             "Generated by `tools/quote_ledger.py` from `content/verification.json` and `content/book_stats.json`. "
             "Quoted words are the union of verified source spans per book (a span is counted once). "
             f"Limits: copyrighted books warn at {bp['warn']}% and fail above {bp['fail']}% of body words; Cassian (Gibson) and "
             "Macarius (Mason) are public domain and uncapped. This is a self-imposed fair-dealing policy, not legal advice.",
             "",
             f"Sayings: {led['counts']['sayings']} · commentary quotations: {led['counts']['commentary']} · days: {led['counts']['days']}",
             "",
             "| Book | Body words | Sayings | Saying words | Commentary words | Union | % | Headroom | Status | Largest span |",
             "|---|---:|---:|---:|---:|---:|---:|---:|---|---:|"]
    for r in led["books"]:
        pct = f"{r['percent']:.2f}" if r["percent"] is not None else "–"
        hr = r["headroom_words"] if r["headroom_words"] is not None else "–"
        lines.append(f"| {r['book']} | {r['body_words'] or '–'} | {r['sayings']} | {r['saying_words']} | "
                     f"{r['commentary_words']} | {r['union_words']} | {pct} | {hr} | {r['status']} | {r['largest_span']} |")
    if led.get("zosimas"):
        z = led["zosimas"]
        lines += ["", f"Abba Zosimas: {z['words']} words quoted of {z['section_words']} in the Reflections section "
                      f"({z['percent']:.2f}%)."]
    lines += ["", f"Errors: {len(led['errors'])} · warnings: {len(led['warnings'])}", ""]
    for e in led["errors"]:
        lines.append(f"- FAIL: {e}")
    for w in led["warnings"]:
        lines.append(f"- warning: {w}")
    return "\n".join(lines) + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--no-write", action="store_true")
    ap.add_argument("--check", action="store_true",
                    help="write nothing; fail if content/ledger.json or the report differs from what would be written")
    ap.add_argument("--report", type=Path, default=None, help="where to write quotation_totals.md")
    ap.add_argument("--candidates", type=Path, help="also count unpublished candidates (projection; writes nothing)")
    a = ap.parse_args(argv)
    c = registry.Content()
    if a.candidates:
        n, probs = add_candidates(c, a.candidates)
        print(f"projection: {n} candidate(s) from {a.candidates} added to {len(c.sayings) - n} published record(s)")
        for p in probs:
            print(f"skip  {p}")
        a.no_write = True
    led = build(c)
    if a.candidates:
        print("\n".join(f"  {r['book']:24s} sayings {r['sayings']:4d}  union {r['union_words']:6d}  "
                        f"{(str(r['percent']) + '%') if r['percent'] is not None else '–':>8s}  headroom {r['headroom_words']}  {r['status']}"
                        for r in led["books"] if r["sayings"]))
    for e in led["errors"]:
        print(f"FAIL  {e}")
    for w in led["warnings"]:
        print(f"warn  {w}")
    print(f"ledger: {led['counts']['sayings']} sayings, {len(led['errors'])} error(s), {len(led['warnings'])} warning(s)")
    if a.check and not a.candidates:
        stale = []
        for path, text in ((content_dir() / "ledger.json", ledger_json_text(led)),
                           (a.report or (DOCS / "quotation_totals.md"), render_report(led))):
            if not path.exists() or path.read_text(encoding="utf-8") != text:
                stale.append(path.name)
        if stale:
            print(f"FAIL  {', '.join(stale)} out of date: run 'make ledger' and commit the result")
            return 1
        return 1 if led["errors"] else 0
    if not a.no_write:
        write_json(content_dir() / "ledger.json", {k: led[k] for k in ("books", "days", "zosimas", "counts")})
        write_report(led, a.report or (DOCS / "quotation_totals.md"))
    return 1 if led["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
