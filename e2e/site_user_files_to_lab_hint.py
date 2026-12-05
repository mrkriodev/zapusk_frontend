"""«Мои файлы»: «Перенести в Лабораторию» без подтверждённых значений.

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    python3 e2e/site_user_files_to_lab_hint.py [OUT_DIR]

Сценарии (ru: 1440 светлая и тёмная, 390 тёмная; en, zh):
  A. Сняты все отметки у значений с полем Лаборатории → кнопка неактивна, под ней «Сначала подтвердите хотя бы одно значение»
     (кнопка ссылается на подсказку через aria-describedby); отметка снова → кнопка активна, подсказки нет.
  B. Сервер ответил 422 nothing_confirmed → та же подсказка вместо текста ошибки бэкенда.
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import CONV  # noqa: E402
from site_user_files import BASE, F_NOTE, FilesMock, context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/user_files_to_lab_hint")
OUT.mkdir(parents=True, exist_ok=True)
HINT = {"ru": "Сначала подтвердите хотя бы одно значение", "en": "Confirm at least one value first", "zh": "请先确认至少一个数值"}
KEYED = [f"params/{i}" for i in range(4)]  # уверенно прочитанные значения с полем Лаборатории (отмечены по умолчанию)


class HintMock(FilesMock):
    def __init__(self, nothing_confirmed=False):
        super().__init__()
        self.nothing_confirmed = nothing_confirmed

    def handle(self, route):
        if self.nothing_confirmed and re.search(r"/user-files/[^/]+/to-lab$", route.request.url.split("?")[0]):
            self.to_lab.append(route.request.post_data)
            return self.err(route, 422, "nothing_confirmed", "No confirmed values with lab keys")
        return super().handle(route)


def open_card(p, mock, lang, theme, width):
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    page.locator(f"li[data-file='{F_NOTE}'] [data-open-card]").click()
    card = page.locator(f"[data-file-card='{F_NOTE}']")
    expect(card.locator("[data-to-lab]")).to_be_enabled(timeout=15000)
    return browser, page, card


def run_disabled(p, lang, theme, width):
    mock = HintMock()
    browser, page, card = open_card(p, mock, lang, theme, width)
    button = card.locator("[data-to-lab]")
    expect(card.locator("[data-to-lab-hint]")).to_have_count(0)
    for vid in KEYED:
        card.locator(f"[data-confirm='{vid}']").uncheck()
    expect(button).to_be_disabled()
    hint = card.locator("[data-to-lab-hint]")
    expect(hint).to_have_text(HINT[lang])
    assert button.get_attribute("aria-describedby") == hint.get_attribute("id")
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1], w
    button.scroll_into_view_if_needed()
    page.mouse.move(1, 1)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"T151-tolab-hint_{lang}_{width}_{theme}.png"))
    card.screenshot(path=str(OUT / f"T151-tolab-hint_card_{lang}_{width}_{theme}.png"))
    card.locator(f"[data-confirm='{KEYED[0]}']").check()
    expect(button).to_be_enabled()
    expect(hint).to_have_count(0)
    assert mock.to_lab == [], mock.to_lab
    browser.close()
    print("ok disabled", lang, width, theme, flush=True)


def run_422(p, theme, width):
    mock = HintMock(nothing_confirmed=True)
    browser, page, card = open_card(p, mock, "ru", theme, width)
    card.get_by_role("combobox").select_option(CONV)
    card.locator("[data-to-lab]").click()
    alert = card.get_by_role("alert")
    expect(alert).to_have_text(HINT["ru"])
    expect(card).not_to_contain_text("No confirmed values")
    assert len(mock.to_lab) == 1, mock.to_lab
    alert.scroll_into_view_if_needed()
    page.mouse.move(1, 1)
    page.wait_for_timeout(250)
    card.screenshot(path=str(OUT / f"T151-tolab-422_card_ru_{width}_{theme}.png"))
    browser.close()
    print("ok 422", width, theme, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_disabled(p, "ru", "light", 1440)
        run_disabled(p, "ru", "dark", 1440)
        run_disabled(p, "ru", "dark", 390)
        run_disabled(p, "en", "light", 1440)
        run_disabled(p, "zh", "dark", 390)
        run_422(p, "light", 1440)
        run_422(p, "dark", 390)
    print("OK")
