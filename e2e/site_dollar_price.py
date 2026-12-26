"""Д10 и Д11 из проверки покрытия — на мок-API, без сервера.

    npm run build && npx vite preview --port 4173 &
    BASE=http://localhost:4173 python3 e2e/site_dollar_price.py [OUT_DIR] [before|after] [dollar|price]

  dollar — Д10: /knowledge, ответ ядра со «\\$» без формул показывает «$7», а не «\\$7»; рядом с настоящей формулой
           «\\$» тоже знак доллара, формула рисуется KaTeX, «\\$» внутри формулы остаётся частью формулы (390, тёмная);
  price  — Д11: /modelplace, «Цена»: быстро ввести «от», Tab, сразу «до», Tab — оба числа на месте и в адресе;
           Enter в «до» применяет оба; «Назад» по истории и ссылка с ценой подставляют цену из адреса; «Сбросить»
           очищает поля (1440 и 390, окно «Фильтры»).
Снимки — 390 тёмная (ответ ядра) и 1440 светлая (фильтр цены). Режим before — только снимки, без проверок.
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

BASE = os.environ.get("BASE", "http://localhost:4173").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/dollar_price")
MODE = sys.argv[2] if len(sys.argv) > 2 else "after"
ONLY = sys.argv[3] if len(sys.argv) > 3 else ""  # dollar или price — один сценарий
OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=10_000)

ANSWER = ("Подписка стоит \\$7 в месяц, годовая — \\$70.\n"
          "Если считать по формуле $p = \\$7 \\cdot n$, то за \\$3 скидки выйдет меньше.")


class Mock(ModelplaceMock):
    """Превью карточек проверке не нужны — 404, карточки показывают заглушку."""

    def route_any(self, route):
        if re.search(r"/modelplace/listings/[^/]+/preview\.(png|stl)", route.request.url):
            return self.err(route, 404, "no_preview")
        return super().route_any(route)


def new_page(browser, width, theme):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU", timezone_id="Europe/Moscow",
                              device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.cookieConsent','necessary');localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    page.errors = []
    page.on("pageerror", lambda e: page.errors.append(str(e)))
    mock = Mock(stl_path="/tmp/test_chamber.stl")
    mock.install(page)
    return page


def done(page):
    assert not page.errors, page.errors
    page.context.close()


def ask(page, answer):
    page.route("**/api/rag/ask*", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"query": "цена", "answer": answer, "knowledge_status": "grounded", "sources": []}, ensure_ascii=False)))
    page.goto(BASE + "/knowledge")
    box = page.get_by_label("Поиск по ядру знаний")
    expect(box).to_be_visible(timeout=15_000)
    box.fill("цена")
    box.press("Enter")
    return page.locator("main p.whitespace-pre-wrap").filter(has_text="Подписка")


def dollar(browser):
    page = new_page(browser, 390, "dark")
    msg = ask(page, ANSWER)
    expect(msg).to_be_visible()
    page.wait_for_timeout(800)  # ленивый чанк формул успевает подмениться — абзац перерисован
    msg.first.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / f"knowledge_dollar_390_dark_{MODE}.png"))
    if MODE == "after":
        text = msg.inner_text()
        assert "\\$" not in text.replace("\\$7 \\cdot", ""), text
        assert "стоит $7 в месяц, годовая — $70." in text, text
        assert "за $3 скидки" in text, text
        formula = msg.locator(".kb-math")
        expect(formula).to_have_count(1)
        assert formula.get_attribute("data-tex") == "$p = \\$7 \\cdot n$"
        expect(formula.locator(".katex")).to_have_count(1)
        # Только текст со «\$», без формул: KaTeX не нужен, знак доллара без косой
        msg2 = ask(page, "Подписка: \\$7, без формул")
        expect(msg2.last).to_have_text("Подписка: $7, без формул")
        expect(msg2.last.locator(".kb-math")).to_have_count(0)
    done(page)


def price_inputs(scope):
    return scope.get_by_label("Цена от"), scope.get_by_label("Цена до")


def price(browser, width):
    page = new_page(browser, width, "light")
    page.goto(BASE + "/modelplace")
    expect(page.locator("h1")).to_be_visible(timeout=15_000)
    scope = page
    if width < 1280:
        page.get_by_role("button", name=re.compile("^Фильтры")).click()
        scope = page.get_by_role("dialog", name="Фильтры")
    lo, hi = price_inputs(scope)
    # Быстрый набор: «от», Tab, сразу «до» — без пауз между нажатиями
    lo.click()
    page.keyboard.type("1000", delay=0)
    page.keyboard.press("Tab")
    page.keyboard.type("5000", delay=0)
    page.wait_for_timeout(400)
    if width >= 1280:
        page.screenshot(path=str(OUT / f"price_filter_{width}_light_{MODE}.png"))
    if MODE != "after":
        return done(page)
    expect(lo).to_have_value("1000")
    expect(hi).to_have_value("5000")
    assert "price_min=1000" in page.url and "price_max" not in page.url, page.url
    page.keyboard.press("Tab")
    expect(page).to_have_url(re.compile(r"price_min=1000.*price_max=5000|price_max=5000.*price_min=1000"))
    expect(hi).to_have_value("5000")
    # Enter в «до» применяет оба поля
    hi.fill("7000")
    hi.press("Enter")
    expect(page).to_have_url(re.compile(r"price_max=7000"))
    expect(lo).to_have_value("1000")
    if width >= 1280:
        # Ссылка с ценой и «Назад» по истории — цена из адреса заменяет поля
        page.goto(BASE + "/modelplace?price_min=200&price_max=300")
        lo, hi = price_inputs(page)
        expect(lo).to_have_value("200")
        expect(hi).to_have_value("300")
        page.goto(BASE + "/modelplace?price_max=900")
        expect(lo).to_have_value("")
        expect(hi).to_have_value("900")
        page.go_back()
        expect(lo).to_have_value("200")
        expect(hi).to_have_value("300")
        page.go_forward()
        expect(lo).to_have_value("")
        expect(hi).to_have_value("900")
        page.get_by_role("button", name="Сбросить", exact=True).click()
        expect(hi).to_have_value("")
        assert "price" not in page.url, page.url
    done(page)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        try:
            if ONLY in ("", "dollar"):
                dollar(browser)
                print("ok   dollar")
            for width in ((1440, 390) if ONLY in ("", "price") else ()):
                price(browser, width)
                print(f"ok   price {width}")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
