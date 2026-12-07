"""Кадры e2e/landing_shots.py и сценариев site_lab_clarify_options / site_factory_context → public/landing/*.webp.

    python3 e2e/landing_compose.py SHOTS_DIR CLARIFY_DIR FACTORY_DIR
"""
import sys
from pathlib import Path

from PIL import Image

SHOTS, CLARIFY, FACTORY = (Path(a) for a in sys.argv[1:4])
DST = Path(__file__).resolve().parent.parent / "public" / "landing"
STEP = (800, 560)


def save(img, name, size):
    img = img.convert("RGB").resize(size, Image.LANCZOS)
    img.save(DST / f"{name}.webp", "WEBP", quality=82, method=6)
    print(name, (DST / f"{name}.webp").stat().st_size)


def pad(img, ratio=STEP[0] / STEP[1]):
    """Дополняет кадр снизу цветом фона страницы до пропорции шага, чтобы не растягивать текст."""
    w, h = img.size
    out = Image.new("RGB", (w, max(h, round(w / ratio))), img.getpixel((w // 2, h - 1)))
    out.paste(img, (0, 0))
    return out


for theme in ("light", "dark"):
    save(Image.open(SHOTS / f"lab_{theme}.png"), f"lab-{theme}", (1600, 1000))
    save(pad(Image.open(SHOTS / f"describe_{theme}.png").convert("RGB").crop((256, 376, 1032, 900))), f"step-describe-{theme}", STEP)
    save(Image.open(CLARIFY / f"clarify_1440_{theme}_fuel.png").crop((246, 150, 1046, 710)), f"step-clarify-{theme}", STEP)
    save(Image.open(SHOTS / f"viewer_{theme}.png").crop((144, 60, 1296, 866)), f"step-studio-{theme}", STEP)
    save(Image.open(FACTORY / f"T151-11-factory_context_1440_{theme}.png").crop((380, 210, 1280, 840)), f"step-factory-{theme}", STEP)
