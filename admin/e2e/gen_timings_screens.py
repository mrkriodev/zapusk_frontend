"""T78: карточка «Генерация» на сводке «Инфраструктуры». Админка на мок-API, preview на :4235.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4235 --strictPort &
python3 admin/e2e/gen_timings_screens.py [OUT_DIR]
"""
import os
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_infra
from mock_api import ENGINEER, ME, SUPPORT, install_mocks
from ideas2_screens_helpers import ARGS, no_clip

BASE = "http://localhost:4235"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/gen_timings_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
API = "/admin/infra/generation-timings"


def admin_page(browser, me=ME, width=1440, dark=False, log=None):
    opts = {"viewport": {"width": width, "height": 950 if width > 600 else 844}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if width < 600:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: r.status >= 400 and "/admin/infra" in r.url and errors.append(f"{r.status} {r.url}"))
    install_mocks(page, STL, me=me, log=log)
    return page, errors


def card(page):
    return page.locator("section").filter(has=page.get_by_role("heading", name="Генерация", exact=True))


def open_summary(page):
    t0 = time.perf_counter()
    page.goto(BASE + "/infra")
    expect(page.get_by_role("heading", name="Инфраструктура", exact=True)).to_be_visible()
    expect(page.get_by_test_id("gen-timings").get_by_text("Полное время")).to_be_visible()
    ms = round((time.perf_counter() - t0) * 1000)
    assert ms < int(os.environ.get("GEN_BUDGET_MS", "1500")), f"сводка с карточкой «Генерация» открылась за {ms} мс"
    return ms


def shot_card(page, name):
    page.mouse.move(2, 2)
    c = card(page)
    page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    page.wait_for_timeout(300)
    no_clip(page)
    # full_page + clip: липкая шапка телефона не попадает поверх карточки
    box = c.evaluate("e => { const r = e.getBoundingClientRect(); return {x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height}; }")
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True, clip=box)
    print("saved", OUT / f"{name}.png")


def bar_width(page, list_name, key, q):
    loc = page.get_by_role("list", name=list_name).locator(f'li[data-row="{key}"] [data-q="{q}"]')
    return loc.evaluate("e => e.getBoundingClientRect().width")


timings = {}
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # ── 1. superadmin 1440: числа, диаграммы, период 7 дн. ───────────────────
    for width in (1440, 390):
        for dark in (False, True):
            mock_infra.reset("ok")
            log = []
            page, errors = admin_page(browser, width=width, dark=dark, log=log)
            timings[f"{width}_{'dark' if dark else 'light'}"] = open_summary(page)
            g = page.get_by_test_id("gen-timings")
            expect(g).to_contain_text("1 мин 58 с")          # p50 полного времени
            expect(g).to_contain_text("p95 4 мин 14 с")
            expect(g).to_contain_text("41 с")                 # сообщение → начало расчёта
            expect(g).to_contain_text("2,5 %")                # таймауты модели
            expect(g).to_contain_text("5 из 200 вызовов")
            expect(g).to_contain_text("генераций 20, успешных 17")
            expect(g).to_contain_text("уточнений 2")
            expect(page.get_by_test_id("gen-advisor-zero")).to_contain_text("замер появится в задаче 2")
            steps = page.get_by_role("list", name="Шаги pipeline")
            expect(steps.locator("li")).to_have_count(10)
            expect(steps.locator("li").first).to_contain_text("Термохимия")
            expect(steps.locator('li[data-row="step_stl"]')).to_contain_text("ошибок 1")
            expect(steps.locator('li[data-row="pinn_thermo"]')).to_contain_text("PINN: термодинамика")
            # порядок шагов — как в ответе (order 5 общий у четырёх шагов)
            keys = steps.locator("li").evaluate_all("els => els.map(e => e.dataset.row)")
            assert keys == [x[0] for x in mock_infra.GEN_STEPS], keys
            llm = page.get_by_role("list", name="Вызовы модели до расчёта")
            expect(llm.locator("li")).to_have_count(7)
            expect(llm.locator('li[data-row="dialogue.decide_dialogue"]')).to_contain_text("Решение диалога")
            expect(llm.locator('li[data-row="component_dialogue.decide"]')).to_contain_text("других ошибок 1")
            in_calc = page.get_by_role("list", name="Вызовы модели в расчёте")
            expect(in_calc.locator("li")).to_have_count(1)
            expect(in_calc).to_contain_text("Комментарий советника")
            expect(llm.locator('li[data-row="component_dialogue.decide"]')).to_contain_text("таймаутов 15 %")
            expect(llm.locator('li[data-row="component_dialogue.decide"]')).to_contain_text("1 мин 30 с")
            # Шкала общая: самый длинный p95 у вызовов — 90 с, столбец p50 короче своего p95
            w50 = bar_width(page, "Вызовы модели до расчёта", "component_dialogue.decide", "p50")
            w95 = bar_width(page, "Вызовы модели до расчёта", "component_dialogue.decide", "p95")
            assert 0 < w50 < w95, (w50, w95)
            assert mock_infra.STATE["gen_calls"][:1] == ["24h"], mock_infra.STATE["gen_calls"]
            shot_card(page, f"gen_{width}_{'dark' if dark else 'light'}")
            if width == 1440 and not dark:
                page.get_by_role("group", name="Период замеров генерации").get_by_role("button", name="7 дн.").click()
                expect(g).to_contain_text("30 из 1370 вызовов")
                expect(page.get_by_role("group", name="Период замеров генерации").get_by_role("button", name="7 дн.")).to_have_attribute("aria-pressed", "true")
                # глобальный период графиков не меняется
                expect(page.get_by_role("group", name="Период графиков").get_by_role("button", name="24 ч")).to_have_attribute("aria-pressed", "true")
                assert "7d" in mock_infra.STATE["gen_calls"], mock_infra.STATE["gen_calls"]
                shot_card(page, "gen_1440_light_7d")
                page.get_by_role("group", name="Период замеров генерации").get_by_role("button", name="24 ч").click()
                page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
                page.screenshot(path=str(OUT / "summary_1440_light_full.png"), full_page=True)
                print("saved", OUT / "summary_1440_light_full.png")
            assert not errors, errors
            page.context.close()

    # ── 2. нет генераций за период ───────────────────────────────────────────
    mock_infra.reset("ok")
    mock_infra.STATE["gen"] = "empty"
    page, errors = admin_page(browser)
    page.goto(BASE + "/infra")
    expect(page.get_by_test_id("gen-timings")).to_contain_text("За период нет генераций с замерами")
    expect(page.get_by_role("list", name="Шаги pipeline")).to_have_count(0)
    shot_card(page, "gen_1440_light_empty")
    assert not errors, errors
    page.context.close()

    # ── 3. бэкенд ещё без ручки (404): понятная заглушка, остальная сводка работает
    mock_infra.reset("ok")
    mock_infra.STATE["gen"] = "missing"
    page, errors = admin_page(browser)
    page.goto(BASE + "/infra")
    expect(page.get_by_test_id("gen-timings")).to_contain_text("появятся после выкатки бэкенда")
    expect(page.get_by_role("heading", name="Внешние проверки")).to_be_visible()
    errors = [e for e in errors if API not in e]
    assert not errors, errors
    page.context.close()

    # ── 4. core_engineer видит карточку, support — нет и не запрашивает ──────
    mock_infra.reset("ok")
    page, errors = admin_page(browser, me=ENGINEER)
    page.goto(BASE + "/infra")
    expect(page.get_by_test_id("gen-timings").get_by_text("Полное время")).to_be_visible()
    assert not errors, errors
    page.context.close()

    mock_infra.reset("ok")
    log = []
    page, errors = admin_page(browser, me=SUPPORT, log=log)
    page.goto(BASE + "/infra")
    expect(page.get_by_role("heading", name="Внешние проверки")).to_be_visible()
    expect(page.get_by_role("heading", name="Генерация", exact=True)).to_have_count(0)
    page.wait_for_timeout(500)
    assert not mock_infra.STATE["gen_calls"], mock_infra.STATE["gen_calls"]
    assert not errors, errors
    page.context.close()

    browser.close()

(OUT / "timings.json").write_text(json.dumps(timings, ensure_ascii=False, indent=1))
print("timings", timings)
print("OK: gen_timings_screens")
