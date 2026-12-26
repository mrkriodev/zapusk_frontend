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

CAD = [".prt", ".sldprt", ".sldasm", ".slddrw", ".grb"]
NONE = {"designation": None, "name": None, "mass_kg": None, "material": None}
ROWS = {
    "f-nx": ("Винт.prt", True, doc("f-nx", {**NONE, "name": "Винт опытный", "is_assembly": False})),
    "f-sw": ("Прихват.sldprt", True, doc("f-sw", {"designation": "ТЕСТ.02.001", "name": "Прихват", "mass_kg": 0.25, "material": "Сталь 20", "is_assembly": False})),
    "f-draw": ("Прихват.slddrw", True, doc("f-draw", {**NONE, "designation": "ТЕСТ.02.001", "is_assembly": None})),
    "f-tflex": ("Плита.grb", False, doc("f-tflex", {**NONE, "name": "Плита опытная", "mass_kg": 0.12, "is_assembly": None})),
}


class CadMock(FilesMock):
    def __init__(self, enabled):
        super().__init__()
        self.enabled = enabled
        self.files = [{**ufile(fid, name, Path(name).suffix, 90_000, "partial", d["kind"], chunks=0), "has_thumbnail": thumb, "read_at": "2026-01-01T00:00:00Z"}
                      for fid, (name, thumb, d) in ROWS.items()]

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
    expect(page.locator("[data-cad-files]")).to_contain_text("PRT, SLDPRT, SLDASM, SLDDRW, GRB")
    expect(page.locator("[data-kompas-models], [data-optional-formats]")).to_have_count(0)
    for fid, (_, thumb, d) in ROWS.items():
        row = card(page, fid)
        expect(row.locator("[data-doc-warning='geometry_not_read']")).to_have_text(PHRASE[lang])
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
