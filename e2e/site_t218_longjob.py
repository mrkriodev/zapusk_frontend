"""T218: долгая CAD-задача ЖРД (smoke d41) — сценарии longjob и pause из site_t218_poll.py (вынесены: лимит CI 240 с на скрипт).

    BASE=http://localhost:4173 python3 -u e2e/site_t218_longjob.py [OUT_DIR]
    BEFORE=1 … — только скриншоты ru (сборка до T218, проверок нет)

  longjob  — генерация ЖРД идёт дольше 12 мин: до 12 мин статус задачи читаем раз в 2 с, потом раз в 20 с с плашкой
             «Генерация идёт дольше обычного» и кнопкой «Проверить результат»; задача завершилась — кнопка догружает результат
             (карточка CAD v1); в консоли нет «Превышен лимит polling job по времени»;
  pause    — задача идёт дольше 30 мин: пауза с кнопкой «Повторить чтение CAD-задачи», по кнопке результат догружается.
Скриншоты карточки задачи с плашкой: 1440 светлая и тёмная, 390 тёмная (ru), плюс en и zh.
"""

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from t218_poll_common import *  # noqa: E402,F403 — мок, константы и помощники T218

def scenario_longjob(browser, lang, theme, viewport, full=True):
    mock = Mock(variants=READY)
    ctx, page, errors, console = open_page(browser, mock, lang, theme, viewport, clock=True)
    job = start_job(page, lang)
    fast = polls_in(mock, page, 6000)
    page.clock.fast_forward("11:30")
    page.wait_for_timeout(2000)
    slow_box = job.locator("[data-job-slow]")
    if not BEFORE:
        assert fast >= 2, fast
        expect(slow_box).to_have_count(0)
    page.clock.fast_forward("00:40")  # 12 мин 10 с от начала
    page.wait_for_timeout(2500)
    name = f"t218-job-slow-{lang}-{viewport['width']}-{theme}"
    if BEFORE:
        shot(page, job, f"before-{name}")
        print(lang, theme, viewport["width"], "longjob before: опросов за 6 с", fast, "консоль:", [t for k, t in console if k == "error"])
        ctx.close()
        return
    expect(slow_box).to_be_visible()
    expect(slow_box).to_contain_text(SLOW[lang])
    shot(page, job, f"after-{name}")
    if full:
        # редкий опрос: за 8 с реального времени — ни одного запроса (раньше было бы 4), по часам страницы +20 с — один
        assert polls_in(mock, page, 8000) == 0
        page.clock.fast_forward("00:21")
        page.wait_for_timeout(1500)
        assert len(mock.job_polls) >= 1
        # задача завершилась — «Проверить результат» догружает карточку CAD v1, не дожидаясь следующего опроса
        mock.cad = cad_state(ENGINE, datetime.now(timezone.utc))
        mock.job_done = True
        n = len(mock.job_polls)
        slow_box.get_by_role("button", name=CHECK[lang]).click()
        expect(page.locator("li[data-cad-version='1'] section").first).to_be_visible(timeout=15000)
        assert len(mock.job_polls) > n
        expect(job).to_have_count(0)
    assert not any("Превышен лимит" in t for _, t in console), console
    assert not app_errors(console), app_errors(console)
    assert not errors, errors
    ctx.close()
    print(lang, theme, viewport["width"], "longjob OK")


def scenario_pause(browser):
    mock = Mock(variants=READY)
    ctx, page, errors, console = open_page(browser, mock, clock=True)
    job = start_job(page, "ru")
    page.clock.fast_forward("30:05")
    page.wait_for_timeout(2500)
    retry = job.get_by_role("button", name=RETRY["ru"])
    expect(retry).to_be_visible()
    n = len(mock.job_polls)
    page.wait_for_timeout(5000)
    assert len(mock.job_polls) == n, "после паузы опрос остановлен"
    mock.cad = cad_state(ENGINE, datetime.now(timezone.utc))
    mock.job_done = True
    retry.click()
    expect(page.locator("li[data-cad-version='1'] section").first).to_be_visible(timeout=15000)
    assert not any("Превышен лимит" in t for _, t in console), console
    assert not app_errors(console), app_errors(console)
    assert not errors, errors
    ctx.close()
    print("pause OK: результат догружен по кнопке")


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
    scenario_longjob(browser, "ru", "light", {"width": 1440, "height": 900})
    scenario_longjob(browser, "ru", "dark", {"width": 1440, "height": 900}, full=False)
    scenario_longjob(browser, "ru", "dark", {"width": 390, "height": 844}, full=False)
    if not BEFORE:
        scenario_longjob(browser, "en", "light", {"width": 390, "height": 844}, full=False)
        scenario_longjob(browser, "zh", "light", {"width": 1440, "height": 900}, full=False)
        scenario_pause(browser)
    browser.close()
    print("ALL OK" if not BEFORE else "BEFORE done")
