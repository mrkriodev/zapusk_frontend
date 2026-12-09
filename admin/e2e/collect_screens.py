"""T201: режим «Сбор» аналитика ядра — раздел в «Агенты» → «Запуски» → аналитик (details.collect), тот же раздел
в отчёте /knowledge/report (collect последнего отчёта) и блок «Сбор» в карточке источника (added_by, collect_meta).

Мок по схеме mrkriodev/zapusk#185 (api/knowledge_collect.py, api/agent_runners.py, api/knowledge_admin.py) — mock_collect,
preview админки:
npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/collect_screens.py [OUT_DIR]
SHOTS_ONLY=1 — только скриншоты; NO_SHOTS=1 — только проверки.

Скриншоты: запуск аналитика, отчёт, карточка источника — 1440 светлая и тёмная, 390 светлая.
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
import mock_collect
from mock_runners import initial_state, install_runners

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/collect_shots")
OUT.mkdir(parents=True, exist_ok=True)
SHOTS_ONLY = os.environ.get("SHOTS_ONLY") == "1"
NO_SHOTS = os.environ.get("NO_SHOTS") == "1"
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")


def admin_page(browser, me=ME, width=1440, dark=False, mode="auto", report=True, hold=False):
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
    mock_collect.add_source()
    st = initial_state(me)
    mock_collect.apply(st["runners"], st["report"], mode)
    if not report:
        st["report"]["collect"] = None
    install_runners(page, st)
    st["hold"] = hold
    mock_collect.install(page, st)
    return page, errors, st


def wait_ready(page):
    page.wait_for_function("() => !document.querySelector('main')?.textContent.includes('Загрузка…')", timeout=15000)
    page.wait_for_timeout(300)


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p,span,h1,h2,h3,a,button,label,li,td,dd,dt')].filter(e => {
      const s=getComputedStyle(e);
      if(!e.offsetParent || !e.textContent.trim() || e.closest('.sr-only,[aria-hidden=true],.truncate,.katex'))return false;
      return (s.overflow==='hidden'||s.overflowX==='hidden'||s.textOverflow==='ellipsis') && e.clientWidth>0 && (e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+2);
    }).map(e=>e.textContent.trim().slice(0,100))""")
    assert not bad, f"Обрезан текст: {bad}"


def no_hscroll(page, label):
    sw = page.evaluate("() => [document.documentElement.scrollWidth, document.body.scrollWidth, window.innerWidth]")
    assert sw[0] <= sw[2] and sw[1] <= sw[2], f"{label}: горизонтальная прокрутка {sw}"


def shot(page, name):
    if NO_SHOTS:
        return
    page.mouse.move(2, 2)
    page.wait_for_timeout(300)
    no_clip(page)
    # Chromium (swiftshader) не рисует кадр выше ~8000 физических px: длинную страницу на 390 (DPR 2) повторяет с начала.
    # Поэтому высокие страницы режем на части не выше 3800 CSS px: name_1.png, name_2.png, …
    total = page.evaluate("() => document.documentElement.scrollHeight")
    dpr = page.evaluate("() => window.devicePixelRatio")
    if total * dpr <= 7600:
        page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
        print("saved", name)
        return
    w = page.viewport_size["width"]
    step = int(7600 / dpr)
    for i, y in enumerate(range(0, total, step), 1):
        page.screenshot(path=str(OUT / f"{name}_{i}.png"), full_page=True, clip={"x": 0, "y": y, "width": w, "height": min(step, total - y)})
        print("saved", f"{name}_{i}")
    return


def check_section(sec, auto=True):
    expect(sec).to_be_visible()
    expect(sec).to_contain_text("режим «Авто»" if auto else "режим «Подготовка»")
    expect(sec.get_by_test_id("collect-stats")).to_contain_text("Загружено" if auto else "Подготовлено")
    expect(sec.get_by_test_id("collect-item")).to_have_count(3)
    expect(sec.get_by_test_id("collect-human")).to_have_count(3)
    expect(sec.get_by_test_id("collect-human-list")).to_contain_text("вне белого списка")
    expect(sec.get_by_test_id("collect-human-list").get_by_role("link", name="Карточка в каталоге").first).to_have_attribute("href", re.compile("ntrs.nasa.gov/citations"))
    expect(sec.get_by_test_id("collect-gaps")).to_contain_text("supercritical methane heat transfer cooling channel")
    expect(sec.get_by_test_id("collect-rejected")).to_contain_text("экспортные пометки")
    expect(sec.get_by_test_id("collect-rejected")).to_contain_text("robots.txt запрещает")
    expect(sec.get_by_test_id("collect-rejected")).to_contain_text("загрузка в ядро не прошла: файл больше лимита")
    expect(sec.get_by_test_id("collect-rejected")).to_contain_text("x_new_code")
    expect(sec.get_by_test_id("collect-check")).to_have_count(4)
    expect(sec.get_by_test_id("collect-checks")).to_contain_text("Без метрик")
    expect(sec.get_by_test_id("collect-deferred")).to_have_count(0 if auto else 3)
    if not auto:
        expect(sec.get_by_test_id("collect-deferred").first).to_contain_text("текстовый слой")
    expect(sec.get_by_test_id("collect-checks")).to_contain_text("Откат: источники отключены")
    expect(sec.get_by_test_id("collect-checks")).to_contain_text("−0,027")
    expect(sec.get_by_test_id("collect-catalogs")).to_contain_text("ждёт ключ")
    expect(sec.get_by_test_id("collect-catalogs")).to_contain_text("КиберЛенинка")
    expect(sec.get_by_test_id("collect-limits")).to_contain_text("3 из 20" if auto else "0 из 20")
    expect(sec.get_by_test_id("collect-hosts")).to_contain_text("ntrs.nasa.gov")


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    all_errors = []

    if not SHOTS_ONLY:
        # 1. Карточка запуска аналитика: раздел «Сбор» из details.collect, переключение на прошлый запуск
        page, errs, st = admin_page(browser)
        page.goto(f"{BASE}/agents/runners/knowledge_analyst")
        wait_ready(page)
        sec = page.get_by_test_id("runner-collect").get_by_test_id("collect-section")
        check_section(sec)
        link = sec.get_by_test_id("collect-done").get_by_role("link").first
        expect(link).to_have_attribute("href", re.compile("/knowledge/sources/ks-0301"))
        assert ("GET", "/admin/agents/knowledge_analyst/runner") in st["log"]
        all_errors += errs
        page.context.close()
        # прошлый запуск: сначала сводка (summary_only) и «загружаем подробности», затем полный раздел по ?run_id=
        page, errs, st = admin_page(browser, hold=True)
        page.goto(f"{BASE}/agents/runners/knowledge_analyst")
        wait_ready(page)
        sec = page.get_by_test_id("runner-collect").get_by_test_id("collect-section")
        sel = page.get_by_label("Запуск для раздела «Сбор»")
        sel.select_option(index=1)
        expect(page).to_have_url(re.compile("collect=run-301"))
        expect(page.get_by_test_id("collect-note")).to_contain_text("загружаем подробности")
        expect(sec).to_have_attribute("data-summary", "1")
        expect(sec.get_by_test_id("collect-stats")).to_contain_text("Подготовлено")
        for _ in range(100):
            if st.get("held"):
                break
            page.wait_for_timeout(100)
        mock_collect.release(st)
        expect(page.get_by_test_id("collect-note")).to_have_count(0, timeout=10000)
        expect(sec).not_to_have_attribute("data-summary", "1")
        assert ("GET", "/admin/agents/knowledge_analyst/runner?run_id=run-301") in st["log"]
        expect(sec.get_by_test_id("collect-item")).to_have_count(3)
        expect(sec).to_contain_text("режим «Подготовка»")
        expect(sec).to_contain_text("стоп: кончился бюджет времени")
        expect(sec.get_by_test_id("collect-rejected")).to_contain_text("сайт вне белого списка")
        expect(sec.get_by_test_id("collect-rejected")).to_contain_text("каталог выключен")
        expect(sec.get_by_test_id("collect-deferred").nth(1)).to_contain_text("сайт не отвечает на HEAD")
        expect(sec.get_by_test_id("collect-check")).to_have_count(0)
        # запуск не из последних 20 → 404 run_not_found: остаётся сводка и пояснение
        st["hold"] = False
        page.goto(f"{BASE}/agents/runners/knowledge_analyst?collect=run-301")
        wait_ready(page)
        expect(sec.get_by_test_id("collect-item")).to_have_count(3)
        st["runners"]["knowledge_analyst"]["runs"] = st["runners"]["knowledge_analyst"]["runs"][:2]
        page.route(re.compile(r".*/api/admin/agents/knowledge_analyst/runner\?run_id=.*"), lambda r: r.fulfill(status=404, content_type="application/json",
                   body=json.dumps({"detail": {"code": "run_not_found", "message": "нет"}})))
        page.reload()
        wait_ready(page)
        expect(page.get_by_test_id("collect-note")).to_contain_text("не входит в последние 20")
        expect(sec).to_have_attribute("data-summary", "1")
        # у других исполнителей раздела нет
        page.goto(f"{BASE}/agents/runners/support_l1")
        wait_ready(page)
        expect(page.get_by_test_id("runner-collect")).to_have_count(0)
        all_errors += errs
        page.context.close()

        # 2. Отчёт ядра: тот же раздел; «Подготовка»; переход в источник
        page, errs, st = admin_page(browser, mode="prepare")
        page.goto(f"{BASE}/knowledge/report")
        wait_ready(page)
        sec = page.get_by_test_id("collect-section")
        check_section(sec, auto=False)
        expect(sec).to_contain_text("ничего не загружает")
        expect(sec.get_by_test_id("collect-done").get_by_role("link", name=re.compile("Heat Transfer"))).to_have_count(0)
        # zapusk.admin.lang=en: подписи отказов по-английски, неизвестный код — как есть
        page.evaluate("() => localStorage.setItem('zapusk.admin.lang', 'en')")
        page.reload()
        wait_ready(page)
        rej = page.get_by_test_id("collect-rejected")
        expect(rej).to_contain_text("disallowed by robots.txt")
        expect(rej).to_contain_text("core upload failed: file exceeds the limit")
        expect(rej).to_contain_text("x_new_code")
        page.evaluate("() => localStorage.removeItem('zapusk.admin.lang')")
        all_errors += errs
        page.context.close()
        # collect: null (флаг выключен) — раздела нет; ошибка «Сбора» — сообщение, отчёт на месте
        page, errs, st = admin_page(browser, report=False)
        page.goto(f"{BASE}/knowledge/report")
        wait_ready(page)
        expect(page.get_by_test_id("report-item").first).to_be_visible()
        expect(page.get_by_test_id("collect-section")).to_have_count(0)
        st["report"]["collect"] = {"enabled": True, "error": "CollectStopped: 3 ошибки каталогов подряд"}
        page.reload()
        wait_ready(page)
        expect(page.get_by_test_id("collect-section").get_by_role("alert")).to_contain_text("«Сбор» не выполнен")
        all_errors += errs
        page.context.close()

        # 3. Карточка источника: «Добавил: аналитик ядра», блок «Сбор»; у обычного источника — нет
        page, errs, st = admin_page(browser)
        page.goto(f"{BASE}/knowledge/sources/ks-0301")
        wait_ready(page)
        expect(page.get_by_test_id("source-added-by")).to_contain_text("аналитик ядра")
        blk = page.get_by_test_id("source-collect")
        expect(blk).to_contain_text("нет пометок / проверено 2026-12-09")
        expect(blk).to_contain_text("класс A")
        expect(blk).to_contain_text("collect-20261209-040305-0a9b8c")
        expect(blk).to_contain_text("Теплообмен сверхкритического метана")
        expect(page.get_by_test_id("source-license-collect")).to_contain_text("US Gov work")
        expect(blk.get_by_role("link").first).to_have_attribute("href", re.compile("ntrs.nasa.gov/citations/20190027561"))
        page.goto(f"{BASE}/knowledge/sources/ks-0001")
        wait_ready(page)
        expect(page.get_by_test_id("source-collect")).to_have_count(0)
        expect(page.get_by_test_id("source-added-by")).to_have_count(0)
        all_errors += errs
        page.context.close()

        # 4. 390 и 360: без горизонтальной прокрутки и обрезки
        for w in (390, 360):
            for url in ("/agents/runners/knowledge_analyst", "/knowledge/report", "/knowledge/sources/ks-0301"):
                page, errs, st = admin_page(browser, width=w)
                page.goto(BASE + url)
                wait_ready(page)
                no_hscroll(page, f"{url} {w}")
                no_clip(page)
                all_errors += errs
                page.context.close()

    if not NO_SHOTS:
        for url, name in (("/agents/runners/knowledge_analyst", "runner"), ("/knowledge/report", "report"), ("/knowledge/sources/ks-0301", "source")):
            for w, dark, suf in ((1440, False, "1440"), (1440, True, "1440_dark"), (390, False, "390")):
                page, errs, st = admin_page(browser, width=w, dark=dark)
                page.goto(BASE + url)
                wait_ready(page)
                if name == "runner":
                    page.get_by_test_id("runner-collect").scroll_into_view_if_needed()
                shot(page, f"collect_{name}_{suf}")
                all_errors += errs
                page.context.close()

        # сводка прошлого запуска, пока догружаются подробности
        page, errs, st = admin_page(browser, hold=True)
        page.goto(f"{BASE}/agents/runners/knowledge_analyst?collect=run-301")
        wait_ready(page)
        expect(page.get_by_test_id("collect-note")).to_be_visible()
        page.get_by_test_id("runner-collect").scroll_into_view_if_needed()
        shot(page, "collect_runner_summary_1440")
        mock_collect.release(st)
        all_errors += errs
        page.context.close()

    browser.close()
    assert not all_errors, all_errors
    print("OK")
