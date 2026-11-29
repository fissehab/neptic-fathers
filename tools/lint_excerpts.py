#!/usr/bin/env python3
"""Selection lint for sayings (DESIGN 3.4, 5.7). CI-safe: needs no books.

Per saying:
  * the ID: the frozen pattern, at most 40 characters, and its work's id_pattern
    (commentary records: <day-id>-cN of an existing day);
  * length: copyrighted fail above 100 words (warn above 80), public domain fail above 120,
    commentary quotations at most 40 words and never from the Ladder;
  * opening words (And, But, For, So, Thus, This, Such, He, They, It), transitional
    phrases, and a final ":" -- overridable only with review.lint_override (a written reason);
  * the 70% own-words rule (modern authors, The Arena, Unseen Warfare): quoted text and
    Scripture at most 30%, and never beginning with quoted words;
  * the Catholic-terms lint and review_flag "catholic-origin" for Unseen Warfare;
  * work-level flags (feast_eligible false where the work forbids feasts).

    .venv/bin/python tools/lint_excerpts.py                 # all content/sayings
    .venv/bin/python tools/lint_excerpts.py content/sayings/x.json ...
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import ID_RE  # noqa: E402
from normalize import normalize, words  # noqa: E402
import registry  # noqa: E402

OPENING = {"And", "But", "For", "So", "Thus", "This", "Such", "He", "They", "It"}
TRANSITIONAL = ["as we said", "the following", "let us now", "concerning this", "as we have said",
                "as i said", "as i have said", "as has been said", "as was said"]
CATHOLIC = [
    (re.compile(r"\bmortal sins?\b", re.I), "mortal sin"),
    (re.compile(r"\bvenial sins?\b", re.I), "venial sin"),
    (re.compile(r"\bpardonable sins?\b", re.I), "pardonable sin"),
    (re.compile(r"\b(merited|meriting|to merit|we merit|you merit|they merit|merits? (?:the|a|an|eternal|heaven|grace|salvation|reward|glory))\b", re.I),
     "'merit' used as a verb"),
    (re.compile(r"\b(imagine|picture|see|place|represent to|visuali[sz]e) (yourself|thyself|oneself)\b", re.I),
     "imaginative meditation"),
    (re.compile(r"\bin the scene\b|\bimagine that you\b|\bcompose the place\b|\bcomposition of place\b", re.I),
     "imaginative meditation"),
]
SCRIPTURE_PAREN = re.compile(r"\((?:cf\.\s*)?(?:[1-4]\s*)?[A-Z][a-z]{0,12}\.?\s*\d+[:.]\d+[^)]*\)")
DQ = re.compile(r"[\"“”]")


def quoted_spans(text: str) -> list[tuple[int, int]]:
    """Character spans of quotations inside an excerpt: double quotes, and single quotes
    used as quotation marks (an opening ' after a space or start, closing ' before a non-letter)."""
    spans = []
    t = text
    # double quotes, paired in order
    pos = [m.start() for m in DQ.finditer(t)]
    for a, b in zip(pos[0::2], pos[1::2]):
        spans.append((a, b + 1))
    # single quotes
    opens = [m.start() for m in re.finditer(r"(?:(?<=^)|(?<=[\s(\[—-]))['‘]", t)]
    for a in opens:
        m = re.compile(r"['’](?![A-Za-z])").search(t, a + 1)
        if m:
            spans.append((a, m.end()))
    for m in SCRIPTURE_PAREN.finditer(t):
        spans.append(m.span())
    spans.sort()
    merged = []
    for a, b in spans:
        if merged and a <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(b, merged[-1][1]))
        else:
            merged.append((a, b))
    return merged


def quoted_share(text: str) -> float:
    total = len(words(text))
    if not total:
        return 0.0
    q = sum(len(words(text[a:b])) for a, b in quoted_spans(text))
    return q / total


def starts_with_quote(text: str) -> bool:
    return bool(re.match(r"\s*[\"'“‘]", text))


class Findings:
    def __init__(self):
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def e(self, m):
        self.errors.append(m)

    def w(self, m):
        self.warnings.append(m)


def check_id(s: dict, c: registry.Content, f: Findings) -> None:
    sid = s.get("id", "")
    if s.get("use") == "commentary":
        m = re.match(r"^(.+)-c([0-9]+)$", sid)
        if not m:
            f.e("commentary ID must be <day-id>-cN")
        elif c.day_files and m.group(1) not in c.days:
            f.e(f"commentary ID names day '{m.group(1)}', which does not exist")
        if len(sid) > 40:
            f.e("ID longer than 40 characters")
        return
    if not ID_RE.match(sid) or len(sid) > 40:
        f.e("ID must match ^[a-z0-9]+(-[a-z0-9]+)+$ and be at most 40 characters")
    w = c.works.get(s.get("work"))
    if not w:
        f.e(f"work '{s.get('work')}' is not in works.json")
        return
    if not re.match(w["id_pattern"], sid):
        f.e(f"ID does not match the pattern of work '{w['id']}' ({w['id_pattern']})")


def lint_saying(s: dict, c: registry.Content) -> Findings:
    f = Findings()
    check_id(s, c, f)
    ex = s.get("excerpt") or {}
    text = ex.get("text", "")
    n = len(words(normalize(text)))
    w = c.works.get(s.get("work"), {})
    pol = (c.policy or {}).get("saying_words", {"warn": 80, "fail": 100, "fail_pd": 120, "target_min": 40})
    override = (s.get("review") or {}).get("lint_override")
    if s.get("use") == "commentary":
        lim = (c.policy or {}).get("commentary_quote_max_words", 40)
        if n > lim:
            f.e(f"commentary quotation of {n} words (at most {lim})")
        if w.get("book") == "ladder":
            f.e("the Ladder is never quoted in commentary (paraphrase only)")
    else:
        if c.is_pd(s):
            if n > pol["fail_pd"]:
                f.e(f"{n} words: public-domain sayings fail above {pol['fail_pd']}")
        else:
            if n > pol["fail"]:
                f.e(f"{n} words: copyrighted sayings fail above {pol['fail']}")
            elif n > pol["warn"]:
                f.w(f"{n} words: above the {pol['warn']}-word target")
        if n < pol.get("target_min", 40) and n:
            f.w(f"{n} words: below the {pol.get('target_min', 40)}-word target")
    from verify_quotes import correction_problems
    for m in correction_problems(text, (ex.get("ocr_corrections") or []) + (ex.get("layer_corrections") or [])):
        f.e(m)
    # opening words / transitional phrases / colon
    first = re.match(r"[\s\"'“‘(]*([A-Za-z]+)", text)
    sel = []
    if first and first.group(1) in OPENING:
        sel.append(f"opens with '{first.group(1)}'")
    low = normalize(text).lower()
    for p in TRANSITIONAL:
        if re.search(r"\b" + re.escape(p) + r"\b", low):
            sel.append(f"transitional phrase '{p}'")
    if text.rstrip().endswith(":"):
        sel.append("ends with ':'")
    for m in sel:
        if override:
            f.w(f"{m} (overridden: {override})")
        else:
            f.e(f"{m}; override only with review.lint_override and a written reason")
    # 70% rule
    if w.get("own_words_rule") or c.is_modern(s):
        share = quoted_share(text)
        if share > 0.30:
            f.e(f"70% own-words rule: {share:.0%} of the excerpt is quotation or Scripture (at most 30%)")
        if starts_with_quote(text):
            f.e("70% own-words rule: the excerpt begins with quoted words")
    # Unseen Warfare
    if w.get("catholic_terms_lint"):
        for rx, label in CATHOLIC:
            if rx.search(text):
                f.e(f"Catholic-terms lint: {label}")
        if "catholic-origin" not in review_flags(s):
            f.e('Unseen Warfare sayings carry review_flag "catholic-origin"')
    if ex.get("ocr") and "ocr" not in review_flags(s):
        f.w('an OCR excerpt: add review_flag "ocr" so the reviewer checks it against the page image')
    if "ocr" in review_flags(s) and not ex.get("ocr"):
        f.e('review_flag "ocr" on an excerpt whose excerpt.ocr is false')
    if w.get("feast_eligible") is False and s.get("feast_eligible"):
        f.e(f"work '{w['id']}' is never a feast core: feast_eligible must be false")
    if s.get("speaker") and s.get("feast_eligible"):
        f.e("speakers are never feast cores: feast_eligible must be false")
    sa = c.saint(s.get("saint")) if c.saints else {}
    if c.saints and not sa:
        f.e(f"saint '{s.get('saint')}' is not in saints.json")
    if sa and sa.get("feast_core_allowed") is False and s.get("feast_eligible"):
        f.e(f"saint '{s.get('saint')}' is never a feast core: feast_eligible must be false")
    if s.get("speaker") and c.saints and s["speaker"] not in c.saints:
        f.e(f"speaker '{s['speaker']}' is not in saints.json")
    # senses declared for ambiguous terms (themes.json)
    for term, sense_ids in ambiguous_terms(c).items():
        if re.search(r"\b" + re.escape(term) + r"\w*\b", low) and term not in (s.get("senses") or {}):
            f.w(f"uses the ambiguous term '{term}' without declaring its sense")
        if term in (s.get("senses") or {}) and s["senses"][term] not in sense_ids:
            canon = sorted(set(sense_registry(c)[term].values()))
            f.e(f"sense '{s['senses'][term]}' for '{term}' is not registered (use one of {canon})")
    return f


def review_flags(s: dict) -> set[str]:
    """review_flag may be null, one flag or a list of flags."""
    f = s.get("review_flag")
    if f is None:
        return set()
    return {f} if isinstance(f, str) else set(f)


def ambiguous_terms(c: registry.Content) -> dict[str, set[str]]:
    """term -> the accepted sense ids (canonical ids and their short forms)."""
    return {t: set(m) for t, m in sense_registry(c).items()}


def sense_registry(c: registry.Content) -> dict[str, dict[str, str]]:
    """term -> {accepted id: canonical id}. content/themes.json 'senses' take precedence; otherwise
    tools/senses.json (DESIGN 3.3 terms plus the extra senses curators registered)."""
    out: dict[str, dict[str, str]] = {}
    for t in c.themes.values():
        for sn in t.get("senses") or []:
            m = out.setdefault(sn["term"].lower(), {})
            for x in sn["senses"]:
                m[x["id"]] = x["id"]
                for a in x.get("aliases") or []:
                    m[a] = x["id"]
    if not out:
        data = json.loads((Path(__file__).with_name("senses.json")).read_text(encoding="utf-8"))
        for term, senses in data["terms"].items():
            m = out.setdefault(term, {})
            for canon, aliases in senses.items():
                m[canon] = canon
                for a in aliases:
                    m[a] = canon
    return out


def canonical_sense(c: registry.Content, term: str, sense: str) -> str:
    return sense_registry(c).get(term.lower(), {}).get(sense, sense)


def run(paths: list[Path] | None, quiet: bool = False) -> int:
    c = registry.Content()
    files: list[Path] = []
    for p in paths or []:
        files += sorted(x for x in p.rglob("*.json") if not x.name.startswith("_")) if p.is_dir() else [p]      # directories are accepted
    recs = c.saying_files if not paths else [(p, json.load(open(p, encoding="utf-8"))) for p in files]
    n_err = n_warn = 0
    for p, s in recs:
        if s.get("status") == "withdrawn":
            continue
        f = lint_saying(s, c)
        n_err += len(f.errors)
        n_warn += len(f.warnings)
        if f.errors or (f.warnings and not quiet):
            print(f"{'FAIL' if f.errors else 'warn'}  {s.get('id', p.name)}")
            for m in f.errors:
                print(f"      - {m}")
            for m in f.warnings:
                print(f"      warning: {m}")
    print(f"lint_excerpts: {len(recs)} sayings, {n_err} error(s), {n_warn} warning(s)")
    return 1 if n_err else 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*", type=Path)
    ap.add_argument("--quiet", action="store_true", help="print only failures")
    a = ap.parse_args(argv)
    return run(a.files or None, a.quiet)


if __name__ == "__main__":
    sys.exit(main())
