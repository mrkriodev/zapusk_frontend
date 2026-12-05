"""T151: /factory/join, шаг «Компания» — ошибка контрольной суммы ИНН сразу при уходе с поля (Tab), без «Сохранить».

    BASE=http://localhost:4793 python3 e2e/site_factory_inn.py [OUT_DIR]

1234567890 + Tab → «ИНН не прошёл проверку контрольной суммы.»; 7707083893 (верный) + Tab → ошибки нет,
реквизиты не подставляются (справочника ЕГРЮЛ у бэкенда нет); короткий ИНН → подсказка о длине; ОГРН и КПП — так же.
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


class Mock(SiteMock):
    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/factory/my/orgs":
            return self.ok(route, [])
        if path == "/factory/catalog":
            return self.ok(route, {"technologies": [], "materials": [], "equipment": [], "certificates": []})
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
    # набор цифр снимает ошибку, верный ИНН после Tab — без ошибки и без подстановки реквизитов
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
    posts = [x for x in mock.log if x[0] in ("POST", "PATCH")]
    assert not posts, posts
    assert not errors, errors
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch()
    run(browser, "ru", {"width": 1440, "height": 900}, "light", "t151-inn_checksum-ru-1440-light")
    run(browser, "en", {"width": 390, "height": 844}, "dark", "t151-inn_checksum-en-390-dark")
    browser.close()
print("OK site_factory_inn")
