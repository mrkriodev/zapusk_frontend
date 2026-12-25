"""«Предложить идею»: Esc сразу после открытия, фокус и черновик после выхода/смены пользователя.

    BASE=http://localhost:4173 python3 e2e/site_idea_esc_draft.py [OUT_DIR]

1. Открыть лампочкой и сразу нажать Esc — окно закрывается, фокус на лампочке. При открытии фокус в поле
   «Описание идеи» (курсор в конце черновика); на сенсорном экране (390, pointer: coarse) — на само окно, без клавиатуры.
   Esc при фокусе в поле тоже закрывает; открытый список «Раздел платформы» первый Esc закрывает только его.
2. Черновик: текст → Esc → снова открыть — текст на месте (без регресса). Дальше в той же вкладке, без перезагрузки:
   a) текст → Esc → /profile → «Выйти» → вход тем же пользователем → /lab, лампочка — поле пустое;
   b) то же, но вход другим пользователем — поле пустое;
   c) текст → Esc → сессия истекла (сервер ответил 401) → вход заново — поле пустое.
   Обычная перезагрузка: пользователь остаётся в аккаунте, окно открывается, ошибок нет.
   Поверх — окно повторного принятия документов: Esc (фокус вне его формы) окно идеи не закрывает.
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import ARGS, BASE  # noqa: E402
from site_mock_api import USER, SiteMock  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/idea_esc_draft")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
USER_B = dict(USER, id="u-other", email="b.petrov@example.org", name="Борис Петров")
DRAFT = "Черновик до выхода: пресеты сетки для камер"
FAILS = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


def context(browser, width, theme="light"):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1, service_workers="block")
    ctx.add_init_script("if (!sessionStorage.getItem('e2e.seeded')) { sessionStorage.setItem('e2e.seeded', '1');"
                        f"localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.cookieConsent','necessary');localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s)); }" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock(STL, listings=[], notifications=[], ideas=[]).install(page)
    return ctx, page, errors


def spa(page, path):
    """Переход внутри вкладки, без перезагрузки: черновик живёт только в памяти"""
    page.evaluate("p => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }", path)


def lamp(page):
    btn = page.locator("header button:has(.lamp-bulb)")
    expect(btn).to_be_visible(timeout=15000)
    return btn


def dialog(page):
    return page.get_by_role("dialog", name="Предложить идею")


def active(page):
    return page.evaluate("(() => { const a = document.activeElement; return a ? (a.id || a.getAttribute('role') || a.tagName) : null })()")


def open_panel(page):
    lamp(page).click()
    dlg = dialog(page)
    expect(dlg).to_be_visible(timeout=10000)
    expect(dlg.locator("#idea-description")).to_be_visible(timeout=10000)
    return dlg


def write_and_close(page, text):
    dlg = open_panel(page)
    dlg.locator("#idea-description").fill(text)
    page.keyboard.press("Escape")
    expect(dlg).to_be_hidden()


def login(page, user, email):
    auth = page.locator("[aria-labelledby=auth-title]")
    auth.wait_for(timeout=10000)
    if auth.locator("#auth-name").count():
        auth.get_by_role("button", name="Войти", exact=True).last.click()
    page.unroute(re.compile(r".*/auth/login$"))
    page.route(re.compile(r".*/auth/login$"), lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"token": "site-token-" + user["id"], "expires_at": "2030-01-01T00:00:00Z", "user": user, "claimed_conversations": 0}, ensure_ascii=False)))
    page.unroute(re.compile(r".*/users/me$"))
    page.route(re.compile(r".*/users/me$"), lambda route: route.fulfill(status=200, content_type="application/json",
                                                                         body=json.dumps(user, ensure_ascii=False)) if route.request.method == "GET" else route.fallback())
    auth.locator("#auth-email").fill(email)
    auth.locator("#auth-password").fill("secret123")
    auth.locator("button[type=submit]").click()
    page.wait_for_function("!document.querySelector('[aria-labelledby=auth-title]')", timeout=10000)
    page.wait_for_function(f"(JSON.parse(localStorage.getItem('zapusk.authUser') || 'null') || {{}}).id === '{user['id']}'", timeout=10000)


def logout_on_profile(page):
    spa(page, "/profile")
    out = page.get_by_role("button", name="Выйти", exact=True)
    expect(out).to_be_visible(timeout=15000)
    out.click()
    expect(page.get_by_test_id("profile-guest")).to_be_visible(timeout=10000)


def field_after_login(page, label):
    spa(page, "/lab")
    dlg = open_panel(page)
    value = dlg.locator("#idea-description").input_value()
    check(value == "", f"{label}: после выхода и входа черновика нет (в поле {value!r})")
    page.keyboard.press("Escape")
    expect(dlg).to_be_hidden()


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # ---------- 1. Esc сразу после открытия и фокус ----------
    for width, theme in ((1440, "light"), (390, "dark")):
        ctx, page, errors = context(browser, width, theme)
        page.goto(BASE + "/lab")
        btn = lamp(page)
        page.wait_for_load_state("networkidle")
        btn.click()
        page.keyboard.press("Escape")  # сразу, не дожидаясь окна (первое открытие грузит его чанк) и фокуса
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1500)  # окно не должно появиться и после загрузки чанка
        expect(dialog(page)).to_be_hidden()
        check(btn.evaluate("e => e === document.activeElement"), f"{width}: Esc сразу после открытия закрывает, фокус на лампочке")
        dlg = open_panel(page)
        coarse = page.evaluate("matchMedia('(pointer: coarse)').matches")
        page.wait_for_timeout(200)
        if width > 600:
            check(active(page) == "idea-description", f"{width}: фокус при открытии в поле описания ({active(page)})")
        else:
            check(coarse and active(page) == "dialog", f"{width}: на сенсорном экране фокус на окне, клавиатура не всплывает ({coarse}, {active(page)})")
        page.screenshot(path=str(OUT / f"open_{width}_{theme}.png"))
        # Esc из поля описания
        dlg.locator("#idea-description").focus()
        page.keyboard.press("Escape")
        expect(dlg).to_be_hidden()
        check(btn.evaluate("e => e === document.activeElement"), f"{width}: Esc из поля — фокус на лампочке")
        if width > 600:
            # открытый список «Раздел платформы»: первый Esc закрывает только его
            dlg = open_panel(page)
            dlg.locator("#idea-section").click()
            lst = page.get_by_role("listbox")
            if lst.count():
                expect(lst.first).to_be_visible()
                page.keyboard.press("Escape")
                expect(lst).to_have_count(0)
                check(dlg.is_visible(), f"{width}: первый Esc закрыл только список")
                page.keyboard.press("Escape")
                expect(dlg).to_be_hidden()
            else:
                check(True, f"{width}: список системный, Esc обрабатывает браузер")
                page.keyboard.press("Escape")
                page.keyboard.press("Escape")
                expect(dlg).to_be_hidden()
        # черновик сохраняется между открытиями, курсор в конце
        write_and_close(page, DRAFT)
        dlg = open_panel(page)
        ta = dlg.locator("#idea-description")
        check(ta.input_value() == DRAFT, f"{width}: Esc и повторное открытие — черновик на месте")
        if width > 600:
            page.wait_for_timeout(200)
            pos = ta.evaluate("e => [e.selectionStart, e.value.length]")
            check(pos[0] == pos[1], f"{width}: курсор в конце черновика {pos}")
        page.keyboard.press("Escape")
        check(not errors, f"{width}: без ошибок страницы {errors}")
        ctx.close()

    # ---------- 2. Черновик после выхода и смены пользователя (одна вкладка, без перезагрузки) ----------
    ctx, page, errors = context(browser, 1440)
    page.goto(BASE + "/lab")
    lamp(page)
    page.wait_for_load_state("networkidle")
    # a) тот же пользователь
    write_and_close(page, DRAFT)
    logout_on_profile(page)
    login(page, USER, USER["email"])
    field_after_login(page, "a) вход тем же пользователем")
    # b) другой пользователь
    write_and_close(page, DRAFT + " (A)")
    logout_on_profile(page)
    login(page, USER_B, USER_B["email"])
    field_after_login(page, "b) вход другим пользователем")
    # c) истёкшая сессия: сервер отвечает 401 на запрос с токеном
    write_and_close(page, DRAFT + " (B)")
    expired = {"on": True}

    def expire(route):
        # Сессия истекла: любой запрос с токеном — 401
        if expired["on"] and route.request.headers.get("authorization", "").startswith("Bearer "):
            return route.fulfill(status=401, content_type="application/json", body=json.dumps({"detail": {"code": "token_expired"}}))
        return route.fallback()
    page.route(re.compile(r".*/api/.*"), expire)
    spa(page, "/lab?conversation=c-expired")
    page.locator("[aria-labelledby=auth-title]").wait_for(timeout=15000)
    check(page.evaluate("localStorage.getItem('zapusk.authToken')") is None, "c) 401 — выход из аккаунта")
    expired["on"] = False
    login(page, USER_B, USER_B["email"])
    field_after_login(page, "c) истёкшая сессия и вход заново")
    # обычная перезагрузка: пользователь в аккаунте, окно открывается, ошибок нет
    page.reload()
    lamp(page)
    page.wait_for_load_state("networkidle")
    check(page.evaluate("localStorage.getItem('zapusk.authToken')") is not None, "перезагрузка: пользователь в аккаунте")
    dlg = open_panel(page)
    check(page.locator("[aria-labelledby=auth-title]").count() == 0, "перезагрузка: окно входа не всплывает")
    page.screenshot(path=str(OUT / "after_reload_1440_light.png"))
    page.keyboard.press("Escape")
    expect(dlg).to_be_hidden()
    # поверх — окно повторного принятия документов (403 legal_reaccept_required): Esc, даже с фокусом вне его формы,
    # окно идеи под ним не закрывает
    dlg = open_panel(page)
    page.route(re.compile(r".*/api/.*"), lambda route: route.fulfill(status=403, content_type="application/json", body=json.dumps(
        {"detail": {"code": "legal_reaccept_required"}})) if route.request.headers.get("authorization", "").startswith("Bearer ") else route.fallback())
    spa(page, "/lab?conversation=c-reaccept")
    reaccept = page.get_by_test_id("legal-reaccept")
    expect(reaccept).to_be_visible(timeout=15000)
    page.evaluate("document.activeElement && document.activeElement.blur()")
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)
    check(dialog(page).count() == 1 and reaccept.is_visible(), "окно принятия документов поверх: Esc не закрывает окно идеи")
    check(not errors, f"черновик: без ошибок страницы {errors}")
    ctx.close()
    browser.close()

assert not FAILS, FAILS
print("PASS site_idea_esc_draft")
