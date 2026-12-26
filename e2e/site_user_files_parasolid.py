"""Файлы Parasolid (.x_t, .x_b): формат включает сервер, в карточке — сведения из заголовка и подсказка про STEP.

    SITE_E2E_URL_USER_FILES=http://localhost:4174 python3 e2e/site_user_files_parasolid.py [OUT_DIR]

Все имена и числа вымышлены.
"""
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_user_files import OUT, FilesMock, drop, no_overflow, ufile  # noqa: E402
from site_user_files_kompas3d import card, doc, open_page  # noqa: E402

XT = [".x_t", ".x_b"]
STEP = {"ru": "Для размеров и 3D пришлите STEP", "en": "For dimensions and 3D, upload a STEP file", "zh": "如需尺寸和 3D 视图，请上传 STEP 文件"}
HEADER = {"ru": "Прочитан только заголовок файла, модель не читается", "en": "Only the file header was read; the model cannot be read", "zh": "仅读取了文件头，无法读取模型"}
VERSION = {"ru": "Версию Parasolid прочитать не удалось", "en": "The Parasolid version could not be read", "zh": "无法读取 Parasolid 版本"}
DATE = {"ru": "1 марта 2026", "en": "March 1, 2026", "zh": "2026年3月1日"}
BAD = "Заголовок Parasolid повреждён или обрывается"


def xt(fid, codes=(), **source):
    model = {"designation": None, "name": None, "mass_kg": None, "material": None, "is_assembly": None, "hints": ["send_step_for_3d", "unknown_hint"],
             "source": {"format": "parasolid", "encoding": None, "application": None, "kernel_version": None, "kernel_build": None, "schema_name": None,
                        "schema_version": None, "date": None, "date_raw": None, "units": "m", **source}}
    return doc(fid, model, [{"code": c, "message": "сообщение сервера"} for c in ("geometry_not_read", *codes)])


DOCS = {
    "f-text": ("Кронштейн.x_t", xt("f-text", encoding="text", application="TestCAD 1.0", kernel_version="34.00.000", kernel_build=3400000,
                                   schema_name="SCH_3400000_34000", schema_version=34000, date="2026-03-01", date_raw="1-mar-2026")),
    "f-bare": ("Опора.x_b", xt("f-bare", ["version_not_read"], encoding="bare_binary", date_raw="03/01/26")),
}


class XtMock(FilesMock):
    def __init__(self, enabled=True):
        super().__init__()
        self.enabled = enabled
        self.files = [{**ufile(fid, name, name[-4:], 90_000, "partial", "model3d", chunks=0), "has_thumbnail": False, "read_at": "2026-01-01T00:00:00Z"}
                      for fid, (name, _) in DOCS.items()]
        self.files.append({**ufile("f-bad", "Обрыв.x_t", ".x_t", 90, "error", None, error="header_invalid", chunks=0), "has_thumbnail": False})

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/user-files/formats":
            ext = [".pdf", ".step"] + (XT if self.enabled else [])
            return self.ok(route, {"items": [{"ext": e, "enabled": True, "max_bytes": 10 ** 8} for e in ext], "enabled": ext, "max_bytes": 10 ** 8})
        m = re.fullmatch(r"/user-files/([^/]+)/(document|thumbnail)", path)
        if m:
            assert m[2] == "document", "картинки у Parasolid нет"
            return self.ok(route, DOCS[m[1]][1])
        return super().handle(route)


def run_cards(p, lang, theme, width):
    browser, page = open_page(p, XtMock(), lang, theme, width)
    expect(page.locator("[data-parasolid-files]")).to_contain_text("X_T, X_B")
    common = "[data-model-picture], [data-geometry], [data-to-lab], [data-confirm], [data-open-passport]"
    bare = card(page, "f-bare")
    expect(bare.locator("[data-kompas-model]")).to_contain_text("03/01/26")  # дата не разобрана — как в файле
    expect(bare.locator("[data-doc-warning]")).to_have_text([HEADER[lang], VERSION[lang]])
    expect(bare.locator("[data-model-hint]")).to_have_text([STEP[lang]])
    expect(bare.locator(common)).to_have_count(0)
    text = card(page, "f-text")  # раскрыта одна карточка: прежняя свернулась
    for value in ("Parasolid XT", "TestCAD 1.0", "34.00.000", "SCH_3400000_34000", DATE[lang]):
        expect(text.locator("[data-kompas-model]")).to_contain_text(value)
    expect(text.locator("[data-doc-warning]")).to_have_text([HEADER[lang]])
    expect(text.locator("[data-model-hint]")).to_have_text([STEP[lang]])
    expect(text.locator(common)).to_have_count(0)
    if lang == "ru":
        expect(page.locator("[data-file='f-bad']")).to_contain_text(BAD)
    no_overflow(page)
    page.screenshot(path=str(OUT / f"parasolid-{lang}-{width}-{theme}.png"), full_page=True)
    browser.close()
    print("ok cards", lang, width, theme, flush=True)


def run_upload(p, enabled):
    """Включён — файл уходит на сервер; выключен — отказ до отправки, формата нет в подсказке."""
    mock = XtMock(enabled)
    browser, page = open_page(p, mock, "ru", "light", 1440)
    expect(page.locator("[data-parasolid-files]")).to_have_count(int(enabled))
    drop(page, ["Новая.x_t"])
    if enabled:
        for _ in range(100):
            if mock.held:
                break
            page.wait_for_timeout(50)
        assert [u["name"] for u in mock.uploads] == ["Новая.x_t"], mock.uploads
        mock.release()
    else:
        expect(page.locator("li[data-upload='error']")).to_contain_text("Формат .x_t не читается")
        assert not mock.uploads, mock.uploads
    browser.close()
    print("ok upload", enabled, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_cards(p, "ru", "light", 1440)
        run_cards(p, "en", "dark", 390)
        run_cards(p, "zh", "light", 390)
        run_upload(p, True)
        run_upload(p, False)
    print("OK site_user_files_parasolid")
