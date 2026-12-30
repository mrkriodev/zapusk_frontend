"""Заполнение заявки по ИНН и T151: /factory/join, шаг «Компания» — ошибка контрольной суммы ИНН сразу при уходе с поля (Tab), без «Сохранить».

    BASE=http://localhost:4793 python3 e2e/site_factory_inn.py [OUT_DIR]

1234567890 + Tab → «ИНН не прошёл проверку контрольной суммы.»; 7707083893 (верный) + Tab → ошибки нет,
поля заполняются ответом POST /factory/requisites, введённое вручную не меняется; сбой, нет записи, ИП; короткий ИНН → подсказка о длине; ОГРН и КПП — так же.
"""
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock, USER  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)


COMPANY = {"found": True, "kind": "company", "registry": "ЕГРЮЛ", "warnings": [], "ended_at": None, "fields": {
    "legal_name": "ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ «ПРИМЕР»", "short_name": "ООО «ПРИМЕР»", "ogrn": "1027700132195",
    "kpp": "773601001", "region": "Москва", "city": "г. Москва", "legal_address": "117312, г. Москва, ул. Примерная, д. 1",
    "contact_email": "info@example.com", "contact_phone": "+7 495 000-00-00", "website": "https://example.com"}}
IP = {"found": True, "kind": "entrepreneur", "registry": "ЕГРИП", "warnings": ["inactive"], "ended_at": "2025-01-02", "fields": {
    "legal_name": "Индивидуальный предприниматель Пример Пример", "short_name": "ИП Пример Пример", "ogrn": "304500116000157",
    "kpp": None, "region": "Московская область", "city": "г. Химки", "legal_address": None}}
NONE = {"found": False, "kind": "company", "registry": "ЕГРЮЛ", "warnings": [], "ended_at": None, "fields": {}}


class Mock(SiteMock):
    lookups = ()
    down = False
    hold = None

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/factory/my/orgs":
            return self.ok(route, [])
        if path == "/factory/catalog":
            return self.ok(route, {"technologies": [], "materials": [], "equipment": [], "certificates": []})
        if path == "/factory/requisites":
            inn = route.request.post_data_json["inn"]
            self.lookups = (*self.lookups, inn)
            if self.hold is not None:              # ответ придержан, тест отпустит его сам
                return self.hold.append(route)
            if self.down:
                return route.fulfill(status=503, content_type="application/json",
                                     body='{"detail":{"code":"requisites_unavailable","message":"x"}}')
            return self.ok(route, {"7707083893": COMPANY, "500100732259": IP}.get(inn, NONE))
        return super().handle(route)


def run(browser, lang, viewport, theme, name):
    ctx = browser.new_context(viewport=viewport, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock = Mock(stl_path="/tmp/test_chamber.stl")
    mock.install(page)
    page.goto(BASE + "/factory/join")
    inn = page.get_by_label(re.compile(r"^(ИНН|INN|TIN|纳税人识别号)"), exact=False).first
    expect(inn).to_be_visible(timeout=20000)
    bad = "ИНН не прошёл проверку контрольной суммы." if lang == "ru" else None

    inn.fill("1234567890")
    inn.press("Tab")
    expect(inn).to_have_attribute("aria-invalid", "true")
    form = page.locator("form").first
    if bad:
        expect(form).to_contain_text(bad)
    page.wait_for_timeout(300)
    inn.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")
    # набор цифр снимает ошибку; верный ИНН заполняет остальные поля, введённый город остаётся
    field = lambda n: form.locator("input").nth(n)                                    # noqa: E731
    ogrn_f, name_f, short_f, kpp_f, region_f, city_f, addr_f = (field(i) for i in range(1, 8))
    city_f.fill("Королёв")
    note = page.get_by_test_id("inn-lookup")
    inn.fill("7707083893")
    page.wait_for_timeout(900)
    assert mock.lookups == (), mock.lookups          # во время набора и на паузе запроса нет
    inn.press("Tab")
    expect(name_f).to_have_value(COMPANY["fields"]["legal_name"])
    expect(ogrn_f).to_have_value("1027700132195")
    expect(kpp_f).to_have_value("773601001")
    expect(addr_f).to_have_value(COMPANY["fields"]["legal_address"])
    expect(city_f).to_have_value("Королёв")
    assert mock.lookups == ("7707083893",), mock.lookups
    if lang == "ru":
        expect(note).to_contain_text("Заполнили по данным ЕГРЮЛ")
    page.evaluate("window.scrollTo(0, 0)")
    page.screenshot(path=str(OUT / f"{name}-filled.png"), full_page=True)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    # другой ИНН: подставленное меняется или очищается, исправленное вручную остаётся
    short_f.fill("Моё название")
    # стёрли и вернули цифру: чужое убрано сразу, поиск повторяется
    inn.press("End")
    inn.press("Backspace")
    expect(name_f).to_have_value("")
    expect(ogrn_f).to_have_value("")
    inn.press("3")
    inn.press("Tab")
    expect(ogrn_f).to_have_value("1027700132195")
    assert mock.lookups == ("7707083893",) * 2, mock.lookups
    inn.fill("500100732259")
    inn.press("Tab")
    expect(name_f).to_have_value(IP["fields"]["legal_name"])
    expect(short_f).to_have_value("Моё название")
    expect(page.get_by_text("117312")).to_have_count(0)
    if lang == "ru":
        expect(note).to_contain_text("деятельность прекращена 02.01.2025")
    inn.fill("4027148080")
    inn.press("Tab")
    expect(name_f).to_have_value("")
    if lang == "ru":
        expect(note).to_contain_text("нет записи")
    # ИНН заменили, пока идёт поиск: сохранить нельзя, опоздавший ответ ничего не подставляет
    mock.hold = []
    inn.fill("7707083893")
    inn.press("Tab")
    page.wait_for_timeout(300)
    assert len(mock.hold) == 1, mock.hold
    expect(form.locator("button[type=submit]")).to_be_disabled()
    inn.fill("77070838")
    mock.ok(mock.hold[0], COMPANY)
    mock.hold = None
    page.wait_for_timeout(300)
    expect(name_f).to_have_value("")
    expect(ogrn_f).to_have_value("")
    expect(form.locator("button[type=submit]")).to_be_enabled()
    mock.down = True
    inn.fill("7736050003")
    inn.press("Tab")
    if lang == "ru":
        expect(note).to_contain_text("сейчас недоступны")
    expect(short_f).to_have_value("Моё название")
    mock.down = False
    inn.fill("7707083893")
    expect(inn).to_have_attribute("aria-invalid", "false")
    inn.press("Tab")
    page.wait_for_timeout(200)
    expect(inn).to_have_attribute("aria-invalid", "false")
    # короткий ИНН — подсказка о длине
    inn.fill("77070")
    inn.press("Tab")
    expect(inn).to_have_attribute("aria-invalid", "true")
    if lang == "ru":
        expect(form).to_contain_text("ИНН — 10 цифр у юрлица или 12 у ИП")
    # пустое поле при уходе не ругается (ошибка «Укажите ИНН» — только по «Сохранить»)
    inn.fill("")
    inn.press("Tab")
    expect(inn).to_have_attribute("aria-invalid", "false")
    # ОГРН с неверной контрольной суммой
    ogrn = page.locator("input[maxlength='15']").first
    ogrn.fill("1027700132196")
    ogrn.press("Tab")
    expect(ogrn).to_have_attribute("aria-invalid", "true")
    ogrn.fill("1027700132195")
    ogrn.press("Tab")
    expect(ogrn).to_have_attribute("aria-invalid", "false")
    posts = [x for x in mock.log if x[0] in ("POST", "PATCH") and "requisites" not in str(x)]
    assert not posts, posts
    assert not errors, errors
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch()
    run(browser, "ru", {"width": 1440, "height": 900}, "light", "t151-inn_checksum-ru-1440-light")
    run(browser, "en", {"width": 390, "height": 844}, "dark", "t151-inn_checksum-en-390-dark")
    browser.close()
print("OK site_factory_inn")
