"""Моделплейс: панель фильтров справа от сетки, сверху в ней число моделей и сортировка.

    python3 e2e/site_modelplace_filters_panel.py [OUT_DIR]   # BASE=http://localhost:4173

1440 (xl+): панель справа от сетки, её верх на линии первой плитки (±2 px), то же для пустого состояния и
«Каталог недоступен»; число и сортировка — в панели и только там (один экземпляр в DOM), над сеткой их нет.
1024 и 390: фильтры по кнопке «Фильтры», число и сортировка рядом с кнопкой над сеткой, без дублей.
Светлая и тёмная тема, гость и пользователь.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_modelplace_mock import ModelplaceMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/site_modelplace_filters_panel")
OUT.mkdir(parents=True, exist_ok=True)
LISTINGS = re.compile(r"/api/modelplace/listings(\?.*)?$")


class Mock(ModelplaceMock):
    """Превью плиток проверке не нужны: файлов из /tmp/mp_assets в CI может не быть."""

    def route_any(self, route):
        if re.search(r"/modelplace/listings/[^/]+/preview\.(png|stl)", route.request.url):
            return self.err(route, 404, "no_preview")
        return super().route_any(route)


def new_page(browser, width, theme="light", user=False, empty=False, lang="ru"):
    ctx = browser.new_context(viewport={"width": width, "height": 900 if width > 500 else 844}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');localStorage.setItem('zapusk.cookieConsent','necessary');"
    if user:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    Mock(empty=empty).install(page)
    return page, errors


def box(loc):
    b = loc.bounding_box()
    assert b, loc
    return b


def only_once(page):
    # Число моделей и сортировка — один экземпляр в DOM
    assert page.locator("#catalog-results").count() == 1
    assert page.locator("select[aria-label='Сортировка']").count() == 1


def check_wide(page, first, label):
    """first — локатор первой плитки / пустого состояния / ошибки."""
    panel = page.get_by_test_id("catalog-panel").locator("> div")
    expect(panel).to_be_visible()
    p, f = box(panel), box(first)
    assert p["x"] >= f["x"] + f["width"], f"{label}: панель не справа от сетки {p} {f}"
    assert abs(p["y"] - f["y"]) <= 2, f"{label}: верх панели {p['y']} ≠ верх первой плитки {f['y']}"
    # Число и сортировка — внутри панели, над фильтрами
    count = page.locator("#catalog-results")
    sort = page.get_by_label("Сортировка")
    for el in (count, sort):
        b = box(el)
        assert p["x"] <= b["x"] and b["x"] + b["width"] <= p["x"] + p["width"] + 1 and b["y"] < box(page.get_by_label("Категория"))["y"], label
    expect(page.get_by_role("button", name="Фильтры")).to_be_hidden()
    only_once(page)
    return round(p["y"]), round(f["y"])


with sync_playwright() as pw:
    browser = pw.chromium.launch()

    for theme in ("light", "dark"):
        for user in (False, True):
            who = "user" if user else "guest"
            # 1440: каталог
            page, errors = new_page(browser, 1440, theme, user)
            page.goto(BASE + "/modelplace")
            expect(page.get_by_text("Моделей: 9")).to_be_visible(timeout=15000)
            first = page.get_by_test_id("catalog-results").locator("li").first
            print("ok 1440", theme, who, "panel/tile top", check_wide(page, first, f"1440 {theme} {who}"), flush=True)
            page.screenshot(path=str(OUT / f"modelplace_1440_{theme}_{who}.png"))
            # Сортировка в панели работает
            page.get_by_label("Сортировка").select_option("price_asc")
            expect(page).to_have_url(re.compile(r"sort=price_asc"))
            # «Ничего не нашлось»: верх панели по верху пустого состояния
            page.goto(BASE + "/modelplace?q=несуществующая-деталь-xyz")
            expect(page.get_by_text("Ничего не нашлось")).to_be_visible(timeout=15000)
            empty = page.get_by_test_id("catalog-results").locator("> div").first
            print("ok 1440 nothing found", check_wide(page, empty, "nothing found"), flush=True)
            assert not errors, errors
            page.context.close()

    # 1440: каталог пуст
    page, errors = new_page(browser, 1440, empty=True)
    page.goto(BASE + "/modelplace")
    expect(page.get_by_text("Каталог пока пуст")).to_be_visible(timeout=15000)
    print("ok 1440 empty", check_wide(page, page.get_by_test_id("catalog-results").locator("> div").first, "empty"), flush=True)
    page.screenshot(path=str(OUT / "modelplace_1440_light_empty.png"))
    page.context.close()

    # 1440: «Каталог недоступен»
    page, errors = new_page(browser, 1440)
    page.route(LISTINGS, lambda r: r.fulfill(status=503, content_type="application/json", body='{"detail":"unavailable"}'))
    page.goto(BASE + "/modelplace")
    alert = page.get_by_test_id("catalog-results").get_by_role("alert")
    expect(alert).to_be_visible(timeout=20000)
    print("ok 1440 error", check_wide(page, alert, "error"), flush=True)
    page.screenshot(path=str(OUT / "modelplace_1440_light_error.png"))
    page.context.close()

    # 1024 и 390: кнопка «Фильтры», число и сортировка над сеткой, панель фильтров не видна
    for width in (1024, 390):
        for theme in ("light", "dark"):
            for user in (False, True):
                who = "user" if user else "guest"
                page, errors = new_page(browser, width, theme, user)
                page.goto(BASE + "/modelplace")
                expect(page.get_by_text("Моделей: 9")).to_be_visible(timeout=15000)
                first = page.get_by_test_id("catalog-results").locator("li").first
                btn = page.get_by_role("button", name="Фильтры")
                expect(btn).to_be_visible()
                expect(page.get_by_test_id("catalog-panel").get_by_label("Категория")).to_be_hidden()
                assert box(page.get_by_label("Сортировка"))["y"] + 10 < box(first)["y"], "сортировка не над сеткой"
                # Сортировка в той же строке, что и кнопка «Фильтры»
                b, so = box(btn), box(page.get_by_label("Сортировка"))
                assert abs((b["y"] + b["height"] / 2) - (so["y"] + so["height"] / 2)) <= 4 and so["x"] > b["x"], ("сортировка не рядом с кнопкой", b, so)
                only_once(page)
                page.screenshot(path=str(OUT / f"modelplace_{width}_{theme}_{who}.png"))
                btn.click()
                dlg = page.get_by_role("dialog")
                expect(dlg.get_by_label("Категория")).to_be_visible()
                dlg.get_by_role("button", name="Только ЖРД").click()
                expect(dlg.get_by_role("button", name=re.compile(r"^Показать"))).to_be_visible()
                page.screenshot(path=str(OUT / f"modelplace_{width}_{theme}_{who}_filters.png"))
                assert not errors, errors
                page.context.close()
                print("ok", width, theme, who, flush=True)

    # en / zh: подпись панели переведена
    for lang, name in (("en", "Catalog options"), ("zh", "目录选项")):
        page, errors = new_page(browser, 1440, lang=lang)
        page.goto(BASE + "/modelplace")
        expect(page.get_by_role("complementary", name=name)).to_be_visible(timeout=15000)
        page.screenshot(path=str(OUT / f"modelplace_1440_light_{lang}.png"))
        page.context.close()
        print("ok", lang, flush=True)

    browser.close()
print("OK")
