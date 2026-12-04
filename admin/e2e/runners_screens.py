"""T147: раздел «Агенты» → «Запуски»: исполнители support_l1, knowledge_analyst, lab_engineer и отчёт «что добавить».

Мок по контракту v1 (infra_backend_dev, feature/agents-runners), preview админки.
BASE=http://localhost:4240 python3 admin/e2e/runners_screens.py [OUT_DIR]

Проверки: список из трёх исполнителей (флаг, последний запуск, действия/ошибки за сутки); карточка с историей
(таблица на 1440, список на 390); отчёт аналитика и пустое состояние 404; ручной запуск (флаг выключен →
пропущен, включён → начат); agent_owner видит кнопку, core_engineer в раздел не пускают; agent_review в
карточке объекта; 360 без горизонтальной прокрутки. Скриншоты: список, карточка, отчёт — 1440/390, светлая/тёмная.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, SUPPORT, install_mocks
from ideas2_screens_helpers import ARGS
from mock_runners import initial_state, install_runners

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/runners_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
CORE = {"user_id": "u-1007", "email": "core@zapusk.io", "name": "Павел Орлов", "roles": ["core_engineer"], "is_bootstrap": False}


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
    state = state or initial_state(me)
    state["me"] = me
    install_runners(page, state)
    return page, errors, state


def no_clip(page):
    """Как ideas2_screens_helpers.no_clip, но без KaTeX: его скрытый MathML-слой обрезан намеренно."""
    bad = page.evaluate("""() => [...document.querySelectorAll('p,span,h1,h2,h3,a,button,label,li,td,dd,dt')].filter(e => {
      const s=getComputedStyle(e);
      if(!e.offsetParent || !e.textContent.trim() || e.closest('.sr-only,[aria-hidden=true],.katex'))return false;
      return (s.overflow==='hidden'||s.overflowX==='hidden'||s.textOverflow==='ellipsis') && e.clientWidth>0 && (e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+2);
    }).map(e=>e.textContent.trim().slice(0,100))""")
    assert not bad, f"Обрезан текст: {bad}"


def no_hscroll(page, label):
    sw = page.evaluate("() => [document.documentElement.scrollWidth, document.body.scrollWidth, window.innerWidth]")
    assert sw[0] <= sw[2] and sw[1] <= sw[2], f"{label}: горизонтальная прокрутка {sw}"




def wait_ready(page):
    page.wait_for_function("() => !document.querySelector('main')?.textContent.includes('Загрузка…')", timeout=15000)


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(300)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", name)


AO = {"user_id": "u-1009", "email": "owner@zapusk.io", "name": "Ирина Котова", "roles": ["agent_owner"], "is_bootstrap": False}

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    all_errors = []

    # 1. Список
    page, errs, st = admin_page(browser)
    page.goto(f"{BASE}/agents/runners")
    cards = page.get_by_test_id("runner-card")
    expect(cards).to_have_count(3)
    wait_ready(page)
    expect(page.get_by_role("link", name="Запуски", exact=True)).to_be_visible()
    lab = cards.filter(has_text="ИИ-инженер Лаборатории")
    expect(lab.get_by_test_id("runner-flag")).to_contain_text("Флаг выключен")
    expect(lab.get_by_test_id("runner-flag")).to_contain_text("AGENT_LAB_ENGINEER_ENABLED")
    expect(lab.get_by_test_id("runner-token-missing")).to_be_visible()
    expect(page.get_by_test_id("runner-token-missing")).to_have_count(1)
    sup = cards.filter(has_text="Поддержка первой линии")
    expect(sup.get_by_test_id("runner-flag")).to_contain_text("Флаг включён")
    expect(sup).to_contain_text("288")
    expect(sup).to_contain_text("41")
    expect(sup.get_by_test_id("runner-last-error")).to_contain_text("Модель не ответила")
    expect(cards.filter(has_text="Аналитик ядра знаний").get_by_role("link", name=re.compile("что добавить"))).to_be_visible()
    expect(sup.get_by_role("link", name=re.compile("что добавить"))).to_have_count(0)

    # 2. Ручной запуск: флаг выключен → пропущен
    page.get_by_role("button", name="Запустить сейчас: ИИ-инженер Лаборатории").click()
    expect(page.get_by_test_id("runner-notice")).to_contain_text("пропущен")
    expect(page.get_by_test_id("runner-notice")).to_contain_text("флаг")
    assert ("POST", "/admin/agents/lab_engineer/runner/run") in st["log"]
    # флаг включён → начат
    page.get_by_role("button", name="Запустить сейчас: Поддержка первой линии").click()
    expect(page.get_by_test_id("runner-notice")).to_contain_text("запуск начат")
    all_errors += errs
    page.context.close()

    # 3. Карточка исполнителя: таблица на 1440, список на 390
    page, errs, st = admin_page(browser)
    page.goto(f"{BASE}/agents/runners/support_l1")
    expect(page.get_by_test_id("runs-table")).to_be_visible()
    expect(page.get_by_test_id("runs-list")).to_be_hidden()
    expect(page.get_by_test_id("runs-table").locator("tbody tr")).to_have_count(12)
    expect(page.get_by_test_id("runs-table")).to_contain_text("Модель не ответила")
    all_errors += errs
    page.context.close()
    page, errs, st = admin_page(browser, width=390)
    page.goto(f"{BASE}/agents/runners/lab_engineer")
    expect(page.get_by_test_id("runs-list")).to_be_visible()
    expect(page.get_by_test_id("runs-table")).to_be_hidden()
    expect(page.get_by_test_id("runs-list")).to_contain_text("флаг")
    no_hscroll(page, "runner 390")
    all_errors += errs
    page.context.close()

    # 4. Агент без исполнителя → 404 runner_not_found
    page, errs, st = admin_page(browser)
    page.goto(f"{BASE}/agents/runners/export_control")
    expect(page.locator("main")).to_contain_text("исполнител")
    all_errors += errs
    page.context.close()

    # 5. Отчёт аналитика
    page, errs, st = admin_page(browser)
    page.goto(f"{BASE}/agents/runners/knowledge_analyst/report")
    expect(page.get_by_test_id("report-item")).to_have_count(4)
    expect(page.get_by_test_id("report-meta")).to_contain_text("Черновик")
    expect(page.get_by_test_id("report-meta")).to_contain_text("412")
    expect(page.get_by_test_id("report-domains")).to_contain_text("термо")
    expect(page.get_by_test_id("report-sources-missing").get_by_role("link").first).to_have_attribute("href", re.compile("/knowledge/sources/src-0142"))
    expect(page.get_by_test_id("report-item").first).to_contain_text("сверхкритическом метане")
    expect(page.get_by_test_id("report-item").last).to_contain_text("3MF")
    # suggested_sources.url: в href только http(s), javascript: — текстом
    expect(page.locator("a[href^='javascript' i]")).to_have_count(0)
    bad = page.get_by_test_id("suggested-source").filter(has_text="Подозрительная ссылка")
    expect(bad).to_contain_text("javascript:alert")
    expect(bad.locator("a")).to_have_count(0)
    expect(page.get_by_role("link", name="NASA TM-2015-218749: Methane heat transfer in cooling channels")).to_have_attribute("href", "https://ntrs.nasa.gov/citations/20150018876")
    all_errors += errs
    page.context.close()
    st0 = initial_state(ME)
    st0["report"] = None
    page, errs, st = admin_page(browser, state=st0)
    page.goto(f"{BASE}/agents/runners/knowledge_analyst/report")
    expect(page.locator("main")).to_contain_text("Отчёта ещё нет")
    expect(page.get_by_test_id("report-item")).to_have_count(0)
    shot(page, "report_empty_1440_light", full=False)
    all_errors += errs
    page.context.close()

    # 6. Роли: agent_owner запускает, core_engineer в раздел не пускают
    page, errs, st = admin_page(browser, me=AO)
    page.goto(f"{BASE}/agents/runners")
    expect(page.get_by_test_id("runner-card")).to_have_count(3)
    expect(page.get_by_role("button", name=re.compile("Запустить сейчас"))).to_have_count(3)
    all_errors += errs
    page.context.close()
    page, errs, st = admin_page(browser, me=CORE)
    page.goto(f"{BASE}/agents/runners")
    expect(page.get_by_test_id("runner-card")).to_have_count(0)
    expect(page.get_by_role("button", name=re.compile("Запустить сейчас"))).to_have_count(0)
    all_errors += errs
    page.context.close()

    # 6а. core_engineer и knowledge_trainer: только страница отчёта (вкладка «Ядро знаний» → «Отчёт аналитика»), без раздела «Агенты»
    KT = {"user_id": "u-1010", "email": "trainer@zapusk.io", "name": "Анна Белова", "roles": ["knowledge_trainer"], "is_bootstrap": False}
    for me, w, dark in ((CORE, 1440, False), (CORE, 390, True), (KT, 1440, False)):
        page, errs, st = admin_page(browser, me=me, width=w, dark=dark)
        page.goto(f"{BASE}/knowledge")
        expect(page.get_by_role("link", name="Агенты")).to_have_count(0)
        page.get_by_role("navigation", name="Ядро знаний").get_by_role("link", name="Отчёт аналитика").click()
        expect(page).to_have_url(re.compile("/knowledge/report$"))
        expect(page.get_by_test_id("report-item")).to_have_count(4)
        expect(page.get_by_test_id("report-meta")).to_contain_text("412")
        expect(page.get_by_role("link", name="Запуски")).to_have_count(0)
        expect(page.locator("a[href^='/agents']")).to_have_count(0)
        expect(page.get_by_role("navigation", name=re.compile("крошк|Breadcrumb", re.I)).filter(has_text="Агенты")).to_have_count(0)
        expect(page.locator("main")).not_to_contain_text("Запуски")
        expect(page.get_by_role("button", name=re.compile("Запустить"))).to_have_count(0)
        assert ("GET", "/admin/agents/knowledge_analyst/reports/latest") in st["log"]
        assert not [x for x in st["log"] if x[1] == "/admin/agents/runners" or x[1].endswith("/runner")], st["log"]
        no_hscroll(page, f"knowledge/report {w}")
        wait_ready(page)
        if me is CORE:
            shot(page, f"knowledge_report_core_{w}_{'dark' if dark else 'light'}")
        for url in ("/agents/runners", "/agents/runners/knowledge_analyst/report", "/agents"):
            page.goto(f"{BASE}{url}")
            wait_ready(page)
            expect(page.get_by_test_id("report-item")).to_have_count(0)
            expect(page.get_by_test_id("runner-card")).to_have_count(0)
            expect(page.get_by_role("button", name=re.compile("Запустить"))).to_have_count(0)
        all_errors += errs
        page.context.close()
    # support в отчёт не пускают
    page, errs, st = admin_page(browser, me=SUPPORT)
    page.goto(f"{BASE}/knowledge/report")
    wait_ready(page)
    expect(page.get_by_test_id("report-item")).to_have_count(0)
    expect(page.get_by_role("link", name="Отчёт аналитика")).to_have_count(0)
    assert ("GET", "/admin/agents/knowledge_analyst/reports/latest") not in st["log"]
    all_errors += errs
    page.context.close()

    # 7. Замечания lab_engineer в карточке объекта (админка, не пользовательская Лаборатория)
    for w in (1440, 390):
        page, errs, st = admin_page(browser, width=w)
        page.goto(f"{BASE}/objects/c-7f3a9e21-chamber")
        rv = page.get_by_test_id("agent-review").first
        expect(rv).to_be_visible(timeout=15000)
        expect(rv).to_contain_text("Угол нависания")
        expect(rv).to_contain_text("mass_check")
        expect(rv).to_contain_text("машинный комментарий")
        expect(rv.get_by_test_id("agent-review-comment")).to_contain_text("проверить массу")
        rv.scroll_into_view_if_needed()
        no_hscroll(page, f"object {w}")
        page.wait_for_timeout(300)
        no_clip(page)
        rv.screenshot(path=str(OUT / f"object_agent_review_{w}_light.png"))
        print("saved object_agent_review", w)
        all_errors += errs
        page.context.close()

    # 8. События идеи, сделанные support_l1 от имени ответственного (author_agent)
    import mock_ideas
    i43 = next(x for x in mock_ideas.STATE["ideas"] if x["id"] == "idea-43")
    i43["events"].append({"id": "e43-agent", "created_at": mock_ideas.ago(days=1), "actor": mock_ideas.SUP, "kind": "note", "author_agent": "support_l1",
                          "note": "Автор уточнил: нужны режимы для EOS M290.", "details": {"via": "agent", "agent": "support_l1"}})
    i43["events"].append({"id": "e43-agent-r", "created_at": mock_ideas.ago(hours=20), "actor": mock_ideas.SUP, "kind": "reply", "author_agent": "support_l1",
                          "reply": "Спасибо, передали технологам.", "details": {"via": "agent", "agent": "support_l1"}})
    page, errs, st = admin_page(browser)
    page.goto(f"{BASE}/ideas/idea-43")
    expect(page.get_by_text("Ольга Кузнецова · агент support_l1").first).to_be_visible(timeout=15000)
    expect(page.get_by_text(re.compile("агент support_l1"))).to_have_count(2)
    all_errors += errs
    page.context.close()

    # 9. Скриншоты 1440/390, светлая/тёмная + 360 без прокрутки
    pages = [("list", "/agents/runners", "runner-card"), ("runner", "/agents/runners/knowledge_analyst", "runner-flag"), ("report", "/agents/runners/knowledge_analyst/report", "report-item")]
    for w in (1440, 390, 360):
        for dark in (False, True):
            if w == 360 and dark:
                continue
            for name, url, tid in pages:
                page, errs, st = admin_page(browser, width=w, dark=dark)
                page.goto(f"{BASE}{url}")
                expect(page.get_by_test_id(tid).first).to_be_visible()
                wait_ready(page)
                no_hscroll(page, f"{name} {w}")
                if w != 360:
                    shot(page, f"{name}_{w}_{'dark' if dark else 'light'}")
                else:
                    no_clip(page)
                all_errors += errs
                page.context.close()

    browser.close()
    assert not all_errors, f"Ошибки страницы: {all_errors}"
    print("PASS runners_screens")
