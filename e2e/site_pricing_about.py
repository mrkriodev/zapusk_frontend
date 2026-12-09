"""Публичные страницы «Тарифы» (/pricing) и «О компании» (/about).

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_pricing_about.py [OUT_DIR]

/pricing: карточки из каталога, плашка об оплате, «Начать бесплатно» → регистрация (гость) или /account/plan (вошедший),
блоки «Для предприятий» и «Производителям», FAQ и JSON-LD (Product, FAQPage). Ставка Фабрики не называется.
/about: модули, руководитель, контакты, реквизиты, «Скопировать реквизиты», JSON-LD Organization, ссылки в подвале меню.
Скриншоты 1440 и 390, светлая и тёмная.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/pricing_about")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
REQUISITES = ["АО «ЗАПУСК»", "1267700116914", "9706062260", "770601001", "94629827",
              "119180, г. Москва, вн. тер. г. муниципальный округ Якиманка, ул. Большая Полянка, д. 7/10, стр. 3, помещ. 17/2/1"]


def ld(page, kind):
    for raw in page.locator('script[type="application/ld+json"]').all_text_contents():
        data = json.loads(raw)
        if data.get("@type") == kind:
            return data
    raise AssertionError(f"нет JSON-LD {kind}")


def context(p, width, theme, signed_in):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    init = f"localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','{theme}');"
    if signed_in:
        init += ("localStorage.setItem('zapusk.authToken','site-token');"
                 "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock("/tmp/test_chamber.stl").install(page)
    return browser, ctx, page, errors


def shot(page, path, width, height):
    """Вся страница: контент прокручивается внутри <main>, поэтому на время снимка растягиваем окно по его высоте."""
    page.wait_for_timeout(300)
    full = page.evaluate("document.querySelector('main').scrollHeight")
    page.set_viewport_size({"width": width, "height": max(height, full + 80)})
    page.wait_for_timeout(300)
    page.screenshot(path=path)
    page.set_viewport_size({"width": width, "height": height})


def no_overflow(page):
    overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert overflow <= 0, f"горизонтальная прокрутка {overflow}px"


def run(p, theme, width):
    mobile = width < 600
    height = 844 if mobile else 900
    tag = f"{width}_{theme}"

    # --- гость
    browser, ctx, page, errors = context(p, width, theme, signed_in=False)
    page.goto(BASE + "/pricing")
    expect(page.get_by_role("heading", level=1)).to_have_text("Тарифы ИИ-инженера для чертежей и CAD-моделей", timeout=15000)
    expect(page).to_have_title("Тарифы ИИ для чертежей и цена генерации CAD-модели | ЗАПУСК")
    expect(page.get_by_test_id("pricing-notice")).to_have_text("Оплата подключается. До её запуска ограничения тарифов не действуют.")
    for card in ("free", "start", "pro", "bureau"):
        expect(page.get_by_test_id(f"plan-card-{card}")).to_be_visible()
    no_overflow(page)
    shot(page, str(OUT / f"pricing_{tag}.png"), width, height)
    expect(page.get_by_test_id("plan-card-pro").get_by_test_id("plan-price")).to_have_text(re.compile(r"1\s990\s₽"))
    page.get_by_test_id("plan-card-pro").get_by_role("radio", name="Год").click()
    expect(page.get_by_test_id("plan-card-pro").get_by_test_id("plan-price")).to_have_text(re.compile(r"19\s900\s₽"))
    page.get_by_test_id("plan-card-pro").get_by_role("radio", name="30 дней").click()
    expect(page.get_by_test_id("plan-pay-soon")).to_have_count(0)
    expect(page.get_by_test_id("pricing-enterprise")).to_contain_text("info@zapusk.io")
    expect(page.get_by_test_id("pricing-vendors").get_by_role("link", name="Подключиться к Фабрике")).to_have_attribute("href", "/factory/join")
    expect(page.get_by_test_id("pricing-vendors")).not_to_contain_text("%")
    faq = page.get_by_test_id("pricing-faq").locator("article")
    assert 4 <= faq.count() <= 6, faq.count()
    expect(page.get_by_test_id("pricing-faq")).to_contain_text("99 ₽")
    product = ld(page, "Product")
    assert {o["priceCurrency"] for o in product["offers"]} == {"RUB"}, product
    # Тарифы, затем пакет генераций и доп. место «Бюро»; цены с НДС, availability нет (оплата не подключена)
    assert [o["price"] for o in product["offers"]] == ["0", "690", "1990", "19900", "29900", "290", "5382"], product["offers"]
    assert all(o["priceSpecification"]["valueAddedTaxIncluded"] is True and "availability" not in o for o in product["offers"]), product["offers"]
    assert "12 месяцев" in product["offers"][5]["description"], product["offers"][5]
    faq_ld = ld(page, "FAQPage")
    assert len(faq_ld["mainEntity"]) == faq.count()
    faq_text = re.sub(r"[\u00a0\u202f]", " ", " ".join(q["acceptedAnswer"]["text"] for q in faq_ld["mainEntity"]))
    assert "без срока" not in faq_text and "не сгорают" not in faq_text, faq_text
    assert "12 месяцев с даты оплаты" in faq_text and "750 генераций" in faq_text and "5 382 ₽" in faq_text, faq_text
    pricing_text = page.get_by_test_id("pricing-page").inner_text()
    assert "без срока" not in pricing_text and "не сгорают" not in pricing_text and "на место" not in pricing_text, pricing_text
    expect(page.get_by_test_id("plan-vat")).to_have_text("Цены указаны с НДС 22 %.")
    bureau = page.get_by_test_id("plan-card-bureau")
    expect(bureau).to_contain_text("750 генераций за 30 дней — общая квота команды")
    # «Бюро» (решение Игоря 06.12): 25 млн токенов на команду, доп. место +150 генераций и +5 млн токенов
    expect(bureau).to_contain_text("25 млн токенов ИИ-инженера за 30 дней — общая квота команды")
    expect(bureau).to_contain_text("Доп. место — 5 382 ₽ за 30 дней, +150 генераций и +5 млн токенов ИИ-инженера к квоте команды")
    expect(bureau).to_contain_text("Доп. место в середине периода — пропорционально оставшимся дням, включая день подключения: 5 382 ₽ × дни / 30, дальше по полной цене")
    assert "750 генераций и 25 млн токенов за 30 дней на все места, расход всех мест суммируется" in faq_text, faq_text
    assert "добавляет 150 генераций и 5 млн токенов ИИ-инженера к квоте команды" in faq_text, faq_text
    assert "пропорционально оставшимся дням, включая день подключения: 5 382 ₽ × дни / 30, дальше продлевается по полной цене" in faq_text, faq_text
    seat_ld = re.sub(r"[\u00a0\u202f]", " ", product["offers"][6]["description"])
    assert seat_ld.startswith("+150 генераций и +5 млн токенов ИИ-инженера к общей квоте команды на 30 дней") and "оставшимся дням, включая день подключения: 5 382 ₽ × дни / 30" in seat_ld, seat_ld
    expect(bureau.get_by_test_id("plan-business-only")).to_have_text("Только для организаций и ИП")
    for pid in ("start", "pro", "bureau"):
        expect(page.get_by_test_id(f"plan-card-{pid}")).to_contain_text("Пакет 10 генераций — 290 ₽, действует 12 месяцев с даты оплаты")
    assert "доступен на тарифах Старт, PRO, Бюро" in faq_text, faq_text
    assert "Для тарифов Старт, PRO, Бюро" in product["offers"][5]["description"], product["offers"][5]
    expect(page.get_by_test_id("pricing-help")).to_have_attribute("href", "/help/plan#stranitsa-tarify")
    page.get_by_test_id("pricing-start").click()
    expect(page.get_by_role("dialog").get_by_role("heading", name="Регистрация")).to_be_visible()
    page.keyboard.press("Escape")

    page.goto(BASE + "/about")
    expect(page.get_by_role("heading", level=1)).to_have_text("О компании", timeout=15000)
    expect(page).to_have_title("О компании АО «ЗАПУСК» — инженерная ИИ платформа | ЗАПУСК")
    expect(page.get_by_test_id("about-modules").get_by_role("link")).to_have_count(4)
    # Блока «Руководство» нет (08.12): ни на странице, ни в JSON-LD
    expect(page.get_by_test_id("about-ceo")).to_have_count(0)
    assert "Генеральный директор" not in page.get_by_test_id("about-page").inner_text()
    expect(page.get_by_test_id("about-email")).to_have_attribute("href", "mailto:info@zapusk.io")
    for value in REQUISITES:
        expect(page.get_by_test_id("about-requisites")).to_contain_text(value)
    expect(page.get_by_test_id("about-knowledge-stats")).to_be_visible(timeout=10000)
    org = ld(page, "Organization")
    assert org["taxID"] == "9706062260" and org["legalName"] == "АО «ЗАПУСК»" and org["email"] == "info@zapusk.io", org
    assert "telephone" not in org and "employee" not in org and "founder" not in org, org
    expect(page.get_by_role("link", name="Открыть документы")).to_have_attribute("href", "/legal")
    no_overflow(page)
    shot(page, str(OUT / f"about_{tag}.png"), width, height)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
    page.get_by_test_id("about-copy").click()
    expect(page.get_by_test_id("about-copy")).to_contain_text("Реквизиты скопированы")
    copied = page.evaluate("navigator.clipboard.readText()")
    assert "ИНН: 9706062260" in copied and "ОГРН: 1267700116914" in copied, copied

    # 09.12: «Тарифы» и «О компании» в меню нет — только в футере главной
    if mobile:
        page.get_by_role("button", name="Открыть панель").click()
        page.wait_for_timeout(400)
    for tid in ("footer-help", "footer-pricing", "footer-about", "footer-legal", "footer-spravochnik", "footer-cookie-settings"):
        expect(page.get_by_test_id(tid)).to_have_count(0)
    page.goto(BASE + "/")
    page.get_by_test_id("site-footer").get_by_test_id("footer-pricing").click()
    expect(page).to_have_url(BASE + "/pricing", timeout=15000)
    page.goto(BASE + "/")
    page.get_by_test_id("site-footer").get_by_test_id("footer-about").click()
    expect(page).to_have_url(BASE + "/about", timeout=15000)
    assert not errors, errors
    browser.close()

    # --- вошедший: кнопка ведёт на /account/plan
    browser, ctx, page, errors = context(p, width, theme, signed_in=True)
    page.goto(BASE + "/pricing")
    start = page.get_by_test_id("pricing-start")
    expect(start).to_have_text("Мой тариф", timeout=15000)
    expect(start).to_have_attribute("href", "/account/plan")
    expect(page.get_by_test_id("plan-card-free").get_by_role("link", name="Мой тариф")).to_have_attribute("href", "/account/plan")
    assert not errors, errors
    browser.close()


def run_en(p):
    browser, ctx, page, errors = context(p, 1440, "light", signed_in=False)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','en');")
    page.goto(BASE + "/pricing")
    expect(page.get_by_role("heading", level=1)).to_have_text("AI engineer plans for drawings and CAD models", timeout=15000)
    expect(page.get_by_test_id("pricing-start")).to_have_text("Start for free")
    page.goto(BASE + "/about")
    expect(page.get_by_role("heading", level=1)).to_have_text("About", timeout=15000)
    expect(page.get_by_test_id("about-copy")).to_have_text("Copy company details")
    assert not errors, errors
    browser.close()


with sync_playwright() as p:
    for theme in ("light", "dark"):
        for width in (1440, 390):
            run(p, theme, width)
    run_en(p)
print("ok")
