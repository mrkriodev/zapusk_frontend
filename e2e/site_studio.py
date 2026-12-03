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
from site_mock_api import SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
STL = os.environ.get("STL", "/tmp/test_chamber.stl")
TITLE = "Камера сгорания ЖРД 2 кН"
VIEWPORTS = {"desktop": {"width": 1440, "height": 900}, "phone": {"width": 390, "height": 844}}


def new_page(browser, viewport="desktop", theme="light", lang="ru"):
    ctx = browser.new_context(viewport=VIEWPORTS[viewport], device_scale_factor=1, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock = SiteMock(stl_path=STL)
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


SCENARIOS = {"measure": measure_scenario, "section": section_scenario}


def main():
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
                    if dialog.locator(f"[data-studio-tool='{tool_id}']").count():
                        scenario(page, dialog, viewport, theme)
                page.keyboard.press("Escape")
                expect(page.get_by_role("dialog")).to_have_count(0)
                assert not errors, errors
                assert ("GET", "/conversations/c-chamber/cad/3/download", {}, True) in mock.log or any(
                    m == "GET" and pth == "/conversations/c-chamber/cad/3/download" for m, pth, *_ in mock.log), mock.log
                page.context.close()
                print("ok", viewport, theme, "tools:", count)
        browser.close()


if __name__ == "__main__":
    main()
