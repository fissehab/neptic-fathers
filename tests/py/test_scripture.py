import json
from pathlib import Path

import pytest

import psalm_map
import scripture

FIX = json.loads((Path(__file__).resolve().parents[1] / "fixtures" / "refs_cases.json").read_text())


def test_parse_shared_fixture():
    for ref, want in FIX["parse"]:
        assert scripture.parse_ref(ref) == want, ref
    for ref in FIX["invalid"]:
        with pytest.raises(scripture.RefError):
            scripture.parse_ref(ref)


def test_display_shared_fixture():
    for ref, want in FIX["display"]:
        assert scripture.display_ref(ref) == want


def test_vpl_parser_and_italics():
    k = scripture.load_vpl("kjv")
    assert ("MAT", 5, 8) in k
    v = scripture.verses("Ps 50:17", "kjv")
    assert "[" not in v["text"] and v["keys"] == [("PSA", 51, 17)]


def test_ot_brenton_nt_rsv_defaults():
    assert scripture.default_tr("MAT") == "rsv" and scripture.default_tr("ISA") == "brenton"
    assert scripture.verses("Isa 6:3")["tr"] == "brenton"
    assert scripture.verses("Mt 5:8", "kjv")["tr"] == "kjv"
    with pytest.raises(scripture.RefError):
        scripture.verses("Mt 5:999", "kjv")


@pytest.mark.parametrize("lxx,file_v,kjv", [
    ((50, 17), (50, 19), (51, 17)),
    ((33, 14), None, (34, 14)),
    ((22, 1), None, (23, 1)),
    ((9, 21), (9, 22), (10, 1)),
    ((113, 9), None, (115, 1)),
])
def test_psalm_map_anchors(lxx, file_v, kjv):
    if file_v:
        assert scripture.lxx_psalm_to_file(*lxx) == file_v
    assert scripture.lxx_psalm_to_kjv(*lxx) == kjv


def test_psalm_map_pairs_and_totality():
    pm = scripture.psalm_map()["psalms"]
    assert pm["146"]["kjv_psalms"] == [147] and pm["147"]["kjv_psalms"] == [147]
    assert scripture.lxx_psalm_to_kjv(146, 1)[0] == 147 and scripture.lxx_psalm_to_kjv(147, 1)[0] == 147
    assert pm["151"]["kjv_psalms"] == [] and pm["151"]["lxx_to_kjv"] == {}
    bren = scripture.load_vpl("brenton")
    for (b, c, v) in bren:
        if b == "PSA":
            assert str(v) in pm[str(c)]["file_to_kjv"], (c, v)
    assert len(pm) == 151


def test_psalm_map_is_current():
    out, _ = psalm_map.build()
    assert out == scripture.psalm_map()


def test_lettered_brenton_verses_do_not_overwrite_base_verse():
    from tools.scripture import load_vpl
    v = load_vpl("brenton")[("PRO", 4, 27)]
    assert v.startswith("Turn not aside to the right hand nor to the left")
    assert "guide thy steps in peace" in v
