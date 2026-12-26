"""Долгие ответы и сбои в окне просмотра и на карточке объекта (smoke prod 26.12).

    npm run build && npx vite preview --port 4173 --strictPort &
    BASE=http://localhost:4173 python3 e2e/site_studio_hang.py [OUT_DIR]

1. «Свойства»: GET /materials не отвечает — через предел ожидания (15 с) вместо бесконечного «Загружаем справочник…»
   причина «не ответил за 15 с», своя плотность и «Повторить»; повтор с ответом показывает справочник и массу.
2. Миниатюра: разовый сбой облегчённой сетки (500) — повтор строит картинку; постоянный сбой — «Превью недоступно»
   вместо пустого куба.
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_studio import ARGS, BASE, TITLE, new_page, open_viewer, shot  # noqa: E402


def hang_checks(browser):
    """Справочник не отвечает — предел ожидания с причиной и «Повторить»; разовый сбой миниатюры — повтор, постоянный — заглушка"""
    page, mock, errors = new_page(browser, "desktop", "light")
    held = []
    hold = {"on": True}

    def materials(route):
        if hold["on"]:
            held.append(route)  # без ответа: запрос висит, пока не сработает предел ожидания
        else:
            route.fallback()
    page.route(re.compile(r"^https://zapusk\.io/api/materials.*"), materials)
    dialog = open_viewer(page)
    dialog.locator("[data-studio-tool='props']").click()
    panel = dialog.locator("[data-studio-panel='props']")
    expect(panel).to_contain_text("Загружаем справочник материалов")
    expect(panel.locator("[data-props-materials-error]")).to_have_text("Справочник материалов не ответил за 15 с.", timeout=25000)
    expect(panel).not_to_contain_text("Загружаем справочник материалов")
    assert held, "запрос /materials не ушёл"
    shot(page, "props-materials-timeout-desktop-light")
    hold["on"] = False
    panel.get_by_role("button", name="Повторить").click()
    expect(panel.locator("[data-props-material]")).to_be_visible(timeout=10000)
    expect(panel.get_by_role("alert")).to_have_count(0)
    expect(panel.locator("[data-props-value='mass']")).not_to_have_text("—")
    page.context.close()

    # Миниатюра: первый ответ облегчённой сетки — 500, повтор через 2 с строит картинку
    page, mock, errors = new_page(browser, "desktop", "light")
    fails = {"n": 0}

    def flaky(route):
        if fails["n"] == 0:
            fails["n"] += 1
            return route.fulfill(status=500, body="")
        route.fallback()
    page.route(re.compile(r"^https://zapusk\.io/api/conversations/[^/]+/cad/\d+/preview-mesh.*"), flaky)
    page.goto(BASE + "/profile")
    thumb = page.get_by_role("button", name=f"Просмотр 3D модели «{TITLE}»").locator("[data-thumb]")
    expect(thumb).to_have_attribute("data-thumb", "ready", timeout=30000)
    assert fails["n"] == 1
    page.context.close()

    # Постоянный сбой: после повторов — «Превью недоступно», а не пустой куб
    page, mock, errors = new_page(browser, "phone", "dark")
    page.route(re.compile(r"^https://zapusk\.io/api/conversations/[^/]+/cad/\d+/(preview-mesh|download).*"),
               lambda route: route.fulfill(status=500, body=""))
    page.goto(BASE + "/profile")
    thumb = page.get_by_role("button", name=f"Просмотр 3D модели «{TITLE}»").locator("[data-thumb]")
    expect(thumb).to_have_attribute("data-thumb", "failed", timeout=30000)
    expect(thumb.get_by_role("img", name="Превью недоступно")).to_be_visible()
    shot(page, "thumb-failed-phone-dark")
    page.context.close()
    print("ok hang: materials timeout + retry, thumbnail retry + stub")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        hang_checks(browser)
        browser.close()
