"""Расчётные файлы .inp, .bdf, .dat, .vtu: приём по списку сервера, сводка и таблицы, без подтверждения и переноса.

    SITE_E2E_URL_USER_FILES=http://localhost:4174 python3 e2e/site_user_files_cae.py [OUT_DIR]

Все имена и числа вымышлены.
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_user_files import OUT, FilesMock, drop, no_overflow, ufile  # noqa: E402
from site_user_files_kompas3d import open_page  # noqa: E402

CAE = [".inp", ".bdf", ".dat", ".vtu"]
UNITS = {"ru": "Единицы в файле не указаны", "en": "The file does not specify units", "zh": "文件中未注明单位"}
KIND = {"ru": "Расчётная модель", "en": "Analysis model", "zh": "计算模型"}
NODES = {"ru": "Узлов", "en": "Nodes", "zh": "节点数"}
TETS = {"ru": "Элементы C3D10", "en": "C3D10 elements", "zh": "C3D10 单元"}
FIELD = {"ru": "Поле T (узлы): min", "en": "Field T (nodes): min", "zh": "场 T（节点）：min"}
MORE = {"ru": "Ещё строк: 325", "en": "325 more rows", "zh": "还有 325 行"}  # всего 345, на экране 20, в ответе сервера 200
CUT = {"ru": "первые 200 строк из 345", "en": "the first 200 of 345 rows", "zh": "345 行中的前 200 行"}
SAME = {"ru": "И ещё таких же: 3", "en": "3 more of the same", "zh": "另有 3 条同类提示"}
PIECES = {"ru": "Частей Piece в файле: 3", "en": "Piece blocks in the file: 3", "zh": "Piece 数量：3"}
LIMIT = "Прочитаны первые 1000 строк: дальше файл не разбирался"


def param(i, label, value, raw=None):
    return {"value_id": f"params/{i}", "key": None, "label_raw": label, "value": value, "unit": None, "ref": {"block": f"строка {i + 1}"},
            "confidence": 1.0, "needs_confirm": False, "card": "folded", **({"value_raw": raw} if raw else {})}


def table(kind, title, header, rows):
    return {"kind": kind, "title": title, "header": header, "rows": rows, "units": [None] * len(header), "ref": {"block": "строка 9"}}


def doc(fid, reader, params, tables, errors, status="ok"):
    return {"schema": "zapusk.doc/1", "file_id": fid, "kind": "mesh", "reader": {"name": reader, "version": "1"}, "status": status, "errors": errors,
            "title_block": None, "geometry": None, "dimensions": [], "params": params, "tables": tables, "formulas": [], "text_chunks": []}


NO_UNITS = {"code": "units_not_in_file", "message": "units"}
CUT_NOTE = {"code": "table_truncated", "message": "Таблица «Материалы»: в документе первые 200 строк из 345"}
MANY = {"code": "table_truncated", "message": "И ещё 3 таких же примечаний"}
RAW_X = "по узлам: X от 0 до 120.5; единицы в файле не указаны"
# Форма ответа сервера: первые два значения — формат и программа, «Материалы» — строка на свойство, строк не больше 200
DOCS = {
    "f-inp": ("Балка.inp", doc("f-inp", "cae-inp", [param(i, *x) for i, x in enumerate([
        ("Формат", "Abaqus/CalculiX input (.inp)"), ("Программа", "Abaqus / CalculiX"), ("Узлов", 12345.0), ("Элементов", 6789.0), ("Элементы C3D10", 6789.0),
        ("Материалов", 100.0), ("Шагов расчёта", 1.0), ("Размер по X", 120.5, RAW_X)])],
        [table("materials", "Материалы", ["Материал", "Свойство", "Значения", "Точек", "Строка"],
               [[f"MAT-{i // 2}", "ELASTIC: E" if i % 2 == 0 else "ELASTIC: ν", "190000 … 210000 (T 20 … 400)" if i % 2 == 0 else "0.3", 3, 11 + i] for i in range(200)]),
         table("other", "Нагрузки и закрепления", ["Тип", "Шаг", "Цель", "Значения", "Карт", "Строка"], [["*CLOAD", "Шаг 1", "НАБОР-ТЕСТ-" + "Д" * 60, "2 = -100", 1, 900]])],
        [NO_UNITS, CUT_NOTE, MANY])),
    "f-part": ("Плита.bdf", doc("f-part", "cae-nastran", [param(0, "Узлов", 10.0)], [], [{"code": "limit_lines", "message": LIMIT}, NO_UNITS], "partial")),
    "f-vtu": ("Поле.vtu", doc("f-vtu", "cae-vtu", [param(0, "Узлов", 30.0), param(1, "Поле T (узлы): min", 20.0)],
        [table("other", "Поля", ["Поле", "Где", "Компонент", "min … max", "|v| min … max"], [["T", "узлы", 1, "20 … 400", None]])],
        [NO_UNITS, {"code": "pieces", "message": "Частей Piece: 3; узлы и ячейки — сумма по частям"}, {"code": "array_bad", "message": "Массив S: нет offset"}], "partial")),
    "f-none": ("Пустой.vtu", doc("f-none", "cae-vtu", [], [], [])),
}


def card(page, fid):
    row = page.locator(f"[data-file='{fid}']")
    row.locator("[data-open-card]").click()
    expect(row.locator("[data-cae-model]")).to_be_visible()
    return row


class CaeMock(FilesMock):
    def __init__(self, enabled):
        super().__init__()
        self.enabled = enabled
        self.files = [ufile(fid, name, Path(name).suffix, 90_000, "partial" if d["status"] == "partial" else "ready", "mesh", chunks=0) for fid, (name, d) in DOCS.items()]

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/user-files/formats":
            ext = [".pdf", ".step", *self.enabled]
            return self.ok(route, {"items": [{"ext": e, "enabled": True, "kind": "mesh" if e in CAE else None, "max_bytes": 10 ** 8} for e in ext], "enabled": ext, "max_bytes": 10 ** 8})
        m = re.fullmatch(r"/user-files/([^/]+)/document", path)
        return self.ok(route, DOCS[m[1]][1]) if m else super().handle(route)


def run_cards(p, lang, theme, width):
    browser, page = open_page(p, CaeMock(CAE), lang, theme, width)
    expect(page.locator("[data-cae-files]")).to_contain_text("INP, BDF, DAT, VTU")
    row = card(page, "f-inp")
    expect(row.locator("[data-kind-mesh]")).to_have_count(1)
    expect(row.locator("[data-counts]")).to_contain_text(KIND[lang])
    expect(row.get_by_role("heading", level=3)).to_contain_text(KIND[lang])
    expect(row.locator("[data-cae-param]")).to_have_count(8)
    text = row.locator("[data-cae-param]").nth(2).inner_text()
    assert NODES[lang] in text and re.sub(r"\D", "", text) == "12345", text
    expect(row.locator("[data-doc-note='units_not_in_file']")).to_have_text(UNITS[lang])
    expect(row.locator("[data-doc-warning]")).to_have_count(0)
    expect(row.locator("[data-doc-note='table_truncated']").first).to_contain_text(CUT[lang])
    expect(row.locator("[data-doc-note='table_truncated']").nth(1)).to_have_text(SAME[lang])
    expect(row.locator("[data-cae-param]").nth(4)).to_contain_text(TETS[lang])
    expect(row.locator("[data-cae-param]").nth(7)).to_have_attribute("title", re.compile("^" + re.escape(RAW_X)))
    tables = row.locator("[data-doc-table]")
    expect(tables).to_have_count(2)
    expect(tables.first.locator("tbody tr")).to_have_count(20)
    expect(tables.first.locator("figcaption")).to_contain_text("345")
    expect(row.locator("[data-rows-more]")).to_have_text([MORE[lang]])
    expect(row.locator("[data-to-lab], [data-confirm], [data-open-passport], [data-geometry], [data-extras-toggle]")).to_have_count(0)
    no_overflow(page)
    page.screenshot(path=str(OUT / f"cae-{lang}-{width}-{theme}.png"), full_page=True)
    row = card(page, "f-part")
    expect(row.locator("[data-doc-warning='limit_lines']")).to_contain_text(LIMIT)  # текст сервера, не код
    expect(row.locator("[data-doc-note='units_not_in_file']")).to_have_text(UNITS[lang])
    row = card(page, "f-vtu")
    expect(row.locator("[data-cae-param]").nth(1)).to_contain_text(FIELD[lang])
    expect(row.locator("[data-doc-note='pieces']")).to_contain_text(PIECES[lang])
    expect(row.locator("[data-doc-warning]")).to_have_count(1)
    expect(row.locator("[data-doc-warning='array_bad']")).to_contain_text("Массив S")
    if lang != "ru":
        text = page.locator("[data-file='f-inp'] th, [data-file='f-vtu'] th").all_inner_texts()
        assert not [x for x in text if re.search("[А-Яа-я]", x)], text
    expect(card(page, "f-none").locator("[data-cae-model] p")).to_be_visible()
    browser.close()
    print("ok cards", lang, width, theme, flush=True)


def run_upload(p):
    """Включён только .inp: он уходит на сервер, .bdf — «не читается»"""
    mock = CaeMock([".inp"])
    browser, page = open_page(p, mock, "ru", "light", 1440)
    expect(page.locator("[data-cae-files]")).not_to_contain_text("BDF")
    drop(page, ["Рама.inp", "Рама.bdf"])
    expect(page.locator("li[data-upload='error']")).to_have_count(1)
    expect(page.locator("li[data-upload='error']")).to_contain_text("Рама.bdf")
    for _ in range(100):
        if mock.held:
            break
        page.wait_for_timeout(50)
    assert [u["name"] for u in mock.uploads] == ["Рама.inp"], mock.uploads
    mock.release()
    browser.close()
    print("ok upload", flush=True)


def run_rejected(p):
    browser, page = open_page(p, CaeMock(CAE), "ru", "light", 1440)
    codes = iter(["signature_mismatch", "xml_dtd_not_allowed"])
    page.route("**/api/user-files", lambda route: route.fulfill(status=422, content_type="application/json",
               body=json.dumps({"detail": {"code": next(codes), "message": "x"}})) if route.request.method == "POST" else route.fallback())
    errors = page.locator("li[data-upload='error']")
    drop(page, ["Данные.dat"])
    expect(errors).to_have_count(1)
    expect(errors.first).to_contain_text("В файле .dat не узнаётся модель Nastran")
    drop(page, ["Поле.vtu"])
    expect(errors).to_have_count(2)
    expect(errors.first).to_contain_text("с объявлением DTD не принимается")
    browser.close()
    print("ok rejected", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_cards(p, "ru", "light", 1440)
        run_cards(p, "ru", "dark", 390)
        run_cards(p, "en", "dark", 1440)
        run_cards(p, "zh", "light", 390)
        run_upload(p)
        run_rejected(p)
    print("OK site_user_files_cae")
