"""Студия в окне просмотра модели (ТЗ §8): панель инструментов и точка расширения.

    npm run build && npx vite preview --port 4791 --strictPort &
    BASE=http://localhost:4791 python3 e2e/site_studio.py [OUT_DIR]

Окно открывается из «Моих объектов» (/profile) на мок-API (e2e/site_mock_api.py, STL /tmp/test_chamber.stl).
Проверки: окно и 3D-сцена открываются, слой подписей есть, вкладки инструментов показаны только если инструменты
зарегистрированы (src/viewer/studio/tools/*.tool.ts); у каждой вкладки открывается и закрывается панель (Escape сначала
закрывает инструмент, потом окно). Скриншоты: компьютер (1440) и телефон (390), светлая и тёмная тема.
Функции open_viewer / shot переиспользуют сценарии отдельных инструментов (T119–T121).
"""
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from selectbox_pick import pick as sb_pick  # noqa: E402
from site_mock_api import SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
STL = os.environ.get("STL", "/tmp/test_chamber.stl")
# Незамкнутая сетка для проверки T121: та же камера без нескольких треугольников (создаётся сценарием)
OPEN_STL = os.environ.get("OPEN_STL", str(Path(__file__).parent / "out" / "open_chamber.stl"))
TITLE = "Камера сгорания ЖРД 2 кН"
VIEWPORTS = {"desktop": {"width": 1440, "height": 900}, "phone": {"width": 390, "height": 844}}


def new_page(browser, viewport="desktop", theme="light", lang="ru", stl=None):
    ctx = browser.new_context(viewport=VIEWPORTS[viewport], device_scale_factor=1, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock = SiteMock(stl_path=stl or STL)
    mock.install(page)
    return page, mock, errors


def open_viewer(page, title=TITLE):
    page.goto(BASE + "/profile")
    page.get_by_role("button", name=f"Просмотр 3D модели «{title}»").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.locator("#stl-viewer-title")).to_have_text(title)
    expect(dialog.locator("canvas")).to_be_visible(timeout=20000)
    expect(dialog.locator("[data-viewer-overlay]")).to_have_count(1)
    page.wait_for_timeout(600)
    return dialog


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"))


def canvas_point(dialog, fx, fy):
    """Точка холста: смещение от центра в долях высоты холста (модель отцентрована и вписана по высоте)"""
    box = dialog.locator("canvas").bounding_box()
    h = box["height"]
    return box["x"] + box["width"] / 2 + fx * h, box["y"] + h / 2 + fy * h


def click_model(page, dialog, fx, fy):
    x, y = canvas_point(dialog, fx, fy)
    page.mouse.move(x, y)
    page.wait_for_timeout(120)
    page.mouse.click(x, y)
    page.wait_for_timeout(120)


def number(text):
    m = re.search(r"-?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?", text)
    return float(re.sub(r"[\s\u00a0\u202f]", "", m.group(0)).replace(",", "."))


def measure_scenario(page, dialog, viewport, theme):
    """T119: расстояние, угол, радиус; перетаскивание не ставит точку; удаление"""
    dialog.locator("[data-studio-tool='measure']").click()
    panel = dialog.locator("[data-studio-panel='measure']")
    expect(panel.locator("[data-measure-hint]")).to_contain_text("Точка 1 из 2")
    results = panel.locator("[data-measure-result]")
    # Перетаскивание (вращение) точку не ставит
    x, y = canvas_point(dialog, 0, 0.15)
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x + 60, y + 10, steps=5); page.mouse.up()
    expect(panel.locator("[data-measure-hint]")).to_contain_text("Точка 1 из 2")
    page.get_by_role("button", name="Исходный вид").click()
    page.wait_for_timeout(300)
    # Расстояние по вертикали цилиндрической части
    click_model(page, dialog, 0, 0.08)
    expect(panel.locator("[data-measure-hint]")).to_contain_text("Точка 2 из 2")
    click_model(page, dialog, 0, 0.28)
    expect(results).to_have_count(1)
    dist = number(results.nth(0).locator("[data-measure-value]").inner_text())
    assert 10 < dist < 120, dist
    expect(results.nth(0)).to_contain_text("ΔZ")
    # Радиус по трём точкам на цилиндре (без привязки): ожидаем R ≈ 27 мм у цилиндра Ø≈54
    panel.get_by_label("Привязка к вершинам и рёбрам").uncheck()
    panel.locator("[data-measure-mode='radius']").click()
    for fx in (-0.08, 0, 0.08):
        click_model(page, dialog, fx, 0.2)
    expect(results).to_have_count(2)
    r = number(results.nth(1).locator("[data-measure-value]").inner_text())
    assert 18 < r < 40, r
    # Угол с привязкой
    panel.get_by_label("Привязка к вершинам и рёбрам").check()
    panel.locator("[data-measure-mode='angle']").click()
    for fx, fy in ((-0.08, 0.12), (0, 0.24), (0.08, 0.12)):
        click_model(page, dialog, fx, fy)
    expect(results).to_have_count(3)
    a = number(results.nth(2).locator("[data-measure-value]").inner_text())
    assert 0 < a < 180, a
    expect(dialog.locator("[data-measure-label]")).to_have_count(3)
    page.mouse.move(*canvas_point(dialog, 0.3, 0.45))
    page.wait_for_timeout(300)
    shot(page, f"measure-{viewport}-{theme}")
    # Удаление одного и всех
    panel.get_by_role("button", name="Удалить измерение 3").click()
    expect(results).to_have_count(2)
    panel.get_by_role("button", name="Удалить все измерения").click()
    expect(results).to_have_count(0)
    expect(dialog.locator("[data-measure-label]")).to_have_count(0)
    print("  measure: distance", dist, "radius", r, "angle", a)
    page.keyboard.press("Escape")
    expect(panel).to_have_count(0)


def section_scenario(page, dialog, viewport, theme):
    """T120: сечение Z = 30 мм (кольцо R30/r27 → ≈536 мм², 60 × 60 мм), ось X, произвольная плоскость, другая сторона"""
    dialog.locator("[data-studio-tool='section']").click()
    panel = dialog.locator("[data-studio-panel='section']")
    area = panel.locator("[data-section-value='area']")
    bounds = panel.locator("[data-section-value='bounds']")
    expect(panel.locator("[data-section-axis='z']")).to_have_attribute("aria-checked", "true")
    expect(area).to_contain_text("мм²")
    offset = panel.locator("[data-section-input='offset']")
    offset.fill("30")
    expect(offset).to_have_value("30")
    a = number(area.inner_text())
    assert abs(a - 537.2) < 537.2 * 0.02, a
    expect(bounds).to_have_text(re.compile(r"60,0 × 60,0 мм"))
    page.wait_for_timeout(300)
    shot(page, f"section-z-{viewport}-{theme}")
    panel.locator("[data-section-axis='x']").click()
    expect(panel.locator("[data-section-axis='x']")).to_have_attribute("aria-checked", "true")
    expect(panel.locator("[data-section-axis='z']")).to_have_attribute("aria-checked", "false")
    ax = number(area.inner_text())
    assert ax > 1000, ax  # продольное сечение через ось
    page.wait_for_timeout(300)
    page.mouse.move(*canvas_point(dialog, 0.45, 0.45))
    page.wait_for_timeout(500)
    shot(page, f"section-x-{viewport}-{theme}")
    panel.locator("[data-section-flip]").click()
    expect(panel.locator("[data-section-flip]")).to_have_attribute("aria-pressed", "true")
    assert number(area.inner_text()) == ax  # другая сторона — та же площадь
    panel.locator("[data-section-axis='free']").click()
    expect(panel.locator("[data-section-range='tilt']")).to_be_visible()
    panel.locator("[data-section-input='tilt']").fill("60")
    af = number(area.inner_text())
    assert af > 0, af
    panel.get_by_label("Заливка среза").uncheck()
    panel.locator("[data-section-input='offset']").fill("-500")
    expect(panel.locator("[data-section-input='offset']")).not_to_have_value("-500")
    print("  section: z30", a, "x", ax, "free", af)
    page.keyboard.press("Escape")
    expect(panel).to_have_count(0)


def props_scenario(page, dialog, viewport, theme):
    """T121: камера замкнута, V ≈ 86 653 мм³ (аналитически 86 793), масса по справочнику и своей плотности"""
    page.evaluate("localStorage.removeItem('zapusk.studio.material')")
    dialog.locator("[data-studio-tool='props']").click()
    panel = dialog.locator("[data-studio-panel='props']")
    val = lambda key: panel.locator(f"[data-props-value='{key}']")
    expect(panel.locator("[data-props-closed]")).to_have_attribute("data-props-closed", "yes")
    expect(val("volume")).to_have_text(re.compile(r"86,65 см³"))
    expect(val("area")).to_contain_text("см²")
    expect(val("centroid")).to_have_text(re.compile(r"^0,00; 0,00; 90,8\d$"))
    cz = float(val("centroid").inner_text().split(";")[2].strip().replace(",", "."))
    assert abs(cz - 90.82) < 0.05, cz
    expect(val("size")).to_have_text("80,0 × 80,0 × 185,0 мм")
    # По умолчанию — первый «по умолчанию для сплава» (IN-01, 8220 кг/м³): 86 653,4e-9 · 8220 = 712,3 г
    expect(panel.locator("[data-props-material]")).to_have_value("IN-01")
    expect(val("mass")).to_have_text("712,3 г")
    sb_pick(page, panel.locator("[data-props-material]"), "CU-05")  # свой список мышью: optgroup, длинный список
    # Escape закрывает только список: панель «Свойства» и окно Студии остаются (без списка Escape закрыл бы панель)
    panel.locator("[data-props-material]").click()
    lb = page.locator("[data-select-list]")
    expect(lb).to_be_visible()
    # optgroup — role=group с именем (заголовок группы), варианты внутри групп
    groups = lb.get_by_role("group")
    assert groups.count() >= 2, "нет групп сплавов"
    names = groups.evaluate_all("gs => gs.map(g => document.getElementById(g.getAttribute('aria-labelledby'))?.textContent.trim() || '')")
    assert all(names), names
    expect(lb.get_by_role("group", name=names[0], exact=True)).to_have_count(1)
    assert groups.first.get_by_role("option").count() >= 1
    assert lb.locator("[role=presentation]").count() == 0
    page.keyboard.press("Escape")
    expect(lb).to_have_count(0)
    expect(panel.locator("[data-props-material]")).to_be_visible()
    expect(panel.locator("[data-props-material]")).to_have_value("CU-05")
    expect(val("mass")).to_have_text("766,0 г")
    source = panel.locator("[data-props-source] a").first
    expect(source).to_have_attribute("href", re.compile(r"^https://"))
    expect(panel.locator("[data-props-source]")).to_contain_text("CU-05")
    full = "CuCrZr — EOS M 400, 80 мкм, старение на прочность, CU-05"
    expect(panel.locator("[data-props-material]")).to_have_attribute("title", full)
    expect(panel.locator("[data-props-material-name]")).to_have_text(full)
    overflow = panel.locator("[data-props-material]").evaluate("e => getComputedStyle(e).textOverflow")
    assert overflow == "ellipsis", overflow
    expect(dialog.locator("[data-props-label='centroid']")).to_have_count(1)
    page.wait_for_timeout(300)
    shot(page, f"props-{viewport}-{theme}")
    panel.locator("[data-props-material]").select_option("custom")
    panel.locator("[data-props-density]").fill("1000")
    expect(val("mass")).to_have_text("86,7 г")
    # Выбор запоминается
    panel.locator("[data-props-material]").select_option("TI-01")
    page.keyboard.press("Escape")
    expect(panel).to_have_count(0)
    expect(dialog.locator("[data-props-label]")).to_have_count(0)
    dialog.locator("[data-studio-tool='props']").click()
    expect(panel.locator("[data-props-material]")).to_have_value("TI-01")
    print("  props: closed, V 86,65 cm3, cz", cz)
    page.keyboard.press("Escape")


def boxes_overlap(a, b, gap=0):
    return a["x"] < b["x"] + b["width"] + gap and a["x"] + a["width"] + gap > b["x"] and \
        a["y"] < b["y"] + b["height"] + gap and a["y"] + a["height"] + gap > b["y"]


def fixes_scenario(page, dialog, viewport, theme):
    """Замечания живой проверки: вкладки помещаются; подписи близких измерений не налезают;
    измерения переживают изменение размера окна и закрываются вместе с окном"""
    d = dialog.bounding_box()
    tabs = dialog.get_by_role("tab")
    for i in range(tabs.count()):
        b = tabs.nth(i).bounding_box()
        assert b["x"] >= d["x"] - 0.5 and b["x"] + b["width"] <= d["x"] + d["width"] + 0.5, (i, b, d)
        assert tabs.nth(i).get_attribute("title"), i
    dialog.locator("[data-studio-tool='measure']").click()
    panel = dialog.locator("[data-studio-panel='measure']")
    results = panel.locator("[data-measure-result]")
    # Режим, выбранный в прошлый раз, сохраняется, пока окно открыто
    expect(panel.locator("[data-measure-mode='angle']")).to_have_attribute("aria-checked", "true")
    panel.locator("[data-measure-mode='distance']").click()
    page.get_by_role("button", name="Исходный вид").click()
    page.wait_for_timeout(300)
    # Четыре близких расстояния — подписи стоят почти в одной точке
    for k in range(4):
        click_model(page, dialog, -0.02 + 0.01 * k, 0.1)
        click_model(page, dialog, 0.02 + 0.01 * k, 0.16)
    expect(results).to_have_count(4)
    labels = dialog.locator("[data-measure-label]")
    expect(labels).to_have_count(4)
    page.wait_for_timeout(300)
    rects = [labels.nth(i).bounding_box() for i in range(4)]
    bad = [(i, j) for i in range(4) for j in range(i + 1, 4) if boxes_overlap(rects[i], rects[j])]
    assert not bad, (bad, rects)
    # К сдвинутым подписям тянутся выноски
    moved = dialog.locator("[data-measure-label][data-label-moved]").count()
    assert moved >= 1, moved
    expect(dialog.locator("[data-studio-leaders]")).to_have_count(1)
    assert int(dialog.locator("[data-studio-leaders]").get_attribute("data-leaders")) >= 1
    # Панель прокручивается до конца над футером: последняя строка видна целиком
    scroll = dialog.locator("[data-studio-panel-scroll]")
    scroll.evaluate("el => { el.scrollTop = el.scrollHeight; }")
    page.wait_for_timeout(200)
    sb = scroll.bounding_box()
    last = scroll.evaluate("el => { const r = el.firstElementChild.getBoundingClientRect(); return r.bottom; }")
    assert last <= sb["y"] + sb["height"] + 0.5, (last, sb)
    expect(scroll).to_have_attribute("data-more", "no")
    shot(page, f"fixes-panel-end-{viewport}-{theme}")
    scroll.evaluate("el => { el.scrollTop = 0; }")
    page.wait_for_timeout(200)
    shot(page, f"fixes-labels-{viewport}-{theme}")
    if viewport == "desktop" and theme == "light":
        # Изменение размера окна, в том числе через границу телефонной раскладки
        for w, h in ((1200, 800), (900, 800), (390, 844), (1440, 900)):
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(500)
            expect(dialog.locator("[data-studio-panel='measure']")).to_be_visible()
            expect(dialog.locator("[data-studio-panel='measure'] [data-measure-result]")).to_have_count(4)
            expect(dialog.locator("[data-measure-label]")).to_have_count(4)
        # Явное закрытие окна сбрасывает инструменты
        dialog.get_by_role("button", name="Закрыть").first.click()
        expect(page.get_by_role("dialog")).to_have_count(0)
        dialog = open_viewer(page)
        expect(dialog.locator("[data-studio-panel]")).to_have_count(0)
        dialog.locator("[data-studio-tool='measure']").click()
        expect(dialog.locator("[data-studio-panel='measure'] [data-measure-result]")).to_have_count(0)
        print("  fixes: resize keeps 4 measurements, close resets")
    else:
        panel.get_by_role("button", name="Удалить все измерения").click()
    page.keyboard.press("Escape")
    expect(dialog.locator("[data-studio-panel]")).to_have_count(0)
    print("  fixes: tabs fit, labels apart", viewport, theme)


SCENARIOS = {"measure": measure_scenario, "section": section_scenario, "props": props_scenario, "fixes": fixes_scenario}


def extra_checks(browser):
    """Справочник недоступен — своя плотность; английский интерфейс; открытая сетка"""
    page, mock, errors = new_page(browser, "desktop", "light")
    mock.materials_ok = False
    dialog = open_viewer(page)
    dialog.locator("[data-studio-tool='props']").click()
    panel = dialog.locator("[data-studio-panel='props']")
    expect(panel.get_by_role("alert")).to_contain_text("Справочник материалов недоступен")
    panel.locator("[data-props-material]").select_option("custom")
    panel.locator("[data-props-density]").fill("2700")
    expect(panel.locator("[data-props-value='mass']")).to_have_text("234,0 г")
    shot(page, "props-materials-error-desktop-light")
    page.context.close()

    page, mock, errors = new_page(browser, "desktop", "dark", lang="en")
    page.goto(BASE + "/profile")
    page.get_by_role("button", name=re.compile("3D")).first.click()
    dialog = page.get_by_role("dialog")
    expect(dialog.locator("canvas")).to_be_visible(timeout=20000)
    dialog.locator("[data-studio-tool='props']").click()
    panel = dialog.locator("[data-studio-panel='props']")
    expect(panel).to_contain_text("The mesh is closed")
    expect(panel.locator("[data-props-value='mass']")).to_have_text("712.3 g")
    expect(dialog.get_by_role("tab", name="Measure")).to_be_visible()
    page.wait_for_timeout(300)
    shot(page, "props-en-desktop-dark")

    page.context.close()

    if os.path.exists(OPEN_STL):
        page, mock, errors = new_page(browser, "desktop", "light", stl=OPEN_STL)
        dialog = open_viewer(page)
        dialog.locator("[data-studio-tool='props']").click()
        panel = dialog.locator("[data-studio-panel='props']")
        expect(panel.locator("[data-props-closed]")).to_have_attribute("data-props-closed", "no")
        expect(panel).to_contain_text("Свободных рёбер")
        page.wait_for_timeout(300)
        shot(page, "props-open-mesh-desktop-light")
        page.context.close()
    print("ok extra: materials error, en, open mesh")


def main():
    make_open_stl()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        for viewport in VIEWPORTS:
            for theme in ("light", "dark"):
                page, mock, errors = new_page(browser, viewport, theme)
                dialog = open_viewer(page)
                tabs = dialog.locator("[data-studio-tabs]")
                tools = dialog.locator("[data-studio-tool]")
                count = tools.count()
                if count == 0:
                    expect(tabs).to_have_count(0)
                else:
                    expect(tabs.get_by_role("tab", name="Просмотр")).to_have_attribute("aria-selected", "true")
                    for i in range(count):
                        tools.nth(i).click()
                        tool_id = tools.nth(i).get_attribute("data-studio-tool")
                        expect(dialog.locator(f"[data-studio-panel='{tool_id}']")).to_be_visible()
                        expect(tools.nth(i)).to_have_attribute("aria-selected", "true")
                        page.wait_for_timeout(400)
                        shot(page, f"viewer-{viewport}-{theme}-{tool_id}")
                    page.keyboard.press("Escape")
                    expect(dialog.locator("[data-studio-panel]")).to_have_count(0)
                    expect(dialog).to_be_visible()
                shot(page, f"viewer-{viewport}-{theme}")
                for tool_id, scenario in SCENARIOS.items():
                    needs = "measure" if tool_id == "fixes" else tool_id
                    if dialog.locator(f"[data-studio-tool='{needs}']").count():
                        scenario(page, dialog, viewport, theme)
                page.keyboard.press("Escape")
                expect(page.get_by_role("dialog")).to_have_count(0)
                assert not errors, errors
                assert ("GET", "/conversations/c-chamber/cad/3/download", {}, True) in mock.log or any(
                    m == "GET" and pth == "/conversations/c-chamber/cad/3/download" for m, pth, *_ in mock.log), mock.log
                page.context.close()
                print("ok", viewport, theme, "tools:", count)
        extra_checks(browser)
        browser.close()


def make_open_stl():
    """Камера без 6 треугольников — открытая сетка"""
    import struct
    data = open(STL, "rb").read()
    n = struct.unpack("<I", data[80:84])[0]
    keep = n - 6
    Path(OPEN_STL).parent.mkdir(parents=True, exist_ok=True)
    open(OPEN_STL, "wb").write(data[:80] + struct.pack("<I", keep) + data[84:84 + 50 * keep])


if __name__ == "__main__":
    main()
