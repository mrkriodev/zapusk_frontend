"""T175: две модели на карточке CAD — CadQuery и PicoGK рядом, выбор варианта, статус «строится», отказ PicoGK.

    BASE=http://localhost:4173 python3 e2e/site_cad_dual_compare.py [OUT_DIR]

Диалог c-chamber, CAD v1. Сценарии:
  off      — у версии нет compare: прежняя карточка, к …/variants запросов нет;
  compare  — PicoGK сначала строится (кнопка выбора у него недоступна), на втором опросе готов: превью обоих,
             время, размер STL, замкнутость, таблица отличий; «Просмотр 3D» PicoGK берёт preview_mesh, а не полный STL;
             «Выбрать этот вариант» у PicoGK → POST …/select, версия v2 с geometry.engine=picogk смотрится по preview-mesh;
  failed   — PicoGK не построен: только CadQuery, пометка с причиной словами, кнопок выбора нет.
Скриншоты: компьютер 1440 светлая, телефон 390 тёмная.
"""
import copy
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock, USER, ago  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
STL = Path(__file__).parent / "fixtures" / "test_chamber.stl"

PARAMS = {"product_id": "engine_assembly", "thrust_N": 5000, "Pc_MPa": 3, "fuel": "kerosene", "oxidizer": "lox", "material": "CuCrZr"}
FILES = {"stl": "v1.stl", "step": "v1.step", "preview_mesh": "v1.mesh", "model_params": None}
CQ = {"id": "cad-1", "engine": "cadquery", "status": "ready", "build_time_ms": 4200, "stl_size_bytes": 3_460_000, "watertight": True, "triangles": 68_400,
      "volume_mm3": 412_300, "surface_area_mm2": 98_200, "bbox_mm": {"x": 96, "y": 96, "z": 214.5}, "voxel_mm": None, "error_code": None, "error_message": None,
      "files": {"stl": "cq.stl", "preview_mesh": "cq.mesh", "step": "cq.step"}, "expires_at": None}
PG_BUILDING = {"id": "pg-1", "engine": "picogk", "status": "building", "build_time_ms": None, "stl_size_bytes": None, "watertight": None, "triangles": None,
               "volume_mm3": None, "surface_area_mm2": None, "bbox_mm": None, "voxel_mm": 0.2, "error_code": None, "error_message": None,
               "files": {"stl": None, "preview_mesh": None, "step": None}, "expires_at": None}
PG_READY = {**PG_BUILDING, "status": "ready", "build_time_ms": 38_600, "stl_size_bytes": 186_400_000, "watertight": True, "triangles": 3_900_000,
            "volume_mm3": 418_900, "surface_area_mm2": 99_100, "bbox_mm": {"x": 96.4, "y": 96.4, "z": 214.5},
            "files": {"stl": "pg.stl", "preview_mesh": "pg.mesh", "step": None}, "expires_at": ago(hours=-72)}
PG_FAILED = {**PG_BUILDING, "status": "failed", "error_code": "invalid_geometry",
             "error_message": "PicoGK: стенка 0,31 мм тоньше двух вокселей (0,4 мм) у критического сечения"}
DIFF = {"volume_delta_pct": 1.6, "bbox_delta_mm": {"x": 0.4, "y": 0.4, "z": 0.0}, "hausdorff_mm": 0.41, "hausdorff_p95_mm": 0.18, "samples": 20000}


def cad(version=1, compare=None, files=FILES, report_extra=None):
    report = {"requested_params": PARAMS, "applied_params": PARAMS, **(report_extra or {})}
    c = {"id": f"cad-{version}", "conversation_id": "c-chamber", "message_id": None, "version": version, "base_version": None if version == 1 else 1,
         "params": PARAMS, "physics": None, "generation_report": report, "files": files, "formats": ["stl", "step"] if files.get("step") else ["stl"],
         "source": "kernel", "created_at": ago(hours=3 - version * 0.1)}
    if compare is not None:
        c["compare"] = compare
    return c


class Mock(SiteMock):
    def __init__(self, scenario):
        super().__init__(stl_path=str(STL))
        self.scenario = scenario
        self.polls = 0
        pg = {"off": None, "compare": PG_BUILDING, "failed": PG_FAILED}[scenario]
        self.compare = None if pg is None else {"enabled": True, "selected_variant_id": None, "items": [CQ, pg], "diff": None}
        self.versions = [cad(1, copy.deepcopy(self.compare))]

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = parse_qs(url.query)
        if path.startswith("/conversations/c-chamber/"):
            self.log.append((req.method, path + ("?" + url.query if url.query else ""), {}, True))
        if path == "/conversations/c-chamber/cad":
            return self.ok(route, {"items": self.versions, "current_version": self.versions[-1]["version"]})
        if path == "/conversations/c-chamber":
            return self.ok(route, {"id": "c-chamber", "user_id": USER["id"], "title": "ЖРД в сборе", "current_version": self.versions[-1]["version"], "message_count": 0,
                                   "created_at": ago(days=1), "updated_at": ago(hours=3), "messages": [], "current_cad": self.versions[-1]})
        if path == "/conversations/c-chamber/cad/1/variants" and req.method == "GET":
            if self.compare is None:
                return self.err(route, 404, "compare_not_found")
            self.polls += 1
            if self.scenario == "compare" and self.polls >= 2 and self.compare["items"][1]["status"] == "building":
                self.compare["items"][1] = PG_READY
                self.compare["diff"] = DIFF
            return self.ok(route, self.compare)
        m = re.fullmatch(r"/conversations/c-chamber/cad/1/variants/([^/]+)/download", path)
        if m:
            fmt = (q.get("format") or [""])[0]
            if m.group(1) == "pg-1" and fmt == "stl":
                return self.err(route, 500, "too_big_for_test")  # полный STL PicoGK во вьюер не грузим
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
        m = re.fullmatch(r"/conversations/c-chamber/cad/1/variants/([^/]+)/select", path)
        if m and req.method == "POST":
            if self.compare["selected_variant_id"]:
                return self.err(route, 409, "already_selected")
            vid = m.group(1)
            # как в zapusk #154: у выбранного PicoGK files.preview_mesh остаётся (download берёт сетку из кэша v+1)
            self.compare["selected_variant_id"] = vid
            self.compare["selected_version"] = 2 if vid == "pg-1" else 1
            if vid == "pg-1":
                v2 = cad(2, None, {"stl": "v2.stl", "step": None, "preview_mesh": "v2.mesh", "model_params": None},
                         {"geometry": {"engine": "picogk", "from_version": 1, "voxel_mm": 0.2}})
                self.versions.append(v2)
                self.versions[0]["compare"] = copy.deepcopy(self.compare)
                return self.ok(route, {"cad": v2, "version": 2, "selected_variant_id": vid})
            self.compare["items"][1] = {**self.compare["items"][1], "status": "expired", "files": {"stl": None, "preview_mesh": None, "step": None}}
            self.versions[0]["compare"] = copy.deepcopy(self.compare)
            return self.ok(route, {"cad": self.versions[0], "version": 1, "selected_variant_id": vid})
        m = re.fullmatch(r"/conversations/c-chamber/cad/(\d+)/preview-mesh", path)
        if m:
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
        return super().handle(route)

    def paths(self, prefix):
        return [p for (_m, p, _b, _a) in self.log if p.startswith(prefix)]


def open_page(browser, lang, theme, viewport, scenario):
    ctx = browser.new_context(viewport=viewport, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock = Mock(scenario)
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    return ctx, page, mock, errors


def card_of(page, version=1):
    return page.locator(f"li[data-cad-version='{version}'] section").first


def shot(page, locator, name, phone=False):
    """Компьютер — снимок карточки; телефон — экран с началом сравнения и экран с таблицей отличий (карточка выше экрана)."""
    if not phone:
        locator.scroll_into_view_if_needed()
        page.wait_for_timeout(500)
        locator.screenshot(path=str(OUT / f"{name}.png"))
        print("saved", OUT / f"{name}.png")
        return
    box = locator.locator("[data-cad-compare]")
    box.evaluate("e => e.scrollIntoView({block: 'start'})")
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")
    tail = box.locator("[data-compare-diff]")
    if tail.count():
        tail.evaluate("e => e.scrollIntoView({block: 'center'})")
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / f"{name}-diff.png"))
        print("saved", OUT / f"{name}-diff.png")


def scenario_off(browser):
    ctx, page, mock, errors = open_page(browser, "ru", "light", {"width": 1440, "height": 900}, "off")
    card = card_of(page)
    expect(card).to_be_visible(timeout=20000)
    expect(card.get_by_role("button", name=re.compile("Просмотр 3D модели"))).to_be_visible()
    page.wait_for_timeout(1500)
    assert card.locator("[data-cad-compare]").count() == 0
    assert not mock.paths("/conversations/c-chamber/cad/1/variants"), mock.paths("/conversations/c-chamber/cad/1/variants")
    assert not errors, errors
    ctx.close()
    print("off: прежняя карточка, запросов вариантов нет")


def scenario_compare(browser, lang, theme, viewport, tag, select=True):
    ru = lang == "ru"
    ctx, page, mock, errors = open_page(browser, lang, theme, viewport, "compare")
    card = card_of(page)
    box = card.locator("[data-cad-compare]")
    expect(box).to_be_visible(timeout=20000)
    cq, pg = box.locator("[data-variant='cadquery']"), box.locator("[data-variant='picogk']")
    choose = re.compile("Выбрать этот вариант" if ru else "Choose this variant")
    # PicoGK строится: статус, кнопка выбора у него недоступна, у CadQuery доступна
    expect(pg).to_have_attribute("data-status", "building")
    expect(pg).to_contain_text("Строится" if ru else "Building")
    expect(pg.get_by_role("button", name=choose)).to_be_disabled()
    expect(cq.get_by_role("button", name=choose)).to_be_enabled()
    assert card.get_by_role("button", name=re.compile("CAD v1")).count() == 1  # только превью CadQuery, без старого
    if tag == "desktop":
        shot(page, card, f"t175-building-{lang}-1440-{theme}")
    # второй опрос — PicoGK готов
    expect(pg).to_have_attribute("data-status", "ready", timeout=15000)
    # миниатюры строятся при появлении на экране (IntersectionObserver) — на телефоне докручиваем до каждой
    cq.scroll_into_view_if_needed()
    expect(cq.locator("img")).to_be_visible(timeout=30000)
    pg.scroll_into_view_if_needed()
    expect(pg.locator("img")).to_be_visible(timeout=30000)
    text = box.inner_text()
    print(lang, tag, "compare:", text.replace("\n", " | ")[:400])
    if ru:
        for s in ("CadQuery", "PicoGK", "воксель 0,2 мм", "Время построения", "4,2 с", "39 с", "Размер STL", "3,3 МБ", "177,8 МБ", "Замкнутая сетка",
                  "Отличия по геометрии", "412,3 см³", "418,9 см³", "+1,6 %", "+0,9 %", "×57", "до 0,4 мм", "Наибольшее расхождение поверхностей: 0,41 мм", "до 0,18 мм"):
            assert s in text, (s, text)
    else:
        for s in ("Build time", "STL size", "Watertight", "Geometry differences", "Difference", "Largest surface deviation: 0.41 mm"):
            assert s in text, (s, text)
        assert not re.search(r"[А-Яа-яЁё]", text), text
    assert box.locator("[data-compare-diff] tbody tr").count() == 4
    # превью PicoGK — облегчённая сетка, полный STL не запрашивается
    pg_files = mock.paths("/conversations/c-chamber/cad/1/variants/pg-1/download")
    assert pg_files and all("format=preview_mesh" in p for p in pg_files), pg_files
    if tag == "desktop":
        shot(page, card, f"t175-compare-{lang}-1440-{theme}")
    else:
        shot(page, card, f"t175-compare-{lang}-390-{theme}", phone=True)
    # «Просмотр 3D» PicoGK
    pg.get_by_role("button", name=re.compile("Просмотр 3D|3D view")).click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible(timeout=10000)
    expect(dialog).to_contain_text("PicoGK")
    expect(dialog.locator("canvas")).to_be_visible(timeout=20000)
    assert "Сравнение версий" not in dialog.inner_text() and "Compare versions" not in dialog.inner_text()  # инструменты версии к варианту не относятся
    page.wait_for_timeout(800)
    if tag == "desktop":
        page.screenshot(path=str(OUT / f"t175-viewer-picogk-{lang}-1440-{theme}.png"))
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0, timeout=5000)
    assert all("format=preview_mesh" in p for p in mock.paths("/conversations/c-chamber/cad/1/variants/pg-1/download"))
    if select:
        pg.get_by_role("button", name=choose).click()
        expect(pg).to_contain_text("Выбран" if ru else "Chosen", timeout=10000)
        expect(box).to_contain_text("создана версия v2" if ru else "version v2 was created")
        expect(box.get_by_role("button", name=choose)).to_have_count(0)
        posts = [p for (m, p, _b, _a) in mock.log if m == "POST" and p.endswith("/select")]
        assert posts == ["/conversations/c-chamber/cad/1/variants/pg-1/select"], posts
        # новая версия v2 из PicoGK: просмотр по облегчённой сетке, не полный STL
        v2 = card_of(page, 2)
        expect(v2).to_be_visible(timeout=15000)
        v2.get_by_role("button", name=re.compile("Просмотр 3D модели|3D view")).first.scroll_into_view_if_needed()
        page.wait_for_timeout(2500)
        full = [p for (m, p, _b, _a) in mock.log if p.startswith("/conversations/c-chamber/cad/2/download")]
        mesh = [p for (m, p, _b, _a) in mock.log if p.startswith("/conversations/c-chamber/cad/2/preview-mesh")]
        assert not full and mesh, (full, mesh)
        if tag == "desktop":
            shot(page, card, f"t175-selected-{lang}-1440-{theme}")
        # после перезагрузки «создана версия v2» — из compare.selected_version; у выбранного PicoGK на v1 превью на месте
        page.reload()
        box = card_of(page).locator("[data-cad-compare]")
        expect(box).to_contain_text("создана версия v2" if ru else "version v2 was created", timeout=20000)
        pg = box.locator("[data-variant='picogk']")
        pg.scroll_into_view_if_needed()
        expect(pg.locator("img")).to_be_visible(timeout=30000)
        assert "Сетка для просмотра недоступна" not in box.inner_text()
        assert not [p for (_m, p, _b, _a) in mock.log if "/variants/pg-1/download" in p and "format=stl" in p]
    assert not errors, errors
    ctx.close()
    print(lang, tag, "compare OK")


def scenario_failed(browser, lang, theme, viewport, tag):
    ru = lang == "ru"
    ctx, page, mock, errors = open_page(browser, lang, theme, viewport, "failed")
    card = card_of(page)
    box = card.locator("[data-cad-compare]")
    expect(box).to_be_visible(timeout=20000)
    expect(box.locator("[data-variant]")).to_have_count(1)
    expect(box.locator("[data-variant='cadquery']")).to_be_visible()
    note = box.locator("[data-variant-failed='picogk']")
    expect(note).to_be_visible()
    t = note.inner_text()
    if ru:
        assert "Вариант PicoGK не построен." in t and "не получилось построить корректную геометрию" in t and "Показана модель CadQuery." in t, t
    else:
        assert "The PicoGK variant was not built." in t and "Showing the CadQuery model." in t, t
    assert "invalid_geometry" not in box.inner_text()
    expect(box.get_by_role("button", name=re.compile("Выбрать этот вариант|Choose this variant"))).to_have_count(0)
    note.locator("summary").click()
    expect(note).to_contain_text("тоньше двух вокселей")
    expect(box.locator("[data-variant='cadquery'] img")).to_be_visible(timeout=20000)
    shot(page, card, f"t175-failed-{lang}-{viewport['width']}-{theme}", phone=viewport["width"] < 600)
    # варианты опрашиваются только пока что-то строится
    assert not mock.paths("/conversations/c-chamber/cad/1/variants?") and mock.polls == 0, mock.polls
    assert not errors, errors
    ctx.close()
    print(lang, tag, "failed OK")


class ProfileMock(SiteMock):
    """«Мои объекты»: текущая версия c-chamber (v3) — из PicoGK, без STEP; GET /listings/draft и POST /listings → 409 step_required (zapusk #154)."""
    draft_step_required = True
    mesh_broken: dict = {}  # conversation_id → "500" | "abort"

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        m = re.fullmatch(r"/conversations/([^/]+)/cad/\d+/preview-mesh", path)
        if m and m.group(1) in self.mesh_broken:
            self.log.append((req.method, path, {}, True))
            if self.mesh_broken[m.group(1)] == "abort":
                return route.abort("connectionreset")
            return route.fulfill(status=500, body="Internal Server Error", headers={"Content-Type": "text/plain"})
        if path == "/listings/draft" and req.method == "GET" and self.draft_step_required:
            self.log.append((req.method, path, {}, True))
            return self.err(route, 409, "step_required", "У версии нет STEP")
        if path == "/listings" and req.method == "POST":
            self.log.append((req.method, path, {}, True))
            return self.err(route, 409, "step_required", "У версии нет STEP")
        return super().handle(route)


def scenario_profile(browser, lang, theme, viewport, draft_409=True):
    ru = lang == "ru"
    ctx = browser.new_context(viewport=viewport, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock = ProfileMock(stl_path=str(STL))
    mock.draft_step_required = draft_409
    mock.listings = [l for l in mock.listings if l["conversation_id"] != "c-chamber"]
    mock.install(page)
    page.goto(BASE + "/profile")
    btn = page.get_by_role("button", name=re.compile("Разместить «Камера сгорания ЖРД 2 кН»" if ru else "Камера сгорания ЖРД 2 кН"))
    expect(btn.first).to_be_visible(timeout=15000)
    expect(page.locator("img[alt='Камера сгорания ЖРД 2 кН']").first).to_be_visible(timeout=30000)
    page.wait_for_timeout(1500)
    full = [p for (_m, p, _b, _a) in mock.log if re.search(r"/cad/\d+/download", p)]
    mesh = [p for (_m, p, _b, _a) in mock.log if p.endswith("/preview-mesh")]
    assert not full and "/conversations/c-chamber/cad/3/preview-mesh" in mesh, (full, mesh)
    btn.first.click()
    dlg = page.get_by_role("dialog")
    msg = "Для этой версии нет STEP" if ru else "This version has no STEP"
    submit = dlg.get_by_role("button", name="Отправить на проверку" if ru else "Submit for review")
    if draft_409:
        # Сервер отвечает 409 уже на черновик: сообщение видно сразу при открытии, вверху окна, отправка недоступна
        banner = dlg.get_by_test_id("publish-step-required")
        expect(banner).to_be_visible(timeout=10000)
        expect(banner).to_contain_text(msg)
        assert [p for (m, p, _b, _a) in mock.log if p == "/listings/draft" and m == "GET"], "GET /listings/draft не ушёл"
        box, dbox = banner.bounding_box(), dlg.bounding_box()
        assert box and dbox and dbox["y"] <= box["y"] and box["y"] + box["height"] <= dbox["y"] + dbox["height"], (box, dbox)
        expect(submit).to_be_disabled()
        expect(dlg.get_by_text(re.compile(msg))).to_have_count(1)
        page.wait_for_timeout(600)
        page.screenshot(path=str(OUT / f"t175-step-required-{lang}-{viewport['width']}-{theme}.png"))
        print("saved", OUT / f"t175-step-required-{lang}-{viewport['width']}-{theme}.png")
        assert not [m for (m, p, _b, _a) in mock.log if p == "/listings" and m == "POST"], "POST /listings не должен уходить"
    else:
        # Черновик отдался, а POST /listings → 409 (версию подменили между открытием и отправкой)
        dlg.get_by_label("Описание" if ru else "Description", exact=True).fill("Камера сгорания с регенеративным охлаждением, кислород-керосин, 2,5 МПа.")
        submit.click()
        expect(dlg.get_by_text(re.compile(msg)).first).to_be_visible(timeout=10000)
        assert [m for (m, p, _b, _a) in mock.log if p == "/listings" and m == "POST"], "POST /listings не ушёл"
    assert not errors, errors
    ctx.close()
    print(lang, "profile OK: миниатюры по preview-mesh, step_required словами")


def scenario_thumb_unavailable(browser, lang, theme, viewport):
    """preview-mesh → 500 / обрыв сети: заглушка «Превью недоступно», полный STL не качается (фолбэк только на 404)."""
    ru = lang == "ru"
    ctx = browser.new_context(viewport=viewport, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock = ProfileMock(stl_path=str(STL))
    mock.mesh_broken = {"c-chamber": "500", "c-nozzle": "abort"}
    mock.install(page)
    page.goto(BASE + "/profile")
    label = "Превью недоступно" if ru else "Preview unavailable"
    stub = page.get_by_role("img", name=label)
    expect(stub.first).to_be_visible(timeout=30000)
    # На телефоне карточка сопла ниже экрана — миниатюра грузится, когда видна
    page.get_by_text("Сопло Лаваля 1:8").first.scroll_into_view_if_needed()
    expect(stub).to_have_count(2, timeout=15000)
    expect(page.locator("img[alt='Камера сгорания ЖРД 2 кН']")).to_have_count(0)
    page.wait_for_timeout(1500)
    log = [p for (_m, p, _b, _a) in mock.log]
    assert any(p.endswith("/c-chamber/cad/3/preview-mesh") for p in log), log
    full = [p for p in log if re.search(r"/(c-chamber|c-nozzle)/cad/\d+/download", p)]
    assert not full, full
    stub.first.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"t175-thumb-unavailable-{lang}-{viewport['width']}-{theme}.png"))
    print("saved", OUT / f"t175-thumb-unavailable-{lang}-{viewport['width']}-{theme}.png")
    assert not errors, errors
    ctx.close()
    print(lang, "thumb OK: 500 и обрыв сети — заглушка без полного STL")


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
    scenario_off(browser)
    scenario_compare(browser, "ru", "light", {"width": 1440, "height": 900}, "desktop")
    scenario_failed(browser, "ru", "light", {"width": 1440, "height": 900}, "desktop")
    scenario_compare(browser, "ru", "dark", {"width": 390, "height": 844}, "phone", select=False)
    scenario_failed(browser, "ru", "dark", {"width": 390, "height": 844}, "phone")
    scenario_compare(browser, "en", "dark", {"width": 390, "height": 844}, "phone", select=False)
    scenario_profile(browser, "ru", "light", {"width": 1440, "height": 900})
    scenario_profile(browser, "ru", "dark", {"width": 390, "height": 844})
    scenario_profile(browser, "ru", "light", {"width": 1440, "height": 900}, draft_409=False)
    scenario_thumb_unavailable(browser, "ru", "light", {"width": 1440, "height": 900})
    scenario_thumb_unavailable(browser, "ru", "dark", {"width": 390, "height": 844})
    browser.close()
print("OK site_cad_dual_compare")
