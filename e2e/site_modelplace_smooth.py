"""3D-просмотр карточки Моделплейса: крупные грани облегчённой сетки сглажены, рёбра детали остаются чёткими.

Сетка — цилиндр из 24 граней (15° между соседними) и рядом куб. По цвету пикселей: у цилиндра без сглаживания
строка состоит из полос одного тона, со сглаживанием тон меняется плавно; у куба каждая грань одного тона.
"""
import math
import os
import struct
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_modelplace_mock import ModelplaceMock  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL", "http://localhost:4173")


def stl(tris):
    body = b"".join(struct.pack("<12fH", *normal(t), *[x for p in t for x in p], 0) for t in tris)
    return b"test".ljust(80) + struct.pack("<I", len(tris)) + body


def normal(t):
    a, b = ([t[k][i] - t[0][i] for i in range(3)] for k in (1, 2))
    n = (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
    length = math.hypot(*n)
    return [x / length for x in n]


def prism(sides, r, h, turn=0.0):
    ring = [(r * math.cos(turn + 2 * math.pi * i / sides), r * math.sin(turn + 2 * math.pi * i / sides)) for i in range(sides)]
    out = []
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        out += [((x0, y0, 0), (x1, y1, 0), (x1, y1, h)), ((x0, y0, 0), (x1, y1, h), (x0, y0, h)),
                ((0, 0, h), (x0, y0, h), (x1, y1, h)), ((0, 0, 0), (x1, y1, 0), (x0, y0, 0))]
    return out


def row(browser, tris):
    """Тона средней строки 3D-просмотра, только пиксели модели."""
    page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="ru-RU")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    ModelplaceMock().install(page)
    page.route("**/preview.stl*", lambda r: r.fulfill(body=stl(tris), content_type="model/stl"))
    page.goto(f"{BASE}/modelplace/mp-chamber")
    page.get_by_role("button", name="Каркас").and_(page.locator(":enabled")).wait_for()
    # Холст прозрачный: точки модели отличаются от фона непрозрачностью
    line = page.locator("[role=img] canvas").evaluate("""(c) => new Promise((ok) => requestAnimationFrame(() => {
      const d = document.createElement('canvas'); d.width = c.width; d.height = c.height;
      const g = d.getContext('2d'); g.drawImage(c, 0, 0);
      const px = g.getImageData(0, c.height >> 1, c.width, 1).data;
      ok(Array.from({ length: c.width }, (_, x) => [px[4 * x], px[4 * x + 3]]));
    }))""")
    page.close()
    assert not errors, errors
    return [tone for tone, alpha in line if alpha == 255][4:-4]


def jump(tones):
    return max(abs(a - b) for a, b in zip(tones, tones[1:]))


with sync_playwright() as p:
    b = p.chromium.launch()
    round_, cube = row(b, prism(24, 40, 80)), row(b, prism(4, 50, 80, 0.3))
    b.close()
print("цилиндр: точек", len(round_), "скачок тона", jump(round_), "| куб: точек", len(cube), "скачок тона", jump(cube))
assert len(round_) > 100 and len(cube) > 100, "модель не нарисована"
assert jump(round_) <= 4, ("грани цилиндра видны полосами", jump(round_))
assert jump(cube) >= 12, ("ребро куба размыто", jump(cube))
print("ok")
