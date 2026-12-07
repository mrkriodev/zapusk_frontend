"""T137: заголовок шапки не повторяет подсвеченный пункт развёрнутого меню.

    npm run build && npx vite preview --port 4199 --strictPort &
    BASE=http://localhost:4199 python3 e2e/site_header_titles.py OUT_DIR [before|after]

Обходит все маршруты сайта на моках (e2e/site_mock_api.py и site_modelplace_mock.py, без запросов к модели) на 1440 и 390:
— снимок каждого маршрута (OUT_DIR/<режим>-<маршрут>-<ширина>.png);
— report-<режим>.json: текст шапки, виден ли он, активный пункт меню, первые заголовки страницы.
В режиме after проверяет правило:
  1440, меню развёрнуто — название раздела, совпадающее с активным пунктом, скрыто; собственное название видно;
  1440, меню свёрнуто, и 390 — название в шапке видно всегда;
  видимый заголовок шапки не повторяется первым заголовком страницы (h1.sr-only для поиска и скринридеров не считается).
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_modelplace_mock import ModelplaceMock  # noqa: E402
from site_studio import ARGS, STL, VIEWPORTS  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/header-titles")
MODE = sys.argv[2] if len(sys.argv) > 2 else "after"
OUT.mkdir(parents=True, exist_ok=True)

CHAT = "Камера сгорания ЖРД 2 кН"
# (имя, адрес, ожидаемое название в шапке; True — совпадает с активным пунктом меню).
# "" — шапка без названия: h1 с тем же текстом стоит сразу под ней (Настройки, Заказы, Тарифный план, Документы, 404).
ROUTES = [
    ("lab", "/lab", "Лаборатория", True),
    ("lab-chat", "/lab", CHAT, False),
    ("knowledge", "/knowledge", "Ядро знаний", True),
    ("modelplace", "/modelplace", "Моделплейс", True),
    ("modelplace-item", "/modelplace/mp-nozzle", "Моделплейс", True),
    ("factory", "/factory", "Фабрика", True),
    ("factory-join", "/factory/join", "Стать фабрикантом", False),
    ("factory-vendor", "/factory/vendor", "Кабинет фабриканта", False),
    ("factory-invite", "/factory/vendor/invite", "Приглашение", False),
    ("studio", "/studio", "Мои объекты", True),  # T151-10: отдельной Студии нет — редирект в «Мои объекты»
    ("profile", "/profile", "Мои объекты", True),
    ("activity", "/account/activity", "История активности", True),
    ("orders", "/account/orders", "Фабрика", True),  # T151-10: API заказов нет — редирект в Фабрику
    ("purchases", "/account/purchases", "Запросы на покупку", True),
    ("ideas", "/account/ideas", "Мои идеи", True),
    ("personal-core", "/account/knowledge", "Личное ядро знаний", True),
    ("plan", "/account/plan", "Тарифный план", True),  # тарифы v2: своё название в шапке, без h1 под ней
    ("settings", "/account/settings", "", False),
    ("legal", "/legal", "", False),
    ("legal-doc", "/legal/terms", "Пользовательское соглашение", False),
    ("not-found", "/no-such-page", "", False),
]

PROBE = """() => {
  const vis = (e) => !!e && getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0;
  const head = document.querySelector('header [data-header-title]') || document.querySelector('header .truncate');
  const nav = [...document.querySelectorAll('aside a[aria-current=page]')].filter(vis).map((a) => a.textContent.trim());
  const main = head ? head.closest('header').nextElementSibling : document.body;
  const heads = [...(main || document.body).querySelectorAll('h1, h2')].filter((h) => vis(h) && !h.classList.contains('sr-only')).slice(0, 3).map((h) => [h.tagName, h.textContent.trim()]);
  return { title: head ? head.textContent.trim() : null, titleVisible: vis(head), activeNav: nav, headings: heads };
}"""


class TitlesMock(ModelplaceMock):
    def route_any(self, route):
        # Превью моделей для проверки шапки не нужны (файлов из /tmp/mp_assets может не быть)
        if re.search(r"/modelplace/listings/[^/]+/preview\.(png|stl)", route.request.url):
            return self.err(route, 404, "no_preview")
        return super().route_any(route)

    def handle(self, route):
        path = re.sub(r"^/api", "", route.request.url.split("zapusk.io", 1)[1].split("?")[0])
        if path == "/conversations/c-chamber" and route.request.method == "GET":
            return self.ok(route, {"id": "c-chamber", "title": CHAT, "current_version": 3, "messages": [], "current_cad": None,
                                   "dialog_state": None, "message_count": 0, "created_at": "2026-11-20T10:00:00Z",
                                   "updated_at": "2026-12-03T10:00:00Z", "user_id": "u-1"})
        return super().handle(route)


def page_for(browser, viewport, collapsed=False):
    ctx = browser.new_context(viewport=VIEWPORTS[viewport], device_scale_factor=1, color_scheme="light")
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','light');localStorage.setItem('zapusk.sidebarCollapsed','{1 if collapsed else 0}');")
    page = ctx.new_page()
    TitlesMock(stl_path=STL).install(page)
    return page


EMPTY_CONVS = re.compile(r"^https://zapusk\.io/api/conversations(\?.*)?$")


def open_route(page, name, path, viewport):
    # «Лаборатория без открытой беседы» — у пользователя нет бесед (иначе открывается последняя)
    if name == "lab":
        page.route(EMPTY_CONVS, lambda route: route.fulfill(status=200, content_type="application/json", body='{"items": [], "total": 0}'))
    else:
        page.unroute(EMPTY_CONVS)
    page.goto(BASE + path)
    expect(page.locator("header").first).to_be_visible()
    try:
        page.wait_for_load_state("networkidle", timeout=8000)
    except Exception:
        pass  # фоновые запросы (картинки каталога) не мешают проверке шапки
    if name == "lab-chat":
        if viewport == "phone":
            page.get_by_role("button", name="Открыть панель").click()
        page.locator("aside:visible").get_by_text(CHAT, exact=True).first.click()
        expect(page.locator("header").first).to_contain_text(CHAT, timeout=10000)
        page.mouse.move(700, 5)
    page.wait_for_timeout(500)


def main():
    report = {}
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        for viewport, collapsed in (("desktop", False), ("desktop", True), ("phone", False)):
            key = f"{viewport}{'-collapsed' if collapsed else ''}"
            page = page_for(browser, viewport, collapsed)
            for name, path, expected, dup in ROUTES:
                if collapsed and name == "lab-chat":
                    continue  # в свёрнутом меню списка бесед нет; собственное название видно и так
                open_route(page, name, path, viewport)
                info = page.evaluate(PROBE)
                report[f"{key}:{name}"] = info
                if not collapsed:
                    page.screenshot(path=str(OUT / f"{MODE}-{name}-{1440 if viewport == 'desktop' else 390}.png"))
                if MODE != "after" or expected is None:
                    continue
                problems = []
                if info["title"] != expected:
                    problems.append(f"шапка «{info['title']}», ждали «{expected}»")
                should_show = expected != "" and not (viewport == "desktop" and not collapsed and dup)
                if expected != "" and info["titleVisible"] != should_show:
                    problems.append(f"видимость шапки {info['titleVisible']}, ждали {should_show}")
                if viewport == "desktop" and not collapsed and dup and expected not in info["activeNav"]:
                    problems.append(f"в меню не подсвечено «{expected}»: {info['activeNav']}")
                if info["titleVisible"] and info["headings"] and info["headings"][0][1] == info["title"]:
                    problems.append(f"первый заголовок страницы повторяет шапку: {info['headings'][0]}")
                if problems:
                    failures.append(f"{key} {name}: " + "; ".join(problems))
                print("ok" if not problems else "FAIL", key, name, info["title"], "visible" if info["titleVisible"] else "hidden",
                      info["activeNav"], info["headings"][:1], flush=True)
            page.context.close()
        browser.close()
    (OUT / f"report-{MODE}.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
    assert not failures, "\n".join(failures)


if __name__ == "__main__":
    main()
