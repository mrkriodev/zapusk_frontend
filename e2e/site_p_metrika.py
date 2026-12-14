"""P5: Метрика не видит токен внешней ссылки /p/{token}.

    VITE_YM_ID=114907777 npx vite build --outDir dist-ym && npx vite preview --outDir dist-ym --port 4175 --strictPort &
    SITE_E2E_URL_YM=http://localhost:4175 python3 e2e/site_p_metrika.py OUT_DIR

Согласие «Принять» (вся аналитика), запросы к mc.yandex.ru перехватываются (site_metrica_consent.new_page).
Очередь window.ym.a перед каждой выгрузкой документа сохраняется в sessionStorage — так видно, что ушло бы в Метрику
до перезагрузки. Проверки:
  — прямая загрузка /p/{token}: tag.js не запрашивается, window.ym нет, meta referrer=no-referrer и robots=noindex;
  — уход с /p/ внутри SPA (ссылка на главную): счётчик в этом документе так и не стартует;
  — загрузка / — счётчик стартует; затем переход внутри SPA на /p/{token} («Назад»/«Вперёд», popstate):
    документ перезагружается, ни init, ни hit, ни referer с токеном в очереди нет, после перезагрузки tag.js не грузится;
  — полный адрес токена нигде в запросах к mc.yandex.ru.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_metrica_consent import new_page, queue  # noqa: E402

BASE_YM = os.environ.get("SITE_E2E_URL_YM", "http://localhost:4175")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/p_metrika")
OUT.mkdir(parents=True, exist_ok=True)
TOKEN = "pTok_SECRET_9f3a1c"
# Только верхний документ: iframe (FingerprintJS) без своей очереди ym дали бы лишние записи
SAVE_QUEUE = ("if (window.top === window) addEventListener('pagehide', () => { try { const q = (window.ym && window.ym.a || []).map((a) => JSON.stringify(a));"
              " const all = JSON.parse(sessionStorage.getItem('__ymq') || '[]'); all.push({ href: location.href, q });"
              " sessionStorage.setItem('__ymq', JSON.stringify(all)); } catch (e) {} });")

failures: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)


def wait_root(page):
    page.wait_for_selector("#root *", timeout=20000)
    page.wait_for_timeout(1200)


def saved_queues(page):
    return json.loads(page.evaluate("() => sessionStorage.getItem('__ymq') || '[]'"))


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Прямая загрузка /p/{token} и уход с неё внутри SPA
        ctx, page, tags, other = new_page(browser, BASE_YM, consent="all")
        ctx.add_init_script(SAVE_QUEUE)
        page.goto(f"/p/{TOKEN}", wait_until="domcontentloaded")
        wait_root(page)
        check(not tags, f"/p/: tag.js не запрашивается ({tags})")
        check(page.evaluate("() => typeof window.ym") == "undefined", "/p/: window.ym нет")
        metas = page.evaluate("() => ({ ref: document.querySelector('meta[name=referrer]')?.content, robots: document.querySelector('meta[name=robots]')?.content })")
        check(metas["ref"] == "no-referrer" and "noindex" in (metas["robots"] or ""), f"/p/: meta referrer=no-referrer и robots=noindex ({metas})")
        n_ref = page.evaluate("() => document.querySelectorAll('meta[name=referrer]').length")
        check(n_ref == 1, f"/p/: один meta referrer ({n_ref})")
        page.evaluate("() => { history.pushState({}, '', '/'); dispatchEvent(new PopStateEvent('popstate')); }")
        page.wait_for_timeout(1500)
        check(page.evaluate("() => location.pathname") == "/", "переход внутри SPA на /")
        check(not tags and page.evaluate("() => typeof window.ym") == "undefined",
              "документ открыт с /p/: после ухода внутри SPA счётчик не стартует")
        page.screenshot(path=str(OUT / "p-direct-then-home.png"))
        ctx.close()

        # 2. Счётчик уже загружен, переход внутри SPA на /p/{token}
        ctx, page, tags, other = new_page(browser, BASE_YM, consent="all")
        ctx.add_init_script(SAVE_QUEUE)
        page.goto("/", wait_until="domcontentloaded")
        wait_root(page)
        check(len(tags) == 1, f"/: tag.js запрошен один раз ({len(tags)})")
        q = queue(page)
        check(any(a[1] == "init" for a in q), "/: init в очереди")
        with page.expect_event("load", timeout=15000):
            page.evaluate(f"() => {{ history.pushState({{}}, '', '/p/{TOKEN}'); dispatchEvent(new PopStateEvent('popstate')); }}")
        wait_root(page)
        check(page.evaluate("() => location.pathname") == f"/p/{TOKEN}", "после перезагрузки адрес /p/{token}")
        check(len(tags) == 1, f"после перезагрузки на /p/ tag.js не запрашивается снова ({len(tags)})")
        check(page.evaluate("() => typeof window.ym") == "undefined", "после перезагрузки window.ym нет")
        saved = saved_queues(page)
        check(len(saved) == 1 and saved[0]["href"].endswith(f"/p/{TOKEN}"), f"выгружен ровно один документ со счётчиком ({[s['href'] for s in saved]})")
        leaked = [a for s in saved for a in s["q"] if TOKEN in a]
        check(not leaked, f"в очереди Метрики до перезагрузки нет токена ({leaked[:2]})")
        check(any('"hit"' not in a and '"init"' in a for s in saved for a in s["q"]), "в сохранённой очереди есть init с /")

        # 3. Уход с /p/ на главную (это уже новый документ с /p/) — счётчик не стартует, токен не уходит
        page.evaluate("() => { history.pushState({}, '', '/'); dispatchEvent(new PopStateEvent('popstate')); }")
        page.wait_for_timeout(1500)
        check(len(tags) == 1, "уход с /p/ внутри SPA: tag.js не грузится")
        page.goto("/", wait_until="domcontentloaded")
        wait_root(page)
        check(len(tags) == 2, f"загрузка / — счётчик снова стартует ({len(tags)})")
        q = [json.dumps(a) for a in queue(page)]
        check(not [a for a in q if TOKEN in a], "init/referer на / без токена")
        check(not [u for u in tags + other if TOKEN in u], "токена нет ни в одном запросе к mc.yandex.ru")
        ctx.close()

        # 4. Сборка с проектами: страница /p/{token} смонтирована — meta referrer один (не задваивается хуком страницы)
        base_proj = os.environ.get("SITE_E2E_URL_PROJECTS", "").rstrip("/")
        if base_proj:
            ctx = browser.new_context(base_url=base_proj)
            page = ctx.new_page()
            page.route("**/api/**", lambda r: r.fulfill(status=404, content_type="application/json", body='{"detail": {"code": "not_found"}}'))
            page.goto(f"/p/{TOKEN}", wait_until="domcontentloaded")
            wait_root(page)
            refs = page.evaluate("() => [...document.querySelectorAll('meta[name=referrer]')].map((m) => m.content)")
            check(refs == ["no-referrer"], f"/p/ (проекты): один meta referrer=no-referrer ({refs})")
            ctx.close()
        browser.close()

    print(f"\n{len(failures)} FAIL" if failures else "\nвсё ок")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
