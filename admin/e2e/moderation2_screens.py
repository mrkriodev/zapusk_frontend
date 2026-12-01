"""Модерация Моделплейса, шаг 2: автопроверка, похожие модели, словари, сроки в рабочих днях (мок-API).

    npm run build:admin
    npx vite preview -c admin/vite.config.ts --port 4174 &
    python3 admin/e2e/moderation2_screens.py [OUT_DIR]
"""
import json
from urllib.parse import parse_qs
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_moderation  # noqa: E402
from mock_api import EXPORT, ME, MODERATOR, SUPPORT, install_mocks  # noqa: E402

BASE = "http://localhost:4174"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "admin/e2e/out2")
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


def calls(log, method, suffix):
    return [(pth, parse_qs(q), b) for (m, pth, q, b) in log if m == method and pth.endswith(suffix)]


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    mock_moderation.reset()

    # 1. Очередь: колонка «Автопроверка», счётчик «Стоп», сроки в рабочих днях, фильтр
    log = []
    page, errors = new_page(browser, me=MODERATOR, log=log)
    page.goto(BASE + "/moderation")
    expect(page.get_by_role("heading", name="Модерация Моделплейса")).to_be_visible()
    expect(page.get_by_role("columnheader", name="Автопроверка")).to_be_visible()
    expect(page.get_by_text("Стоп по автопроверке")).to_be_visible()
    expect(page.get_by_text("осталось 3 раб. дня").first).to_be_visible()
    rows = page.locator("tbody tr")
    expect(rows.nth(1)).to_contain_text("Камера сгорания 2 кН, регенеративное охлаждение")  # стоп сразу после просроченной
    shot(page, "a01_queue_autocheck")
    page.get_by_label("Автопроверка", exact=True).select_option("stop")
    expect(rows).to_have_count(1)
    q = [qq for (pth, qq, _) in calls(log, "GET", "/admin/moderation/queue")]
    assert any(x.get("autocheck") == ["stop"] for x in q), q
    shot(page, "a02_queue_stop_filter")

    # 2. Карточка заявки-копии: стоп, похожие модели, два 3D-просмотра рядом
    stl = []
    page.on("request", lambda r: "/stl" in r.url and stl.append(r.url))
    rows.first.get_by_role("link").first.click()
    expect(page.get_by_text("Такая же геометрия уже подана другим автором.")).to_be_visible()
    expect(page.get_by_text("Похожие модели (1)")).to_be_visible()
    expect(page.get_by_text("Габариты:")).to_have_count(3, timeout=30000)  # основной + два в сравнении
    assert any("c-7f3a9e21-chamber/versions/3/stl?purpose=preview" in u for u in stl), stl
    assert all("purpose=preview" in u for u in stl), stl
    page.wait_for_timeout(1200)
    shot(page, "a03_card_stop_similar")
    cmp = page.get_by_text("Похожие модели (1)").locator("xpath=ancestor::section[1] | ancestor::div[contains(@class,'rounded-2xl')][1]").first
    cmp.scroll_into_view_if_needed()
    page.wait_for_timeout(600)
    shot(page, "a04_similar_compare", full=False)

    # 3. «Проверить заново» с причиной → recheck, журнал
    page.goto(BASE + "/moderation/lst-1043")
    expect(page.get_by_text("Результатов автопроверки нет")).to_be_visible()
    page.get_by_role("button", name="Проверить заново").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_role("button", name="Проверить").click()
    expect(dlg.get_by_text("Укажите причину", exact=False)).to_be_visible()
    dlg.get_by_label("Причина (обязательно)").fill("Заявка подана до включения автопроверки")
    shot(page, "a05_recheck_reason", full=False)
    dlg.get_by_role("button", name="Проверить").click()
    expect(page.get_by_text("Автопроверка выполнена заново")).to_be_visible()
    expect(page.get_by_text("Результатов автопроверки нет")).to_have_count(0)
    rc = calls(log, "POST", "/recheck")
    assert rc and rc[-1][2]["reason"] == "Заявка подана до включения автопроверки", rc
    assert ("listing.recheck", "lst-1043", "Заявка подана до включения автопроверки") in mock_moderation.STATE["audit"]
    shot(page, "a06_recheck_done")
    assert not errors, errors
    page.context.close()

    # 4. Суперадмин: словари, добавление и изменение с основанием
    page, errors = new_page(browser, me=ME, log=log)
    page.goto(BASE + "/terms")
    expect(page.get_by_role("heading", name="Словари автопроверки")).to_be_visible()
    expect(page.get_by_text("камера сгорания").first).to_be_visible()
    shot(page, "a07_terms_superadmin")
    page.get_by_role("button", name="Добавить термин").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Словарь").select_option("export_lrd")
    dlg.get_by_placeholder("Например: камера сгорания").fill("форсуночная головка")
    dlg.get_by_role("button", name="Сохранить").click()
    expect(dlg.get_by_text("Укажите основание", exact=False)).to_be_visible()
    dlg.get_by_label("Основание изменения", exact=False).fill("Пропуски в заявках по смесительным головкам")
    shot(page, "a08_term_new", full=False)
    dlg.get_by_role("button", name="Сохранить").click()
    expect(page.get_by_role("cell", name="форсуночная головка").first).to_be_visible()
    post = calls(log, "POST", "/admin/moderation/terms")
    assert post and post[-1][2] == {"dictionary": "export_lrd", "term": "форсуночная головка", "lang": "ru", "reason": "Пропуски в заявках по смесительным головкам"}, post
    page.get_by_role("button", name="Изменить термин сопло").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Действует").uncheck()
    dlg.get_by_label("Основание изменения", exact=False).fill("Ложные срабатывания на заявках 3D-печати")
    dlg.get_by_role("button", name="Сохранить").click()
    expect(dlg).to_have_count(0)
    put = calls(log, "PUT", "/admin/moderation/terms/" + str(next(t["id"] for t in mock_moderation.STATE["terms"] if t["term"] == "сопло")))
    assert put and put[-1][2]["active"] is False and put[-1][2]["reason"], put
    shot(page, "a09_terms_after_edit")
    # Сводка: «Стоп по автопроверке»
    page.goto(BASE + "/")
    expect(page.get_by_text("Стоп по автопроверке")).to_be_visible()
    shot(page, "a10_dashboard", full=False)
    assert not errors, errors
    page.context.close()

    # 5. Модератор и поддержка: словари только для чтения, без «Проверить заново» у поддержки
    for who, me in (("moderator", MODERATOR), ("support", SUPPORT)):
        page, errors = new_page(browser, me=me)
        page.goto(BASE + "/terms")
        expect(page.get_by_text("Только просмотр: словари меняет суперадминистратор")).to_be_visible()
        expect(page.get_by_role("button", name="Добавить термин")).to_have_count(0)
        expect(page.get_by_role("button", name="Изменить термин", exact=False)).to_have_count(0)
        if who == "support":
            shot(page, "a11_terms_support_readonly")
            page.goto(BASE + "/moderation/lst-1047")
            expect(page.get_by_text("Такая же геометрия уже подана другим автором.")).to_be_visible()
            expect(page.get_by_role("button", name="Проверить заново")).to_have_count(0)
        assert not errors, errors
        page.context.close()

    # 6. Экспортный контроль: заявка с ЖРД-терминами
    page, errors = new_page(browser, me=EXPORT)
    page.goto(BASE + "/moderation/lst-1045")
    expect(page.get_by_text("Термины словаря ЖРД", exact=False)).to_be_visible()
    expect(page.get_by_role("button", name="Проверить заново")).to_have_count(0)
    page.wait_for_timeout(1200)
    shot(page, "a12_export_autocheck")
    page.context.close()

    # 7. Телефон 390 px
    page, errors = new_page(browser, me=MODERATOR, width=390, height=844)
    page.goto(BASE + "/moderation")
    expect(page.get_by_text("Сопло Лаваля 1:8").first).to_be_visible()
    shot(page, "a13_phone_queue")
    page.goto(BASE + "/moderation/lst-1047")
    expect(page.get_by_text("Похожие модели (1)")).to_be_visible()
    page.wait_for_timeout(2500)
    shot(page, "a14_phone_card")
    page.goto(BASE + "/terms")
    expect(page.get_by_role("heading", name="Словари автопроверки")).to_be_visible()
    shot(page, "a15_phone_terms")
    assert not errors, errors
    page.context.close()

    # 8. Тёмная тема
    page, errors = new_page(browser, me=MODERATOR, dark=True)
    page.goto(BASE + "/moderation")
    expect(page.get_by_role("columnheader", name="Автопроверка")).to_be_visible()
    shot(page, "a16_dark_queue")
    page.goto(BASE + "/moderation/lst-1042")
    expect(page.get_by_text("Похожие модели (1)")).to_be_visible()
    page.wait_for_timeout(2500)
    shot(page, "a17_dark_card")
    page.goto(BASE + "/terms")
    shot(page, "a18_dark_terms")
    assert not errors, errors
    page.context.close()

    browser.close()
print("OK")
