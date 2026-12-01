"""Моделплейс (T45) сайт + админка против настоящего стенда бэкенда (scripts/modelplace_stand.sh, порт 8091).

    сайт:    VITE_API_URL=http://localhost:8091/v1 npx vite build --outDir /tmp/zf_mp_real_site && npx vite preview --outDir /tmp/zf_mp_real_site --port 4193
    админка: VITE_API_URL=http://localhost:8091/v1 npx vite build -c admin/vite.config.ts --outDir /tmp/zf_mp_real_admin && npx vite preview -c admin/vite.config.ts --outDir /tmp/zf_mp_real_admin --port 4194
    python3 e2e/site_modelplace_real.py [OUT_DIR]

Стенд пересоздаётся скриптом бэкенда; сценарий меняет данные (запрос на покупку, снятие, статус запроса), поэтому перед повтором — пересев.
"""
import json
import os
import sys
from pathlib import Path

import requests
from playwright.sync_api import expect, sync_playwright

API = os.environ.get("API", "http://localhost:8091/v1")
SITE = os.environ.get("SITE", "http://localhost:4193")
ADMIN = os.environ.get("ADMIN", "http://localhost:4194")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/modelplace/real")
OUT.mkdir(parents=True, exist_ok=True)
STAND = json.load(open(os.environ.get("STAND", "/tmp/zk_mp_stand_out/stand.json")))
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
PHONE = {"width": 390, "height": 844}
TITLES = {x["title"]: x["id"] for x in STAND["listings"]}


def tok(role):
    return STAND["users"][role]["token"]


def get(path, token=None, **params):
    r = requests.get(API + path, params=params, headers={"Authorization": f"Bearer {token}"} if token else {}, timeout=15)
    return r


def shot(page, name, full=True, max_h=4200):
    page.wait_for_timeout(600)
    size = page.viewport_size
    if full:
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 48, size["height"]), max_h)})
        page.wait_for_timeout(900)
        page.wait_for_function("[...document.querySelectorAll('img')].every(i => i.complete)", timeout=15000)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def site_page(browser, role=None, viewport=None, dark=False, lang="ru"):
    ctx = browser.new_context(viewport=viewport or {"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = f"localStorage.setItem('zapusk.lang','{lang}');"
    if role:
        me = get("/users/me", tok(role)).json()
        init += "localStorage.setItem('zapusk.authToken',%s);localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % (json.dumps(tok(role)), json.dumps(me, ensure_ascii=False))
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append("console: " + m.text))
    return page, errors


def admin_page(browser, role="superadmin", viewport=None, dark=False):
    a = STAND["admins"][role]
    me = get("/admin/me", a["token"]).json()
    ctx = browser.new_context(viewport=viewport or {"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = "sessionStorage.setItem('zapusk.admin.token',%s);sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % (json.dumps(a["token"]), json.dumps(me, ensure_ascii=False))
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append("console: " + m.text))
    return page, errors


def tiles(page):
    t = page.locator("main a[href^='/modelplace/']")
    expect(t.first).to_be_visible(timeout=15000)
    return t


def check(errors, label):
    bad = [e for e in errors if "favicon" not in e]
    assert not bad, f"{label}: {bad}"


pub = get("/modelplace/listings", page_size=60).json()
print("catalog total", pub["total"], "facet_labels", json.dumps(pub.get("facet_labels"), ensure_ascii=False)[:300])

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Каталог: светлая / тёмная / телефон / EN / ZH
    page, errors = site_page(browser)
    page.goto(SITE + "/modelplace")
    t = tiles(page)
    expect(t).to_have_count(pub["total"])
    expect(page.get_by_text(f"Моделей: {pub['total']}")).to_be_visible()
    shot(page, "r01_catalog_light")
    check(errors, "catalog")
    page, errors = site_page(browser, dark=True)
    page.goto(SITE + "/modelplace")
    tiles(page)
    shot(page, "r02_catalog_dark")
    page, errors = site_page(browser, viewport=PHONE)
    page.goto(SITE + "/modelplace")
    tiles(page)
    shot(page, "r03_catalog_phone", full=False)
    for lang in ("en", "zh"):
        page, errors = site_page(browser, lang=lang)
        page.goto(SITE + "/modelplace")
        tiles(page)
        shot(page, f"r04_catalog_{lang}")
        check(errors, "catalog " + lang)

    # 2. Фильтры: подписи материалов и технологий — с сервера (facet_labels)
    page, errors = site_page(browser)
    page.goto(SITE + "/modelplace")
    tiles(page)
    tech_opts = page.get_by_label("Технология").first.locator("option").all_inner_texts()
    mat_opts = page.get_by_label("Материал").first.locator("option").all_inner_texts()
    print("tech options", tech_opts, "materials", mat_opts)
    labels = pub.get("facet_labels") or {}
    for code, lbl in (labels.get("technology") or {}).items():
        if code in (pub["facets"].get("technology") or {}):
            assert any(o.startswith(lbl) for o in tech_opts), (code, lbl, tech_opts)
    code = next(iter(pub["facets"]["technology"]))
    page.get_by_label("Технология").first.select_option(code)
    exp = get("/modelplace/listings", technology=code).json()["total"]
    expect(page.get_by_text(f"Моделей: {exp}")).to_be_visible(timeout=10000)
    page.get_by_role("button", name="Только ЖРД").first.click()
    exp2 = get("/modelplace/listings", technology=code, lre=1).json()["total"]
    page.wait_for_timeout(800)
    print("filtered", exp, "lre", exp2)
    shot(page, "r05_filters_result")
    check(errors, "filters")

    # 3. Карточка с 3D (покупатель)
    chamber = TITLES["Камера сгорания 700 Н"]
    card = get(f"/modelplace/listings/{chamber}", tok("buyer")).json()
    print("card preview", card.get("preview"), "my_request", card.get("my_request"))
    page, errors = site_page(browser, role="buyer")
    page.goto(SITE + f"/modelplace/{chamber}")
    expect(page.get_by_role("heading", name="Камера сгорания 700 Н")).to_be_visible(timeout=15000)
    if (card.get("preview") or {}).get("status") == "ready":
        page.wait_for_selector("canvas", timeout=20000)
        page.wait_for_timeout(2000)
    shot(page, "r06_card_3d")
    check(errors, "card")

    # 4. Купить: модель без запроса покупателя
    target = None
    for title, lid in TITLES.items():
        c = get(f"/modelplace/listings/{lid}", tok("buyer"))
        if c.status_code == 200 and not c.json().get("my_request") and not c.json().get("is_own"):
            target = (title, lid, c.json())
            break
    assert target, "нет модели без запроса"
    title, lid, c = target
    print("buy", title, c["license"])
    page.goto(SITE + f"/modelplace/{lid}")
    expect(page.get_by_role("heading", name=title)).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Купить").first.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_role("heading", name="Запрос на покупку")).to_be_visible()
    dlg.get_by_label("Количество изделий, шт.").fill("2" if c["license"] == "personal" else "40")
    dlg.get_by_label("Комментарий автору").fill("Нужна для стенда в январе, изготовим на своём принтере.")
    shot(page, "r07_buy_modal", full=False)
    with page.expect_response(lambda r: r.url.endswith(f"/modelplace/listings/{lid}/purchase-requests") and r.request.method == "POST") as resp:
        dlg.get_by_role("button", name="Отправить запрос").click()
    print("purchase POST", resp.value.status, resp.value.text()[:300])
    assert resp.value.status == 201, resp.value.text()
    expect(page.get_by_text("Запрос отправлен").first).to_be_visible(timeout=10000)
    shot(page, "r08_card_request_sent")
    check(errors, "buy")

    # 5. Мои запросы
    page.goto(SITE + "/account/purchases")
    expect(page.get_by_text(title).first).to_be_visible(timeout=10000)
    shot(page, "r09_my_purchases")
    check(errors, "purchases")

    # 6. Автор: своя карточка, профиль со снятой моделью, форма «Исправить и отправить» с полями из модели
    page, errors = site_page(browser, role="author")
    page.goto(SITE + f"/modelplace/{chamber}")
    expect(page.get_by_role("heading", name="Камера сгорания 700 Н")).to_be_visible(timeout=15000)
    expect(page.get_by_role("button", name="Купить")).to_have_count(0)
    shot(page, "r10_card_own")
    page.goto(SITE + "/profile")
    expect(page.get_by_text("Модель снята с каталога администратором")).to_be_visible(timeout=15000)
    expect(page.get_by_text("Поступила обоснованная претензия правообладателя.").first).to_be_visible()
    shot(page, "r11_my_objects")
    page.get_by_role("button", name="Исправить и отправить «Теплообменник (снят с публикации)»").click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_text("Поля с замком берутся из модели и меняются только вместе с ней.")).to_be_visible(timeout=15000)
    mat = dlg.get_by_label("Материал")
    assert mat.get_attribute("readonly") is not None
    shot(page, "r12_publish_form", full=False)
    box = dlg.first.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    for i in range(3):
        page.mouse.wheel(0, 640)
        page.wait_for_timeout(400)
        shot(page, f"r12_publish_form_part{i + 2}", full=False)
    check(errors, "author")

    # 7. Посторонний — карточка controlled / несуществующей модели → «не найдена»
    page, errors = site_page(browser)
    page.goto(SITE + "/modelplace/00000000-0000-0000-0000-000000000000")
    expect(page.get_by_text("Модель не найдена")).to_be_visible(timeout=15000)
    shot(page, "r13_card_not_found", full=False)

    # 8. Админка: модерация (поля + превью), опубликованные, снятие, запросы, лицензии
    page, errors = admin_page(browser, "moderator")
    pending = TITLES["Насадок форсунки (правка на проверке)"]
    page.goto(ADMIN + f"/moderation/{pending}")
    expect(page.get_by_text("Облегчённое превью для каталога")).to_be_visible(timeout=15000)
    # у правки своего превью ещё нет — показано превью опубликованной версии
    expect(page.get_by_text("Показано превью опубликованной версии v1. Для этой правки оно соберётся автоматически после одобрения.")).to_be_visible(timeout=15000)
    expect(page.get_by_text("SLM — селективное лазерное сплавление").first).to_be_visible()
    shot(page, "r14_admin_moderation_card")
    check(errors, "admin card")

    page, errors = admin_page(browser, "superadmin")
    page.goto(ADMIN + "/modelplace")
    expect(page.get_by_role("columnheader", name="Состояние")).to_be_visible(timeout=15000)
    expect(page.get_by_text("Поступила обоснованная претензия правообладателя.").first).to_be_visible()
    shot(page, "r15_admin_published")
    row = page.locator("tbody tr", has_text="Корпус датчика давления")
    row.get_by_role("button", name="Снять").click()
    dlg = page.get_by_role("dialog")
    dlg.locator("select").select_option("listing_outdated")
    dlg.locator("textarea").fill("Габариты в карточке не совпадают с моделью. Обновите характеристики и отправьте снова.")
    shot(page, "r16_admin_unpublish_modal", full=False)
    with page.expect_response(lambda r: r.url.endswith("/unpublish")) as resp:
        dlg.get_by_role("button", name="Снять с публикации").click()
    print("unpublish", resp.value.status)
    assert resp.value.status == 200, resp.value.text()
    expect(page.get_by_text("«Корпус датчика давления» снята с публикации. Автор получит уведомление.")).to_be_visible()
    assert get(f"/modelplace/listings/{TITLES['Корпус датчика давления']}").status_code == 404
    page.get_by_label("Состояние").select_option("unpublished")
    expect(page.locator("tbody tr")).to_have_count(2, timeout=10000)
    shot(page, "r17_admin_unpublished_filter")

    page.goto(ADMIN + "/modelplace/requests")
    expect(page.get_by_role("columnheader", name="Автор")).to_be_visible(timeout=15000)
    expect(page.get_by_text(title).first).to_be_visible()
    row = page.locator("tbody tr", has_text="Новый").first
    row.get_by_role("button", name="Статус").click()
    dlg = page.get_by_role("dialog")
    dlg.locator("select").select_option("contacted")
    dlg.locator("textarea").fill("Автор связался с покупателем через платформу")
    with page.expect_response(lambda r: r.url.endswith("/status")) as resp:
        dlg.get_by_role("button", name="Сохранить").click()
    assert resp.value.status == 200, resp.value.text()
    expect(page.get_by_text("Автор связался с покупателем через платформу").first).to_be_visible(timeout=10000)
    shot(page, "r18_admin_requests")

    page.goto(ADMIN + "/modelplace/licenses")
    expect(page.get_by_text("Проект").first).to_be_visible(timeout=15000)
    shot(page, "r19_admin_licenses")
    page.get_by_role("button", name="Изменить").first.click()
    shot(page, "r20_admin_license_edit", full=False)
    page.keyboard.press("Escape")
    check(errors, "admin")

    browser.close()
print("OK")
