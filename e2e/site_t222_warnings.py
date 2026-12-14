"""T222: предупреждения варианта PicoGK (warnings из zapusk #202, warning_items из T214) — строкой под вариантом в сравнении.

    BASE=http://localhost:4173 python3 -u e2e/site_t222_warnings.py [OUT_DIR]

Диалог c-chamber, CAD v1, оба варианта готовы. Сценарии:
  none     — полей warnings/warning_items нет (бэкенд до #202): строк-предупреждений нет;
  empty    — warnings: [], warning_items: []: строк нет;
  strings  — только warnings (строки #202): строка под PicoGK, у CadQuery нет;
  items    — warning_items и warnings: текст из warning_items (на языке Accept-Language), info не показывается, error (#213) — красным и первым,
             строки warnings не дублируются; язык ответа — по заголовку Accept-Language;
  poll     — в cad.compare PicoGK строится, предупреждение приходит опросом …/variants.
Без ошибок в консоли. Скриншоты ru/en/zh, светлая и тёмная, 1440 и 390.
"""
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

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
PG = {"id": "pg-1", "engine": "picogk", "status": "ready", "build_time_ms": 38_600, "stl_size_bytes": 18_640_000, "watertight": True, "triangles": 390_000,
      "volume_mm3": 418_900, "surface_area_mm2": 99_100, "bbox_mm": {"x": 96.4, "y": 96.4, "z": 214.5}, "voxel_mm": 0.2, "error_code": None, "error_message": None,
      "files": {"stl": "pg.stl", "preview_mesh": "pg.mesh", "step": None}, "expires_at": ago(hours=-72)}
DIFF = {"volume_delta_pct": 1.6, "bbox_delta_mm": {"x": 0.4, "y": 0.4, "z": 0.0}, "hausdorff_mm": 0.41, "hausdorff_p95_mm": 0.18, "samples": 20000}

# строка #202 — всегда по-русски (до T214)
RAW = ("Дополнительные детали (бобышки, фланцевые отверстия) не построены воксельным ядром: вариант PicoGK без них, "
       "сравнение с CadQuery — с этой разницей.")
# T214: text переведён сервером по Accept-Language
TEXT = {
    "ru": "Бобышки и фланцевые отверстия не построены воксельным ядром: вариант PicoGK без них, сравнение с CadQuery — с этой разницей.",
    "en": "Bosses and flange holes were not built by the voxel kernel: the PicoGK variant lacks them, so the comparison with CadQuery includes this difference.",
    "zh": "体素内核未构建凸台和法兰孔：PicoGK 变体不含这些细节，与 CadQuery 的比较包含此差异。",
}
# бэкенд #213: severity "error" — показываем ошибкой (красным), первой
ERR = {"ru": "Внутренний канал охлаждения не замкнут: вариант PicoGK не годится для печати.",
       "en": "The internal cooling channel is not closed: the PicoGK variant is not printable.",
       "zh": "内部冷却通道未闭合：PicoGK 变体无法打印。"}
INFO = {"ru": "Сетка для просмотра упрощена.", "en": "The preview mesh is simplified.", "zh": "预览网格已简化。"}


def pg_for(scenario, lang):
    pg = dict(PG)
    if scenario == "empty":
        pg.update(warnings=[], warning_items=[])
    elif scenario in ("strings", "poll"):
        pg["warnings"] = [RAW]
    elif scenario == "items":
        pg["warnings"] = [TEXT[lang]]  # T214: строки тоже переведены — во фронте не должны задвоиться
        pg["warning_items"] = [
            {"code": "variant.features_skipped", "params": {"features": ["bosses", "flange_holes"]}, "text": TEXT[lang], "severity": "warning"},
            {"code": "variant.preview_simplified", "params": {}, "text": INFO[lang], "severity": "info"},
            {"code": "variant.channel_open", "params": {}, "text": ERR[lang], "severity": "error"},
        ]
    return pg


class Mock(SiteMock):
    def __init__(self, scenario):
        super().__init__(stl_path=str(STL))
        self.scenario = scenario
        self.cad_langs = []

    def compare(self, lang, building=False):
        pg = {**PG, "status": "building", "files": {"stl": None, "preview_mesh": None, "step": None}} if building else pg_for(self.scenario, lang)
        return {"enabled": True, "selected_variant_id": None, "items": [CQ, pg], "diff": None if building else DIFF}

    def cad(self, lang):
        return {"id": "cad-1", "conversation_id": "c-chamber", "message_id": None, "version": 1, "base_version": None, "params": PARAMS, "physics": None,
                "generation_report": {"requested_params": PARAMS, "applied_params": PARAMS}, "files": FILES, "formats": ["stl", "step"], "source": "kernel",
                "created_at": ago(hours=3), "compare": self.compare(lang, building=self.scenario == "poll")}

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        lang = (req.headers.get("accept-language") or "ru")[:2]
        if path == "/conversations/c-chamber/cad":
            self.cad_langs.append(lang)
            return self.ok(route, {"items": [self.cad(lang)], "current_version": 1})
        if path == "/conversations/c-chamber":
            return self.ok(route, {"id": "c-chamber", "user_id": USER["id"], "title": "ЖРД в сборе", "current_version": 1, "message_count": 0,
                                   "created_at": ago(days=1), "updated_at": ago(hours=3), "messages": [], "current_cad": self.cad(lang)})
        if path == "/conversations/c-chamber/cad/1/variants" and req.method == "GET":
            self.cad_langs.append(lang)
            return self.ok(route, self.compare(lang))
        if re.fullmatch(r"/conversations/c-chamber/cad/1/(variants/[^/]+/download|preview-mesh)", path):
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
        return super().handle(route)


def run(browser, scenario, lang="ru", theme="light", width=1440, shot=False):
    viewport = {"width": width, "height": 900 if width > 600 else 844}
    ctx = browser.new_context(viewport=viewport, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    # 404 прочих ручек мока — шум сети; ошибки кода (исключения, React) ловим
    page.on("console", lambda m: m.type == "error" and not m.text.startswith("Failed to load resource") and errors.append(m.text))
    mock = Mock(scenario)
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    card = page.locator("li[data-cad-version='1'] section").first
    box = card.locator("[data-cad-compare]")
    expect(box).to_be_visible(timeout=20000)
    pg, cq = box.locator("[data-variant='picogk']"), box.locator("[data-variant='cadquery']")
    expect(pg).to_have_attribute("data-status", "ready", timeout=20000)
    warn = pg.locator("[data-variant-warnings='picogk']")
    assert cq.locator("[data-variant-warnings]").count() == 0
    if scenario in ("none", "empty"):
        page.wait_for_timeout(800)
        assert box.locator("[data-variant-warnings]").count() == 0, box.inner_text()
        assert box.get_by_role("note").count() == 0
    else:
        expect(warn).to_be_visible()
        notes = warn.get_by_role("note")
        if scenario == "items":
            expect(notes).to_have_count(2)
            # error (#213) — первой и красным, warning — жёлтым: цвет текста и фона из темы danger / warning
            expect(notes.nth(0)).to_have_text(ERR[lang])
            expect(notes.nth(0)).to_have_attribute("data-severity", "error")
            expect(notes.nth(1)).to_have_text(TEXT[lang])
            expect(notes.nth(1)).to_have_attribute("data-severity", "warning")
            tone = page.evaluate("""els => {
                const probe = (cls) => { const d = document.createElement('div'); d.className = cls; document.body.append(d);
                    const s = getComputedStyle(d); const r = [s.color, s.backgroundColor]; d.remove(); return r; };
                const cs = (e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor]; };
                return { err: cs(els[0]), warn: cs(els[1]), danger: probe('text-danger bg-danger-soft'), warning: probe('text-warning bg-warning-soft') };
            }""", notes.element_handles())
            assert tone["err"] == tone["danger"] and tone["warn"] == tone["warning"] and tone["err"][0] != tone["warn"][0], tone
            assert INFO[lang] not in box.inner_text(), "info из warning_items не должно быть строкой-предупреждением"
            assert mock.cad_langs and all(x == lang for x in mock.cad_langs), mock.cad_langs
        else:
            expect(notes).to_have_count(1)
            expect(notes.first).to_have_text(RAW)
        label = {"ru": "Предупреждения варианта PicoGK", "en": "PicoGK variant warnings", "zh": "PicoGK 变体的警告"}[lang]
        expect(warn).to_have_attribute("aria-label", label)
        # строка внутри карточки варианта — не шире карточки (телефон 390)
        wb, pb = warn.bounding_box(), pg.bounding_box()
        assert wb["x"] >= pb["x"] - 0.5 and wb["x"] + wb["width"] <= pb["x"] + pb["width"] + 0.5, (wb, pb)
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "горизонтальная прокрутка"
    if shot:
        name = f"t222-{scenario}-{lang}-{width}-{theme}"
        pg.scroll_into_view_if_needed()
        expect(pg.locator("img")).to_be_visible(timeout=30000)
        page.wait_for_timeout(500)
        if width > 600:
            box.screenshot(path=str(OUT / f"{name}.png"))
        else:
            warn.evaluate("e => e.scrollIntoView({block: 'center'})")
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT / f"{name}.png"))
        print("saved", OUT / f"{name}.png")
    assert not errors, errors
    ctx.close()
    print(scenario, lang, theme, width, "OK")


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
    run(browser, "none", shot=True)
    run(browser, "empty")
    run(browser, "strings", shot=True)
    run(browser, "poll")
    for lang in ("ru", "en", "zh"):
        run(browser, "items", lang, "light", 1440, shot=True)
        run(browser, "items", lang, "dark", 390, shot=True)
    run(browser, "items", "ru", "dark", 1440, shot=True)
    run(browser, "strings", "ru", "light", 360, shot=True)
    browser.close()
print("OK site_t222_warnings")
