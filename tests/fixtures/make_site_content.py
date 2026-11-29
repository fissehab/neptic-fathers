#!/usr/bin/env python3
"""Write tests/fixtures/site_content/: a small synthetic content folder in the source format
(content/sayings/*.json, content/days/*.json and the registries), used to build a real site
for the build tests and the e2e harness before real content exists.

Every saying text here is invented filler that says it is fixture text; the Scripture quotations
are read from vendor/scripture/ (public domain). Run: .venv/bin/python tests/fixtures/make_site_content.py
"""
import json
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = HERE / "site_content"


def verse(fn, key):
    for line in (ROOT / "vendor" / "scripture" / fn).read_text(encoding="utf-8").splitlines():
        if line.startswith(key + " "):
            return line[len(key) + 1:].replace("[", "").replace("]", "").strip()
    raise KeyError(key)


PS = verse("brenton_lxx_vpl.txt", "PSA 50:19")       # traditional LXX Ps 50:17
PS_Q = PS[PS.index("a broken and humbled heart"):].rstrip(".")
MT = verse("kjv_vpl.txt", "MAT 5:8").rstrip(".")

FILL = ("This is synthetic fixture text standing in for a verified saying of the Fathers. It has no source in "
        "any book and exists only so that the build, the pages and the cards can be tested. ")

SAINTS = [
    ("abba-alpha", "Abba Alpha", "Fixture desert father · 4th c.", "egyptian-desert", False),
    ("st-gamma", "St Gamma the Elder", "Fixture Syriac voice · 7th c.", "syriac", False),
    ("st-delta", "St Delta the Hermit", "Fixture Sinai voice · 7th c.", "sinai-palestine", False),
    ("st-epsilon", "St Epsilon the Watchful", "Fixture Byzantine voice · 11th c.", "byzantine-neptic", False),
    ("fr-theta", "Fr Theta", "Fixture Coptic monk · †2006", "modern", True),
    ("st-zeta", "St Zeta the Recluse", "Fixture Russian bishop · †1890", "russian-athonite", False),
]


def saint(i, name, desc, bucket, modern):
    return {"id": i, "kind": "father", "name_line": name, "descriptor": desc, "descriptor_short": desc.split("· ")[-1],
            "attribution_prefix": None, "honorific": None, "aliases": [], "identity_note": None, "possibly_same": None,
            "era": desc.split("· ")[-1], "tradition_bucket": bucket, "modern": modern, "feast_core_allowed": not modern,
            "life": f"{name} is a synthetic figure used only by the build fixtures. This short life stands in for the "
                    "reviewed lives written for the app. It names no real person and quotes no book.",
            "works": []}


WORKS = [
    ("fx-desert", "Fixture Sayings of the Desert", "fx-desert-1975", "copyrighted", "printed", "^fx-desert-[a-z]+-[0-9]{3}$"),
    ("fx-homilies", "Fixture Homilies", "fx-homilies-1984", "copyrighted", "printed", "^fx-hom-[0-9]{3}-[0-9]{2}$"),
    ("fx-ladder", "The Fixture Ladder", "fx-ladder-1959", "copyrighted", "pdf-edition", "^fx-ladder-[0-9]{2}-[0-9]{2}$"),
    ("fx-conferences", "Fixture Conferences", "fx-conferences-1894", "public-domain", "ccel", "^fx-conf-[0-9]{2}-[0-9]{2}$"),
    ("fx-modern", "Fixture Modern Counsels", "fx-modern-2003", "copyrighted", "printed", "^fx-modern-p[0-9]{4}$"),
]


def work(i, title, tr, status, scheme, pat):
    ex = {"fx-desert": "fx-desert-alpha-001", "fx-homilies": "fx-hom-001-01", "fx-ladder": "fx-ladder-01-01",
          "fx-conferences": "fx-conf-01-01", "fx-modern": "fx-modern-p0010"}[i]
    return {"id": i, "book": i, "title": title, "short_title": title, "translation": tr, "status": status, "scheme": scheme,
            "id_pattern": pat, "id_example": ex, "modern": i == "fx-modern", "own_words_rule": i == "fx-modern"}


def translation(w):
    return {"id": w[2], "book": w[0], "title": w[1], "translator": "A. Fixture Translator", "publisher": "Fixture Press",
            "year": "2000", "status": w[3]}


def saying(sid, work_id, saint_id, label, n, page, scheme="printed"):
    tr = next(w[2] for w in WORKS if w[0] == work_id)
    return {
        "id": sid, "status": "published", "use": "main", "saint": saint_id, "speaker": None, "work": work_id,
        "translation": tr,
        "ref": {"kind": "saying", "volume": None, "part": None, "number": n, "paragraph": None, "abba": None, "label": label},
        "excerpt": {"text": f"Fixture saying {sid}. " + FILL, "ocr": False, "ocr_corrections": [],
                    "page": {"printed": page, "printed_end": page, "pdf": page + 10, "scheme": scheme}},
        "source_note": None, "teaching": "A synthetic teaching statement.", "senses": {},
        "roles": ["core", "deepening", "application"], "themes": ["humility"], "subthemes": ["not-judging"],
        "day_themes": ["not-judging"], "review_flag": None, "feast_eligible": False,
        "scores": {k: {"curator": 5, "reviewer": 5, "curator_why": "fixture", "reviewer_why": "fixture"}
                   for k in ("standalone", "complete", "edifying", "central", "memorable", "undistorted")},
        "review": {"curator": "accept", "reviewer": "accept", "reason": "fixture", "lint_override": None, "date": "2026-11-28"},
        "audio": None,
    }


def day(did, theme, title, ids, seasons=()):
    judge = {k: 5 for k in ("same_teaching", "agreement", "progression", "voices", "fit")}
    judge["why"] = {k: "a synthetic reason for the fixture" for k in ("same_teaching", "agreement", "progression", "voices", "fit")}
    para1 = ("Fixture meditation, first paragraph, written for the build tests. It draws a line through the three "
             "synthetic voices and names each of them, as the real meditation will do. The Psalm is quoted from "
             "the Brenton Septuagint: [[s1]]. ") * 2
    para2 = ("Second fixture paragraph. It makes one connection to the Gospel, quoted from the King James Version: "
             "[[s2]]. It closes the meditation and leads to the question below. ") * 2
    return {
        "id": did, "status": "published", "kind": "ordinary", "title": title, "theme": theme, "day_theme": "not-judging",
        "sayings": [{"id": ids[0], "role": "core"}, {"id": ids[1], "role": "deepening"}, {"id": ids[2], "role": "application"}],
        "feast_for": None, "holy_week_position": None, "seasons": list(seasons),
        "context_note": "Fixture context note. " * 8,
        "meditation": {"meanings": {i: "Fixture meaning." for i in ids}, "paragraphs": [para1, para2],
                       "scripture": [{"id": "s1", "ref": "Ps 50:17", "tr": "brenton", "quote": PS_Q, "allusion_keywords": None},
                                     {"id": "s2", "ref": "Mt 5:8", "tr": "kjv", "quote": MT, "allusion_keywords": None}],
                       "fathers": []},
        "question": "Fixture question: where today can you practise this in one small, concrete act?",
        "coherence": {"agreement": "The three synthetic voices agree on a fixture teaching.",
                      "roles": {"core": "c", "deepening": "d", "application": "a"},
                      "no_distortion": "No shared term changes meaning in the fixture.", "curator": judge, "reviewer": judge},
        "review": {"selection": {"curator": "accept", "reviewer": "accept", "reason": "fixture", "date": "2026-11-28"},
                   "theology": {"verdict": "accept", "notes": "fixture", "date": "2026-11-28"}, "priest": "awaiting"},
        "audio": {"intro": None, "notes": None},
    }


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "sayings").mkdir(parents=True)
    (OUT / "days").mkdir()
    sayings = [
        saying("fx-desert-alpha-001", "fx-desert", "abba-alpha", "Abba Alpha 1", 1, 3),
        saying("fx-hom-001-01", "fx-homilies", "st-gamma", "Homily 1", 1, 12),
        saying("fx-ladder-01-01", "fx-ladder", "st-delta", "Step 1", 1, 5, "pdf-edition"),
        saying("fx-conf-01-01", "fx-conferences", "st-epsilon", "Conference 1, ch. 1", 1, 40, "ccel"),
        saying("fx-desert-alpha-009", "fx-desert", "abba-alpha", "Abba Alpha 9", 9, 7),
        saying("fx-modern-p0010", "fx-modern", "fr-theta", "p. 10", None, 10),
        saying("fx-hom-002-01", "fx-homilies", "st-zeta", "Homily 2", 2, 30),
    ]
    withdrawn = saying("fx-hom-003-01", "fx-homilies", "st-gamma", "Homily 3", 3, 44)
    withdrawn["status"] = "withdrawn"
    days = [
        day("humility-01", "humility", "Not Judging Your Brother", ["fx-desert-alpha-001", "fx-hom-001-01", "fx-ladder-01-01"]),
        day("watchfulness-01", "watchfulness", "Guarding the Heart", ["fx-conf-01-01", "fx-desert-alpha-009", "fx-modern-p0010"],
            ["great-lent"]),
    ]
    for s in sayings + [withdrawn]:
        (OUT / "sayings" / f"{s['id']}.json").write_text(json.dumps(s, indent=1, ensure_ascii=False))
    for d in days:
        (OUT / "days" / f"{d['id']}.json").write_text(json.dumps(d, indent=1, ensure_ascii=False))
    reg = {
        "saints": {"saints": [saint(*s) for s in SAINTS]},
        "works": {"works": [work(*w) for w in WORKS]},
        "translations": {"policy": json.loads((ROOT / "content" / "translations.json").read_text())["policy"],
                         "translations": [translation(w) for w in WORKS]},
        "themes": {"themes": [
            {"id": "humility", "level": "primary", "label": "Humility", "synonyms": ["lowliness"], "phrases": ["feeling proud"]},
            {"id": "watchfulness", "level": "primary", "label": "Watchfulness", "synonyms": ["nepsis"], "phrases": ["distracted thoughts"]},
            {"id": "not-judging", "level": "day-theme", "parent": "humility", "label": "Not judging",
             "synonyms": ["condemning"], "phrases": ["judging people"]}]},
        "withdrawn": {"withdrawn": [{"id": "fx-hom-003-01", "kind": "saying", "date": "2026-11-28",
                                     "reason": "fixture withdrawal", "replaced_by": None}]},
        "paths": {"paths": [{"id": "fixture-path", "title": "A Fixture Path", "intro": "A synthetic path introduction.",
                             "days": ["humility-01", "watchfulness-01"], "required": False}]},
        "glossary": {"terms": [{"id": "nepsis", "term": "nepsis", "definition": "Fixture definition.", "pronunciation": "NEP-sis"}]},
        "seasons": {"seasons": [{"id": "great-lent", "label": "Great Lent", "themes": ["watchfulness"]}]},
        "schedule_state": {"snapshots": [{"effective_date": "2026-01-01", "content_hash": "fixture-0000", "G": 0,
                                          "roster": [{"day_id": d["id"], "seasons": d["seasons"], "theme": d["theme"],
                                                      "day_theme": d["day_theme"]} for d in days],
                                          "last_shown": {d["id"]: None for d in days}}]},
        "site_text": {"about": "Fixture about text."},
    }
    for name, data in reg.items():
        (OUT / f"{name}.json").write_text(json.dumps(data, indent=1, ensure_ascii=False))
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
