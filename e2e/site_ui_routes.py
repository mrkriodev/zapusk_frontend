"""Все маршруты сайта: открываются без ошибок, помещаются в экран, у кнопок и полей есть имя — гость и вошедший, ru/en/zh, две темы, 390 и 1440.

Список маршрутов сверяется с src/navigation/AppRouter.tsx: новый маршрут без строки в ROUTES роняет сценарий.
Содержание экранов проверяют их собственные сценарии.

    BASE=… SITE_E2E_URL_USER_FILES=… SITE_E2E_URL_SBP=… SITE_E2E_URL_PROJECTS=… python3 e2e/site_ui_routes.py
"""
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
sys.argv = sys.argv[:1]  # соседние модули читают папку снимков из argv
from playwright.sync_api import Error as PlaywrightError, expect  # noqa: E402
from site_billing_sbp import SbpMock  # noqa: E402
from site_factory_mock import FactoryMock, make_org  # noqa: E402
from site_modelplace_mock import ModelplaceMock  # noqa: E402
from site_projects import ProjectsMock  # noqa: E402
from ui_common import BASE, BILLING, NAMELESS as NAMELESS_JS, PROJECTS, STL, check_layout, run, ui_page  # noqa: E402

FILES = os.environ.get("SITE_E2E_URL_USER_FILES", BASE)
# маршрут из AppRouter: (сборка, адрес, куда ведёт — если это переход)
ROUTES = {
    "/": (BASE, "/", None), "/lab": (BASE, "/lab", None), "/profile": (BASE, "/profile", None), "/knowledge": (BASE, "/knowledge", None),
    "/statistics": (BASE, "/statistics?from=old#hit", "/knowledge?from=old#hit"),
    "/modelplace": (BASE, "/modelplace", None), "/modelplace/:id": (BASE, "/modelplace/mp-nozzle", None),
    "/factory": (BASE, "/factory", None), "/factory/join": (BASE, "/factory/join", None), "/factory/vendor": (BASE, "/factory/vendor", None),
    "/factory/vendor/invite": (BASE, "/factory/vendor/invite", None), "/studio": (BASE, "/studio", "/profile"),
    "/account/purchases": (BASE, "/account/purchases", None), "/account/activity": (BASE, "/account/activity", None),
    "/account/orders": (BASE, "/account/orders", "/factory"), "/account/knowledge": (BASE, "/account/knowledge", None),
    "/account/files": (FILES, "/account/files", "/account/knowledge"), "/account/plan": (BASE, "/account/plan", None),
    "/account/team": (BILLING, "/account/team", None), "/billing/pay/:id": (BILLING, "/billing/pay/pay-1", None), "/billing/cancel": (BILLING, "/billing/cancel?token=t", None),
    "/projects": (PROJECTS, "/projects", None), "/projects/new": (PROJECTS, "/projects/new", None), "/projects/:id": (PROJECTS, "/projects/p-rd1", None),
    "/projects/:id/tasks/:taskId": (PROJECTS, "/projects/p-rd1/tasks/t-1", None), "/projects/:id/assemblies/:assemblyId": (PROJECTS, "/projects/p-rd1/assemblies/a-1", None),
    "/invite/project/:token": (PROJECTS, "/invite/project/tok-ok", None), "/project-invites/:token": (PROJECTS, "/project-invites/tok-ok", None),
    "/p/:token": (PROJECTS, "/p/tok-none", None),
    "/account/settings": (BASE, "/account/settings", None), "/account/ideas": (BASE, "/account/ideas", None), "/account/notifications": (BASE, "/account/notifications", None),
    "/legal": (BASE, "/legal", None), "/legal/:doc": (BASE, "/legal/privacy", None), "/open-source": (BASE, "/open-source", None),
    "/help": (BASE, "/help", None), "/help/:slug": (BASE, "/help/no-such-article", None), "/pricing": (BASE, "/pricing", None), "/about": (BASE, "/about", None),
    "/spravochnik": (BASE, "/spravochnik", None), "/spravochnik/:section": (BASE, "/spravochnik/materialy", None), "/spravochnik/:section/:slug": (BASE, "/spravochnik/materialy/no-such-page", None),
    "*": (BASE, "/no-such-page", None),
}

NO_H1, NAMELESS = "нет заголовка h1", "элементы без имени"
# Известные дефекты из docs/spec_notes/ui_tests_tz_note.md: маршрут → [(код, признак в тексте ошибки, когда проявляется)]
KNOWN = {
    **dict.fromkeys(["/profile", "/studio", "/projects/:id", "/projects/:id/tasks/:taskId", "/projects/:id/assemblies/:assemblyId"],
                    [("Д6", NO_H1, lambda user, width: not user)]),
    "/factory/join": [("Д6", NO_H1, lambda user, width: user), ("Д1", NAMELESS, lambda user, width: user and width < 640)],
    **dict.fromkeys(["/knowledge", "/statistics", "/modelplace"], [("Д7", NAMELESS, lambda user, width: width < 640)]),
    "/factory/vendor": [("Д2", NAMELESS, lambda user, width: user)],
}


class RoutesMock:
    """Запрос уходит тому моку, который знает раздел."""

    def __init__(self):
        self.projects, self.billing, self.factory = ProjectsMock(), SbpMock(), FactoryMock(STL, orgs=[make_org()])
        self.base = ModelplaceMock(stl_path=STL)
        self.billing.payment({"product": "plan", "plan": "pro"})
        self.unmatched = []

    def install(self, page):
        page.route(re.compile(r"^https://zapusk\.io/api/.*"), self.handle)

    def handle(self, route):
        path = re.sub(r"^https://zapusk\.io/api|\?.*$", "", route.request.url)
        if path.startswith(("/projects", "/project-", "/public/")):
            return self.projects.handle(route)
        if re.match(r"/billing|/account/(plans|usage|subscription)|/plans", path):
            return self.billing.handle(route)
        if path.startswith("/factory/"):
            return self.factory.handle(route)
        if re.search(r"/preview\.(png|stl)$", path):
            return self.base.err(route, 404, "no_preview")  # картинки каталога здесь не нужны
        return self.base.route_any(route)


def routes_listed(_browser):
    src = (Path(__file__).parents[1] / "src/navigation/AppRouter.tsx").read_text(encoding="utf-8")
    src = re.sub(r"\{/\*.*?\*/\}", "", src, flags=re.S)
    declared = set(re.findall(r'<Route path="([^"]+)"', src))
    assert declared == set(ROUTES), {"нет в ROUTES": sorted(declared - set(ROUTES)), "нет в AppRouter": sorted(set(ROUTES) - declared)}


def visit(page, base, url, target, lang, known):
    """Открыть страницу и вернуть список замечаний."""
    page.goto(base + url)
    if target:
        expect(page).to_have_url(base + target)
    page.wait_for_function("() => !document.querySelector('[data-route-fallback]') && document.querySelector('h1, h2, main')")
    bad = []
    if NO_H1 in known:  # пока грузится профиль, мелькает экран гостя со своим h1 — смотрим на устоявшуюся страницу
        page.wait_for_load_state("networkidle")
        for _ in range(20):
            if not page.locator("h1").count():
                bad.append(NO_H1)
                break
            page.wait_for_timeout(150)
    else:
        try:
            page.locator("h1").first.wait_for(state="attached", timeout=10000)
        except PlaywrightError:
            bad.append(NO_H1)
    page.wait_for_timeout(150)
    for _ in range(20):  # блок с известным дефектом догружается после заголовка
        if NAMELESS not in known or page.evaluate(NAMELESS_JS):
            break
        page.wait_for_timeout(150)
    if not page.title().strip():
        bad.append("пустой заголовок вкладки")
    if not (page.locator("html").get_attribute("lang") or "").startswith(lang):
        bad.append("язык страницы не " + lang)
    try:
        check_layout(page, url)
    except AssertionError as e:
        bad.append(str(e)[:400])
    if page.errors:
        bad.append(f"исключения {page.errors}")
        page.errors.clear()
    return bad


def walk(browser, user, lang, theme, width):
    bad = []
    for base in dict.fromkeys(b for b, _, _ in ROUTES.values()):
        with ui_page(browser, RoutesMock(), user=user, width=width, theme=theme, lang=lang) as page:
            for name, (b, url, target) in ROUTES.items():
                if b != base:
                    continue
                known = [(code, sign) for code, sign, when in KNOWN.get(name, []) if when(user, width)]
                try:
                    found = visit(page, base, url, target, lang, [sign for _, sign in known])
                except AssertionError as e:
                    bad.append(f"{name}: {str(e)[:400]}")
                    continue
                bad += [f"{name}: {f}" for f in found if not any(sign in f for _, sign in known)]
                bad += [f"{name}: дефект {code} исправлен — уберите строку из KNOWN и из списка" for code, sign in known if not any(sign in f for f in found)]
    assert not bad, "\n  " + "\n  ".join(bad)


def guest_ru_light_390(browser):
    walk(browser, False, "ru", "light", 390)


def user_en_dark_390(browser):
    walk(browser, True, "en", "dark", 390)


def user_zh_dark_1440(browser):
    walk(browser, True, "zh", "dark", 1440)


if __name__ == "__main__":
    run(routes_listed, guest_ru_light_390, user_en_dark_390, user_zh_dark_1440)
