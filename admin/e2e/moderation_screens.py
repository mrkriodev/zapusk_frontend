"""Модерация Моделплейса: сценарии и скриншоты панели администратора на мок-API.

    npm run build:admin
    npx vite preview -c admin/vite.config.ts --port 4174 &
    python3 admin/e2e/moderation_screens.py [OUT_DIR]
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_moderation  # noqa: E402
from mock_api import EXPORT, ME, MODERATOR, SUPPORT, install_mocks  # noqa: E402

BASE = "http://localhost:4174"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "admin/e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
AUTH = "sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"


def shot(page, name, full=True):
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", OUT / f"{name}.png")


def new_page(browser, me=ME, width=1440, height=900, dark=False, log=None):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script(AUTH % json.dumps(me, ensure_ascii=False))
    if dark:
        ctx.add_init_script("localStorage.setItem('zapusk.theme','dark')")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    install_mocks(page, STL, me=me, log=log)
    return page, errors


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])

    # 1. Модератор: пункт меню со счётчиком, очередь
    log = []
    page, errors = new_page(browser, me=MODERATOR, log=log)
    page.goto(BASE + "/moderation")
    expect(page.get_by_role("heading", name="Модерация Моделплейса")).to_be_visible()
    expect(page.get_by_text("Сопло Лаваля 1:8").first).to_be_visible()
    nav = page.get_by_role("link", name="Модерация")
    expect(nav).to_contain_text("6")
    expect(page.get_by_role("link", name="Правила модерации")).to_have_count(0)
    shot(page, "01_queue")
    page.get_by_role("button", name="Просроченные").click()
    expect(page.get_by_text("Крыльчатка ТНА")).to_have_count(0)
    page.get_by_role("button", name="Просроченные").click()

    # 2. Карточка: 3D через purpose=preview, отличия от прошлой ревизии
    stl = []
    page.on("request", lambda r: "/stl" in r.url and stl.append(r.url))
    page.get_by_role("link", name="Камера сгорания ЖРД 2 кН с регенеративным охлаждением").click()
    expect(page.get_by_text("Габариты:").first).to_be_visible(timeout=20000)
    assert stl and all(u.endswith("?purpose=preview") for u in stl), stl
    page.get_by_role("button", name="Взять в работу").click()
    expect(page.get_by_text("Заявка закреплена за вами")).to_be_visible()
    page.wait_for_timeout(800)
    shot(page, "02_card")

    # 3. Решение: валидация причины, предпросмотр уведомления
    page.get_by_text("На доработку", exact=True).last.click()
    page.get_by_role("button", name="На доработку", exact=True).click()
    expect(page.get_by_text("Выберите хотя бы одну причину из справочника")).to_be_visible()
    page.get_by_label("Карточка заполнена не полностью", exact=False).check()
    page.get_by_role("button", name="Комментарии к полям карточки").click()
    page.get_by_label("Цена", exact=True).fill("Для коммерческой лицензии укажите цену с учётом комплекта STEP")
    page.get_by_label("Комментарий автору").fill("Спасибо за доработку. Осталось уточнить цену.")
    expect(page.get_by_text("Уведомление автору")).to_be_visible()
    panel = page.get_by_text("Уведомление автору").locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]")
    panel.scroll_into_view_if_needed()
    shot(page, "03_decision_preview")
    page.get_by_role("button", name="На доработку", exact=True).click()
    expect(page.get_by_text("Заявка отправлена на доработку")).to_be_visible()
    dec = [b for (m, pth, _, b) in log if pth.endswith("/decision")]
    assert dec and dec[-1]["decision"] == "changes" and dec[-1]["reason_codes"] == ["incomplete_card"], dec
    assert "price" in (dec[-1].get("field_comments") or {}), dec
    assert not errors, errors
    page.context.close()

    # 4. Суперадмин: причины, создание с обязательным основанием
    page, errors = new_page(browser, me=ME, log=log)
    page.goto(BASE + "/reasons")
    expect(page.get_by_text("incomplete_card")).to_be_visible()
    shot(page, "04_reasons")
    page.get_by_role("button", name="Добавить причину").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Код").fill("wrong_units")
    dlg.get_by_label("Текст для автора — русский").fill("Единицы измерения в описании не совпадают с моделью.")
    dlg.get_by_label("Текст для автора — английский").fill("Units in the description do not match the model.")
    dlg.get_by_label("Текст для автора — китайский").fill("描述中的单位与模型不一致。")
    dlg.get_by_role("button", name="Сохранить").click()
    expect(dlg.get_by_text("Укажите основание изменения")).to_be_visible()
    dlg.get_by_label("Основание изменения", exact=False).fill("Частая ошибка в заявках ноября")
    shot(page, "05_reason_edit", full=False)
    dlg.get_by_role("button", name="Сохранить").click()
    expect(page.get_by_text("Причина wrong_units добавлена")).to_be_visible()
    post = [b for (m, pth, _, b) in log if pth == "/admin/moderation/reasons" and m == "POST"]
    assert post and post[-1]["reason"] == "Частая ошибка в заявках ноября", post
    # Сводка с карточками модерации
    page.goto(BASE + "/")
    expect(page.get_by_text("Заявок на проверке")).to_be_visible()
    assert not errors, errors
    page.context.close()

    # 5. Поддержка: только чтение
    page, errors = new_page(browser, me=SUPPORT)
    page.goto(BASE + "/moderation/lst-1043")
    expect(page.get_by_text("Только просмотр")).to_be_visible()
    expect(page.get_by_role("button", name="Взять в работу")).to_have_count(0)
    expect(page.get_by_role("radio")).to_have_count(0)
    shot(page, "06_support_readonly")
    page.goto(BASE + "/reasons")
    expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
    page.context.close()

    # 6. Экспортный контроль: решения только по export_review, класс обязателен
    page, errors = new_page(browser, me=EXPORT)
    page.goto(BASE + "/moderation/lst-1045")
    expect(page.get_by_text("Экспортный класс")).to_be_visible()
    shot(page, "07_export_control")
    page.context.close()

    # 7. Телефон 390 px
    page, errors = new_page(browser, me=MODERATOR, width=390, height=844)
    page.goto(BASE + "/moderation")
    expect(page.get_by_text("Сопло Лаваля 1:8").first).to_be_visible()
    shot(page, "08_phone_queue")
    page.goto(BASE + "/moderation/lst-1044")
    expect(page.get_by_text("Bracket for satellite reaction wheel").first).to_be_visible()
    page.wait_for_timeout(1500)
    shot(page, "09_phone_card")
    page.context.close()

    # 8. Тёмная тема
    page, errors = new_page(browser, me=MODERATOR, dark=True)
    page.goto(BASE + "/moderation")
    expect(page.get_by_text("Сопло Лаваля 1:8").first).to_be_visible()
    shot(page, "10_dark_queue")
    page.goto(BASE + "/moderation/lst-1046")
    expect(page.get_by_text("Отличия от опубликованной версии")).to_be_visible()
    page.wait_for_timeout(1500)
    shot(page, "11_dark_card")
    assert not errors, errors
    page.context.close()

    browser.close()
print("OK")
