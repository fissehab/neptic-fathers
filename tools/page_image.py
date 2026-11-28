#!/usr/bin/env python3
"""Render one page of an owner's book to a PNG, for checking OCR excerpts and declared
corrections against the page image (local only; work/ is never committed).

    .venv/bin/python tools/page_image.py --book theophan_spiritual_life --pdf-page 120
    .venv/bin/python tools/page_image.py --book isaac --pdf-page 400 --dpi 200

Writes work/page_images/<book>-p<NNNN>.png and prints its path. Isaac's scanned pages are
rendered from the original PDF (the image the OCR was made from).
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import ROOT, WORK, load_books  # noqa: E402


def render(book: str, pdf_page: int, dpi: int = 150, out_dir: Path | None = None) -> Path:
    books = load_books()
    if book not in books:
        raise SystemExit(f"unknown book '{book}'")
    cfg = books[book]
    if cfg.get("refuse"):
        raise SystemExit(f"book '{book}' is refused (not a usable book)")
    pdf = ROOT / cfg["file"]
    if not pdf.exists():
        raise SystemExit(f"missing {pdf}")
    if not shutil.which("pdftoppm"):
        raise SystemExit("pdftoppm (poppler) is required")
    out_dir = out_dir or (WORK / "page_images")
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = out_dir / f"{book}-p{pdf_page:04d}"
    subprocess.run(["pdftoppm", "-f", str(pdf_page), "-l", str(pdf_page), "-r", str(dpi), "-png",
                    "-singlefile", str(pdf), str(stem)], check=True)
    return stem.with_suffix(".png")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--book", required=True)
    ap.add_argument("--pdf-page", type=int, required=True)
    ap.add_argument("--dpi", type=int, default=150)
    a = ap.parse_args(argv)
    print(render(a.book, a.pdf_page, a.dpi))
    return 0


if __name__ == "__main__":
    sys.exit(main())
