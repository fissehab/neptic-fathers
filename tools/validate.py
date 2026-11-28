#!/usr/bin/env python3
"""Validate every content record and registry against schema/*.schema.json (DESIGN 4, 5.3.1).

    .venv/bin/python tools/validate.py                       # all of content/
    .venv/bin/python tools/validate.py content/sayings/x.json

Sayings and days are validated one file each; registries by file name. ID patterns per work
are checked by tools/lint_excerpts.py.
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


def run(paths: list[Path] | None) -> int:
    root = content_dir()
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
    return 1 if bad else 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*", type=Path)
    a = ap.parse_args(argv)
    return run(a.files or None)


if __name__ == "__main__":
    sys.exit(main())
