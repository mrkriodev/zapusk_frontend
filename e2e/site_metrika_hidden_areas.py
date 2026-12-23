"""Метрика: личные области страницы закрыты от записи (класс ym-hide-content).

    VITE_YM_ID=114907777 npx vite build --outDir dist-ym && npx vite preview --outDir dist-ym --port 4175 --strictPort &
    SITE_E2E_URL_YM=http://localhost:4175 python3 e2e/site_metrika_hidden_areas.py OUT_DIR

Вошедший пользователь, согласие «Принять». Настоящий tag.js не загружается: запросы к mc.yandex.* получают пустой ответ.
Проверки:
  — на любой странице закрыты: меню (десктоп и телефон: имя, фото, чаты, объекты), название в шапке, кнопки шапки
    (аккаунт, уведомления, идеи), окна (вход, панель идей) и всё, что лежит в <body> вне #root (порталы: модалки, списки);
  — на личных страницах (Лаборатория, кабинет, проекты, оплата, приглашения, неизвестный адрес) закрыт весь каркас
    вместе с содержимым; на публичных (лендинг, Моделплейс, тарифы, справка) содержимое открыто;
  — имя, почта пользователя и названия объектов из меню видны только внутри закрытых областей
    (на Моделплейсе — почта: имя автора и опубликованные модели там публичны);
  — класс возвращается, если React перезаписал className у элемента портала.
Список закрытых областей по страницам — OUT_DIR/hidden_areas.json.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import CONVS, USER  # noqa: E402
from site_modelplace_mock import ModelplaceMock  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL_YM", "http://localhost:4175")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/metrika_hidden_areas")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
HUMAN = "Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });"
HIDE = "ym-hide-content"
PRIVATE_TEXT = [USER["name"], USER["email"]] + [c[1] for c in CONVS[:3]]

PUBLIC_PAGES = ["/", "/modelplace", "/pricing", "/help"]
PRIVATE_PAGES = ["/lab", "/account/settings", "/account/ideas", "/profile", "/projects/0b6c-secret", "/billing/pay/0b6c-secret",
                 "/invite/project/tok-secret", "/no-such-page"]

failures: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)


class Mock(ModelplaceMock):
    """Превью моделей проверке не нужны: файлов из /tmp/mp_assets в CI может не быть."""

    def route_any(self, route):
        if re.search(r"/modelplace/listings/[^/]+/preview\.(png|stl)", route.request.url):
            return self.err(route, 404, "no_preview")
        return super().route_any(route)


PROBE = """([hide, texts]) => {
  const hidden = (el) => !!el && !!el.closest('.' + hide);
  const q = (sel) => [...document.querySelectorAll(sel)];
  const leaks = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent || '';
    const hit = texts.find((x) => t.includes(x));
    if (hit && !hidden(n.parentElement)) leaks.push(hit + ' <' + n.parentElement.tagName.toLowerCase() + ' class="' + (n.parentElement.className || '').toString().slice(0, 60) + '">');
  }
  for (const img of q('img[alt]')) { const hit = texts.find((x) => img.alt.includes(x)); if (hit && !hidden(img)) leaks.push(hit + ' <img alt>'); }
  for (const el of q('[aria-label],[title]')) {
    const v = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '');
    const hit = texts.find((x) => v.includes(x)); if (hit && !hidden(el)) leaks.push(hit + ' [aria-label/title]');
  }
  const main = document.querySelector('[data-ym-layout] [data-hdr]');
  return {
    asides: q('[data-ym-layout] > aside').map((a) => hidden(a)),
    title: hidden(document.querySelector('[data-header-title]')),
    actions: hidden(document.querySelector('[data-header-actions]')),
    dialogs: hidden(document.querySelector('[data-ym-dialogs]')),
    layoutPrivate: !!document.querySelector('[data-ym-private].' + hide),
    main: main ? hidden(main) : null,
    bodyOutsideRoot: [...document.body.children].filter((e) => e.id !== 'root' && e.tagName !== 'SCRIPT').map((e) => e.classList.contains(hide)),
    leaks,
    areas: q('.' + hide).filter((e) => !e.parentElement.closest('.' + hide)).map((e) => {
      const d = e.dataset; const tag = e.tagName.toLowerCase();
      return tag + (e.id ? '#' + e.id : '') + (d.headerTitle !== undefined ? '[data-header-title]' : '') + (d.headerActions !== undefined ? '[data-header-actions]' : '')
        + (d.ymDialogs !== undefined ? '[data-ym-dialogs]' : '') + (d.ymPrivate !== undefined ? '[data-ym-private]' : '');
    }),
  };
}"""


def main():
    report = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", base_url=BASE)
        ctx.add_init_script(HUMAN)
        init = {"zapusk.lang": "ru", "zapusk.cookieConsent": "all", "zapusk.authToken": "site-token",
                "zapusk.authUser": json.dumps(USER, ensure_ascii=False)}
        ctx.add_init_script(f"if (!sessionStorage.getItem('__e2e_init')) {{ sessionStorage.setItem('__e2e_init', '1'); "
                            f"for (const [k, v] of Object.entries({json.dumps(init)})) localStorage.setItem(k, v); }}")
        tags: list[str] = []

        def ym(route):
            if "/metrika/tag.js" in route.request.url.split("?")[0]:
                tags.append(route.request.url)
                return route.fulfill(status=200, content_type="application/javascript", body="window.__ymTagLoaded = 1;")
            return route.fulfill(status=204, body="")

        ctx.route("**/mc.yandex.*/**", ym)
        page = ctx.new_page()
        Mock(stl_path=STL).install(page)
        page.goto("/pricing", wait_until="domcontentloaded")
        page.wait_for_function("() => window.__ymTagLoaded === 1", timeout=20000)
        for path in PUBLIC_PAGES + PRIVATE_PAGES:
            page.evaluate("p => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }", path)
            page.wait_for_timeout(1500)
            # Моделплейс публичный: имя автора и названия опубликованных моделей там открыты
            texts = [USER["email"]] if path == "/modelplace" else PRIVATE_TEXT
            r = page.evaluate(PROBE, [HIDE, texts])
            report[path] = r["areas"]
            private = path in PRIVATE_PAGES
            check(r["asides"] and all(r["asides"]) and r["title"] and r["actions"] and r["dialogs"],
                  f"{path}: меню, название в шапке, кнопки шапки и окна закрыты ({ {k: r[k] for k in ('asides', 'title', 'actions', 'dialogs')} })")
            check(r["layoutPrivate"] == private and r["main"] == private,
                  f"{path}: {'весь каркас и содержимое закрыты' if private else 'содержимое открыто'} (каркас {r['layoutPrivate']}, содержимое {r['main']})")
            check(all(r["bodyOutsideRoot"]), f"{path}: всё в <body> вне #root закрыто ({r['bodyOutsideRoot']})")
            check(not r["leaks"], f"{path}: имя, почта и названия объектов только в закрытых областях ({r['leaks'][:4]})")
        check(USER["name"] in page.evaluate("() => document.body.innerText"), "имя пользователя на странице есть (проверка не пустая)")
        # Порталы: новый узел в <body> и перезапись className
        page.evaluate("() => { const d = document.createElement('div'); d.id = 'e2e-portal'; d.textContent = 'x'; document.body.appendChild(d); }")
        page.wait_for_timeout(200)
        check(HIDE in (page.get_attribute("#e2e-portal", "class") or ""), "новый узел в <body> закрыт")
        page.evaluate("() => { document.getElementById('e2e-portal').className = 'fixed inset-0'; }")
        page.wait_for_timeout(200)
        check(HIDE in (page.get_attribute("#e2e-portal", "class") or ""), "после перезаписи className класс возвращён")
        # Телефон: открытое меню закрыто
        page.set_viewport_size({"width": 390, "height": 844})
        page.evaluate("p => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }", "/pricing")
        page.wait_for_timeout(1000)
        page.get_by_role("button", name="Открыть панель").click()
        page.wait_for_timeout(600)
        r = page.evaluate(PROBE, [HIDE, PRIVATE_TEXT])
        check(all(r["asides"]) and not r["leaks"], f"390, открытое меню: закрыто, личного вне закрытых областей нет ({r['leaks'][:4]})")
        page.screenshot(path=str(OUT / "pricing-390-menu.png"))
        check(len(tags) == 1, f"tag.js загружен один раз ({len(tags)})")
        ctx.close()
        browser.close()
    (OUT / "hidden_areas.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
    print("\nИТОГ:", "OK" if not failures else f"{len(failures)} FAIL")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
