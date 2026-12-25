"""Общее для e2e T218/T224/T225 (опрос …/variants и долгой CAD-задачи): мок API, открытие /lab, помощники.

Сценарии — в site_t218_poll.py (nozzle, e404, late, resume, reload) и site_t218_longjob.py (longjob, pause):
один скрипт шёл в CI 223–227 с при лимите 240 с.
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


def is_variants(r):
    return r.request.method == "GET" and urlparse(r.url).path.endswith(f"/conversations/{CONV}/cad/1/variants")


def rare_check(page, mock, tries=3):
    """Минута часов страницы до редкой проверки …/variants и её ответ (T224).

    Таймер редкой проверки (60 с) приложение ставит от ответа на прошлый запрос (T234). Если ответ ещё в пути или не
    разобран, fast_forward сработавших таймеров не находит, а таймер, поставленный после, сработает только через минуту
    реального времени. Поэтому ждём ответ, а не фиксированную паузу, и если запроса не было — сдвигаем часы ещё раз.
    Ждём ответ на новый запрос (номер > числа запросов на входе), а не ответ на запрос, ещё бывший в пути.
    """
    n = mock.variant_polls
    for _ in range(tries):
        try:
            with page.expect_response(lambda r: is_variants(r) and mock.variant_polls > n, timeout=3000):
                page.clock.fast_forward("01:00")
            return
        except PlaywrightTimeout:
            continue
    raise AssertionError(f"нет редкой проверки …/variants за {tries} мин часов страницы")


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


def variants_minute(page, mock, settle_ms=1000, wait_ms=8000):
    """T224: минута часов страницы при редкой проверке — сколько запросов …/variants она дала.

    Ждём ответ (до wait_ms), а не фиксированную паузу: таймер следующей проверки (60 с) приложение ставит от ответа
    (T234), и следующий сдвиг часов до разбора ответа таймера бы не нашёл. После ответа — settle_ms на разбор ответа
    и на случай второго (лишнего) запроса в ту же минуту. Нет запроса за wait_ms — минута без проверки
    (wait_ms с запасом: при проверке 8 из 8 медленный ответ в CI не должен дать ложный 0).
    """
    n = mock.variant_polls
    try:
        with page.expect_response(is_variants, timeout=wait_ms):
            page.clock.fast_forward("01:00")
    except PlaywrightTimeout:
        return mock.variant_polls - n
    page.wait_for_timeout(settle_ms)
    return mock.variant_polls - n
