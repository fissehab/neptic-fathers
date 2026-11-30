"""The shape of a day and its numeric limits, in one place (DESIGN 3.3, Addendum A, Addendum H).

A day has three sayings (core, deepening, application: the format until the five-saying
release) or five (core, deepening, illumination, application, encouragement:
work/bulk/FIVE_SPEC.md, owner decision 2026-11-29). During the transition both are accepted;
every tool branches on the number of sayings with `day_format(n)` and reads its limits here.
The role label comes from the role; the numeral from the role's place in that day's order
(application is III on a three-saying day and IV on a five-saying day).

The app's twin is app/js/core/roles.js (roles, labels, numerals, blocks).
Book-level limits (per-book percentages, spacing, per-Father share) live in
content/translations.json (`policy`, and `policy.five_sayings` for the five-saying release).
"""
from __future__ import annotations

ROLE_TEXT = {
    "core": ("The teaching", "the teaching"),
    "deepening": ("Going deeper", "going deeper"),
    "illumination": ("Further light", "further light"),
    "application": ("In practice", "in practice"),
    "encouragement": ("Take heart", "take heart"),
}
ROLE_ORDERS = {
    3: ("core", "deepening", "application"),
    5: ("core", "deepening", "illumination", "application", "encouragement"),
}
ALL_ROLES = tuple(ROLE_TEXT)
NUMERALS = ("I", "II", "III", "IV", "V")
ORDINALS = ("first", "second", "third", "fourth", "fifth")
COUNT_WORDS = {3: "three", 5: "five"}
MAX_SAYINGS = 5
SAYING_BLOCKS = tuple(f"s{i}" for i in range(1, MAX_SAYINGS + 1))

# ---- day limits, per format. (lo, hi) windows are inclusive.
DAY_FORMATS: dict[int, dict] = {
    3: {
        "roles": ROLE_ORDERS[3],
        "saying_words": (90, 210),          # the sayings together (policy.day_saying_words overrides)
        "context_words": (60, 120),
        "meditation_words": (200, 300),
        "meditation_paragraphs": (1, 2),
        "question_words": (10, 25),
        "day_words": (500, 700),
        "own_words_ratio": 1.5,             # own words >= ratio x copyrighted words (policy overrides)
        "min_distinct_fathers": 3,
        "no_adjacent_same_author": False,   # implied by three distinct Fathers
        "max_philokalia": 2,
        "max_modern": 1,
        "min_era_buckets": 2,
        "max_unseen_warfare": 1,
    },
    5: {
        "roles": ROLE_ORDERS[5],
        "saying_words": (150, 450),
        "context_words": (80, 170),
        "meditation_words": (260, 420),
        "meditation_paragraphs": (2, 3),
        "question_words": (10, 25),
        "day_words": (650, 1000),
        "own_words_ratio": 1.0,
        "min_distinct_fathers": 4,
        "no_adjacent_same_author": True,
        "max_philokalia": 3,
        "max_modern": 2,
        "min_era_buckets": 3,
        "max_unseen_warfare": 1,
    },
}
SUPPORTED_COUNTS = tuple(DAY_FORMATS)
MAX_MEDITATION_PARAGRAPHS = max(f["meditation_paragraphs"][1] for f in DAY_FORMATS.values())


def format_count(n: int) -> int:
    """The format a day of n sayings is judged by: 5 above three sayings, else 3."""
    return 5 if n > 3 else 3


def day_format(n: int, policy: dict | None = None) -> dict:
    """The limits for a day of n sayings. On a three-saying day the policy in
    content/translations.json (day_saying_words, own_words_ratio) overrides the defaults, as before;
    on a five-saying day policy.five_sayings may override them."""
    k = format_count(n)
    f = dict(DAY_FORMATS[k], count=k)
    pol = policy or {}
    src = pol if k == 3 else (pol.get("five_sayings") or {})
    dsw = src.get("day_saying_words")
    if dsw:
        f["saying_words"] = (dsw["min"], dsw["max"])
    if src.get("own_words_ratio") is not None:
        f["own_words_ratio"] = src["own_words_ratio"]
    return f


def role_order(n: int) -> tuple[str, ...]:
    return ROLE_ORDERS[format_count(n)]


def role_label(role: str, n: int) -> tuple[str, str]:
    """(numeral, label) for `role` on a day of n sayings."""
    order = role_order(n)
    label = ROLE_TEXT.get(role, (str(role).title(), ""))[0]
    numeral = NUMERALS[order.index(role)] if role in order else ""
    return numeral, label


def count_word(n: int) -> str:
    return COUNT_WORDS.get(n) or {1: "one", 2: "two", 4: "four"}.get(n) or str(n)


def predominant_count(days) -> int:
    """The number of sayings most live days have (3 or 5; 3 when there are none)."""
    from collections import Counter
    c = Counter(format_count(len(d.get("sayings") or [])) for d in days
                if d.get("status") != "withdrawn" and d.get("sayings"))
    return c.most_common(1)[0][0] if c else 3


def five_saying_release(days) -> bool:
    """True once any live day has five sayings: the release-wide (book-level) rules of
    policy.five_sayings then apply (quote_ledger.py)."""
    return any(len(d.get("sayings") or []) > 3 for d in days if d.get("status") != "withdrawn")
