#!/usr/bin/env python3
"""Ingest the owner's books into work/corpus/<key>.json (DESIGN 3.1, 5.4). Local only.

For each book in tools/books.toml this
  * extracts the text of every PDF page with pdftotext (Isaac's scanned pages come
    from the OCR'd copy in work/ocr/),
  * strips running heads, page numbers, footnote bodies, callouts, ornaments and
    boilerplate as declared for that book,
  * finds the printed page of every page (inline "[Vn] p" markers, or numbers
    detected in headers and footers, which must agree with the declared ranges
    and keep rising), and marks the editorial ranges and missing pages,
  * writes the pages {pdf, printed, text}, the normalised comparison string and
    a map from every stretch of that string back to its page.

It also writes content/book_stats.json (body word counts; numbers only).

    .venv/bin/python tools/ingest.py            # all 17 books
    .venv/bin/python tools/ingest.py --book ward
    .venv/bin/python tools/ingest.py --report   # page-map report only, writes nothing

The Barsanuphius "sample" is refused with a non-zero exit (it contains no letters).
Nothing written here is ever committed: work/ is gitignored.
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
from bisect import bisect_right
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (ROOT, content_dir, corpus_dir, eprint, in_ranges, load_books,  # noqa: E402
                    parse_ranges, read_json, sha256_file, sha256_text, tool_sha, write_json)
from normalize import _WORD_RE, joint_positions, normalize_with_map  # noqa: E402

INGEST_VERSION = "2"
BARRIER = "■"          # put between pages that are not contiguous (missing pages)
SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉ"

NUM = r"(\d(?: ?\d){0,3})"   # a page number, tolerating OCR spaces inside ("1 0 2")
HEADER_NUM_PATTERNS = [
    re.compile(r"^\s*[\[\(]?\s*" + NUM + r"\s*[\]\)]?\s*$"),             # "12", "[ 236 ]"
    re.compile(r"^\s*\[?\s*" + NUM + r"\s*\]?\s{2,}\S.*$"),              # "2]   The Sayings ..."
    re.compile(r"^.*\S\s{2,}[\[\(]?\s*" + NUM + r"\s*[\]\)]?\s*$"),      # "Anthony the Great   [3"
]
FOOTER_NUM_PATTERNS = [re.compile(r"^\s*[\[\(]?\s*" + NUM + r"\s*[\]\)]?\s*$")]
PARA_RE = re.compile(r"^\s*\d{1,3}\s?\.\s")
SCRIPTURE_CONT_RE = re.compile(r"^\s*[1-4]\s+(Cor|Thess|Tim|Pet|Kings|Kingdoms|Sam|Chron|Macc|John|Jn|Esd|Ezra)\b")

NUMBER_WORDS = {w: i for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen".split())}
NUMBER_WORDS.update({"twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70,
                     "eighty": 80, "ninety": 90})
ROMAN = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100}


class IngestError(Exception):
    pass


def words_to_int(s: str) -> int | None:
    """'TWENTY-EIGHT' -> 28, tolerating OCR damage: 'TIVENTY -FOUR"', 'THIRTY·', 'SEVENT Y-SIX'."""
    import difflib
    t = s.upper().replace("\u00b7", "-").replace("TIV", "TW")
    t = re.sub(r"[^A-Z\- ]", "", t)
    t = re.sub(r"\s*-\s*", "-", t).strip(" -")
    words = list(NUMBER_WORDS)
    parts = [p for p in re.split(r"-", t) if p]
    if not parts:
        return None
    total = 0
    for part in parts:
        part = part.replace(" ", "").lower()
        if part in NUMBER_WORDS:
            total += NUMBER_WORDS[part]
            continue
        m = difflib.get_close_matches(part, words, n=1, cutoff=0.8)
        if not m:
            return None
        total += NUMBER_WORDS[m[0]]
    return total or None


def roman_to_int(s: str) -> int | None:
    s = s.strip().upper().rstrip(".")
    if not s or any(c not in ROMAN for c in s):
        return None
    total = 0
    for i, c in enumerate(s):
        v = ROMAN[c]
        if i + 1 < len(s) and ROMAN[s[i + 1]] > v:
            total -= v
        else:
            total += v
    return total


def section_value(raw: str, kind: str) -> str:
    if kind == "words":
        n = words_to_int(raw)
        return str(n) if n else raw.strip()
    if kind == "roman":
        n = roman_to_int(raw)
        return str(n) if n else raw.strip()
    return raw.strip()


# --------------------------------------------------------------------------- extraction

def pdftotext_pages(pdf: Path, mode: str, cache_dir: Path) -> list[str]:
    """Text of every page of `pdf` (index 0 = page 1), cached by file hash and mode."""
    if not pdf.exists():
        raise IngestError(f"missing source file: {pdf}")
    digest = sha256_file(pdf)[:16]
    cache = cache_dir / f"{digest}.{mode}.txt"
    if not cache.exists():
        cache_dir.mkdir(parents=True, exist_ok=True)
        args = ["pdftotext", "-enc", "UTF-8"]
        if mode == "layout":
            args.append("-layout")
        elif mode == "raw":
            args.append("-raw")
        args += [str(pdf), str(cache)]
        subprocess.run(args, check=True, stderr=subprocess.DEVNULL)
    text = cache.read_text(encoding="utf-8")
    pages = text.split("\f")
    if pages and pages[-1].strip() == "":
        pages = pages[:-1]
    return pages


def extract(book: dict) -> list[tuple[int, str]]:
    cache_dir = corpus_dir() / "cache"
    main = ROOT / book["file"]
    pages = pdftotext_pages(main, book.get("extract", "layout"), cache_dir)
    out = {i + 1: t for i, t in enumerate(pages)}
    for ov in book.get("override", []):
        alt = pdftotext_pages(ROOT / ov["file"], ov.get("extract", book.get("extract", "layout")), cache_dir)
        for a, b in parse_ranges(ov["pages"]):
            for p in range(a, b + 1):
                if p - 1 < len(alt):
                    out[p] = alt[p - 1]
    n = book.get("pages")
    if n and len(out) != n:
        raise IngestError(f"{book['key']}: expected {n} pages, pdftotext gave {len(out)}")
    return sorted(out.items())


# --------------------------------------------------------------------------- page cleaning

def compile_list(pats) -> list[re.Pattern]:
    return [re.compile(p) for p in (pats or [])]


def is_title_head(line: str) -> bool:
    """A short running head in title case with no closing punctuation ("Models of the Spiritual Way")."""
    s = line.strip()
    if not s or len(s) > 60 or s[-1] in ".,;:?!'\"\u2019\u201d)-":
        return False
    ws = [w for w in re.split(r"\s+", s) if w]
    small = {"of", "the", "and", "in", "a", "an", "to", "on", "for", "by", "with", "from", "his", "at", "or"}
    caps = sum(1 for w in ws if w[0].isupper() or w.lower() in small)
    return caps == len(ws) and any(w[0].isupper() for w in ws)


class Cleaner:
    def __init__(self, book: dict):
        self.book = book
        self.drop = compile_list(book.get("drop_lines"))
        self.header = compile_list(book.get("header_regex"))
        self.footer = compile_list(book.get("footer_regex"))
        self.header_max = int(book.get("header_max", 2))
        self.footer_max = int(book.get("footer_max", 2))
        fn = book.get("footnotes", {})
        self.fn_style = fn.get("style", "none")
        self.fn_start = re.compile(fn["start"]) if fn.get("start") else re.compile(r"^\s*(\d{1,3}|[*†‡])\s+\S")
        self.fn_line = re.compile(fn["line"]) if fn.get("line") else None
        self.fn_region = float(fn.get("region", 0.35))
        self.fn_allow_para = bool(fn.get("allow_para", False))
        self.fn_maxlen = int(fn.get("max_len", 70))
        self.callouts = set(book.get("callouts", []))
        self.sup = bool(book.get("strip_superscripts", False))
        self.ornaments = book.get("ornaments", "")
        self.detect = book.get("page_map", {}).get("detect", [])
        self.detect_regex = compile_list(book.get("page_map", {}).get("detect_regex"))
        self.header_lines = int(book.get("page_map", {}).get("header_lines", 2))
        self.footer_lines = int(book.get("page_map", {}).get("footer_lines", 2))
        self.title_head = bool(book.get("title_head", False))
        self.join_spaced_lower = bool(book.get("join_spaced_lower", False))
        self.drop_caps = bool(book.get("small_caps_openings", False))

    @staticmethod
    def nonblank(lines: list[str]) -> list[int]:
        return [i for i, l in enumerate(lines) if l.strip()]

    def page_number(self, lines: list[str]) -> int | None:
        idx = self.nonblank(lines)
        cands = []
        for i in idx[:2] + idx[-2:]:
            for pat in self.detect_regex:
                m = pat.match(lines[i])
                if m:
                    cands.append(int(m.group(1).replace(" ", "")))
        if "header" in self.detect:
            for i in idx[:self.header_lines]:
                for pat in HEADER_NUM_PATTERNS:
                    m = pat.match(lines[i])
                    if m:
                        cands.append(int(m.group(1).replace(" ", "")))
                        break
        if "footer" in self.detect:
            for i in reversed(idx[-self.footer_lines:]):
                for pat in FOOTER_NUM_PATTERNS:
                    m = pat.match(lines[i])
                    if m:
                        cands.append(int(m.group(1).replace(" ", "")))
                        break
        return cands

    def clean(self, lines: list[str]) -> list[int]:
        """Return the indices of the lines that carry body text."""
        keep = [i for i, l in enumerate(lines) if l.strip()]
        if self.drop:
            keep = [i for i in keep if not any(p.search(lines[i]) for p in self.drop)]
        # running heads (including "number + title" heads)
        removed = 0
        while keep and removed < self.header_max:
            l = lines[keep[0]]
            if any(p.match(l) for p in self.header) or any(p.match(l) for p in HEADER_NUM_PATTERNS[:1]) or \
                    ("header" in self.detect and any(p.match(l) for p in HEADER_NUM_PATTERNS[1:])) or \
                    any(p.match(l) for p in self.detect_regex) or (self.title_head and removed == 0 and is_title_head(l)):
                keep.pop(0)
                removed += 1
            else:
                break
        removed = 0
        while keep and removed < self.footer_max:
            l = lines[keep[-1]]
            if any(p.match(l) for p in FOOTER_NUM_PATTERNS) or any(p.match(l) for p in self.footer):
                keep.pop()
                removed += 1
            else:
                break
        keep = self.strip_footnotes(lines, keep)
        if self.drop_caps:
            keep = self.small_caps_openings(lines, keep)
        return keep

    def strip_footnotes(self, lines: list[str], keep: list[int]) -> list[int]:
        if self.fn_style == "none" or not keep:
            return keep
        n = len(keep)
        lo = int(n * self.fn_region)
        if self.fn_style == "numbered-bottom":
            for k in range(max(lo, 1), n):
                l = lines[keep[k]]
                if not self.fn_start.match(l):
                    continue
                if not self.fn_allow_para and PARA_RE.match(l):
                    continue
                if SCRIPTURE_CONT_RE.match(l) and lines[keep[k - 1]].rstrip().endswith(("(", "cf.", "Cf.")):
                    continue
                return keep[:k]
            return keep
        if self.fn_style == "bottom-lines":
            # remove trailing lines that look like notes (short, matching the book's note pattern)
            k = n
            while k > max(lo, 1):
                l = lines[keep[k - 1]]
                if len(l.strip()) <= self.fn_maxlen and self.fn_line and self.fn_line.search(l):
                    k -= 1
                else:
                    break
            return keep[:k]
        raise IngestError(f"unknown footnote style {self.fn_style}")

    def fix_text(self, line: str) -> str:
        if self.sup:
            line = "".join(c for c in line if c not in SUPERSCRIPTS)
        for c in self.ornaments:
            line = line.replace(c, " ")
        if "attached-digits" in self.callouts:
            line = re.sub(r"(?<=[A-Za-z.,;!?'’\"”)])\d{1,3}(?=[\s,.;:'’\"”)]|$)", "", line)
        if "spaced-digits" in self.callouts:
            line = re.sub(r"(?<=[a-z,;:.'’”])\s\d{1,2}(?=\s+[A-Za-z‘“'\"(])", "", line)
        if "degree" in self.callouts:
            line = line.replace("°", "")
        if "asterisk" in self.callouts:
            line = re.sub(r"(?<=\S)\*+", "", line)
        if "lone-digits" in self.callouts and re.fullmatch(r"\s*\d{1,2}\s*", line):
            return ""
        if self.join_spaced_lower:
            # letter-spaced lowercase words in the text layer: "w h o" -> "who"
            line = re.sub(r"(?<![A-Za-z])[a-z](?: [a-z])+(?![A-Za-z])", lambda m: m.group(0).replace(" ", ""), line)
        return line

    def small_caps_openings(self, lines: list[str], keep: list[int]) -> list[int]:
        """Chapter openings printed as a drop cap plus letter-spaced small capitals
        ("T" / "HOSE W H O W I S H T O STAY W I T H ME should listen") cannot be matched
        reliably: the drop cap and the capitals are left out of the comparison text."""
        out = []
        skip_caps = False
        for i in keep:
            l = lines[i]
            if re.fullmatch(r"\s*[A-Z]\s*", l):
                skip_caps = True
                continue
            if skip_caps:
                toks = l.split()
                k = 0
                while k < len(toks) and re.fullmatch(r"[A-Z][A-Z,;:'\u2019.]*", toks[k]):
                    k += 1
                indent = l[: len(l) - len(l.lstrip())]
                lines[i] = indent + " ".join(toks[k:])
                skip_caps = False
                if not lines[i].strip():
                    continue
            out.append(i)
        return out


# --------------------------------------------------------------------------- tables of contents

def letters_key(t: str) -> str:
    return re.sub(r"[^A-Z]", "", t.upper())


def parse_toc(page_lines: list[tuple[int, list[str]]], toc: dict) -> list[tuple[int, str, int]]:
    """[(number, title, printed page)] from the book's contents pages. An entry may wrap: a line
    "28. Examples of the Free Resolve to Live" continued by "According to Grace   133"."""
    rng = parse_ranges(toc["pdf"])
    entry = re.compile(r"^\s*(\d(?: ?\d)?)\s*\.\s+(.+?)[\s.]*?(\d[\d ]{0,4}\d|\d)\s*[.\s]*$")
    start = re.compile(r"^\s*(\d(?: ?\d)?)\s*\.\s+(\S.*?)\s*$")
    numpage = re.compile(r"^\s*(\d(?: ?\d)?)\s*\.\s+(\d[\d ]{0,4}\d|\d)\s*$")   # "1 1 .   66" under its title
    out, pending, last_plain = [], None, None
    for pdf, lines in page_lines:
        if not in_ranges(pdf, rng):
            continue
        for l in lines:
            if not l.strip():
                continue
            mnp = numpage.match(l)
            if mnp and last_plain:
                out.append((int(mnp.group(1).replace(" ", "")), last_plain, int(mnp.group(2).replace(" ", ""))))
                last_plain = None
                continue
            last_plain = l.strip() if re.fullmatch(r"\s*[A-Za-z][A-Za-z ,'\u2019:;\-]{5,}", l) else None
            m = entry.match(l)
            if m:
                out.append((int(m.group(1).replace(" ", "")), m.group(2).strip(" ."), int(m.group(3).replace(" ", ""))))
                pending = None
                continue
            if pending is not None:
                m2 = re.match(r"^\s*(.+?)[\s.]+(\d[\d ]{0,4}\d|\d)\s*$", l)
                if m2:
                    out.append((pending[0], pending[1] + " " + m2.group(1).strip(" ."), int(m2.group(2).replace(" ", ""))))
                    pending = None
                    continue
            m = start.match(l)
            pending = (int(m.group(1).replace(" ", "")), m.group(2)) if m else None
    seen = {}
    for n, t, pg in out:
        seen.setdefault(n, (n, t, pg))
    return [seen[k] for k in sorted(seen)]


# --------------------------------------------------------------------------- ingestion

def ingest_book(cfg: dict, write: bool = True) -> dict:
    key = cfg["key"]
    if cfg.get("refuse"):
        raise IngestError(f"{key}: refused ({cfg.get('refuse_reason', 'not a usable book')})")
    pages = extract(cfg)
    cleaner = Cleaner(cfg)
    pm = cfg.get("page_map", {})
    method = pm.get("method", "pdf")
    ranges = [(a, b, int(r["offset"])) for r in pm.get("ranges", []) for a, b in parse_ranges(r["pdf"])]
    tolerate = {int(k): v for k, v in pm.get("tolerate", {}).items()}
    exclude = []
    for ex in cfg.get("exclude", []):
        exclude += parse_ranges(ex["pdf"])
    missing_after = [int(x) for x in cfg.get("barrier_after_pdf", [])]
    dropped = []
    for dr in cfg.get("drop", []):
        dropped += parse_ranges(dr["pdf"])

    def expected(pdf: int) -> int | None:
        for a, b, off in ranges:
            if a <= pdf <= b:
                return pdf + off
        return None

    # ---- editorial spans (computed on the uncleaned lines, across pages)
    spans = []
    for sp in cfg.get("editorial_spans", []):
        spans.append((re.compile(sp["start"]), re.compile(sp["end"]) if sp.get("end") else None,
                      bool(sp.get("end_inclusive", False)), int(sp.get("max_lines", 10 ** 9)),
                      parse_ranges(sp.get("pdf")) if sp.get("pdf") else None, int(sp.get("min_lines", 1))))
    page_lines = [(pdf, txt.split("\n")) for pdf, txt in pages if not in_ranges(pdf, dropped)]
    # line-level drops (a repeated stretch that starts or ends mid-page)
    for ds in cfg.get("drop_spans", []):
        lim = parse_ranges(ds["pdf"])
        st, en = re.compile(ds["start"]), re.compile(ds["end"])
        for k, (pdf, lines) in enumerate(page_lines):
            if not in_ranges(pdf, lim):
                continue
            out, on = [], False
            for l in lines:
                if not on and st.search(l):
                    on = True
                elif on and en.search(l):
                    on = False
                if not on:
                    out.append(l)
            page_lines[k] = (pdf, out)
    for a, b in dropped:
        missing_after.append(a - 1)
    editorial_line: dict[tuple[int, int], bool] = {}
    for start_re, end_re, incl, maxl, pdf_lim, minl in spans:
        active = False
        count = 0
        for pdf, lines in page_lines:
            for i, l in enumerate(lines):
                s = l.strip()
                if not active:
                    if s and start_re.search(l) and (pdf_lim is None or in_ranges(pdf, pdf_lim)):
                        active = True
                        count = 0
                    else:
                        continue
                count += 1
                if end_re is not None and s and end_re.search(l) and (count > 1 or incl) and \
                        count >= minl:
                    if incl:
                        editorial_line[(pdf, i)] = True
                    active = False
                    continue
                if count > maxl:
                    active = False
                    continue
                editorial_line[(pdf, i)] = True

    # ---- scoped item spans: inside a scope (from `start` to the next heading), only the items
    # (from `item_start` to `item_end`) are editorial; the author's own lines between them stay quotable
    for sp in cfg.get("item_spans", []):
        start_re = re.compile(sp["start"])
        end_re = re.compile(sp["end"]) if sp.get("end") else None
        item_start, item_end = re.compile(sp["item_start"]), re.compile(sp["item_end"])
        item_max = int(sp.get("item_max_lines", 40))
        min_scope = int(sp.get("min_lines", 1))
        in_scope = in_item = False
        count = item_count = 0
        for pdf, lines in page_lines:
            for i, l in enumerate(lines):
                st = l.strip()
                if not st:
                    continue
                if start_re.search(l):
                    in_scope, in_item, count = True, False, 0
                    editorial_line[(pdf, i)] = True
                    continue
                if not in_scope:
                    continue
                count += 1
                heading = (end_re is not None and end_re.search(l)) or \
                    (sp.get("end_title_head") and is_title_head(l) and not item_start.match(l))
                if not in_item and count >= min_scope and heading:
                    in_scope = False
                    continue
                if not in_item and item_start.match(l):
                    in_item, item_count = True, 0
                if in_item:
                    item_count += 1
                    editorial_line[(pdf, i)] = True
                    if item_end.search(l) or item_count >= item_max:
                        in_item = False

    # ---- sections
    sec_rules = [(re.compile(s["regex"]), s.get("label", "{}"), s.get("value", "text"), s.get("level", 0),
                  bool(s.get("forward", False))) for s in cfg.get("sections", [])]
    sec_num: dict[int, int] = {}
    parts = [(a, b, p["label"]) for p in cfg.get("parts", []) for a, b in parse_ranges(p["pdf"])]

    toc_cfg = cfg.get("toc")
    toc = parse_toc(page_lines, toc_cfg) if toc_cfg else []
    toc_label = toc_cfg.get("label", "{}") if toc_cfg else "{}"
    toc_heads = {letters_key(t)[:18]: n for n, t, _ in toc if len(letters_key(t)) >= 6}
    marker_re = re.compile(pm["marker"]) if method == "markers" else None
    head_indent = int(pm.get("head_indent", 12))
    head_ed = compile_list(pm.get("head_editorial"))
    marker_editorial = False
    marker_drop_after = bool(pm.get("drop_heads_after_marker", True))

    # the centred running head after each marker (it may continue on the next PDF page)
    marker_heads: dict[tuple[int, int], list[str]] = {}
    after_marker = False
    if marker_re is not None:
        flat = [(pdf, i, l) for pdf, lines in page_lines for i, l in enumerate(lines)]
        for k, (pdf, i, l) in enumerate(flat):
            if not marker_re.match(l):
                continue
            head = []
            for _, _, h in flat[k + 1:k + 40]:
                if not h.strip():
                    continue
                if len(h) - len(h.lstrip()) < head_indent or marker_re.match(h):
                    break
                head.append(h.strip())
            marker_heads[(pdf, i)] = head
    raw_parts: list[str] = []
    raw_len = 0
    units: list[list] = []          # [raw_start, raw_end, pdf, printed, volume, editorial, section]
    page_records = []
    detected_report = []
    errors: list[str] = []
    cur_vol = None
    cur_printed = None
    last_marker = (0, 0)
    section = {}
    for pdf, lines in page_lines:
        excluded = in_ranges(pdf, exclude)
        part_label = next((lab for a, b, lab in parts if a <= pdf <= b), None)

        def sec_label():
            bits = ([part_label] if part_label else []) + [section[k] for k in sorted(k for k in section if isinstance(k, int))]
            return " · ".join(bits) if bits else None

        # page number
        if method == "detect":
            exp = expected(pdf)
            cands = cleaner.page_number(lines)
            det = None
            if cands:
                det = exp if exp in cands else cands[0]
            if exp is not None:
                if det is not None and det != exp and pdf not in tolerate and not excluded:
                    errors.append(f"pdf {pdf}: detected page {det}, declared {exp}")
                detected_report.append((pdf, exp, det))
            printed = exp
        elif method == "pdf":
            printed = pdf
        else:
            printed = None  # markers: set per line

        keep = set(cleaner.clean(lines)) if method != "markers" else None
        if method == "markers":
            keep_list = [i for i, l in enumerate(lines) if l.strip()]
            if cleaner.drop:
                keep_list = [i for i in keep_list if not any(p.search(lines[i]) for p in cleaner.drop)]
            keep = set(keep_list)

        if toc and printed is not None:
            heads_here = [toc_heads[k] for k in (letters_key(x)[:18] for x in lines) if k in toc_heads]
            starts_here = [n for n, _, pg in toc if pg == printed]
            by_page = [n for n, _, pg in toc if pg <= printed]
            if by_page:
                cur = max(by_page)
                if starts_here and any(h in starts_here for h in heads_here):
                    cur = min(starts_here) - 1        # the new letter begins at its heading on this page
                if cur >= 1:
                    section[0] = toc_label.format(cur)
        page_text_lines = []
        printed_on_page = []
        for i, l in enumerate(lines):
            if toc_heads:
                k = letters_key(l)[:18]
                cur_n = int(re.sub(r"\D", "", section.get(0, "0")) or 0)
                # forward only: a running head repeats the title of an earlier letter
                if k in toc_heads and len(letters_key(l)) >= 6 and l.strip().upper() == l.strip() and toc_heads[k] > cur_n:
                    section[0] = toc_label.format(toc_heads[k])
            for rx, label, kind, level, forward in sec_rules:      # the heading in force at this line
                sm = rx.match(l)
                if sm:
                    val = section_value(sm.group(1), kind)
                    if forward:
                        # numbers only rise: a garbled or repeated running head never moves the label back
                        if not val.isdigit() or int(val) < sec_num.get(level, 0):
                            break
                        sec_num[level] = int(val)
                    section[level] = label.format(val)
                    for deeper in [k for k in section if isinstance(k, int) and k > level]:
                        del section[deeper]
                    break
            if method == "markers":
                m = marker_re.match(l)
                if m:
                    vol, pg = int(m.group(1)), int(m.group(2))
                    if (vol, pg) == last_marker:
                        continue          # the same marker repeated on the page
                    if (vol, pg) < last_marker and not excluded:
                        errors.append(f"pdf {pdf}: marker [V{vol}] {pg} does not rise after "
                                      f"[V{last_marker[0]}] {last_marker[1]}")
                    last_marker = (vol, pg)
                    cur_vol, cur_printed = vol, pg
                    printed_on_page.append(pg)
                    after_marker = True
                    head = marker_heads.get((pdf, i), [])
                    if head:
                        section["p"] = head[0]
                    marker_editorial = any(rx.search(h) for rx in head_ed for h in head)
                    continue
                if i not in keep:
                    continue
                if after_marker and marker_drop_after:
                    if len(l) - len(l.lstrip()) >= head_indent:
                        continue   # centred running head after the marker
                    after_marker = False
            else:
                if i not in keep:
                    continue
            text = cleaner.fix_text(l)
            if not text.strip():
                continue
            ed = excluded or editorial_line.get((pdf, i), False) or (method == "markers" and marker_editorial)
            lp = cur_printed if method == "markers" else printed
            vol = cur_vol if method == "markers" else None
            seg = text.rstrip() + "\n"
            sl = sec_label() if method != "markers" else section.get("p")
            if units and units[-1][2] == pdf and units[-1][3] == lp and units[-1][4] == vol and \
                    units[-1][5] == ed and units[-1][6] == sl and units[-1][1] == raw_len:
                units[-1][1] += len(seg)
            else:
                units.append([raw_len, raw_len + len(seg), pdf, lp, vol, ed, sl])
            raw_parts.append(seg)
            raw_len += len(seg)
            page_text_lines.append(text.rstrip())
        rec = {"pdf": pdf, "printed": printed if method != "markers" else (printed_on_page or [cur_printed]),
               "excluded": excluded, "text": "\n".join(page_text_lines)}
        if method == "markers":
            rec["volume"] = cur_vol
        page_records.append(rec)
        if pdf in missing_after:
            seg = f"\n{BARRIER}\n"
            raw_parts.append(seg)
            raw_len += len(seg)

    if method == "detect":
        # detected numbers must keep rising
        last = None
        for pdf, exp, det in detected_report:
            if det is None or pdf in tolerate:
                continue
            if last is not None and det <= last[1]:
                errors.append(f"pdf {pdf}: page {det} does not rise after pdf {last[0]} page {last[1]}")
            last = (pdf, det)
        # tolerated pages must really be misreads (or undetected); report them
    raw = "".join(raw_parts)
    norm, idx = normalize_with_map(raw)
    joints = joint_positions(raw, idx)
    # map unit raw ranges to norm ranges
    norm_units = []
    starts = [u[0] for u in units]
    # for each norm char find its unit via the raw index; build ranges by scanning
    ui = 0
    cur = None
    for ni, ri in enumerate(idx):
        while ui + 1 < len(units) and units[ui + 1][0] <= ri:
            ui += 1
        if ui < len(units) and units[ui][0] <= ri < units[ui][1]:
            u = ui
        else:
            u = bisect_right(starts, ri) - 1
        if cur is None or cur[0] != u:
            if cur is not None:
                norm_units.append(cur)
            cur = [u, ni, ni + 1]
        else:
            cur[2] = ni + 1
    if cur is not None:
        norm_units.append(cur)
    # word index at each norm unit start
    word_starts = [m.start() for m in _WORD_RE.finditer(norm)]
    out_units = []
    for u, ns, ne in norm_units:
        raw_u = units[u]
        w0 = bisect_right(word_starts, ns - 1)
        out_units.append({"ns": ns, "ne": ne, "w0": w0, "pdf": raw_u[2], "printed": raw_u[3],
                          "volume": raw_u[4], "editorial": raw_u[5], "section": raw_u[6]})
    # merge consecutive identical units (normalisation can glue them)
    merged = []
    for u in out_units:
        if merged and all(merged[-1][k] == u[k] for k in ("pdf", "printed", "volume", "editorial", "section")) \
                and merged[-1]["ne"] >= u["ns"] - 1:
            merged[-1]["ne"] = u["ne"]
        else:
            merged.append(u)

    total_words = len(word_starts)
    body_words = 0
    for u in merged:
        if not u["editorial"]:
            body_words += sum(1 for _ in _WORD_RE.finditer(norm[u["ns"]:u["ne"]]))
    section_words = {}
    for rs in cfg.get("report_sections", []):
        rr = parse_ranges(rs["pdf"])
        section_words[rs["name"]] = sum(
            sum(1 for _ in _WORD_RE.finditer(norm[u["ns"]:u["ne"]]))
            for u in merged if not u["editorial"] and in_ranges(u["pdf"], rr))
    agree = sum(1 for _, e, d in detected_report if d is not None and d == e)
    coverage = (agree / len(detected_report)) if detected_report else None
    result = {
        "key": key,
        "title": cfg["title"],
        "ingest_version": INGEST_VERSION,
        "tool_sha256": tool_sha("ingest.py", "normalize.py"),
        "books_toml_sha256": sha256_text(repr(sorted(cfg.items()))),
        "pdf_sha256": sha256_file(ROOT / cfg["file"]),
        "scheme": cfg["scheme"],
        "status": cfg["status"],
        "page_count": len(page_records),
        "missing_printed": cfg.get("missing_printed"),
        "norm_sha256": sha256_text(norm),
        "words_total": total_words,
        "words_body": body_words,
        "section_words": section_words,
        "toc_entries": len(toc),
        "page_map": {"method": method, "detected_agree": agree, "checked": len(detected_report),
                     "coverage": round(coverage, 3) if coverage is not None else None,
                     "tolerated": {str(k): v for k, v in tolerate.items()}},
        "errors": errors,
        "pages": page_records,
        "units": merged,
        "norm": norm,
        "joints": joints,
    }
    if errors:
        return result
    if write:
        write_json(corpus_dir() / f"{key}.json", result, compact=True)
    return result


def update_book_stats(results: list[dict]) -> None:
    path = content_dir() / "book_stats.json"
    stats = read_json(path, {"generated_by": "tools/ingest.py", "books": {}})
    stats.setdefault("books", {})
    for r in results:
        stats["books"][r["key"]] = {
            "words_body": r["words_body"],
            "words_total": r["words_total"],
            "pages": r["page_count"],
            "pdf_sha256": r["pdf_sha256"],
            "norm_sha256": r["norm_sha256"],
            "ingest_version": r["ingest_version"],
            **({"sections": r["section_words"]} if r["section_words"] else {}),
        }
    stats["books"] = dict(sorted(stats["books"].items()))
    write_json(path, stats)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--book", action="append", help="book key (repeatable); default all usable books")
    ap.add_argument("--report", action="store_true", help="print the page-map report; write nothing")
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args(argv)
    books = load_books()
    keys = args.book or [k for k, b in books.items() if not b.get("refuse")]
    status = 0
    results = []
    for k in keys:
        if k not in books:
            eprint(f"unknown book key: {k}")
            return 2
        cfg = books[k]
        if cfg.get("refuse"):
            eprint(f"REFUSED {k}: {cfg.get('refuse_reason', 'not usable')}")
            return 3
        try:
            r = ingest_book(cfg, write=not args.report)
        except IngestError as e:
            eprint(f"FAIL {k}: {e}")
            status = 1
            continue
        pmr = r["page_map"]
        cov = f"{pmr['coverage']:.0%}" if pmr["coverage"] is not None else "n/a"
        line = (f"{'FAIL' if r['errors'] else 'ok  '} {k:15s} pages {r['page_count']:4d}  body words {r['words_body']:7d}"
                f"  page map {pmr['method']:7s} detected {pmr['detected_agree']}/{pmr['checked']} ({cov})"
                f"  tolerated {len(pmr['tolerated'])}")
        print(line)
        for e in r["errors"][: (None if args.verbose else 15)]:
            print("     ", e)
        if len(r["errors"]) > 15 and not args.verbose:
            print(f"      ... {len(r['errors']) - 15} more (use --verbose)")
        if r["errors"]:
            status = 1
        else:
            results.append(r)
    if results and not args.report:
        update_book_stats(results)
    return status


if __name__ == "__main__":
    sys.exit(main())
