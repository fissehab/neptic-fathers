#!/usr/bin/env python3
"""Append a release snapshot to content/schedule_state.json (DESIGN 4.7, 5.10). CI-safe.

The snapshot comes from buildSnapshot() in app/js/core/schedule.js (run in node), so the
build, the page and the service worker share one scheduler. effective_date is the deploy
date (UTC) plus 2 days; the first snapshot starts on 2026-01-01 with every day null. The file
is append-only: an existing snapshot is never changed, and a snapshot whose content_hash
equals the newest one is not added again.

    .venv/bin/python tools/schedule_snapshot.py               # effective today (UTC) + 2 days
    .venv/bin/python tools/schedule_snapshot.py --date 2027-03-01 --dry-run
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


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--date", help="effective date YYYY-MM-DD (default: today UTC + 2 days)")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    root = content_dir()
    src = build_site.load_source(root)
    content, problems = build_site.compile_content(src, version="snapshot")
    if problems:
        print("content problems:\n" + "\n".join(problems), file=sys.stderr)
        return 1
    body = build_site.dumps({k: v for k, v in content.items() if k not in ("version", "schedule_state")})
    chash = hashlib.sha256(body.encode()).hexdigest()
    state = read_json(root / "schedule_state.json", {"snapshots": []}) or {"snapshots": []}
    if state["snapshots"] and state["snapshots"][-1].get("content_hash") == chash:
        print(f"schedule_state.json is current (content {chash[:8]}); nothing appended")
        return 0
    eff = a.date or (dt.datetime.now(dt.timezone.utc).date() + dt.timedelta(days=2)).isoformat()
    script = """
import { readFileSync } from "node:fs";
import { buildSnapshot } from %s;
const { eff, content, state, hash } = JSON.parse(readFileSync(0, "utf8"));
const [y, m, d] = eff.split("-").map(Number);
process.stdout.write(JSON.stringify(buildSnapshot(new Date(y, m - 1, d), content, state, hash)));
""" % json.dumps((APP / "js" / "core" / "schedule.js").as_uri())
    snap = json.loads(build_site.node(script, stdin=json.dumps({"eff": eff, "content": content, "state": state, "hash": chash})))
    print(f"snapshot: effective {snap['effective_date']} · G {snap['G']} · {len(snap['roster'])} ordinary days · content {chash[:8]}")
    if a.dry_run:
        return 0
    state["snapshots"].append(snap)
    write_json(root / "schedule_state.json", state)
    return 0


if __name__ == "__main__":
    sys.exit(main())
