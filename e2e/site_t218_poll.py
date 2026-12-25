"""T218: опрос …/variants и статуса долгой CAD-задачи (smoke d41): nozzle, e404, late, resume, reload.
    longjob и pause — в site_t218_longjob.py, общее — в t218_poll_common.py.

    BASE=http://localhost:4173 python3 -u e2e/site_t218_poll.py [OUT_DIR]
    BEFORE=1 … — только счётчики и скриншоты (сборка до T218, проверок нет)

Сценарии (моки API, без сервера):
  nozzle   — свежая карточка CAD не engine_assembly, без compare: к …/variants запросов нет, ошибок в консоли нет;
  e404     — свежая карточка ЖРД в сборе, …/variants всегда 404 compare_not_found: 3 запроса в обычном темпе, дальше (T224)
             редкая проверка раз в 60 с, пока карточке нет 10 мин, потом опрос стоит; карточка с одним превью, без ошибок UI;
  late     — (T224) после трёх 404 PicoGK записался позже: сравнение появляется на редкой проверке без перезагрузки;
  reload   — (T225) после перезагрузки задача из dialog_state.generation.active_job_id снова опрашивается: создана 2 мин
             назад — раз в 2 с, результат догружается сам; создана 13 мин назад, записи в sessionStorage нет — сразу раз в 20 с
             с плашкой; запись в sessionStorage (1 мин назад) важнее created_at;
  resume   — (T224) время начала задачи из sessionStorage по job_id: задача, за которой следили 13 мин назад, сразу
             опрашивается редко (раз в 20 с), а не 12 мин заново раз в 2 с; новая задача записывает время начала;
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

def scenario_nozzle(browser):
    mock = Mock(cad_state(NOZZLE, datetime.now(timezone.utc) - timedelta(seconds=40)))
    ctx, page, errors, console = open_page(browser, mock)
    card = page.locator("li[data-cad-version='1'] section").first
    expect(card).to_be_visible(timeout=20000)
    page.wait_for_timeout(15000)
    print("nozzle: запросов …/variants", mock.variant_polls, "ошибок приложения в консоли", len(app_errors(console)))
    if not BEFORE:
        assert mock.variant_polls == 0, mock.variant_polls
        assert not app_errors(console), app_errors(console)
        assert not errors, errors
        expect(card.locator("[data-cad-compare]")).to_have_count(0)
    ctx.close()


def scenario_e404(browser):
    mock = Mock(cad_state(ENGINE, datetime.now(timezone.utc) - timedelta(seconds=40)))
    ctx, page, errors, console = open_page(browser, mock, clock=True)
    card = page.locator("li[data-cad-version='1'] section").first
    expect(card).to_be_visible(timeout=20000)
    for _ in range(40):  # 0 с, +5 с, +10 с: три ответа 404 в обычном темпе
        if mock.variant_polls >= 3:
            break
        page.wait_for_timeout(1000)
    first = mock.variant_polls
    page.wait_for_timeout(20000)  # дальше обычный темп (10 с) дал бы ещё 2 запроса
    quiet = mock.variant_polls
    # T224: редкая проверка раз в 60 с — по минуте часов страницы, до 10 мин от создания карточки (40 с + 9 мин 20 с)
    # Каждая минута ждёт ответ на свою проверку (variants_minute), поэтому пропусков из-за медленного ответа нет
    per_min = [variants_minute(page, mock) for _ in range(12)]
    print("e404: запросов за 28 с", first, "за следующие 15 с", quiet - first, "по минутам", per_min)
    if not BEFORE:
        assert first == 3, first
        assert quiet == first, (first, quiet)
        assert all(x <= 1 for x in per_min), per_min
        assert per_min[:8] == [1] * 8, per_min  # проверка каждую минуту, пока карточке меньше 10 мин
        assert sum(per_min[10:]) == 0, per_min  # после 10 мин — тишина
        expect(card.get_by_role("button", name=re.compile("Просмотр 3D модели"))).to_be_visible()
        expect(card.locator("[data-cad-compare]")).to_have_count(0)
        assert not app_errors(console), app_errors(console)
        assert not errors, errors
    ctx.close()


def scenario_late(browser):
    mock = Mock(cad_state(ENGINE, datetime.now(timezone.utc) - timedelta(seconds=40)))
    ctx, page, errors, console = open_page(browser, mock, clock=True)
    card = page.locator("li[data-cad-version='1'] section").first
    expect(card).to_be_visible(timeout=20000)
    for _ in range(40):
        if mock.variant_polls >= 3:
            break
        page.wait_for_timeout(1000)
    assert mock.variant_polls >= 3, mock.variant_polls
    rare_check(page, mock)  # 404: PicoGK ещё не записан
    expect(card.locator("[data-cad-compare]")).to_have_count(0)
    mock.variants = READY  # PicoGK записан на 3-й минуте
    rare_check(page, mock)
    box = card.locator("[data-cad-compare]")
    expect(box).to_be_visible(timeout=10000)
    expect(box.locator("[data-variant='picogk']")).to_have_attribute("data-status", "ready")
    n = mock.variant_polls
    page.clock.fast_forward("01:00")
    page.wait_for_timeout(1500)
    assert mock.variant_polls == n, "оба варианта готовы — опрос остановлен"
    assert not app_errors(console), app_errors(console)
    assert not errors, errors
    shot(page, card, "t224-late-picogk-ru-1440-light")
    ctx.close()
    print("late OK: поздний PicoGK появился без перезагрузки")


def scenario_resume(browser):
    mock = Mock(variants=READY)
    started = int((datetime.now(timezone.utc) - timedelta(minutes=13)).timestamp() * 1000)
    ctx, page, errors, console = open_page(browser, mock, clock=True, session={"zapusk.jobStartedAt:job-1": str(started)})
    job = start_job(page, "ru")
    expect(job.locator("[data-job-slow]")).to_be_visible(timeout=5000)
    polls = polls_in(mock, page, 8000)
    assert polls <= 1, f"сразу редкий опрос, а не раз в 2 с: {polls}"
    saved = page.evaluate("sessionStorage.getItem('zapusk.jobStartedAt:job-1')")
    assert saved == str(started), saved
    assert not app_errors(console), app_errors(console)
    assert not errors, errors
    ctx.close()
    # новая задача: время начала записано в sessionStorage
    mock = Mock(variants=READY)
    ctx, page, errors, console = open_page(browser, mock, clock=True)
    start_job(page, "ru")
    saved = page.evaluate("Number(sessionStorage.getItem('zapusk.jobStartedAt:job-1'))")
    now = page.evaluate("Date.now()")
    assert 0 <= now - saved < 30000, (now, saved)
    assert polls_in(mock, page, 6000) >= 2
    ctx.close()
    print("resume OK: время начала задачи из sessionStorage")


def scenario_reload(browser):
    GEN = {"active_job_id": "job-1", "active_draft_revision": 1, "launched_draft_revision": 1, "pending": False}
    job_li = re.compile("CAD-задача|CAD job|CAD 任务")
    # создана 2 мин назад: частый опрос, по завершении — карточка CAD v1
    mock = Mock(variants=READY)
    mock.generation, mock.job_created = GEN, datetime.now(timezone.utc) - timedelta(minutes=2)
    ctx, page, errors, console = open_page(browser, mock, clock=True)
    job = page.get_by_role("listitem", name=job_li)
    expect(job).to_be_visible(timeout=20000)
    page.wait_for_timeout(1500)
    assert polls_in(mock, page, 6000) >= 2
    expect(job.locator("[data-job-slow]")).to_have_count(0)
    saved = page.evaluate("Number(sessionStorage.getItem('zapusk.jobStartedAt:job-1'))")
    now = page.evaluate("Date.now()")
    assert 110_000 <= now - saved <= 150_000, ("отсчёт от created_at", now - saved)
    shot(page, job, "t225-reload-running-ru-1440-light")
    mock.cad = cad_state(ENGINE, datetime.now(timezone.utc))
    mock.job_done = True
    mock.generation = None
    expect(page.locator("li[data-cad-version='1'] section").first).to_be_visible(timeout=15000)
    expect(job).to_have_count(0)
    assert not app_errors(console), app_errors(console)
    assert not errors, errors
    ctx.close()
    # создана 13 мин назад, в sessionStorage пусто: сразу редкий опрос с плашкой
    mock = Mock(variants=READY)
    mock.generation, mock.job_created = GEN, datetime.now(timezone.utc) - timedelta(minutes=13)
    ctx, page, errors, console = open_page(browser, mock, clock=True)
    job = page.get_by_role("listitem", name=job_li)
    expect(job.locator("[data-job-slow]")).to_be_visible(timeout=20000)
    page.wait_for_timeout(1000)
    assert polls_in(mock, page, 8000) <= 1
    shot(page, job, "t225-reload-slow-ru-1440-light")
    assert not app_errors(console), app_errors(console)
    assert not errors, errors
    ctx.close()
    # запись в sessionStorage (следили с минуты назад) важнее created_at
    mock = Mock(variants=READY)
    mock.generation, mock.job_created = GEN, datetime.now(timezone.utc) - timedelta(minutes=13)
    started = int((datetime.now(timezone.utc) - timedelta(minutes=1)).timestamp() * 1000)
    ctx, page, errors, console = open_page(browser, mock, clock=True, session={"zapusk.jobStartedAt:job-1": str(started)})
    job = page.get_by_role("listitem", name=job_li)
    expect(job).to_be_visible(timeout=20000)
    page.wait_for_timeout(1500)
    assert polls_in(mock, page, 6000) >= 2
    expect(job.locator("[data-job-slow]")).to_have_count(0)
    assert not errors, errors
    ctx.close()
    print("reload OK: задача подхвачена после перезагрузки")


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
    scenario_nozzle(browser)
    scenario_e404(browser)
    if not BEFORE:
        scenario_late(browser)
        scenario_resume(browser)
        scenario_reload(browser)
    browser.close()
    print("ALL OK" if not BEFORE else "BEFORE done")
