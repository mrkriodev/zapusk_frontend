"""Файлы NX, SolidWorks и T-FLEX: каждый формат включает сервер, в карточке — свойства и картинка, без переноса в расчёт.

    SITE_E2E_URL_USER_FILES=http://localhost:4174 python3 e2e/site_user_files_cad.py [OUT_DIR]

Все имена и числа вымышлены.
"""
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_user_files import OUT, FilesMock, drop, no_overflow, ufile  # noqa: E402
from site_user_files_kompas3d import PHRASE, PNG, card, doc, open_page  # noqa: E402

CAD = [".prt", ".sldprt", ".sldasm", ".slddrw", ".grb", ".ipt", ".iam"]
NONE = {"designation": None, "name": None, "mass_kg": None, "material": None}
ROWS = {
    "f-nx": ("Винт.prt", True, doc("f-nx", {**NONE, "name": "Винт опытный", "is_assembly": False})),
    "f-sw": ("Прихват.sldprt", True, doc("f-sw", {"designation": "ТЕСТ.02.001", "name": "Прихват", "mass_kg": 0.25, "material": "Сталь 20", "is_assembly": False})),
    "f-draw": ("Прихват.slddrw", True, doc("f-draw", {**NONE, "designation": "ТЕСТ.02.001", "is_assembly": None})),
    "f-tflex": ("Плита.grb", False, doc("f-tflex", {**NONE, "name": "Плита опытная", "mass_kg": 0.12, "is_assembly": None})),
}
ROWS["f-inv"] = ("Опора.ipt", True, doc("f-inv", {**NONE, "designation": "ТЕСТ.03.001", "material": "Сталь 20", "is_assembly": False}))
# Чертёж NX: лист есть, размеры значениями не извлекаются — вместо карточки модели замечание
ROWS_DRAWING = ufile("f-nxd", "Втулка_черт.prt", ".prt", 90_000, "partial", "drawing", chunks=0)
BADGE = {"ru": ("Прочитана карточка", "Прочитан лист"), "en": ("Properties read", "Sheet read"), "zh": ("已读取属性", "已读取图纸")}
TAKEN = {"ru": ("свойства и картинка, без геометрии", "только свойства, без геометрии", "размеры с листа не извлекаются"),
         "en": ("properties and picture, no geometry", "properties only, no geometry", "dimensions are not extracted from the sheet"),
         "zh": ("属性和图片，无几何", "仅属性，无几何", "不提取图纸中的尺寸")}

MESH = {"ru": "Приближённая сетка, для расчётов нужен STEP", "en": "Approximate mesh; a STEP file is needed for calculations", "zh": "近似网格，计算需要 STEP 文件"}
SIZES = {"ru": ("80 × 40 × 37 мм", "44 539 мм³", "Объём"), "en": ("80 × 40 × 37 mm", "44,539 mm³", "Volume"), "zh": ("80 × 40 × 37", "44,539", "体积")}


def mesh_doc(fid, closed, coded):
    """T-FLEX с сеткой: геометрия и свойства вместе; coded=False — сервер не прислал код, пометка всё равно есть"""
    d = doc(fid, {**NONE, "name": "Опора опытная", "mass_kg": 0.35, "is_assembly": None}, [{"code": "mesh_only", "message": "mesh"}] if coded else [])
    return {**d, "geometry": {"bbox_mm": [80, 40, 37], "volume_mm3": 44539.3 if closed else None, "area_mm2": None, "watertight": closed, "mass_kg": 0.35, "values": {}}}


ROWS["f-mesh"] = ("Опора.grb", False, mesh_doc("f-mesh", True, True))
ROWS["f-open"] = ("Призма.grb", False, mesh_doc("f-open", False, False))

ROWS["f-nx3d"] = ("Втулка.prt", True, {**mesh_doc("f-nx3d", True, True), "errors": [{"code": "geometry_restored", "message": "nx"}]})
RESTORED = {"ru": "3D-геометрия восстановлена из файла САПР и проверена. Сверьте размеры; для расчётов надёжнее STEP из самой САПР",
            "en": "3D geometry was recovered from the CAD file and verified. Check the dimensions; for calculations a STEP exported from the CAD system is more reliable",
            "zh": "3D 几何已从 CAD 文件恢复并经过校验。请核对尺寸；用于计算时，从 CAD 系统导出的 STEP 更可靠"}

MODEL = {"ru": "свойства и 3D-модель", "en": "properties and 3D model", "zh": "属性和三维模型"}


class CadMock(FilesMock):
    def __init__(self, enabled):
        super().__init__()
        self.enabled = enabled
        self.files = [{**ufile(fid, name, Path(name).suffix, 90_000, "partial", d["kind"], chunks=0), "has_thumbnail": thumb, "has_preview_mesh": fid == "f-nx3d", "read_at": "2026-01-01T00:00:00Z"}
                      for fid, (name, thumb, d) in ROWS.items()] + [{**ROWS_DRAWING, "has_thumbnail": False}]

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/user-files/formats":
            ext = [".pdf", ".step", *self.enabled]
            return self.ok(route, {"items": [{"ext": e, "enabled": True, "max_bytes": 10 ** 8} for e in ext], "enabled": ext, "max_bytes": 10 ** 8})
        m = re.fullmatch(r"/user-files/([^/]+)/(document|thumbnail)", path)
        if m and m[2] == "document":
            return self.ok(route, ROWS[m[1]][2])
        if m:
            assert ROWS[m[1]][1], "картинка запрошена у файла без неё"
            return route.fulfill(status=200, content_type="image/png", body=PNG)
        return super().handle(route)


def run_cards(p, lang, theme, width):
    browser, page = open_page(p, CadMock(CAD), lang, theme, width)
    expect(page.locator("[data-cad-files]")).to_contain_text("PRT, SLDPRT, SLDASM, SLDDRW, GRB, IPT, IAM")
    expect(page.locator("[data-kompas-models], [data-optional-formats]")).to_have_count(0)
    drawing = page.locator("li[data-file='f-nxd']")
    expect(drawing.locator("[data-status-badge]")).to_have_text(BADGE[lang][1])
    expect(drawing.locator("[data-counts]")).to_have_text(TAKEN[lang][2])
    for fid, (_, thumb, d) in ROWS.items():
        line = page.locator(f"li[data-file='{fid}']")
        expect(line.locator("[data-status-badge]")).to_have_text(BADGE[lang][0])
        expect(line.locator("[data-counts]")).to_have_text(MODEL[lang] if fid == "f-nx3d" else TAKEN[lang][0 if thumb else 1])   # без «фрагментов: 0»
        row = card(page, fid)
        mesh = d["geometry"] is not None
        expect(row.locator("[data-doc-warning]")).to_have_text([RESTORED[lang] if fid == "f-nx3d" else MESH[lang] if mesh else PHRASE[lang]])
        geometry = row.locator("[data-geometry]")
        expect(geometry).to_have_count(int(mesh))
        if mesh:
            size, volume, name = SIZES[lang]
            text = geometry.inner_text().replace("\u00a0", " ").replace("\u202f", " ")
            assert size in text, text
            assert (volume in text) == (name in text) == bool(d["geometry"]["volume_mm3"]), text
            assert "0,35" not in text and "0.35" not in text, f"масса показана дважды: {text}"
        expect(row.locator("[data-model-picture='ready'] img")).to_have_count(int(thumb))
        for value in (d["model3d"]["designation"], d["model3d"]["name"], d["model3d"]["material"]):
            if value:
                expect(row.locator("[data-kompas-model]")).to_contain_text(value)
        if lang == "ru":  # у чертежа и T-FLEX тип не известен — строки нет
            expect(row.locator("[data-kompas-model]").get_by_text("Тип модели")).to_have_count(int(d["model3d"]["is_assembly"] is not None))
        expect(row.locator("[data-to-lab], [data-confirm], [data-open-passport]")).to_have_count(0)
        no_overflow(page)
    page.screenshot(path=str(OUT / f"cad-{lang}-{width}-{theme}.png"), full_page=True)
    browser.close()
    print("ok cards", lang, width, theme, flush=True)


def run_upload(p):
    """Включён только SolidWorks: его деталь уходит на сервер, для NX и T-FLEX остаётся подсказка про STEP и PDF."""
    mock = CadMock([".sldprt"])
    browser, page = open_page(p, mock, "ru", "light", 1440)
    expect(page.locator("[data-cad-files]")).to_contain_text("SLDPRT")
    expect(page.locator("[data-cad-files]")).not_to_contain_text("PRT,")
    drop(page, ["Новая.sldprt", "Новая.prt", "Новая.grb"])
    expect(page.locator("[data-closed-hint='nx']")).to_have_count(1)
    expect(page.locator("[data-closed-hint='tflex']")).to_have_count(1)
    for _ in range(100):
        if mock.held:
            break
        page.wait_for_timeout(50)
    assert [u["name"] for u in mock.uploads] == ["Новая.sldprt"], mock.uploads
    mock.release()
    browser.close()
    print("ok upload", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_cards(p, "ru", "light", 1440)
        run_cards(p, "en", "dark", 390)
        run_cards(p, "zh", "light", 390)
        run_upload(p)
    print("OK site_user_files_cad")
