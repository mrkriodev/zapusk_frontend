"""T215: у ready-варианта CAD нет облегчённой сетки (files.preview_mesh = null, причина — preview_note, zapusk #198).

    BASE=http://localhost:4173 python3 e2e/site_cad_no_preview.py [OUT_DIR]

Диалог c-chamber, CAD v1 со сравнением CadQuery и PicoGK. Сценарии:
  small — PicoGK без превью, полный STL 18 МБ: превью и «Просмотр 3D» грузят format=stl, preview_mesh не запрашивается;
  big   — PicoGK без превью, полный STL 186 МБ: заглушка «Превью недоступно», в подсказке preview_note, файлы PicoGK не качаются;
  nostl — PicoGK без превью и без ссылки на STL, preview_note нет: заглушка со своей подсказкой;
CadQuery с превью во всех сценариях — как раньше (format=preview_mesh). Заглушка на ru/en/zh.
Скриншоты big: 1440 и 390, светлая и тёмная; small: 1440 светлая.
"""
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

PARAMS = {"product_id": "engine_assembly", "thrust_N": 5000, "Pc_MPa": 3, "fuel": "Kerosene", "oxidizer": "LOX", "material": "CuCrZr"}
FILES = {"stl": "v1.stl", "step": "v1.step", "preview_mesh": "v1.mesh", "model_params": None}
CQ = {"id": "cad-1", "engine": "cadquery", "status": "ready", "build_time_ms": 4200, "stl_size_bytes": 3_460_000, "watertight": True, "triangles": 68_400,
      "volume_mm3": 412_300, "surface_area_mm2": 98_200, "bbox_mm": {"x": 96, "y": 96, "z": 214.5}, "voxel_mm": None, "error_code": None, "error_message": None,
      "files": {"stl": "cq.stl", "preview_mesh": "cq.mesh", "step": "cq.step"}, "expires_at": None, "preview_note": None}
NOTE = "Облегчённая сетка не построена за 120 с: превью отключено по таймауту."
PG = {"id": "pg-1", "engine": "picogk", "status": "ready", "build_time_ms": 186_000, "stl_size_bytes": 18_400_000, "watertight": True, "triangles": 380_000,
      "volume_mm3": 418_900, "surface_area_mm2": 99_100, "bbox_mm": {"x": 96.4, "y": 96.4, "z": 214.5}, "voxel_mm": 0.5, "error_code": None, "error_message": None,
      "files": {"stl": "pg.stl", "preview_mesh": None, "step": None}, "expires_at": ago(hours=-72), "preview_note": NOTE}
VARIANTS = {
    "small": PG,
    "big": {**PG, "stl_size_bytes": 186_400_000, "triangles": 3_900_000, "voxel_mm": 0.2},
    "nostl": {**PG, "files": {"stl": None, "preview_mesh": None, "step": None}, "preview_note": None},
}
DIFF = {"volume_delta_pct": 1.6, "bbox_delta_mm": {"x": 0.4, "y": 0.4, "z": 0.0}, "hausdorff_mm": 0.41, "hausdorff_p95_mm": 0.18, "samples": 20000}
STUB = {"ru": "Превью недоступно", "en": "Preview unavailable", "zh": "预览不可用"}
NOSTL_HINT = {"ru": "Сетки для просмотра нет.", "en": "There is no mesh to view.", "zh": "没有可供查看的网格。"}
BIG_HINT = {"ru": "Полная сетка слишком большая для просмотра в браузере", "en": "The full mesh is too large to view in the browser", "zh": "完整网格过大"}


class Mock(SiteMock):
    def __init__(self, scenario):
        super().__init__(stl_path=str(STL))
        self.compare = {"enabled": True, "selected_variant_id": None, "selected_version": None, "items": [CQ, VARIANTS[scenario]], "diff": DIFF}
        self.cad = {"id": "cad-1", "conversation_id": "c-chamber", "message_id": None, "version": 1, "base_version": None, "params": PARAMS, "physics": None,
                    "generation_report": {"requested_params": PARAMS, "applied_params": PARAMS}, "files": FILES, "formats": ["stl", "step"],
                    "source": "kernel", "created_at": ago(hours=2), "compare": self.compare}

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        if path.startswith("/conversations/c-chamber/"):
            self.log.append((req.method, path + ("?" + url.query if url.query else ""), {}, True))
        if path == "/conversations/c-chamber/cad":
            return self.ok(route, {"items": [self.cad], "current_version": 1})
        if path == "/conversations/c-chamber":
            return self.ok(route, {"id": "c-chamber", "user_id": USER["id"], "title": "ЖРД в сборе", "current_version": 1, "message_count": 0,
                                   "created_at": ago(days=1), "updated_at": ago(hours=2), "messages": [], "current_cad": self.cad})
        if path == "/conversations/c-chamber/cad/1/variants" and req.method == "GET":
            return self.ok(route, self.compare)
        m = re.fullmatch(r"/conversations/c-chamber/cad/1/variants/([^/]+)/download", path)
        if m:
            fmt = (parse_qs(url.query).get("format") or [""])[0]
            if m.group(1) == "pg-1" and fmt == "preview_mesh":
                return self.err(route, 404, "mesh_not_found")  # у варианта без превью ссылки нет — запрос не должен уходить
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
        if re.fullmatch(r"/conversations/c-chamber/cad/\d+/preview-mesh", path):
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
        return super().handle(route)

    def downloads(self, vid):
        return [p for (_m, p, _b, _a) in self.log if p.startswith(f"/conversations/c-chamber/cad/1/variants/{vid}/download")]


def open_page(browser, lang, theme, viewport, scenario):
    ctx = browser.new_context(viewport=viewport, color_scheme=theme, device_scale_factor=2 if viewport["width"] < 600 else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock = Mock(scenario)
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    card = page.locator("li[data-cad-version='1'] section").first
    box = card.locator("[data-cad-compare]")
    expect(box).to_be_visible(timeout=20000)
    return ctx, page, card, box, mock, errors


def shot(page, card, name):
    # карточка выше экрана — на время снимка экран выше, чтобы поле ввода внизу не закрывало карточку
    size = page.viewport_size
    page.set_viewport_size({"width": size["width"], "height": max(size["height"], int(card.bounding_box()["height"]) + 400)})
    card.scroll_into_view_if_needed()
    page.wait_for_timeout(600)
    card.screenshot(path=str(OUT / f"{name}.png"))
    page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def wait_thumb(variant, timeout=90000):
    """Ждём не таймер, а готовность превью: data-thumb=ready|failed у кнопки (idle — вне зоны видимости, loading — качаем и рисуем)."""
    btn = variant.locator("[data-thumb]")
    btn.scroll_into_view_if_needed()  # превью грузится только в зоне видимости (IntersectionObserver)
    expect(btn).to_have_attribute("data-thumb", re.compile("^(ready|failed)$"), timeout=timeout)
    assert btn.get_attribute("data-thumb") == "ready", "превью не отрисовалось (data-thumb=failed)"
    expect(btn.locator("img")).to_be_visible()


def cq_as_before(box, mock):
    wait_thumb(box.locator("[data-variant='cadquery']"))
    cq = mock.downloads("cad-1")
    assert cq and all("format=preview_mesh" in p for p in cq), cq


def scenario_small(browser, lang, theme, viewport):
    ctx, page, card, box, mock, errors = open_page(browser, lang, theme, viewport, "small")
    pg = box.locator("[data-variant='picogk']")
    wait_thumb(pg)
    expect(pg.locator("[data-no-preview]")).to_have_count(0)
    cq_as_before(box, mock)
    files = mock.downloads("pg-1")
    assert files and all("format=stl" in p for p in files), files
    shot(page, card, f"t215-small-stl-{lang}-{viewport['width']}-{theme}")
    pg.get_by_role("button", name=re.compile("Просмотр 3D|3D view|3D")).click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible(timeout=10000)
    expect(dialog).to_contain_text("PicoGK")
    expect(dialog.locator("canvas")).to_be_visible(timeout=20000)
    page.wait_for_timeout(800)
    assert not dialog.get_by_role("alert").count(), dialog.inner_text()
    page.screenshot(path=str(OUT / f"t215-small-viewer-{lang}-{viewport['width']}-{theme}.png"))
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0, timeout=5000)
    files = mock.downloads("pg-1")
    assert all("format=stl" in p for p in files), files
    assert not errors, errors
    ctx.close()
    print(lang, theme, viewport["width"], "small OK: полный STL 18 МБ в превью и окне 3D")


def scenario_stub(browser, lang, theme, viewport, scenario, screenshot=True):
    ctx, page, card, box, mock, errors = open_page(browser, lang, theme, viewport, scenario)
    pg = box.locator("[data-variant='picogk']")
    stub = pg.locator("[data-no-preview]")
    expect(stub).to_be_visible(timeout=20000)
    expect(stub).to_contain_text(STUB[lang])
    title = stub.get_attribute("title")
    if scenario == "big":
        assert title == NOTE, title  # причина сервера — в подсказке, как есть
        expect(stub).to_contain_text(NOTE)
    else:
        assert title == NOSTL_HINT[lang], title
    assert STUB[lang] in (stub.get_attribute("aria-label") or ""), stub.get_attribute("aria-label")
    # заглушка не открывает окно 3D, у PicoGK нет кнопки «Просмотр 3D»
    expect(pg.get_by_role("button", name=re.compile("Просмотр 3D|3D view|3D"))).to_have_count(0)
    cq_as_before(box, mock)
    page.wait_for_timeout(1500)
    assert not mock.downloads("pg-1"), mock.downloads("pg-1")  # ни preview_mesh, ни 186-мегабайтный STL
    # выбрать вариант без превью по-прежнему можно
    expect(pg.get_by_role("button", name=re.compile("Выбрать этот вариант|Choose this variant|选择"))).to_be_enabled()
    if screenshot:
        stub.hover()
        shot(page, card, f"t215-{scenario}-stub-{lang}-{viewport['width']}-{theme}")
    assert not errors, errors
    ctx.close()
    print(lang, theme, viewport["width"], scenario, "OK: заглушка, подсказка", repr(title))


def scenario_big_no_note(browser, lang):
    """big без preview_note — подсказка своими словами с размером файла."""
    VARIANTS["big-nonote"] = {**VARIANTS["big"], "preview_note": None}
    ctx, page, card, box, mock, errors = open_page(browser, lang, "light", {"width": 1440, "height": 900}, "big-nonote")
    stub = box.locator("[data-variant='picogk'] [data-no-preview]")
    expect(stub).to_be_visible(timeout=20000)
    assert BIG_HINT[lang] in (stub.get_attribute("title") or ""), stub.get_attribute("title")
    assert not mock.downloads("pg-1"), mock.downloads("pg-1")
    assert not errors, errors
    ctx.close()
    print(lang, "big без preview_note OK")


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
    for theme in ("light", "dark"):
        for vp in ({"width": 1440, "height": 900}, {"width": 390, "height": 844}):
            scenario_stub(browser, "ru", theme, vp, "big")
    scenario_small(browser, "ru", "light", {"width": 1440, "height": 900})
    scenario_stub(browser, "en", "light", {"width": 390, "height": 844}, "nostl")
    scenario_stub(browser, "zh", "dark", {"width": 390, "height": 844}, "nostl")
    scenario_stub(browser, "en", "light", {"width": 1440, "height": 900}, "big", screenshot=False)
    scenario_big_no_note(browser, "ru")
    scenario_big_no_note(browser, "zh")
    browser.close()
