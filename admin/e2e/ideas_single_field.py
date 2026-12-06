"""Админка, карточка идеи: заголовок из первой строки описания не дублируется.

С объединения полей в «Лампочке» сайт отправляет title = первая строка «Описания идеи».
Такой заголовок — начало описания, поэтому в шапке карточки «Идея №N», а текст — один раз ниже.
Старые идеи со своим названием показываются как раньше.

    BASE=http://localhost:4240 python3 admin/e2e/ideas_single_field.py [OUT_DIR]
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_ideas  # noqa: E402
from mock_api import ME, install_mocks  # noqa: E402
from mock_ideas import _idea  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/ideas_single_field_admin")
OUT.mkdir(parents=True, exist_ok=True)

LONG = ("Пресеты сетки для камер сгорания: сохранять настройки сетки для типовых камер, применять их в один клик "
        "и делиться с командой проекта")
TITLE = "Пресеты сетки для камер сгорания: сохранять настройки сетки для типовых камер, применять их в один клик и делиться с…"
DESC = LONG + "\nСейчас для каждой камеры параметры сетки вводятся заново."


def admin_page(browser, width=1440, dark=False):
    opts = {"viewport": {"width": width, "height": 950 if width > 600 else 844}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(ME, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, os.devnull, me=ME)
    page.route("**/api/admin/factory/orgs?**", lambda route: route.fulfill(json={"items": [], "total": 0}))
    return page, errors


with sync_playwright() as p:
    browser = p.chromium.launch()
    mock_ideas.reset()
    mock_ideas.STATE["ideas"].insert(0, _idea(47, TITLE, DESC, "lab", "feature", "submitted", "a", 2))
    for dark in (False, True):
        theme = "dark" if dark else "light"
        page, errors = admin_page(browser, dark=dark)
        # 1. Новая идея: заголовок = начало описания
        page.goto(BASE + "/ideas/idea-47")
        h1 = page.get_by_role("heading", level=1)
        expect(h1).to_have_text("Идея №47", timeout=15000)
        expect(page.get_by_text(LONG, exact=False)).to_have_count(1)
        assert page.locator("main").inner_text().count("Пресеты сетки для камер сгорания") == 1, "заголовок продублирован"
        page.screenshot(path=str(OUT / f"admin_idea_card_{theme}.png"), full_page=True)
        # 2. Старая идея со своим названием — как раньше
        page.goto(BASE + "/ideas/idea-41")
        expect(page.get_by_role("heading", level=1)).to_have_text("№41 Расчёт теплового потока в сопле по сечениям", timeout=15000)
        expect(page.get_by_text("Хочу видеть распределение теплового потока", exact=False)).to_be_visible()
        assert not errors, errors
        page.context.close()
        print(f"ok admin card {theme}")
    browser.close()
print("OK")
