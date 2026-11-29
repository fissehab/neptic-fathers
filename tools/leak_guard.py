#!/usr/bin/env python3
"""Stop book text from leaking into the public repository or the site (DESIGN 5.8).

Full guard (local; needs work/corpus from `make ingest`):
  1. every 12-word shingle of the ingested books is hashed into a 64-bit set
     (cached in work/corpus/shingles.<key>.bin, a sorted array);
  2. the files are scanned: --tracked (what git would commit: tracked plus untracked, not ignored),
     --commits A..B (the outgoing commits, as the pre-push hook passes them), --site (site/),
     or explicit paths;
  3. a shingle passes only inside spans recorded in content/verification.json (the verified
     excerpts), or when the same 12 words are public-domain Scripture in vendor/scripture/.
  The copyrighted RSV (the local work/scripture/rsv_nt.json, when present) is guarded the same way:
  its 12-word shingles pass only inside the RSV quotations of content/days (tr "rsv").
The install guide is scanned through its text: guide/Neptic-Fathers-Install-Guide.pdf (pdftotext;
the only PDF allowed) and any .pptx (slides, notes and alt text).
Reduced guard (--reduced; CI, no books): no PDF or EPUB anywhere in the repository (except the
install guide PDF), no
file of 5 MB or more, no "holybooks.com", rejected sayings carry no text, and verification
entries carry no text.

    .venv/bin/python tools/leak_guard.py --tracked --site
    .venv/bin/python tools/leak_guard.py --commits origin/main..HEAD
    .venv/bin/python tools/leak_guard.py --reduced
    .venv/bin/python tools/leak_guard.py some/file.html
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import subprocess
import sys
from array import array
from bisect import bisect_left
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import ROOT, SITE, VENDOR_SCRIPTURE, content_dir, corpus_dir, read_json  # noqa: E402
from normalize import _WORD_RE, normalize  # noqa: E402

N = 12
SKIP_DIRS = {".git", "node_modules", ".venv", "work", "source_books", ".cache", "__pycache__"}
TEXT_EXT = {".html", ".htm", ".json", ".js", ".mjs", ".css", ".md", ".txt", ".py", ".toml", ".yml", ".yaml",
            ".webmanifest", ".svg", ".xml", ".csv", ".sh", ""}
# Files that may name the holybooks.com boilerplate (to describe or strip it).
HOLYBOOKS_OK = {"tools/books.toml", "tools/leak_guard.py", "docs/DESIGN.md", "tools/deploy.sh"}
# Files that legitimately hold public-domain Scripture or the verified excerpts themselves.
ALLOWED_PATHS = ("vendor/scripture/",)
# The one PDF that may be published: the install guide (tools/guide/build_guide.py). Its text layer
# (pdftotext) is scanned like any other file; every other PDF or EPUB is still refused.
GUIDE_PDF = "guide/Neptic-Fathers-Install-Guide.pdf"
GUIDE_PDF_PATHS = {GUIDE_PDF, "site/" + GUIDE_PDF}


def is_guide_pdf(rel: str) -> bool:
    return rel in GUIDE_PDF_PATHS


def pdf_text(path: Path) -> str:
    res = subprocess.run(["pdftotext", "-q", str(path), "-"], capture_output=True, text=True)
    if res.returncode != 0:
        raise SystemExit(f"pdftotext failed on {path}: {res.stderr[:200]}")
    return res.stdout


def pptx_text(path: Path) -> str:
    """The text of a PowerPoint file: slides, notes and the pictures' alt text (descr)."""
    import zipfile
    out = []
    with zipfile.ZipFile(path) as z:
        for n in sorted(z.namelist()):
            if n.startswith(("ppt/slides/slide", "ppt/notesSlides/")) and n.endswith(".xml"):
                x = z.read(n).decode("utf-8", "replace")
                out += [html.unescape(m) for m in re.findall(r'descr="([^"]*)"', x)]
                out.append(html.unescape(re.sub(r"<[^>]+>", " ", x)))
    return "\n".join(out)


def h64(words: list[str]) -> int:
    return int.from_bytes(hashlib.blake2b(" ".join(words).encode(), digest_size=8).digest(), "big")


def word_list(text: str) -> list[str]:
    return [w.lower() for w in _WORD_RE.findall(normalize(text))]


def shingles(words: list[str]):
    for i in range(0, len(words) - N + 1):
        yield h64(words[i:i + N]), i


class BookSet:
    def __init__(self):
        self.arrays: dict[str, array] = {}

    def load(self) -> "BookSet":
        d = corpus_dir()
        books = sorted(p for p in d.glob("*.json") if p.stem not in ("verification",))
        if not books:
            raise SystemExit("leak guard: no ingested books in work/corpus (run `make ingest`); use --reduced on CI")
        for p in books:
            data = json.loads(p.read_text(encoding="utf-8"))
            cache = d / f"shingles.{p.stem}.{data['norm_sha256'][:16]}.bin"
            a = array("Q")
            if cache.exists():
                a.frombytes(cache.read_bytes())
            else:
                ws = [w.lower() for w in _WORD_RE.findall(data["norm"])]
                a = array("Q", sorted({h for h, _ in shingles(ws)}))
                for old in d.glob(f"shingles.{p.stem}.*.bin"):
                    old.unlink()
                cache.write_bytes(a.tobytes())
            self.arrays[p.stem] = a
        rsv = rsv_words()
        if rsv:
            self.arrays["rsv"] = array("Q", sorted({h for ws in rsv for h, _ in shingles(ws)}))
        return self

    def hit(self, h: int) -> str | None:
        for k, a in self.arrays.items():
            i = bisect_left(a, h)
            if i < len(a) and a[i] == h:
                return k
        return None


def rsv_words() -> list[list[str]]:
    """The local RSV's verses as word lists, one run per chapter (empty when the file is absent)."""
    import scripture
    if not scripture.rsv_available():
        return []
    by_ch: dict[tuple[str, int], list[tuple[int, str]]] = {}
    for (b, c, v), t in scripture.load_vpl("rsv").items():
        by_ch.setdefault((b, c), []).append((v, t))
    return [word_list(" ".join(t for _, t in sorted(vs))) for vs in by_ch.values()]


def rsv_quotes() -> list[str]:
    """The RSV quotations (and allusion keywords) of content/days: the only RSV text allowed in the repository."""
    out = []
    d = content_dir() / "days"
    for p in sorted(d.glob("*.json")) if d.is_dir() else []:
        try:
            day = json.loads(p.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        for sc in (day.get("meditation") or {}).get("scripture") or []:
            if sc.get("tr") == "rsv":
                out += [sc.get("quote") or ""] + list(sc.get("allusion_keywords") or [])
    return out


DASH_SPACE = re.compile(r"[\u2012-\u2015\u2212]|--|\s-\s?|-\s")


def load_sayings():
    d = content_dir() / "sayings"
    for p in sorted(d.glob("*.json")) if d.is_dir() else []:
        try:
            yield p, json.loads(p.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue


def allowed_hashes() -> set[int]:
    """Shingles inside verified spans (the published excerpts and commentary quotations)."""
    out: set[int] = set()
    entries = (read_json(content_dir() / "verification.json", {}) or {}).get("entries", {})
    by_book: dict[str, list] = {}
    for e in entries.values():
        if e.get("kind") == "paraphrase":
            continue
        by_book.setdefault(e["book"], []).append(e)
    # the verified excerpts' own text (a dash may be read as a joint or as a space), and each verified
    # record's reference label (citations print it), so a verified excerpt passes wherever else it appears
    from normalize import normalize as _norm
    for _, rec in load_sayings():
        e = entries.get(rec.get("id"))
        text = (rec.get("excerpt") or {}).get("text", "")
        if not e or e.get("sha256") != hashlib.sha256(_norm(text).encode()).hexdigest():
            continue
        for variant in (text, DASH_SPACE.sub(" ", text)):
            out.update(h for h, _ in shingles(word_list(variant)))
        label = (rec.get("ref") or {}).get("label") or ""
        out.update(h for h, _ in shingles(word_list(label)))
    for q in rsv_quotes():
        for variant in (q, DASH_SPACE.sub(" ", q)):
            out.update(h for h, _ in shingles(word_list(variant)))
    for book, es in by_book.items():
        p = corpus_dir() / f"{book}.json"
        if not p.exists():
            continue
        norm = json.loads(p.read_text(encoding="utf-8"))["norm"]
        for e in es:
            ws = [w.lower() for w in _WORD_RE.findall(norm[e["src_start"]:e["src_end"]])]
            out.update(h for h, _ in shingles(ws))
    return out


_SCRIPTURE = None


SUB = 8   # a hit passes when 8 consecutive words of it are public-domain Scripture or an allowed phrase


def _strings(obj, skip=frozenset()) -> list[str]:
    """Every string value in a JSON registry (except the keys in `skip`)."""
    out = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k not in skip:
                out += _strings(v, skip)
    elif isinstance(obj, list):
        for v in obj:
            out += _strings(v, skip)
    elif isinstance(obj, str):
        out.append(obj)
    return out


def _items(data, key):
    if isinstance(data, dict):
        return data.get(key) or []
    return data or []


def in_scripture(words: list[str]) -> bool:
    """True when a run of SUB consecutive words of the window is Scripture (vendor/scripture) or a phrase
    in tools/leak_allow.txt (titles, the Jesus Prayer): a quotation that runs into a reference or a marker."""
    global _SCRIPTURE
    if _SCRIPTURE is None:
        txt = []
        for f in ("brenton_lxx_vpl.txt", "kjv_vpl.txt"):
            t = (VENDOR_SCRIPTURE / f).read_text(encoding="utf-8")
            txt.append(re.sub(r"^\S+ \d+:\d+ ?", "", t, flags=re.M).replace("[", "").replace("]", ""))
        # titles, names and descriptors from the registries (citations show them on every page)
        for name in ("works.json", "translations.json", "saints.json", "themes.json"):
            data = read_json(content_dir() / name)
            if data is not None:
                txt.append(" | ".join(_strings(data, skip={"life", "definition", "_note", "id_pattern"})))
        # verified excerpts and their labels: a window that is 9+ words of a verified excerpt running into our
        # own words (an attribution, a Scripture reference) passes, though the same 12 words occur in a book
        # that quotes it (Matthew quoting Isaac, Shenouda citing 1 John)
        from normalize import normalize as _norm
        ents = (read_json(content_dir() / "verification.json", {}) or {}).get("entries", {})
        works = {w.get("id"): w for w in _items(read_json(content_dir() / "works.json"), "works")}
        for _, rec in load_sayings():
            # the citation apparatus joins the work title and the locator ("A Treasury of Divine Knowledge,
            # The Seven Forms of Bodily Discipline"); the pair can match a book's own chapter heading
            w = works.get(rec.get("work")) or {}
            label = (rec.get("ref") or {}).get("label") or ""
            for title in {w.get("title"), w.get("short_title")} - {None, ""}:
                txt.append(f"{title} {label}")
            e = ents.get(rec.get("id"))
            t = (rec.get("excerpt") or {}).get("text", "")
            if e and e.get("sha256") == hashlib.sha256(_norm(t).encode()).hexdigest():
                txt.append(t)
                txt.append(DASH_SPACE.sub(" ", t))
                txt.append((rec.get("ref") or {}).get("label") or "")
        # the days' RSV quotations (checked by verify_scripture.py): a rendered quotation runs into its
        # reference ("... take it by force Mt 11:12"), and a book that quotes the RSV holds the same 12 words
        for q in rsv_quotes():
            txt.append(q)
            txt.append(DASH_SPACE.sub(" ", q))
        allow = Path(__file__).with_name("leak_allow.txt")
        if allow.exists():
            txt.append("\n".join(ln for ln in allow.read_text(encoding="utf-8").splitlines()
                                 if ln.strip() and not ln.startswith("#")))
        _SCRIPTURE = " " + " ".join(word_list("\n".join(txt).replace("\n", " | "))) + " "
    for k in range(0, len(words) - SUB + 1):
        if (" " + " ".join(words[k:k + SUB]) + " ") in _SCRIPTURE:
            return True
    return False


def file_text(path: Path) -> str | None:
    if path.suffix.lower() == ".pptx":
        return pptx_text(path)
    if path.suffix.lower() not in TEXT_EXT:
        return None
    try:
        t = path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        return None
    if path.suffix.lower() in (".html", ".htm", ".svg", ".xml"):
        t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    return t


def scan_text(label: str, text: str, books: BookSet, allowed: set[int]) -> list[str]:
    leaks = _scan(label, text, books, allowed)
    if leaks:
        # a dash in our page may be a joint or a space in the book: a hit passes if either reading passes
        alt = _scan(label, DASH_SPACE.sub(" ", text), books, allowed)
        if len(alt) < len(leaks):
            leaks = alt
    return leaks


def _scan(label: str, text: str, books: BookSet, allowed: set[int]) -> list[str]:
    ws = word_list(text)
    leaks = []
    last_end = -1
    for h, i in shingles(ws):
        if i < last_end:
            continue
        k = books.hit(h)
        if k and h not in allowed and not in_scripture(ws[i:i + N]):
            leaks.append(f"{label}: 12 words from '{k}' at word {i} (not a verified excerpt)")
            last_end = i + N
    return leaks


def tracked_files() -> list[Path]:
    res = subprocess.run(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=ROOT,
                         capture_output=True, text=True)
    if res.returncode != 0:
        raise SystemExit(f"git ls-files failed: {res.stderr}")
    return [ROOT / p for p in res.stdout.split("\0") if p]


def commit_texts(rng: str) -> list[tuple[str, str]]:
    res = subprocess.run(["git", "log", "-p", "--no-color", "--format=commit %H", rng], cwd=ROOT,
                         capture_output=True, text=True)
    if res.returncode != 0:
        raise SystemExit(f"git log {rng} failed: {res.stderr}")
    added = [ln[1:] for ln in res.stdout.split("\n") if ln.startswith("+") and not ln.startswith("+++")]
    return [(f"commits {rng}", "\n".join(added))]


def reduced() -> list[str]:
    problems = []
    for p in tracked_files():
        rel = p.relative_to(ROOT).as_posix()
        if p.suffix.lower() in (".pdf", ".epub") and not is_guide_pdf(rel):
            problems.append(f"{rel}: PDF/EPUB files are never committed")
        if rel.startswith(("source_books/", "work/")):
            problems.append(f"{rel}: source_books/ and work/ are never committed")
        if p.is_file() and p.stat().st_size >= 5 * 1024 * 1024 and not rel.startswith(ALLOWED_PATHS):
            problems.append(f"{rel}: 5 MB or more")
        t = file_text(p) if p.is_file() else None
        if t and "holybooks.com" in t.lower() and rel not in HOLYBOOKS_OK:
            problems.append(f"{rel}: contains 'holybooks.com'")
    for p in sorted((content_dir() / "sayings").glob("*.json")):
        s = json.loads(p.read_text(encoding="utf-8"))
        rv = s.get("review") or {}
        if "reject" in (rv.get("curator"), rv.get("reviewer")) and (s.get("excerpt") or {}).get("text"):
            problems.append(f"{p.name}: a rejected saying must carry no text (record it locator-only)")
    ver = read_json(content_dir() / "verification.json", {}) or {}
    for k, e in (ver.get("entries") or {}).items():
        if any(f in e for f in ("text", "excerpt", "norm")):
            problems.append(f"verification.json {k}: entries are numbers only")
    return problems


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("paths", nargs="*", type=Path)
    ap.add_argument("--tracked", action="store_true")
    ap.add_argument("--site", action="store_true")
    ap.add_argument("--site-dir", type=Path, default=SITE)
    ap.add_argument("--commits", help="a git range, e.g. origin/main..HEAD")
    ap.add_argument("--reduced", action="store_true")
    a = ap.parse_args(argv)
    if a.reduced:
        probs = reduced()
        for p in probs:
            print(f"FAIL  {p}")
        print(f"leak guard (reduced): {len(probs)} problem(s)")
        return 1 if probs else 0
    books = BookSet().load()
    allowed = allowed_hashes()
    targets: list[tuple[str, str]] = []
    files: list[Path] = list(a.paths)
    if a.tracked:
        files += tracked_files()
    if a.site:
        files += [p for p in a.site_dir.rglob("*") if p.is_file()]
    for p in files:
        try:
            rel = p.resolve().relative_to(ROOT).as_posix()
        except ValueError:
            rel = str(p)
        if any(part in SKIP_DIRS for part in Path(rel).parts) or rel.startswith(ALLOWED_PATHS):
            continue
        if p.suffix.lower() == ".pdf" and is_guide_pdf(rel):
            targets.append((rel, pdf_text(p)))
            continue
        if p.suffix.lower() in (".pdf", ".epub"):
            targets.append((rel, ""))
            print(f"FAIL  {rel}: PDF/EPUB")
            continue
        t = file_text(p)
        if t:
            targets.append((rel, t))
    if a.commits:
        targets += commit_texts(a.commits)
    leaks = []
    for label, text in targets:
        leaks += scan_text(label, text, books, allowed)
    for l in leaks[:200]:
        print(f"LEAK  {l}")
    print(f"leak guard: {len(targets)} file(s) scanned, {len(leaks)} leak(s)")
    return 1 if leaks else 0


if __name__ == "__main__":
    sys.exit(main())
