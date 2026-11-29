"""The RSV (New Testament, Addendum D): the Bible Gateway paste parser, lookup, verification against the
local copy, and the CI hash manifest. Synthetic text only (the RSV is copyrighted); one real-verse check
runs only where the owner's local RSV exists and takes its expected words from content/days."""
import json

import pytest

import leak_guard
import scripture
import verify_scripture

PASTE = """Matthew 5:8 
Revised Standard Version
8 Zephyr quill amber lantern drifts over the harbour.

Romans 8:1-2 
Revised Standard Version
A Section Heading
8 Velvet orchard[a] pebble sings softly beside the river; 2 copper meadow whistles a tune at dawn.

Romans 8:1 Other ancient authorities read 2 orchards
Revised Standard Version (RSV)
Revised Standard Version of the Bible, copyright © 1946, 1952, and 1971 the Division. All rights reserved.

Luke 1:46-47 
Revised Standard Version
46 And a lantern said,

“My pebble hums in the dusk,
    47 and my orchard rejoices(A) in the meadow.”

Galatians 6:1 


1 John 4:19 
Revised Standard Version
19 Quill and amber, quill and amber.
"""


@pytest.fixture
def synth_rsv(tmp_path, monkeypatch):
    src = tmp_path / "paste.txt"
    src.write_text(PASTE, encoding="utf-8")
    dest = tmp_path / "rsv_nt.json"
    monkeypatch.setenv("NF_RSV", str(dest))
    n, problems = scripture.ingest_rsv(src, dest)
    yield dest, n, problems
    scripture.load_rsv.cache_clear()
    scripture.load_vpl.cache_clear()


def test_parser_strips_numbers_markers_headings_footnotes(synth_rsv):
    dest, n, problems = synth_rsv
    data = json.loads(dest.read_text(encoding="utf-8"))
    v = data["verses"]
    assert v["MAT"]["5"]["8"] == "Zephyr quill amber lantern drifts over the harbour."
    # verse 1 is printed with the chapter number; [a] dropped; the heading and the footnote are not text
    assert v["ROM"]["8"]["1"] == "Velvet orchard pebble sings softly beside the river;"
    assert v["ROM"]["8"]["2"] == "copper meadow whistles a tune at dawn."
    # poetry lines join; a cross-reference marker (A) is dropped
    assert v["LUK"]["1"]["46"] == "And a lantern said, “My pebble hums in the dusk,"
    assert v["LUK"]["1"]["47"] == "and my orchard rejoices in the meadow.”"
    assert v["1JO"]["4"]["19"] == "Quill and amber, quill and amber."
    assert n == 6 and data["verse_count"] == 6
    assert problems == ["Galatians 6:1: no verse text"]


def test_lookup_defaults_to_rsv_for_nt(synth_rsv):
    r = scripture.verses("Mt 5:8")
    assert r["tr"] == "rsv" and r["text"].startswith("Zephyr")
    assert scripture.verses("Rom 8:1-2")["text"] == "Velvet orchard pebble sings softly beside the river; copper meadow whistles a tune at dawn."
    assert scripture.verses("1 Jn 4:19", "rsv")["keys"] == [("1JO", 4, 19)]   # existing abbreviations work
    assert scripture.verses("Isa 6:3")["tr"] == "brenton"
    with pytest.raises(scripture.RefError, match="not in the local RSV"):
        scripture.verses("Mt 17:21")
    with pytest.raises(scripture.RefError, match="New Testament only"):
        scripture.verses("Isa 6:3", "rsv")


def test_cli_lookup_and_verify(synth_rsv, capsys):
    assert scripture.main(["lookup", "Matt 5:8", "--tr", "rsv"]) == 0
    assert "[RSV; record \"tr\": \"rsv\"]" in capsys.readouterr().out
    assert scripture.main(["verify", "Mt 5:8", "Zephyr quill amber lantern"]) == 0
    assert scripture.main(["verify", "Mt 5:8", "quill lantern amber"]) == 1


def test_verify_entries_against_local_rsv(synth_rsv):
    ok = {"id": "s1", "ref": "Mt 5:8", "tr": "rsv", "quote": "quill amber lantern drifts over the harbour"}
    assert verify_scripture.check_entry(ok) == []
    assert verify_scripture.check_entry(dict(ok, quote="Quill amber lantern")) == []     # capitalised start allowed
    assert verify_scripture.check_entry(dict(ok, quote="amber quill"))
    assert verify_scripture.check_entry(dict(ok, tr="kjv"))                             # NT must be RSV
    allus = {"id": "s2", "ref": "Rom 8:1-2", "tr": "rsv", "allusion_keywords": ["copper meadow"]}
    assert verify_scripture.check_entry(allus) == []
    assert verify_scripture.check_entry(dict(allus, allusion_keywords=["silver"]))
    assert verify_scripture.check_entry({"id": "s3", "ref": "Mt 17:21", "tr": "rsv", "quote": "x"})


def test_manifest_round_trip_without_local_rsv(synth_rsv, monkeypatch, tmp_path):
    ok = {"id": "s1", "ref": "Mt 5:8", "tr": "rsv", "quote": "quill amber lantern drifts over the harbour"}
    allus = {"id": "s2", "ref": "Rom 8:1-2", "tr": "rsv", "allusion_keywords": ["copper meadow"]}
    bad = dict(ok, quote="amber quill")
    man = verify_scripture.build_manifest([ok, allus, bad])
    text = json.dumps(man)
    assert "lantern" not in text and "meadow" not in text                     # hashes only, never text
    assert set(man["entries"]) == {"Mt 5:8", "Rom 8:1-2"}
    assert man["entries"]["Rom 8:1-2"]["verses"] == ["ROM 8:1", "ROM 8:2"]
    # CI: no local RSV; the manifest decides
    monkeypatch.setenv("NF_RSV", str(tmp_path / "absent.json"))
    assert not scripture.rsv_available()
    assert verify_scripture.check_entry(ok, man) == []
    assert verify_scripture.check_entry(allus, man) == []
    assert verify_scripture.check_entry(bad, man)                              # never verified
    assert verify_scripture.check_entry(dict(ok, quote="quill amber lantern drifts"), man)  # changed since
    assert verify_scripture.check_entry(dict(ok, ref="Mt 5:9"), man)
    assert verify_scripture.rsv_verse_count([ok, allus], man) == 3


def test_leak_guard_flags_rsv_beyond_the_quotations(synth_rsv, monkeypatch, tmp_path):
    days = tmp_path / "content" / "days"
    days.mkdir(parents=True)
    long_q = "Velvet orchard pebble sings softly beside the river; copper meadow whistles a tune at dawn."
    (days / "x-01.json").write_text(json.dumps({"id": "x-01", "meditation": {"scripture": [
        {"id": "s1", "ref": "Rom 8:1-2", "tr": "rsv", "quote": long_q}]}}), encoding="utf-8")
    monkeypatch.setenv("NF_CONTENT", str(tmp_path / "content"))
    runs = leak_guard.rsv_words()
    assert any(len(r) >= 12 for r in runs)
    allowed = set()
    for q in leak_guard.rsv_quotes():
        allowed.update(h for h, _ in leak_guard.shingles(leak_guard.word_list(q)))
    book = {h for r in runs for h, _ in leak_guard.shingles(r)}
    quoted = {h for h, _ in leak_guard.shingles(leak_guard.word_list(long_q))}
    assert quoted and quoted <= book and quoted <= allowed
    # the Luke passage is not quoted anywhere: its shingles are RSV and not allowed
    luke = leak_guard.word_list(scripture.verses("Lk 1:46-47")["text"])
    assert any(h in book and h not in allowed for h, _ in leak_guard.shingles(luke))


def test_real_rsv_verse_matches_content():
    """Where the owner's RSV is ingested, a quoted verse from content/days matches it word for word."""
    if not scripture.rsv_available():
        pytest.skip("the local RSV (work/scripture/rsv_nt.json) is absent (CI)")
    import registry
    from common import CONTENT
    c = registry.Content(CONTENT)        # the real content, whatever NF_CONTENT another test left set
    entries = [sc for d in c.days.values() for sc in (d.get("meditation") or {}).get("scripture") or []
               if sc.get("tr") == "rsv" and sc.get("quote")]
    assert entries
    sc = next((e for e in entries if e["ref"] in ("1 Cor 13:4", "Mt 5:8")), entries[0])
    assert scripture.quote_matches(sc["quote"], scripture.verses(sc["ref"])["text"])
    assert scripture.verses(sc["ref"])["tr"] == "rsv"
