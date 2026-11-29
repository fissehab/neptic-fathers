#!/usr/bin/env python3
"""Release snapshots in content/schedule_state.json (DESIGN 4.7, 5.10). CI-safe.

The snapshot comes from buildSnapshot() in app/js/core/schedule.js (run in node), so the
build, the page and the service worker share one scheduler. Each roster entry stores
{day_id, seasons, theme, day_theme}: everything the selection reads, so dates before a
release replay exactly as readers saw them.

A new snapshot is needed when the published ordinary roster changes (a day added, withdrawn,
re-tagged or re-themed). Text-only edits (typos, notes) change nothing in the schedule and
need no snapshot. The file is append-only once the app has launched:

    .venv/bin/python tools/schedule_snapshot.py            # append, effective today (UTC) + 2 days
    .venv/bin/python tools/schedule_snapshot.py --date 2027-03-01 --dry-run
    .venv/bin/python tools/schedule_snapshot.py --check    # gate: fail if a snapshot is due or a day vanished
    .venv/bin/python tools/schedule_snapshot.py --rebase   # regenerate the single base snapshot in place

Base snapshot. The first snapshot is effective 2026-01-01 with every day null. While it is
the only snapshot, it can be regenerated in place:
  * automatically, when it is in the legacy format written before rosters stored day_theme;
  * explicitly with --rebase (make snapshot REBASE=1). This rewrites the replay from
    2026-01-01, so dates already shown may change for readers who have not pinned them; use
    it only before the first post-launch release. It is refused once a second snapshot exists.

--check fails when
  * the newest snapshot's roster differs from the current published ordinary roster, or
  * a day named in any snapshot (roster or last_shown) is no longer a published day and has
    no record in content/withdrawn.json (a day must be withdrawn, never deleted), or
  * a day file has status "withdrawn" without a withdrawn.json record.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import APP, content_dir, read_json, write_json  # noqa: E402
import build_site  # noqa: E402

SCHEDULE_START = "2026-01-01"


def current_roster(src: dict) -> list[dict]:
    """The published ordinary roster, as buildSnapshot() stores it (sorted by day_id)."""
    withdrawn = {w["id"] for w in src["withdrawn"]}
    out = [{"day_id": d["id"], "seasons": list(d.get("seasons") or []), "theme": d.get("theme"),
            "day_theme": d.get("day_theme")}
           for d in src["days"]
           if d.get("kind") == "ordinary" and d.get("status") == "published" and d["id"] not in withdrawn]
    return sorted(out, key=lambda r: r["day_id"])


def norm_roster(roster: list[dict]) -> list[tuple]:
    return sorted((r["day_id"], tuple(r.get("seasons") or []), r.get("theme"), r.get("day_theme", "<missing>"))
                  for r in roster)


def roster_diff(old: list[dict], new: list[dict]) -> list[str]:
    a = {r["day_id"]: r for r in old}
    b = {r["day_id"]: r for r in new}
    out = [f"added: {i}" for i in sorted(b.keys() - a.keys())]
    out += [f"removed: {i}" for i in sorted(a.keys() - b.keys())]
    for i in sorted(a.keys() & b.keys()):
        for k in ("seasons", "theme", "day_theme"):
            va, vb = a[i].get(k, "<missing>"), b[i].get(k, "<missing>")
            if k == "seasons":
                va, vb = list(va or []), list(vb or [])
            if va != vb:
                out.append(f"changed: {i} {k} {va!r} -> {vb!r}")
    return out


def is_legacy_base(state: dict) -> bool:
    snaps = state.get("snapshots") or []
    return (len(snaps) == 1 and snaps[0].get("effective_date") == SCHEDULE_START
            and any("day_theme" not in r for r in snaps[0].get("roster") or []))


def check(src: dict, state: dict) -> list[str]:
    problems = []
    snaps = state.get("snapshots") or []
    published = {d["id"] for d in src["days"] if d.get("status") == "published"}
    recorded = {w["id"] for w in src["withdrawn"]}
    for d in src["days"]:
        if d.get("status") == "withdrawn" and d["id"] not in recorded:
            problems.append(f"day {d['id']} has status 'withdrawn' but no record in withdrawn.json")
    named = set()
    for s in snaps:
        named |= {r["day_id"] for r in s.get("roster") or []}
        named |= set((s.get("last_shown") or {}).keys())
    for i in sorted(named - published - recorded):
        problems.append(f"day {i} is in the schedule history but is no longer published and has no "
                        f"withdrawn.json record (withdraw days, never delete them)")
    if not snaps:
        problems.append("schedule_state.json has no snapshot: run 'make snapshot'")
        return problems
    newest = snaps[-1]
    cur = current_roster(src)
    if is_legacy_base(state):
        problems.append("the base snapshot predates day_theme in rosters: run 'make snapshot' to regenerate it")
    elif norm_roster(newest.get("roster") or []) != norm_roster(cur):
        diff = roster_diff(newest.get("roster") or [], cur)
        problems.append(f"the published roster changed since the snapshot effective {newest['effective_date']} "
                        f"({len(diff)} change(s)): run 'make snapshot' before deploying\n      "
                        + "\n      ".join(diff[:20]))
    return problems


def build(eff: str, content: dict, state: dict, chash: str) -> dict:
    script = """
import { readFileSync } from "node:fs";
import { buildSnapshot } from %s;
const { eff, content, state, hash } = JSON.parse(readFileSync(0, "utf8"));
const [y, m, d] = eff.split("-").map(Number);
process.stdout.write(JSON.stringify(buildSnapshot(new Date(y, m - 1, d), content, state, hash)));
""" % json.dumps((APP / "js" / "core" / "schedule.js").as_uri())
    return json.loads(build_site.node(script, stdin=json.dumps({"eff": eff, "content": content, "state": state, "hash": chash})))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--date", help="effective date YYYY-MM-DD (default: today UTC + 2 days)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--check", action="store_true", help="fail if a snapshot is due or a day vanished; writes nothing")
    ap.add_argument("--rebase", action="store_true", help="regenerate the single base snapshot (2026-01-01) in place")
    a = ap.parse_args(argv)
    root = content_dir()
    src = build_site.load_source(root)
    state = read_json(root / "schedule_state.json", {"snapshots": []}) or {"snapshots": []}

    if a.check:
        problems = check(src, state)
        for p in problems:
            print(f"FAIL  {p}")
        snaps = state.get("snapshots") or []
        if not problems:
            print(f"schedule snapshot: current ({len(snaps)} snapshot(s), newest effective "
                  f"{snaps[-1]['effective_date']}, {len(snaps[-1]['roster'])} ordinary days)")
        return 1 if problems else 0

    content, problems = build_site.compile_content(src, version="snapshot")
    if problems:
        print("content problems:\n" + "\n".join(problems), file=sys.stderr)
        return 1
    body = build_site.dumps({k: v for k, v in content.items() if k not in ("version", "schedule_state")})
    chash = hashlib.sha256(body.encode()).hexdigest()
    # The replay needs the withdrawal dates: a withdrawn day stays in the replay before its date.
    content["withdrawn"] = [{"id": w["id"], "date": w["date"]} for w in src["withdrawn"] if w.get("kind", "day") == "day"]

    snaps = state.get("snapshots") or []
    rebase = a.rebase or is_legacy_base(state)
    if a.rebase and len(snaps) > 1:
        print(f"--rebase refused: schedule_state.json has {len(snaps)} snapshots; after the first release the "
              f"file is append-only (run without --rebase to append)", file=sys.stderr)
        return 1
    if rebase:
        why = "explicit --rebase" if a.rebase else "legacy base snapshot without day_theme"
        snap = build(SCHEDULE_START, content, {"snapshots": []}, chash)
        print(f"base snapshot regenerated in place ({why}): effective {snap['effective_date']} · G {snap['G']} · "
              f"{len(snap['roster'])} ordinary days · content {chash[:8]}")
        if not a.dry_run:
            write_json(root / "schedule_state.json", {**state, "snapshots": [snap]})
        return 0

    if snaps and norm_roster(snaps[-1].get("roster") or []) == norm_roster(current_roster(src)):
        print(f"schedule_state.json is current (roster unchanged since {snaps[-1]['effective_date']}); nothing appended")
        return 0
    eff = a.date or (dt.datetime.now(dt.timezone.utc).date() + dt.timedelta(days=2)).isoformat()
    snap = build(eff, content, state, chash)
    print(f"snapshot: effective {snap['effective_date']} · G {snap['G']} · {len(snap['roster'])} ordinary days · content {chash[:8]}")
    if a.dry_run:
        return 0
    state["snapshots"] = snaps + [snap]
    write_json(root / "schedule_state.json", state)
    return 0


if __name__ == "__main__":
    sys.exit(main())
