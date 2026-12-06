"""Яндекс Метрика и согласие на cookie.

    npm run build && npx vite preview --port 4173 --strictPort &                        # сборка без VITE_YM_ID
    VITE_YM_ID=114907777 npx vite build --outDir dist-ym && npx vite preview --outDir dist-ym --port 4175 --strictPort &
    BASE=http://localhost:4173 SITE_E2E_URL_YM=http://localhost:4175 python3 e2e/site_metrica_consent.py OUT_DIR

Все запросы к mc.yandex.ru перехватываются (наружу ничего не уходит), tag.js подменяется пустым скриптом —
очередь window.ym.a остаётся, по ней проверяются init, hit и цели. navigator.webdriver скрыт, иначе isBot() отключил бы Метрику.
Проверки:
  — сборка со счётчиком, выбора нет: баннер виден, tag.js не запрашивается, window.ym нет;
  — «Только необходимые»: баннер скрыт, tag.js не запрашивается и после перезагрузки;
  — «Принять»: tag.js?id=114907777 запрошен ровно один раз, один <script>, init с параметрами официального кода,
    hit при смене маршрута react-router, цель signup_start, поля входа с ym-disable-keys; после перезагрузки — сразу, без баннера;
  — приватная страница: поля ввода получают ym-disable-keys, на публичной — нет;
  — бот (navigator.webdriver) с согласием: ни баннера, ни tag.js;
  — сборка без VITE_YM_ID с согласием: ни баннера, ни tag.js.
Снимки баннера: OUT_DIR/banner-<desktop|mobile>-<lang>-<theme>.png; YM_SHOTS=/tmp — ещё /tmp/ym-banner-desktop.png и /tmp/ym-banner-mobile.png.
"""
import json
import os
import shutil
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
BASE_YM = os.environ.get("SITE_E2E_URL_YM", "http://localhost:4175")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/metrica")
OUT.mkdir(parents=True, exist_ok=True)
SHOTS = os.environ.get("YM_SHOTS")
STL = "/tmp/test_chamber.stl" if Path("/tmp/test_chamber.stl").exists() else str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
YM_ID = 114907777
VIEWPORTS = {"desktop": {"width": 1440, "height": 900}, "mobile": {"width": 390, "height": 844}}
HUMAN = "Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });"

failures: list[str] = []
report: dict = {}


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)


def new_page(browser, base, *, human=True, consent=None, lang="ru", theme="light", viewport="desktop"):
    ctx = browser.new_context(viewport=VIEWPORTS[viewport], locale="ru-RU", base_url=base)
    if human:
        ctx.add_init_script(HUMAN)
    init = {"zapusk.lang": lang, "zapusk.theme": theme}
    if consent:
        init["zapusk.cookieConsent"] = consent
    ctx.add_init_script(f"if (!sessionStorage.getItem('__e2e_init')) {{ sessionStorage.setItem('__e2e_init', '1'); "
                        f"for (const [k, v] of Object.entries({json.dumps(init)})) localStorage.setItem(k, v); }}")
    tags: list[str] = []
    other: list[str] = []

    def ym(route):
        url = route.request.url
        if "/metrika/tag.js" in url:
            tags.append(url)
            return route.fulfill(status=200, content_type="application/javascript", body="window.__ymTagLoaded = (window.__ymTagLoaded || 0) + 1;")
        other.append(url)
        return route.fulfill(status=204, body="")

    ctx.route("**/mc.yandex.*/**", ym)
    ctx.route("**/mc.webvisor.*/**", ym)
    page = ctx.new_page()
    SiteMock(stl_path=STL).install(page)
    return ctx, page, tags, other


def queue(page):
    return page.evaluate("() => (window.ym && window.ym.a || []).map((a) => JSON.parse(JSON.stringify(a)))")


def open_home(page):
    page.goto("/", wait_until="domcontentloaded")
    page.wait_for_selector("#root *", timeout=20000)
    page.wait_for_timeout(1500)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Нет выбора — баннер есть, tag.js нет
        ctx, page, tags, other = new_page(browser, BASE_YM)
        open_home(page)
        banner = page.get_by_test_id("cookie-banner")
        expect(banner).to_be_visible()
        check(page.locator("[data-testid=cookie-banner] a[href='/legal/privacy']").count() == 1, "ссылка баннера ведёт на /legal/privacy")
        check(not tags, f"без согласия tag.js не запрашивается ({tags})")
        check(page.evaluate("() => typeof window.ym") == "undefined", "без согласия window.ym нет")
        # 2. «Только необходимые»
        page.get_by_test_id("cookie-necessary").click()
        expect(banner).to_be_hidden()
        page.wait_for_timeout(800)
        check(page.evaluate("() => localStorage.getItem('zapusk.cookieConsent')") == "necessary", "выбор «Только необходимые» в localStorage")
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        check(page.get_by_test_id("cookie-banner").count() == 0, "после перезагрузки баннера нет")
        check(not tags and not other, f"«Только необходимые»: запросов к Метрике нет ({tags + other})")
        ctx.close()

        # 3. «Принять»
        ctx, page, tags, other = new_page(browser, BASE_YM)
        open_home(page)
        check(not tags, "до «Принять» tag.js не запрашивается")
        page.get_by_test_id("cookie-accept").click()
        expect(page.get_by_test_id("cookie-banner")).to_be_hidden()
        page.wait_for_function("() => window.__ymTagLoaded === 1", timeout=10000)
        check(page.evaluate("() => localStorage.getItem('zapusk.cookieConsent')") == "all", "выбор «Принять» в localStorage")
        check(tags == [f"https://mc.yandex.ru/metrika/tag.js?id={YM_ID}"], f"после «Принять» tag.js запрошен один раз с id ({tags})")
        check(page.locator("script[src^='https://mc.yandex.ru/metrika/tag.js']").count() == 1, "тег Метрики на странице один")
        q = queue(page)
        inits = [a for a in q if a[1] == "init"]
        check(len(inits) == 1 and inits[0][0] == YM_ID, "один вызов init с номером счётчика")
        if inits:
            opts = inits[0][2]
            report["init"] = opts
            want = {"ssr": True, "webvisor": True, "clickmap": True, "ecommerce": "dataLayer", "accurateTrackBounce": True, "trackLinks": True}
            check(all(opts.get(k) == v for k, v in want.items()) and opts.get("url", "").startswith(BASE_YM) and "referrer" in opts,
                  f"параметры init как в официальном коде ({opts})")
        # Смена маршрута react-router → hit с referer
        page.evaluate("() => { history.pushState({}, '', '/knowledge'); dispatchEvent(new PopStateEvent('popstate')); }")
        page.wait_for_timeout(800)
        hits = [a for a in queue(page) if a[1] == "hit"]
        check(len(hits) == 1 and hits[0][2].endswith("/knowledge") and hits[0][3].get("referer", "").rstrip("/") == BASE_YM,
              f"hit при смене маршрута с referer ({hits})")
        # Повторный старт не дублирует тег: переходы и смена языка
        page.evaluate("() => { history.pushState({}, '', '/'); dispatchEvent(new PopStateEvent('popstate')); }")
        page.wait_for_timeout(500)
        check(len(tags) == 1 and page.locator("script[src^='https://mc.yandex.ru/metrika/tag.js']").count() == 1, "после переходов тег не дублируется")
        # Цель signup_start и поля входа без записи Вебвизором
        page.evaluate("() => { history.pushState({}, '', '/account/ideas'); dispatchEvent(new PopStateEvent('popstate')); }")
        page.wait_for_timeout(1500)
        reg = page.get_by_role("button", name="Зарегистрироваться")
        if reg.count():
            reg.first.click()
            page.wait_for_selector("#auth-email", timeout=5000)
            goals = [a[2] for a in queue(page) if a[1] == "reachGoal"]
            check("signup_start" in goals, f"цель signup_start при открытии формы регистрации ({goals})")
            check(all("ym-disable-keys" in (page.get_attribute(s, "class") or "") for s in ("#auth-email", "#auth-password", "#auth-name")),
                  "поля формы входа помечены ym-disable-keys")
            page.keyboard.press("Escape")
        else:
            check(False, "на /account/ideas нет кнопки «Зарегистрироваться»")
        # Приватная страница: поле, появившееся в DOM, получает ym-disable-keys; публичная — нет
        page.evaluate("() => { history.pushState({}, '', '/account/settings'); dispatchEvent(new PopStateEvent('popstate')); }")
        page.wait_for_timeout(800)
        page.evaluate("() => { const i = document.createElement('input'); i.id = 'e2e-private'; document.querySelector('main').appendChild(i); }")
        page.wait_for_timeout(200)
        check("ym-disable-keys" in (page.get_attribute("#e2e-private", "class") or ""), "приватная страница: поле ввода с ym-disable-keys")
        page.evaluate("() => { history.pushState({}, '', '/knowledge'); dispatchEvent(new PopStateEvent('popstate')); }")
        page.wait_for_timeout(1000)
        page.evaluate("() => { const i = document.createElement('input'); i.id = 'e2e-public'; document.querySelector('main').appendChild(i); }")
        page.wait_for_timeout(200)
        check("ym-disable-keys" not in (page.get_attribute("#e2e-public", "class") or ""), "публичная страница: поле ввода без ym-disable-keys")
        # Перезагрузка с согласием — тег сразу, баннера нет
        tags.clear()
        page.reload(wait_until="domcontentloaded")
        page.wait_for_function("() => window.__ymTagLoaded === 1", timeout=10000)
        check(page.get_by_test_id("cookie-banner").count() == 0 and len(tags) == 1, "с сохранённым согласием tag.js грузится сразу, без баннера")
        # «Настройки cookie» в подвале бокового меню снова открывают баннер; «Только необходимые» — отзыв: перезагрузка без Метрики
        page.wait_for_timeout(1000)
        link = page.locator("[data-testid=footer-cookie-settings]:visible")
        check(link.count() == 1, "в подвале меню есть «Настройки cookie»")
        if link.count():
            link.first.click()
            expect(page.get_by_test_id("cookie-banner")).to_be_visible()
            check(page.get_attribute("[data-testid=cookie-accept]", "aria-pressed") == "true", "в открытом повторно баннере отмечен текущий выбор")
            page.context.add_cookies([{"name": "_ym_uid", "value": "1", "url": BASE_YM}])
            tags.clear()
            with page.expect_navigation():
                page.get_by_test_id("cookie-necessary").click()
            page.wait_for_timeout(1500)
            names = [c["name"] for c in page.context.cookies()]
            check(not tags and page.evaluate("() => typeof window.ym") == "undefined" and "_ym_uid" not in names,
                  f"после отзыва согласия Метрика не грузится, cookie _ym удалены ({tags}, {names})")
            check(page.get_by_test_id("cookie-banner").count() == 0, "после отзыва баннер закрыт")
        ctx.close()

        # 4. Бот с согласием
        ctx, page, tags, other = new_page(browser, BASE_YM, human=False, consent="all")
        open_home(page)
        check(page.get_by_test_id("cookie-banner").count() == 0 and not tags and not other, f"бот: ни баннера, ни запросов к Метрике ({tags + other})")
        ctx.close()

        # 5. Сборка без VITE_YM_ID
        ctx, page, tags, other = new_page(browser, BASE, consent="all")
        open_home(page)
        check(page.get_by_test_id("cookie-banner").count() == 0, "без VITE_YM_ID баннера нет")
        check(not tags and not other and page.evaluate("() => typeof window.ym") == "undefined", f"без VITE_YM_ID ничего не грузится ({tags + other})")
        ctx.close()
        ctx, page, tags, other = new_page(browser, BASE)
        open_home(page)
        check(page.get_by_test_id("cookie-banner").count() == 0 and not tags, "без VITE_YM_ID и без выбора — тоже ничего")
        ctx.close()

        # Снимки баннера
        for vp in VIEWPORTS:
            for lang, theme in (("ru", "light"), ("ru", "dark"), ("en", "light"), ("zh", "light")):
                ctx, page, tags, other = new_page(browser, BASE_YM, lang=lang, theme=theme, viewport=vp)
                open_home(page)
                b = page.get_by_test_id("cookie-banner")
                expect(b).to_be_visible()
                box = b.locator("> div").bounding_box()
                check(box is not None and box["x"] >= 0 and box["x"] + box["width"] <= VIEWPORTS[vp]["width"] + 0.5, f"баннер в пределах экрана {vp} {lang} {theme}")
                path = OUT / f"banner-{vp}-{lang}-{theme}.png"
                page.screenshot(path=str(path))
                if SHOTS and lang == "ru" and theme == "light":
                    shutil.copy(path, Path(SHOTS) / f"ym-banner-{vp}.png")
                if SHOTS and lang == "ru" and theme == "dark":
                    shutil.copy(path, Path(SHOTS) / f"ym-banner-{vp}-dark.png")
                ctx.close()
        browser.close()

    report["failures"] = failures
    (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print("FAILED: " + "; ".join(failures) if failures else "ALL OK")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
