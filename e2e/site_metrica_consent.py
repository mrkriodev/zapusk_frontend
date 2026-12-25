"""Яндекс Метрика и согласие на cookie.

    npm run build && npx vite preview --port 4173 --strictPort &                        # сборка без VITE_YM_ID
    VITE_YM_ID=114907777 npx vite build --outDir dist-ym && npx vite preview --outDir dist-ym --port 4175 --strictPort &
    BASE=http://localhost:4173 SITE_E2E_URL_YM=http://localhost:4175 python3 e2e/site_metrica_consent.py OUT_DIR

Все запросы к mc.yandex.ru перехватываются (наружу ничего не уходит), tag.js подменяется пустым скриптом —
очередь window.ym.a остаётся, по ней проверяются init, hit и цели. navigator.webdriver скрыт, иначе isBot() отключил бы Метрику.
Проверки:
  — сборка со счётчиком, выбора нет: баннер виден, текст — одна фраза (ru/en/zh), политика — кнопка «Подробнее»; tag.js не запрашивается, window.ym нет;
  — «Только необходимые»: баннер скрыт, tag.js не запрашивается и после перезагрузки;
  — «Принять»: tag.js?id=114907777 запрошен ровно один раз, один <script>, init только для просмотров и целей,
    hit при смене маршрута react-router, цель signup_start, поля входа с ym-disable-keys; после перезагрузки — сразу, без баннера;
  — все поля ввода на всех страницах (/, Лаборатория, панель идей, окно покупки, приватные) получают ym-disable-keys,
    в том числе появившиеся позже и после смены className;
  — бот (navigator.webdriver) с согласием: ни баннера, ни tag.js;
  — сборка без VITE_YM_ID с согласием: ни баннера, ни tag.js.
Снимки баннера: OUT_DIR/banner-<desktop|tablet|mobile>-<lang>-<theme>.png (от 768 px фраза в одну строку); YM_SHOTS=/tmp — ещё /tmp/ym-banner-desktop.png и /tmp/ym-banner-mobile.png.
"""
import json
import os
import re
import shutil
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_modelplace_mock import ModelplaceMock  # noqa: E402


class FieldsMock(ModelplaceMock):
    """Превью моделей проверке не нужны: файлов из /tmp/mp_assets в CI может не быть."""

    def route_any(self, route):
        if re.search(r"/modelplace/listings/[^/]+/preview\.(png|stl)", route.request.url):
            return self.err(route, 404, "no_preview")
        return super().route_any(route)

BASE = os.environ.get("BASE", "http://localhost:4173")
BASE_YM = os.environ.get("SITE_E2E_URL_YM", "http://localhost:4175")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/metrica")
OUT.mkdir(parents=True, exist_ok=True)
SHOTS = os.environ.get("YM_SHOTS")
STL = "/tmp/test_chamber.stl" if Path("/tmp/test_chamber.stl").exists() else str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
YM_ID = 114907777
VIEWPORTS = {"desktop": {"width": 1440, "height": 900}, "tablet": {"width": 768, "height": 1024}, "mobile": {"width": 390, "height": 844}}
HUMAN = "Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });"

failures: list[str] = []
report: dict = {}


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)


def new_page(browser, base, *, human=True, consent=None, lang="ru", theme="light", viewport="desktop", authed=False, mock=None):
    ctx = browser.new_context(viewport=VIEWPORTS[viewport], locale="ru-RU", base_url=base)
    if human:
        ctx.add_init_script(HUMAN)
    init = {"zapusk.lang": lang, "zapusk.theme": theme}
    if consent:
        init["zapusk.cookieConsent"] = consent
    if authed:
        init["zapusk.authToken"] = "site-token"
        init["zapusk.authUser"] = json.dumps(USER, ensure_ascii=False)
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
    (mock or FieldsMock(stl_path=STL)).install(page)
    return ctx, page, tags, other


def queue(page):
    return page.evaluate("() => (window.ym && window.ym.a || []).map((a) => JSON.parse(JSON.stringify(a)))")


FIELDS_PROBE = """() => {
  const all = [...document.querySelectorAll("input, textarea, select, [contenteditable]:not([contenteditable='false'])")];
  return { total: all.length, bare: all.filter((e) => !e.classList.contains('ym-disable-keys')).map((e) => e.outerHTML.slice(0, 120)) };
}"""


def fields_ok(page, where, min_total=1):
    r = page.evaluate(FIELDS_PROBE)
    check(r["total"] >= min_total and not r["bare"], f"{where}: все поля ввода с ym-disable-keys ({r['total']} шт., без класса: {r['bare'][:3]})")
    return r


def open_home(page, path="/"):
    page.goto(path, wait_until="domcontentloaded")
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
        # Текст баннера — одна фраза; ссылка на политику — кнопка «Подробнее», не в тексте
        check(banner.locator("p").inner_text().strip() == "Мы используем cookie для работы сайта", f"текст баннера: {banner.locator('p').inner_text()!r}")
        check(banner.locator("p a").count() == 0, "в тексте баннера нет ссылки")
        more = page.get_by_test_id("cookie-more")
        check(more.get_attribute("href") == "/legal/privacy" and more.inner_text().strip() == "Подробнее", "кнопка «Подробнее» ведёт на /legal/privacy")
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
        page.evaluate("() => { localStorage.setItem('_ym1_il', 'x'); localStorage.setItem('_ym1_reqNum', '1'); }")
        page.get_by_test_id("cookie-accept").click()
        expect(page.get_by_test_id("cookie-banner")).to_be_hidden()
        page.wait_for_function("() => window.__ymTagLoaded === 1", timeout=10000)
        check(page.evaluate("() => [localStorage.getItem('_ym1_il'), localStorage.getItem('_ym1_reqNum')]") == [None, "1"], "при старте счётчика ключ учёта ссылок удалён, остальные на месте")
        check(page.evaluate("() => localStorage.getItem('zapusk.cookieConsent')") == "all", "выбор «Принять» в localStorage")
        check(tags == [f"https://mc.yandex.ru/metrika/tag.js?id={YM_ID}"], f"после «Принять» tag.js запрошен один раз с id ({tags})")
        check(page.locator("script[src^='https://mc.yandex.ru/metrika/tag.js']").count() == 1, "тег Метрики на странице один")
        q = queue(page)
        inits = [a for a in q if a[1] == "init"]
        check(len(inits) == 1 and inits[0][0] == YM_ID, "один вызов init с номером счётчика")
        if inits:
            opts = inits[0][2]
            report["init"] = opts
            want = {"ssr": True, "webvisor": False, "clickmap": False, "ecommerce": "dataLayer", "accurateTrackBounce": False, "trackLinks": False}
            check(all(opts.get(k) == v for k, v in want.items()) and opts.get("url", "").startswith(BASE_YM) and "referrer" in opts,
                  f"init: только просмотры и цели, Вебвизор, карта кликов и учёт ссылок выключены ({opts})")
        check(not [a for a in q if a[1] == "hit"], "первый просмотр отправляет только init: отдельного hit нет, просмотр не задваивается")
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
        check("ym-disable-keys" in (page.get_attribute("#e2e-public", "class") or ""), "публичная страница: поле ввода тоже с ym-disable-keys")
        # Перезагрузка с согласием — тег сразу, баннера нет
        tags.clear()
        page.reload(wait_until="domcontentloaded")
        page.wait_for_function("() => window.__ymTagLoaded === 1", timeout=10000)
        check(page.get_by_test_id("cookie-banner").count() == 0 and len(tags) == 1, "с сохранённым согласием tag.js грузится сразу, без баннера")
        # 09.12: «Настройки cookie» только в футере главной — ни в разделах (/knowledge), ни на /help в меню их нет
        page.wait_for_timeout(1000)
        check(page.locator("[data-testid=footer-cookie-settings]:visible").count() == 0, "в разделе /knowledge подвала меню нет")
        page.evaluate("() => { history.pushState({}, '', '/help'); dispatchEvent(new PopStateEvent('popstate')); }")
        page.wait_for_timeout(1000)
        check(page.locator("[data-testid=footer-cookie-settings]:visible").count() == 0, "на /help в меню «Настроек cookie» нет")
        # «Настройки cookie» в футере главной снова открывают баннер; «Только необходимые» — отзыв: перезагрузка без Метрики
        page.evaluate("() => { history.pushState({}, '', '/'); dispatchEvent(new PopStateEvent('popstate')); }")
        page.wait_for_timeout(1500)
        link = page.locator("[data-testid=footer-cookie-settings]:visible")
        check(link.count() == 1, "в футере главной есть «Настройки cookie»")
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

        # 3б. Глобальная защита полей (п. 3.3 Политики): после «Принять» — в Лаборатории (/lab), в панели идей и в окне покупки
        ctx, page, tags, other = new_page(browser, BASE_YM, authed=True)
        open_home(page, "/lab?conversation=c-chamber")
        page.get_by_test_id("cookie-accept").click()
        page.wait_for_function("() => window.__ymTagLoaded === 1", timeout=10000)
        page.wait_for_timeout(500)
        fields_ok(page, "/lab (Лаборатория) сразу после «Принять»")
        lab = page.locator("#lab-chat-input")
        check(lab.count() == 1, "в Лаборатории есть поле запроса (#lab-chat-input)")
        if lab.count():
            if lab.is_enabled():
                lab.fill("Камера сгорания 2 кН, кислород-керосин")
            page.wait_for_timeout(300)
            check("ym-disable-keys" in (lab.get_attribute("class") or ""), "поле запроса Лаборатории после ввода с ym-disable-keys")
        # Перерисовка React с новым className не снимает защиту
        page.evaluate("() => { const t = document.createElement('textarea'); t.id = 'e2e-late'; document.body.appendChild(t); }")
        page.wait_for_timeout(100)
        page.evaluate("() => { document.getElementById('e2e-late').className = 'rounded-xl'; }")
        page.wait_for_timeout(100)
        check("ym-disable-keys" in (page.get_attribute("#e2e-late", "class") or ""), "после смены className класс возвращается")
        page.evaluate("() => { const d = document.createElement('div'); d.id = 'e2e-ce'; document.body.appendChild(d); d.setAttribute('contenteditable', 'true'); }")
        page.wait_for_timeout(100)
        check("ym-disable-keys" in (page.get_attribute("#e2e-ce", "class") or ""), "[contenteditable], ставший редактируемым позже, с ym-disable-keys")
        # Панель идей
        page.get_by_role("button", name="Идеи и предложения").first.click()
        page.wait_for_selector("[aria-labelledby=idea-panel-title]", timeout=5000)
        page.wait_for_timeout(300)
        fields_ok(page, "панель идей (IdeaPanel)")
        page.locator("[aria-labelledby=idea-panel-title]").get_by_role("button", name="Закрыть").click()
        page.wait_for_selector("[aria-labelledby=idea-panel-title]", state="detached", timeout=5000)
        # Окно покупки в Моделплейсе
        page.evaluate("() => { history.pushState({}, '', '/modelplace/mp-chamber'); dispatchEvent(new PopStateEvent('popstate')); }")
        buy = page.get_by_role("button", name="Купить").first
        buy.wait_for(timeout=20000)
        buy.click()
        dlg = page.get_by_role("dialog")
        expect(dlg.get_by_role("heading", name="Запрос на покупку")).to_be_visible()
        dlg.get_by_label("Комментарий автору").fill("Нужна для стендовых испытаний")
        page.wait_for_timeout(300)
        r = fields_ok(page, "окно покупки (PurchaseModal)")
        check(dlg.locator("textarea, input").count() > 0, "в окне покупки есть поля ввода")
        page.screenshot(path=str(OUT / "fields-purchase-modal.png"))
        report["purchase_fields"] = r["total"]
        ctx.close()

        # 3в. Запрос в Лаборатории: tag.js, просмотр и цель generation_start — по одному разу
        from site_lab_clarify_options import ClarifyMock

        class ChatMock(ClarifyMock):
            def handle(self, route):
                req = route.request
                if req.url.split("?")[0].endswith("/conversations/c-chamber/chat"):
                    self.chats.append(json.loads(req.post_data or "{}"))
                    return self.reply(route, self.chats[-1].get("text", ""), self.state, "Принято")
                return super().handle(route)

        chat = ChatMock()
        ctx, page, tags, other = new_page(browser, BASE_YM, authed=True, consent="all", mock=chat)
        open_home(page, "/lab?conversation=c-chamber")
        page.wait_for_function("() => window.__ymTagLoaded === 1", timeout=10000)
        box = page.locator("#lab-chat-input")
        expect(box).to_be_enabled(timeout=15000)
        for text in ("Тяга 200 Н", "Топливо керосин"):
            box.fill(text)
            box.press("Enter")
            n = len(chat.chats)
            for _ in range(50):
                if len(chat.chats) > n:
                    break
                page.wait_for_timeout(200)
            expect(box).to_be_enabled(timeout=15000)
        page.wait_for_timeout(500)
        q = queue(page)
        gen = [a for a in q if a[1] == "reachGoal" and a[2] == "generation_start"]
        check(len(chat.chats) == 2 and len(gen) == 1, f"два запроса в Лаборатории → цель generation_start одна ({len(chat.chats)} запроса, {len(gen)} цели)")
        check(len([a for a in q if a[1] == "init"]) == 1 and not [a for a in q if a[1] == "hit"],
              "в Лаборатории один init и ни одного лишнего hit")
        check(len(tags) == 1 and page.locator("script[src^='https://mc.yandex.ru/metrika/tag.js']").count() == 1, "в Лаборатории tag.js запрошен и вставлен один раз")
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
                phrase = {"ru": "Мы используем cookie для работы сайта", "en": "We use cookies to run the site", "zh": "我们使用 Cookie 以保障网站运行"}[lang]
                check(b.locator("p").inner_text().strip() == phrase, f"текст баннера {lang}: {b.locator('p').inner_text()!r}")
                # От 768 px фраза в одну строку и не обрезана; на телефоне перенос допустим
                lines = b.locator("p").evaluate("e => { const r = e.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(e).lineHeight); return [Math.round(r.height / lh), e.scrollWidth <= e.clientWidth + 1]; }")
                if vp != "mobile":
                    check(lines[0] == 1 and lines[1], f"фраза баннера в одну строку {vp} {lang} {theme}: строк {lines[0]}, влезает {lines[1]}")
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
