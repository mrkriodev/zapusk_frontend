"""Основной сайт, каталог Моделплейса (T45): каталог, фильтры, карточка с 3D, запрос на покупку, размещение — на мок-API.

    npm run build
    npx vite preview --port 4191 &
    BASE=http://localhost:4191 python3 e2e/site_modelplace_screens.py [OUT_DIR]

Ассеты (STL + PNG плиток) генерирует /tmp/mp_assets/gen.py; путь — MP_ASSETS.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_modelplace_mock import ModelplaceMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4191")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ASSETS = os.environ.get("MP_ASSETS", "/tmp/mp_assets")
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
PHONE = {"width": 390, "height": 844}


def shot(page, name, full=True, max_h=4200):
    page.wait_for_timeout(500)
    size = page.viewport_size
    if full:
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 48, size["height"]), max_h)})
        page.wait_for_timeout(900)
        # lazy-картинки ниже первого экрана подгружаются после растяжения окна
        page.wait_for_function("[...document.querySelectorAll('img')].every(i => i.complete)", timeout=10000)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def new_page(browser, mock, authed=True, viewport=None, dark=False, lang="ru"):
    ctx = browser.new_context(viewport=viewport or {"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = f"localStorage.setItem('zapusk.lang','{lang}');"
    if authed:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append("console: " + m.text))
    mock.install(page)
    return page, errors


def wait_tiles(page, n=None):
    tiles = page.locator("main a[href^='/modelplace/']")
    expect(tiles.first).to_be_visible(timeout=15000)
    if n is not None:
        expect(tiles).to_have_count(n)
    page.wait_for_function("(() => { const i = document.querySelector('main a[href^=\\'/modelplace/\\'] img'); return !i || (i.complete && i.naturalWidth > 0); })()", timeout=10000)
    return tiles


def wait_3d(page):
    page.wait_for_selector("canvas", timeout=20000)
    page.wait_for_timeout(1800)


def check(errors, label):
    bad = [e for e in errors if "favicon" not in e]
    assert not bad, f"{label}: {bad}"


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock = ModelplaceMock(ASSETS)

    # 1. Каталог: светлая, тёмная, телефон, EN, ZH
    page, errors = new_page(browser, mock)
    page.goto(BASE + "/modelplace")
    wait_tiles(page, 9)
    expect(page.get_by_text("Моделей: 9")).to_be_visible()
    shot(page, "01_catalog_light")
    check(errors, "catalog light")
    page.context.close()

    page, errors = new_page(browser, mock, dark=True)
    page.goto(BASE + "/modelplace")
    wait_tiles(page, 9)
    shot(page, "02_catalog_dark")
    page.context.close()

    page, errors = new_page(browser, mock, viewport=PHONE)
    page.goto(BASE + "/modelplace")
    wait_tiles(page)
    shot(page, "03_catalog_phone", full=False)
    shot(page, "03b_catalog_phone_full")
    page.get_by_role("button", name="Фильтры").first.click()
    page.wait_for_timeout(400)
    shot(page, "03c_catalog_phone_filters", full=False)
    page.context.close()

    for lang in ("en", "zh"):
        page, errors = new_page(browser, mock, lang=lang)
        page.goto(BASE + "/modelplace")
        wait_tiles(page, 9)
        shot(page, f"04_catalog_{lang}")
        check(errors, f"catalog {lang}")
        page.context.close()

    # 2. Поиск «кронштейн на 50 кг, алюминий» + фильтр «Технология: ЧПУ»
    page, errors = new_page(browser, mock)
    page.goto(BASE + "/modelplace")
    wait_tiles(page)
    page.get_by_role("searchbox", name="Поиск моделей").fill("кронштейн на 50 кг, алюминий")
    page.get_by_role("button", name="Найти").click()
    wait_tiles(page, 2)
    page.get_by_label("Технология").first.select_option("ЧПУ")
    page.wait_for_timeout(600)
    wait_tiles(page, 2)
    page.get_by_label("Сортировка").first.select_option("price_asc")
    page.wait_for_timeout(600)
    shot(page, "05_filters_result")
    last = mock.mp_log[-1][2]
    assert last.get("q") == "кронштейн на 50 кг, алюминий" and last.get("technology") == "ЧПУ" and last.get("sort") == "price_asc", last
    # Пустой результат → призыв разместить
    page.get_by_role("button", name="Только ЖРД").first.click()
    expect(page.get_by_text("Ничего не нашлось")).to_be_visible()
    expect(page.get_by_role("link", name="Разместите свою модель")).to_be_visible()
    shot(page, "06_empty_result")
    check(errors, "filters")
    page.context.close()

    # 3. Карточка модели с 3D, тёмная, телефон, EN
    page, errors = new_page(browser, mock)
    page.goto(BASE + "/modelplace")
    wait_tiles(page)
    page.get_by_role("link", name="Камера сгорания ЖРД 2 кН, кислород-керосин").first.click()
    expect(page.get_by_role("heading", name="Камера сгорания ЖРД 2 кН, кислород-керосин")).to_be_visible()
    wait_3d(page)
    expect(page.get_by_text("Облегчённое превью — исходная геометрия после покупки")).to_be_visible()
    expect(page.get_by_text("Проверено модерацией")).to_be_visible()
    shot(page, "07_card_3d")
    page.get_by_role("button", name="Текст лицензии «Коммерческое»").click()
    expect(page.get_by_text("Проект условий, до утверждения юристом")).to_be_visible()
    shot(page, "07b_card_license_open")
    # Купить → окно «Запрос на покупку»
    page.get_by_role("button", name="Купить").first.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_role("heading", name="Запрос на покупку")).to_be_visible()
    dlg.get_by_label("Комментарий автору").fill("Нужна для стендовых испытаний в январе, изготовим на своём SLM-принтере.")
    shot(page, "08_buy_modal", full=False)
    dlg.get_by_role("button", name="Отправить запрос").click()
    expect(page.get_by_text("Запрос отправлен").first).to_be_visible()
    post = [x for x in mock.mp_log if x[0] == "POST" and x[1].endswith("/purchase-requests")][-1]
    assert post[3]["license"] == "commercial" and "comment" in post[3], post
    shot(page, "09_card_request_sent")
    check(errors, "card")
    page.context.close()

    # Личная лицензия: количество обязательно
    page, errors = new_page(browser, mock)
    page.goto(BASE + "/modelplace/mp-manifold")
    expect(page.get_by_role("heading", name="Коллектор форсунок кольцевой, 8 отводов")).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Купить").first.click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Количество изделий, шт.").fill("25")
    dlg.get_by_role("button", name="Отправить запрос").click()
    expect(dlg.get_by_text("Количество — от 1 до 10 шт.")).to_be_visible()
    shot(page, "08b_buy_modal_personal_error", full=False)
    dlg.get_by_label("Количество изделий, шт.").fill("4")
    dlg.get_by_role("button", name="Отправить запрос").click()
    expect(page.get_by_text("Запрос отправлен").first).to_be_visible()
    page.context.close()

    page, errors = new_page(browser, mock, dark=True)
    page.goto(BASE + "/modelplace/mp-tna")
    expect(page.get_by_role("heading", name="Крыльчатка ТНА с валом, 30 000 об/мин")).to_be_visible(timeout=15000)
    wait_3d(page)
    shot(page, "07c_card_dark")
    page.context.close()

    page, errors = new_page(browser, mock, viewport=PHONE)
    page.goto(BASE + "/modelplace/mp-bracket")
    expect(page.get_by_role("heading", name="Кронштейн крепления агрегата, 50 кг")).to_be_visible(timeout=15000)
    wait_3d(page)
    expect(page.get_by_text("Создано агентом Конструктор-1 от имени Павел Орлов").first).to_be_visible()
    shot(page, "07d_card_phone")
    page.context.close()

    page, errors = new_page(browser, mock, lang="en")
    page.goto(BASE + "/modelplace/mp-nozzle")
    expect(page.get_by_text("Lightweight preview — original geometry after purchase")).to_be_visible(timeout=20000)
    wait_3d(page)
    shot(page, "07e_card_en")
    check(errors, "card en")
    page.context.close()

    # Своя модель
    page, errors = new_page(browser, mock)
    page.goto(BASE + "/modelplace/lst-3")
    expect(page.get_by_text("Это ваша модель")).to_be_visible(timeout=15000)
    expect(page.get_by_role("button", name="Купить")).to_have_count(0)
    shot(page, "10_card_own")
    page.context.close()

    # Без входа: «Купить» → вход
    page, errors = new_page(browser, mock, authed=False)
    page.goto(BASE + "/modelplace/mp-housing")
    expect(page.get_by_role("heading", name="Корпус фильтра топлива высокого давления")).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Купить").first.click()
    expect(page.get_by_role("heading", name="Зарегистрируйтесь или войдите")).to_be_visible()
    page.context.close()

    # 4. Мои запросы на покупку, отмена
    page, errors = new_page(browser, mock)
    page.goto(BASE + "/account/purchases")
    expect(page.get_by_text("Запросы на покупку").first).to_be_visible(timeout=15000)
    expect(page.get_by_text("Камера сгорания ЖРД 2 кН, кислород-керосин")).to_be_visible()
    shot(page, "11_my_purchases")
    page.get_by_role("button", name="Отменить запрос").first.click()
    page.wait_for_timeout(500)
    expect(page.get_by_text("Отменён").first).to_be_visible()
    check(errors, "purchases")
    page.context.close()

    # 5. Окно размещения с новыми полями (предзаполнено из /listings/draft) + ссылка «Открыть в Моделплейсе»
    mock.listings = [l for l in mock.listings if l["conversation_id"] != "c-chamber"]
    page, errors = new_page(browser, mock)
    page.goto(BASE + "/profile")
    btn = page.get_by_role("button", name="Разместить «Камера сгорания ЖРД 2 кН» в Моделплейсе")
    expect(btn).to_be_visible(timeout=15000)
    expect(page.get_by_role("link", name="Открыть «Калибровочный куб» в Моделплейсе")).to_have_count(1)
    shot(page, "12_my_objects")
    btn.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_label("Краткое описание для плитки")).to_have_value("Камера с регенеративным охлаждением под SLM", timeout=10000)
    expect(dlg.get_by_label("Материал")).to_have_value("Inconel 718")
    page.wait_for_timeout(800)
    shot(page, "13_publish_new_fields", full=False)
    # скриншот всего содержимого окна: прокручиваем частями
    body = dlg
    hh = body.evaluate("e => e.scrollHeight")
    for i, y in enumerate(range(0, hh, 700)):
        body.evaluate(f"e => e.scrollTo(0, {y})")
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"13_publish_part{i + 1}.png"))
        print("saved", OUT / f"13_publish_part{i + 1}.png")
    dlg.get_by_label("Описание", exact=True).fill("Камера сгорания с регенеративным охлаждением, кислород-керосин, 2,5 МПа.")
    dlg.get_by_role("button", name="Отправить на проверку").click()
    expect(page.get_by_text("отправлена на проверку").first).to_be_visible()
    post = [x for x in mock.log if x[0] == "POST" and x[1] == "/listings"][-1][2]
    for k in ("category", "summary", "tags", "tech_specs", "distribution"):
        assert k in post, (k, post)
    assert post["tech_specs"]["material"] == "Inconel 718" and post["distribution"]["resale_forbidden"] is True, post
    print("POST /listings:", json.dumps({k: post[k] for k in ("category", "summary", "tags")}, ensure_ascii=False))
    check(errors, "publish")
    page.context.close()

    # Окно размещения на телефоне
    page, errors = new_page(browser, mock, viewport=PHONE)
    page.goto(BASE + "/profile")
    page.get_by_role("button", name="Разместить «Крыльчатка ТНА» в Моделплейсе").click()
    expect(page.get_by_role("dialog").get_by_label("Материал")).to_have_value("Inconel 718", timeout=10000)
    page.wait_for_timeout(600)
    shot(page, "13b_publish_phone", full=False)
    page.context.close()

    # Пустой каталог
    empty = ModelplaceMock(ASSETS, empty=True)
    page, errors = new_page(browser, empty)
    page.goto(BASE + "/modelplace")
    expect(page.get_by_text("Каталог пока пуст")).to_be_visible(timeout=15000)
    shot(page, "14_catalog_empty")
    page.context.close()

    browser.close()
    print("OK")
