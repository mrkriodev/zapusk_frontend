"""Лист показан не полностью (у листа КОМПАС в sheets[] паспорта: partial и not_shown), на мок-API.

    VITE_USER_FILES_ENABLED=1 VITE_PART_PASSPORT_ENABLED=1 npx vite build --outDir dist-part-passport
    npx vite preview --outDir dist-part-passport --port 4178 &
    python3 e2e/site_kompas_sheet_partial.py [OUT_DIR]

Сценарии:
  A. partial + not_shown 7 → над листом строка «Лист показан не полностью: не показано объектов — 7. Сверяйте с исходным
     чертежом.» (ru/en/zh); видна и после увеличения листа, не перекрыта кнопками масштаба, лист не наезжает на легенду,
     без прокрутки вбок на 390 px.
  B. Нет partial (старый ответ) → строки нет, лист как раньше.
  C. partial + not_shown 0 и partial без not_shown → строка без числа.
Скриншоты: ru 1440 светлая и 390 тёмная.
"""
import copy
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_part_passport import BASE, F_DXF, PassportMock, no_overflow, open_passport  # noqa: E402
from site_user_files import context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/kompas_sheet_partial")
OUT.mkdir(parents=True, exist_ok=True)

TEXT = {
    "ru": ("Лист показан не полностью: не показано объектов\u00a0—\u00a07. Сверяйте с исходным чертежом.",
           "Лист показан не полностью. Сверяйте с исходным чертежом."),
    "en": ("The sheet is not shown in full. Objects not shown:\u00a07. Check against the original drawing.",
           "The sheet is not shown in full. Check against the original drawing."),
    "zh": ("图纸显示不完整：有 7 个对象未显示。请与原始图纸核对。", "图纸显示不完整。请与原始图纸核对。"),
}


def mock_with(**fields):
    mock = PassportMock()
    doc = mock.docs[F_DXF]
    doc["sheets"] = [{**copy.deepcopy(s), **fields} for s in doc["sheets"]]
    return mock


def open_page(p, mock, lang="ru", theme="light", width=1440):
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{os.environ.get('BASE_PATH', BASE)}/account/knowledge")
    expect(page.locator(f"li[data-file='{F_DXF}']")).to_be_visible()
    open_passport(page)
    expect(page.locator("[data-sheet-view] img")).to_be_visible()
    return browser, page


def note(page):
    return page.locator("[data-sheet-view] [data-sheet-partial]")


def not_covered(page):
    """Строка целиком в окне и не под кнопками масштаба; лист не наезжает на легенду"""
    n = note(page).bounding_box()
    z = page.locator("[data-zoom-in]").bounding_box()
    vw = page.evaluate("window.innerWidth")
    assert n and n["x"] >= 0 and n["x"] + n["width"] <= vw + 1, n
    assert z and z["y"] >= n["y"] + n["height"] - 1, (n, z)
    v = page.locator("[data-sheet-viewport]").bounding_box()
    lg = page.locator("[data-sheet-legend]").bounding_box()
    assert v and lg and lg["y"] >= v["y"] + v["height"] - 1, ("легенда под листом", v, lg)


def run_partial(p, lang, theme="light", width=1440, shot=None):
    browser, page = open_page(p, mock_with(partial=True, not_shown=7), lang, theme, width)
    expect(note(page)).to_have_count(1)
    expect(note(page)).to_have_text(TEXT[lang][0])
    expect(note(page)).to_have_attribute("data-sheet-partial", "7")
    if lang != "zh":  # число не отрывается от тире или двоеточия при переносе
        assert "\u00a07" in note(page).text_content(), note(page).text_content()
    if width < 600:  # строка над листом не съедает область листа на телефоне
        h = page.locator("[data-sheet-viewport]").bounding_box()["height"]
        assert h >= VIEWPORT_390 - 2, f"область листа {h} < {VIEWPORT_390}"
    assert note(page).get_attribute("role") is None  # обычный текст, не тревога
    not_covered(page)
    no_overflow(page)
    if shot:
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"{shot}.png"))
    for _ in range(4):
        page.locator("[data-zoom-in]").click()
    expect(note(page)).to_be_visible()
    not_covered(page)
    browser.close()


VIEWPORT_390 = 0


def run_absent(p, width):
    global VIEWPORT_390
    browser, page = open_page(p, PassportMock(), "ru", "light", width)
    expect(page.locator("[data-sheet-partial]")).to_have_count(0)
    if width < 600:
        VIEWPORT_390 = page.locator("[data-sheet-viewport]").bounding_box()["height"]
    browser.close()


def run_unknown(p, lang, **fields):
    browser, page = open_page(p, mock_with(partial=True, **fields), lang)
    expect(note(page)).to_have_text(TEXT[lang][1])
    expect(note(page)).to_have_attribute("data-sheet-partial", "unknown")
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        run_absent(p, 390)  # высота области листа без строки — эталон для телефона
        run_partial(p, "ru", "light", 1440, shot="partial_ru_light_1440")
        run_partial(p, "ru", "dark", 390, shot="partial_ru_dark_390")
        run_partial(p, "en")
        run_partial(p, "zh")
        run_absent(p, 1440)
        for lang in ("ru", "en", "zh"):
            run_unknown(p, lang, not_shown=0)
        run_unknown(p, "ru")
        run_unknown(p, "ru", not_shown=None)
    print("site_kompas_sheet_partial: ok", OUT)
