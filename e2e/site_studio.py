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
