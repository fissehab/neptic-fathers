"""Shared paths and small helpers for the tools (no third-party imports)."""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"
CONTENT = ROOT / "content"
SCHEMA = ROOT / "schema"
DOCS = ROOT / "docs"
APP = ROOT / "app"
SITE = ROOT / "site"
VENDOR_SCRIPTURE = ROOT / "vendor" / "scripture"
WORK = ROOT / "work"
SOURCE_BOOKS = ROOT / "source_books"


def corpus_dir() -> Path:
    """Where ingested books live (work/corpus). NF_CORPUS overrides it (tests)."""
    return Path(os.environ.get("NF_CORPUS", WORK / "corpus"))


def content_dir() -> Path:
    """The content folder. NF_CONTENT overrides it (tests use synthetic fixtures)."""
    return Path(os.environ.get("NF_CONTENT", CONTENT))


def books_toml() -> Path:
    return Path(os.environ.get("NF_BOOKS", TOOLS / "books.toml"))


def load_books(path: Path | None = None) -> dict[str, dict]:
    with open(path or books_toml(), "rb") as f:
        data = tomllib.load(f)
    return {b["key"]: b for b in data["book"]}


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha256_text(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def tool_sha(*names: str) -> str:
    """A fingerprint of the named tool sources, so outputs record which version made them."""
    h = hashlib.sha256()
    for n in names:
        h.update((TOOLS / n).read_bytes())
    return h.hexdigest()


def read_json(path: Path, default=None):
    if not path.exists():
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path: Path, data, *, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        if compact:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(data, f, ensure_ascii=False, indent=2, sort_keys=False)
            f.write("\n")
    os.replace(tmp, path)


def parse_ranges(spec) -> list[tuple[int, int]]:
    """'1-39, 437-619' or ['1-39', '45'] -> [(1, 39), (437, 619), (45, 45)]."""
    if spec is None:
        return []
    if isinstance(spec, (list, tuple)):
        parts = []
        for s in spec:
            parts.extend(str(s).split(","))
    else:
        parts = str(spec).split(",")
    out = []
    for p in parts:
        p = p.strip()
        if not p:
            continue
        if "-" in p:
            a, b = p.split("-", 1)
            out.append((int(a), int(b)))
        else:
            out.append((int(p), int(p)))
    return out


def in_ranges(n: int, ranges: list[tuple[int, int]]) -> bool:
    return any(a <= n <= b for a, b in ranges)


def load_records(kind: str, root: Path | None = None) -> list[tuple[Path, dict]]:
    """All content/<kind>/*.json records as (path, data), sorted by file name."""
    d = (root or content_dir()) / kind
    out = []
    if d.is_dir():
        for p in sorted(d.glob("*.json")):
            with open(p, encoding="utf-8") as f:
                out.append((p, json.load(f)))
    return out


ID_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)+$")


def eprint(*a) -> None:
    print(*a, file=sys.stderr)
