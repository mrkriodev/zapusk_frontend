"""Шаг 2 «Идей»: UI с мок-API. Сборки на :4184 (admin) и :4183 (сайт).

python3 admin/e2e/ideas2_screens.py [OUT_DIR]
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_ideas
from mock_api import ME, SUPPORT, install_mocks
sys.path.insert(0, str(Path(__file__).parents[2] / "e2e"))
from site_mock_api import USER, SiteMock, iso, NOW

BASE = "http://localhost:4184"
SITE = "http://localhost:4183"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/ideas2_mock_out")
OUT.mkdir(parents=True, exist_ok=True)
from ideas2_screens_helpers import ARGS, no_clip


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(700)  # даём закончиться плавной прокрутке к блоку решения
    if full:
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        page.wait_for_function("window.scrollY === 0")
        page.wait_for_timeout(150)
    no_clip(page)
    page.screenshot(path=str(OUT / (name + ".png")), full_page=full)
    print("saved", OUT / (name + ".png"))


def admin_page(browser, me=ME, width=1440, dark=False, log=None):
    ctx = browser.new_context(viewport={"width": width, "height": 950}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    if dark:
        ctx.add_init_script("localStorage.setItem('zapusk.theme','dark')")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, "/tmp/test_chamber.stl", me=me, log=log)
    return page, errors


def panel(page):
    return page.get_by_role("region", name="Разбор агентом", exact=True)


def confirm(page, label, reason="Проверено администратором, действие подтверждаю"):
    dialog = page.get_by_role("dialog")
    dialog.get_by_role("textbox").fill(reason)
    dialog.get_by_role("button", name=label, exact=True).click()
    expect(dialog).to_have_count(0)


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock_ideas.setup_triage()
    log = []
    page, errors = admin_page(browser, log=log)
    page.goto(BASE + "/ideas")
    expect(page.get_by_role("heading", name="Идеи", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="С флагами")).to_contain_text("4")
    expect(page.locator("tbody")).to_contain_text("Возможный дубль №42")
    expect(page.locator("tbody")).to_contain_text("ЖРД")
    expect(page.locator("tbody")).to_contain_text("Инженерный помощник")
    shot(page, "m01_queue")
    page.get_by_label("Флаг разбора").select_option("lrd")
    expect(page.locator("tbody tr")).to_have_count(3)
    shot(page, "m02_flag_filter")
    page.goto(BASE + "/ideas/idea-41")
    expect(panel(page).get_by_text("ЖРД", exact=True)).to_be_visible()
    expect(panel(page)).to_contain_text("не попадёт на будущую публичную доску")
    expect(panel(page)).to_contain_text("Черновик подготовлен ИИ-агентом, проверяет человек")
    shot(page, "m03_triage_lrd")
    # До подтверждений агент ничего не меняет.
    assert mock_ideas.STATE["ideas"][0]["status"] == "submitted"
    assert not [(m, path) for m, path, _, _ in log if m == "POST" and path.endswith(("/classify", "/status", "/reply", "/merge"))]
    panel(page).get_by_role("button", name="Применить", exact=True).click()
    page.get_by_role("dialog").get_by_role("button", name="Применить", exact=True).click()
    expect(page.get_by_role("dialog").get_by_text("Укажите причину", exact=True)).to_be_visible()
    shot(page, "m04_classify_confirmation", full=False)
    confirm(page, "Применить")
    expect(page.get_by_role("status")).to_contain_text("Раздел и тип обновлены")
    expect(panel(page).get_by_role("button", name="Применить", exact=True)).to_be_disabled()
    assert mock_ideas.STATE["ideas"][0]["section"] == "core"
    assert mock_ideas.STATE["ideas"][0]["type"] == "knowledge_source"
    assert mock_ideas.STATE["ideas"][0]["status"] == "submitted"
    expect(page.get_by_text("Изменены раздел и тип", exact=True)).to_be_visible()
    panel(page).get_by_role("button", name="Подставить в ответ", exact=True).click()
    field = page.locator("#idea-decision textarea").first
    expect(field).to_have_value(mock_ideas.STATE["ideas"][0]["triage"]["draft_reply"])
    expect(page.get_by_role("radio", name="Только ответить", exact=True)).to_be_checked()
    assert not [(m, path) for m, path, _, _ in log if m == "POST" and path.endswith("/reply")]
    shot(page, "m05_draft_in_decision")
    page.get_by_role("button", name="Отправить ответ", exact=True).click()
    expect(page.get_by_role("status")).to_contain_text("Ответ опубликован")
    assert mock_ideas.STATE["ideas"][0]["status"] == "submitted"
    # Объединение именно из рекомендаций разбора, не из старого блока похожих.
    panel(page).get_by_role("button", name="Объединить", exact=True).click()
    shot(page, "m06_merge_confirmation", full=False)
    confirm(page, "Объединить", "Подтверждён дубль по описанию и результатам разбора")
    expect(page.get_by_role("status")).to_contain_text("объединена")
    assert mock_ideas.STATE["ideas"][0]["merged_into_id"] == "idea-42"
    shot(page, "m07_merged")
    page.goto(BASE + "/ideas/idea-45")
    expect(panel(page)).to_contain_text("Не удалось разобрать")
    expect(panel(page)).to_contain_text("некорректный результат")
    expect(panel(page).get_by_role("button", name="Подставить в ответ")).to_have_count(0)
    shot(page, "m08_failed")
    panel(page).get_by_role("button", name="Разобрать заново").click()
    confirm(page, "Запустить разбор")
    expect(panel(page).get_by_text("Разбор готов", exact=True)).to_be_visible()
    expect(panel(page)).to_contain_text("Предыдущие разборы · 1")
    shot(page, "m09_retriage")
    mock_ideas.STATE["triage_mode"] = "failed"
    panel(page).get_by_role("button", name="Разобрать заново").click()
    confirm(page, "Запустить разбор")
    expect(panel(page).get_by_text("Не удалось разобрать", exact=True)).to_be_visible()
    expect(panel(page)).to_contain_text("ЖРД")
    shot(page, "m10_retriage_failed")
    page.goto(BASE + "/ideas/idea-44")
    expect(page.get_by_text("Отправлена агентом · Инженерный помощник — проверка импорта STEP", exact=True)).to_be_visible()
    expect(panel(page)).to_contain_text("Ошибка платформы")
    expect(panel(page)).to_contain_text("Скрытые инструкции")
    shot(page, "m11_agent_idea")
    page.goto(BASE + "/")
    expect(page.get_by_text("С успешным разбором", exact=True)).to_be_visible()
    expect(page.get_by_text("Черновиков без правки", exact=True)).to_be_visible()
    shot(page, "m12_dashboard")
    assert not errors, errors
    page.context.close()

    mock_ideas.setup_triage()
    mobile, errors = admin_page(browser, width=390)
    mobile.goto(BASE + "/ideas")
    expect(mobile.get_by_label("Флаг разбора")).to_be_visible()
    shot(mobile, "m13_phone_queue")
    mobile.goto(BASE + "/ideas/idea-41")
    expect(panel(mobile).get_by_text("ЖРД", exact=True)).to_be_visible()
    shot(mobile, "m14_phone_triage")
    mobile.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    no_clip(mobile)
    box = panel(mobile).bounding_box()
    mobile.screenshot(path=str(OUT / "m14b_phone_triage_panel.png"), full_page=True, clip={"x": 0, "y": box["y"] - 8, "width": 390, "height": box["height"] + 16})
    print("saved", OUT / "m14b_phone_triage_panel.png")
    mobile.goto(BASE + "/ideas/idea-44")
    expect(mobile.get_by_text("Отправлена агентом · Инженерный помощник — проверка импорта STEP", exact=True)).to_be_visible()
    shot(mobile, "m15_phone_agent")
    assert not errors, errors
    mobile.context.close()
    dark, errors = admin_page(browser, dark=True)
    dark.goto(BASE + "/ideas/idea-41")
    expect(panel(dark).get_by_text("ЖРД", exact=True)).to_be_visible()
    shot(dark, "m16_dark_triage")
    assert not errors, errors
    dark.context.close()
    support, errors = admin_page(browser, me=SUPPORT)
    support.goto(BASE + "/ideas/idea-41")
    expect(panel(support).get_by_role("button", name="Применить", exact=True)).to_be_enabled()
    assert not errors, errors
    support.context.close()

    # Сайт: только происхождение, без внутреннего разбора/флагов. Прямой вложенный адрес.
    seed = {"id": "agent-idea", "number": 50, "title": "Сохранение настроек импорта", "section": "studio", "type": "improvement", "status": "submitted", "created_at": iso(NOW), "submitted_by_agent": True, "agent_name": "Инженерный помощник — проверка импорта STEP"}
    for lang, width in (("ru", 1440), ("en", 390), ("zh", 390)):
        ctx = browser.new_context(viewport={"width": width, "height": 950}, locale="ru-RU")
        ctx.add_init_script("localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));localStorage.setItem('zapusk.lang','%s');" % (json.dumps(USER, ensure_ascii=False), lang))
        pg = ctx.new_page()
        SiteMock("/tmp/test_chamber.stl", ideas=[seed]).install(pg)
        pg.goto(SITE + "/account/ideas")
        expect(pg.get_by_text("Инженерный помощник", exact=False)).to_be_visible()
        assert pg.get_by_role("heading", name="Разбор агентом").count() == 0
        shot(pg, f"s01_agent_{lang}")
        ctx.close()
    browser.close()
print("OK — шаг 2, mock e2e")
