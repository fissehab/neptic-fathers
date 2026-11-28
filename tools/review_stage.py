"""Blind review stage for curated sayings.

    python tools/review_stage.py prepare <batch>
        Copies work/candidates/<batch>/<id>.json to work/review/<batch>/<id>.json with every
        curator judgement removed (curator scores, curator reasons, curator verdict, curator
        note), so the Reviewer reads each passage blind.

    python tools/review_stage.py merge <batch>
        Reads the Reviewer's verdicts from work/review/<batch>/_verdicts.json:
            {"<id>": {"verdict": "accept"|"reject",
                      "scores": {"standalone": {"score": 4, "why": "..."}, ...},
                      "reason": "...", "code": "..." | null}}
        writes the reviewer half into each candidate file, and promotes to the reviewed pool work/accepted/
        every candidate that both judges accept with every score >= 4 on both sides
        into the reviewed pool work/accepted/. Only the Composer publishes into content/sayings/,
        choosing within the ledger caps, spacing and per-chapter limits.
        Rejected candidates are appended to work/review/<batch>/_rejected_by_reviewer.json
        (locator and reason only; no book text).
"""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CANDIDATES = ROOT / "work" / "candidates"
REVIEW = ROOT / "work" / "review"
SAYINGS = ROOT / "work" / "accepted"  # reviewed pool; the Composer publishes into content/sayings/
CRITERIA = ("standalone", "complete", "edifying", "central", "memorable", "undistorted")


def candidate_files(batch: str) -> list[Path]:
    return sorted(p for p in (CANDIDATES / batch).glob("*.json") if not p.name.startswith("_"))


def blind(record: dict) -> dict:
    out = copy.deepcopy(record)
    for crit in out.get("scores", {}).values():
        crit["curator"] = None
        crit["curator_why"] = None
    review = out.get("review", {})
    review["curator"] = "pending"
    review["reason"] = None
    return out


def prepare(batch: str) -> int:
    dest = REVIEW / batch
    dest.mkdir(parents=True, exist_ok=True)
    files = candidate_files(batch)
    for path in files:
        record = json.loads(path.read_text(encoding="utf-8"))
        (dest / path.name).write_text(json.dumps(blind(record), ensure_ascii=False, indent=2) + "\n",
                                      encoding="utf-8")
    print(f"{len(files)} blind copies in {dest.relative_to(ROOT)}")
    return 0


def locator(record: dict) -> dict:
    return {"id": record["id"], "work": record.get("work"), "ref": record.get("ref"),
            "page": (record.get("excerpt") or {}).get("page")}


def merge(batch: str) -> int:
    verdicts_path = REVIEW / batch / "_verdicts.json"
    verdicts = json.loads(verdicts_path.read_text(encoding="utf-8"))
    SAYINGS.mkdir(parents=True, exist_ok=True)
    promoted, rejected, missing = 0, [], []
    for path in candidate_files(batch):
        record = json.loads(path.read_text(encoding="utf-8"))
        v = verdicts.get(record["id"])
        if v is None:
            missing.append(record["id"])
            continue
        for crit in CRITERIA:
            s = v["scores"][crit]
            record["scores"][crit]["reviewer"] = int(s["score"])
            record["scores"][crit]["reviewer_why"] = s["why"]
        record["review"]["reviewer"] = v["verdict"]
        if v.get("code"):
            record["review"]["code"] = v["code"]
        if v.get("reason"):
            note = record["review"].get("reason") or ""
            record["review"]["reason"] = (note + " | Reviewer: " + v["reason"]).strip(" |")
        path.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        both_accept = record["review"]["curator"] == "accept" and v["verdict"] == "accept"
        all_four = all((record["scores"][c]["curator"] or 0) >= 4 and (record["scores"][c]["reviewer"] or 0) >= 4
                       for c in CRITERIA)
        if both_accept and all_four:
            (SAYINGS / path.name).write_text(path.read_text(encoding="utf-8"), encoding="utf-8")
            promoted += 1
        else:
            rejected.append({**locator(record), "reason": v.get("reason"), "code": v.get("code"),
                             "reviewer_scores": {c: record["scores"][c]["reviewer"] for c in CRITERIA}})
    (REVIEW / batch / "_rejected_by_reviewer.json").write_text(
        json.dumps(rejected, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{batch}: promoted {promoted}, rejected {len(rejected)}, missing verdicts {len(missing)}")
    if missing:
        print("missing:", ", ".join(missing))
        return 1
    return 0


def main(argv: list[str]) -> int:
    if len(argv) != 3 or argv[1] not in ("prepare", "merge"):
        print(__doc__)
        return 2
    return prepare(argv[2]) if argv[1] == "prepare" else merge(argv[2])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
