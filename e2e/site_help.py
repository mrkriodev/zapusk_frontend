"""Раздел «Инструкция» (/help): карточки статей, поиск, статья с якорями и оглавлением, ссылка в подвале меню.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_help.py [OUT_DIR]

Скриншоты 1440 и 390, светлая и тёмная: список, поиск, статья.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/help")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]


def run(p, theme, width):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock("/tmp/test_chamber.stl").install(page)
    tag = f"{width}_{theme}"

    # 09.12: в меню ссылки «Инструкция» нет, она только в футере главной
    page.goto(BASE + "/open-source")
    expect(page.get_by_role("heading", level=1)).to_be_visible(timeout=15000)
    if mobile:
        page.get_by_role("button", name="Открыть панель").click()
        page.wait_for_timeout(400)
    expect(page.get_by_test_id("footer-help")).to_have_count(0)
    page.goto(BASE + "/")
    page.get_by_test_id("site-footer").get_by_test_id("footer-help").click()
    expect(page).to_have_url(BASE + "/help", timeout=15000)
    expect(page).to_have_title("Инструкция по работе с платформой | ЗАПУСК")
    cards = page.get_by_test_id("help-articles").get_by_role("link")
    expect(cards.first).to_be_visible(timeout=15000)
    assert cards.count() >= 10, cards.count()
    # без флагов USER_FILES и BILLING статей «Мои файлы» и «Команда» нет
    expect(page.get_by_test_id("help-articles").get_by_text("Мои файлы", exact=True)).to_have_count(0)
    expect(page.get_by_test_id("help-articles").get_by_text("Команда", exact=True)).to_have_count(0)
    expect(page.get_by_test_id("help-changelog")).to_be_visible()
    page.screenshot(path=str(OUT / f"help_index_{tag}.png"), full_page=not mobile)

    # поиск на клиенте: «спецификац» находит раздел Лаборатории, адрес хранит ?q=
    page.get_by_test_id("help-search").fill("спецификация")
    results = page.get_by_test_id("help-results")
    expect(results).to_be_visible(timeout=5000)
    expect(page).to_have_url(BASE + "/help?q=%D1%81%D0%BF%D0%B5%D1%86%D0%B8%D1%84%D0%B8%D0%BA%D0%B0%D1%86%D0%B8%D1%8F")
    page.screenshot(path=str(OUT / f"help_search_{tag}.png"))
    results.get_by_role("link", name="Спецификация").first.click()
    expect(page).to_have_url(BASE + "/help/laboratory#spetsifikatsiya", timeout=15000)
    expect(page.locator("#spetsifikatsiya")).to_be_in_viewport()

    # статья: заголовок, якоря, оглавление
    page.goto(BASE + "/help/laboratory")
    article = page.get_by_test_id("help-article")
    expect(article.get_by_role("heading", level=1)).to_have_text("Лаборатория", timeout=15000)
    expect(page).to_have_title("Лаборатория — Инструкция | ЗАПУСК")
    anchor = article.get_by_role("link", name="Ссылка на раздел «Спецификация»")
    expect(anchor).to_have_attribute("href", "#spetsifikatsiya")
    page.screenshot(path=str(OUT / f"help_article_{tag}.png"), full_page=not mobile)
    if not mobile:
        toc = page.get_by_role("navigation", name="На этой странице")
        expect(toc).to_be_visible()
    overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert overflow <= 0, f"горизонтальная прокрутка {overflow}px"

    # неизвестная статья — «Страница не найдена»
    page.goto(BASE + "/help/no-such-article")
    expect(page.get_by_role("heading", level=1)).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("help-article")).to_have_count(0)
    assert not errors, errors
    browser.close()


with sync_playwright() as p:
    for theme in ("light", "dark"):
        for width in (1440, 390):
            run(p, theme, width)
print("ok")
