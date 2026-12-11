"""«Недавние объекты» в боковой панели — только после входа (T183, решение Игоря 06.12, 17:00).

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_guest_recent.py [OUT_DIR]

Сценарии:
  guest  — главная (Лаборатория) 1440 и 390: раздела «Недавние объекты» нет ни в развёрнутом меню,
           ни в свёрнутом, ни в выдвижном на телефоне; GET /conversations гость не отправляет;
  login  — вход из шапки: раздел и список проектов появляются без перезагрузки (1440 и 390);
           выход в профиле → возврат на главную по ссылке в меню: раздела нет, перезагрузки не было,
           новых GET /conversations после выхода нет.
  extra  — /lab — Лаборатория без редиректа на «/» (там лендинг): ни Navigate, ни 301 в nginx, dist/lab/index.html — пререндер с canonical /lab; карточка «Начало работы» на /help —
           текст для гостя без пробного режима (GUEST_TRIAL=0).
Скриншоты: recent_{guest|user}_{1440|390}_{light|dark}.png, recent_guest_1440_*_rail.png.
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_auth_guard import BASE, PASSWORD, GuardMock, context, no_overflow, shot  # noqa: E402
from site_mock_api import CONVS, USER  # noqa: E402

FIRST = CONVS[0][1]


def watch_conversations(page):
    """GET /conversations (список проектов) — с признаком авторизации"""
    seen = []
    page.on("request", lambda r: seen.append(r.headers.get("authorization", "").startswith("Bearer "))
            if r.method == "GET" and r.url.split("?")[0].rstrip("/").endswith("/conversations") else None)
    return seen


def no_recent(page):
    expect(page.get_by_test_id("sidebar-recent")).to_have_count(0)
    expect(page.get_by_text("Недавние объекты")).to_have_count(0)
    expect(page.get_by_text(FIRST)).to_have_count(0)


def open_drawer(page):
    page.get_by_role("button", name="Открыть панель").first.click()
    page.wait_for_timeout(500)


def login(page):
    page.get_by_role("button", name="Войти").first.click()
    dlg = page.get_by_role("dialog").filter(has=page.locator("#auth-title"))
    dlg.locator("#auth-email").fill(USER["email"])
    dlg.locator("#auth-password").fill(PASSWORD)
    dlg.get_by_role("button", name="Войти", exact=True).click()
    expect(page.get_by_role("button", name="Войти")).to_have_count(0, timeout=10000)


def run(p, theme, width):
    tag = f"{width}_{theme}"
    browser, page, mobile, errors = context(p, theme, width)
    GuardMock().install(page)
    seen = watch_conversations(page)
    page.goto(BASE + "/lab")
    page.wait_for_load_state("networkidle")
    expect(page.get_by_role("button", name="Войти").first).to_be_visible(timeout=15000)
    if mobile:
        open_drawer(page)
    # 08.12: в разделах ссылок внизу меню нет (они в футере главной) — ждём пункт меню «Фабрика»
    expect(page.get_by_role("link", name="Фабрика").locator("visible=true").first).to_be_visible(timeout=10000)
    expect(page.get_by_test_id("footer-help")).to_have_count(0)
    no_recent(page)
    no_overflow(page)
    shot(page, f"recent_guest_{tag}.png")
    if mobile:
        page.get_by_role("button", name="Закрыть панель").first.click()
        page.wait_for_timeout(300)
    else:
        page.get_by_role("button", name="Свернуть панель").click()
        expect(page.get_by_role("button", name="Развернуть панель")).to_be_visible()
        no_recent(page)
        shot(page, f"recent_guest_{tag}_rail.png")
        page.get_by_role("button", name="Развернуть панель").click()
    assert seen == [], f"гость запросил список проектов: {seen}"

    # Вход — раздел появляется без перезагрузки
    nav = page.evaluate("() => performance.getEntriesByType('navigation').length")
    page.evaluate("() => { window.__noReload = true; }")
    login(page)
    if mobile:
        open_drawer(page)
    recent = page.get_by_test_id("sidebar-recent").locator("visible=true")
    expect(recent).to_be_visible(timeout=10000)
    expect(page.get_by_text(FIRST).locator("visible=true").first).to_be_visible()
    assert seen and all(seen), f"после входа список проектов запрошен с токеном: {seen}"
    no_overflow(page)
    shot(page, f"recent_user_{tag}.png")

    if not mobile:
        # Свёрнутое меню: списка проектов в нём нет и после входа
        page.get_by_role("button", name="Свернуть панель").click()
        expect(page.get_by_test_id("rail-profile")).to_be_visible()
        # выдвижное меню телефона скрыто, но смонтировано — смотрим только видимое
        expect(page.get_by_test_id("sidebar-recent").locator("visible=true")).to_have_count(0)
        page.get_by_role("button", name="Развернуть панель").click()
        expect(recent).to_be_visible()
        # Выход в профиле → на главную по ссылке меню: раздела нет
        page.get_by_test_id("sidebar-profile").locator("visible=true").click()
        expect(page).to_have_url(BASE + "/profile")
        page.get_by_role("button", name="Выйти").click()
        expect(page.get_by_test_id("sidebar-profile")).to_have_count(0, timeout=10000)
        before = len(seen)
        # На /profile гостю сразу открывается окно входа (T180) — закрываем его
        auth = page.get_by_role("dialog").filter(has=page.locator("#auth-title"))
        if auth.count():
            page.keyboard.press("Escape")
            expect(auth).to_have_count(0)
        page.get_by_role("link", name=re.compile(r"^(Лаборатория|На главную)$")).first.click()
        # Из кабинета «На главную» ведёт на лендинг «/» — оттуда в Лабораторию по пункту меню
        if page.url.rstrip("/") == BASE:
            if mobile:
                page.get_by_role("button", name="Открыть панель").first.click()
            page.get_by_role("link", name="Лаборатория", exact=True).locator("visible=true").first.click()
        expect(page).to_have_url(BASE + "/lab")
        expect(page.get_by_role("button", name="Войти").first).to_be_visible()
        page.wait_for_load_state("networkidle")
        no_recent(page)
        assert len(seen) == before, f"после выхода снова запрошен список проектов: {seen[before:]}"
    assert page.evaluate("() => window.__noReload === true"), "страница перезагрузилась"
    assert page.evaluate("() => performance.getEntriesByType('navigation').length") == nav
    assert not errors, errors
    browser.close()
    print("ok", tag)


GUEST_TEXT = "Без входа можно смотреть Моделплейс, Ядро знаний и Инструкцию. Чтобы создавать объекты, войдите или зарегистрируйтесь."


def run_extra(p):
    browser, page, _, errors = context(p, "light", 1440)
    GuardMock().install(page)
    # Лендинг на «/», Лаборатория на /lab: /lab больше не перенаправляет на «/» (ни в SPA, ни в nginx)
    page.goto(BASE + "/lab")
    page.wait_for_timeout(500)
    expect(page).to_have_url(BASE + "/lab", timeout=15000)
    nginx = (Path(__file__).parent.parent / "nginx.conf").read_text(encoding="utf-8")
    assert not re.search(r"location = /lab \{\s*return 301", nginx), "nginx.conf: остался 301 /lab → /"
    lab = Path(__file__).parent.parent / "dist/lab/index.html"
    if lab.is_file():
        html = lab.read_text(encoding="utf-8")
        assert 'http-equiv="refresh"' not in html, "dist/lab: остался meta refresh на /"
        assert '<link rel="canonical" href="https://zapusk.io/lab"' in html, "dist/lab: canonical /lab"
    page.goto(BASE + "/help")
    card = page.get_by_role("link").filter(has_text="Начало работы").first
    expect(card).to_contain_text(GUEST_TEXT, timeout=15000)
    expect(page.get_by_text("Пробный режим")).to_have_count(0)
    shot(page, "help_getting_started_card.png")
    page.goto(BASE + "/help/getting-started")
    expect(page.get_by_role("heading", level=1)).to_have_text("Начало работы", timeout=15000)
    expect(page.get_by_text("Пробный режим")).to_have_count(0)
    expect(page.get_by_role("heading", name="Без входа")).to_be_visible()
    assert not errors, errors
    browser.close()
    print("ok /lab без редиректа, карточка «Начало работы»")


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run(p, theme, width)
        run_extra(p)
    print("OK")
