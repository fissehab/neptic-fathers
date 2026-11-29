"""Contact sheets of the slide PNGs (work/guide/slides/sheet-N.png), for proofreading."""
import sys
from pathlib import Path
from PIL import Image
d = Path(__file__).resolve().parents[2] / "work" / "guide" / "slides"
fs = sorted(d.glob("slide-*.png"))
w, h = 960, 540
for k in range(0, len(fs), 4):
    s = Image.new("RGB", (w * 2 + 10, h * 2 + 10), "white")
    for i, f in enumerate(fs[k:k + 4]):
        s.paste(Image.open(f).resize((w, h), Image.LANCZOS), ((i % 2) * (w + 10), (i // 2) * (h + 10)))
    s.save(d / f"sheet-{k // 4 + 1}.png")
