#!/usr/bin/env python3
"""Verify that every saying is the exact words of the owner's book (DESIGN 5.5).

Local only (it needs work/corpus from `make ingest`). Three ways to run it:

  Check one excerpt while curating (prints book, PDF page and printed page, and the
  "page" object to paste into the saying record):
      .venv/bin/python tools/verify_quotes.py --book ward --text "Abba ... said, '...'"
      .venv/bin/python tools/verify_quotes.py --book isaac --text "..." --pdf 400   # pick one of several hits

  Check saying files (and day paraphrase anchors) and update content/verification.json:
      .venv/bin/python tools/verify_quotes.py --all
      .venv/bin/python tools/verify_quotes.py content/sayings/ward-poemen-021.json ...

  CI freshness (no books needed): every excerpt has a current entry in verification.json:
      .venv/bin/python tools/verify_quotes.py --check

  Paraphrase anchors for meditations (prints the anchor_sha for a passage):
      .venv/bin/python tools/verify_quotes.py --book ladder --text "..." --anchor

What fails: no exact match; several matches that the recorded page does not narrow to
one; a different PDF or printed page; ellipses or brackets; a start or end in the middle
of a word; a match in an editorial range; Isaac's missing pages; the Barsanuphius file;
for Chryssavgis translations, any 8-word run found in another book. On failure the nearest
window of the book is printed as a diagnosis only.
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (ROOT, content_dir, eprint, in_ranges, load_books, load_records,  # noqa: E402
                    parse_ranges, read_json, sha256_text, tool_sha, write_json)
import corpus as corpus_mod  # noqa: E402
from normalize import _WORD_RE, normalize, normalize_parts  # noqa: E402

VERIFIER_VERSION = "1"
SHINGLE = 8


def verifier_sha() -> str:
    return sha256_text(VERIFIER_VERSION + tool_sha("verify_quotes.py", "normalize.py"))


# ----------------------------------------------------------------------------- registry

def load_works() -> dict[str, dict]:
    data = read_json(content_dir() / "works.json", {"works": []})
    return {w["id"]: w for w in data.get("works", [])}


def book_for_work(work: str, works: dict, books: dict) -> str | None:
    if work in works:
        return works[work].get("book")
    if work in books:
        return work
    return None


# ----------------------------------------------------------------------------- matching

class Result:
    def __init__(self):
        self.ok = True
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.hits: list[dict] = []
        self.entry: dict | None = None
        self.diagnosis: str | None = None

    def fail(self, msg: str):
        self.ok = False
        self.errors.append(msg)

    def warn(self, msg: str):
        self.warnings.append(msg)


def is_word_char(c: str) -> bool:
    return bool(c) and (c.isalnum())


def correction_problems(text: str, corrections: list[dict]) -> list[str]:
    """Checks shared by the verifier and the lint. Each correction is one token each way; a token
    that occurs more than once in the excerpt needs "occurrence" (1-based, among that token's
    occurrences), and two entries for one token need distinct occurrences."""
    out = []
    seen = set()
    for c in corrections or []:
        src, exc = c.get("source", ""), c.get("excerpt", "")
        if not src or not exc or re.search(r"\s", src) or re.search(r"\s", exc):
            out.append(f"OCR correction must be one token each: {c!r}")
            continue
        n = len(token_re(exc).findall(text))
        occ = c.get("occurrence")
        if occ is None:
            if n != 1:
                out.append(f"OCR correction token {exc!r} occurs {n} times in the excerpt: give \"occurrence\" "
                           f"(1-{n}) to say which one" if n > 1 else f"OCR correction token {exc!r} is not in the excerpt")
        elif not isinstance(occ, int) or not 1 <= occ <= n:
            out.append(f"OCR correction {exc!r}: occurrence {occ} but the token occurs {n} times")
        key = (exc, occ if occ is not None else 1)
        if key in seen:
            out.append(f"OCR correction {exc!r}: occurrence {key[1]} is declared twice")
        seen.add(key)
    return out


def _letters(tok: str) -> str:
    return "".join(ch for ch in tok if ch.isalnum()).lower()


def layer_correction_problems(corrections: list[dict], pages: tuple) -> list[str]:
    """`layer_corrections`: a text-layer token that differs from the printed page only in punctuation or
    letter case (a lost full stop, a stray quote mark, capitals for small capitals), on a page that is not
    OCR. Unlike an OCR correction it may never change, add or drop a letter or digit, and it must say in
    `checked` that it was compared with the page image."""
    out = []
    for c in corrections or []:
        src, exc = c.get("source", ""), c.get("excerpt", "")
        if _letters(src) != _letters(exc):
            out.append(f"layer correction {src!r} -> {exc!r} changes letters: only punctuation and case may differ")
        elif src == exc:
            out.append(f"layer correction {exc!r} changes nothing")
        if c.get("pdf_page") not in pages:
            out.append(f"layer correction {exc!r} names pdf {c.get('pdf_page')}, not the excerpt's page")
        if not re.search(r"page[ _-]?image", str(c.get("checked") or ""), re.I):
            out.append(f"layer correction {exc!r}: 'checked' must name the page image it was compared with")
    return out


def token_re(tok: str) -> re.Pattern:
    return re.compile(r"(?<![^\W_])" + re.escape(tok) + r"(?![^\W_])")


def apply_corrections(text: str, corrections: list[dict], res: Result) -> str:
    """Excerpts are written as the true words; each declared OCR correction says which single token
    the book's text layer has instead (at its "occurrence", when the token repeats). Matching uses
    the book's tokens."""
    probs = correction_problems(text, corrections)
    for p in probs:
        res.fail(p)
    if probs:
        return text
    edits = []
    for c in corrections or []:
        hits = list(token_re(c["excerpt"]).finditer(text))
        m = hits[(c.get("occurrence") or 1) - 1]
        edits.append((m.start(), m.end(), c["source"]))
    for a, b, rep in sorted(edits, reverse=True):
        text = text[:a] + rep + text[b:]
    return text


def nearest_window(c: corpus_mod.Corpus, key: str) -> tuple[int, int, float] | None:
    """Find the book window most like `key` (diagnosis only)."""
    ws = key.split()
    if len(ws) < 3:
        return None
    probes = set()
    n = 3
    for i in range(0, max(1, len(ws) - n + 1)):
        gram = " ".join(ws[i:i + n])
        j = c.norm.find(gram)
        cnt = 0
        while j != -1 and cnt < 20:
            probes.add(max(0, j - sum(len(w) + 1 for w in ws[:i])))
            j = c.norm.find(gram, j + 1)
            cnt += 1
        if len(probes) > 200:
            break
    best = None
    L = len(key)
    for p in probes:
        for s in (p - 40, p, p + 40):
            s = max(0, s)
            window = c.norm[s:s + L + 60]
            r = difflib.SequenceMatcher(None, key, window, autojunk=False).ratio()
            if best is None or r > best[2]:
                best = (s, s + L + 60, r)
    return best


def diff_text(key: str, window: str) -> str:
    out = []
    sm = difflib.SequenceMatcher(None, key.split(), window.split(), autojunk=False)
    a, b = key.split(), window.split()
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            out.append(" ".join(a[i1:i2]))
        elif op == "replace":
            out.append(f"[-{' '.join(a[i1:i2])}-]{{+{' '.join(b[j1:j2])}+}}")
        elif op == "delete":
            out.append(f"[-{' '.join(a[i1:i2])}-]")
        else:
            out.append(f"{{+{' '.join(b[j1:j2])}+}}")
    return " ".join(out)


def match_excerpt(book_key: str, text: str, *, corrections=None, want_pdf: int | None = None,
                  books: dict | None = None, diagnose: bool = True) -> Result:
    res = Result()
    books = books or load_books()
    if book_key in corpus_mod.REFUSED or books.get(book_key, {}).get("refuse"):
        res.fail(f"book '{book_key}' is refused (not a usable book); nothing may be quoted from it")
        return res
    if book_key not in books:
        res.fail(f"unknown book '{book_key}'")
        return res
    cfg = books[book_key]
    if "…" in text or "..." in text or re.search(r"\.\s\.\s\.", text):
        res.fail("ellipsis: an excerpt is one contiguous span, never cut")
    if re.search(r"[\[\]]", text):
        res.fail("brackets: the Fathers' words are never altered or supplemented")
    if not text.strip():
        res.fail("empty excerpt")
        return res
    try:
        c = corpus_mod.load(book_key)
    except corpus_mod.CorpusMissing as e:
        res.fail(str(e))
        return res
    matched_text = apply_corrections(text, corrections, res)
    parts = normalize_parts(matched_text)
    key = "".join(parts)
    spans = c.find_parts(parts)
    if not spans and cfg.get("caps_first_word"):
        # a chapter's opening printed in capitals: one word ("FOR these ...", CCEL Cassian) or a short
        # leading run ("I SHOULD say ...", where the first word is already a capital)
        words = list(re.finditer(r"[A-Za-z]+", parts[0]))
        for k in (1, 2, 3):
            head = parts[0]
            for m in reversed(words[:k]):
                head = head[:m.start()] + m.group().upper() + head[m.end():]
            if head != parts[0]:
                spans = c.find_parts([head] + parts[1:])
                if spans:
                    break
    clean = []
    midword = []
    for h, e in spans:
        before = c.norm[h - 1] if h > 0 else ""
        after = c.norm[e] if e < len(c.norm) else ""
        start_mid = is_word_char(before) and is_word_char(key[0]) and h not in c.joints
        end_mid = is_word_char(after) and is_word_char(key[-1]) and e not in c.joints
        if start_mid or end_mid:
            midword.append((h, e))
        else:
            clean.append((h, e))
    if not spans:
        res.fail("not found: no exact match in the book")
        if diagnose:
            nw = nearest_window(c, " ".join(parts))
            if nw:
                s, e, r = nw
                loc = c.location(s, e)
                res.diagnosis = (f"nearest window ({r:.0%} similar) at pdf {loc['pdf']}, printed {loc['printed']}:\n"
                                 f"    {diff_text(' '.join(parts), c.norm[s:e])}")
        return res
    if not clean:
        res.fail("starts or ends in the middle of a word")
        hits_use = midword
    else:
        hits_use = clean
    for h, e in hits_use:
        loc = c.location(h, e)
        res.hits.append({"start": h, "end": e, **{k: v for k, v in loc.items() if k != "units"}})
    chosen = res.hits
    if len(chosen) > 1 and any(not x["editorial"] for x in chosen):
        chosen = [x for x in chosen if not x["editorial"]]   # an introduction quoting the same words
    if len(chosen) > 1:
        if want_pdf is not None:
            chosen = [x for x in chosen if x["pdf"] == want_pdf]
        if len(chosen) != 1:
            res.fail(f"{len(res.hits)} matches (pdf pages {', '.join(str(x['pdf']) for x in res.hits)}); "
                     f"the recorded page must select exactly one")
            return res
    elif want_pdf is not None and chosen and chosen[0]["pdf"] != want_pdf:
        pass  # reported by the page comparison
    hit = chosen[0]
    if hit["editorial"]:
        res.fail(f"in an editorial range (pdf {hit['pdf']}): introductions, notes, indexes and quoted "
                 f"collections are never sayings")
    missing = parse_ranges(cfg.get("missing_printed"))
    if missing and hit["printed"] is not None and (in_ranges(hit["printed"], missing) or
                                                   in_ranges(hit["printed_end"], missing)):
        res.fail("on pages missing from the owner's copy")
    if book_key == "silouan" and hit["printed"] is not None:
        p1 = parse_ranges(cfg.get("part_one_printed"))
        if in_ranges(hit["printed"], p1):
            res.warn("Part I (Sophrony's narration): only St Silouan's own direct speech may be a saying")
    w0 = c.word_index(hit["start"])
    w1 = c.word_index(hit["end"])
    res.entry = {
        "book": book_key,
        "sha256": sha256_text(normalize(text)),
        "book_sha256": c.norm_sha256,
        "pdf_page": hit["pdf"],
        "pdf_page_end": hit["pdf_end"],
        "printed_page": hit["printed"],
        "printed_page_end": hit["printed_end"],
        "volume": hit["volume"],
        "src_start": hit["start"],
        "src_end": hit["end"],
        "w_start": w0,
        "w_end": w1,
        "words": len(_WORD_RE.findall(" ".join(parts))),
        "verifier_sha256": verifier_sha(),
    }
    return res


def ocr_expected(book_key: str, pdf: int, books: dict) -> bool:
    cfg = books.get(book_key, {})
    if cfg.get("ocr_all"):
        return True
    return in_ranges(pdf, parse_ranges(cfg.get("ocr_pdf")))


def shingle_hits(key: str, exclude_book: str) -> list[tuple[str, str]]:
    ws = key.split()
    found = []
    shingles = [" ".join(ws[i:i + SHINGLE]) for i in range(0, max(0, len(ws) - SHINGLE + 1))]
    for b in corpus_mod.available():
        if b == exclude_book or b in corpus_mod.REFUSED:
            continue
        c = corpus_mod.load(b)
        for s in shingles:
            if c.norm.find(s) != -1:
                found.append((b, s))
                break
    return found


# ----------------------------------------------------------------------------- records

def expected_page(entry: dict, scheme: str) -> dict:
    return {"printed": entry["printed_page"], "printed_end": entry["printed_page_end"],
            "pdf": entry["pdf_page"], "scheme": scheme}


def verify_saying(rec: dict, works: dict, books: dict) -> Result:
    ex = rec.get("excerpt") or {}
    work = rec.get("work")
    book = book_for_work(work, works, books)
    if book is None:
        r = Result()
        r.fail(f"work '{work}' is not in works.json")
        return r
    page = ex.get("page") or {}
    layer = ex.get("layer_corrections") or []
    early = [p for p in layer_correction_problems(layer, (None,)) if "not the excerpt's page" not in p]
    if early:
        r = Result()
        for p in early:
            r.fail(p)
        return r
    res = match_excerpt(book, ex.get("text", ""), corrections=(ex.get("ocr_corrections") or []) + layer,
                        want_pdf=page.get("pdf"), books=books)
    if not res.entry:
        return res
    e = res.entry
    e["id"] = rec["id"]
    scheme = books[book]["scheme"]
    if page.get("pdf") != e["pdf_page"]:
        res.fail(f"recorded pdf page {page.get('pdf')}, found on pdf {e['pdf_page']}")
    if page.get("printed") != e["printed_page"] or page.get("printed_end", page.get("printed")) != e["printed_page_end"]:
        res.fail(f"recorded printed page {page.get('printed')}-{page.get('printed_end')}, "
                 f"found {e['printed_page']}-{e['printed_page_end']}")
    if page.get("scheme") != scheme:
        res.fail(f"page scheme must be '{scheme}' for {book}")
    if bool(ex.get("ocr")) != ocr_expected(book, e["pdf_page"], books):
        res.fail(f"excerpt.ocr must be {ocr_expected(book, e['pdf_page'], books)} for {book} pdf {e['pdf_page']}")
    for c in ex.get("ocr_corrections") or []:
        if c.get("pdf_page") not in (e["pdf_page"], e["pdf_page_end"]):
            res.fail(f"OCR correction {c.get('excerpt')!r} names pdf {c.get('pdf_page')}, not the excerpt's page")
        if not ocr_expected(book, e["pdf_page"], books):
            res.fail("OCR corrections are allowed only on OCR pages (a punctuation or case slip in a text "
                     "layer is a layer_correction)")
    for p in layer_correction_problems(layer, (e["pdf_page"], e["pdf_page_end"])):
        if "not the excerpt's page" in p:
            res.fail(p)
    if book == "chryssavgis" and rec.get("use", "main") == "main":
        for b, s in shingle_hits(normalize(ex.get("text", "")), "chryssavgis"):
            res.fail(f"Chryssavgis translation: an 8-word run is also in '{b}' (use the primary book)")
    return res


def anchor_sha(text: str) -> str:
    return sha256_text(normalize(text))


def verify_anchor(book: str, pdf: int, sha: str, books: dict) -> dict | None:
    """Find the span on PDF page `pdf` whose normalised text hashes to `sha`."""
    c = corpus_mod.load(book)
    us = [u for u in c.units if u["pdf"] == pdf]
    if not us:
        return None
    lo, hi = us[0]["ns"], us[-1]["ne"]
    starts = [m.start() for m in _WORD_RE.finditer(c.norm, lo, hi)]
    ends_all = [m.end() for m in _WORD_RE.finditer(c.norm, lo, min(len(c.norm), hi + 4000))]
    for s in starts:
        for e in ends_all:
            if e <= s:
                continue
            if e - s > 3000:
                break
            seg = c.norm[s:e]
            for tail in ("", ".", ",", ";", ":", "!", "?", "'", '"', ".'", '."'):
                if e + len(tail) <= len(c.norm) and tail and c.norm[e:e + len(tail)] != tail:
                    continue
                cand = seg + tail
                if hashlib.sha256(cand.encode()).hexdigest() == sha:
                    return {"src_start": s, "src_end": e + len(tail), "w_start": c.word_index(s),
                            "w_end": c.word_index(e)}
    return None


def verify_day_anchors(day: dict, works: dict, books: dict) -> list[tuple[str, Result]]:
    out = []
    med = day.get("meditation") or {}
    for f in med.get("fathers") or []:
        if f.get("mode") != "paraphrase":
            continue
        rid = f"{day['id']}#{f.get('id')}"
        res = Result()
        book = book_for_work(f.get("work"), works, books)
        if book is None:
            res.fail(f"paraphrase {rid}: work '{f.get('work')}' is not in works.json")
            out.append((rid, res))
            continue
        pdf = (f.get("page") or {}).get("pdf")
        if not f.get("anchor_sha") or pdf is None:
            res.fail(f"paraphrase {rid}: needs page.pdf and anchor_sha")
            out.append((rid, res))
            continue
        try:
            span = verify_anchor(book, pdf, f["anchor_sha"], books)
        except corpus_mod.CorpusMissing as e:
            res.fail(str(e))
            out.append((rid, res))
            continue
        if not span:
            res.fail(f"paraphrase {rid}: no passage on {book} pdf {pdf} has anchor_sha {f['anchor_sha'][:12]}…")
        else:
            c = corpus_mod.load(book)
            loc = c.location(span["src_start"], span["src_end"])
            if loc["editorial"]:
                res.fail(f"paraphrase {rid}: the anchored passage is in an editorial range")
            res.entry = {"id": rid, "kind": "paraphrase", "book": book, "sha256": f["anchor_sha"],
                         "book_sha256": c.norm_sha256, "pdf_page": loc["pdf"], "pdf_page_end": loc["pdf_end"],
                         "printed_page": loc["printed"], "printed_page_end": loc["printed_end"],
                         "volume": loc["volume"], **span, "words": 0, "verifier_sha256": verifier_sha()}
        out.append((rid, res))
    return out


# ----------------------------------------------------------------------------- outputs

def verification_path() -> Path:
    return content_dir() / "verification.json"


def load_verification() -> dict:
    return read_json(verification_path(), {"generated_by": "tools/verify_quotes.py", "entries": {}})


def save_verification(v: dict) -> None:
    v["entries"] = dict(sorted(v["entries"].items()))
    v["verifier_sha256"] = verifier_sha()
    write_json(verification_path(), v)


def print_result(label: str, res: Result, verbose_page: bool = False, scheme: str | None = None) -> None:
    if res.ok:
        e = res.entry
        pr = e["printed_page"] if e["printed_page"] == e["printed_page_end"] else f"{e['printed_page']}-{e['printed_page_end']}"
        pd = e["pdf_page"] if e["pdf_page"] == e["pdf_page_end"] else f"{e['pdf_page']}-{e['pdf_page_end']}"
        vol = f" vol {e['volume']}" if e.get("volume") else ""
        print(f"OK    {label}  book {e['book']}{vol}  pdf page {pd}  printed page {pr}  words {e['words']}")
        if verbose_page:
            sec = res.hits[0].get("section") if res.hits else None
            if sec:
                print(f"      section: {sec}")
            page = {"printed": e["printed_page"], "printed_end": e["printed_page_end"], "pdf": e["pdf_page"],
                    "scheme": scheme}
            print(f'      "page": {json.dumps(page)}')
    else:
        print(f"FAIL  {label}")
        for m in res.errors:
            print(f"      - {m}")
        if res.hits and len(res.hits) > 1:
            for h in res.hits:
                print(f"        match at pdf {h['pdf']} printed {h['printed']}{' (editorial)' if h['editorial'] else ''}")
        if res.diagnosis:
            print(f"      {res.diagnosis}")
    for w in res.warnings:
        print(f"      warning: {w}")


def run_check() -> int:
    """CI: no books. Every excerpt must have a current verification entry."""
    v = load_verification()
    entries = v.get("entries", {})
    cur = verifier_sha()
    problems = []
    for p, rec in load_records("sayings"):
        if rec.get("status") == "withdrawn":
            continue
        e = entries.get(rec["id"])
        if not e:
            problems.append(f"{rec['id']}: no verification entry (run `make verify-quotes` locally)")
            continue
        if e.get("sha256") != sha256_text(normalize(rec["excerpt"]["text"])):
            problems.append(f"{rec['id']}: excerpt changed after verification")
        if e.get("verifier_sha256") != cur:
            problems.append(f"{rec['id']}: verified by an older version of the verifier")
    for p, day in load_records("days"):
        for f in (day.get("meditation") or {}).get("fathers") or []:
            if f.get("mode") != "paraphrase":
                continue
            rid = f"{day['id']}#{f.get('id')}"
            e = entries.get(rid)
            if not e:
                problems.append(f"{rid}: paraphrase anchor not verified")
            elif e.get("sha256") != f.get("anchor_sha") or e.get("verifier_sha256") != cur:
                problems.append(f"{rid}: paraphrase anchor changed or verified by an older verifier")
    for m in problems:
        print(f"FAIL  {m}")
    print(f"verification freshness: {len(problems)} problem(s)")
    return 1 if problems else 0


def run_records(paths: list[Path] | None, write: bool) -> int:
    books = load_books()
    works = load_works()
    v = load_verification()
    entries = v.setdefault("entries", {})
    files = [f for p in (paths or []) for f in (sorted(x for x in p.rglob("*.json") if not x.name.startswith("_")) if p.is_dir() else [p])]
    recs = load_records("sayings") if paths is None else [(p, json.load(open(p, encoding="utf-8"))) for p in files]
    days = load_records("days") if paths is None else []
    fails = 0
    seen = set()
    for p, rec in recs:
        if rec.get("status") == "withdrawn":
            continue
        res = verify_saying(rec, works, books)
        print_result(rec.get("id", p.name), res)
        seen.add(rec.get("id"))
        if res.ok and res.entry:
            entries[rec["id"]] = res.entry
        else:
            fails += 1
            entries.pop(rec.get("id"), None)
    for p, day in days:
        for rid, res in verify_day_anchors(day, works, books):
            print_result(rid, res)
            seen.add(rid)
            if res.ok and res.entry:
                entries[rid] = res.entry
            else:
                fails += 1
                entries.pop(rid, None)
    if paths is None:
        for k in [k for k in entries if k not in seen]:
            del entries[k]       # records that no longer exist
    if write:
        save_verification(v)
    print(f"{len(seen)} checked, {fails} failed")
    return 1 if fails else 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*", type=Path, help="saying files to verify")
    ap.add_argument("--book", help="book key (with --text)")
    ap.add_argument("--text", help="one excerpt to check")
    ap.add_argument("--pdf", type=int, help="the PDF page, when the text occurs more than once")
    ap.add_argument("--anchor", action="store_true", help="print the anchor_sha for a paraphrased passage")
    ap.add_argument("--all", action="store_true", help="all content/sayings/*.json and day paraphrases")
    ap.add_argument("--check", action="store_true", help="CI freshness check (no books needed)")
    ap.add_argument("--no-write", action="store_true", help="do not update verification.json")
    args = ap.parse_args(argv)
    if args.check:
        return run_check()
    if args.text is not None:
        if not args.book:
            ap.error("--text needs --book")
        books = load_books()
        res = match_excerpt(args.book, args.text, want_pdf=args.pdf, books=books)
        scheme = books.get(args.book, {}).get("scheme")
        print_result(args.book, res, verbose_page=True, scheme=scheme)
        if res.ok and res.entry:
            if ocr_expected(args.book, res.entry["pdf_page"], books):
                print('      OCR page: set "ocr": true and check every word against the page image')
            if args.anchor:
                print(f'      "anchor_sha": "{anchor_sha(args.text)}"')
        return 0 if res.ok else 1
    if args.all or args.files:
        return run_records(None if args.all else args.files, write=not args.no_write)
    ap.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main())
