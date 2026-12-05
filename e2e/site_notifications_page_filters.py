"""Кабинет → «Уведомления» без лишнего (Игорь 05.12): только «Все» и «Непрочитанные»; без «Прочитанных», без селекта
«Категория» и без подзаголовка «События Лаборатории…». «Прочитать все», «Выбрать все», «Прочитать», «Удалить» и список — на месте.

    npm run build && python3 spa.py dist 4199 &
    SITE_E2E_URL=http://localhost:4199 python3 e2e/site_notifications_page_filters.py OUT_DIR [before|after]

Моки site_notifications_bell.BellMock (часть уведомлений не прочитана). 1440 светлая и 390 тёмная, ru; en и zh — без подзаголовка.
Скриншоты: OUT_DIR/<режим>-notif-page-<ширина>-<тема>.png.
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_notifications_bell as nb  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
MODE = sys.argv[2] if len(sys.argv) > 2 else "after"
OUT.mkdir(parents=True, exist_ok=True)
SUBTITLE = {"ru": "События Лаборатории", "en": "Laboratory", "zh": "实验室"}
TABS = {"ru": ("Все", "Непрочитанные"), "en": ("All", "Unread"), "zh": ("全部", "未读")}


def run(p, width, dark, lang="ru", shot=True):
    browser = p.chromium.launch()
    ctx = nb.new_context(browser, lang=lang, dark=dark, width=width, height=844 if width < 600 else 900)
    mock = nb.BellMock(light=True)
    errors = []
    page = nb.new_page(ctx, mock, errors)
    page.goto(nb.BASE + "/account/notifications")
    lst = page.get_by_test_id("notif-page-list")
    expect(lst).to_be_visible(timeout=15000)
    page.mouse.move(1, 1)
    page.wait_for_timeout(500)
    tag = f"{width}-{'dark' if dark else 'light'}"
    if shot:
        page.screenshot(path=str(OUT / f"{MODE}-notif-page-{tag}.png"))
    main = page.locator("main")
    if MODE == "after":
        expect(page.get_by_test_id("notif-status-read")).to_have_count(0)
        expect(page.get_by_test_id("notif-category")).to_have_count(0)
        expect(main.locator("select")).to_have_count(0)
        assert SUBTITLE[lang] not in main.inner_text().split(TABS[lang][0])[0], main.inner_text()[:200]
        expect(page.get_by_test_id("notif-status-all")).to_have_text(TABS[lang][0])
        expect(page.get_by_test_id("notif-status-unread")).to_have_text(TABS[lang][1])
        for tid in ("notif-page-read-all", "notif-select-all", "notif-batch-read", "notif-batch-delete"):
            expect(page.get_by_test_id(tid)).to_be_visible()
        total = lst.locator("li").count()
        page.get_by_test_id("notif-status-unread").click()
        expect(page.get_by_test_id("notif-status-unread")).to_have_attribute("aria-pressed", "true")
        unread = page.get_by_test_id("notif-page-list").locator("li")
        expect(unread.first).to_be_visible()
        n_unread = unread.count()
        assert 0 < n_unread < total, (n_unread, total)
        page.get_by_test_id("notif-status-all").click()
        expect(page.get_by_test_id("notif-page-list").locator("li")).to_have_count(total)
        nb.no_overflow(page)
        print(MODE, lang, tag, "строк", total, "непрочитанных", n_unread)
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        run(p, 1440, False)
        run(p, 390, True)
        if MODE == "after":
            run(p, 1440, False, "en", shot=False)
            run(p, 390, True, "zh", shot=False)
    print("OK site_notifications_page_filters", MODE)
