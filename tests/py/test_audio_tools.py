"""Recorded-audio tools (tools/audio_text.py, gen_audio.py, verify_audio.py, the build_site wiring).
Synthetic fixture content only. Needs node; no numpy, Kokoro or Whisper (those run in work/tts/venv)."""
import json
import shutil
import subprocess
from pathlib import Path

import jsonschema
import pytest

import audio_text as at
import build_site
import gen_audio
import verify_audio as va

ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "tests" / "fixtures" / "site_content"
PRON = {"version": 1, "entries": [
    {"term": "Alpha", "kind": "saint", "spoken": "Al-fah", "stress": "AL-fah"},
    {"term": "Septuagint", "kind": "term", "spoken": "Sep-tyoo-a-jint", "stress": "SEP-tyoo-a-jint"}]}


@pytest.fixture(scope="module")
def content():
    c, problems = build_site.compile_content(build_site.load_source(FIX), version="")
    assert not problems
    c["pronunciations"] = PRON
    return c


@pytest.fixture(scope="module")
def units(content):
    return at.units_for(content)


def node_segments(content, target, mode):
    script = """
import { readFileSync } from "node:fs";
import { segments } from "%s/js/core/speechtext.js";
const { content, target, mode } = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(segments(target, mode, { content })));
""" % at.APP.as_posix()
    return json.loads(at.run_node(script, stdin=json.dumps({"content": content, "target": target, "mode": mode})))


# --------------------------------------------------------------------------- text building

def test_one_unit_per_saying_and_two_per_day(content, units):
    kinds = [u["kind"] for u in units]
    assert kinds.count("saying") == len([s for s in content["sayings"] if s.get("use", "main") == "main"])
    assert kinds.count("intro") == kinds.count("notes") == len(content["days"])
    ids = [u["id"] for u in units]
    assert len(ids) == len(set(ids))
    assert "humility-01-intro" in ids and "humility-01-notes" in ids


def test_saying_unit_is_the_single_saying_script(content, units):
    for u in (x for x in units if x["kind"] == "saying"):
        segs = node_segments(content, {"kind": "saying", "id": u["id"]}, "sayings")
        assert [i.get("spoken", i.get("ms")) for i in u["items"]] == \
            [s["spoken"] if s["kind"] == "speech" else s["ms"] for s in segs]
        assert u["items"][1] == {"type": "pause", "ms": 400}     # after the attribution


def test_day_files_say_exactly_the_day_segments(content, units):
    """intro + the three saying files + notes reproduce the full-lesson segments, except the
    ordinal lead ("The first saying. ...") which is not recorded."""
    by = {u["id"]: u for u in units}
    for d in content["days"]:
        segs = [s for s in node_segments(content, {"kind": "day", "id": d["id"]}, "full") if s["kind"] == "speech"]
        intro, notes = by[f"{d['id']}-intro"], by[f"{d['id']}-notes"]
        assert [(i["block"], i["seg"], i["spoken"]) for i in at.speech_items(intro)] == \
            [(s["block"], s["seg"], s["spoken"]) for s in segs if s["block"] == "theme"]
        assert [(i["block"], i["seg"], i["spoken"]) for i in at.speech_items(notes)] == \
            [(s["block"], s["seg"], s["spoken"]) for s in segs if s["block"] in at.NOTE_BLOCKS]
        assert notes["blocks"] == [b for b in at.NOTE_BLOCKS if any(s["block"] == b for s in segs)]
        pauses = [i["ms"] for i in notes["items"] if i["type"] == "pause"]
        assert pauses == [1000] * (len(notes["blocks"]) - 1)
        assert notes["items"][0]["type"] == notes["items"][-1]["type"] == "speech"
        for k, ref in enumerate(d["sayings"]):
            day_part = [s for s in segs if s["block"] == f"s{k + 1}"]
            file_part = at.speech_items(by[ref["id"]])
            assert len(day_part) == len(file_part)                 # same cue count in both playlists
            assert day_part[0]["spoken"].endswith(file_part[0]["spoken"])
            assert [s["spoken"] for s in day_part[1:]] == [i["spoken"] for i in file_part[1:]]


def test_spoken_text_rules(units):
    notes = next(u for u in units if u["id"] == "humility-01-notes")
    text = " ".join(i["spoken"] for i in at.speech_items(notes))
    assert "Psalm fifty, verse seventeen" in text and "50:17" not in text
    assert "For Meditation, written for this app." in text and "For today:" in text
    assert "Sep-tyoo-a-jint" in text                                  # the pronunciation map applies
    plain = " ".join(i["plain"] for i in at.speech_items(notes))
    assert "Septuagint" in plain and "Sep-tyoo-a-jint" not in plain  # the reference text does not
    saying = next(u for u in units if u["id"] == "fx-desert-alpha-001")
    lead = saying["items"][0]["spoken"]
    assert lead.startswith("Abba Al-fah") and "page" not in lead.lower() and not any(c.isdigit() for c in lead)


def test_tts_text_and_clause_pieces():
    assert gen_audio.tts_text("“Go,” he said — ‘now’…") == '"Go," he said — \'now\'...'
    s = "When the fixture walks, it walks slowly, and when it rests, it rests in the quiet of the test room."
    pieces = gen_audio.clause_pieces(s)
    assert " ".join(pieces) == s and len(pieces) >= 2 and all(len(p.split()) >= 6 for p in pieces)
    assert gen_audio.clause_pieces("Short, very short.") == ["Short, very short."]


def test_gaps_follow_the_design(units):
    notes = next(u for u in units if u["id"] == "humility-01-notes")
    items = notes["items"]
    speech_idx = [k for k, i in enumerate(items) if i["type"] == "speech"]
    assert gen_audio.gap_after(items, speech_idx[-1]) == 0.0
    lead_ctx = speech_idx[0]
    assert gen_audio.gap_after(items, lead_ctx) == gen_audio.SENTENCE_GAP
    before_med = next(k for k in speech_idx if items[k + 1]["type"] == "pause")
    assert gen_audio.gap_after(items, before_med) == 1.0
    saying = next(u for u in units if u["kind"] == "saying")
    assert gen_audio.gap_after(saying["items"], 0) == 0.4


# --------------------------------------------------------------------------- naming, hashing, manifest

def test_text_hash(units):
    u = next(x for x in units if x["kind"] == "saying")
    h = at.text_hash(u)
    assert len(h) == 64 and h == at.text_hash(json.loads(json.dumps(u)))
    moved = json.loads(json.dumps(u))
    for i in moved["items"]:
        if i["type"] == "speech":
            i["block"] = "s3"
    assert at.text_hash(moved) == h                          # a saying moved to another position
    changed = json.loads(json.dumps(u))
    changed["items"][-1]["spoken"] += " Again."
    assert at.text_hash(changed) != h
    assert at.text_hash(u, voice="am_michael") != h and at.text_hash(u, speed=1.0) != h
    plain_changed = json.loads(json.dumps(u))
    plain_changed["items"][-1]["plain"] = "different reference"
    assert at.text_hash(plain_changed) == h                  # only what is spoken decides the sound


def test_file_name():
    sha = "3f9a1c2e" + "0" * 56
    assert at.file_name("ward-poemen-021", sha) == "ward-poemen-021.3f9a1c2e.m4a"
    assert at.file_name("humility-07-notes", sha) == "humility-07-notes.3f9a1c2e.m4a"


def fake_entry(u, out_dir: Path, tag: str = "a") -> dict:
    data = f"synthetic audio {u['id']} {tag}".encode()
    import hashlib
    sha = hashlib.sha256(data).hexdigest()
    name = at.file_name(u["id"], sha)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / name).write_bytes(data)
    cues, t = [], 0.0
    for i in at.speech_items(u):
        cues.append({"block": i["block"], "seg": i["seg"], "t": round(t, 3)})
        t += 2.5
    return {"id": u["id"], "kind": u["kind"], "record": u["record"], "file": name, "sha256": sha,
            "bytes": len(data), "duration": round(t + 0.5, 3), "cues": cues, "text_hash": at.text_hash(u),
            "voice": at.VOICE, "chunking": "sentence"}


def test_cue_record_matches_the_frozen_schema(units, tmp_path):
    defs = json.loads((ROOT / "schema" / "_defs.schema.json").read_text())
    schema = {"$defs": defs["$defs"], "$ref": "#/$defs/audio"}
    for u in units:
        rec = at.audio_record(fake_entry(u, tmp_path))
        jsonschema.validate(rec, schema)
        assert rec["src"].startswith("audio/") and rec["src"].endswith(".m4a")
        assert all(set(c) == {"seg", "t"} for c in rec["cues"])


def test_incremental_plan_skips_unchanged(units, tmp_path):
    out = tmp_path / "out"
    manifest = {"files": {}}
    todo, skip = gen_audio.plan(units, manifest, out)
    assert len(todo) == len(units) and not skip
    for u in units:
        gen_audio.store_entry(manifest, fake_entry(u, out), out)
    todo, skip = gen_audio.plan(units, manifest, out)
    assert not todo and len(skip) == len(units)
    assert len(gen_audio.plan(units, manifest, out, force=True)[0]) == len(units)
    changed = json.loads(json.dumps(units))
    changed[0]["items"][-1]["spoken"] += " Changed."
    todo, _ = gen_audio.plan(changed, manifest, out)
    assert [u["id"] for u in todo] == [changed[0]["id"]]
    (out / manifest["files"][units[1]["id"]]["file"]).unlink()
    todo, _ = gen_audio.plan(units, manifest, out)
    assert [u["id"] for u in todo] == [units[1]["id"]]


def test_store_entry_replaces_the_old_file_and_prune(units, tmp_path):
    out = tmp_path / "out"
    manifest = {"files": {}}
    u = units[0]
    e1 = fake_entry(u, out, "one")
    gen_audio.store_entry(manifest, e1, out)
    e2 = fake_entry(u, out, "two")
    gen_audio.store_entry(manifest, e2, out)
    assert not (out / e1["file"]).exists() and (out / e2["file"]).exists()
    gone = fake_entry(units[1], out)
    gen_audio.store_entry(manifest, gone, out)
    (out / "orphan.12345678.m4a").write_bytes(b"x")
    removed = gen_audio.prune(manifest, out, {u["id"]})
    assert units[1]["id"] in removed and "orphan.12345678.m4a" in removed
    assert list(manifest["files"]) == [u["id"]] and not (out / gone["file"]).exists()


def test_manifest_round_trip(tmp_path):
    p = tmp_path / "m.json"
    m = at.load_manifest(p)
    assert m["files"] == {} and m["voice"] == "af_heart" and m["speed"] == 0.92
    m["files"]["x"] = {"file": "x.00000000.m4a"}
    at.save_manifest(m, p)
    assert at.load_manifest(p)["files"]["x"]["file"] == "x.00000000.m4a"


# --------------------------------------------------------------------------- build wiring

def test_attach_audio_only_current_and_verified(content, units, tmp_path):
    out = tmp_path / "out"
    manifest = {"version": 1, "files": {}}
    for u in units:
        manifest["files"][u["id"]] = fake_entry(u, out)
    stale_id = next(u["id"] for u in units if u["kind"] == "saying")
    manifest["files"][stale_id]["text_hash"] = "0" * 64
    unverified_id = "watchfulness-01-notes"
    mpath = tmp_path / "audio_manifest.json"
    at.save_manifest(manifest, mpath)
    results = {k: {"sha256": e["sha256"], "problems": []} for k, e in manifest["files"].items()}
    results[unverified_id]["problems"] = ["WER 9.0% (5 errors in 55 words)"]
    rpath = tmp_path / "verify_results.json"
    rpath.write_text(json.dumps(results))
    c = json.loads(json.dumps(content))
    files, stats = at.attach_audio(c, mpath, out, results_path=rpath)
    assert stats["stale"] == [stale_id] and stats["unverified"] == [unverified_id]
    assert stats["attached"] == len(units) - 2 == len(files)
    say = {s["id"]: s for s in c["sayings"]}
    day = {d["id"]: d for d in c["days"]}
    assert say[stale_id].get("audio") is None
    assert day["watchfulness-01"]["audio"]["notes"] is None and day["watchfulness-01"]["audio"]["intro"]
    assert day["humility-01"]["audio"]["notes"]["src"].startswith("audio/humility-01-notes.")
    assert build_site.check_cues(c, at.APP) == []            # the app's cueMismatch() agrees
    results[unverified_id]["accepted"] = True                # a person listened and accepted it
    rpath.write_text(json.dumps(results))
    c2 = json.loads(json.dumps(content))
    _, stats2 = at.attach_audio(c2, mpath, out, results_path=rpath)
    assert stats2["unverified"] == []


def test_check_cues_catches_a_count_mismatch(content, units, tmp_path):
    c = json.loads(json.dumps(content))
    u = next(x for x in units if x["kind"] == "saying")
    rec = at.audio_record(fake_entry(u, tmp_path))
    rec["cues"] = rec["cues"][:-1]
    next(s for s in c["sayings"] if s["id"] == u["id"])["audio"] = rec
    problems = build_site.check_cues(c, at.APP)
    assert problems and u["id"] in problems[0]


def test_no_manifest_means_no_audio(content, tmp_path):
    c = json.loads(json.dumps(content))
    files, stats = at.attach_audio(c, tmp_path / "none.json", tmp_path)
    assert files == [] and stats["attached"] == 0


# --------------------------------------------------------------------------- verifier logic

def test_norm_words():
    assert va.norm_words("Psalm 50:17, the 21st day; 1,000 honours") == \
        ["psalm", "fifty", "seventeen", "the", "twenty", "first", "day", "one", "thousand", "honors"]
    assert va.norm_words("The heart’s stillness — twenty-one realised") == \
        ["the", "heart", "stilness", "twenty", "one", "realized"]
    assert va.norm_words("St. John") == ["saint", "john"]
    assert va.norm_words("in 1890") == ["in", "eighteen", "ninety"]
    assert va.number_words(1905) == "nineteen oh five" and va.ordinal_words(22) == "twenty-second"


def test_wer_exact_and_errors():
    ref = va.norm_words("The fixture walks slowly to the quiet room")
    assert va.wer_stats(ref, list(ref))["wer"] == 0
    st = va.wer_stats(ref, va.norm_words("The fixture walks to the loud room today"))
    assert (st["sub"], st["del"], st["ins"]) == (1, 1, 1) and st["errors"] == 3
    assert st["wer"] == round(3 / len(ref), 4)
    spans = va.error_spans(ref, va.norm_words("The fixture walks to the loud room today"), st["ops"])
    assert [s["ref"] for s in spans] == [["slowly"], ["quiet"], []]


def test_wer_names_merges_and_archaic_forms():
    names = {"zorbaxes", "abba"}
    ref = va.norm_words("Abba Zorbaxes said thou shalt rest every one today")
    hyp = va.norm_words("Abazorbaxes said thou shall rest everyone today")
    st = va.wer_stats(ref, hyp, names)
    assert st["errors"] == 0, st["ops"]
    st = va.wer_stats(va.norm_words("Abba Zorbaxes"), va.norm_words("Abba Zorbaksis"), names)
    assert st["errors"] == 0 and any(o[0] == "name" for o in st["ops"])
    st = va.wer_stats(va.norm_words("Abba Zorbaxes"), va.norm_words("Abba Kettle"), names)
    assert st["errors"] == 1                                   # a different word is not a name variant
    st = va.wer_stats(va.norm_words("the quiet"), va.norm_words("the quite"), names)
    assert st["errors"] == 1                                   # ordinary words are never matched by sound
    st = va.wer_stats(va.norm_words("immoderate severity"), va.norm_words("a moderate severity"), names)
    assert st["errors"] == 0                                   # one word heard as two that sound the same


def test_phonetic_key():
    assert va.phonetic_key("Poemen") == va.phonetic_key("Pimen")
    assert va.sounds_alike("Hesychios", "Hasikios")
    assert not va.sounds_alike("Macarius", "Antony")


def test_name_words(units):
    names = va.name_words(units, ["Alpha"])
    assert "alpha" in names and "the" not in names


def test_check_cues_and_drift(units):
    u = next(x for x in units if x["id"] == "humility-01-notes")
    n = len(at.speech_items(u))
    good = [{"block": i["block"], "seg": i["seg"], "t": round(k * 2.0, 3)} for k, i in enumerate(at.speech_items(u))]
    assert va.check_cues(good, u, n * 2.0 + 1) == []
    bad = [dict(c) for c in good]
    bad[2]["t"] = bad[1]["t"]
    assert any("increasing" in p for p in va.check_cues(bad, u, n * 2.0 + 1))
    assert any("cues for" in p for p in va.check_cues(good[:-1], u, n * 2.0 + 1))
    assert any("past the end" in p for p in va.check_cues(good, u, 1.0))
    ref = ["a", "b", "c", "d"]
    seg_of = [0, 0, 1, 1]
    ops = va.align(ref, ["a", "b", "c", "d"])
    drift = va.cue_drift(ops, seg_of, [0.0, 0.5, 3.4, 3.8], [{"seg": 0, "t": 0}, {"seg": 0, "t": 2.0}])
    assert drift == [{"seg": 1, "cue": 2.0, "heard": 3.4, "drift": 1.4}]


def test_rate_problems_flags_outliers():
    results = {f"f{k}": {"rate_wps": 2.6, "ref_words": 50, "problems": []} for k in range(9)}
    results["slow"] = {"rate_wps": 1.2, "ref_words": 50, "problems": []}
    va.rate_problems(results)
    assert results["slow"]["problems"] and not results["f0"]["problems"]


def test_suggestions_list_misheard_names(units):
    results = {"x": {"id": "x", "problems": ["WER 10%"], "spans": [{"ref": ["zorbaxes"], "heard": ["sorry", "box"]}]},
               "y": {"id": "y", "problems": [], "spans": [{"ref": ["zorbaxes"], "heard": ["no"]}]}}
    s = va.suggest(results, {}, {"zorbaxes"}, set())
    assert s == [{"term": "zorbaxes", "heard": ["sorry box"], "files": ["x"]}]


def test_report_is_written(units, tmp_path):
    u = units[0]
    results = {u["id"]: {"id": u["id"], "kind": u["kind"], "duration": 9.5, "problems": ["WER 10.0% (3 errors in 30 words)"],
                         "spans": [{"ref": ["quiet"], "heard": ["quite"], "context": "the [quiet] room"}],
                         "names_heard": ["alpha~alfa"], "sha256": "0" * 64}}
    p = tmp_path / "r.md"
    va.write_report(results, {u["id"]: u}, {"still_failing": 1, "model": "small.en", "device": "cpu"},
                    [{"term": "zorbaxes", "heard": ["sorry box"], "files": [u["id"]]}], p)
    text = p.read_text()
    assert "Still failing (1)" in text and u["id"] in text and "zorbaxes" in text and "alfa" in text
    assert at.speech_items(u)[0]["spoken"] in text


def test_makefile_targets():
    out = subprocess.run(["make", "-n", "audio", "verify-audio"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    assert "tools/gen_audio.py" in out and "tools/verify_audio.py" in out


def test_recorded_voice_overrides(content, tmp_path, monkeypatch):
    """tools/tts_overrides.json changes only what Kokoro is given, and the hash of those files."""
    plain_units = {u["id"]: u for u in at.units_for(content)}
    p = tmp_path / "tts_overrides.json"
    p.write_text(json.dumps({"overrides": {"Septuagint": "Septuagint", "synthetic": "sin-thetic"}}))
    monkeypatch.setattr(at, "OVERRIDES", p)
    assert at.load_overrides(content, p) == {"Sep-tyoo-a-jint": "Septuagint", "synthetic": "sin-thetic"}
    assert at.tts_text("the Sep-tyoo-a-jint, synthetic", at.load_overrides(content, p)) == "the Septuagint, sin-thetic"
    units = {u["id"]: u for u in at.units_for(content)}
    notes = units["humility-01-notes"]
    assert any(i["override"] and "Septuagint" in i["tts"] for i in at.speech_items(notes))
    assert all(i["spoken"] == j["spoken"] for i, j in zip(at.speech_items(notes), at.speech_items(plain_units["humility-01-notes"])))
    assert at.text_hash(notes) != at.text_hash(plain_units["humility-01-notes"])
    intro = units["humility-01-intro"]
    assert at.text_hash(intro) == at.text_hash(plain_units["humility-01-intro"])   # untouched files keep their hash


def test_years_for_the_recorded_voice():
    assert at.expand_years("Abba Fixture (1919–2006)") == "Abba Fixture (nineteen nineteen to two thousand six)"
    assert at.expand_years("in 1905, 1800 and 2010") == "in nineteen oh five, eighteen hundred and twenty ten"
    assert at.expand_years("Psalm 118:1150, page 12345") == "Psalm 118:1150, page 12345"
    assert va.norm_words("verses 5-6") == ["verses", "five", "to", "six"]


def test_numerals_spelling_variants_and_long_names():
    assert va.norm_words("Conference III, chapter v") == ["conference", "three", "chapter", "five"]
    assert va.wer_stats(va.norm_words("the conquest of vainglory"), va.norm_words("the conquest of vanglary"))["errors"] == 0
    names = {"zorbaxanikov"}
    st = va.wer_stats(va.norm_words("Saint Zorbaxanikov said"), va.norm_words("Saint Zor back sa nikov said"), names)
    assert st["errors"] == 0, st["ops"]
