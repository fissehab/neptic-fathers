"""Synthetic test material. Every sentence here is invented filler for the tests: it is not
the text of any book in source_books/ and not Scripture."""
from __future__ import annotations

import json
import random
from pathlib import Path

WORDS = ("alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa "
         "quebec romeo sierra tango uniform victor whiskey xray yankee zulu amber birch cedar dune ember fern "
         "glade harbor iris jasper kelp lantern meadow nectar orchard pebble quartz river saffron thistle").split()


def sentence(rng: random.Random, n: int = 12) -> str:
    ws = [rng.choice(WORDS) for _ in range(n)]
    return ws[0].capitalize() + " " + " ".join(ws[1:]) + "."


def page_text(rng: random.Random, lines: int = 20, width: int = 9) -> list[str]:
    out = []
    for _ in range(lines):
        out.append(" ".join(rng.choice(WORDS) for _ in range(width)))
    return out


def make_pages(n: int, seed: int = 1, header=None, footer=None, body_lines: int = 20) -> list[tuple[int, str]]:
    """Pages 1..n. header(pdf) / footer(pdf) return a line or None."""
    rng = random.Random(seed)
    pages = []
    for pdf in range(1, n + 1):
        lines = []
        if header and header(pdf):
            lines.append(header(pdf))
        lines += page_text(rng, body_lines)
        if footer and footer(pdf):
            lines.append(footer(pdf))
        pages.append((pdf, "\n".join(lines)))
    return pages


def write_content(root: Path, sayings=(), days=(), **registries) -> Path:
    (root / "sayings").mkdir(parents=True, exist_ok=True)
    (root / "days").mkdir(parents=True, exist_ok=True)
    for s in sayings:
        (root / "sayings" / f"{s['id']}.json").write_text(json.dumps(s, indent=1))
    for d in days:
        (root / "days" / f"{d['id']}.json").write_text(json.dumps(d, indent=1))
    for name, data in registries.items():
        (root / f"{name}.json").write_text(json.dumps(data, indent=1))
    return root


def saying(sid: str, work: str, text: str, *, saint="abba-test", speaker=None, page=None, use="main",
           translation=None, ref=None, roles=("core", "deepening", "application"), ocr=False, senses=None,
           review_flag=None, feast_eligible=False, status="published", teaching=None) -> dict:
    return {
        "id": sid, "status": status, "use": use, "saint": saint, "speaker": speaker, "work": work,
        "translation": translation or f"{work}-tr",
        "ref": ref or {"kind": "page", "volume": None, "part": None, "number": None, "paragraph": None,
                       "abba": None, "label": "Synthetic 1"},
        "excerpt": {"text": text, "ocr": ocr, "ocr_corrections": [],
                    "page": page or {"printed": 1, "printed_end": 1, "pdf": 1, "scheme": "printed"}},
        "source_note": None, "teaching": teaching or "A synthetic teaching sentence for the tests.",
        "senses": senses or {}, "roles": list(roles), "themes": ["humility"], "subthemes": [],
        "day_themes": ["not-judging"], "review_flag": review_flag, "feast_eligible": feast_eligible,
        "scores": {}, "review": {"curator": "accept", "reviewer": "accept", "reason": "test", "lint_override": None,
                                  "date": "2026-11-28"},
        "audio": None,
    }
