#!/usr/bin/env python3
"""Day rules (DESIGN 3.3, 3.9, 5.7, 5.10, Addendum A). CI-safe: needs no books.

Per day: the word window (500-700; sayings 90-210, context 60-120, meditation 200-300 in
1-2 paragraphs, question 10-25 ending in "?"); three distinct Fathers by canonical ID;
at most 2 Philokalia sayings; at least 2 era buckets; at most one modern author and never
as the core; Shenouda III / Matthew the Poor, moses-cassian / moses-black, Unseen Warfare /
The Arena and Unseen Warfare / Theophan never together; Unseen Warfare at most one and never
the core; each slot's role among the saying's roles; coherence >= 4 from both judges (the
reviewer is required once a day is published); senses consistent; the ID matches the kind;
feast and Holy Week structure. Across days: each saying in exactly one day; 3 buckets on at
least half the days; the feast gate; screens for keyword-only sets and boilerplate reasons.

    .venv/bin/python tools/lint_days.py
    .venv/bin/python tools/lint_days.py content/days/humility-07.json
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lint_excerpts  # noqa: E402
import registry  # noqa: E402
from registry import excerpt_words, meditation_words, text_words  # noqa: E402
from normalize import normalize, words  # noqa: E402

JUDGE_KEYS = ("same_teaching", "agreement", "progression", "voices", "fit")
STOP = set("""a an the and or but of to in on for with by at from as is are was were be been it its this that these those
he she they we you i his her their our your my not no so if then than which who whom what when where how all any
each every one more most such only own same very can will would should may might must do does did have has had
him them us me god lord""".split())


class F:
    def __init__(self):
        self.errors: list[str] = []
        self.warnings: list[str] = []


def judge_min(j: dict | None) -> int | None:
    if not j:
        return None
    vals = [j.get(k) for k in JUDGE_KEYS]
    if any(v is None for v in vals):
        return None
    return min(vals)


def content_words(t: str) -> set[str]:
    return {w.lower() for w in words(normalize(t or "")) if w.lower() not in STOP and len(w) > 2}


def lint_day(d: dict, c: registry.Content) -> F:
    f = F()
    E, W = f.errors.append, f.warnings.append
    did = d.get("id", "")
    slots = d.get("sayings") or []
    says = []
    for sl in slots:
        s = c.sayings.get(sl.get("id"))
        if not s:
            E(f"saying '{sl.get('id')}' does not exist")
        elif s.get("status") != "published" and d.get("status") == "published":
            E(f"saying '{sl['id']}' is not published")
        elif s.get("use") != "main":
            E(f"saying '{sl['id']}' is a commentary record, not a main saying")
        says.append(s)
    roles = [sl.get("role") for sl in slots]
    if roles != ["core", "deepening", "application"]:
        E("the three slots must be core, deepening, application in that order")
    # ---- ID and kind
    kind = d.get("kind")
    if kind == "ordinary":
        m = re.match(r"^([a-z]+(?:-[a-z]+)*)-[0-9]{2}$", did)
        if not m or m.group(1) != d.get("theme"):
            E(f"an ordinary day's ID is <primary-theme>-<nn> with its theme '{d.get('theme')}'")
        if d.get("feast_for") or d.get("holy_week_position"):
            E("an ordinary day has no feast_for or holy_week_position")
    elif kind == "feast":
        if not d.get("feast_for") or did != f"feast-{d.get('feast_for')}":
            E("a feast day is feast-<saint-id> with feast_for set")
    elif kind == "holy-week":
        n = d.get("holy_week_position")
        if did != f"holyweek-{n}":
            E("a Holy Week day is holyweek-<n> with holy_week_position n")
    elif kind == "pascha":
        if did != "pascha":
            E("the Pascha day's ID is 'pascha'")
    if c.themes and d.get("theme") not in c.themes:
        E(f"theme '{d.get('theme')}' is not in themes.json")
    if c.themes and d.get("day_theme") not in c.themes:
        E(f"day theme '{d.get('day_theme')}' is not in themes.json")
    if not all(says) or len(says) != 3:
        return f
    # ---- words
    sw = sum(excerpt_words(s) for s in says)
    pol = (c.policy or {}).get("day_saying_words", {"min": 90, "max": 210})
    if not pol["min"] <= sw <= pol["max"]:
        E(f"the three sayings have {sw} words ({pol['min']}-{pol['max']})")
    cw = text_words(d.get("context_note"))
    mw = meditation_words(d)
    qw = text_words(d.get("question"))
    paras = (d.get("meditation") or {}).get("paragraphs") or []
    total = sw + cw + mw + qw
    if d.get("status") != "draft" or cw or mw or qw:
        if not 60 <= cw <= 120:
            E(f"context note has {cw} words (60-120)")
        if not 200 <= mw <= 300:
            E(f"meditation has {mw} words (200-300)")
        if not 1 <= len(paras) <= 2:
            E("meditation has 1-2 paragraphs")
        if not 10 <= qw <= 25:
            E(f"question has {qw} words (10-25)")
        if not (d.get("question") or "").rstrip().endswith("?"):
            E("the question ends with '?'")
        if not 500 <= total <= 700:
            E(f"the day has {total} words (500-700)")
        meanings = (d.get("meditation") or {}).get("meanings") or {}
        for sl in slots:
            if not meanings.get(sl["id"]):
                E(f"meditation.meanings has no sentence for {sl['id']}")
    # ---- voices
    authors = [c.author(s) for s in says]
    if len(set(authors)) != 3:
        E(f"three different Fathers are required (canonical IDs: {', '.join(authors)})")
    if c.saints:
        for a in authors:
            if a not in c.saints:
                E(f"author '{a}' is not in saints.json")
        same = {a: c.saint(a).get("possibly_same") for a in authors}
        for a, b in same.items():
            if b and b in authors:
                E(f"'{a}' and '{b}' may be the same person and are never on one day")
    books = [c.book(s) for s in says]
    works = [s.get("work") for s in says]
    if books.count("philokalia") > 2:
        E("at most 2 Philokalia sayings per day")
    if c.saints:
        buckets = {c.saint(a).get("tradition_bucket") for a in authors}
        buckets.discard(None)
        if len(buckets) < 2:
            E("at least 2 different era buckets")
    modern = [c.is_modern(s) for s in says]
    if sum(modern) > 1:
        E("at most one 20th-century (modern) author per day")
    if modern[0]:
        E("a modern author is never the core")
    if "shenouda-iii" in authors and "matthew-poor" in authors:
        E("Pope Shenouda III and Matthew the Poor are never on the same day")
    if "moses-cassian" in authors and "moses-black" in authors:
        E("moses-cassian and moses-black are never on the same day")
    if books.count("unseen_warfare") > 1:
        E("at most one Unseen Warfare saying per day")
    if books and books[0] == "unseen_warfare":
        E("Unseen Warfare is never the core")
    if "unseen_warfare" in books and "arena" in books:
        E("Unseen Warfare and The Arena are never on the same day")
    if "unseen_warfare" in books and ("theophan_spiritual_life" in books or "theophan-recluse" in authors):
        E("Unseen Warfare and St Theophan are never on the same day")
    for sl, s in zip(slots, says):
        if sl.get("role") not in (s.get("roles") or []):
            E(f"{s['id']} is not marked fit for the role '{sl.get('role')}'")
    # ---- feast
    if kind == "feast":
        first = says[0]
        if first.get("saint") != d.get("feast_for") or first.get("speaker"):
            E("on a feast the first saying is the feast saint's own")
        if not first.get("feast_eligible"):
            E(f"{first['id']} is not feast-eligible")
        if c.saints and c.saint(d.get("feast_for")).get("feast_core_allowed") is False:
            E(f"'{d.get('feast_for')}' may never be a feast core")
    # ---- coherence
    coh = d.get("coherence") or {}
    cm = judge_min(coh.get("curator"))
    if cm is None:
        E("curator coherence needs all five sub-scores")
    elif cm < 4:
        E(f"curator coherence {cm} (both judges must score at least 4)")
    rm = judge_min(coh.get("reviewer"))
    if d.get("status") == "published":
        if rm is None:
            E("a published day needs the reviewer's five coherence sub-scores")
        elif rm < 4:
            E(f"reviewer coherence {rm} (at least 4)")
        sel = (d.get("review") or {}).get("selection") or {}
        if sel.get("curator") != "accept" or sel.get("reviewer") != "accept":
            E("a published day needs both selection verdicts 'accept'")
        if (d.get("review") or {}).get("priest") is None:
            E("review.priest must be set ('awaiting' until the priest's review)")
    elif rm is not None and rm < 4:
        E(f"reviewer coherence {rm} (at least 4)")
    for j in ("curator", "reviewer"):
        why = (coh.get(j) or {}).get("why") or {}
        if coh.get(j) and any(len((why.get(k) or "").strip()) < 15 for k in JUDGE_KEYS):
            W(f"{j} coherence: every sub-score needs a reason (boilerplate screen)")
    for k in ("agreement", "no_distortion"):
        if len((coh.get(k) or "").strip()) < 20:
            E(f"coherence.{k} needs a real sentence")
    # ---- senses
    seen: dict[str, set[str]] = defaultdict(set)
    for s in says:
        for term, sense in (s.get("senses") or {}).items():
            seen[term].add(lint_excerpts.canonical_sense(c, term, sense))
    for term, ss in seen.items():
        if len(ss) > 1:
            E(f"mixed senses of '{term}': {', '.join(sorted(ss))}")
    # ---- keyword-only screen
    tw = [content_words(s.get("teaching", "")) for s in says]
    shared = (tw[0] & tw[1]) | (tw[0] & tw[2]) | (tw[1] & tw[2])
    union = tw[0] | tw[1] | tw[2]
    if union and len(shared) / len(union) < 0.05:
        W("low overlap between the three teaching statements (keyword-only screen): Reviewer to check")
    return f


def lint_all(c: registry.Content, only: set[str] | None = None, release: bool = False) -> tuple[int, int, list[str]]:
    n_err = n_warn = 0
    out = []
    days = [d for d in c.days.values() if d.get("status") != "withdrawn"]
    for d in sorted(days, key=lambda x: x["id"]):
        if only and d["id"] not in only:
            continue
        f = lint_day(d, c)
        n_err += len(f.errors)
        n_warn += len(f.warnings)
        if f.errors or f.warnings:
            out.append(f"{'FAIL' if f.errors else 'warn'}  {d['id']}")
            out += [f"      - {m}" for m in f.errors] + [f"      warning: {m}" for m in f.warnings]
    if only:
        return n_err, n_warn, out
    # ---- across days
    use = Counter(sl["id"] for d in days for sl in d.get("sayings") or [])
    for sid, n in sorted(use.items()):
        if n > 1:
            n_err += 1
            out.append(f"FAIL  saying {sid} is in {n} days (each saying belongs to exactly one day)")
    pub = [d for d in days if d.get("status") == "published"]
    if c.saints and pub:
        three = 0
        for d in pub:
            b = {c.saint(c.author(c.sayings[sl["id"]])).get("tradition_bucket")
                 for sl in d["sayings"] if sl["id"] in c.sayings}
            three += len(b - {None}) >= 3
        if three < len(pub) / 2:
            n_err += 1
            out.append(f"FAIL  only {three} of {len(pub)} days have 3 era buckets (at least 50%)")
    # feast gate
    for fe in c.feasts:
        if fe.get("status") != "verified":
            continue
        did = fe.get("feast_day") or f"feast-{fe['saint']}"
        d = c.days.get(did)
        if not d or d.get("status") != "published":
            if not release:
                n_warn += 1
                out.append(f"warn  feast gate (release): verified feast of '{fe['saint']}' has no published {did} yet")
                continue
            n_err += 1
            out.append(f"FAIL  feast gate: verified feast of '{fe['saint']}' has no published {did} "
                       f"(or record status no-qualifying-set with a reason)")
        elif c.sayings.get(d["sayings"][0]["id"], {}).get("saint") != fe["saint"]:
            n_err += 1
            out.append(f"FAIL  feast gate: {did} does not begin with {fe['saint']}'s saying")
    # Holy Week and Pascha are never withdrawn without a replacement
    for wd in c.withdrawn:
        if wd.get("kind") == "day" and (wd["id"].startswith("holyweek-") or wd["id"] == "pascha") \
                and (wd["id"] not in c.days or c.days[wd["id"]].get("status") != "published"):
            n_err += 1
            out.append(f"FAIL  {wd['id']} was withdrawn and has no published replacement (blocks the release)")
    # theme balance (at most 14% of days per primary theme), Father balance (10% of sayings)
    if len(pub) >= 20:
        for th, n in Counter(d["theme"] for d in pub).items():
            if n > 0.14 * len(pub):
                n_warn += 1
                out.append(f"warn  primary theme '{th}' has {n} of {len(pub)} days (above 14%)")
    return n_err, n_warn, out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*", type=Path)
    ap.add_argument("--release", action="store_true", help="release gates are errors (feast gate)")
    a = ap.parse_args(argv)
    c = registry.Content()
    only = None
    if a.files:
        only = set()
        for p in a.files:
            d = json.load(open(p, encoding="utf-8"))
            c.days[d["id"]] = d
            only.add(d["id"])
    n_err, n_warn, out = lint_all(c, only, a.release)
    print("\n".join(out)) if out else None
    print(f"lint_days: {len([d for d in c.days.values() if not only or d['id'] in only])} days, "
          f"{n_err} error(s), {n_warn} warning(s)")
    return 1 if n_err else 0


if __name__ == "__main__":
    sys.exit(main())
