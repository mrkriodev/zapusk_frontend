"""Служебные токены (T44): «Администраторы» и «Журнал» на мок-API. Сборка админки на :4196.

python3 admin/e2e/tokens_screens.py [OUT_DIR]
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_api
from mock_api import ME, SUPPORT, install_mocks
from ideas2_screens_helpers import ARGS, no_clip

BASE = "http://localhost:4196"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/tokens/mock")
OUT.mkdir(parents=True, exist_ok=True)


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(400)
    if full:
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        page.wait_for_timeout(150)
    no_clip(page)
    page.screenshot(path=str(OUT / (name + ".png")), full_page=full)
    print("saved", OUT / (name + ".png"))


def admin_page(browser, me=ME, width=1440, height=950, dark=False, mobile=False, log=None):
    opts = {"viewport": {"width": width, "height": height}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if mobile:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, "/tmp/test_chamber.stl", me=me, log=log)
    return page, errors


def block(page):
    return page.locator("section").filter(has=page.get_by_text("Служебные токены", exact=False)).first


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock_api.reset_tokens()
    log = []
    page, errors = admin_page(browser, log=log)
    page.goto(BASE + "/members")
    b = block(page)
    expect(b.get_by_text("Агент-Исследователь")).to_be_visible()
    expect(b.get_by_text("zk_kt_Q7fA2mXc…")).to_be_visible()
    expect(b.get_by_text("отозван", exact=True)).to_be_visible()
    expect(b.get_by_text("истёк", exact=True)).to_be_visible()
    expect(b.get_by_text(re.compile(r"^активен · \d дн\.$"))).to_be_visible()
    expect(b.get_by_text("не использовался")).to_be_visible()
    # «Отозвать» только у действующих
    expect(b.get_by_role("button", name=re.compile("^Отозвать токен"))).to_have_count(2)
    b.scroll_into_view_if_needed()
    shot(page, "t01_tokens_list")

    # Выпуск: только записи с ролью «Обучение ядра знаний»
    b.get_by_role("button", name="Выпустить токен").click()
    d = page.get_by_role("dialog")
    opts = d.get_by_label("Запись").locator("option").all_inner_texts()
    assert opts == ["Анна Соколова · trainer@zapusk.io"], opts
    d.get_by_role("button", name="Выпустить", exact=True).click()
    expect(d.get_by_text("Укажите название")).to_be_visible()
    d.get_by_label("Название").fill("Агент-Исследователь: загрузка монографий")
    d.get_by_text("90 дней").click()
    expect(d.get_by_text(re.compile(r"Действует до \d\d\.\d\d\.\d{4}"))).to_be_visible()
    shot(page, "t02_issue_dialog", full=False)
    d.get_by_role("button", name="Выпустить", exact=True).click()
    shown = page.get_by_role("dialog", name="Токен выпущен")
    expect(shown.get_by_text("Сохраните сейчас: повторно не показывается.")).to_be_visible()
    token = shown.locator("#api-token-value").inner_text().strip()
    assert token.startswith("zk_kt_") and len(token) == 46, token
    shown.get_by_role("button", name="Скопировать").click()
    expect(shown.get_by_role("button", name="Скопировано")).to_be_visible()
    assert page.evaluate("navigator.clipboard.readText()") == token
    shot(page, "t03_token_shown_once", full=False)
    post = [x for x in log if x[0] == "POST" and x[1] == "/admin/api-tokens"][-1]
    assert post[3] == {"member_user_id": "u-2101", "name": "Агент-Исследователь: загрузка монографий", "days": 90}, post
    shown.get_by_role("button", name="Я сохранил токен").click()
    expect(page.get_by_text("Токен «Агент-Исследователь: загрузка монографий» выпущен")).to_be_visible()
    # Токен больше нигде не показывается
    expect(page.get_by_text(token)).to_have_count(0)
    assert token not in page.content()
    expect(b.get_by_text("Агент-Исследователь: загрузка монографий")).to_be_visible()

    # Лимит: уже 3 действующих
    b.get_by_role("button", name="Выпустить токен").click()
    d = page.get_by_role("dialog")
    d.get_by_label("Название").fill("Четвёртый")
    d.get_by_role("button", name="Выпустить", exact=True).click()
    expect(d.get_by_text("У этой записи уже 3 действующих токена — отзовите один из них")).to_be_visible()
    shot(page, "t04_token_limit", full=False)
    d.get_by_role("button", name="Отмена").click()

    # Отзыв с подтверждением
    b.get_by_role("button", name="Отозвать токен Агент-Исследователь", exact=True).click()
    d = page.get_by_role("dialog", name="Отозвать токен?")
    expect(d).to_contain_text("zk_kt_Q7fA2mXc…")
    expect(d).to_contain_text("перестанет работать сразу")
    shot(page, "t05_revoke_confirm", full=False)
    # Причина обязательна (аудит A4); сервер её пока не принимает — пишется в журнал браузера
    d.get_by_role("button", name="Отозвать", exact=True).click()
    expect(d.get_by_text("Укажите причину")).to_be_visible()
    d.get_by_label("Причина (обязательно)").fill("Агент переведён на новый токен")
    d.get_by_role("button", name="Отозвать", exact=True).click()
    expect(page.get_by_text("Токен «Агент-Исследователь» отозван")).to_be_visible()
    local = page.evaluate("JSON.parse(localStorage.getItem('zapusk_admin_reason_log') || '[]')")
    assert local and local[0]["action"] == "admin_token.revoke" and local[0]["reason"] == "Агент переведён на новый токен", local
    expect(b.get_by_role("button", name=re.compile("^Отозвать токен"))).to_have_count(2)
    expect(b.get_by_text("отозван", exact=True)).to_have_count(2)
    b.scroll_into_view_if_needed()
    shot(page, "t06_after_revoke")

    # Журнал: действие по токену с пометкой
    page.goto(BASE + "/audit")
    row = page.locator("tbody tr").filter(has_text="Загрузка источника знаний").first
    expect(row.get_by_text("по токену · zk_kt_Q7fA2mXc…")).to_be_visible()
    expect(page.locator("tbody tr").filter(has_text="Отзыв служебного токена").first).to_be_visible()
    expect(page.locator("tbody tr").filter(has_text="Выпуск служебного токена").first).to_be_visible()
    expect(page.locator("tbody tr").filter(has_text="Отзыв служебного токена").get_by_text("по токену")).to_have_count(0)
    shot(page, "t07_audit_via_token")
    assert not errors, errors

    # Телефон и тёмная тема
    mock_api.reset_tokens()
    ph, e2 = admin_page(browser, width=390, height=844, mobile=True)
    ph.goto(BASE + "/members")
    block(ph).scroll_into_view_if_needed()
    expect(block(ph).get_by_text("Агент-Исследователь")).to_be_visible()
    shot(ph, "t08_tokens_phone")
    block(ph).get_by_role("button", name="Выпустить токен").click()
    ph.get_by_role("dialog").get_by_label("Название").fill("Агент-Исследователь 2")
    ph.get_by_role("dialog").get_by_role("button", name="Выпустить", exact=True).click()
    expect(ph.get_by_role("dialog", name="Токен выпущен")).to_be_visible()
    shot(ph, "t09_token_shown_phone", full=False)
    dk, e3 = admin_page(browser, dark=True)
    dk.goto(BASE + "/members")
    block(dk).scroll_into_view_if_needed()
    expect(block(dk).get_by_text("Агент-Исследователь", exact=True)).to_be_visible()
    shot(dk, "t10_tokens_dark")
    assert not e2 + e3, e2 + e3

    # Не superadmin: раздела нет, API закрыт
    su, _ = admin_page(browser, me=SUPPORT)
    su.goto(BASE + "/members")
    expect(su.get_by_text("Служебные токены")).to_have_count(0)
    browser.close()
print("OK")
