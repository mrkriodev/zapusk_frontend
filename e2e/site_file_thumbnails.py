"""Миниатюры и просмотр файлов в списках: PDF, DXF, КОМПАС, САПР, скан TIFF, фото; форматы без картинки — значок.

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    SITE_E2E_URL_USER_FILES=http://localhost:4174 python3 e2e/site_file_thumbnails.py [OUT_DIR]

Чертежи нарисованы здесь же, имена вымышлены.
"""
import re
import struct
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_user_files import BASE, OUT, FilesMock, context, no_overflow, ufile  # noqa: E402

SHEET = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" width="420" height="297"><g fill="none" stroke="#111">
<rect x="20" y="5" width="395" height="287"/><rect x="230" y="237" width="185" height="55"/><rect x="60" y="90" width="150" height="70" stroke-width="2"/>
<circle cx="310" cy="125" r="55" stroke-width="2"/><circle cx="310" cy="125" r="20"/><path d="M50 125H220M240 125H380M310 60V190" stroke-dasharray="12 3 2 3"/></g>
<text x="105" y="80" font-size="10">150</text><text x="250" y="270" font-size="14">ТЕСТ.01.001</text></svg>"""
NOTE_FILE = "Картинка сохранена в самом файле, мелкий текст на ней может не читаться."
NOTE_KOMPAS = "Лист построен без КОМПАС, часть линий и обозначений может быть не показана."
# id, имя, поля ответа, что показано в просмотре (None — просмотра нет), пояснение
ROWS = [
    ("pdf", "Плита.pdf", {"has_sheet": True}, "sheet", None),
    ("dxf", "Плита.dxf", {"has_sheet": True}, "sheet", None),
    ("cdw", "Плита.cdw", {"has_sheet": True, "has_thumbnail": True}, "sheet", NOTE_KOMPAS),
    ("frw", "Вид.frw", {"has_sheet": False, "has_thumbnail": True}, "embedded", NOTE_FILE),
    ("spw", "Редуктор.spw", {"has_sheet": True, "has_thumbnail": True}, "sheet", "Лист построен по строкам спецификации. Подписи не показаны, разбивка на листы может отличаться от файла."),
    ("sld", "Плита.sldprt", {"has_sheet": False, "has_thumbnail": True}, "embedded", NOTE_FILE),
    ("tif", "Скан.tif", {"has_sheet": True, "has_thumbnail": True}, "sheet", None),
    ("old", "Прежний.cdw", {"has_thumbnail": True}, "embedded", NOTE_FILE),  # сервер без has_sheet, лист не построен
    ("jpg", "Фото.jpg", {"view_url": "/v1/user-files/jpg/view"}, "file", None),
    ("stp", "Плита.step", {"has_sheet": False, "has_thumbnail": False}, None, None),
    ("stl", "Опора.stl", {"has_sheet": False, "has_thumbnail": True}, "embedded", "Картинка построена по 3D-модели из файла."),
    ("solid", "Штифт.prt", {"has_sheet": False, "has_thumbnail": True, "has_preview_mesh": True}, "embedded", NOTE_FILE),
    ("doc", "Записка.docx", {"has_sheet": False, "has_thumbnail": False}, None, None),
]


def stl_box():
    """Куб 20 мм в двоичном STL"""
    faces = []
    for axis in range(3):
        for side in (0, 20):
            quad = []
            for u, v in ((0, 0), (20, 0), (20, 20), (0, 20)):
                point = [u, v]
                point.insert(axis, side)
                quad.append(point)
            quad = quad if side else quad[::-1]
            normal = [0, 0, 0]
            normal[axis] = 1 if side else -1
            faces += [(normal, quad[0], quad[1], quad[2]), (normal, quad[0], quad[2], quad[3])]
    return b"\0" * 80 + struct.pack("<I", len(faces)) + b"".join(struct.pack("<12fH", *n, *a, *b, *c, 0) for n, a, b, c in faces)


class Mock(FilesMock):
    def __init__(self, small, photo):
        super().__init__()
        self.small, self.photo, self.asked = small, photo, []
        self.files = [{**ufile(fid, name, Path(name).suffix, 90_000, "partial", "drawing", chunks=0), "read_at": "2026-01-01T00:00:00Z", **extra}
                      for fid, name, extra, *_ in ROWS]

    def handle(self, route):
        if urlparse(route.request.url).path.endswith("/user-files/solid/preview-mesh"):
            return route.fulfill(status=200, content_type="model/stl", body=stl_box())
        m = re.fullmatch(r"(?:/api)?/user-files/([^/]+)/(thumbnail|view|sheets/[1-9])", urlparse(route.request.url).path)
        if not m:
            return super().handle(route)
        assert route.request.headers.get("authorization", "").startswith("Bearer "), "картинка запрошена без авторизации"
        self.asked.append((m[1], m[2]))
        if m[2].startswith("sheets/"):
            if m[1] == "old" or m[2] > "sheets/2":
                return self.err(route, 404, "sheet_not_found")
            return route.fulfill(status=200, content_type="image/svg+xml", body=SHEET)
        return route.fulfill(status=200, content_type="image/png", body=self.photo if m[2] == "view" else self.small)


def pictures(p):
    """Маленькая картинка из файла (305×216) и «фото»"""
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 305, "height": 216})
    small = SHEET.replace('width="420" height="297"', 'width="305" height="216"')
    page.set_content("<body style='margin:0'>" + small)
    small = page.screenshot()
    page.set_viewport_size({"width": 1200, "height": 800})
    page.set_content("<body style='margin:0;height:100vh;background:linear-gradient(135deg,#567,#cba)'>")
    photo = page.screenshot()
    browser.close()
    return small, photo


def run(p, pics, theme, width):
    mock = Mock(*pics)
    browser, ctx = context(p, "ru", theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    expect(page.locator("[data-file]")).to_have_count(len(ROWS), timeout=15000)
    for fid, name, _, source, note in ROWS:
        row = page.locator(f"[data-file='{fid}']")
        row.scroll_into_view_if_needed()
        if source is None:
            expect(row.locator("[data-open-preview], [data-file-thumbnail]")).to_have_count(0)
            continue
        img = row.locator("[data-file-thumbnail]")
        expect(img).to_be_visible()
        page.wait_for_function("(id) => document.querySelector(`[data-file='${id}'] [data-file-thumbnail]`)?.naturalWidth > 0", arg=fid)
        row.locator("[data-open-preview]").click()
        dialog = page.locator(f"[data-image-preview='{fid}']")
        if fid == "solid":  # есть 3D-модель: сначала она, картинка — по кнопке, и обратно
            solid = page.locator("[data-solid-preview='solid']")
            expect(solid).to_be_visible(timeout=15000)
            expect(page.get_by_text("Треугольников")).to_be_visible(timeout=15000)
            expect(dialog).to_have_count(0)
            page.screenshot(path=str(OUT / f"preview-solid-{width}-{theme}.png"))
            solid.locator("[data-show-picture]").click()
            dialog.locator("[data-show-solid]").click()
            expect(solid).to_be_visible()
            page.keyboard.press("Escape")
            expect(solid).to_have_count(0)
            row.locator("[data-open-preview]").click()
            solid.locator("[data-show-picture]").click()
        big = dialog.locator("[data-preview-img]")
        expect(big).to_have_attribute("data-preview-img", source)
        expect(dialog.locator("[data-preview-note]")).to_have_count(1 if note else 0)
        if note:
            expect(dialog.locator("[data-preview-note]")).to_have_text(note)
        page.wait_for_function("() => document.querySelector('[data-preview-img]')?.naturalWidth > 0")
        box = big.bounding_box()
        assert box["width"] >= min(width - 60, 600), (fid, box)
        assert box["y"] + box["height"] <= page.viewport_size["height"], (fid, box)
        if fid in ("pdf", "cdw", "frw"):
            page.screenshot(path=str(OUT / f"preview-{fid}-{width}-{theme}.png"))
        pages = dialog.locator("[data-preview-page]")
        if fid == "spw":  # два листа: вперёд, на последнем дальше некуда, назад
            expect(pages).to_have_text("Лист 1")
            ahead, back = dialog.get_by_role("button", name="Следующий лист"), dialog.get_by_role("button", name="Предыдущий лист")
            expect(back).to_be_disabled()
            ahead.click()
            expect(pages).to_have_text("Лист 2")
            expect(ahead).to_be_disabled()
            page.wait_for_function("() => document.querySelector('[data-preview-img]')?.naturalWidth > 0")
            page.screenshot(path=str(OUT / f"preview-spw-{width}-{theme}.png"))
            back.click()
            expect(pages).to_have_text("Лист 1")
        else:
            expect(pages).to_have_count(0)
        if fid == "cdw":
            dialog.hover()
            dialog.locator("[data-fullscreen-toggle]").click()
            expect(dialog.locator("[data-fullscreen='on']")).to_be_visible()
            full = big.bounding_box()
            assert full["width"] >= width - 40, full
            page.screenshot(path=str(OUT / f"preview-full-{width}-{theme}.png"))
            page.keyboard.press("Escape")
            if page.locator("[data-fullscreen='on']").count():
                dialog.locator("[data-fullscreen-toggle]").click()
            expect(dialog).to_be_visible()
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
    asked = set(mock.asked)
    assert ("frw", "sheets/1") not in asked and ("jpg", "thumbnail") not in asked, asked
    assert not [a for a in asked if a[0] in ("stp", "doc")], asked
    no_overflow(page)
    page.locator("[data-file]").first.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / f"file-thumbs-{width}-{theme}.png"), full_page=True)
    browser.close()
    print("ok", width, theme, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        pics = pictures(p)
        run(p, pics, "light", 1440)
        run(p, pics, "dark", 390)
    print("OK site_file_thumbnails")
