"""Инфраструктура (этап 1): админка на мок-API. Сборка админки — preview на :4231.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4231 --strictPort &
python3 admin/e2e/infra_screens.py [OUT_DIR]
"""
import json
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_infra
from mock_api import ENGINEER, ME, MODERATOR, SUPPORT, install_mocks
from ideas2_screens_helpers import ARGS, no_clip

BASE = "http://localhost:4231"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/infra_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
TIMINGS = {}


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(400)
    page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    no_clip(page)
    page.screenshot(path=str(OUT / (name + ".png")), full_page=full)
    print("saved", OUT / (name + ".png"))


def admin_page(browser, me=ME, width=1440, height=950, dark=False, log=None, clock=False):
    opts = {"viewport": {"width": width, "height": height}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if width < 600:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    page = ctx.new_page()
    if clock:
        page.clock.install()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: r.status >= 400 and "/admin/infra" in r.url and errors.append(f"{r.status} {r.url}"))
    install_mocks(page, STL, me=me, log=log)
    return page, errors


def open_infra(page, path="/infra", label="summary"):
    t0 = time.perf_counter()
    page.goto(BASE + path)
    expect(page.get_by_role("heading", name="Инфраструктура", exact=True)).to_be_visible()
    if path == "/infra":
        expect(page.get_by_role("status").first).to_be_visible()
    ms = round((time.perf_counter() - t0) * 1000)
    nav = page.evaluate("() => { const n = performance.getEntriesByType('navigation')[0]; return Math.round(n.domContentLoadedEventEnd); }")
    TIMINGS[label] = {"wall_ms": ms, "dcl_ms": nav}
    assert ms < 1500, f"{path}: экран открылся за {ms} мс (нужно < 1500)"
    return ms


def calls(log, prefix):
    return [x for x in log if x[1].startswith(prefix)]


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # ── 1. superadmin, перебои: сводка, меню, порядок пунктов ─────────────────
    mock_infra.reset("degraded")
    log = []
    page, errors = admin_page(browser, log=log)
    open_infra(page)
    nav = page.get_by_role("navigation", name="Разделы")
    labels = [t.strip() for t in nav.get_by_role("link").all_inner_texts()]
    assert labels.index("Инфраструктура") == labels.index("Ядро знаний") + 1, labels
    dot = page.get_by_test_id("infra-dot").first
    expect(dot).to_have_attribute("data-status", "degraded")
    banner = page.get_by_role("status", name="Общий статус: Есть перебои")
    expect(banner).to_contain_text("3 предупреждения, аварий нет")
    expect(banner).to_contain_text("Доступность за 30 дн.: zapusk.io 99,92 %")
    expect(banner).to_contain_text("Диск backone /: свободно 7,4 ГБ")
    for t in ["Доступность сайтов", "Сервисы в работе", "Ошибки 5xx · 24 ч", "Последний бэкап БД"]:
        expect(page.get_by_text(t, exact=True)).to_be_visible()
    expect(page.get_by_text("10 / 10")).to_be_visible()
    expect(page.get_by_text("выключено по плану: 1")).to_be_visible()
    expect(page.get_by_role("article", name="Сервер backone")).to_contain_text("12 vCPU")
    expect(page.get_by_role("article", name="Сервер backone")).to_contain_text("обновлений безопасности: 7")
    expect(page.get_by_role("img", name="backone: CPU")).to_be_visible()
    rows = page.locator("table tr[data-service]")
    expect(rows).to_have_count(11)
    expect(page.locator('tr[data-service="factory-agent-worker"]')).to_contain_text("Выключен по плану")
    expect(page.locator('tr[data-service="rocket-knowledge-ingest"]')).to_contain_text("пульс 2 мин назад")
    expect(page.locator('tr[data-service="rocket-fem"]')).to_contain_text("12 ГБ")
    expect(page.locator('tr[data-check="admin"]')).to_contain_text("12 дн.")
    expect(page.locator('tr[data-check="api"]')).to_contain_text("ollama")
    # При открытии: overview (в нём hosts и feed), services, ряд CPU; отдельный /hosts не нужен
    first = [x[1] for x in log if x[1].startswith("/admin/infra")]
    assert "/admin/infra/overview" in first and "/admin/infra/services" in first, first
    assert "/admin/infra/hosts" not in first, first
    feed = page.get_by_role("list", name="Последние события")
    expect(feed).to_contain_text("T65 fix/dialog-thrust-edits")
    expect(feed).to_contain_text("выкатка")
    shot(page, "01_summary_superadmin_1440_light")

    # Период графиков в адресе и в запросах рядов
    page.get_by_role("group", name="Период графиков").get_by_role("button", name="7 дн.").click()
    expect(page).to_have_url(re.compile(r"/infra\?range=7d$"))
    page.wait_for_timeout(300)
    assert any("range=7d" in x[2] for x in calls(log, "/admin/infra/hosts/backone/series")), "ряд за 7 дн. не запрошен"
    page.get_by_role("link", name="Серверы", exact=True).click()
    expect(page).to_have_url(re.compile(r"/infra/servers\?range=7d$"))
    expect(page.get_by_role("group", name="Период графиков").get_by_role("button", name="7 дн.")).to_have_attribute("aria-pressed", "true")
    assert not errors, errors
    page.context.close()

    # ── 2. Автообновление раз в 30 с (часы Playwright) ───────────────────────
    mock_infra.reset("degraded")
    log = []
    page, errors = admin_page(browser, log=log, clock=True)
    page.goto(BASE + "/infra")
    expect(page.get_by_role("status", name="Общий статус: Есть перебои")).to_be_visible()
    before = len(calls(log, "/admin/infra/overview"))
    mock_infra.STATE["scenario"] = "down"
    page.clock.run_for(31_000)
    expect(page.get_by_role("status", name="Общий статус: Авария")).to_be_visible()
    expect(page.get_by_test_id("infra-dot").first).to_have_attribute("data-status", "down")
    after = len(calls(log, "/admin/infra/overview"))
    assert after > before, (before, after)
    expect(page.locator('tr[data-service="rocket-worker"]')).to_have_attribute("data-state", "down")
    expect(page.locator('tr[data-service="rocket-worker"]')).to_contain_text("Упал")
    expect(page.locator('tr[data-check="api"]')).to_contain_text("503")
    expect(page.get_by_role("list", name="Открытые предупреждения")).to_contain_text("Сервис rocket-worker упал")
    expect(page.get_by_role("list", name="Последние события")).to_contain_text("инцидент")
    shot(page, "02_summary_down_1440_light")
    assert not errors, errors
    page.context.close()

    # ── 3. Тёмная тема, 1440: сводка, серверы, сервисы ───────────────────────
    mock_infra.reset("degraded")
    page, errors = admin_page(browser, dark=True)
    open_infra(page)
    assert page.evaluate("document.documentElement.dataset.theme") == "dark"
    shot(page, "03_summary_superadmin_1440_dark")
    open_infra(page, "/infra/servers", "servers")
    expect(page.get_by_role("img", name="backone: память")).to_be_visible()
    expect(page.get_by_role("img", name="backone: диск /, свободно")).to_be_visible()
    expect(page.locator('[aria-label="backone: диск /, свободно"] line[data-threshold="crit"]')).to_have_count(1)
    expect(page.get_by_role("img", name="backone: load average")).to_be_visible()
    expect(page.locator('[aria-label="backone: CPU"] line[data-threshold="warn"]')).to_have_count(1)
    expect(page.locator('[aria-label="backone: CPU"] line[data-threshold="crit"]')).to_have_count(1)
    shot(page, "04_servers_1440_dark")
    open_infra(page, "/infra/services", "services")
    page.locator('tr[data-service="rocket-api"] button').click()
    expect(page.get_by_role("img", name="rocket-api: CPU")).to_be_visible()
    expect(page.get_by_role("img", name="rocket-api: память")).to_be_visible()
    shot(page, "05_services_expanded_1440_dark")
    page.get_by_role("button", name=re.compile("^С перебоями")).click()
    expect(page.locator("table tr[data-service]")).to_have_count(1)
    assert not errors, errors
    page.context.close()

    # ── 4. Светлая 1440: серверы, сервисы, заложенная вкладка ────────────────
    mock_infra.reset("degraded")
    page, errors = admin_page(browser)
    open_infra(page, "/infra/servers", "servers_light")
    shot(page, "06_servers_1440_light")
    open_infra(page, "/infra/services", "services_light")
    shot(page, "07_services_1440_light")
    open_infra(page, "/infra/incidents", "later")
    expect(page.get_by_text("Вкладка появится во второй выкатке")).to_be_visible()
    shot(page, "08_incidents_stage2_1440_light")
    assert not errors, errors
    page.context.close()

    # ── 5. Телефон 390: светлая и тёмная ─────────────────────────────────────
    for dark in (False, True):
        mock_infra.reset("degraded")
        page, errors = admin_page(browser, width=390, height=844, dark=dark)
        theme = "dark" if dark else "light"
        open_infra(page, label=f"summary_390_{theme}")
        assert page.evaluate("document.documentElement.scrollWidth") <= 390, "горизонтальная прокрутка страницы на телефоне"
        expect(page.locator('li[data-service="rocket-api"]')).to_be_visible()
        shot(page, f"09_summary_superadmin_390_{theme}")
        open_infra(page, "/infra/servers", f"servers_390_{theme}")
        assert page.evaluate("document.documentElement.scrollWidth") <= 390
        shot(page, f"10_servers_390_{theme}")
        open_infra(page, "/infra/services", f"services_390_{theme}")
        page.locator('li[data-service="rocket-worker"]').get_by_role("button", name="Графики CPU и памяти").click()
        expect(page.get_by_role("img", name="rocket-worker: CPU")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth") <= 390
        shot(page, f"11_services_390_{theme}")
        # Меню на телефоне: пункт и точка статуса
        page.get_by_role("button", name="Открыть меню").click()
        expect(page.get_by_test_id("infra-dot").last).to_be_visible()
        if not dark:
            page.screenshot(path=str(OUT / "12_menu_390_light.png"))
        assert not errors, errors
        page.context.close()

    # ── 6. support: только общий статус и внешние проверки ───────────────────
    for width, dark in ((1440, False), (1440, True), (390, False), (390, True)):
        mock_infra.reset("degraded")
        log = []
        page, errors = admin_page(browser, me=SUPPORT, width=width, height=950 if width > 600 else 844, dark=dark, log=log)
        open_infra(page, label=f"support_{width}_{dark}")
        expect(page.get_by_role("status", name="Общий статус: Есть перебои")).to_be_visible()
        expect(page.get_by_role("heading", name="Внешние проверки")).to_be_visible()
        expect(page.get_by_text("Общий статус платформы и внешние проверки")).to_be_visible()
        expect(page.get_by_role("navigation", name="Инфраструктура")).to_have_count(0)
        expect(page.get_by_role("heading", name="Серверы")).to_have_count(0)
        expect(page.get_by_role("heading", name="Сервисы")).to_have_count(0)
        expect(page.get_by_text("Доступность сайтов")).to_have_count(0)
        expect(page.get_by_role("button", name="7 дн.")).to_have_count(0)
        page.wait_for_timeout(1800)  # опрос точки меню тоже прошёл
        assert not [x for x in log if x[1] in ("/admin/infra/hosts", "/admin/infra/services") or "/series" in x[1]], "support запросил детали"
        shot(page, f"13_summary_support_{width}_{'dark' if dark else 'light'}")
        if width == 1440 and not dark:
            page.goto(BASE + "/infra/servers")
            expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
            page.goto(BASE + "/infra/alert-rules")
            expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
        assert not errors, errors
        page.context.close()

    # ── 7. core_engineer видит всё (только чтение) ───────────────────────────
    mock_infra.reset("ok")
    page, errors = admin_page(browser, me=ENGINEER)
    open_infra(page, label="core_engineer")
    expect(page.get_by_role("status", name="Общий статус: Всё работает")).to_contain_text("открытых предупреждений нет")
    expect(page.get_by_test_id("infra-dot").first).to_have_attribute("data-status", "ok")
    expect(page.get_by_role("link", name="Правила оповещений")).to_be_visible()
    page.goto(BASE + "/infra/servers")
    expect(page.get_by_role("article", name="Сервер backone")).to_be_visible()
    assert not errors, errors
    page.context.close()

    # ── 8. Роль без доступа: пункта нет, раздел закрыт ───────────────────────
    log = []
    page, errors = admin_page(browser, me=MODERATOR, log=log)
    page.goto(BASE + "/")
    expect(page.get_by_role("navigation", name="Разделы").get_by_role("link", name="Модерация")).to_be_visible()
    expect(page.get_by_role("navigation", name="Разделы").get_by_role("link", name="Инфраструктура")).to_have_count(0)
    page.goto(BASE + "/infra")
    expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
    page.wait_for_timeout(1800)
    assert not calls(log, "/admin/infra"), "роль без доступа ходит в /admin/infra"
    page.context.close()

    browser.close()

print("timings", json.dumps(TIMINGS, ensure_ascii=False))
(OUT / "timings.json").write_text(json.dumps(TIMINGS, ensure_ascii=False, indent=1))
print("OK: infra_screens")
