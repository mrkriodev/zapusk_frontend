"""Кадр Лаборатории из e2e/landing_shots.py → public/landing/lab-{light,dark}.webp.

    python3 e2e/landing_compose.py SHOTS_DIR

С редизайна 07.12 на лендинге один кадр интерфейса; шаги «Как это работает» нарисованы SVG (src/pages/Landing/art.tsx).
"""
import sys
from pathlib import Path

from PIL import Image

SHOTS = Path(sys.argv[1])
DST = Path(__file__).resolve().parent.parent / "public" / "landing"


def save(img, name, size):
    img = img.convert("RGB").resize(size, Image.LANCZOS)
    img.save(DST / f"{name}.webp", "WEBP", quality=82, method=6)
    print(name, (DST / f"{name}.webp").stat().st_size)


for theme in ("light", "dark"):
    save(Image.open(SHOTS / f"lab_{theme}.png"), f"lab-{theme}", (1600, 1000))
