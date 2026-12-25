"""T218: опрос …/variants и статуса долгой CAD-задачи (smoke d41).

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
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import TimeoutError as PlaywrightTimeout, expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock, USER  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
BEFORE = os.environ.get("BEFORE") == "1"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
STL = Path(__file__).parent / "fixtures" / "test_chamber.stl"
CONV = "c-chamber"

ENGINE = {"product_id": "engine_assembly", "thrust_N": 5000, "Pc_MPa": 3, "fuel": "kerosene", "oxidizer": "lox", "material": "CuCrZr"}
NOZZLE = {"product_id": "nozzle", "throat_diameter": 20}
FILES = {"stl": "v1.stl", "step": "v1.step", "preview_mesh": "v1.mesh", "model_params": None}
VARIANT = {"build_time_ms": 4200, "stl_size_bytes": 3_460_000, "watertight": True, "triangles": 68_400, "volume_mm3": 412_300, "surface_area_mm2": 98_200,
           "bbox_mm": {"x": 96, "y": 96, "z": 214.5}, "voxel_mm": None, "error_code": None, "error_message": None, "expires_at": None, "status": "ready"}
READY = {"enabled": True, "selected_variant_id": None, "selected_version": None, "diff": None, "items": [
    {**VARIANT, "id": "cad-1", "engine": "cadquery", "files": {"stl": "cq.stl", "preview_mesh": "cq.mesh", "step": "cq.step"}},
    {**VARIANT, "id": "pg-1", "engine": "picogk", "voxel_mm": 0.2, "files": {"stl": "pg.stl", "preview_mesh": "pg.mesh", "step": None}}]}
CAPS = {"products": [{"id": "engine_assembly", "label": "ЖРД в сборе", "result_kind": "cad", "supports_fem": False, "input_policy": "required_fields", "fields": [
    {"key": "thrust_N", "label": "Тяга", "type": "number", "required": True, "unit": "Н", "minimum": 1}]}]}
DRAFT = {"params": {"product_id": "engine_assembly", "engine_conditions": {"thrust_N": 5000}}, "revision": 1, "product_id": "engine_assembly",
         "ready_to_generate": False, "missing_inputs": [], "confirmed_fields": ["thrust_N"], "summary": [], "confirm_card": None}
SLOW = {"ru": "Генерация идёт дольше обычного", "en": "Generation is taking longer than usual", "zh": "生成时间比平时长"}
CHECK = {"ru": "Проверить результат", "en": "Check result", "zh": "检查结果"}
RETRY = {"ru": "Повторить чтение CAD-задачи", "en": "Reload CAD job", "zh": "重新读取 CAD 任务"}
SEND = {"ru": "Опишите нужную вам деталь", "en": "Describe the part you need", "zh": "描述您需要的零件"}


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def cad_state(params, created):
    return {"id": "cad-1", "conversation_id": CONV, "message_id": None, "version": 1, "base_version": None, "params": params, "physics": None,
            "generation_report": {"requested_params": params, "applied_params": params}, "files": FILES, "formats": ["stl", "step"],
            "source": "kernel", "created_at": iso(created)}


class Mock(SiteMock):
    """cad — версия в диалоге (None — пусто); variants — ответ …/variants (None — 404 compare_not_found); job_done — задача завершилась."""

    def __init__(self, cad=None, variants=None):
        super().__init__(stl_path=str(STL))
        self.cad = cad
        self.variants = variants
        self.variant_polls = 0
        self.job_polls = []
        self.job_done = False
        # T225: идущая задача в dialog_state диалога (после перезагрузки) и когда она создана
        self.generation = None
        self.job_created = None
        # диалог уже начат (продукт выбран — ЖРД в сборе), поле ввода доступно
        self.messages = [{"id": "m-0", "conversation_id": CONV, "role": "user", "content": "ЖРД в сборе: тяга 5 кН", "cad_state_id": None,
                          "has_model_params": False, "created_at": iso(datetime.now(timezone.utc) - timedelta(minutes=1))}]

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        items = [self.cad] if self.cad else []
        if path == f"/conversations/{CONV}/cad":
            return self.ok(route, {"items": items, "current_version": 1 if items else 0})
        if path == f"/conversations/{CONV}" and req.method == "GET":
            return self.ok(route, {"id": CONV, "user_id": USER["id"], "title": "ЖРД в сборе", "current_version": 1 if items else 0, "message_count": len(self.messages),
                                   "created_at": iso(datetime.now(timezone.utc)), "updated_at": iso(datetime.now(timezone.utc)), "messages": self.messages,
                                   "current_cad": self.cad, **({"dialog_state": {"draft": DRAFT, "generation": self.generation}} if self.generation else {})})
        if path == "/capabilities":
            return self.ok(route, CAPS)
        if re.fullmatch(r"/conversations/[^/]+/fem", path):
            return self.ok(route, {"items": []})
        if path == f"/conversations/{CONV}/cad/1/variants" and req.method == "GET":
            self.variant_polls += 1
            return self.ok(route, self.variants) if self.variants else self.err(route, 404, "compare_not_found")
        if re.fullmatch(rf"/conversations/{CONV}/cad/1/variants/[^/]+/download", path):
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
        if path == "/jobs/job-1":
            self.job_polls.append(datetime.now(timezone.utc))
            now = iso(datetime.now(timezone.utc))
            created = iso(self.job_created) if self.job_created else now
            if self.job_done:
                return self.ok(route, {"id": "job-1", "conversation_id": CONV, "status": "done", "kind": "cad", "progress": {"step": 4, "total": 4, "label": "Готово"},
                                       "result": {"cad_state": self.cad, "notes": []}, "error": None, "created_at": now, "started_at": now, "finished_at": now})
            return self.ok(route, {"id": "job-1", "conversation_id": CONV, "status": "running", "kind": "cad", "progress": {"step": 2, "total": 4, "label": "Сборка PicoGK"},
                                   "result": None, "error": None, "created_at": created, "started_at": created, "finished_at": None})
        if path == f"/conversations/{CONV}/chat" and req.method == "POST":
            text = json.loads(req.post_data or "{}").get("text", "")
            now = datetime.now(timezone.utc)
            user = {"id": "m-1", "conversation_id": CONV, "role": "user", "content": text, "cad_state_id": None, "has_model_params": False, "created_at": iso(now)}
            answer = {"id": "m-2", "conversation_id": CONV, "role": "assistant", "content": "Запускаю расчёт сборки.", "cad_state_id": None, "has_model_params": False,
                      "created_at": iso(now + timedelta(milliseconds=1))}
            self.messages = self.messages[:1] + [user, answer]
            return self.ok(route, {"conversation_id": CONV, "request_id": "r", "user_message": user, "assistant_message": answer, "action": "generation_started",
                                   "knowledge_status": "not_requested", "draft": DRAFT,
                                   "generation": {"active_job_id": "job-1", "active_draft_revision": 1, "launched_draft_revision": 1}})
        return super().handle(route)


def open_page(browser, mock, lang="ru", theme="light", viewport=None, clock=False, session=None):
    viewport = viewport or {"width": 1440, "height": 900}
    ctx = browser.new_context(viewport=viewport, color_scheme=theme, device_scale_factor=2 if viewport["width"] < 600 else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
                        + "".join(f"sessionStorage.setItem({json.dumps(k)},{json.dumps(v)});" for k, v in (session or {}).items()))
    page = ctx.new_page()
    errors, console = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console.append((m.type, m.text)))
    if clock:
        page.clock.install()
    mock.install(page)
    page.goto(BASE + f"/lab?conversation={CONV}")
    return ctx, page, errors, console


def app_errors(console):
    # «Failed to load resource … 404» пишет сам браузер на каждый ответ 404 — считаем отдельно
    return [text for kind, text in console if kind == "error" and not text.startswith("Failed to load resource")]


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
    per_min = []
    for _ in range(12):
        n = mock.variant_polls
        page.clock.fast_forward("01:00")
        page.wait_for_timeout(1200)
        per_min.append(mock.variant_polls - n)
    print("e404: запросов за 28 с", first, "за следующие 15 с", quiet - first, "по минутам", per_min)
    if not BEFORE:
        assert first == 3, first
        assert quiet == first, (first, quiet)
        assert all(x <= 1 for x in per_min), per_min
        assert sum(per_min[:8]) >= 7, per_min  # проверки идут, пока карточке меньше 10 мин
        assert sum(per_min[10:]) == 0, per_min  # после 10 мин — тишина
        expect(card.get_by_role("button", name=re.compile("Просмотр 3D модели"))).to_be_visible()
        expect(card.locator("[data-cad-compare]")).to_have_count(0)
        assert not app_errors(console), app_errors(console)
        assert not errors, errors
    ctx.close()


def is_variants(r):
    return r.request.method == "GET" and urlparse(r.url).path.endswith(f"/conversations/{CONV}/cad/1/variants")


def rare_check(page, tries=3):
    """Минута часов страницы до редкой проверки …/variants и её ответ (T224).

    Таймер редкой проверки (60 с) приложение ставит от ответа на прошлый запрос (T234). Если ответ ещё в пути или не
    разобран, fast_forward сработавших таймеров не находит, а таймер, поставленный после, сработает только через минуту
    реального времени. Поэтому ждём ответ, а не фиксированную паузу, и если запроса не было — сдвигаем часы ещё раз.
    """
    for _ in range(tries):
        try:
            with page.expect_response(is_variants, timeout=3000):
                page.clock.fast_forward("01:00")
            return
        except PlaywrightTimeout:
            continue
    raise AssertionError(f"нет редкой проверки …/variants за {tries} мин часов страницы")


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
    rare_check(page)  # 404: PicoGK ещё не записан
    expect(card.locator("[data-cad-compare]")).to_have_count(0)
    mock.variants = READY  # PicoGK записан на 3-й минуте
    rare_check(page)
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


def start_job(page, lang):
    box = page.get_by_placeholder(SEND[lang])
    expect(box).to_be_visible(timeout=20000)
    box.fill("Сгенерируй модель")
    box.press("Enter")
    job = page.get_by_role("listitem", name=re.compile("CAD-задача|CAD job|CAD 任务"))
    expect(job).to_be_visible(timeout=15000)
    return job


def polls_in(mock, page, ms):
    before = len(mock.job_polls)
    page.wait_for_timeout(ms)
    return len(mock.job_polls) - before


def shot(page, el, name):
    el.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    el.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")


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
    scenario_nozzle(browser)
    scenario_e404(browser)
    scenario_longjob(browser, "ru", "light", {"width": 1440, "height": 900})
    scenario_longjob(browser, "ru", "dark", {"width": 1440, "height": 900}, full=False)
    scenario_longjob(browser, "ru", "dark", {"width": 390, "height": 844}, full=False)
    if not BEFORE:
        scenario_longjob(browser, "en", "light", {"width": 390, "height": 844}, full=False)
        scenario_longjob(browser, "zh", "light", {"width": 1440, "height": 900}, full=False)
        scenario_pause(browser)
        scenario_late(browser)
        scenario_resume(browser)
        scenario_reload(browser)
    browser.close()
    print("ALL OK" if not BEFORE else "BEFORE done")
