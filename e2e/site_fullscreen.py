"""«На весь экран» у чертежей и картинок, на мок-API.

    VITE_USER_FILES_ENABLED=1 VITE_PART_PASSPORT_ENABLED=1 VITE_STUDIO_SHEETS_ENABLED=1 npx vite build --outDir dist-studio-sheets
    npx vite preview --outDir dist-studio-sheets --port 4179 &
    python3 e2e/site_fullscreen.py [OUT_DIR]

Сценарии (настоящий полный экран браузера и запасной — без Fullscreen API, как на iPhone):
  A. Технический паспорт: кнопка раскрывает лист на весь экран, лист вписан целиком, рамки и масштаб работают;
     выбранная раньше рамка лист не увеличивает; Tab не уходит под лист; Esc возвращает паспорт, а не закрывает его.
  B. «Лист» Студии: то же; клик по рамке на полном экране выбирает значение.
  C. Миниатюра КОМПАС: картинка во весь экран без обрезки, повторное нажатие возвращает.
Скриншоты: 1440 светлая, 390 тёмная.
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_part_passport as pp  # noqa: E402
from site_studio_sheets import BASE, F_CDW, StudioMock, open_studio, win  # noqa: E402
from site_user_files import context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/fullscreen")
OUT.mkdir(parents=True, exist_ok=True)
NO_API = "Element.prototype.requestFullscreen = undefined; Element.prototype.webkitRequestFullscreen = undefined;"


def covers(page, loc):
    """Блок закрывает всё окно, и сверху лежит именно он"""
    page.wait_for_timeout(300)
    b = loc.bounding_box()
    w, h = page.evaluate("[innerWidth, innerHeight]")
    assert b and abs(b["x"]) <= 1 and abs(b["y"]) <= 1 and abs(b["width"] - w) <= 2 and abs(b["height"] - h) <= 2, (b, w, h)
    top = loc.evaluate("el => [[5,5],[innerWidth-5,5],[5,innerHeight-5],[innerWidth/2,innerHeight/2]].every(([x,y]) => el.contains(document.elementFromPoint(x,y)))")
    assert top, "поверх блока что-то лежит"


def native(page):
    return page.evaluate("document.fullscreenElement !== null")


def whole_sheet(page, sheet):
    """Лист не вылезает за область просмотра и занимает её по одной из сторон"""
    v = sheet.locator("[data-sheet-viewport]").bounding_box()
    boxes = [r.bounding_box() for r in sheet.locator("[data-box]").all()]
    for b in boxes:
        assert b["x"] >= v["x"] - 1 and b["x"] + b["width"] <= v["x"] + v["width"] + 1, (b, v)
        assert b["y"] >= v["y"] - 1 and b["y"] + b["height"] <= v["y"] + v["height"] + 1, (b, v)


def sheet_case(page, root, tag, api):
    sheet = root.locator("[data-sheet-view]")
    btn = sheet.locator("[data-fullscreen-toggle]")
    expect(sheet.locator("img")).to_be_visible()
    expect(btn).to_have_attribute("aria-label", "На весь экран")
    small = sheet.bounding_box()
    btn.click()
    expect(sheet).to_have_attribute("data-fullscreen", "on")
    covers(page, sheet)
    assert native(page) == api, (native(page), api)
    whole_sheet(page, sheet)
    page.screenshot(path=str(OUT / f"{tag}.png"))
    expect(btn).to_have_attribute("aria-label", "Выйти из полного экрана")
    for _ in range(7):  # Tab ходит по кругу внутри листа
        page.keyboard.press("Tab")
        assert sheet.evaluate("el => el.contains(document.activeElement)"), "Tab ушёл под лист"
    box = sheet.locator(f"[data-box='{pp.dia_id()}']")
    before = box.bounding_box()["width"]
    sheet.locator("[data-zoom-in]").click()
    page.wait_for_timeout(150)
    assert box.bounding_box()["width"] > before * 1.2
    sheet.locator("[data-zoom-fit]").click()
    page.wait_for_timeout(150)
    assert abs(box.bounding_box()["width"] - before) < before * 0.05
    page.keyboard.press("Escape")
    expect(sheet).to_have_attribute("data-fullscreen", "off")
    page.wait_for_timeout(300)
    assert not native(page)
    expect(root).to_be_visible()  # Esc закрыл полный экран, а не окно
    now = sheet.bounding_box()
    assert abs(now["width"] - small["width"]) <= 2 and abs(now["height"] - small["height"]) <= 2, (now, small)
    whole_sheet(page, sheet)
    return sheet, btn


def run(p, theme, width, api):
    browser, ctx = context(p, "ru", theme, width)
    if not api:
        ctx.add_init_script(NO_API)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    StudioMock().install(page)
    page.goto(f"{BASE}/account/knowledge")
    tag = f"{theme}_{width}_{'api' if api else 'css'}"
    # A
    pp.open_passport(page)
    m = pp.modal(page)
    sheet_case(page, m, f"passport_{tag}", api)
    m.locator(f"li[data-item='{pp.dia_id()}'] [data-item-goto], li[data-item='{pp.dia_id()}']").first.click()
    sheet, btn = sheet_case(page, m, f"passport_selected_{tag}", api)
    page.keyboard.press("Escape")
    expect(m).to_have_count(0)
    # B
    open_studio(page, pp.F_DXF)
    sheet, btn = sheet_case(page, win(page), f"studio_{tag}", api)
    btn.click()
    sheet.locator(f"[data-box='{pp.dia_id()}']").click(position={"x": 8, "y": 8})  # середину закрывает соседняя рамка
    expect(sheet.locator(f"[data-box='{pp.dia_id()}']")).to_have_attribute("data-selected", "true")
    expect(sheet).to_have_attribute("data-fullscreen", "on")
    btn.click()
    expect(sheet).to_have_attribute("data-fullscreen", "off")
    page.keyboard.press("Escape")
    expect(win(page)).to_have_count(0)
    # C
    open_studio(page, F_CDW)
    pic = win(page).locator("[data-kompas-thumb='ok'] [data-fullscreen]")
    pic.locator("[data-fullscreen-toggle]").click()
    covers(page, pic)
    i = pic.locator("img").bounding_box()
    w, h = page.evaluate("[innerWidth, innerHeight]")
    assert i["width"] >= w - 20 and i["height"] >= h - 20, (i, w, h)
    page.screenshot(path=str(OUT / f"kompas_{tag}.png"))
    pic.locator("[data-fullscreen-toggle]").click()
    expect(pic).to_have_attribute("data-fullscreen", "off")
    expect(win(page)).to_be_visible()
    assert not errors, errors
    browser.close()
    print("ok", tag)


if __name__ == "__main__":
    with sync_playwright() as p:
        run(p, "light", 1440, True)
        run(p, "dark", 390, True)
        run(p, "light", 1440, False)
        run(p, "dark", 390, False)
    print("ВСЁ ОК")
