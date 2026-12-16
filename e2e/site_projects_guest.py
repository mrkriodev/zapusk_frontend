"""«Проекты» только для зарегистрированных (Игорь, 15.12): гость пункт меню не видит — ни в развёрнутой панели
(вместе с подпунктами), ни в свёрнутой (значки с подсказками), ни в мобильной. Вошёл — пункт появляется без
перезагрузки, вышел — исчезает. Прямой заход гостя на /projects, /projects/new, /projects/:id, /projects/:id/tasks/:id —
заглушка «Проекты доступны после входа» с кнопкой «Войти» (не 404), запросов к /projects нет.
Публичные /p/:token и /invite/project/:token для гостя без заглушки и без 404.

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 &
    SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_projects_guest.py [OUT_DIR]

Без SITE_E2E_URL_PROJECTS сценарии пропускаются (пункт «Проекты» есть только в сборке с флагом).
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_projects import ME, ProjectsMock  # noqa: E402

BASE_ON = os.environ.get("SITE_E2E_URL_PROJECTS", "").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/projects_guest")
OUT.mkdir(parents=True, exist_ok=True)


def new_page(browser, mock, width=1440, authed=False, collapsed=False, dark=False):
    ctx = browser.new_context(viewport={"width": width, "height": 844 if width < 500 else 900}, locale="ru-RU", timezone_id="Europe/Moscow",
                              service_workers="block", device_scale_factor=2 if width < 500 else 1)
    init = f"localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
    if collapsed:
        init += "localStorage.setItem('zapusk.sidebarCollapsed','1');"
    if authed:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(ME, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return page, errors


def shot(page, name):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", name)


def menu(page):
    return page.locator("aside:visible").first


def projects_link(page):
    return menu(page).get_by_role("link", name="Проекты", exact=True)


def main():
    if not BASE_ON:
        print("skip: SITE_E2E_URL_PROJECTS не задан")
        print("OK site_projects_guest")
        return
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Гость, развёрнутая панель: пункта нет, остальные пункты на месте
        mock = ProjectsMock()
        page, errors = new_page(browser, mock)
        page.goto(BASE_ON + "/lab")
        expect(menu(page).get_by_role("link", name="Моделплейс", exact=True)).to_be_visible(timeout=15000)
        expect(projects_link(page)).to_have_count(0)
        expect(page.get_by_test_id("projects-subnav")).to_have_count(0)
        shot(page, "guest-menu-1440-light")

        # 2. Прямой заход гостя — заглушка со входом, не 404, запросов к /projects нет
        for path in ("/projects", "/projects?tab=member", "/projects/new", "/projects/p-rd1", "/projects/p-rd1/tasks/t-1"):
            page.goto(BASE_ON + path)
            stub = page.get_by_test_id("projects-guest")
            expect(stub).to_be_visible(timeout=15000)
            expect(stub.get_by_role("button", name="Войти")).to_be_visible()
            expect(page.get_by_text("Страница не найдена")).to_have_count(0)
            # подпункты в меню не раскрываются: самого пункта нет
            expect(projects_link(page)).to_have_count(0)
            expect(page.get_by_test_id("projects-subnav")).to_have_count(0)
            if path == "/projects":
                shot(page, "guest-projects-stub-1440-light")
        assert not [r for r in mock.reqs if r[1].startswith("/projects")], mock.reqs

        # 3. Вход из заглушки — пункт и список появляются без перезагрузки
        page.goto(BASE_ON + "/projects")
        expect(page.get_by_test_id("projects-guest")).to_be_visible(timeout=15000)
        page.evaluate("() => { window.__sameDocument = true; }")  # метка: страница не перезагружалась
        page.get_by_test_id("projects-guest").get_by_role("button", name="Войти").click()
        dlg = page.get_by_role("dialog")
        dlg.locator("#auth-email").fill(ME["email"])
        dlg.locator("#auth-password").fill("secret-pass-1")
        dlg.locator("button[type=submit]").click()
        expect(page.get_by_role("dialog")).to_have_count(0, timeout=10000)
        expect(projects_link(page)).to_have_count(1)
        expect(page.get_by_test_id("projects-guest")).to_have_count(0)
        expect(page.get_by_test_id("project-card").first).to_be_visible(timeout=10000)
        expect(page.get_by_test_id("projects-subnav").get_by_role("link")).to_have_text(["Мои проекты", "Где я участник", "Создать проект"])
        assert page.evaluate("() => window.__sameDocument === true"), "после входа страница перезагрузилась"
        shot(page, "signed-in-projects-1440-light")

        # 4. Выход («Выйти» в профиле) — пункт исчезает без перезагрузки; профиль открываем из меню, не по адресу
        menu(page).get_by_test_id("sidebar-profile").click()
        expect(page.get_by_role("button", name="Выйти", exact=True).first).to_be_visible(timeout=15000)
        page.get_by_role("button", name="Выйти", exact=True).first.click()
        # переход в раздел без перезагрузки (как по ссылке): профиль гостя ведёт себя по-своему, нам важно меню
        page.keyboard.press("Escape")
        page.evaluate("() => { history.pushState({}, '', '/lab'); dispatchEvent(new PopStateEvent('popstate')); }")
        expect(menu(page).get_by_role("link", name="Моделплейс", exact=True)).to_be_visible(timeout=10000)
        expect(projects_link(page)).to_have_count(0)
        assert page.evaluate("() => window.__sameDocument === true"), "после выхода страница перезагрузилась"
        assert not errors, errors
        page.context.close()
        print("ok guest expanded, stubs, sign in/out")

        # 5. Свёрнутая панель: гость — без значка «Проекты», вошедший — со значком
        for authed in (False, True):
            mock = ProjectsMock()
            page, errors = new_page(browser, mock, authed=authed, collapsed=True)
            page.goto(BASE_ON + "/lab")
            expect(menu(page).get_by_role("button", name="Развернуть панель")).to_be_visible(timeout=15000)
            expect(menu(page).get_by_role("link", name="Моделплейс", exact=True)).to_be_visible()
            expect(projects_link(page)).to_have_count(1 if authed else 0)
            if authed:
                projects_link(page).hover()
                expect(page.get_by_role("tooltip").filter(has_text="Проекты")).to_be_visible()
            shot(page, f"{'signed-in' if authed else 'guest'}-rail-1440-light")
            assert not errors, errors
            page.context.close()
        print("ok rail")

        # 6. Телефон 390: мобильная панель
        for authed in (False, True):
            mock = ProjectsMock()
            page, errors = new_page(browser, mock, width=390, authed=authed, dark=True)
            page.goto(BASE_ON + "/lab")
            page.get_by_role("button", name="Открыть панель").click()
            expect(menu(page).get_by_role("link", name="Моделплейс", exact=True)).to_be_visible(timeout=15000)
            expect(projects_link(page)).to_have_count(1 if authed else 0)
            shot(page, f"{'signed-in' if authed else 'guest'}-menu-390-dark")
            if not authed:
                page.goto(BASE_ON + "/projects")
                expect(page.get_by_test_id("projects-guest")).to_be_visible(timeout=15000)
                w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
                assert w[0] <= w[1] + 1, w
                shot(page, "guest-projects-stub-390-dark")
            assert not errors, errors
            page.context.close()
        print("ok phone")

        # 7. Публичные страницы гостя не трогаем: без заглушки и без 404
        mock = ProjectsMock()
        page, errors = new_page(browser, mock)
        for path in ("/invite/project/tok-ok", "/p/Ab1cD1-public"):
            page.goto(BASE_ON + path)
            page.wait_for_load_state("networkidle")
            expect(page.get_by_test_id("projects-guest")).to_have_count(0)
            expect(page.get_by_text("Страница не найдена")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("ok public")

        browser.close()
    print("OK site_projects_guest")


if __name__ == "__main__":
    main()
