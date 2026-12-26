"""T177: CDW, SPW, DXF и DWG в «Моих файлах» принимаются, только если сервер включил формат (GET /user-files/formats).

Случаи: формат включён (файлы уходят на POST /user-files, под зоной загрузки «Чертежи: …»);
формат выключен и ручки нет (404, как до T177): подсказка про PDF/STEP для CDW/SPW/DWG, «не читается» для DXF, на сервер ничего не уходит.
.m3d и .a3d закрыты всегда. .frw — как на сервере с флагом USER_FILES_READ_KOMPAS_FRW: при выключенном флаге
формата нет в ответе вовсе (подсказка КОМПАС, без загрузки), при включённом — принимается и виден в «Чертежи и спецификации». Лимит файла — max_bytes из ответа (у формата или общий), без ответа 100 МБ. Проверка на ru, en и zh.

    VITE_USER_FILES_ENABLED=1 npm run build && npx vite preview --port 4174 &
    SITE_E2E_URL_USER_FILES=http://localhost:4174 python3 e2e/site_user_files_formats.py [OUT_DIR]
"""
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_user_files import BASE, OUT, FilesMock, context, drop, drop_big, no_overflow  # noqa: E402

MB100 = 100 * 1024 * 1024
BASE_EXT = [".docx", ".pdf", ".xlsx", ".csv", ".step", ".stp", ".stl", ".3mf", ".obj"]
OPTIONAL = [".cdw", ".spw", ".dxf", ".dwg"]
DRAWINGS = ["Корпус форсунки.cdw", "Спецификация узла.spw", "Фланец.dxf", "План цеха.dwg"]
ALWAYS_CLOSED = ["Камера.m3d", "Сборка ТНА.a3d", "Эскиз.frw"]
TEXT = {
    "ru": {"drawings": "Чертежи и спецификации: CDW, SPW, DXF, DWG", "drawings_frw": "Чертежи и спецификации: CDW, SPW, FRW, DXF, DWG", "dxf": "Формат .dxf не читается"},
    "en": {"drawings": "Drawings and specifications: CDW, SPW, DXF, DWG", "drawings_frw": "Drawings and specifications: CDW, SPW, FRW, DXF, DWG", "dxf": "The .dxf format cannot be read"},
    "zh": {"drawings": "图纸和明细表：CDW, SPW, DXF, DWG", "drawings_frw": "图纸和明细表：CDW, SPW, FRW, DXF, DWG", "dxf": "无法读取 .dxf 格式"},
}


class FormatsMock(FilesMock):
    """mode: on — все четыре включены; off — выключены (с reason); none — ручки нет, 404 как у роутера без T177"""

    def __init__(self, mode, max_bytes=MB100, ext_max=None, frw=False, iges=False):
        super().__init__()
        self.mode = mode
        self.iges = iges
        self.frw = frw  # флаг сервера: при выключенном .frw в ответе нет совсем
        self.max_bytes = max_bytes
        self.ext_max = ext_max or {}  # свой лимит у отдельных форматов
        self.format_gets = 0

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/user-files/formats" and route.request.method == "GET":
            self.format_gets += 1
            if self.mode == "none":
                return self.err(route, 404, "not_found")
            on = self.mode == "on"
            items = [{"ext": e, "enabled": True, "kind": "note", "max_bytes": MB100} for e in BASE_EXT]
            items += [{"ext": e, "enabled": on, "kind": "drawing", "max_bytes": MB100,
                       **({} if on else {"reason": f"Файлы {e[1:].upper()} пока не читаются: пришлите PDF или STEP"})} for e in OPTIONAL]
            if self.frw:
                items += [{"ext": ".frw", "enabled": True, "kind": "drawing", "max_bytes": MB100}]
            items += [{"ext": e, "enabled": self.iges, "kind": "model3d", "max_bytes": MB100} for e in (".igs", ".iges")]
            items += [{"ext": ".xyz", "enabled": True, "kind": "model", "max_bytes": MB100}]  # чужой флаг — фронт его не трогает
            for i in items:
                i["max_bytes"] = self.ext_max.get(i["ext"], self.max_bytes)
            return self.ok(route, {"items": items, "enabled": [i["ext"] for i in items if i["enabled"]], "max_bytes": self.max_bytes})
        return super().handle(route)


def open_page(p, mode, lang, theme, width, **kw):
    mock = FormatsMock(mode, **kw)
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    expect(page.locator("[data-dropzone]:not([data-disabled])")).to_be_visible(timeout=15000)
    for _ in range(50):
        if mock.format_gets:
            break
        page.wait_for_timeout(100)
    assert mock.format_gets >= 1, "фронт не спросил GET /user-files/formats"
    page.wait_for_timeout(300)
    return browser, page, mock


def run_on(p, lang, theme, width, shot=False):
    browser, page, mock = open_page(p, "on", lang, theme, width)
    expect(page.locator("[data-optional-formats]")).to_have_text(TEXT[lang]["drawings"])
    drop(page, DRAWINGS)
    for _ in range(100):  # загрузки идут по одной; мок держит ответ — отпускаем
        if mock.held:
            mock.release()
        if len(mock.uploads) == len(DRAWINGS) and not mock.held:
            break
        page.wait_for_timeout(100)
    assert sorted(u["name"] for u in mock.uploads) == sorted(DRAWINGS), mock.uploads
    expect(page.locator("[data-closed-hint]")).to_have_count(0)
    expect(page.locator("li[data-upload='error']")).to_have_count(0)
    # Всегда закрытые КОМПАС-форматы — подсказка и без загрузки
    drop(page, ALWAYS_CLOSED)
    expect(page.locator("[data-closed-hint='kompas']")).to_have_count(3)
    assert len(mock.uploads) == len(DRAWINGS), mock.uploads
    no_overflow(page)
    if shot:
        page.locator("[data-dropzone]").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / f"t177-formats-on-{lang}-{width}-{theme}.png"))
    browser.close()
    print("ok on", lang, width, theme, flush=True)


def run_frw(p, lang, theme, width, shot=False):
    """Сервер включил чтение фрагментов КОМПАС: .frw в списке, уходит на POST /user-files; m3d/a3d — по-прежнему подсказка"""
    browser, page, mock = open_page(p, "on", lang, theme, width, frw=True)
    expect(page.locator("[data-optional-formats]")).to_have_text(TEXT[lang]["drawings_frw"])
    drop(page, ["Эскиз.frw"])
    for _ in range(100):
        if mock.held:
            mock.release()
        if mock.uploads and not mock.held:
            break
        page.wait_for_timeout(100)
    assert [u["name"] for u in mock.uploads] == ["Эскиз.frw"], mock.uploads
    expect(page.locator("[data-closed-hint]")).to_have_count(0)
    expect(page.locator("li[data-upload='error']")).to_have_count(0)
    drop(page, ["Камера.m3d", "Сборка ТНА.a3d"])
    expect(page.locator("[data-closed-hint='kompas']")).to_have_count(2)
    assert len(mock.uploads) == 1, mock.uploads
    no_overflow(page)
    if shot:
        page.locator("[data-dropzone]").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / f"frw-on-{lang}-{width}-{theme}.png"))
    browser.close()
    print("ok frw", lang, width, theme, flush=True)


def run_iges(p, lang, theme, width, shot=False):
    """Включён — строка «3D-модели» и загрузка; выключен — «не читается», на сервер ничего не уходит"""
    files = ["Кронштейн.igs", "Фланец.IGES"]
    line = {"ru": "3D-модели: IGS, IGES", "en": "3D models: IGS, IGES", "zh": "3D 模型：IGS, IGES"}[lang]
    browser, page, mock = open_page(p, "on", lang, theme, width, iges=True)
    expect(page.locator("[data-iges-models]")).to_have_text(line)
    drop(page, files)
    for _ in range(100):
        if mock.held:
            mock.release()
        if len(mock.uploads) == 2 and not mock.held:
            break
        page.wait_for_timeout(100)
    assert sorted(u["name"] for u in mock.uploads) == sorted(files), mock.uploads
    expect(page.locator("li[data-upload='error']")).to_have_count(0)
    no_overflow(page)
    if shot:
        page.locator("[data-dropzone]").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / f"iges-on-{lang}-{width}-{theme}.png"))
    browser.close()
    browser, page, mock = open_page(p, "on", lang, theme, width)
    expect(page.locator("[data-iges-models]")).to_have_count(0)
    drop(page, files)
    expect(page.locator("li[data-upload='error']")).to_have_count(2)
    page.wait_for_timeout(300)
    assert not mock.uploads, mock.uploads
    browser.close()
    print("ok iges", lang, width, theme, flush=True)


def run_iges_rejected(p):
    """Сервер отклонил двоичный IGES: понятная фраза вместо кода"""
    browser, page, mock = open_page(p, "on", "ru", "light", 1440, iges=True)
    page.route("**/api/user-files", lambda route: route.fulfill(status=422, content_type="application/json",
               body='{"detail": {"code": "iges_unsupported", "message": "binary"}}') if route.request.method == "POST" else route.fallback())
    drop(page, ["Двоичный.igs"])
    expect(page.locator("li[data-upload='error']")).to_contain_text("Сжатый или двоичный IGES не читается")
    browser.close()
    print("ok iges rejected", flush=True)


def run_off(p, mode, lang, theme, width, shot=False):
    browser, page, mock = open_page(p, mode, lang, theme, width)
    expect(page.locator("[data-optional-formats]")).to_have_count(0)
    drop(page, DRAWINGS)
    expect(page.locator("[data-closed-hint='kompas']")).to_have_count(2)  # CDW, SPW
    expect(page.locator("[data-closed-hint='nanocad']")).to_have_count(1)  # DWG
    err = page.locator("li[data-upload='error']")
    expect(err).to_have_count(1)
    expect(err.first).to_contain_text(TEXT[lang]["dxf"])
    expect(err.first).not_to_contain_text(".cdw")  # в списке «Подойдут» выключенных форматов нет
    page.wait_for_timeout(400)
    assert not mock.uploads, ("выключенный формат ушёл на сервер", mock.uploads)
    no_overflow(page)
    if shot:
        page.locator("[data-dropzone]").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / f"t177-formats-{mode}-{lang}-{width}-{theme}.png"))
    browser.close()
    print("ok", mode, lang, width, theme, flush=True)


def run_limit(p, lang, theme, width):
    """Лимит из ответа: общий max_bytes 20 МБ, у .dwg свой — 5 МБ; без ответа (404) — 100 МБ, как раньше"""
    mb = 1024 * 1024
    browser, page, mock = open_page(p, "on", lang, theme, width, max_bytes=20 * mb, ext_max={".dwg": 5 * mb})
    expect(page.locator("[data-dropzone]")).to_contain_text({"ru": "до 20 МБ каждый", "en": "up to 20 MB each"}[lang])
    drop_big(page, "Отчёт.pdf", 30 * mb)
    drop_big(page, "План.dwg", 8 * mb)
    drop_big(page, "Модель.step", 15 * mb)
    err = page.locator("li[data-upload='error']")
    expect(err).to_have_count(2)
    expect(err.filter(has_text="Отчёт.pdf")).to_contain_text({"ru": "Файл больше 20 МБ", "en": "The file is larger than 20 MB"}[lang])
    expect(err.filter(has_text="План.dwg")).to_contain_text({"ru": "Файл больше 5 МБ", "en": "The file is larger than 5 MB"}[lang])
    for _ in range(50):
        if mock.uploads:
            break
        page.wait_for_timeout(100)
    assert [u["name"] for u in mock.uploads] == ["Модель.step"], mock.uploads
    browser.close()
    browser, page, mock = open_page(p, "none", lang, theme, width)
    expect(page.locator("[data-dropzone]")).to_contain_text({"ru": "до 100 МБ каждый", "en": "up to 100 MB each"}[lang])
    drop_big(page, "Отчёт.pdf", 30 * mb)
    for _ in range(50):
        if mock.uploads:
            break
        page.wait_for_timeout(100)
    assert [u["name"] for u in mock.uploads] == ["Отчёт.pdf"], mock.uploads
    browser.close()
    print("ok limit", lang, width, theme, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_on(p, "ru", "light", 1440, shot=True)
        run_on(p, "ru", "dark", 390, shot=True)
        run_on(p, "en", "light", 1440, shot=True)
        run_on(p, "zh", "dark", 390)
        run_frw(p, "ru", "light", 1440, shot=True)
        run_frw(p, "ru", "dark", 390, shot=True)
        run_frw(p, "ru", "dark", 1440, shot=True)
        run_frw(p, "ru", "light", 390, shot=True)
        run_frw(p, "zh", "light", 1440)
        run_iges(p, "ru", "light", 1440, shot=True)
        run_iges(p, "en", "dark", 390, shot=True)
        run_iges(p, "zh", "light", 390)
        run_iges_rejected(p)
        run_off(p, "off", "ru", "light", 1440, shot=True)
        run_off(p, "off", "ru", "dark", 390, shot=True)
        run_off(p, "none", "ru", "light", 1440)
        run_off(p, "off", "en", "dark", 1440, shot=True)
        run_off(p, "none", "zh", "light", 390)
        run_limit(p, "ru", "light", 1440)
        run_limit(p, "en", "dark", 390)
    print("OK site_user_files_formats")
