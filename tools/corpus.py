"""Read access to the ingested books in work/corpus/ (local only)."""
from __future__ import annotations

import json
import re
import sys
from bisect import bisect_right
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import corpus_dir  # noqa: E402
from normalize import _WORD_RE  # noqa: E402

REFUSED = {"barsanuphius_letters_sample"}


class CorpusMissing(Exception):
    pass


class Corpus:
    def __init__(self, data: dict):
        self.data = data
        self.key = data["key"]
        self.norm: str = data["norm"]
        self.units: list[dict] = data["units"]
        self._starts = [u["ns"] for u in self.units]
        self.scheme = data["scheme"]
        self.status = data["status"]
        self.norm_sha256 = data["norm_sha256"]
        self.joints = set(data.get("joints") or [])     # positions right after a removed dash

    def unit_at(self, pos: int) -> dict | None:
        i = bisect_right(self._starts, pos) - 1
        if i < 0:
            return None
        u = self.units[i]
        if u["ns"] <= pos < u["ne"]:
            return u
        # positions between units (joining spaces) belong to the next unit
        if i + 1 < len(self.units):
            return self.units[i + 1]
        return u

    def units_between(self, start: int, end: int) -> list[dict]:
        i = max(0, bisect_right(self._starts, start) - 1)
        out = []
        while i < len(self.units) and self.units[i]["ns"] < end:
            u = self.units[i]
            if u["ne"] > start:
                out.append(u)
            i += 1
        return out

    def find_all(self, key: str) -> list[int]:
        hits = []
        if not key:
            return hits
        i = self.norm.find(key)
        while i != -1:
            hits.append(i)
            i = self.norm.find(key, i + 1)
        return hits

    def find_parts(self, parts: list[str]) -> list[tuple[int, int]]:
        """All (start, end) where the parts occur joined by nothing or one space (dash joints)."""
        if len(parts) == 1:
            return [(h, h + len(parts[0])) for h in self.find_all(parts[0])]
        rx = re.compile(" ?".join(re.escape(p) for p in parts))
        out, pos = [], 0
        while True:
            m = rx.search(self.norm, pos)
            if not m:
                return out
            out.append((m.start(), m.end()))
            pos = m.start() + 1

    def word_index(self, pos: int) -> int:
        """Number of words that start before `pos`."""
        u = self.unit_at(pos)
        if u is None:
            return 0
        base = u["w0"]
        if pos <= u["ns"]:
            return base
        return base + sum(1 for _ in _WORD_RE.finditer(self.norm, u["ns"], pos))

    def location(self, start: int, end: int) -> dict:
        us = [u for u in self.units_between(start, end)] or [self.unit_at(start)]
        first, last = us[0], us[-1]
        loc = {
            "pdf": first["pdf"], "pdf_end": last["pdf"],
            "printed": first["printed"], "printed_end": last["printed"],
            "volume": first.get("volume"),
            "section": first.get("section"),
            "editorial": any(u["editorial"] for u in us),
            "units": us,
        }
        return loc


@lru_cache(maxsize=None)
def load(key: str) -> Corpus:
    if key in REFUSED:
        raise CorpusMissing(f"{key} is refused: it is not a usable book")
    p = corpus_dir() / f"{key}.json"
    if not p.exists():
        raise CorpusMissing(f"no corpus for '{key}' at {p}: run `make ingest` first")
    with open(p, encoding="utf-8") as f:
        return Corpus(json.load(f))


def available() -> list[str]:
    d = corpus_dir()
    if not d.is_dir():
        return []
    return sorted(p.stem for p in d.glob("*.json"))


WORD_CHAR = re.compile(r"[^\W_]")
