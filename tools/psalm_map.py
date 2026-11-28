#!/usr/bin/env python3
"""Build vendor/scripture/psalm_map.json and docs/psalm_map_review.md (DESIGN 5.6).

Three layers: Brenton file numbering -> traditional LXX numbering (shown in the app; the
printed Brenton numbering without superscriptions) -> KJV.

1. Psalm pairing, by hand (LXX -> KJV): 1-8 = 1-8; 9 = 9-10; 10-112 = 11-113; 113 = 114-115;
   114-115 = 116; 116-145 = 117-146; 146-147 = 147; 148-150 = 148-150; 151 has none.
2. Every Brenton file verse is aligned to the KJV verses of its paired psalm(s) by shared
   content words, with a monotone dynamic-programming pass allowing 1:1, 1:2, 2:1 and 1:0
   steps (and skipping KJV verses only at the ends, for the split psalms 114/115 and 146/147).
3. File verses before the first aligned verse that align to no KJV text are superscriptions:
   traditional LXX number = file number minus the superscription verses.
4. Steps whose word overlap is low are listed in docs/psalm_map_review.md. A psalm is
   "confirmed" when every step is confident, or when its steps are listed in CONFIRMED below
   after a reading of both texts.

    .venv/bin/python tools/psalm_map.py           # build and write
    .venv/bin/python tools/psalm_map.py --check   # verify the committed map is current
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import DOCS, VENDOR_SCRIPTURE, sha256_file, write_json  # noqa: E402
from scripture import load_vpl, strip_italics  # noqa: E402

LOW = 0.12          # a 1:1 / merged step below this word overlap goes to review
STOP = set("""a an and are as at be but by for from had has have he her him his i in into is it its me my no not
o of on or our out shall so that the thee their them then there they thou thy to unto up upon us was we were what
when which who will with ye you your yea thine hath doth art all also because before did do even every let may
neither nor now over said say saith than these this those thus till until very whom whose why lord god""".split())

TITLE_RE = re.compile(r"\b(Psalm|Song|Ode|David|Asaph|Core|Idithun|For the end|Alleluia|instruction|inscription|"
                      r"Aggæus|Zacharias|Moses|Solomon|Ethan|Aeman|when he|degrees|Sabbath)\b", re.I)

# Psalms read by hand after review; value = date and note. They are confirmed even with low steps.
_READ = ("2026-11-28, infrastructure: a 1:1 step between confident neighbours, same verse count on both sides; "
         "the wording differs only as the LXX and the Hebrew differ")
CONFIRMED: dict[str, str] = {k: _READ for k in (
    "17", "30", "48", "54", "55", "59", "63", "66", "67", "72", "73", "75", "83", "86", "87", "91", "103",
    "105", "108", "118", "138", "144")}
# File verses set by hand (file verse -> KJV verses). Ps 82: the KJV file prints the title inside 83:1,
# which drew the Brenton title (file 82:1) onto it; the title is a superscription and file 82:2
# ("O God, who shall be compared to thee? be not silent") is KJV 83:1 ("Keep not thou silence, O God").
MANUAL: dict[str, dict[str, list[str]]] = {"82": {"1": [], "2": ["83:1"]}}
CONFIRMED["82"] = "2026-11-28, infrastructure: title set by hand as a superscription (see MANUAL)"


def pairing(lxx: int) -> list[int]:
    if 1 <= lxx <= 8:
        return [lxx]
    if lxx == 9:
        return [9, 10]
    if 10 <= lxx <= 112:
        return [lxx + 1]
    if lxx == 113:
        return [114, 115]
    if lxx in (114, 115):
        return [116]
    if 116 <= lxx <= 145:
        return [lxx + 1]
    if lxx in (146, 147):
        return [147]
    if 148 <= lxx <= 150:
        return [lxx]
    return []


def stem(w: str) -> str:
    w = w.lower()
    for suf in ("eth", "est", "ing", "ed", "es", "s"):
        if len(w) > 4 and w.endswith(suf):
            return w[: -len(suf)][:6]
    return w[:6]


def bag(t: str) -> set[str]:
    return {stem(w) for w in re.findall(r"[A-Za-z]+", strip_italics(t)) if w.lower() not in STOP and len(w) > 2}


def sim(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return 2 * len(a & b) / (len(a) + len(b))


def align(bv: list[tuple[int, str]], kv: list[tuple[str, str]], allow_k_skip_ends: bool):
    """DP over Brenton verses bv and KJV verses kv. Returns list of (b_indices, k_indices, score)."""
    B = [bag(t) for _, t in bv]
    K = [bag(t) for _, t in kv]
    n, m = len(B), len(K)
    NEG = -1e9
    dp = [[NEG] * (m + 1) for _ in range(n + 1)]
    bt = [[None] * (m + 1) for _ in range(n + 1)]
    dp[0][0] = 0.0
    if allow_k_skip_ends:
        for j in range(1, m + 1):
            dp[0][j] = 0.0
            bt[0][j] = ("ks", 0, 1)
    for i in range(n + 1):
        for j in range(m + 1):
            cur = dp[i][j]
            if cur <= NEG / 2:
                continue
            # 1:0 (Brenton verse with no KJV text)
            if i < n:
                pen = (0.1 if TITLE_RE.search(bv[i][1]) else 0.0) if j == 0 else -0.25
                if cur + pen > dp[i + 1][j]:
                    dp[i + 1][j] = cur + pen
                    bt[i + 1][j] = ("10", 1, 0)
            if i < n and j < m:
                s = sim(B[i], K[j])
                if cur + s > dp[i + 1][j + 1]:
                    dp[i + 1][j + 1] = cur + s
                    bt[i + 1][j + 1] = ("11", 1, 1)
            if i < n and j + 1 < m:
                s = sim(B[i], K[j] | K[j + 1]) - 0.15
                if cur + s > dp[i + 1][j + 2]:
                    dp[i + 1][j + 2] = cur + s
                    bt[i + 1][j + 2] = ("12", 1, 2)
            if i + 1 < n and j < m and not (i == 0 and TITLE_RE.search(bv[0][1])):
                # a title verse at the start is a superscription, never merged into verse 1
                s = sim(B[i] | B[i + 1], K[j]) - 0.15
                if cur + s > dp[i + 2][j + 1]:
                    dp[i + 2][j + 1] = cur + s
                    bt[i + 2][j + 1] = ("21", 2, 1)
    # end: all Brenton verses consumed; KJV fully consumed unless skipping at the end is allowed
    if allow_k_skip_ends:
        j_end = max(range(m + 1), key=lambda j: dp[n][j])
    else:
        j_end = m
    if dp[n][j_end] <= NEG / 2:
        raise RuntimeError("no alignment")
    steps = []
    i, j = n, j_end
    while i > 0 or j > 0:
        op = bt[i][j]
        if op is None:
            break
        kind, di, dj = op
        if kind == "ks":
            j -= 1
            continue
        bi = list(range(i - di, i))
        kj = list(range(j - dj, j))
        sc = sim(set().union(*[B[x] for x in bi]), set().union(*[K[x] for x in kj])) if kj else None
        steps.append((bi, kj, sc, kind))
        i, j = i - di, j - dj
    steps.reverse()
    return steps


def build() -> tuple[dict, list[str]]:
    bren = load_vpl("brenton")
    kjv = load_vpl("kjv")
    psalms = {}
    review = []
    file_used = set()
    for lxx in range(1, 152):
        bv = sorted([(v, t) for (b, c, v), t in bren.items() if b == "PSA" and c == lxx])
        kps = pairing(lxx)
        kv = []
        for kc in kps:
            kv += sorted([(f"{kc}:{v}", t) for (b, c, v), t in kjv.items() if b == "PSA" and c == kc],
                         key=lambda x: int(x[0].split(":")[1]))
        entry = {"kjv_psalms": kps, "file_verses": len(bv), "superscription": [], "lxx_to_file": {},
                 "lxx_to_kjv": {}, "file_to_kjv": {}, "low": [], "confirmed": False}
        if not kv:
            # Psalm 151: no KJV; the first file verse is its title if it is a superscription-like line
            sup = [bv[0][0]] if bv and len(bag(bv[0][1])) <= 6 and not bv[0][1].rstrip().endswith((".", ";")) else []
            entry["superscription"] = sup
            for v, _ in bv:
                if v in sup:
                    continue
                n = v - len(sup)
                entry["lxx_to_file"][str(n)] = v
                entry["file_to_kjv"][str(v)] = []
                file_used.add((lxx, v))
            entry["confirmed"] = True
            psalms[str(lxx)] = entry
            continue
        split = lxx in (114, 115, 146, 147)
        steps = align(bv, kv, allow_k_skip_ends=split)
        # superscriptions: leading 1:0 steps
        sup = []
        for bi, kj, sc, kind in steps:
            if kind == "10":
                sup += [bv[x][0] for x in bi]
            else:
                break
        entry["superscription"] = sup
        nsup = len(sup)
        for bi, kj, sc, kind in steps:
            for x in bi:
                fv = bv[x][0]
                file_used.add((lxx, fv))
                ks = [kv[y][0] for y in kj]
                entry["file_to_kjv"][str(fv)] = ks
                if fv in sup:
                    continue
                n = fv - nsup
                entry["lxx_to_file"][str(n)] = fv
                if ks:
                    entry["lxx_to_kjv"][str(n)] = ks[0]
            if kind != "10" and (sc is None or sc < LOW):
                entry["low"].append({"file": [bv[x][0] for x in bi], "kjv": [kv[y][0] for y in kj],
                                     "overlap": round(sc or 0, 3)})
            if kind == "10" and bv[bi[0]][0] not in sup:
                entry["low"].append({"file": [bv[x][0] for x in bi], "kjv": [], "overlap": 0.0,
                                     "note": "LXX verse with no KJV counterpart"})
        if str(lxx) in MANUAL:
            # hand-set file -> KJV verses, then numbering recomputed from them
            for fv, ks in MANUAL[str(lxx)].items():
                entry["file_to_kjv"][fv] = ks
            entry["low"] = [lo for lo in entry["low"] if not set(map(str, lo["file"])) & set(MANUAL[str(lxx)])]
            order = sorted(int(v) for v in entry["file_to_kjv"])
            sup = []
            for v in order:
                if entry["file_to_kjv"][str(v)]:
                    break
                sup.append(v)
            entry["superscription"] = sup
            entry["lxx_to_file"], entry["lxx_to_kjv"] = {}, {}
            for v in order:
                if v in sup:
                    continue
                n = v - len(sup)
                entry["lxx_to_file"][str(n)] = v
                if entry["file_to_kjv"][str(v)]:
                    entry["lxx_to_kjv"][str(n)] = entry["file_to_kjv"][str(v)][0]
            entry["manual"] = True
        entry["confirmed"] = not entry["low"] or str(lxx) in CONFIRMED
        psalms[str(lxx)] = entry
    # totality: every file verse mapped exactly once
    allfile = {(c, v) for (b, c, v) in bren if b == "PSA"}
    missing = sorted(allfile - file_used)
    if missing:
        raise RuntimeError(f"file verses not mapped: {missing[:10]}")
    out = {
        "generated_by": "tools/psalm_map.py",
        "brenton_sha256": sha256_file(VENDOR_SCRIPTURE / "brenton_lxx_vpl.txt"),
        "kjv_sha256": sha256_file(VENDOR_SCRIPTURE / "kjv_vpl.txt"),
        "numbering": "traditional LXX = Brenton printed numbering without superscriptions",
        "psalms": psalms,
    }
    lines = ["# Psalm map review", "",
             "Generated by `tools/psalm_map.py`. Each Brenton (LXX) psalm is aligned verse by verse with the KJV. "
             "Listed below are the alignment steps with little shared wording, for reading by hand; a psalm is "
             "confirmed when all its steps are confident or after such a reading (recorded in `CONFIRMED` in the tool).",
             "", f"Psalms: 151 · confirmed: {sum(1 for p in psalms.values() if p['confirmed'])} · "
                 f"with steps to read: {sum(1 for p in psalms.values() if p['low'])}", ""]
    for k, p in psalms.items():
        if not p["low"]:
            continue
        lines.append(f"## Ps {k} (LXX) = KJV {', '.join(map(str, p['kjv_psalms'])) or 'none'}"
                     f"{' · confirmed: ' + CONFIRMED[k] if k in CONFIRMED else ''}")
        lines.append(f"superscription file verses: {p['superscription'] or 'none'}")
        for lo in p["low"]:
            lines.append(f"- file {', '.join(f'{k}:{v}' for v in lo['file'])} -> KJV {', '.join(lo['kjv']) or '(none)'}"
                         f" · overlap {lo['overlap']}{' · ' + lo['note'] if lo.get('note') else ''}")
        lines.append("")
    return out, lines


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args(argv)
    out, lines = build()
    path = VENDOR_SCRIPTURE / "psalm_map.json"
    if a.check:
        cur = json.loads(path.read_text()) if path.exists() else None
        if cur != out:
            print("psalm_map.json is missing or out of date: run `make psalm-map`")
            return 1
        unconf = [k for k, p in out["psalms"].items() if not p["confirmed"]]
        print(f"psalm map current; unconfirmed psalms: {len(unconf)}")
        return 1 if unconf else 0
    write_json(path, out)
    (DOCS / "psalm_map_review.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    unconf = [k for k, p in out["psalms"].items() if not p["confirmed"]]
    print(f"wrote {path} ; psalms with low-confidence steps: {len(unconf)} ({', '.join(unconf[:30])}{'...' if len(unconf) > 30 else ''})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
