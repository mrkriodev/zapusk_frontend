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
MORE = {"ru": "Ещё строк: 5", "en": "5 more rows", "zh": "还有 5 行"}
LIMIT = "Прочитаны первые 1000 строк, остальное пропущено"


def param(i, label, value):
    return {"value_id": f"params/{i}", "key": None, "label_raw": label, "value": value, "unit": None, "ref": {"block": f"строка {i + 1}"},
            "confidence": 0.95, "needs_confirm": False, "card": "main"}


def table(kind, title, header, rows):
    return {"kind": kind, "title": title, "header": header, "rows": rows, "units": [None] * len(header), "ref": {"block": "строка 9"}}


def doc(fid, params, tables, errors, status="ok"):
    return {"schema": "zapusk.doc/1", "file_id": fid, "kind": "mesh", "reader": {"name": "cae", "version": "1"}, "status": status, "errors": errors,
            "title_block": None, "geometry": None, "dimensions": [], "params": params, "tables": tables, "formulas": [], "text_chunks": []}


NO_UNITS = {"code": "units_not_in_file", "message": "units"}
DOCS = {
    "f-inp": ("Балка.inp", doc("f-inp", [param(i, *x) for i, x in enumerate([
        ("Программа", "Abaqus"), ("Узлов", 12345), ("Элементов", 6789), ("Элементов C3D10", 6789), ("Материалов", 25), ("Шагов расчёта", 1), ("Размер по X", 120.5)])],
        [table("materials", "Материалы", ["Имя", "E", "ν"], [[f"MAT-{i}", 210000 + i, 0.3] for i in range(25)]),
         table("other", "Нагрузки и закрепления", ["Тип", "Набор"], [["CLOAD", "НАБОР-ТЕСТ-" + "Д" * 60]])],
        [NO_UNITS])),
    "f-part": ("Плита.bdf", doc("f-part", [param(0, "Узлов", 10)], [], [{"code": "limit_lines", "message": LIMIT}, NO_UNITS], "partial")),
    "f-none": ("Пустой.vtu", doc("f-none", [], [], [])),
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
    expect(row.locator("[data-cae-param]")).to_have_count(7)
    text = row.locator("[data-cae-param]").nth(1).inner_text()
    assert NODES[lang] in text and re.sub(r"\D", "", text) == "12345", text
    expect(row.locator("[data-doc-note='units_not_in_file']")).to_have_text(UNITS[lang])
    expect(row.locator("[data-doc-warning]")).to_have_count(0)
    tables = row.locator("[data-doc-table]")
    expect(tables).to_have_count(2)
    expect(tables.first.locator("tbody tr")).to_have_count(20)
    expect(row.locator("[data-rows-more]")).to_have_text([MORE[lang]])
    expect(row.locator("[data-to-lab], [data-confirm], [data-open-passport], [data-geometry], [data-extras-toggle]")).to_have_count(0)
    no_overflow(page)
    page.screenshot(path=str(OUT / f"cae-{lang}-{width}-{theme}.png"), full_page=True)
    row = card(page, "f-part")
    expect(row.locator("[data-doc-warning='limit_lines']")).to_contain_text(LIMIT)  # текст сервера, не код
    expect(row.locator("[data-doc-note='units_not_in_file']")).to_have_text(UNITS[lang])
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
