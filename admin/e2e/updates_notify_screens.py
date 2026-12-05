"""T157: «Обновления платформы» → «Сообщить пользователям» (колокольчик, platform.update). Мок-API, preview админки.

npx vite build -c admin/vite.config.ts && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/updates_notify_screens.py [OUT_DIR]

Контракт (mrkriodev/zapusk#145): PUT /v1/admin/updates/{id}/notify-users {notify_users} — superadmin, 422 audience_not_users;
POST …/publish принимает {notify_users: true}; в карточке notify_users и users_notified_at. Рассылка уходит один раз —
при публикации записи audience=users, environment=prod с флагом или сразу при включении флага у опубликованной.

1. Опубликованная запись для пользователей (prod): включение — подтверждение «сейчас», PUT, «Пользователям сообщено …», переключатель закрыт.
2. Запись на проверке: флаг без подтверждения, «уйдёт при публикации»; «Опубликовать» шлёт notify_users=true, рассылка один раз.
3. Запись среды test — подсказка «только для prod»; запись для администраторов — блока нет.
4. 422 audience_not_users — понятный текст; core_engineer — переключатель недоступен.
5. Сервер до T157 (нет notify_users в карточке) — блока нет.
6. Скриншоты: 1440 светлая и тёмная, 390.
"""
import copy
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, install_mocks  # noqa: E402
from ideas2_screens_helpers import ARGS  # noqa: E402
from mock_updates import initial_state, install_updates  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/updates_notify_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
CORE = {"user_id": "u-1007", "email": "core@zapusk.io", "name": "Павел Орлов", "roles": ["core_engineer"], "is_bootstrap": False}


def state_with_extra(me):
    st = initial_state(me)
    ups = st["updates"]
    # Запись для пользователей на проверке (prod) и запись среды test
    r = copy.deepcopy(ups["u-132"])
    r.update(id="u-r157", title="Колокольчик: уведомления в шапке", status="review", released_at=None, published_at=None, published_by=None, media=[], revisions=[])
    ups[r["id"]] = r
    t = copy.deepcopy(ups["u-132"])
    t.update(id="u-t157", title="Тест: колокольчик на стенде", environment="test", media=[], revisions=[])
    ups[t["id"]] = t
    return st


def admin_page(browser, me=ME, width=1440, dark=False, state=None):
    opts = {"viewport": {"width": width, "height": 950 if width > 600 else 844}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if width < 600:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=me)
    state = state or state_with_extra(me)
    state["me"] = me
    install_updates(page, state)
    return page, errors, state


def no_hscroll(page, label):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), f"горизонтальная прокрутка: {label}"


def shot(page, name, full=True):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", OUT / f"{name}.png")


def puts(state, uid):
    return [b for m, p, _q, b in state["log"] if m == "PUT" and p == f"/admin/updates/{uid}/notify-users"]


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Опубликованная запись для пользователей: включение сразу рассылает — с подтверждением
    page, errors, state = admin_page(browser)
    page.goto(BASE + "/updates/u-132")
    block = page.get_by_test_id("notify-users")
    sw = page.get_by_test_id("notify-users-switch")
    expect(block).to_be_visible(timeout=15000)
    expect(sw).to_have_attribute("aria-checked", "false")
    expect(sw).to_be_enabled()
    expect(page.get_by_role("switch", name="Сообщить пользователям")).to_be_visible()
    expect(page.get_by_test_id("notify-users-hint")).to_contain_text("уйдёт сразу")
    shot(page, "notify_card_off_light")
    sw.click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_contain_text("Сообщить пользователям сейчас?")
    dialog.get_by_role("button", name="Отмена").click()
    expect(dialog).to_have_count(0)
    assert not puts(state, "u-132"), state["log"]
    sw.click()
    page.get_by_role("dialog").get_by_role("button", name="Сообщить").click()
    expect(page.get_by_test_id("notify-users-hint")).to_contain_text("Пользователям сообщено")
    expect(sw).to_have_attribute("aria-checked", "true")
    expect(sw).to_be_disabled()
    assert puts(state, "u-132") == [{"notify_users": True}], state["log"]
    assert state["broadcasts"] == ["u-132"], state["broadcasts"]
    shot(page, "notify_card_sent_light")
    assert not errors, errors

    # 2. Запись на проверке: флаг без подтверждения, рассылка — при публикации, один раз
    page.goto(BASE + "/updates/u-r157")
    expect(sw).to_have_attribute("aria-checked", "false", timeout=15000)
    expect(page.get_by_test_id("notify-users-hint")).to_contain_text("когда запись будет опубликована")
    sw.click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    expect(sw).to_have_attribute("aria-checked", "true")
    expect(page.get_by_test_id("notify-users-hint")).to_have_text("Уведомление уйдёт один раз — при публикации записи.")
    assert state["broadcasts"] == ["u-132"], state["broadcasts"]
    # выключить и снова включить — рассылки нет
    sw.click()
    expect(sw).to_have_attribute("aria-checked", "false")
    sw.click()
    expect(sw).to_have_attribute("aria-checked", "true")
    assert puts(state, "u-r157") == [{"notify_users": True}, {"notify_users": False}, {"notify_users": True}], state["log"]
    page.get_by_test_id("update-actions").get_by_role("button", name="Опубликовать").click()
    expect(page.get_by_test_id("notify-users-hint")).to_contain_text("Пользователям сообщено")
    pub = [b for m, pth, _q, b in state["log"] if m == "POST" and pth == "/admin/updates/u-r157/publish"]
    assert pub == [{"notify_users": True}], pub
    assert state["broadcasts"] == ["u-132", "u-r157"], state["broadcasts"]
    expect(sw).to_be_disabled()

    # 3. Среда test — уведомление не уйдёт; запись для администраторов — блока нет
    page.goto(BASE + "/updates/u-t157")
    expect(page.get_by_test_id("notify-users-hint")).to_contain_text("только для записей среды prod", timeout=15000)
    sw.click()
    expect(sw).to_have_attribute("aria-checked", "true")
    expect(page.get_by_role("dialog")).to_have_count(0)
    assert "u-t157" not in state["broadcasts"], state["broadcasts"]
    page.goto(BASE + "/updates/u-143")
    expect(page.get_by_text("История правок")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("notify-users")).to_have_count(0)

    # 4. 422 audience_not_users — понятный текст
    def deny(route):
        if route.request.method == "PUT":
            return route.fulfill(status=422, content_type="application/json",
                                 body=json.dumps({"detail": {"code": "audience_not_users", "message": "audience"}}))
        return route.fallback()
    page.route(re.compile(r".*/api/admin/updates/u-base/notify-users$"), deny)
    page.goto(BASE + "/updates/u-base")
    expect(sw).to_be_visible(timeout=15000)
    sw.click()
    page.get_by_role("dialog").get_by_role("button", name="Сообщить").click()
    expect(page.get_by_test_id("notify-users-error")).to_have_text("Сообщать можно только о записях для пользователей.")
    expect(sw).to_have_attribute("aria-checked", "false")
    assert not errors, errors
    page.context.close()

    page, errors, state = admin_page(browser, me=CORE)
    page.goto(BASE + "/updates/u-132")
    expect(page.get_by_test_id("notify-users-switch")).to_be_disabled(timeout=15000)
    expect(page.get_by_test_id("notify-users")).to_contain_text("Включает суперадминистратор.")
    assert not errors, errors
    page.context.close()

    # 5. Сервер до T157: в карточке нет notify_users — блока нет, «Опубликовать» шлёт {}
    st = state_with_extra(ME)
    st["notify"] = False
    page, errors, state = admin_page(browser, state=st)
    page.goto(BASE + "/updates/u-r157")
    expect(page.get_by_text("История правок")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("notify-users")).to_have_count(0)
    page.get_by_test_id("update-actions").get_by_role("button", name="Опубликовать").click()
    expect(page.get_by_test_id("update-meta")).to_contain_text("Опубликовано")
    pub = [b for m, pth, _q, b in state["log"] if m == "POST" and pth == "/admin/updates/u-r157/publish"]
    assert pub == [{}], pub
    assert not errors, errors
    page.context.close()

    # 6. Тёмная тема и телефон
    page, errors, state = admin_page(browser, dark=True)
    page.goto(BASE + "/updates/u-r157")
    expect(page.get_by_test_id("notify-users-switch")).to_be_visible(timeout=15000)
    page.get_by_test_id("notify-users-switch").click()
    expect(page.get_by_test_id("notify-users-switch")).to_have_attribute("aria-checked", "true")
    shot(page, "notify_card_on_dark")
    assert not errors, errors
    page.context.close()

    page, errors, state = admin_page(browser, width=390)
    page.goto(BASE + "/updates/u-132")
    expect(page.get_by_test_id("notify-users")).to_be_visible(timeout=15000)
    page.get_by_test_id("notify-users").scroll_into_view_if_needed()
    no_hscroll(page, "карточка 390")
    shot(page, "notify_card_390", full=False)
    assert not errors, errors
    page.context.close()

    browser.close()
print("OK")
