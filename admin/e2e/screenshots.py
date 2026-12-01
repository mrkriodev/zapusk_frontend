"""Скриншоты панели администратора на мок-API + простые проверки сценариев.

    npm run build:admin
    npx vite preview -c admin/vite.config.ts --port 4174 &
    python3 admin/e2e/screenshots.py [OUT_DIR]
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, install_mocks  # noqa: E402

BASE = "http://localhost:4174"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "admin/e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
AUTH = "sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"


def shot(page, name, full=True):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", OUT / f"{name}.png")


def new_page(browser, width=1440, height=900, authed=True, me=ME, **kw):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", device_scale_factor=1)
    if authed:
        import json
        ctx.add_init_script(AUTH % json.dumps(me, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    install_mocks(page, STL, me=me, **kw)
    return page, errors


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])

    # 1. Вход и настройка 2FA
    page, errors = new_page(browser, authed=False)
    page.goto(BASE + "/")
    page.get_by_label("Почта").fill("igor@zapusk.io")
    page.get_by_label("Пароль").fill("secret")
    shot(page, "01_login")
    page.get_by_label("Пароль").fill("wrong")
    page.get_by_role("button", name="Продолжить").click()
    expect(page.get_by_text("Неверная почта или пароль")).to_be_visible()
    page.get_by_label("Почта").fill("new.admin@zapusk.io")
    page.get_by_label("Пароль").fill("secret")
    page.get_by_role("button", name="Продолжить").click()
    expect(page.get_by_role("img", name="QR-код для приложения-аутентификатора")).to_be_visible()
    page.get_by_label("Код из приложения").fill("123456")
    shot(page, "02_totp_setup")
    page.get_by_role("button", name="Подтвердить и войти").click()
    expect(page.get_by_role("heading", name="Сводка")).to_be_visible()
    # Выход
    page.get_by_role("button", name="Выйти").click()
    expect(page.get_by_role("heading", name="Вход")).to_be_visible()
    # Повторный вход: только код
    page.get_by_label("Почта").fill("igor@zapusk.io")
    page.get_by_label("Пароль").fill("secret")
    page.get_by_role("button", name="Продолжить").click()
    expect(page.get_by_role("heading", name="Код подтверждения")).to_be_visible()
    page.get_by_label("Код из приложения").fill("000000")
    page.get_by_role("button", name="Войти").click()
    expect(page.get_by_text("Неверный код")).to_be_visible()
    shot(page, "02b_totp_required_error")
    page.get_by_label("Код из приложения").fill("123456")
    page.get_by_role("button", name="Войти").click()
    expect(page.get_by_role("heading", name="Сводка")).to_be_visible()
    assert page.evaluate("sessionStorage.getItem('zapusk.admin.token')") == "adm-token"
    page.context.close()

    # 2. Сводка
    page, errors = new_page(browser)
    page.goto(BASE + "/")
    expect(page.get_by_text("Регистрации за 30 дней")).to_be_visible()
    shot(page, "03_dashboard")

    # 3. Пользователи + карточка + модалка блокировки
    page.goto(BASE + "/users")
    expect(page.get_by_text("a.smirnov@rocketlab.ru")).to_be_visible()
    shot(page, "04_users")
    page.get_by_role("link", name="a.smirnov@rocketlab.ru").click()
    expect(page.get_by_role("heading", name="a.smirnov@rocketlab.ru")).to_be_visible()
    shot(page, "05_user_card")
    page.get_by_role("button", name="Заблокировать").click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_role("button", name="Заблокировать").click()
    expect(dialog.get_by_text("Укажите причину")).to_be_visible()
    dialog.get_by_role("textbox").fill("Обращение в поддержку №4521: подозрение на взлом аккаунта")
    shot(page, "06_block_modal", full=False)
    dialog.get_by_role("button", name="Заблокировать").click()
    expect(page.get_by_text("Пользователь заблокирован")).to_be_visible()
    expect(page.get_by_role("button", name="Разблокировать")).to_be_visible()
    page.get_by_role("button", name="Разблокировать").click()
    page.get_by_role("dialog").get_by_role("textbox").fill("Владелец подтвердил личность")
    page.get_by_role("dialog").get_by_role("button", name="Разблокировать").click()
    expect(page.get_by_text("Пользователь разблокирован")).to_be_visible()

    # 4. Объекты + карточка с 3D
    page.goto(BASE + "/objects")
    expect(page.get_by_text("Сопло Лаваля для стенда")).to_be_visible()
    shot(page, "07_objects")
    stl_requests: list[str] = []
    page.on("request", lambda r: "/stl" in r.url and stl_requests.append(r.url.split("/versions/")[-1]))
    page.get_by_role("link", name="Камера сгорания ЖРД 2 кН, регенеративное охлаждение").click()
    expect(page.get_by_text("Габариты:")).to_be_visible(timeout=15000)
    assert stl_requests and all(u.endswith("?purpose=preview") for u in stl_requests), stl_requests
    page.wait_for_timeout(800)
    shot(page, "08_object_card_3d")
    with page.expect_download() as dl:
        page.get_by_role("button", name="Скачать STL").click()
    assert dl.value.suggested_filename == "chamber_v3.stl", dl.value.suggested_filename
    assert stl_requests[-1].endswith("/stl"), stl_requests  # скачивание — без purpose

    # 5. Очередь
    page.goto(BASE + "/jobs")
    expect(page.get_by_text("StdFail_NotDone").first).to_be_visible()
    shot(page, "09_jobs")

    # 6. Администраторы: добавление, ошибка 404
    page.goto(BASE + "/members")
    expect(page.get_by_text("techno@zapusk.io")).to_be_visible()
    page.get_by_placeholder("name@example.com").fill("nobody@example.com")
    page.get_by_label("Модератор Моделплейса").check()
    page.get_by_role("button", name="Добавить", exact=True).click()
    expect(page.get_by_text("Пользователь с такой почтой не зарегистрирован")).to_be_visible()
    shot(page, "10_members_add_error")
    page.get_by_placeholder("name@example.com").fill("m.petrova@bmstu.ru")
    page.get_by_role("button", name="Добавить", exact=True).click()
    expect(page.get_by_text("m.petrova@bmstu.ru добавлен в администраторы")).to_be_visible()
    page.get_by_role("button", name="Изменить роли techno@zapusk.io").click()
    shot(page, "11_members_edit_roles", full=False)
    page.get_by_role("dialog").get_by_role("button", name="Сохранить").click()
    expect(page.get_by_text("Роли techno@zapusk.io обновлены")).to_be_visible()

    # 7. Журнал
    page.goto(BASE + "/audit")
    expect(page.get_by_text("Массовая генерация спам-объектов")).to_be_visible()
    shot(page, "12_audit")
    assert not errors, errors
    page.context.close()

    # 8. Телефон 390 px
    page, errors = new_page(browser, width=390, height=844)
    page.goto(BASE + "/")
    expect(page.get_by_text("Регистрации за 30 дней")).to_be_visible()
    shot(page, "13_phone_dashboard")
    page.get_by_role("button", name="Открыть меню").click()
    shot(page, "14_phone_menu", full=False)
    page.get_by_role("link", name="Пользователи").click()
    expect(page.get_by_text("a.smirnov@rocketlab.ru")).to_be_visible()
    shot(page, "15_phone_users", full=False)
    page.context.close()

    # 9. Роль «Поддержка»: нет разделов суперадмина, прямой URL → «Нет доступа»
    support = {**ME, "user_id": "u-1004", "email": "support@zapusk.io", "roles": ["support"], "is_bootstrap": False}
    page, errors = new_page(browser, me=support)
    page.goto(BASE + "/members")
    expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
    expect(page.get_by_role("link", name="Администраторы")).to_have_count(0)
    expect(page.get_by_role("link", name="Пользователи")).to_have_count(1)
    shot(page, "16_forbidden_support", full=False)
    page.context.close()

    # 10. Истёкшая сессия (401) → экран входа
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','expired');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % __import__("json").dumps(ME))
    page = ctx.new_page()
    install_mocks(page, STL)
    page.goto(BASE + "/users")
    expect(page.get_by_text("Сессия истекла. Войдите снова.")).to_be_visible()
    ctx.close()

    browser.close()
print("OK")
