"""3D-модели КОМПАС (.m3d, .a3d): формат включает сервер, в карточке — свойства, картинка и состав, без переноса в расчёт.

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    SITE_E2E_URL_USER_FILES=http://localhost:4174 python3 e2e/site_user_files_kompas3d.py [OUT_DIR]

Все имена и числа вымышлены.
"""
import base64
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_user_files import BASE, OUT, FilesMock, context, drop, no_overflow, ufile  # noqa: E402

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
PHRASE = {
    "ru": "Свойства прочитаны, геометрия не читается; для 3D-просмотра и расчётов нужен STEP",
    "en": "Properties were read, geometry cannot be read; a STEP file is needed for the 3D view and calculations",
    "zh": "已读取属性，无法读取几何；三维查看和计算需要 STEP 文件",
}


def doc(fid, model, errors=()):
    return {"schema": "zapusk.doc/1", "file_id": fid, "kind": "model3d", "reader": {"name": "kompas-3d", "version": "1"}, "status": "partial",
            "errors": list(errors), "geometry": None, "title_block": None, "dimensions": [], "params": [], "tables": [], "formulas": [],
            "text_chunks": [], "model3d": {"density": None, "density_unit": None, "composition": [], "composition_truncated": False, **model}}


LONG = "ТЕСТ.01.024-" + "0123456789" * 9  # без пробелов: переносится внутри ячейки
PART, ASM, BARE = "f-part", "f-asm", "f-bare"
DOCS = {
    # код есть в errors — фраза не должна задвоиться
    PART: doc(PART, {"designation": "ТЕСТ.01.001", "name": "Втулка опорная", "mass_kg": 0.00042, "material": "Сталь 45 ГОСТ 1050-2013", "is_assembly": False},
              [{"code": "geometry_not_read", "message": "geometry"}]),
    ASM: doc(ASM, {"designation": "ТЕСТ.01.000 СБ", "name": "Узел опорный", "mass_kg": 12.3456, "material": None, "is_assembly": True, "composition_truncated": True,
                   "composition": [{"designation": f"ТЕСТ.01.{i:03}", "name": f"Деталь опытная {i}", "quantity": i, "mass_kg": 0.5 * i if i != 2 else None} for i in range(1, 24)]
                   + [{"designation": LONG, "name": "Прокладка уплотнительная " * 8, "quantity": 2, "mass_kg": 0.1}]}),
    BARE: doc(BARE, {"designation": None, "name": None, "mass_kg": None, "material": None, "is_assembly": False}),
}


class KompasMock(FilesMock):
    def __init__(self, enabled=True):
        super().__init__()
        self.enabled = enabled
        self.thumbs = []
        rows = [(PART, "Втулка.m3d", True), (ASM, "Узел.a3d", True), (BARE, "Пустая.m3d", False)]
        self.files = [{**ufile(fid, name, name[-4:], 90_000, "partial", "model3d", chunks=0), "has_thumbnail": thumb, "read_at": "2026-01-01T00:00:00Z"} for fid, name, thumb in rows]

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/user-files/formats":
            ext = [".pdf", ".step", ".cdw"] + ([".m3d", ".a3d"] if self.enabled else [])
            return self.ok(route, {"items": [{"ext": e, "enabled": True, "max_bytes": 10 ** 8} for e in ext], "enabled": ext, "max_bytes": 10 ** 8})
        m = re.fullmatch(r"/user-files/([^/]+)/(document|thumbnail)", path)
        if m and m[2] == "document":
            return self.ok(route, DOCS[m[1]])
        if m:
            assert route.request.headers.get("authorization", "").startswith("Bearer "), "картинка запрошена без авторизации"
            self.thumbs.append(m[1])
            if m[1] == ASM:
                return self.err(route, 404, "not_found")
            return route.fulfill(status=200, content_type="image/png", body=PNG)
        return super().handle(route)


def open_page(p, mock, lang, theme, width):
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    expect(page.locator("[data-dropzone]:not([data-disabled])")).to_be_visible(timeout=15000)
    return browser, page


def card(page, fid):
    row = page.locator(f"[data-file='{fid}']")
    row.locator("[data-open-card]").click()
    expect(row.locator("[data-kompas-model]")).to_be_visible()
    return row


def run_card(p, lang, theme, width):
    mock = KompasMock()
    browser, page = open_page(p, mock, lang, theme, width)
    expect(page.locator("[data-kompas-models]")).to_contain_text("M3D, A3D")
    expect(page.locator("[data-optional-formats]")).to_contain_text("CDW")
    expect(page.locator("[data-optional-formats]")).not_to_contain_text("M3D")

    row = card(page, PART)
    expect(row.locator("[data-doc-warning='geometry_not_read']")).to_have_count(1)
    expect(row.locator("[data-doc-warning='geometry_not_read']")).to_have_text(PHRASE[lang])
    model = row.locator("[data-kompas-model]")
    for text in ("ТЕСТ.01.001", "Втулка опорная", "Сталь 45 ГОСТ 1050-2013", "0,00042" if lang == "ru" else "0.00042"):
        expect(model).to_contain_text(text)
    expect(row.locator("[data-model-picture='ready'] img")).to_be_visible()
    expect(row.locator("[data-file-thumbnail]")).to_have_count(1)
    expect(row.locator("[data-model-composition]")).to_have_count(0)
    # Переноса в расчёт и паспорта у модели КОМПАС нет
    expect(row.locator("[data-to-lab], [data-confirm], [data-open-passport]")).to_have_count(0)
    no_overflow(page)
    page.screenshot(path=str(OUT / f"kompas3d-part-{lang}-{width}-{theme}.png"))

    row = card(page, ASM)  # фразы в errors нет — экран добавляет её сам
    expect(row.locator("[data-doc-warning='geometry_not_read']")).to_have_text(PHRASE[lang])
    expect(row.locator("[data-model-composition] tbody tr")).to_have_count(24)
    expect(row.locator("[data-model-composition] tbody tr").nth(1).locator("td").last).to_have_text("—")
    last = row.locator("[data-model-composition] tbody tr").last
    expect(last).to_contain_text(LONG)
    box = row.locator("[data-model-composition] [role='region']")
    extra = box.evaluate("e => e.scrollWidth - e.clientWidth")  # на 390 таблица и с короткими строками чуть шире и прокручивается сама
    assert extra <= (0 if width >= 640 else 120), f"длинное обозначение растянуло таблицу состава на {extra} px"
    expect(row.locator("[data-composition-truncated]")).to_be_visible()
    failed = row.locator("[data-model-picture='failed']")
    expect(failed).to_be_visible()
    if width < 640:
        assert failed.bounding_box()["height"] < 60, "плашка ошибки картинки занимает пустое место"
    expect(row.locator("[data-file-thumbnail]")).to_have_count(0)
    no_overflow(page)
    row.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / f"kompas3d-asm-{lang}-{width}-{theme}.png"))

    row = card(page, BARE)
    expect(row.locator("[data-model-picture]")).to_have_count(0)
    if lang == "ru":
        expect(row.locator("[data-kompas-model]")).to_contain_text("Свойства в файле не заполнены")
    assert mock.thumbs.count(PART) == 1 and BARE not in mock.thumbs, mock.thumbs
    browser.close()
    print("ok card", lang, width, theme, flush=True)


def run_upload(p, enabled):
    mock = KompasMock(enabled)
    browser, page = open_page(p, mock, "ru", "light", 1440)
    expect(page.locator("[data-optional-formats]")).to_be_visible()
    drop(page, ["Новая.m3d"])
    if enabled:
        for _ in range(100):
            if mock.held:
                break
            page.wait_for_timeout(50)
        assert [u["name"] for u in mock.uploads] == ["Новая.m3d"], mock.uploads
        mock.release()
        expect(page.locator("[data-closed-hint]")).to_have_count(0)
    else:
        expect(page.locator("[data-closed-hint='kompas']")).to_have_count(1)
        expect(page.locator("[data-kompas-models]")).to_have_count(0)
        assert not mock.uploads, mock.uploads
    browser.close()
    print("ok upload", enabled, flush=True)


def run_many(p):
    """60 файлов с картинками: грузятся только строки у экрана, показанные картинки не отзываются"""
    mock = KompasMock()
    mock.files = [{**mock.files[0], "id": f"f-many-{i}", "name": f"Втулка {i}.m3d"} for i in range(60)]
    browser, page = open_page(p, mock, "ru", "light", 1440)
    rows = page.locator("[data-file]")
    expect(rows).to_have_count(60)
    expect(rows.first.locator("[data-file-thumbnail]")).to_be_visible()
    page.wait_for_timeout(300)
    assert len(mock.thumbs) < 30, f"миниатюры грузятся не лениво: {len(mock.thumbs)}"
    broken = """() => Promise.all([...document.querySelectorAll('[data-file-thumbnail]')].map(
        (i) => fetch(i.src).then(() => false, () => true))).then((r) => r.filter(Boolean).length)"""
    for i in [*range(0, 60, 5), 59, 30, 0]:
        rows.nth(i).scroll_into_view_if_needed()
        expect(rows.nth(i).locator("[data-file-thumbnail]")).to_be_visible()
        assert page.evaluate(broken) == 0, f"у строки {i} отозвана показанная картинка"
    assert len(set(mock.thumbs)) == 60, len(set(mock.thumbs))
    browser.close()
    print("ok many", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_card(p, "ru", "light", 1440)
        run_card(p, "ru", "dark", 390)
        run_card(p, "en", "dark", 1440)
        run_card(p, "zh", "light", 390)
        run_many(p)
        run_upload(p, True)
        run_upload(p, False)
    print("OK site_user_files_kompas3d")
