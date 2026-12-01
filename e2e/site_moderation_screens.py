"""Основной сайт, Моделплейс: размещение, статусы в «Моих объектах», уведомления — на мок-API.

    npm run build
    npx vite preview --port 4173 &
    python3 e2e/site_moderation_screens.py [OUT_DIR]
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = "http://localhost:4173"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]


def shot(page, name, full=True, max_h=4200):
    page.wait_for_timeout(500)
    size = page.viewport_size
    if full:
        # Прокручивается внутренний контейнер, поэтому растягиваем окно на всю высоту содержимого.
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 48, size["height"]), max_h)})
        page.wait_for_timeout(800)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def new_page(browser, mock, authed=True, width=1440, height=900, dark=False, lang="ru", legacy=None):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = f"localStorage.setItem('zapusk.lang','{lang}');"
    if authed:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    if legacy is not None:
        init += "if(!sessionStorage.getItem('seeded')){localStorage.setItem('zapusk.listings',JSON.stringify(%s));sessionStorage.setItem('seeded','1')}" % json.dumps(legacy, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return page, errors


def card(page, title):
    return page.locator("div.group").filter(has=page.get_by_role("button", name=f"Открыть объект «{title}» в Лаборатории").first)


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Без входа: «Разместить» открывает вход, после входа — окно размещения, POST /listings
    mock = SiteMock(STL, listings=[], notifications=[])
    page, errors = new_page(browser, mock, authed=False)
    page.goto(BASE + "/profile")
    c = card(page, "Крыльчатка ТНА")
    expect(c).to_be_visible(timeout=15000)
    c.get_by_role("button", name="Разместить «Крыльчатка ТНА» в Моделплейсе").click()
    expect(page.get_by_role("heading", name="Вход в аккаунт")).to_be_visible()
    assert not any(pth.startswith("/listings") and m == "POST" for (m, pth, _, _) in mock.log)
    page.get_by_label("Почта").fill(USER["email"])
    page.get_by_label("Пароль", exact=True).fill("secret123")
    page.get_by_role("dialog").get_by_role("button", name="Войти", exact=True).click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_role("heading", name="Разместить в Моделплейсе")).to_be_visible(timeout=10000)
    dlg.get_by_label("Описание").fill("Шнекоцентробежное колесо ТНА, 32 000 об/мин, Inconel 718.")
    dlg.get_by_text("Коммерческое").click()
    dlg.get_by_label("Цена лицензии, ₽").fill("12000")
    shot(page, "s01_publish_modal", full=False)
    dlg.get_by_role("button", name="Отправить на проверку").click()
    expect(page.get_by_text("отправлена на проверку").first).to_be_visible()
    post = [b for (m, pth, b, a) in mock.log if pth == "/listings" and m == "POST"]
    assert post and post[-1]["conversation_id"] == "c-new" and post[-1]["price_rub"] == 12000 and post[-1]["lang"] == "ru" and post[-1]["license"] == "commercial", post
    expect(card(page, "Крыльчатка ТНА").get_by_text("На проверке в Моделплейсе")).to_be_visible()
    assert not errors, errors
    page.context.close()

    # 2. Перенос старых заявок из zapusk.listings после входа
    mock = SiteMock(STL, listings=[], notifications=[])
    legacy = {
        "c-bracket": {"conversationId": "c-bracket", "version": 4, "title": "Кронштейн маховика", "description": "AlSi10Mg", "license": "personal", "price": 0, "status": "review", "submittedAt": "2026-11-20T10:00:00Z"},
        "c-cube": {"conversationId": "c-cube", "version": 1, "title": "Ку", "description": "", "license": "personal", "price": 0, "status": "review", "submittedAt": "2026-11-20T10:00:00Z"},
    }
    page, errors = new_page(browser, mock, authed=True, legacy=legacy)
    page.goto(BASE + "/profile")
    expect(card(page, "Кронштейн маховика").get_by_text("На проверке в Моделплейсе")).to_be_visible(timeout=15000)
    page.wait_for_timeout(500)
    assert page.evaluate("localStorage.getItem('zapusk.listings')") is None, page.evaluate("localStorage.getItem('zapusk.listings')")
    post = [b["conversation_id"] for (m, pth, b, a) in mock.log if pth == "/listings" and m == "POST"]
    assert sorted(post) == ["c-bracket", "c-cube"], post
    page.context.close()

    # 3. «Мои объекты»: все статусы, уведомления со счётчиком
    mock = SiteMock(STL)
    page, errors = new_page(browser, mock)
    page.goto(BASE + "/profile")
    expect(page.get_by_role("heading", name="Уведомления")).to_be_visible(timeout=15000)
    expect(page.get_by_label("Непрочитанных: 2")).to_be_visible()
    expect(card(page, "Камера сгорания ЖРД 2 кН").get_by_text("Нужна доработка")).to_be_visible()
    expect(card(page, "Корпус фильтра").get_by_text("Заявка отклонена")).to_be_visible()
    expect(card(page, "Калибровочный куб").get_by_text("Опубликована в Моделплейсе")).to_be_visible()
    expect(card(page, "Коллектор форсунок").get_by_role("button", name="Отозвать правку «Коллектор форсунок»")).to_be_visible()
    page.wait_for_timeout(1500)
    shot(page, "s02_my_objects_statuses")
    page.get_by_role("heading", name="Уведомления").scroll_into_view_if_needed()
    shot(page, "s03_notifications", full=False)

    # Клик по уведомлению: прочитано, переход к карточке заявки
    page.get_by_role("button", name="Заявка на доработке").click()
    expect(page).to_have_url(BASE + "/profile#listing-lst-1")
    expect(page.get_by_label("Непрочитанных: 1")).to_be_visible()
    assert any(pth == "/notifications/n-3/read" for (m, pth, _, _) in mock.log)

    # «Исправить и отправить»: комментарии модератора к полям, PUT
    c = card(page, "Камера сгорания ЖРД 2 кН")
    c.get_by_role("button", name="Исправить и отправить «Камера сгорания ЖРД 2 кН»").click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_text("Добавьте материал, давление и компоненты топлива.")).to_be_visible()
    dlg.get_by_label("Описание").fill("Камера сгорания ЖРД тягой 2 кН, SLM из Inconel 718, давление 4 МПа, кислород + керосин.")
    shot(page, "s04_fix_resubmit_modal", full=False)
    dlg.get_by_role("button", name="Отправить на проверку").click()
    expect(page.get_by_text("Исправленная заявка «Камера сгорания ЖРД 2 кН» отправлена на проверку.")).to_be_visible()
    put = [b for (m, pth, b, a) in mock.log if pth == "/listings/lst-1" and m == "PUT"]
    assert put and put[-1]["version"] == 3 and put[-1]["price_rub"] == 14500, put
    # Отзыв правки опубликованной
    card(page, "Коллектор форсунок").get_by_role("button", name="Отозвать правку «Коллектор форсунок»").click()
    expect(page.get_by_text("В каталоге остаётся опубликованная версия.").first).to_be_visible()
    expect(card(page, "Коллектор форсунок").get_by_text("Опубликована в Моделплейсе")).to_be_visible()
    page.get_by_role("button", name="Прочитать все").click()
    expect(page.get_by_label("Непрочитанных: 1")).to_have_count(0)
    assert not errors, errors
    page.context.close()

    # 4. Английский и китайский интерфейс
    for lang, heading in (("en", "Notifications"), ("zh", "通知")):
        mock = SiteMock(STL)
        page, errors = new_page(browser, mock, lang=lang)
        page.goto(BASE + "/profile")
        expect(page.get_by_role("heading", name=heading)).to_be_visible(timeout=15000)
        page.wait_for_timeout(1500)
        shot(page, f"s05_my_objects_{lang}")
        page.context.close()

    # 5. Телефон
    mock = SiteMock(STL)
    page, errors = new_page(browser, mock, width=390, height=844)
    page.goto(BASE + "/profile")
    expect(page.get_by_role("heading", name="Уведомления")).to_be_visible(timeout=15000)
    page.wait_for_timeout(1500)
    shot(page, "s06_phone_profile", max_h=1800)
    card(page, "Камера сгорания ЖРД 2 кН").get_by_role("button", name="Исправить и отправить «Камера сгорания ЖРД 2 кН»").click()
    shot(page, "s07_phone_fix_modal", full=False)
    page.context.close()

    # 6. Тёмная тема
    mock = SiteMock(STL)
    page, errors = new_page(browser, mock, dark=True)
    page.goto(BASE + "/profile")
    expect(page.get_by_role("heading", name="Уведомления")).to_be_visible(timeout=15000)
    page.wait_for_timeout(1500)
    shot(page, "s08_dark_profile")
    assert not errors, errors
    page.context.close()

    browser.close()
print("OK")
