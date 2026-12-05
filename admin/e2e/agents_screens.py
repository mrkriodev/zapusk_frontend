"""T134 (T172: компактный список, мок в mock_agents.py): раздел «Агенты» — статус, журнал, разметка выборки, стоп/пауза/возобновление. Мок-API, preview на :4236.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4236 --strictPort &
python3 admin/e2e/agents_screens.py [OUT_DIR]
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, install_mocks
from ideas2_screens_helpers import ARGS, no_clip
from mock_agents import OWNER, actions, initial, install_agents

BASE = os.environ.get("BASE", "http://localhost:4236").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/agents_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")


def admin_page(browser, me=ME, width=1440, dark=False):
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
    state = {"agents": initial(), "log": actions(), "me": me}
    install_agents(page, state)
    return page, errors, state


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(250)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", name)


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Список агентов: светлая, тёмная, телефон
    for width, dark, name in ((1440, False, "01_list"), (1440, True, "02_list_dark"), (390, False, "03_list_mobile")):
        page, errors, _ = admin_page(browser, width=width, dark=dark)
        page.goto(BASE + "/agents")
        expect(page.get_by_role("link", name="ИИ-инженер Лаборатории")).to_be_visible()
        expect(page.get_by_text("На паузе", exact=True).first).to_be_visible()
        shot(page, name)
        assert not errors, errors
        page.context.close()

    page, errors, state = admin_page(browser)
    # 2. Карточка агента: паспорт, токены
    page.goto(BASE + "/agents/lab_engineer")
    expect(page.get_by_text("Запуск генерации (run_lab_task)")).to_be_visible()
    expect(page.get_by_text("Нет ручки в API, недоступно агенту: estimate_part")).to_be_visible()
    shot(page, "04_card_lab")

    # 3. Стоп без причины — ошибка; с причиной — статус «Остановлен», токены отозваны
    page.get_by_role("button", name="Остановить: ИИ-инженер Лаборатории").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_role("button", name="Остановить").click()
    expect(dlg.get_by_text("Укажите причину")).to_be_visible()
    shot(page, "05_stop_reason_required", full=False)
    dlg.get_by_role("textbox").fill("Ошибки в расчётах FEM, разбираемся")
    dlg.get_by_role("button", name="Остановить").click()
    expect(page.get_by_role("status")).to_contain_text("Агент остановлен, токены отозваны")
    assert state["agents"]["lab_engineer"]["status"] == "stopped" and state["agents"]["lab_engineer"]["tokens_active"] == 0
    shot(page, "06_card_stopped")

    # 4. Возобновление с выбором режима
    page.get_by_role("button", name="Возобновить: ИИ-инженер Лаборатории").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_text("Только подготовка", exact=True).click()
    dlg.get_by_role("textbox").fill("Исправлено, проверяем в режиме подготовки")
    shot(page, "07_resume_dialog", full=False)
    dlg.get_by_role("button", name="Возобновить").click()
    expect(page.get_by_role("status")).to_contain_text("Агент возобновлён")
    assert state["agents"]["lab_engineer"]["mode"] == "prepare"

    # 5. Выпуск токена (superadmin)
    page.get_by_role("button", name="Выпустить токен").click()
    page.get_by_role("dialog").get_by_role("button", name="Выпустить").click()
    expect(page.locator("#agent-token-value")).to_contain_text("zk_ag_")
    shot(page, "08_token_shown", full=False)
    page.get_by_role("button", name="Я сохранил токен").click()

    # 6. Журнал с фильтрами
    page.goto(BASE + "/agents/log")
    expect(page.get_by_text("Нет в паспорте")).to_be_visible()
    shot(page, "09_log")
    page.get_by_label("Результат").select_option("denied")
    expect(page.get_by_text("Агент на паузе")).to_be_visible()
    expect(page.get_by_text("Режим «Подготовка»")).to_have_count(0)
    shot(page, "10_log_denied")
    page.get_by_label("Результат").select_option("")
    page.get_by_placeholder("Действие: chat.send или control.*").fill("control.*")
    expect(page.get_by_text("Автоматически: только подготовка")).to_be_visible()
    shot(page, "11_log_control")

    # 7. Разметка: «ок» и «ошибка» → переход в «только подготовка» у агента в авто
    state["agents"]["lab_engineer"].update(mode="auto", mode_reason=None)
    state["agents"]["lab_engineer"]["errors"].update(reviewed=30, errors=0, rate=0.0, exceeded=False)
    page.goto(BASE + "/agents/review")
    expect(page.get_by_role("button", name="Ок: действие 1048")).to_be_visible()
    shot(page, "12_review_queue")
    page.get_by_role("button", name="Ок: действие 1048").click()
    expect(page.get_by_role("status")).to_contain_text("#1048 размечено «ок»")
    page.get_by_role("button", name="Ошибка: действие 1044").click()
    page.get_by_role("dialog").get_by_role("textbox").fill("Сетка не построилась, агент не сообщил пользователю")
    shot(page, "13_review_error_dialog", full=False)
    page.get_by_role("dialog").get_by_role("button", name="Ошибка").click()
    expect(page.get_by_role("status")).to_contain_text("переведён в режим «только подготовка»")
    assert state["agents"]["lab_engineer"]["mode"] == "prepare"
    shot(page, "14_review_switched")
    page.get_by_label("Статус разметки").select_option("reviewed")
    expect(page.get_by_text("Источник не из домена термодинамики")).to_be_visible()
    shot(page, "15_review_done")

    # 8. Карточка с превышенным порогом
    page.goto(BASE + "/agents/lab_engineer")
    expect(page.get_by_role("alert")).to_contain_text("выше порога")
    shot(page, "16_card_threshold")

    # 9. Карточка выключенного агента
    page.goto(BASE + "/agents/export_control")
    expect(page.get_by_text("Разрешённых действий нет")).to_be_visible()
    shot(page, "17_card_export_disabled")
    assert not errors, errors
    page.context.close()

    # 10. Владелец агентов: управление есть, выпуска токенов нет
    page, errors, _ = admin_page(browser, me=OWNER)
    page.goto(BASE + "/agents/knowledge_analyst")
    expect(page.get_by_role("button", name="Пауза: Аналитик ядра знаний")).to_be_visible()
    expect(page.get_by_role("button", name="Выпустить токен")).to_have_count(0)
    shot(page, "18_owner_card")
    page.goto(BASE + "/agents/review?agent=knowledge_analyst&status=all")
    shot(page, "19_owner_review")
    assert not errors, errors
    page.context.close()

    # 11. Поддержка без роли — нет пункта меню и доступа
    page, errors, _ = admin_page(browser, me={**OWNER, "roles": ["support"]})
    page.goto(BASE + "/agents")
    expect(page.get_by_role("link", name="Агенты")).to_have_count(0)
    shot(page, "20_support_forbidden", full=False)
    page.context.close()
    browser.close()
print("OK")
