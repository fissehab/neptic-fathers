#!/usr/bin/env python3
"""The comparison key used to match excerpts against the owner's books (DESIGN 5.4).

The same function is applied to the book text and to every excerpt, so an
excerpt written with ordinary typography matches the book whatever the PDF's
line breaks, quote style or hyphenation:

1. NFKC.
2. Curly quotes become straight; every dash becomes "-".
3. A line-end "letter-<newline>letter" is joined, and intra-word hyphens are
   dropped from the key ("self-control" -> "selfcontrol"). A dash used as
   punctuation (an em/en dash, "--", or a hyphen with space on a side) is a
   removable joint: it is dropped together with the whitespace around it, so
   "contrite—I mean" and a text layer that lost the dash ("contriteI mean")
   give the same key, and "parts,—or" matches "parts,or".
4. Soft hyphens and zero-width characters are removed (a soft hyphen at a line
   end joins the word); NBSP becomes a space; whitespace collapses.
5. Spaces before ; : ? ! are closed up (Mason prints "darkness ?").
6. Case and punctuation are kept.

`normalize_with_map` also returns, for every character of the key, the index
of the source character it came from, so a hit can be mapped back to a page.

`app/js/core/normalize.js` mirrors this for search; `tests/fixtures/normalize_cases.json`
is the shared fixture both test suites run.

    python3 tools/normalize.py "some text"      # prints the key
"""
from __future__ import annotations

import re
import sys
import unicodedata

VERSION = "2"

_SINGLE = "‘’‚‛′ʼ`´"
_DOUBLE = "“”„‟″«»"
_HYPHENS = "‐‑"                    # true hyphens
_DASHES = "‒–—―−⸺⸻﹘﹣－"
_ZERO_WIDTH = "​‌‍⁠﻿"
_SHY = "­"
_DASH_MARK = "\x01"                          # internal: a dash used as punctuation
_SHY_MARK = "\x02"                           # internal: a soft hyphen

_TRANS = {}
for _c in _SINGLE:
    _TRANS[ord(_c)] = "'"
for _c in _DOUBLE:
    _TRANS[ord(_c)] = '"'
for _c in _HYPHENS:
    _TRANS[ord(_c)] = "-"
for _c in _DASHES:
    _TRANS[ord(_c)] = _DASH_MARK
for _c in _ZERO_WIDTH:
    _TRANS[ord(_c)] = ""
_TRANS[ord(_SHY)] = _SHY_MARK


def _nfkc_map(text: str) -> tuple[str, list[int]]:
    out: list[str] = []
    idx: list[int] = []
    for i, ch in enumerate(text):
        if ch.isascii():
            out.append(ch)
            idx.append(i)
            continue
        if ch in _TRANS or ch == _SHY:
            # Quote/dash characters are translated in the next step; keep them intact
            # (NFKC would turn some of them into other characters first).
            out.append(ch)
            idx.append(i)
            continue
        n = unicodedata.normalize("NFKC", ch)
        for c in n:
            out.append(c)
            idx.append(i)
    return "".join(out), idx


def _translate_map(text: str, idx: list[int]) -> tuple[str, list[int]]:
    out: list[str] = []
    oidx: list[int] = []
    for ch, i in zip(text, idx):
        if ch.isspace():
            out.append("\n" if ch in "\n\r\f\v  " else " ")
            oidx.append(i)
            continue
        t = _TRANS.get(ord(ch), ch)
        for c in t:
            out.append(c)
            oidx.append(i)
    return "".join(out), oidx


def _sub(pattern: re.Pattern, repl, text: str, idx: list[int]) -> tuple[str, list[int]]:
    """re.sub that keeps the index map. `repl(m)` returns the replacement string;
    replacement characters map to the first source index of the match."""
    out: list[str] = []
    oidx: list[int] = []
    pos = 0
    for m in pattern.finditer(text):
        s, e = m.span()
        out.append(text[pos:s])
        oidx.extend(idx[pos:s])
        r = repl(m)
        if r:
            out.append(r)
            anchor = idx[s] if s < len(idx) else (idx[-1] if idx else 0)
            oidx.extend([anchor] * len(r))
        pos = e
    out.append(text[pos:])
    oidx.extend(idx[pos:])
    return "".join(out), oidx


_W = r"[^\W\d_]"   # a letter, any script
# A hyphen (or soft hyphen) at a line end between letters: join the word.
_RE_LINE_JOIN = re.compile(rf"(?<={_W})[-{_SHY_MARK}][ \t]*\n\s*(?={_W})")
# Remaining soft hyphens are invisible.
_RE_SHY = re.compile(_SHY_MARK)
# A hyphen between letters (no spaces): dropped from the key.
_RE_INTRA = re.compile(rf"(?<={_W})-+(?={_W})")
# Dashes used as punctuation: an internal dash mark, "--", or a hyphen with space on a side.
_RE_DASH = re.compile(rf"\s*(?:{_DASH_MARK}+|-{{2,}}|(?<=\s)-+|-+(?=\s))\s*")
_RE_WS = re.compile(r"\s+")
_RE_CLOSE = re.compile(r" (?=[;:?!])")


def normalize_with_map(text: str) -> tuple[str, list[int]]:
    """Return (key, index) where index[i] is the position in `text` of key[i]."""
    s, idx = _nfkc_map(text)
    s, idx = _translate_map(s, idx)
    s, idx = _sub(_RE_LINE_JOIN, lambda m: "", s, idx)
    s, idx = _sub(_RE_SHY, lambda m: "", s, idx)
    s, idx = _sub(_RE_INTRA, lambda m: "", s, idx)
    s, idx = _sub(_RE_DASH, lambda m: "", s, idx)
    s, idx = _sub(_RE_WS, lambda m: " ", s, idx)
    s, idx = _sub(_RE_CLOSE, lambda m: "", s, idx)
    # strip
    start = 0
    end = len(s)
    while start < end and s[start] == " ":
        start += 1
    while end > start and s[end - 1] == " ":
        end -= 1
    return s[start:end], idx[start:end]


_DASHY = re.compile(r"[\u2012\u2013\u2014\u2015\u2212\u2e3a\u2e3b\ufe58\ufe63\uff0d]|--|\s-|-\s")


def joint_positions(text: str, idx: list[int]) -> list[int]:
    """Key positions where a dash (a removable joint) was dropped just before them. An excerpt may
    begin or end at such a position as at a word boundary."""
    out = []
    for i in range(1, len(idx)):
        if idx[i] - idx[i - 1] > 1 and _DASHY.search(text[idx[i - 1]:idx[i] + 1]):
            out.append(i)
    return out


_JOINT = "\x03"


def normalize_parts(text: str) -> list[str]:
    """The key of an excerpt split at its dash joints. The book's text layer may have the dash, may
    have lost it with the spaces ("contriteI"), or may have lost it leaving a space ("parts, or"),
    so a matcher lets each joint stand for nothing or one space."""
    s, idx = _nfkc_map(text)
    s, idx = _translate_map(s, idx)
    s, idx = _sub(_RE_LINE_JOIN, lambda m: "", s, idx)
    s, idx = _sub(_RE_SHY, lambda m: "", s, idx)
    s, idx = _sub(_RE_INTRA, lambda m: "", s, idx)
    s, idx = _sub(_RE_DASH, lambda m: _JOINT, s, idx)
    s, idx = _sub(_RE_WS, lambda m: " ", s, idx)
    s, idx = _sub(_RE_CLOSE, lambda m: "", s, idx)
    parts = [p for p in s.strip(" " + _JOINT).split(_JOINT)]
    return [p.strip(" ") if i else p.rstrip(" ") for i, p in enumerate(parts)] if len(parts) > 1 else [s.strip(" ")]


def normalize(text: str) -> str:
    return normalize_with_map(text)[0]


_WORD_RE = re.compile(r"[^\W_]+(?:'[^\W_]+)*")


def words(text: str) -> list[str]:
    """Words for counting: runs of letters/digits (an apostrophe inside a word keeps it whole)."""
    return _WORD_RE.findall(text)


def word_count(text: str) -> int:
    return len(words(text))


if __name__ == "__main__":
    data = " ".join(sys.argv[1:]) if len(sys.argv) > 1 else sys.stdin.read()
    print(normalize(data))
