"""«Лампочка»: одно поле «Описание идеи» вместо «Суть идеи» + «Описание».

Сервер (POST /ideas) требует title 1–120 символов: фронт берёт первую строку описания, длинную — обрезает по слову с «…».
Проверки: поле одно, кнопка неактивна без текста, максимум 3000, title из первой строки и обрезка,
«Мои идеи» показывают идею один раз (без дубля заголовка и текста). Скриншоты панели 1440/390 × светлая/тёмная, «Мои идеи» после отправки.

    python3 e2e/site_ideas_single_field.py [OUT_DIR]   (SITE_E2E_URL — адрес preview)
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL", "http://localhost:4173").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/site_ideas_single_field")
OUT.mkdir(parents=True, exist_ok=True)
DEMO_USER = {**USER, "name": "Демо-профиль", "email": "demo@example.test"}

FIRST = "Пресеты сетки для камер сгорания"
TEXT = FIRST + "\nХочу сохранять настройки сетки для типовых камер и применять их в один клик."
LONG = ("Пресеты сетки для камер сгорания: сохранять настройки сетки для типовых камер, применять их в один клик "
        "и делиться с командой проекта")


def new_page(browser, mock, width=1440, dark=False):
    h = 900 if width > 600 else 844
    ctx = browser.new_context(viewport={"width": width, "height": h}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block")
    ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
    init = "localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
    init += "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(DEMO_USER, ensure_ascii=False)
    init += "localStorage.setItem('zapusk.theme','%s');" % ("dark" if dark else "light")
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.route("https://zapusk.io/api/users/me", lambda route: mock.ok(route, DEMO_USER))
    return page, errors


def open_panel(page):
    page.goto(BASE + "/lab")
    lamp = page.locator("header button:has(.lamp-bulb)")
    expect(lamp).to_be_visible(timeout=15000)
    page.wait_for_load_state("networkidle")
    lamp.click()
    dlg = page.get_by_role("dialog", name="Предложить идею")
    expect(dlg).to_be_visible()
    return dlg


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    mock = SiteMock(os.devnull, listings=[], notifications=[], ideas=[])

    # 1. Одно поле, валидация, title из первой строки
    page, errors = new_page(browser, mock)
    dlg = open_panel(page)
    expect(dlg.locator("#idea-title")).to_have_count(0)
    expect(dlg.get_by_text("Суть идеи")).to_have_count(0)
    field = dlg.get_by_label("Описание идеи")
    expect(field).to_have_attribute("maxlength", "3000")
    assert field.evaluate("e => e.tagName") == "TEXTAREA"
    send = dlg.get_by_role("button", name="Отправить идею")
    expect(send).to_be_disabled()
    field.fill("   \n  ")
    expect(send).to_be_disabled()
    field.fill(TEXT)
    expect(send).to_be_enabled()
    expect(dlg.get_by_text("Первая строка станет заголовком идеи.")).to_be_visible()
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / "ideas_panel_1440_light.png"))
    send.click()
    expect(page.get_by_role("status").filter(has_text="Идея отправлена. Спасибо")).to_be_visible()
    post = mock.idea_posts[-1]
    # multipart/form-data передаёт перевод строки как CRLF
    assert post["title"] == FIRST and post["description"].replace("\r\n", "\n") == TEXT, post
    print("ok title из первой строки")

    # 2. Длинная первая строка — обрезка по слову, не длиннее 120 символов
    page.wait_for_timeout(5200)
    dlg = open_panel(page)
    dlg.get_by_label("Описание идеи").fill(LONG + "\nПодробности ниже.")
    dlg.get_by_role("button", name="Отправить идею").click()
    expect(page.get_by_role("status").filter(has_text="Идея отправлена. Спасибо")).to_be_visible()
    title = mock.idea_posts[-1]["title"]
    assert len(title) <= 120 and title.endswith("…") and LONG.startswith(title[:-1]) and LONG[len(title) - 1] == " ", title
    print("ok обрезка по слову:", title)

    # 3. «Мои идеи» после отправки: каждая идея один раз, без повтора текста под заголовком
    page.goto(BASE + "/account/ideas")
    items = page.locator("main li")
    expect(items).to_have_count(2, timeout=15000)
    for i in range(2):
        txt = items.nth(i).inner_text()
        assert txt.count("Пресеты сетки для камер сгорания") == 1, txt
    assert "Хочу сохранять настройки" not in page.locator("main").inner_text()
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / "ideas_my_ideas_1440_light.png"), full_page=True)
    assert not errors, errors
    page.context.close()

    # 4. Панель: 1440 тёмная, 390 светлая и тёмная; «Мои идеи» в тёмной
    for width, dark in ((1440, True), (390, False), (390, True)):
        theme = "dark" if dark else "light"
        page, errors = new_page(browser, mock, width=width, dark=dark)
        dlg = open_panel(page)
        dlg.get_by_label("Описание идеи").fill(TEXT)
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT / f"ideas_panel_{width}_{theme}.png"))
        if width == 1440:
            page.goto(BASE + "/account/ideas")
            expect(page.locator("main li").first).to_be_visible(timeout=15000)
            page.wait_for_timeout(400)
            page.screenshot(path=str(OUT / f"ideas_my_ideas_1440_{theme}.png"), full_page=True)
        assert not errors, errors
        page.context.close()
        print(f"ok панель {width} {theme}")
    browser.close()
print("OK")
