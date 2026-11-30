"""Five-saying days (DESIGN Addendum H, work/bulk/FIVE_SPEC.md): schema, day lint, ledger, reports and
the pre-rendered share page, on synthetic content. Three-saying days keep their rules (test_lints.py)."""
import copy
import json
from pathlib import Path

import pytest

import day_rules
import lint_days
import og_images as og
import quote_ledger
import reports
import validate
from test_lints import SAINTS, W, content, s

ROOT = Path(__file__).resolve().parents[2]
ROLES5 = ["core", "deepening", "illumination", "application", "encouragement"]
IDS5 = ["ward-a-001", "isaac-hom-001-01", "climacus-ladder-01-01", "cassian-conf-01-01", "hesychios-watch-001"]
EXTRA_SAINTS = [
    {"id": "abba-d", "kind": "father", "name_line": "Abba D", "descriptor": "test", "tradition_bucket": "sinai",
     "modern": False, "feast_core_allowed": True},
    {"id": "abba-e", "kind": "father", "name_line": "Abba E", "descriptor": "test", "tradition_bucket": "latin-west",
     "modern": False, "feast_core_allowed": True},
    {"id": "elder-m", "kind": "father", "name_line": "Elder M", "descriptor": "test", "tradition_bucket": "modern",
     "modern": True, "feast_core_allowed": False},
]
SAINTS5 = {"saints": SAINTS["saints"] + EXTRA_SAINTS}


def five_sayings():
    works = ["ward", "isaac", "ladder", "cassian", "philokalia"]
    saints = ["abba-a", "abba-b", "abba-d", "abba-e", "abba-c"]
    teach = ["lamp watch heart", "lamp watch silence", "watch heart story", "watch heart practice", "lamp heart hope"]
    return [s(i, w, W(60, "teach"), saint=a, teaching=t, roles=(r,))
            for i, w, a, t, r in zip(IDS5, works, saints, teach, ROLES5)]


def five_day(**over):
    d = {
        "id": "humility-01", "status": "published", "kind": "ordinary", "title": "Synthetic Five", "theme": "humility",
        "day_theme": "not-judging",
        "sayings": [{"id": i, "role": r} for i, r in zip(IDS5, ROLES5)],
        "feast_for": None, "holy_week_position": None, "seasons": [],
        "context_note": W(100, "context"),
        "meditation": {"meanings": {i: "m" for i in IDS5},
                       "paragraphs": [W(110, "med"), W(110, "med"), W(100, "med")], "scripture": [], "fathers": []},
        "question": W(14, "ask") + "?",
        "coherence": {"agreement": "The five agree on a synthetic teaching about the lamp.",
                      "roles": {r: r[0] for r in ROLES5},
                      "no_distortion": "No shared term changes meaning here at all.",
                      "curator": {k: 5 for k in lint_days.JUDGE_KEYS} | {"why": {k: "a reason that is long enough" for k in lint_days.JUDGE_KEYS}},
                      "reviewer": {k: 4 for k in lint_days.JUDGE_KEYS} | {"why": {k: "a reason that is long enough" for k in lint_days.JUDGE_KEYS}}},
        "review": {"selection": {"curator": "accept", "reviewer": "accept"}, "priest": "awaiting"},
        "audio": {"intro": None, "notes": None},
    }
    d.update(over)
    return d


def c5(tmp_path, ss=None, d=None, **extra):
    extra.setdefault("saints", SAINTS5)
    return content(tmp_path, sayings=five_sayings() if ss is None else ss, days=[d or five_day()], **extra)


def errs(c, did="humility-01"):
    return lint_days.lint_day(c.days[did], c).errors


# --------------------------------------------------------------------------- limits in one place

def test_day_rules_formats():
    assert day_rules.day_format(3)["saying_words"] == (90, 210)
    f5 = day_rules.day_format(5)
    assert f5["roles"] == tuple(ROLES5)
    assert f5["saying_words"] == (150, 450) and f5["day_words"] == (650, 1000)
    assert f5["context_words"] == (80, 170) and f5["meditation_words"] == (260, 420)
    assert f5["meditation_paragraphs"] == (2, 3) and f5["own_words_ratio"] == 1.0
    assert day_rules.role_label("application", 3) == ("III", "In practice")
    assert day_rules.role_label("application", 5) == ("IV", "In practice")
    assert day_rules.role_label("encouragement", 5) == ("V", "Take heart")
    assert day_rules.role_label("illumination", 5) == ("III", "Further light")


def test_app_roles_match_python():
    """app/js/core/roles.js and tools/day_rules.py name the same roles, labels and orders."""
    import subprocess
    script = ('import * as r from %s; console.log(JSON.stringify({t: r.ROLE_TEXT, o: r.ROLE_ORDERS}))'
              % json.dumps((ROOT / "app" / "js" / "core" / "roles.js").as_uri()))
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True,
                                    check=True).stdout)
    assert {k: (v["label"], v["spoken"]) for k, v in out["t"].items()} == day_rules.ROLE_TEXT
    assert {int(k): tuple(v) for k, v in out["o"].items()} == day_rules.ROLE_ORDERS


# --------------------------------------------------------------------------- schema

def test_schema_accepts_three_and_five_not_four():
    p = Path("content/days/humility-01.json")
    assert validate.errors_for(p, five_day()) == []
    four = five_day(sayings=five_day()["sayings"][:4])
    assert validate.errors_for(p, four)
    wrong = five_day()
    wrong["sayings"][2]["role"], wrong["sayings"][3]["role"] = "application", "illumination"
    assert validate.errors_for(p, wrong)
    mixed = five_day()
    mixed["coherence"]["roles"] = {"core": "c", "deepening": "d", "application": "a", "illumination": "i"}
    assert validate.errors_for(p, mixed)


# --------------------------------------------------------------------------- lint: pass and fail

def test_good_five_day_passes(tmp_path):
    c = c5(tmp_path)
    f = lint_days.lint_day(c.days["humility-01"], c)
    assert f.errors == [], f.errors
    assert not any("low overlap" in w for w in f.warnings)


def test_five_day_slots_and_roles(tmp_path):
    d = five_day()
    d["sayings"][2]["role"], d["sayings"][3]["role"] = "application", "illumination"
    assert any("exactly 5 slots" in e for e in errs(c5(tmp_path, d=d)))
    d = five_day(sayings=five_day()["sayings"][:4])
    assert any("exactly 5 slots" in e for e in errs(c5(tmp_path, d=d)))
    d = five_day()
    d["coherence"]["roles"] = {"core": "c", "deepening": "d", "application": "a"}
    assert any("coherence.roles" in e for e in errs(c5(tmp_path, d=d)))
    ss = five_sayings()
    ss[2]["roles"] = ["application"]
    assert any("not marked fit for the role 'illumination'" in e for e in errs(c5(tmp_path, ss=ss)))


def test_five_day_fathers(tmp_path):
    ss = five_sayings()
    ss[4]["saint"] = "abba-a"          # four distinct, not adjacent: allowed
    assert errs(c5(tmp_path, ss=ss)) == []
    ss = five_sayings()
    ss[2]["saint"] = "abba-b"          # slots 2 and 3: adjacent
    e = errs(c5(tmp_path, ss=ss))
    assert any("adjacent slots 2 and 3" in x for x in e)
    ss = five_sayings()
    ss[3]["saint"], ss[4]["saint"] = "abba-a", "abba-b"   # three distinct
    assert any("at least 4 different Fathers" in x for x in errs(c5(tmp_path, ss=ss)))


def test_five_day_books_modern_buckets(tmp_path):
    ss = five_sayings()
    for x in ss[1:]:
        x["work"], x["translation"] = "philokalia", ss[4]["translation"]
    assert any("at most 3 Philokalia" in e for e in errs(c5(tmp_path, ss=ss)))
    ss = five_sayings()
    ss[1]["saint"], ss[3]["saint"] = "shenouda-iii", "elder-m"   # two modern, not the core: allowed
    ss[1]["work"], ss[1]["translation"] = "shen_rep", s("x", "shen_rep", "x")["translation"]
    assert not any("modern" in e for e in errs(c5(tmp_path, ss=ss)))
    ss[2]["saint"] = "matthew-poor"
    e = errs(c5(tmp_path, ss=ss))
    assert any("at most 2 20th-century" in x for x in e) and any("Shenouda" in x for x in e)
    ss = five_sayings()
    ss[0]["saint"] = "elder-m"
    assert any("never the core" in e for e in errs(c5(tmp_path, ss=ss)))
    saints = copy.deepcopy(SAINTS5)
    for x in saints["saints"]:
        if x["id"] in ("abba-d", "abba-e", "abba-c"):
            x["tradition_bucket"] = "syriac"
    assert any("at least 3 different era buckets" in e for e in errs(c5(tmp_path, saints=saints)))
    ss = five_sayings()
    ss[2]["work"], ss[2]["translation"] = "unseen_warfare", s("x", "unseen_warfare", "x")["translation"]
    ss[3]["work"], ss[3]["translation"] = "arena", s("x", "arena", "x")["translation"]
    assert any("Unseen Warfare and The Arena" in e for e in errs(c5(tmp_path, ss=ss)))


def test_five_day_words(tmp_path):
    d = five_day(meditation=dict(five_day()["meditation"], paragraphs=[W(320, "med")]))
    assert any("meditation has 2-3 paragraphs" in e for e in errs(c5(tmp_path, d=d)))
    d = five_day(context_note=W(60, "context"))
    assert any("context note has 60 words (80-170)" in e for e in errs(c5(tmp_path, d=d)))
    ss = [s(x["id"], x["work"], W(20, "teach"), saint=x["saint"], teaching=x["teaching"], roles=tuple(x["roles"]))
          for x in five_sayings()]
    e = errs(c5(tmp_path, ss=ss))
    assert any("the five sayings have 100 words (150-450)" in x for x in e)
    assert any("the day has" in x and "(650-1000)" in x for x in e)


def test_three_day_rules_unchanged(tmp_path):
    """A three-saying day with two modern authors still fails (the five-saying allowance is not applied)."""
    from test_lints import day_sayings, good_day
    ss = day_sayings()
    ss[1]["saint"], ss[2]["saint"] = "shenouda-iii", "elder-m"
    c = content(tmp_path, sayings=ss, days=[good_day()], saints=SAINTS5)
    assert any("at most one 20th-century" in e for e in lint_days.lint_day(c.days["humility-01"], c).errors)


# --------------------------------------------------------------------------- ledger

def _ver(ss, book_words=50):
    return {x["id"]: {"id": x["id"], "book": "x", "w_start": i * 100, "w_end": i * 100 + book_words}
            for i, x in enumerate(ss)}


def test_ledger_five_day_own_words_ratio(tmp_path):
    ss = five_sayings()
    d = five_day(context_note=W(80, "c"), meditation=dict(five_day()["meditation"], paragraphs=[W(130, "m"), W(130, "m")]),
                 question=W(10, "q") + "?")
    led = quote_ledger.build(c5(tmp_path, ss=ss, d=d, verification={"entries": _ver(ss)}))
    # 350 own words, 300 quoted (only some copyrighted): >= 1.0 x passes where 1.5 x would not
    assert not any("own words" in e for e in led["errors"]), led["errors"]
    assert not any("sayings 300 words" in e for e in led["errors"])


def test_ledger_book_caps_switch_with_five_saying_days(tmp_path):
    ss = [s(f"isaac-hom-00{i + 1}-01", "isaac", W(50), saint="abba-b") for i in range(4)]
    ver = {x["id"]: {"id": x["id"], "book": "isaac", "w_start": i * 2000, "w_end": i * 2000 + 50} for i, x in enumerate(ss)}
    stats = {"books": {"isaac": {"words_body": 5000, "words_total": 6000, "pages": 10}}}
    # three-saying release: 200 / 5000 = 4% fails above 2%
    c = content(tmp_path, sayings=ss, verification={"entries": ver}, book_stats=stats)
    led = quote_ledger.build(c)
    assert any("isaac: 4.00% of body words quoted (fails above 2.0%)" in e for e in led["errors"])
    assert led["book_percent"] == {"warn": 1.5, "fail": 2.0}
    # once a five-saying day exists, the per-book caps of policy.five_sayings apply: 4% passes (warn at 6%)
    c = content(tmp_path / "five", sayings=ss + five_sayings(), days=[five_day()], saints=SAINTS5,
                verification={"entries": ver | {x["id"]: {"id": x["id"], "book": "x", "w_start": 0, "w_end": 1}
                                                for x in five_sayings()}}, book_stats=stats)
    led = quote_ledger.build(c)
    assert led["book_percent"] == {"warn": 6.0, "fail": 10.0}
    assert not any("isaac:" in e and "body words" in e for e in led["errors"]), led["errors"]
    assert "warn at 6.0% and fail above 10.0%" in quote_ledger.render_report(led)


def test_translations_policy_has_five_saying_caps():
    pol = json.loads((ROOT / "content" / "translations.json").read_text())["policy"]
    assert pol["five_sayings"]["book_percent"] == {"warn": 6.0, "fail": 10.0}
    assert pol["five_sayings"]["father_share_percent"] == 12


# --------------------------------------------------------------------------- reports and share page

def test_reports_role_headings():
    assert reports.role_heading("application", 3) == "III · In practice"
    assert reports.role_heading("application", 5) == "IV · In practice"
    assert reports.role_heading("encouragement", 5) == "V · Take heart"


@pytest.fixture()
def reg5():
    fx = json.loads((ROOT / "tests" / "fixtures" / "sharing_fixture.json").read_text(encoding="utf-8"))
    day = copy.deepcopy(fx["days"][0])
    base = [x for x in fx["sayings"] if x["id"] in {r["id"] for r in day["sayings"]}]
    extra = []
    for i, src in enumerate(base[:2]):
        rec = copy.deepcopy(src)
        rec["id"] = f"{src['id']}-five{i}"
        rec["day"] = day["id"]
        extra.append(rec)
    ids = [r["id"] for r in day["sayings"]] + [x["id"] for x in extra]
    order = [ids[0], ids[1], ids[3], ids[2], ids[4]]
    day["sayings"] = [{"id": i, "role": r} for i, r in zip(order, ROLES5)]
    fx["sayings"] += extra
    fx["days"] = [day] + fx["days"][1:]
    return og.Registries(fx), day


def test_share_page_five_voices(reg5):
    reg, day = reg5
    html = og.day_content(day, reg)
    assert "Five voices: " in html and 'aria-label="The five sayings"' in html
    for n, label in (("I", "The teaching"), ("II", "Going deeper"), ("III", "Further light"), ("IV", "In practice"),
                     ("V", "Take heart")):
        assert f'<span aria-hidden="true">{n} · </span>{label}' in html
    assert "Saying 5 of 5" in html
    one = reg.sayings[day["sayings"][3]["id"]]
    page = og.saying_content(one, reg)
    assert "One of five voices on" in page
    assert page.count('href="s/') == 4
