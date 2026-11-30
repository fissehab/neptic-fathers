#!/usr/bin/env python3
"""Validate every content record and registry against schema/*.schema.json (DESIGN 4, 5.3.1).

    .venv/bin/python tools/validate.py                       # all of content/
    .venv/bin/python tools/validate.py content/sayings/x.json

Sayings and days are validated one file each; registries by file name. ID patterns per work
are checked by tools/lint_excerpts.py.

When the whole of content/ is validated (no file arguments), a cross-reference pass follows
(crossref()). Errors fail the run:
  * every saying's saint, speaker, work, translation, themes, subthemes and day_themes resolve;
  * every day's theme, day_theme, feast_for, seasons and saying slots resolve;
  * every theme's parent and opposite resolve;
  * every reading-path step names a published, not withdrawn, day;
  * seasons.json: each season's `days` list equals the published ordinary days tagged with that
    season (Holy Week and Pascha are reserved days, scheduled by date, so they are not listed;
    see the file's own note), and holy_week names existing days;
  * every verified feast has a published feast day for that saint.
Warnings are printed but do not fail:
  * a pronunciation entry whose term and forms occur nowhere in the content (dead weight, but
    harmless: the map may be ahead of the content, so this is a review item, not a gate).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import SCHEMA, content_dir  # noqa: E402

try:
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource
except ImportError:  # pragma: no cover
    print("jsonschema is required: make setup", file=sys.stderr)
    raise

REGISTRY_SCHEMAS = {
    "saints.json": ("saint.schema.json", None),
    "themes.json": ("theme.schema.json", None),
    "feasts.json": ("feast.schema.json", None),
    "works.json": ("works.schema.json", None),
    "translations.json": ("translations.schema.json", None),
    "verification.json": ("verification.schema.json", None),
    "book_stats.json": ("book_stats.schema.json", None),
    "withdrawn.json": ("withdrawn.schema.json", None),
    "schedule_state.json": ("schedule_state.schema.json", None),
    "rejected.json": ("rejected.schema.json", None),
    "seasons.json": ("registry.schema.json", "seasons"),
    "paths.json": ("registry.schema.json", "paths"),
    "glossary.json": ("registry.schema.json", "glossary"),
}


def _registry() -> Registry:
    resources = []
    for p in SCHEMA.glob("*.schema.json"):
        data = json.loads(p.read_text(encoding="utf-8"))
        res = Resource.from_contents(data)
        resources.append((p.name, res))
        if "$id" in data:
            resources.append((data["$id"], res))
    return Registry().with_resources(resources)


_REG = None
_VALIDATORS: dict = {}


def validator(schema_file: str, defs_key: str | None = None) -> Draft202012Validator:
    global _REG
    if _REG is None:
        _REG = _registry()
    key = (schema_file, defs_key)
    if key not in _VALIDATORS:
        schema = json.loads((SCHEMA / schema_file).read_text(encoding="utf-8"))
        if defs_key:
            schema = {"$schema": schema["$schema"], "$id": schema["$id"], "$ref": f"#/$defs/{defs_key}",
                      "$defs": schema["$defs"]}
        _VALIDATORS[key] = Draft202012Validator(schema, registry=_REG)
    return _VALIDATORS[key]


def errors_for(path: Path, data) -> list[str]:
    parent = path.parent.name
    if parent == "sayings":
        v = validator("saying.schema.json")
    elif parent == "days":
        v = validator("day.schema.json")
    elif path.name in REGISTRY_SCHEMAS:
        v = validator(*REGISTRY_SCHEMAS[path.name])
    else:
        return []
    out = []
    for e in sorted(v.iter_errors(data), key=lambda e: list(e.absolute_path)):
        loc = "/".join(str(x) for x in e.absolute_path) or "(root)"
        out.append(f"{loc}: {e.message[:300]}")
    if parent in ("sayings", "days") and isinstance(data, dict) and data.get("id") and path.stem != data["id"]:
        out.append(f"file name must be <id>.json (id is '{data['id']}')")
    return out


def _items(data, key):
    if data is None:
        return []
    if isinstance(data, list):
        return data
    return data.get(key, []) if isinstance(data, dict) else []


def _load(root: Path, name: str):
    p = root / name
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None


def crossref(root: Path) -> tuple[list[str], list[str]]:
    """Cross-reference checks over the whole content folder. Returns (errors, warnings)."""
    import re
    errors: list[str] = []
    warnings: list[str] = []

    def records(kind):
        out = []
        for p in sorted((root / kind).glob("*.json")) if (root / kind).is_dir() else []:
            if p.name.startswith("_"):
                continue
            try:
                out.append(json.loads(p.read_text(encoding="utf-8")))
            except json.JSONDecodeError:
                pass
        return [r for r in out if isinstance(r, dict) and r.get("id")]

    sayings = records("sayings")
    days = records("days")
    saints = {x.get("id") for x in _items(_load(root, "saints.json"), "saints")}
    works = {x.get("id") for x in _items(_load(root, "works.json"), "works")}
    translations = {x.get("id") for x in _items(_load(root, "translations.json"), "translations")}
    theme_recs = _items(_load(root, "themes.json"), "themes")
    themes = {x.get("id") for x in theme_recs}
    withdrawn = {w.get("id") for w in _items(_load(root, "withdrawn.json"), "withdrawn")}
    seasons_doc = _load(root, "seasons.json") or {}
    season_recs = _items(seasons_doc, "seasons")
    season_ids = {x.get("id") for x in season_recs}
    say_ids = {x["id"] for x in sayings}
    day_by = {d["id"]: d for d in days}
    live = lambda r: r.get("status") == "published" and r["id"] not in withdrawn  # noqa: E731

    for s in sayings:
        sid = s["id"]
        if s.get("saint") not in saints:
            errors.append(f"saying {sid}: saint '{s.get('saint')}' is not in saints.json")
        if s.get("speaker") is not None and s["speaker"] not in saints:
            errors.append(f"saying {sid}: speaker '{s['speaker']}' is not in saints.json")
        if s.get("work") not in works:
            errors.append(f"saying {sid}: work '{s.get('work')}' is not in works.json")
        if s.get("translation") not in translations:
            errors.append(f"saying {sid}: translation '{s.get('translation')}' is not in translations.json")
        for field in ("themes", "subthemes", "day_themes"):
            for t in s.get(field) or []:
                if t not in themes:
                    errors.append(f"saying {sid}: {field} '{t}' is not in themes.json")

    for d in days:
        did = d["id"]
        for field in ("theme", "day_theme"):
            if d.get(field) is not None and d[field] not in themes:
                errors.append(f"day {did}: {field} '{d[field]}' is not in themes.json")
        if d.get("feast_for") is not None and d["feast_for"] not in saints:
            errors.append(f"day {did}: feast_for '{d['feast_for']}' is not in saints.json")
        for t in d.get("seasons") or []:
            if season_recs and t not in season_ids:
                errors.append(f"day {did}: season '{t}' is not in seasons.json")
        # a withdrawn day keeps its record for the schedule's history; its sayings may since have been withdrawn
        # and their files removed (copyrighted text is never kept for a saying that is not published)
        for sl in (d.get("sayings") or []) if d.get("status") != "withdrawn" else []:
            if isinstance(sl, dict) and sl.get("id") not in say_ids:
                errors.append(f"day {did}: saying '{sl.get('id')}' does not exist")

    for t in theme_recs:
        for field in ("parent", "opposite"):
            if t.get(field) is not None and t[field] not in themes:
                errors.append(f"theme {t.get('id')}: {field} '{t[field]}' is not in themes.json")

    for path in _items(_load(root, "paths.json"), "paths"):
        for i, did in enumerate(path.get("days") or []):
            d = day_by.get(did)
            if d is None:
                errors.append(f"path {path.get('id')}: step {i + 1} names day '{did}', which does not exist")
            elif not live(d):
                errors.append(f"path {path.get('id')}: step {i + 1} names day '{did}', which is not published")

    for season in season_recs:
        if "days" not in season:
            continue
        listed = set(season.get("days") or [])
        tagged = {d["id"] for d in days if d.get("kind") == "ordinary" and live(d) and season.get("id") in (d.get("seasons") or [])}
        for did in sorted(listed - tagged):
            why = "does not exist" if did not in day_by else "is not a published ordinary day tagged with it"
            errors.append(f"seasons.json {season.get('id')}: lists '{did}', which {why}")
        for did in sorted(tagged - listed):
            errors.append(f"seasons.json {season.get('id')}: day '{did}' is tagged with the season but not listed")
    hw = seasons_doc.get("holy_week") if isinstance(seasons_doc, dict) else None
    if isinstance(hw, dict):
        for did in list(hw.get("order") or []) + ([hw["pascha"]] if hw.get("pascha") else []):
            if did not in day_by:
                errors.append(f"seasons.json holy_week: day '{did}' does not exist")
        for t in hw.get("fallback_themes") or []:
            if t not in themes:
                errors.append(f"seasons.json holy_week: fallback theme '{t}' is not in themes.json")
    for season in season_recs:
        for t in season.get("themes") or []:
            if t not in themes:
                errors.append(f"seasons.json {season.get('id')}: theme '{t}' is not in themes.json")

    for f in _items(_load(root, "feasts.json"), "feasts"):
        if f.get("status") != "verified":
            continue
        fid = f.get("feast_day") or f"feast-{f.get('saint')}"
        d = day_by.get(fid)
        if d is None or not live(d):
            errors.append(f"feasts.json: verified feast of {f.get('saint')} has no published day '{fid}'")
        elif d.get("kind") != "feast" or d.get("feast_for") != f.get("saint"):
            errors.append(f"feasts.json: day '{fid}' is not the feast day of {f.get('saint')}")

    pron = _load(root, "pronunciations.json")
    entries = _items(pron, "entries")
    if entries:
        corpus = " ".join(json.dumps(r, ensure_ascii=False) for r in sayings + days if live(r))
        for name in ("saints.json", "works.json", "glossary.json", "paths.json", "themes.json", "site_text.json"):
            corpus += " " + json.dumps(_load(root, name), ensure_ascii=False)
        low = corpus.lower()
        for e in entries:
            terms = [e.get("term")] + list(e.get("forms") or [])
            hay = corpus if e.get("case_sensitive") else low
            if not any(t and re.search(r"(?<![\w])" + re.escape(t if e.get("case_sensitive") else t.lower()) + r"(?![\w])", hay)
                       for t in terms):
                warnings.append(f"pronunciations.json: '{e.get('term')}' occurs nowhere in the content")
    return errors, warnings


def run(paths: list[Path] | None) -> int:
    root = content_dir()
    whole = not paths
    expanded = []
    for p in paths or []:
        expanded += sorted(x for x in p.rglob("*.json") if not x.name.startswith("_")) if p.is_dir() else [p]
    paths = expanded
    if not paths:
        paths = sorted((root / "sayings").glob("*.json")) + sorted((root / "days").glob("*.json")) + \
            [root / n for n in REGISTRY_SCHEMAS if (root / n).exists()]
    bad = 0
    for p in paths:
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            print(f"FAIL  {p}: invalid JSON: {e}")
            bad += 1
            continue
        errs = errors_for(p, data)
        if errs:
            bad += 1
            print(f"FAIL  {p.relative_to(root) if root in p.parents else p}")
            for m in errs[:20]:
                print(f"      - {m}")
    print(f"validate: {len(paths)} files, {bad} invalid")
    xbad = 0
    if whole:
        errors, warnings = crossref(root)
        for m in errors:
            print(f"FAIL  {m}")
        if warnings:
            print(f"warn  {len(warnings)} warning(s):")
            for m in warnings:
                print(f"      - {m}")
        xbad = len(errors)
        print(f"validate: cross-references {len(errors)} error(s), {len(warnings)} warning(s)")
    return 1 if bad or xbad else 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*", type=Path)
    a = ap.parse_args(argv)
    return run(a.files or None)


if __name__ == "__main__":
    sys.exit(main())
