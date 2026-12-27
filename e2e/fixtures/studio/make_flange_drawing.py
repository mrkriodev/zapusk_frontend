"""Синтетический чертёж фланца для e2e Студии: DXF → лист SVG и паспорт с рамками, как их строит сервер.

    python e2e/fixtures/studio/make_flange_drawing.py      # нужен ezdxf 1.4 (и matplotlib — для миниатюры .cdw)

Чертёж нарисован с нуля (вид спереди, разрез, размеры, основная надпись, технические требования),
чужих файлов в нём нет. Лист и рамки считаются так же, как в api/user_files_sheets.py: коробка листа —
габарит видимых объектов + 2 %, рамка объекта — его габарит в координатах листа (y вниз).
Результат: flange_drawing.svg, flange_drawing.json (паспорт f-dxf), flange_thumb.png (миниатюра КОМПАС).
"""
import copy
import json
from pathlib import Path

import ezdxf
from ezdxf import bbox
from ezdxf.addons.drawing import Frontend, RenderContext, config, layout, svg
from ezdxf.math import BoundingBox2d

HERE = Path(__file__).resolve().parent
BASE = json.loads((HERE.parent / "d2" / "flange_passport.json").read_text(encoding="utf-8"))

doc = ezdxf.new("R2018", setup=True)
doc.units = ezdxf.units.MM
msp = doc.modelspace()
for name, color, lw in (("КОНТУР", 7, 50), ("ТОНКАЯ", 7, 18), ("ОСЕВАЯ", 7, 18), ("РАЗМЕРЫ", 7, 18), ("ШТРИХОВКА", 7, 18), ("РАМКА", 7, 50)):
    doc.layers.add(name, color=color, lineweight=lw)
doc.layers.get("ОСЕВАЯ").dxf.linetype = "CENTER"
ds = doc.dimstyles.get("EZDXF")
ds.dxf.dimtxt = 3.5
ds.dxf.dimasz = 3.0
ds.dxf.dimexe = 2.0
ds.dxf.dimexo = 0.0
ds.dxf.dimgap = 1.0
ds.dxf.dimtad = 1
ds.dxf.dimdec = 0
ds.dxf.dimtih = 0
ds.dxf.dimtoh = 0
STYLE = doc.styles.new("ГОСТ", dxfattribs={"font": "DejaVuSans.ttf"})
ds.dxf.dimtxsty = "ГОСТ"

C = {"layer": "КОНТУР"}
T = {"layer": "ТОНКАЯ"}
AX = {"layer": "ОСЕВАЯ", "ltscale": 0.4}
D = {"layer": "РАЗМЕРЫ"}

# ── формат A3 альбомный 420 × 297, рамка: слева 20, остальные 5 ────────────────
msp.add_lwpolyline([(0, 0), (420, 0), (420, 297), (0, 297)], close=True, dxfattribs=T)
msp.add_lwpolyline([(20, 5), (415, 5), (415, 292), (20, 292)], close=True, dxfattribs={"layer": "РАМКА"})

# ── разрез А–А (слева): диск ⌀100 × 20, ступица ⌀60, отверстие ⌀50 H7, высота 40 ────
OX, OY = 110, 150            # ось разреза, низ детали
R_OUT, R_HUB, R_BORE, T_DISC, H = 50, 30, 25, 20, 40
CH, FIL = 2, 5               # фаска 2 × 45° на ступице, скругление R5 у диска


def half(sign):
    s = sign
    pts = [(OX + s * R_BORE, OY), (OX + s * R_OUT, OY), (OX + s * R_OUT, OY + T_DISC),
           (OX + s * (R_HUB + FIL), OY + T_DISC)]
    return pts


for s in (-1, 1):
    msp.add_lwpolyline(half(s), dxfattribs=C)
    # скругление R5 у перехода диск → ступица
    cx = OX + s * (R_HUB + FIL)
    cy = OY + T_DISC + FIL
    start, end = (180, 270) if s > 0 else (270, 360)
    msp.add_arc((cx, cy), FIL, start, end, dxfattribs=C)
    msp.add_lwpolyline([(OX + s * R_HUB, OY + T_DISC + FIL), (OX + s * R_HUB, OY + H - CH),
                        (OX + s * (R_HUB - CH), OY + H), (OX + s * R_BORE, OY + H)], dxfattribs=C)
    msp.add_line((OX + s * R_BORE, OY), (OX + s * R_BORE, OY + H), dxfattribs=C)
    # штриховка сечения стенки
    hatch = msp.add_hatch(color=7, dxfattribs={"layer": "ШТРИХОВКА"})
    hatch.set_pattern_fill("ANSI31", scale=0.6)
    hatch.paths.add_polyline_path([(OX + s * R_BORE, OY), (OX + s * R_OUT, OY), (OX + s * R_OUT, OY + T_DISC),
                                   (OX + s * R_HUB, OY + T_DISC), (OX + s * R_HUB, OY + H - CH),
                                   (OX + s * (R_HUB - CH), OY + H), (OX + s * R_BORE, OY + H)], is_closed=True)
msp.add_line((OX, OY - 8), (OX, OY + H + 8), dxfattribs=AX)
msp.add_text("А–А", height=5, dxfattribs={"style": "ГОСТ", "layer": "ТОНКАЯ"}).set_placement((OX, OY + H + 44), align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)

# ── вид спереди (справа): ⌀100, ⌀60, ⌀50 H7, 4 отв. ⌀16 на ⌀80 ───────────────
FX, FY = 250, 170
msp.add_circle((FX, FY), R_OUT, dxfattribs=C)
msp.add_circle((FX, FY), R_HUB, dxfattribs=T)
msp.add_circle((FX, FY), R_BORE, dxfattribs=C)
msp.add_circle((FX, FY), 40, dxfattribs=AX)
for dx, dy in ((40, 0), (-40, 0), (0, 40), (0, -40)):
    msp.add_circle((FX + dx, FY + dy), 8, dxfattribs=C)
msp.add_line((FX - 58, FY), (FX + 58, FY), dxfattribs=AX)
msp.add_line((FX, FY - 58), (FX, FY + 58), dxfattribs=AX)
# след секущей плоскости А–А
for y, ty in ((FY + 62, FY + 70), (FY - 62, FY - 66)):
    msp.add_line((FX, y), (FX, y + (6 if y > FY else -6)), dxfattribs=C)
    msp.add_text("А", height=5, dxfattribs={"style": "ГОСТ", "layer": "ТОНКАЯ"}).set_placement((FX + 6, ty), align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)

# ── размеры (тексты — как их прочитал читатель; значения паспорта совпадают) ──────────
dims = []


def linear(p1, p2, base, angle, text):
    d = msp.add_linear_dim(base=base, p1=p1, p2=p2, angle=angle, text=text, dimstyle="EZDXF", dxfattribs=D)
    d.render()
    dims.append(d.dimension)


linear((OX - R_OUT, OY), (OX + R_OUT, OY), (OX, OY - 14), 0, "100")                     # dimensions/0
linear((OX - R_BORE, OY + H), (OX + R_BORE, OY + H), (OX, OY + H + 12), 0, "%%c50 H7")   # dimensions/1
linear((OX - R_OUT, OY), (OX - R_OUT, OY + T_DISC), (OX - R_OUT - 12, OY), 90, "20±0,1")  # dimensions/2
linear((OX, OY + H), (OX + R_HUB, OY + H), (OX + 15, OY + H + 26), 0, "30 +0,1/−0,2")    # dimensions/3
linear((OX + R_BORE, OY), (OX + R_BORE, OY + H), (OX + R_OUT + 26, OY), 90, "40 +0,1/−0,2")  # dimensions/4
linear((OX + R_HUB, OY + T_DISC), (OX + R_HUB, OY + H), (OX + R_OUT + 12, OY + T_DISC), 90, "20")  # dimensions/5
ang = msp.add_angular_dim_2l(base=(OX + R_HUB + 9, OY + H + 9),
                             line1=((OX + R_HUB, OY + H - CH), (OX + R_HUB - CH, OY + H)),
                             line2=((OX + R_HUB, OY + H - CH), (OX + R_HUB, OY + T_DISC + FIL)),
                             text="45°", dimstyle="EZDXF", dxfattribs=D)
ang.render()
dims.append(ang.dimension)                                                                # dimensions/6
rad = msp.add_radius_dim(center=(OX + R_HUB + FIL, OY + T_DISC + FIL), radius=FIL, text="R5", location=(OX + R_HUB + 14, OY + T_DISC + 13),
                         dimstyle="EZDXF", dxfattribs=D, override={"dimtmove": 1})
rad.render()
dims.append(rad.dimension)                                                                # dimensions/7
dia = msp.add_diameter_dim(center=(FX + 40, FY), radius=8, angle=45, text="4 отв. %%c16", dimstyle="EZDXF",
                           dxfattribs=D, override={"dimtmove": 1})
dia.render()
dims.append(dia.dimension)                                                                # dimensions/8

# ── технические требования ──────────────────────────────────────────────────
tt = msp.add_mtext("1. Неуказанные предельные отклонения размеров H14, h14, ±IT14/2.\\P"
                   "2. Покрытие Хим. Пас.\\P3. Острые кромки притупить.",
                   dxfattribs={"style": "ГОСТ", "layer": "ТОНКАЯ", "char_height": 3.5, "width": 150})
tt.set_location((230, 98), attachment_point=1)

# ── основная надпись 185 × 55 (ГОСТ 2.104, форма 1), блоком, как у шаблонов ─────────
blk = doc.blocks.new("ШТАМП_ГОСТ")
W, Hh = 185, 55
blk.add_lwpolyline([(0, 0), (W, 0), (W, Hh), (0, Hh)], close=True, dxfattribs=C)
for x in (7, 17, 40, 55, 65):
    blk.add_line((x, 0), (x, Hh), dxfattribs=T if x in (7, 40) else C)
for y in range(5, 55, 5):
    blk.add_line((0, y), (65, y), dxfattribs=T)
blk.add_line((65, 40), (W, 40), dxfattribs=C)
blk.add_line((65, 15), (W, 15), dxfattribs=C)
blk.add_line((135, 0), (135, 40), dxfattribs=C)
blk.add_line((135, 35), (W, 35), dxfattribs=C)
blk.add_line((135, 20), (W, 20), dxfattribs=C)
for x in (152, 167):
    blk.add_line((x, 20), (x, 40), dxfattribs=C)
blk.add_line((155, 15), (155, 20), dxfattribs=C)


def txt(s, x, y, h=3.5, align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER):
    blk.add_text(s, height=h, dxfattribs={"style": "ГОСТ", "layer": "ТОНКАЯ"}).set_placement((x, y), align=align)


txt("АБВГ.123456.001", 125, 47.5, 6)
txt("Фланец", 100, 27.5, 5)
# графа материала 70 мм: в одну строку не помещается — две строки, как в КОМПАС
txt("Сталь 12Х18Н10Т", 100, 10, 3.5)
txt("ГОСТ 5632-2014", 100, 4.5, 3.5)
txt("Лит.", 143.5, 37.5, 2.5)
txt("Масса", 159.5, 37.5, 2.5)
txt("Масштаб", 176, 37.5, 2.5)
txt("1,25", 159.5, 27.5, 3.5)
txt("1:2", 176, 27.5, 3.5)
txt("Лист 1", 145, 17.5, 2.5)
txt("Листов 1", 170, 17.5, 2.5)
txt("ЗАПУСК", 160, 7.5, 5)
for i, label in enumerate(("Разраб.", "Пров.", "Т.контр.", "", "Н.контр.", "Утв.")):
    if label:
        txt(label, 1, 27.5 - i * 5, 2.5, ezdxf.enums.TextEntityAlignment.MIDDLE_LEFT)
stamp = msp.add_blockref("ШТАМП_ГОСТ", (415 - W, 5), dxfattribs={"layer": "РАМКА"})

# ── лист и рамки так же, как на сервере ───────────────────────────────────
ext = bbox.extents(msp, fast=True)
x0, y0, x1, y1 = ext.extmin.x, ext.extmin.y, ext.extmax.x, ext.extmax.y
pad = max(x1 - x0, y1 - y0) * 0.02
SX0, SY0, SX1, SY1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad
w, h = SX1 - SX0, SY1 - SY0


def to_sheet(e, fast):
    b = bbox.extents([e], fast=fast)
    return [round(b.extmin.x - SX0, 3), round(SY1 - b.extmax.y, 3), round(b.extmax.x - SX0, 3), round(SY1 - b.extmin.y, 3)]


ezdxf.fonts.fonts.font_manager.build(["/usr/share/fonts/truetype/dejavu"], support_dirs=False)
cfg = config.Configuration(background_policy=config.BackgroundPolicy.WHITE, color_policy=config.ColorPolicy.BLACK)
backend = svg.SVGBackend()
Frontend(RenderContext(doc), backend, config=cfg).draw_layout(msp, finalize=True)
page = layout.Page(w, h, layout.Units.mm, margins=layout.Margins.all(0))
text = backend.get_string(page, settings=layout.Settings(scale=1, fit_page=False), render_box=BoundingBox2d([(SX0, SY0), (SX1, SY1)]))
(HERE / "flange_drawing.svg").write_text(text, encoding="utf-8")

passport = copy.deepcopy(BASE)
passport["sheets"] = [{"n": 1, "kind": "svg", "width": round(w, 3), "height": round(h, 3), "layout": "Model", "unit": "mm"}]
stamp_box = to_sheet(stamp, True)
for g, items in passport["groups"].items():
    for it in items:
        src = it["source"]
        if it["value_id"].startswith("title_block/"):
            src["block"] = f"Model/INSERT#{stamp.dxf.handle}:ШТАМП_ГОСТ"
            src["bbox"] = stamp_box
        elif it["value_id"].startswith("dimensions/"):
            e = dims[int(it["value_id"].split("/")[1])]
            src["block"] = f"Model/DIMENSION#{e.dxf.handle}"
            src["bbox"] = to_sheet(e, False)
(HERE / "flange_drawing.json").write_text(json.dumps(passport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

# Миниатюра .cdw — как хранит КОМПАС: небольшой растр всего листа
import matplotlib  # noqa: E402

matplotlib.use("Agg")
from ezdxf.addons.drawing import matplotlib as mpl  # noqa: E402

mpl.qsave(msp, str(HERE / "flange_thumb.png"), bg="#FFFFFF", fg="#000000", dpi=40, size_inches=(11.7, 8.3))
print("sheet", round(w, 1), "x", round(h, 1), "мм; рамок", sum(len(v) for v in passport["groups"].values()))
