"""Load the content registries and records with tolerant container shapes (CI-safe, no books)."""
from __future__ import annotations

import re
import sys
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import content_dir, load_records, read_json  # noqa: E402
from normalize import normalize, words  # noqa: E402


# Canonical-id rulings (lead, 2026-11-28): one person, one id, whatever the book.
ALIASES = {
    "mark-ascetic": "mark-monk",
    "macarius-egyptian": "macarius-homilies",
    "makarios": "macarius-homilies",
    "isaiah-solitary": "isaiah-scetis",
}


def _items(data, key: str) -> list:
    if data is None:
        return []
    if isinstance(data, list):
        return data
    return data.get(key, [])


class Content:
    """Everything under content/ (NF_CONTENT overrides the folder, for tests)."""

    def __init__(self, root: Path | None = None):
        self.root = root or content_dir()
        r = self.root
        self.works = {w["id"]: w for w in _items(read_json(r / "works.json"), "works")}
        tr = read_json(r / "translations.json", {}) or {}
        self.policy = tr.get("policy") if isinstance(tr, dict) else None
        self.translations = {t["id"]: t for t in _items(tr, "translations")}
        self.saints = {s["id"]: s for s in _items(read_json(r / "saints.json"), "saints")}
        self.themes = {t["id"]: t for t in _items(read_json(r / "themes.json"), "themes")}
        self.feasts = _items(read_json(r / "feasts.json"), "feasts")
        self.book_stats = (read_json(r / "book_stats.json", {}) or {}).get("books", {})
        self.verification = (read_json(r / "verification.json", {}) or {}).get("entries", {})
        self.withdrawn = _items(read_json(r / "withdrawn.json"), "withdrawn")
        self.saying_files = load_records("sayings", r)
        self.day_files = load_records("days", r)
        self.sayings = {s["id"]: s for _, s in self.saying_files}
        self.days = {d["id"]: d for _, d in self.day_files}
        self.has = {name: (r / f"{name}.json").exists() for name in
                    ("works", "translations", "saints", "themes", "feasts", "seasons", "paths", "glossary")}

    # ---- helpers
    def work(self, s: dict) -> dict:
        return self.works.get(s.get("work"), {})

    def book(self, s: dict) -> str | None:
        return self.work(s).get("book")

    def translation_of(self, s: dict) -> dict:
        return self.translations.get(s.get("translation"), {})

    def is_pd(self, s: dict) -> bool:
        st = self.translation_of(s).get("status") or self.work(s).get("status")
        return st == "public-domain"

    def canonical(self, sid: str | None) -> str | None:
        """Resolve an alias to the canonical saint id (saints.json "aliases" that are ids, plus the
        rulings in ALIASES), so caps and the distinct-Father check count both books together."""
        if not sid:
            return sid
        if sid in ALIASES:
            return ALIASES[sid]
        for s in self.saints.values():
            if sid in (s.get("aliases") or []):
                return s["id"]
        return sid

    def author(self, s: dict) -> str:
        """Canonical author id: the speaker if a host recounts, otherwise the saint."""
        return self.canonical(s.get("speaker") or s.get("saint"))

    def saint(self, sid: str) -> dict:
        return self.saints.get(sid) or self.saints.get(self.canonical(sid), {})

    def is_modern(self, s: dict) -> bool:
        a = self.saint(self.author(s))
        if a:
            return bool(a.get("modern"))
        return bool(self.work(s).get("modern"))

    def published_sayings(self, use: str | None = None) -> list[dict]:
        return [s for s in self.sayings.values() if s.get("status") == "published" and (use is None or s.get("use") == use)]

    def published_days(self) -> list[dict]:
        return [d for d in self.days.values() if d.get("status") == "published"]


@lru_cache(maxsize=None)
def load() -> Content:
    return Content()


def excerpt_words(s: dict) -> int:
    return len(words(normalize((s.get("excerpt") or {}).get("text", ""))))


MARKER_RE = re.compile(r"\[\[[sf]\d+\]\]")


def text_words(t: str | None) -> int:
    if not t:
        return 0
    return len(words(MARKER_RE.sub(" ", t)))


def meditation_words(day: dict) -> int:
    return sum(text_words(p) for p in (day.get("meditation") or {}).get("paragraphs", []))


def rsv_quote_words(day: dict) -> int:
    """Words of the meditation's RSV (copyrighted) Scripture quotations."""
    return sum(text_words(sc.get("quote")) for sc in (day.get("meditation") or {}).get("scripture") or []
               if sc.get("tr") == "rsv")


def own_words(day: dict) -> int:
    return text_words(day.get("context_note")) + meditation_words(day) + text_words(day.get("question"))
