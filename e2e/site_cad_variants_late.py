"""T208: вариант PicoGK появился позже — карточка CAD сама показывает сравнение ядер, без перезагрузки.

    BASE=http://localhost:4173 python3 e2e/site_cad_variants_late.py [OUT_DIR]
    BEFORE=1 … — только скриншоты (сборка до T208, проверок нет)

Диалог c-chamber, CAD v1 без поля compare (как в событии сразу после построения). Сценарии:
  late     — свежая карточка (created_at 40 с назад по часам сервера): …/variants сначала PicoGK pending, потом building,
             потом ready — плашка «PicoGK строится…», затем «Модель построена двумя ядрами», опрос останавливается;
  late404  — первые два ответа 404 compare_not_found (вариант ещё не записан): опрос продолжается реже и находит сравнение;
             ожидания — по счётчику запросов мока (T234), а не по фиксированным интервалам;
  old      — версия 3 ч назад: к …/variants запросов нет;
  systems  — свежая версия сборки с системами (params.cad_generation_mode=systems, d47): к …/variants запросов нет;
  skew     — по часам браузера карточка свежая, а сервер (заголовок Date) на 10 мин впереди: опроса нет;
  timeout  — до конца 6 мин осталось 8 с, PicoGK всё строится: опрос останавливается, плашка просит обновить страницу позже.
Скриншоты: 1440 светлая и тёмная, телефон 390 тёмная — «строится» и «готово»; плашка на ru/en/zh.
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock, USER  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
BEFORE = os.environ.get("BEFORE") == "1"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
STL = Path(__file__).parent / "fixtures" / "test_chamber.stl"

PARAMS = {"product_id": "engine_assembly", "thrust_N": 5000, "Pc_MPa": 3, "fuel": "kerosene", "oxidizer": "lox", "material": "CuCrZr"}
FILES = {"stl": "v1.stl", "step": "v1.step", "preview_mesh": "v1.mesh", "model_params": None}
CQ = {"id": "cad-1", "engine": "cadquery", "status": "ready", "build_time_ms": 4200, "stl_size_bytes": 3_460_000, "watertight": True, "triangles": 68_400,
      "volume_mm3": 412_300, "surface_area_mm2": 98_200, "bbox_mm": {"x": 96, "y": 96, "z": 214.5}, "voxel_mm": None, "error_code": None, "error_message": None,
      "files": {"stl": "cq.stl", "preview_mesh": "cq.mesh", "step": "cq.step"}, "expires_at": None}
PG_PENDING = {"id": "pg-1", "engine": "picogk", "status": "pending", "build_time_ms": None, "stl_size_bytes": None, "watertight": None, "triangles": None,
              "volume_mm3": None, "surface_area_mm2": None, "bbox_mm": None, "voxel_mm": 0.2, "error_code": None, "error_message": None,
              "files": {"stl": None, "preview_mesh": None, "step": None}, "expires_at": None}
PG_BUILDING = {**PG_PENDING, "status": "building"}
PG_READY = {**PG_PENDING, "status": "ready", "build_time_ms": 186_000, "stl_size_bytes": 186_400_000, "watertight": True, "triangles": 3_900_000,
            "volume_mm3": 418_900, "surface_area_mm2": 99_100, "bbox_mm": {"x": 96.4, "y": 96.4, "z": 214.5},
            "files": {"stl": "pg.stl", "preview_mesh": "pg.mesh", "step": None}, "expires_at": None}
DIFF = {"volume_delta_pct": 1.6, "bbox_delta_mm": {"x": 0.4, "y": 0.4, "z": 0.0}, "hausdorff_mm": 0.41, "hausdorff_p95_mm": 0.18, "samples": 20000}
BUILDING_TEXT = {"ru": "Модель строится двумя ядрами: CadQuery готов, PicoGK — в процессе.",
                 "en": "The model is being built by two kernels: CadQuery is ready, PicoGK is in progress.", "zh": "模型正由两个内核构建：CadQuery 已完成，PicoGK 进行中。"}
PLAQUE = {"ru": "PicoGK строится…", "en": "PicoGK is being built…", "zh": "PicoGK 正在构建…"}
STALE = {"ru": "Обновите страницу позже", "en": "Reload the page later", "zh": "请稍后刷新页面"}


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


class Mock(SiteMock):
    """created_age — возраст версии по часам сервера; skew — насколько часы сервера впереди браузера; steps — ответы …/variants по очереди."""

    def __init__(self, created_age, steps, skew=timedelta(0), params=PARAMS):
        super().__init__(stl_path=str(STL))
        self.skew = skew
        self.steps = steps
        self.polls = 0
        self.poll_times = []
        created = datetime.now(timezone.utc) - created_age  # по часам браузера; сервер может быть впереди на skew
        self.cad = {"id": "cad-1", "conversation_id": "c-chamber", "message_id": None, "version": 1, "base_version": None, "params": params, "physics": None,
                    "generation_report": {"requested_params": params, "applied_params": params}, "files": FILES, "formats": ["stl", "step"],
                    "source": "kernel", "created_at": iso(created)}

    def server_date(self):
        return format_datetime(datetime.now(timezone.utc) + self.skew, usegmt=True)

    def headers(self):
        # API в сборке — другой origin (zapusk.io/api): без Expose-Headers браузер не отдаёт Date скрипту
        return {"Date": self.server_date(), "Access-Control-Expose-Headers": "Date"}

    def ok(self, route, data, status=200):
        if data is None:
            return route.fulfill(status=204, body="", headers=self.headers())
        return route.fulfill(status=status, content_type="application/json", body=json.dumps(data, ensure_ascii=False), headers=self.headers())

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        if path == "/conversations/c-chamber/cad":
            return self.ok(route, {"items": [self.cad], "current_version": 1})
        if path == "/conversations/c-chamber":
            return self.ok(route, {"id": "c-chamber", "user_id": USER["id"], "title": "ЖРД в сборе", "current_version": 1, "message_count": 0,
                                   "created_at": self.cad["created_at"], "updated_at": self.cad["created_at"], "messages": [], "current_cad": self.cad})
        if path == "/conversations/c-chamber/cad/1/variants" and req.method == "GET":
            self.polls += 1
            self.poll_times.append(datetime.now(timezone.utc))
            step = self.steps[min(self.polls, len(self.steps)) - 1]
            if step is None:
                return self.err(route, 404, "compare_not_found")
            items, diff = step
            return self.ok(route, {"enabled": True, "selected_variant_id": None, "selected_version": None, "items": [CQ, items], "diff": diff})
        if re.fullmatch(r"/conversations/c-chamber/cad/1/variants/[^/]+/download", path) or re.fullmatch(r"/conversations/c-chamber/cad/\d+/preview-mesh", path):
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
        return super().handle(route)


LATE = [(PG_PENDING, None), (PG_BUILDING, None), (PG_READY, DIFF)]
LATE_404 = [None, None, (PG_BUILDING, None), (PG_READY, DIFF)]


def open_page(browser, lang, theme, viewport, mock):
    ctx = browser.new_context(viewport=viewport, color_scheme=theme, device_scale_factor=2 if viewport["width"] < 600 else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    card = page.locator("li[data-cad-version='1'] section").first
    expect(card).to_be_visible(timeout=20000)
    page.evaluate("window.__noReload = 1")
    return ctx, page, card, errors


def wait_polls(page, mock, n, timeout_s=40):
    """Ждём n-й запрос …/variants по счётчику мока, а не по таймеру; при остановке опроса — понятная причина."""
    for _ in range(int(timeout_s * 5)):
        if mock.polls >= n:
            return
        page.wait_for_timeout(200)
    raise AssertionError(f"опрос …/variants остановился: запросов {mock.polls} из {n}, ответы {mock.steps[:mock.polls]}")


def shot(page, card, name):
    # Карточка выше экрана — на время снимка экран выше, чтобы поле ввода внизу не закрывало карточку
    size = page.viewport_size
    box = card.bounding_box()
    page.set_viewport_size({"width": size["width"], "height": max(size["height"], int(box["height"]) + 400)})
    card.scroll_into_view_if_needed()
    page.wait_for_timeout(600)
    card.screenshot(path=str(OUT / f"{name}.png"))
    page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def scenario_late(browser, lang, theme, viewport, steps=LATE, tag="late"):
    mock = Mock(timedelta(seconds=40), steps)
    ctx, page, card, errors = open_page(browser, lang, theme, viewport, mock)
    name = f"t208-{lang}-{viewport['width']}-{theme}"
    if BEFORE:
        # до T208: опрос не стартует, карточка остаётся с одним превью
        page.wait_for_timeout(16000)
        shot(page, card, f"before-{name}")
        print(tag, "before: опросов", mock.polls)
        ctx.close()
        return
    box = card.locator("[data-cad-compare]")
    plaque = box.locator("[data-variant-pending]")
    # плашка появляется с первым ответом «строится» (в late404 — третий запрос, после двух 404)
    wait_polls(page, mock, next(i for i, st in enumerate(steps) if st is not None) + 1)
    expect(plaque).to_be_visible(timeout=10000)
    expect(plaque).to_contain_text(PLAQUE[lang])
    expect(box).to_contain_text(BUILDING_TEXT[lang])
    expect(box.locator("[data-variant='picogk'][data-status]")).to_be_visible()
    if tag == "late":
        expect(card.get_by_role("button", name=re.compile("Выбрать этот вариант|Choose this variant|选择"))).to_have_count(2)
        expect(card.get_by_role("button", name=re.compile("Выбрать этот вариант|Choose this variant|选择")).nth(1)).to_be_disabled()
        if lang == "ru":
            expect(box).to_contain_text("Модель строится двумя ядрами: CadQuery готов, PicoGK — в процессе.")
            expect(box).not_to_contain_text("Модель построена двумя ядрами")
            # топливо и окислитель — словами, как в спецификации, а не кодами kerosene / lox
            expect(card.locator(":scope > dl")).to_contain_text("керосин")
            expect(card.locator(":scope > dl")).to_contain_text("жидкий кислород")
            assert not re.search(r"\bkerosene\b|\blox\b", card.locator(":scope > dl").inner_text()), card.locator(":scope > dl").inner_text()
        shot(page, card, f"after-{name}-building")
    # ответ «готово» — последний шаг мока: ждём сам запрос, затем отрисовку
    wait_polls(page, mock, len(steps))
    expect(box.locator("[data-variant='picogk'][data-status='ready']")).to_be_visible(timeout=10000)
    expect(plaque).to_have_count(0)
    if lang == "ru":
        expect(box).to_contain_text("Модель построена двумя ядрами")
    expect(box.locator("[data-compare-diff]")).to_be_visible()
    assert page.evaluate("window.__noReload") == 1, "страница перезагрузилась"
    if tag == "late":
        expect(box.locator("[data-variant='picogk'] img")).to_be_visible(timeout=30000)
        shot(page, card, f"after-{name}-ready")
    # готово — опрос остановлен
    polls = mock.polls
    page.wait_for_timeout(11000)
    assert mock.polls == polls, (polls, mock.polls)
    if tag == "late404":
        gaps = [(b - a).total_seconds() for a, b in zip(mock.poll_times, mock.poll_times[1:])]
        # после 404 — раз в 10 с (первый повтор уже запланирован на 5 с), сравнение нашлось — снова раз в 5 с
        assert len(gaps) == 3 and gaps[1] >= 8 and gaps[2] < 8, gaps
    assert not errors, errors
    ctx.close()
    print(lang, theme, viewport["width"], tag, "OK, опросов", mock.polls)


def scenario_no_poll(browser, created_age, skew, tag, params=PARAMS):
    mock = Mock(created_age, LATE, skew, params)
    ctx, page, card, errors = open_page(browser, "ru", "light", {"width": 1440, "height": 900}, mock)
    expect(card.get_by_role("button", name=re.compile("Просмотр 3D модели"))).to_be_visible()
    page.wait_for_timeout(8000)
    assert mock.polls == 0, (tag, mock.polls)
    expect(card.locator("[data-cad-compare]")).to_have_count(0)
    assert not errors, errors
    ctx.close()
    print(tag, "OK: опроса нет")


def scenario_timeout(browser, lang):
    mock = Mock(timedelta(minutes=5, seconds=52), [(PG_BUILDING, None)])
    ctx, page, card, errors = open_page(browser, lang, "light", {"width": 1440, "height": 900}, mock)
    plaque = card.locator("[data-variant-pending]")
    expect(plaque).to_be_visible(timeout=20000)
    expect(plaque).to_contain_text(STALE[lang], timeout=20000)
    page.wait_for_timeout(1500)  # запрос, ушедший в момент окончания срока, мог ещё не вернуться
    polls = mock.polls
    page.wait_for_timeout(11000)
    assert mock.polls == polls, (polls, mock.polls)
    assert not errors, errors
    ctx.close()
    print(lang, "timeout OK: опрос остановлен через 6 мин, опросов", polls)


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
    scenario_late(browser, "ru", "light", {"width": 1440, "height": 900})
    scenario_late(browser, "ru", "dark", {"width": 1440, "height": 900})
    scenario_late(browser, "ru", "dark", {"width": 390, "height": 844})
    if not BEFORE:
        scenario_late(browser, "en", "light", {"width": 390, "height": 844}, tag="late-en")
        scenario_late(browser, "zh", "light", {"width": 390, "height": 844}, LATE_404, tag="late404")
        scenario_no_poll(browser, timedelta(hours=3), timedelta(0), "old")
        scenario_no_poll(browser, timedelta(seconds=40), timedelta(minutes=10), "skew")
        scenario_no_poll(browser, timedelta(seconds=40), timedelta(0), "systems",
                         {**PARAMS, "cad_generation_mode": "systems"})
        scenario_timeout(browser, "ru")
        scenario_timeout(browser, "en")
    browser.close()
