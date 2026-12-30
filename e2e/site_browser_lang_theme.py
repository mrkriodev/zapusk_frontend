"""Язык и тема по умолчанию — по настройкам браузера.

Проверки:
- без сохранённого выбора язык берётся из navigator.languages (en-US → en, zh-TW → zh, de → ru, ['de-DE','zh-TW'] → zh);
- сохранённый язык (zapusk.lang) главнее языка браузера;
- тема без выбора — по prefers-color-scheme, стоит до первого рендера #root и меняется на лету;
- «Светлая»/«Тёмная» в настройках сохраняются ('zapusk.theme') и не зависят от системы, «Как в системе» убирает ключ;
- сохранённая раньше тема ('dark') у существующих пользователей не сбрасывается;
- поисковые и превью-боты (UA) и navigator.webdriver: всегда ru и светлая тема, даже при en/zh и тёмной системной.
Playwright сам ставит navigator.webdriver = true, поэтому «человеческие» сценарии его выключают (human=True).

    npm run build && npx vite preview --port 4793 --strictPort &
    BASE=http://localhost:4793 python3 e2e/site_browser_lang_theme.py [OUT_DIR]
Env: CHECK=0 — только скриншоты.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import CardMock  # noqa: E402  (каталог /capabilities и глоссарий)
from site_mock_api import USER  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
CHECK = os.environ.get("CHECK", "1") != "0"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]

class HomeMock(CardMock):
    """Каталог и глоссарий из CardMock, без диалогов — главная открывается на выборе изделия."""

    def convs(self):
        return []


# Тема в момент, когда в #root появился первый узел (первый рендер React)
FIRST_RENDER = """
window.__firstRender = null;
new MutationObserver(function (_, obs) {
  var root = document.getElementById('root');
  if (root && root.firstChild && !window.__firstRender) {
    window.__firstRender = { theme: document.documentElement.dataset.theme || null, lang: document.documentElement.lang };
    obs.disconnect();
  }
}).observe(document, { childList: true, subtree: true });
"""


ROOT = Path(__file__).resolve().parent.parent


def bot_regexes():
    """Регэксп ботов: src/utils/isBot.ts (BOT_UA) и public/boot.js (до загрузки приложения) — копии должны совпадать."""
    ts = re.search(r"export const BOT_UA =\s*/(.+)/i;", (ROOT / "src/utils/isBot.ts").read_text(encoding="utf-8"))
    html = re.search(r"navigator\.webdriver \|\| /(.+)/i\.test\(navigator\.userAgent", (ROOT / "public/boot.js").read_text(encoding="utf-8"))
    assert ts and html, (bool(ts), bool(html))
    return ts.group(1), html.group(1)


def shot(page, name):
    page.mouse.move(5, 5)
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")


BOTS = {
    "googlebot": "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "yandexbot": "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)",
    "yandexrender": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 (compatible; YandexRenderResourcesBot/1.0; +http://yandex.com/bots)",
    "bingbot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/131.0.0.0 Safari/537.36",
    "applebot": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
    "duckduckbot": "DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)",
    "baiduspider": "Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)",
    "facebook": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "telegram": "TelegramBot (like TwitterBot)",
    "twitter": "Twitterbot/1.0",
    "linkedin": "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
}
HUMAN_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"


def open_page(browser, path, *, locale="ru-RU", languages=None, scheme="light", storage=None, width=1440, auth=False, ua=HUMAN_UA, human=True):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale=locale, color_scheme=scheme,
                              timezone_id="Europe/Moscow", device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile, user_agent=ua)
    init = FIRST_RENDER
    if human:
        init += "Object.defineProperty(Navigator.prototype, 'webdriver', { get: function () { return false; } });"
    if languages:
        init += "Object.defineProperty(navigator, 'languages', { get: function () { return %s; } });" % json.dumps(languages)
    # Сохранённое значение кладём один раз: дальше страница сама управляет localStorage
    seed = "".join(f"localStorage.setItem({json.dumps(k)}, {json.dumps(v)});" for k, v in (storage or {}).items())
    if auth:
        seed += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',%s);" % json.dumps(json.dumps(USER, ensure_ascii=False))
    init += "if(!sessionStorage.getItem('seeded')){%ssessionStorage.setItem('seeded','1')}" % seed
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    HomeMock().install(page)
    page.goto(BASE + path)
    page.wait_for_function("window.__firstRender !== null", timeout=15000)
    page.wait_for_timeout(600)
    return ctx, page, errors


def state(page):
    return page.evaluate("""() => ({ lang: document.documentElement.lang, title: document.title, theme: document.documentElement.dataset.theme,
        first: window.__firstRender, storedLang: localStorage.getItem('zapusk.lang'), storedTheme: localStorage.getItem('zapusk.theme'),
        meta: document.querySelector('meta[name="theme-color"]').getAttribute('content') })""")


def check(cond, msg):
    if CHECK:
        assert cond, msg


def ui_text(page):
    """Тексты главной: диалогов в моке нет, поэтому весь #root — интерфейс (каталог, меню, заголовки)."""
    page.locator("h1").first.wait_for(timeout=15000)
    return page.locator("#root").inner_text()


ts_re, html_re = bot_regexes()
assert ts_re == html_re, f"BOT_UA в src/utils/isBot.ts и public/boot.js разошлись:\n{ts_re}\n{html_re}"
print("BOT_UA: копии в isBot.ts и public/boot.js совпадают,", len(ts_re), "символов")

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Главная: браузер en-US, выбора нет → en, светлая системная
    ctx, page, errors = open_page(browser, "/", locale="en-US")
    s = state(page)
    print("en-US", s)
    check(s["lang"] == "en" and s["title"].startswith("ZAPUSK") and s["storedLang"] is None, s)
    check(s["first"] == {"theme": "light", "lang": "en"}, s)
    check(not re.search("[А-Яа-яЁё]{4}", ui_text(page)), ui_text(page)[:400])
    shot(page, "browser-lang_home-en-1440")
    check(not errors, errors)
    ctx.close()

    # 2. Главная: браузер zh-TW, системная тёмная → zh, тёмная до первого рендера
    ctx, page, errors = open_page(browser, "/", locale="zh-TW", scheme="dark")
    s = state(page)
    print("zh-TW dark", s)
    check(s["lang"] == "zh" and s["first"] == {"theme": "dark", "lang": "zh"} and s["meta"] == "#121212", s)
    check(not re.search("[А-Яа-яЁё]{4}", ui_text(page)), ui_text(page)[:400])
    shot(page, "browser-lang_home-zh-1440-dark")
    check(not errors, errors)
    ctx.close()

    # 3. Телефон 390: браузер en-GB, системная тёмная
    ctx, page, errors = open_page(browser, "/", locale="en-GB", scheme="dark", width=390)
    s = state(page)
    check(s["lang"] == "en" and s["theme"] == "dark", s)
    shot(page, "browser-lang_home-en-390-dark")
    ctx.close()

    # 4. Список языков: первый поддерживаемый; без поддерживаемых → ru
    for langs, want in ((["de-DE", "zh-TW", "en"], "zh"), (["de-DE", "fr-FR"], "ru"), (["uk-UA", "en-US"], "en")):
        ctx, page, errors = open_page(browser, "/", locale="de-DE", languages=langs)
        s = state(page)
        print(langs, "→", s["lang"])
        check(s["lang"] == want and s["first"]["lang"] == want, (langs, s))
        check(not errors, errors)
        ctx.close()

    # 5. Существующие пользователи: сохранённые язык и тема главнее браузера и не сбрасываются
    ctx, page, errors = open_page(browser, "/", locale="en-US", scheme="light", storage={"zapusk.lang": "ru", "zapusk.theme": "dark"})
    s = state(page)
    print("stored ru/dark", s)
    check(s["lang"] == "ru" and s["first"]["theme"] == "dark" and s["storedLang"] == "ru" and s["storedTheme"] == "dark", s)
    page.emulate_media(color_scheme="light")
    page.reload()
    page.wait_for_timeout(600)
    s = state(page)
    check(s["theme"] == "dark" and s["storedTheme"] == "dark", s)
    ctx.close()

    ctx, page, errors = open_page(browser, "/", locale="zh-CN", scheme="dark", storage={"zapusk.lang": "en", "zapusk.theme": "light"})
    s = state(page)
    check(s["lang"] == "en" and s["first"]["theme"] == "light", s)
    ctx.close()

    # 6. Настройки: «Как в системе» по умолчанию, смена системной темы на лету, явный выбор главнее
    for lang_locale, suffix in (("ru-RU", "ru"), ("en-US", "en")):
        ctx, page, errors = open_page(browser, "/account/settings", locale=lang_locale, scheme="light", auth=True)
        group = page.get_by_role("radiogroup")
        expect(group).to_be_visible(timeout=15000)
        system = group.get_by_role("radio").nth(0)
        light = group.get_by_role("radio").nth(1)
        expect(system).to_have_attribute("aria-checked", "true")
        check(state(page)["theme"] == "light", state(page))
        shot(page, f"browser-theme_settings-system-light-{suffix}-1440")

        page.emulate_media(color_scheme="dark")  # системная тема сменилась — сайт следом, без перезагрузки
        expect(page.locator("html")).to_have_attribute("data-theme", "dark")
        expect(group).to_have_attribute("data-theme-now", "dark")
        check(state(page)["meta"] == "#121212", state(page))
        shot(page, f"browser-theme_settings-system-dark-{suffix}-1440")

        if suffix == "ru":
            light.click()  # явный выбор: сохраняется и не зависит от системы
            expect(page.locator("html")).to_have_attribute("data-theme", "light")
            check(state(page)["storedTheme"] == "light", state(page))
            page.emulate_media(color_scheme="light")
            page.emulate_media(color_scheme="dark")
            page.wait_for_timeout(200)
            check(state(page)["theme"] == "light", state(page))
            page.reload()
            expect(page.get_by_role("radiogroup").get_by_role("radio").nth(1)).to_have_attribute("aria-checked", "true", timeout=15000)
            s = state(page)
            check(s["first"]["theme"] == "light" and s["theme"] == "light", s)
            page.get_by_role("radiogroup").get_by_role("radio").nth(2).click()
            expect(page.locator("html")).to_have_attribute("data-theme", "dark")
            check(state(page)["storedTheme"] == "dark", state(page))
            page.get_by_role("radiogroup").get_by_role("radio").nth(0).click()  # «Как в системе» — ключ убран, тема системная (тёмная)
            page.wait_for_timeout(200)
            s = state(page)
            check(s["storedTheme"] is None and s["theme"] == "dark", s)
            page.emulate_media(color_scheme="light")
            expect(page.locator("html")).to_have_attribute("data-theme", "light")
        check(not errors, errors)
        ctx.close()

    # 7. Настройки на телефоне 390: zh, системная тёмная
    ctx, page, errors = open_page(browser, "/account/settings", locale="zh-CN", scheme="dark", width=390, auth=True)
    group = page.get_by_role("radiogroup")
    expect(group).to_be_visible(timeout=15000)
    check(state(page)["lang"] == "zh", state(page))
    box = group.bounding_box()
    check(box["x"] >= 0 and box["x"] + box["width"] <= 390, box)
    for i in range(3):
        b = group.get_by_role("radio").nth(i).locator("span")
        check(b.evaluate("e => e.scrollWidth <= e.clientWidth + 1"), f"обрезана подпись {i}")
    shot(page, "browser-theme_settings-system-dark-zh-390")
    ctx.close()

    ctx, page, errors = open_page(browser, "/account/settings", locale="ru-RU", scheme="light", width=390, auth=True)
    group = page.get_by_role("radiogroup")
    expect(group).to_be_visible(timeout=15000)
    for i in range(3):
        b = group.get_by_role("radio").nth(i).locator("span")
        check(b.evaluate("e => e.scrollWidth <= e.clientWidth + 1"), f"обрезана подпись {i} (ru)")
    shot(page, "browser-theme_settings-system-light-ru-390")
    ctx.close()

    # 8. Боты: всегда ru и светлая тема, хотя браузер en/zh и системная тема тёмная
    for name, ua in BOTS.items():
        for locale in ("en-US", "zh-CN"):
            ctx, page, errors = open_page(browser, "/", locale=locale, scheme="dark", ua=ua)
            s = state(page)
            print("bot", name, locale, s["lang"], s["theme"])
            check(s["lang"] == "ru" and s["first"] == {"theme": "light", "lang": "ru"} and s["theme"] == "light" and s["meta"] == "#ffffff", (name, s))
            # Русский SEO-заголовок главной из src/seo/pages.json (SEO этап 1): «ЗАПУСК | инженерная платформа»
            check(s["title"] == "ЗАПУСК | инженерная платформа" and s["storedLang"] is None and s["storedTheme"] is None, (name, s))
            check(not errors, errors)
            if name == "googlebot" and locale == "en-US":
                shot(page, "browser-lang_home-googlebot-en-dark-1440")
            ctx.close()

    # 9. Автоматизированный браузер (navigator.webdriver) с обычным UA — тоже ru и светлая
    ctx, page, errors = open_page(browser, "/", locale="en-US", scheme="dark", human=False)
    s = state(page)
    print("webdriver", s["lang"], s["theme"])
    check(s["lang"] == "ru" and s["first"] == {"theme": "light", "lang": "ru"}, s)
    check(page.evaluate("navigator.webdriver") is True, "webdriver")
    ctx.close()

    # 10. Человек с похожим UA (телефон CUBOT) — по браузеру, не бот
    ctx, page, errors = open_page(browser, "/", locale="en-US", scheme="dark", width=390,
                                  ua="Mozilla/5.0 (Linux; Android 10; CUBOT NOTE 20) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")
    s = state(page)
    check(s["lang"] == "en" and s["theme"] == "dark", s)
    ctx.close()

    browser.close()
print("OK site_browser_lang_theme")
