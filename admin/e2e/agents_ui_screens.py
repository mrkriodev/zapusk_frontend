"""T172: раздел «Агенты» — компактный список с запусками исполнителей, детали по раскрытию, фильтры, адаптив.

Мок-API (mock_agents + mock_runners), preview админки:
npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/agents_ui_screens.py [OUT_DIR]
SHOTS_ONLY=1 — только скриншоты страниц без проверок (снимки «до» на старой сборке).

Скриншоты: /agents, /agents/runners/support_l1, /agents/log — 1440 светлая и тёмная, 390 светлая.
Смена режима у работающего агента (Аналитик ядра «Подготовка» → «Авто»): mode_* — 1440 светлая и тёмная, 390 светлая.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, install_mocks
from ideas2_screens_helpers import ARGS
from mock_agents import OWNER, actions, initial, install_agents
from mock_runners import initial_state, install_runners

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/agents_ui_shots")
OUT.mkdir(parents=True, exist_ok=True)
SHOTS_ONLY = os.environ.get("SHOTS_ONLY") == "1"
PREFIX = os.environ.get("PREFIX", "")
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
SUPPORT = {**OWNER, "roles": ["support"]}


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
    rs = initial_state(me)
    install_runners(page, rs)
    reqs = []
    page.on("request", lambda r: reqs.append(re.sub(r"^.*?/api", "", r.url)) if "/api/admin/agents" in r.url else None)
    return page, errors, state, rs, reqs


def wait_ready(page):
    page.wait_for_function("() => !document.querySelector('main')?.textContent.includes('Загрузка…')", timeout=15000)
    page.wait_for_timeout(300)


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p,span,h1,h2,h3,a,button,label,li,td,dd,dt')].filter(e => {
      const s=getComputedStyle(e);
      if(!e.offsetParent || !e.textContent.trim() || e.closest('.sr-only,[aria-hidden=true],.katex'))return false;
      return (s.overflow==='hidden'||s.overflowX==='hidden'||s.textOverflow==='ellipsis') && e.clientWidth>0 && (e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+2);
    }).map(e=>e.textContent.trim().slice(0,100))""")
    assert not bad, f"Обрезан текст: {bad}"


def no_hscroll(page, label):
    sw = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert sw[0] <= sw[1], f"{label}: горизонтальная прокрутка {sw}"


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(250)
    if not SHOTS_ONLY:
        no_clip(page)
    page.screenshot(path=str(OUT / f"{PREFIX}{name}.png"), full_page=full)
    print("saved", PREFIX + name)


PAGES = [("list", "/agents"), ("runners", "/agents/runners"), ("runner", "/agents/runners/support_l1"), ("log", "/agents/log")]
VIEWS = [(1440, False, "1440_light"), (1440, True, "1440_dark"), (390, False, "390_light")]

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    all_errors = []

    for width, dark, suffix in VIEWS:
        for name, url in PAGES:
            page, errs, *_ = admin_page(browser, width=width, dark=dark)
            page.goto(BASE + url)
            wait_ready(page)
            if not SHOTS_ONLY:
                no_hscroll(page, f"{url} {width}")
            shot(page, f"{name}_{suffix}")
            all_errors += errs
            page.context.close()

    if SHOTS_ONLY:
        browser.close()
        print("SHOTS ONLY")
        sys.exit(0)

    # 1. Компактный список: строка агента — название, роль, понятный статус, последний запуск, ошибки за 24 ч, переключатель
    page, errs, st, rs, reqs = admin_page(browser)
    page.goto(BASE + "/agents")
    rows = page.get_by_test_id("agent-row")
    expect(rows).to_have_count(4)
    wait_ready(page)
    lab = rows.filter(has_text="ИИ-инженер Лаборатории")
    expect(lab).to_contain_text("Работает")
    expect(lab).not_to_contain_text("agent:lab_engineer")
    expect(lab.get_by_test_id("agent-last-run")).to_contain_text("Пропущен")
    sup = rows.filter(has_text="Поддержка первой линии")
    expect(sup).to_contain_text("На паузе")
    expect(sup.get_by_test_id("agent-errors-24h")).to_contain_text("2")
    exp = rows.filter(has_text="Помощник экспортного контроля")
    expect(exp).to_contain_text("Выключен")
    expect(exp.get_by_role("switch")).to_be_disabled()
    # данные за один заход: агенты и исполнители — по одному запросу, без дублей
    assert reqs.count("/admin/agents") == 1 and reqs.count("/admin/agents/runners") == 1, reqs

    # 2. Детали по раскрытию: паспорт, токены, ошибки по разметке, флаг, ссылки — без перехода
    more = lab.get_by_role("button", name="Подробнее: ИИ-инженер Лаборатории")
    # aria-controls — только когда раскрытая панель есть в DOM
    expect(more).to_have_attribute("aria-expanded", "false")
    assert more.get_attribute("aria-controls") is None
    more.click()
    det = page.get_by_test_id("agent-details-lab_engineer")
    expect(det).to_be_visible()
    expect(more).to_have_attribute("aria-controls", "agent-details-lab_engineer")
    assert page.locator("#agent-details-lab_engineer").count() == 1
    expect(det).to_contain_text("agent:lab_engineer")
    expect(det).to_contain_text("Флаг выключен")
    expect(det).to_contain_text("Токен агента не задан")
    expect(det.get_by_role("link", name="История запусков")).to_be_visible()
    expect(det.get_by_role("button", name="Остановить: ИИ-инженер Лаборатории")).to_be_visible()
    shot(page, "after_list_expanded_1440_light")

    # 3. Переключатель: пауза — только через подтверждение с причиной
    lab.get_by_role("switch").click()
    dlg = page.get_by_role("dialog")
    expect(dlg).to_contain_text("Поставить на паузу?")
    dlg.get_by_role("button", name="Поставить на паузу").click()
    expect(dlg.get_by_text("Укажите причину")).to_be_visible()
    assert st["agents"]["lab_engineer"]["status"] == "active"
    dlg.get_by_role("textbox").fill("Проверяем расчёты")
    dlg.get_by_role("button", name="Поставить на паузу").click()
    expect(page.get_by_role("status").first).to_contain_text("на паузе")
    assert st["agents"]["lab_engineer"]["status"] == "paused"
    expect(lab.get_by_role("switch")).to_have_attribute("aria-checked", "false")
    # стоп из раскрытых деталей — тоже с подтверждением
    det.get_by_role("button", name="Остановить: ИИ-инженер Лаборатории").click()
    expect(page.get_by_role("dialog")).to_contain_text("Остановить агента?")
    page.get_by_role("dialog").get_by_role("button", name="Отмена").click()
    assert st["agents"]["lab_engineer"]["status"] == "paused"

    # 4. Поиск и фильтр по статусу, пустое состояние со сбросом
    page.get_by_role("searchbox", name="Поиск агента").fill("аналитик")
    expect(rows).to_have_count(1)
    page.get_by_role("searchbox", name="Поиск агента").fill("")
    page.get_by_role("button", name=re.compile("^С ошибками")).click()
    expect(rows).to_have_count(3)
    expect(rows.filter(has_text="Помощник экспортного контроля")).to_have_count(0)
    page.get_by_role("searchbox", name="Поиск агента").fill("нет такого")
    expect(page.get_by_test_id("agents-empty")).to_contain_text("Ничего не найдено")
    page.get_by_role("button", name="Сбросить фильтры").click()
    expect(rows).to_have_count(4)
    all_errors += errs
    page.context.close()

    # 5. Запуски исполнителя: фильтр по статусу и способу, поиск по итогу, пустое состояние
    page, errs, *_ = admin_page(browser)
    page.goto(BASE + "/agents/runners/support_l1")
    table = page.get_by_test_id("runs-table")
    expect(table.locator("tbody tr")).to_have_count(12)
    expect(page.locator("main")).to_contain_text("Поддержка первой линии")
    expect(page.locator("main")).not_to_contain_text("Исполнитель агента support_l1")
    page.get_by_label("Статус запуска").select_option("error")
    expect(table.locator("tbody tr")).to_have_count(1)
    expect(table).to_contain_text("Модель не ответила")
    page.get_by_label("Статус запуска").select_option("")
    page.get_by_role("searchbox", name="Поиск по запускам").fill("Новых обращений")
    expect(table.locator("tbody tr")).to_have_count(4)
    page.get_by_role("searchbox", name="Поиск по запускам").fill("zzz")
    expect(page.get_by_test_id("runs-empty")).to_contain_text("Нет запусков по фильтру")
    shot(page, "after_runner_empty_filter_1440_light", full=False)
    page.get_by_role("button", name="Сбросить фильтры").click()
    expect(table.locator("tbody tr")).to_have_count(12)
    all_errors += errs
    page.context.close()

    # 6. Телефон: строки карточками, переключатель и раскрытие работают, без горизонтальной прокрутки
    for w in (390, 360):
        page, errs, *_ = admin_page(browser, width=w)
        page.goto(BASE + "/agents")
        rows = page.get_by_test_id("agent-row")
        expect(rows).to_have_count(4)
        wait_ready(page)
        rows.first.get_by_role("button", name=re.compile("^Подробнее")).click()
        no_hscroll(page, f"/agents {w}")
        if w == 390:
            shot(page, "after_list_expanded_390_light")
        page.goto(BASE + "/agents/log")
        wait_ready(page)
        no_hscroll(page, f"/agents/log {w}")
        all_errors += errs
        page.context.close()

    # 7. Владелец агентов видит переключатели; поддержка — без доступа
    page, errs, *_ = admin_page(browser, me=OWNER)
    page.goto(BASE + "/agents")
    expect(page.get_by_test_id("agent-row")).to_have_count(4)
    expect(page.get_by_role("switch", name="Работает: Аналитик ядра знаний")).to_be_enabled()
    all_errors += errs
    page.context.close()
    page, errs, *_ = admin_page(browser, me=SUPPORT)
    page.goto(BASE + "/agents")
    expect(page.get_by_test_id("agent-row")).to_have_count(0)
    page.context.close()

    # 8. Смена режима у работающего агента: кнопка рядом с «Пауза»/«Стоп», диалог с причиной, POST …/resume {reason, mode}
    for width, dark, suffix in VIEWS:
        page, errs, st, rs, reqs = admin_page(browser, width=width, dark=dark)
        page.goto(BASE + "/agents")
        rows = page.get_by_test_id("agent-row")
        expect(rows).to_have_count(4)
        wait_ready(page)
        ka = rows.filter(has_text="Аналитик ядра знаний")
        # текущий режим — рядом с плашкой состояния, только у работающих
        expect(ka.get_by_test_id("agent-mode")).to_have_text("Подготовка")
        # подпись под названием — по режиму, паспорт — в подсказке
        expect(ka.get_by_test_id("agent-decides")).to_have_text("готовит, решает человек")
        expect(ka.get_by_test_id("agent-decides")).to_have_attribute("title", "Паспорт: готовит, решает человек")
        expect(rows.filter(has_text="ИИ-инженер Лаборатории").get_by_test_id("agent-mode")).to_have_text("Авто")
        expect(rows.filter(has_text="Поддержка первой линии").get_by_test_id("agent-mode")).to_have_count(0)
        ka.get_by_role("button", name="Подробнее: Аналитик ядра знаний").click()
        det = page.get_by_test_id("agent-details-knowledge_analyst")
        btn = det.get_by_role("button", name="Сменить режим: Аналитик ядра знаний")
        expect(btn).to_have_text("Режим: Подготовка")
        expect(det.get_by_role("button", name="Пауза: Аналитик ядра знаний")).to_be_visible()
        expect(det.get_by_role("button", name="Остановить: Аналитик ядра знаний")).to_be_visible()
        if width == 1440 and not dark:
            # у агента на паузе смены режима нет — режим выбирается в «Возобновить»
            rows.filter(has_text="Поддержка первой линии").get_by_role("button", name="Подробнее: Поддержка первой линии").click()
            sup = page.get_by_test_id("agent-details-support_l1")
            expect(sup.get_by_role("button", name="Возобновить: Поддержка первой линии")).to_be_visible()
            expect(sup.get_by_role("button", name="Сменить режим: Поддержка первой линии")).to_have_count(0)
            rows.filter(has_text="Поддержка первой линии").get_by_role("button", name="Подробнее: Поддержка первой линии").click()
        btn.click()
        dlg = page.get_by_role("dialog")
        expect(dlg).to_contain_text("Сменить режим агента?")
        expect(dlg).to_contain_text("Новый режим (сейчас: Только подготовка)")
        expect(dlg.get_by_role("radio", name="Авто")).to_be_checked()
        expect(dlg).not_to_contain_text("Возобновить агента?")
        # причина обязательна
        dlg.get_by_role("button", name="Сменить режим").click()
        expect(dlg.get_by_text("Укажите причину")).to_be_visible()
        assert not st.get("mode_calls"), st.get("mode_calls")
        dlg.get_by_role("textbox").fill("Разметка в норме, переводим в авто")
        no_hscroll(page, f"mode dialog {width}")
        shot(page, f"mode_dialog_{suffix}", full=False)
        dlg.get_by_role("button", name="Сменить режим").click()
        expect(page.get_by_role("status").first).to_contain_text("режим изменён")
        assert st["mode_calls"] == [{"key": "knowledge_analyst", "reason": "Разметка в норме, переводим в авто", "mode": "auto"}], st["mode_calls"]
        assert "/admin/agents/knowledge_analyst/resume" in reqs, reqs
        ag = st["agents"]["knowledge_analyst"]
        assert ag["status"] == "active" and ag["mode"] == "auto", (ag["status"], ag["mode"])
        expect(ka.get_by_test_id("agent-mode")).to_have_text("Авто")
        expect(ka.get_by_test_id("agent-decides")).to_have_text("действует сам по паспорту")
        expect(ka).not_to_contain_text("решает человек")
        # у ИИ-инженера режим совпадает с паспортным («Авто») — подпись паспорта не меняется
        expect(rows.filter(has_text="ИИ-инженер Лаборатории").get_by_test_id("agent-decides")).to_have_text("автономно в задаче пользователя")
        # у агента на паузе режим тоже паспортный («Авто») — подпись из паспорта
        expect(rows.filter(has_text="Поддержка первой линии").get_by_test_id("agent-decides")).to_have_text("отвечает по базе, спорное — человеку")
        expect(ka).to_contain_text("Работает")
        expect(ka.get_by_role("switch")).to_have_attribute("aria-checked", "true")
        no_hscroll(page, f"/agents mode {width}")
        shot(page, f"mode_after_{suffix}")
        all_errors += errs
        page.context.close()

    # 9. Карточка агента: та же кнопка в шапке; режим в строке «Режим» обновляется
    page, errs, st, *_ = admin_page(browser)
    page.goto(BASE + "/agents/knowledge_analyst")
    wait_ready(page)
    btn = page.get_by_role("button", name="Сменить режим: Аналитик ядра знаний")
    expect(btn).to_have_text("Режим: Подготовка")
    btn.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_role("radio", name="Авто")).to_be_checked()
    dlg.get_by_role("textbox").fill("Разметка в норме")
    dlg.get_by_role("button", name="Сменить режим").click()
    expect(page.get_by_role("status").first).to_contain_text("Режим агента изменён")
    expect(page.get_by_role("button", name="Сменить режим: Аналитик ядра знаний")).to_have_text("Режим: Авто")
    expect(page.locator("main")).to_contain_text("Риск 1 · действует сам по паспорту")
    assert st["mode_calls"][-1]["mode"] == "auto" and st["agents"]["knowledge_analyst"]["status"] == "active"
    shot(page, "mode_card_1440_light", full=False)
    all_errors += errs
    page.context.close()

    browser.close()
    assert not all_errors, f"Ошибки страницы: {all_errors}"
    print("PASS agents_ui_screens")
