"""Метрика: адрес и заголовок личных страниц.

    VITE_YM_ID=114907777 npx vite build --outDir dist-ym && npx vite preview --outDir dist-ym --port 4175 --strictPort &
    SITE_E2E_URL_YM=http://localhost:4175 python3 e2e/site_metrika_safe_page.py OUT_DIR

Настоящий tag.js не загружается: вместо него заглушка, которая, как tag.js, заменяет window.ym и при каждом вызове
запоминает аргументы, document.title и location.href в момент вызова (tag.js читает их синхронно). Проверки:
  — init вызывается после загрузки tag.js: на личной странице url и заголовок обобщены (/projects/:id, «Проект | ЗАПУСК»),
    без id, query и hash; после вызова заголовок и адрес страницы возвращены;
  — referrer со своего домена обобщён так же;
  — hit на личных страницах: url, title и referer без id и названий; на публичной — настоящие адрес и заголовок;
  — reachGoal и автоцель «Отправка формы» на личной странице видят обобщённый заголовок;
  — accurateTrackBounce выключен, notBounce через 15 с вызывается с обобщённым адресом;
  — на публичной странице init получает настоящие адрес и заголовок;
  — ни в одном вызове и ни в одном запросе к Метрике нет секретного заголовка и id.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_modelplace_mock import ModelplaceMock  # noqa: E402

STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")


class Mock(ModelplaceMock):
    """Превью моделей проверке не нужны: файлов из /tmp/mp_assets в CI может не быть."""

    def route_any(self, route):
        if re.search(r"/modelplace/listings/[^/]+/preview\.(png|stl)", route.request.url):
            return self.err(route, 404, "no_preview")
        return super().route_any(route)

BASE = os.environ.get("SITE_E2E_URL_YM", "http://localhost:4175")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/metrika_safe_page")
OUT.mkdir(parents=True, exist_ok=True)
YM_ID = 114907777
HUMAN = "Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });"
SECRET_TITLE = "СекретноеНазвание"
SECRETS = [SECRET_TITLE, "0b6c-secret", "conv-secret", "tok-secret", "task-secret"]
STUB = ("window.__ymTagLoaded = (window.__ymTagLoaded || 0) + 1; window.__ymSeen = window.__ymSeen || [];"
        "window.ym = function () { window.__ymSeen.push({ a: JSON.parse(JSON.stringify([].slice.call(arguments))),"
        " title: document.title, href: location.href }); };"
        # автоцель «Отправка формы»: обработчик submit tag.js читает document.title
        "document.addEventListener('submit', function () { window.__ymSeen.push({ a: [0, 'form'], title: document.title, href: location.href }); }, true);")

failures: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)


def new_page(browser, consent=None):
    ctx = browser.new_context(viewport={"width": 1280, "height": 860}, locale="ru-RU", base_url=BASE)
    ctx.add_init_script(HUMAN)
    init = {"zapusk.lang": "ru"}
    if consent:
        init["zapusk.cookieConsent"] = consent
    ctx.add_init_script(f"if (!sessionStorage.getItem('__e2e_init')) {{ sessionStorage.setItem('__e2e_init', '1'); "
                        f"for (const [k, v] of Object.entries({json.dumps(init)})) localStorage.setItem(k, v); }}")
    sent: list[str] = []

    def ym(route):
        url = route.request.url
        if "/metrika/tag.js" in url.split("?")[0]:
            return route.fulfill(status=200, content_type="application/javascript", body=STUB)
        sent.append(url + " " + (route.request.post_data or ""))
        return route.fulfill(status=204, body="")

    ctx.route("**/mc.yandex.*/**", ym)
    page = ctx.new_page()
    Mock(stl_path=STL).install(page)
    return ctx, page, sent


def seen(page, method=None):
    calls = page.evaluate("() => window.__ymSeen || []")
    return [c for c in calls if method is None or c["a"][1] == method]


def go(page, path):
    page.evaluate("p => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }", path)
    page.wait_for_timeout(900)


def leaks(obj) -> list[str]:
    s = json.dumps(obj, ensure_ascii=False)
    return [x for x in SECRETS if x in s]


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Личная страница, согласие в момент «Принять»
        ctx, page, sent = new_page(browser)
        page.goto("/projects/0b6c-secret/tasks/task-secret?conversation=conv-secret&utm_source=mail#frag", wait_until="domcontentloaded")
        page.wait_for_selector("#root *", timeout=20000)
        page.wait_for_timeout(800)
        page.evaluate("t => { document.title = t; }", SECRET_TITLE)
        page.get_by_test_id("cookie-accept").click()
        page.wait_for_function("() => window.__ymTagLoaded === 1 && (window.__ymSeen || []).length > 0", timeout=10000)
        inits = seen(page, "init")
        check(len(inits) == 1, f"один init после загрузки tag.js ({len(inits)})")
        if inits:
            i = inits[0]
            check(i["a"][2]["url"] == f"{BASE}/projects/:id/tasks/:id?utm_source=mail", f"init: url обобщён, метки рекламы на месте ({i['a'][2]['url']})")
            check(i["title"] == "Проект | ЗАПУСК", f"init: tag.js видит обобщённый заголовок ({i['title']})")
            check(i["href"] == f"{BASE}/projects/:id/tasks/:id?utm_source=mail", f"init: tag.js видит обобщённый адрес ({i['href']})")
            want = {"ssr": True, "webvisor": False, "clickmap": False, "trackLinks": False, "accurateTrackBounce": False}
            check(all(i["a"][2].get(k) == v for k, v in want.items()), f"init: Вебвизор, карта кликов, учёт ссылок и встроенный таймер отказов выключены ({i['a'][2]})")
        check(page.evaluate("() => document.title") == SECRET_TITLE and "0b6c-secret" in page.url and "#frag" in page.url,
              "после вызова заголовок и адрес страницы возвращены")
        check(not seen(page, "hit"), "первый просмотр — только init, без отдельного hit")

        # hit на личных страницах и цель
        go(page, "/account/ideas")
        hits = seen(page, "hit")
        check(len(hits) == 1 and hits[0]["a"][2] == f"{BASE}/account/ideas" and hits[0]["a"][3]["title"] == "Личный кабинет | ЗАПУСК"
              and hits[0]["a"][3]["referer"] == f"{BASE}/projects/:id/tasks/:id?utm_source=mail",
              f"hit /account/ideas: обобщённые url, title и referer ({hits})")
        reg = page.get_by_role("button", name="Зарегистрироваться")
        if reg.count():
            page.evaluate("t => { document.title = t; }", SECRET_TITLE)
            reg.first.click()
            page.wait_for_selector("#auth-email", timeout=5000)
            goals = seen(page, "reachGoal")
            check(bool(goals) and goals[-1]["a"][2] == "signup_start" and goals[-1]["title"] == "Личный кабинет | ЗАПУСК"
                  and goals[-1]["href"] == f"{BASE}/account/ideas", f"reachGoal: tag.js видит обобщённые заголовок и адрес ({goals})")
            check(page.evaluate("() => document.title") == SECRET_TITLE, "после цели заголовок страницы возвращён")
            page.fill("#auth-email", "user@example.org")
            page.fill("#auth-password", "Passw0rd!x")
            page.locator("#auth-password").press("Enter")
            page.wait_for_timeout(500)
            forms = seen(page, "form")
            check(len(forms) == 1 and forms[0]["title"] == "Личный кабинет | ЗАПУСК", f"автоцель формы: tag.js видит обобщённый заголовок ({forms})")
            check(page.evaluate("() => document.title") == SECRET_TITLE, "после отправки формы заголовок страницы возвращён")
            page.keyboard.press("Escape")
        else:
            check(False, "на /account/ideas нет кнопки «Зарегистрироваться»")
        go(page, "/lab?conversation=conv-secret&version=2")
        hits = seen(page, "hit")
        check(hits[-1]["a"][2] == f"{BASE}/lab" and hits[-1]["a"][3]["title"] == "Лаборатория | ЗАПУСК",
              f"hit /lab: без id объекта ({hits[-1]['a']})")
        go(page, "/invite/project/tok-secret")
        hits = seen(page, "hit")
        check(hits[-1]["a"][2] == f"{BASE}/invite/project/:id" and hits[-1]["a"][3]["title"] == "Приглашение в проект | ЗАПУСК",
              f"hit приглашения: без токена ({hits[-1]['a']})")
        go(page, "/pricing")
        hits = seen(page, "hit")
        real = page.evaluate("() => document.title")
        check(hits[-1]["a"][2] == f"{BASE}/pricing" and hits[-1]["a"][3]["title"] == real and "Тариф" in real
              and hits[-1]["a"][3]["referer"] == f"{BASE}/invite/project/:id",
              f"hit публичной страницы: настоящие адрес и заголовок ({hits[-1]['a']})")
        all_calls = seen(page)
        check(not leaks(all_calls), f"ни в одном вызове нет секретов ({leaks(all_calls)})")
        check(not leaks(sent), f"ни в одном запросе к Метрике нет секретов ({leaks(sent)})")
        (OUT / "calls_private.json").write_text(json.dumps(all_calls, ensure_ascii=False, indent=1))
        ctx.close()

        # 2. Согласие уже есть, вход на личную страницу с реферером со своего домена
        ctx, page, sent = new_page(browser, consent="all")
        page.goto("/billing/pay/0b6c-secret", referer=f"{BASE}/projects/0b6c-secret", wait_until="domcontentloaded")
        page.wait_for_function("() => (window.__ymSeen || []).length > 0", timeout=20000)
        i = seen(page, "init")[0]
        check(i["a"][2]["url"] == f"{BASE}/billing/pay/:id" and i["a"][2]["referrer"] == f"{BASE}/projects/:id" and i["title"] == "Оплата | ЗАПУСК",
              f"init с сохранённым согласием: url, referrer и заголовок обобщены ({i})")
        # «Не отказ» через 15 с: свой вызов notBounce с обобщённым адресом (встроенный таймер tag.js выключен)
        page.wait_for_timeout(16000)
        nb = seen(page, "notBounce")
        check(len(nb) == 1 and nb[0]["href"] == f"{BASE}/billing/pay/:id", f"notBounce через 15 с: tag.js видит обобщённый адрес ({nb})")
        check(not leaks(seen(page)) and not leaks(sent), "секретов в вызовах и запросах нет")
        ctx.close()

        # 3. Публичная страница — как раньше
        ctx, page, sent = new_page(browser, consent="all")
        page.goto("/modelplace?utm_campaign=x", referer="https://example.org/page", wait_until="domcontentloaded")
        page.wait_for_function("() => (window.__ymSeen || []).length > 0", timeout=20000)
        page.wait_for_timeout(500)
        i = seen(page, "init")[0]
        check(i["a"][2]["url"] == f"{BASE}/modelplace?utm_campaign=x" and i["a"][2]["referrer"] == "https://example.org/page",
              f"init на публичной странице: настоящие адрес и внешний referrer ({i['a'][2]})")
        check(i["href"] == f"{BASE}/modelplace?utm_campaign=x", f"init на публичной странице без подмены адреса ({i['href']})")
        ctx.close()
        browser.close()

    print("\nИТОГ:", "OK" if not failures else f"{len(failures)} FAIL")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
