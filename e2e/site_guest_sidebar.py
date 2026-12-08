"""Блок профиля внизу меню — только после входа; «Открытое ПО» скрыто флагом SHOW_OPEN_SOURCE (решение Игоря 06.12).

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_guest_sidebar.py [OUT_DIR]

Сценарии:
  guest  — главная, Моделплейс, «Инструкция»: блока профиля (аватар, имя, почта) нет ни в развёрнутом меню,
           ни в свёрнутом, ни в выдвижном на телефоне; «Войти» — в шапке; ссылки «Открытое ПО» нет;
  login  — вход из шапки: блок профиля появляется без перезагрузки (развёрнутое и свёрнутое меню),
           выход в профиле — блок исчезает без перезагрузки;
  page   — /open-source по прямой ссылке открывается (уведомления о лицензиях).
Скриншоты: гость 1440 и 390, светлая и тёмная; после входа 1440.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_auth_guard import BASE, OUT, PASSWORD, GuardMock, context, no_overflow, shot  # noqa: E402
from site_mock_api import USER  # noqa: E402

SHOW = json.loads((Path(__file__).parent.parent / "src/config/features.json").read_text(encoding="utf-8"))["SHOW_OPEN_SOURCE"]


def no_profile_block(page):
    expect(page.get_by_test_id("sidebar-profile")).to_have_count(0)
    expect(page.get_by_test_id("rail-profile")).to_have_count(0)
    expect(page.get_by_text("Объекты и аккаунт")).to_have_count(0)


def open_source_hidden(page):
    if not SHOW:
        expect(page.get_by_test_id("footer-open-source")).to_have_count(0)


def run_guest(p, theme, width):
    tag = f"{width}_{theme}"
    browser, page, mobile, errors = context(p, theme, width)
    GuardMock().install(page)
    for path, name in (("/lab", "lab"), ("/modelplace", "modelplace"), ("/help", "help")):
        page.goto(BASE + path)
        page.wait_for_load_state("networkidle")
        expect(page.get_by_role("button", name="Войти").first).to_be_visible(timeout=15000)
        if mobile:
            page.get_by_role("button", name="Открыть панель").first.click()
            page.wait_for_timeout(500)
        # 08.12: в разделах (Лаборатория, Моделплейс) ссылок внизу меню нет — они в футере главной; на /help есть
        expect(page.get_by_role("link", name="Фабрика").locator("visible=true").first).to_be_visible(timeout=10000)
        if name == "help":
            expect(page.get_by_test_id("footer-help").locator("visible=true")).to_be_visible(timeout=10000)
        else:
            expect(page.get_by_test_id("footer-help")).to_have_count(0)
        no_profile_block(page)
        open_source_hidden(page)
        no_overflow(page)
        shot(page, f"sidebar_guest_{tag}_{name}.png")
        if mobile:
            page.get_by_role("button", name="Закрыть панель").first.click()
            page.wait_for_timeout(300)
    if not mobile:
        page.get_by_role("button", name="Свернуть панель").click()
        expect(page.get_by_role("button", name="Развернуть панель")).to_be_visible()
        no_profile_block(page)
        shot(page, f"sidebar_guest_{tag}_rail.png")
        page.get_by_role("button", name="Развернуть панель").click()
    assert not errors, errors
    browser.close()
    print("ok guest", tag)


def run_login(p, theme):
    tag = f"1440_{theme}"
    browser, page, _, errors = context(p, theme, 1440)
    GuardMock().install(page)
    page.goto(BASE + "/modelplace")
    page.wait_for_load_state("networkidle")
    no_profile_block(page)
    nav = page.evaluate("() => performance.getEntriesByType('navigation').length")
    page.evaluate("() => { window.__noReload = true; }")
    page.get_by_role("button", name="Войти").first.click()
    dlg = page.get_by_role("dialog").filter(has=page.locator("#auth-title"))
    dlg.locator("#auth-email").fill(USER["email"])
    dlg.locator("#auth-password").fill(PASSWORD)
    dlg.get_by_role("button", name="Войти", exact=True).click()
    block = page.get_by_test_id("sidebar-profile").locator("visible=true")
    expect(block).to_be_visible(timeout=10000)
    expect(block).to_contain_text(USER["name"])
    expect(block).to_contain_text(USER["email"])
    expect(page.get_by_role("button", name="Войти")).to_have_count(0)
    open_source_hidden(page)
    shot(page, f"sidebar_user_{tag}.png")
    page.get_by_role("button", name="Свернуть панель").click()
    expect(page.get_by_test_id("rail-profile")).to_be_visible()
    shot(page, f"sidebar_user_{tag}_rail.png")
    page.get_by_role("button", name="Развернуть панель").click()
    # Выход из профиля — блок исчезает без перезагрузки
    block.click()
    expect(page).to_have_url(BASE + "/profile")
    page.get_by_role("button", name="Выйти").click()
    expect(page.get_by_test_id("sidebar-profile")).to_have_count(0, timeout=10000)
    expect(page.get_by_role("button", name="Войти").first).to_be_visible()
    assert page.evaluate("() => window.__noReload === true"), "страница перезагрузилась"
    assert page.evaluate("() => performance.getEntriesByType('navigation').length") == nav
    assert not errors, errors
    browser.close()
    print("ok login/logout", tag)


def run_page(p):
    browser, page, _, errors = context(p, "light", 1440)
    GuardMock().install(page)
    page.goto(BASE + "/open-source")
    expect(page.get_by_role("heading", level=1)).to_have_text("Открытое ПО", timeout=15000)
    open_source_hidden(page)
    assert not errors, errors
    browser.close()
    print("ok /open-source по прямой ссылке")


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run_guest(p, theme, width)
        run_login(p, "light")
        run_login(p, "dark")
        run_page(p)
    print("OK", OUT)
