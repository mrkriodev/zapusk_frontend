"""Пример файла zapusk.fields/1 для тестовой модели e2e (/tmp/test_chamber.stl).

    python3 e2e/fixtures/make_fields_sample.py /tmp/test_chamber.stl e2e/fixtures/fields_chamber.json

Значения синтетические (формулы по координатам) — это пример формата, а не результат расчёта.
"""
import base64
import json
import math
import struct
import sys

src, out = sys.argv[1], sys.argv[2]
data = open(src, "rb").read()
n = struct.unpack_from("<I", data, 80)[0]
corners = []
for t in range(n):
    off = 84 + t * 50 + 12
    for c in range(3):
        corners.append(struct.unpack_from("<3f", data, off + c * 12))
zs = [p[2] for p in corners]
z0, z1 = min(zs), max(zs)
zn = lambda z: (z - z0) / ((z1 - z0) or 1)

# Узлы «расчётной сетки»: каждый 7-й угол, значения — давление газа по высоте, МПа
nodes = corners[::7]
pressure = [round(2.0 + 4.0 * (1 - zn(p[2])) ** 1.5, 4) for p in nodes]
# По треугольникам: коэффициент запаса (безразмерный), в base64 float32 LE
tri = []
for t in range(n):
    z = sum(zn(corners[t * 3 + c][2]) for c in range(3)) / 3
    tri.append(1.2 + 2.3 * z + 0.2 * math.sin(z * 12))
doc = {
    "format": "zapusk.fields/1",
    "mesh": {"conversation_id": "c-chamber", "version": 3, "triangles": n},
    "source": {"kind": "import", "solver": "пример формата", "note": "Синтетические значения — пример формата, не результат расчёта"},
    "fields": [
        {"id": "p", "name": "Давление на стенку", "quantity": "pressure", "unit": "MPa", "location": "points",
         "points": [round(v, 3) for p in nodes for v in p], "values": pressure},
        {"id": "sf", "name": "Коэффициент запаса", "quantity": "safety_factor", "unit": "1", "location": "triangle",
         "values": base64.b64encode(struct.pack(f"<{n}f", *tri)).decode(), "limit": 1.5},
    ],
}
json.dump(doc, open(out, "w", encoding="utf-8"), ensure_ascii=False)
print(out, n, "triangles", len(nodes), "nodes")
