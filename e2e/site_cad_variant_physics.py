"""#452 (V17.4): сохранённый вариант серии, для которого прочность, нагрев и течение не считались.

    BASE=http://localhost:4173 python3 e2e/site_cad_variant_physics.py [OUT_DIR]

Синтетика, свои числа. Три диалога:
- c-var-ok:   v2, design.physics_not_run, проверок нет (как у сервера) → нейтральный бейдж «Проверки не выполнены» и строка из словаря;
              серверная копия пометки (design.physics_note в warnings) не дублируется;
- c-var-pass: то же, но со своими пройденными проверками → тоже нейтрально;
- c-var-dev:  то же, но с отклонениями от запроса → жёлтый «Есть отклонения», строка пометки остаётся;
- c-var-fail: v2, проверки базы v1 унаследованы (fail) → красный бейдж остаётся, нейтральной строки нет;
- c-plain:    v1 без поля design → «Модель создана», как раньше.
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

# Текст как у сервера (#452, api/design_series.py): physics_note и первая строка warnings
NOTE = "Прочность, нагрев и течение для варианта не считались."
PARAMS = {"product_id": "engine_assembly", "thrust_N": 3200, "Pc_MPa": 2.4, "fuel": "ethanol", "oxidizer": "lox", "material": "Inconel718"}
PASS = [{"check": "geom.wall_thickness", "level": "L0", "title": "Толщина стенки", "value": 1.4, "limit": 0.9, "unit": "mm",
         "verdict": "pass", "limit_kind": "min", "message": "", "sources": []}]
INHERITED = [{"check": "lre.twg", "level": "L1", "title": f"{NOTE} Температура огневой стенки Twg (по расчёту базовой версии 1: камера и охлаждение те же)",
              "value": 1187.0, "limit": 812.0, "unit": "K", "verdict": "fail", "limit_kind": "max", "message": "", "sources": [],
              "details": {"inherited_from_version": 1}}] + PASS
DESIGN = {"base_version": 1, "engine_core_reused": True, "physics_not_run": ["structural", "thermal", "flow"], "physics_note": NOTE}


def cad(conv, version, report):
    return {"id": f"cad-{conv}", "conversation_id": conv, "message_id": None, "version": version, "base_version": 1 if version > 1 else None,
            "params": PARAMS, "physics": None, "files": {"stl": f"v{version}.stl", "step": None, "model_params": None}, "created_at": ago(hours=2),
            "generation_report": {"requested_params": PARAMS, "applied_params": PARAMS, **report}}


CADS = {
    # как отдаёт сервер: пройденные проверки базы не переносятся — у варианта checks и checks_summary нет
    "c-var-ok": cad("c-var-ok", 2, {"warnings": [NOTE], "design": DESIGN}),
    # на случай своих зелёных проверок варианта — тоже нейтрально
    "c-var-pass": cad("c-var-pass", 2, {"warnings": [NOTE], "checks": PASS, "design": DESIGN,
                                        "checks_summary": {"verdict": "pass", "counts": {"pass": 1}, "fails": []}}),
    # ревью #378: отклонения от запроса — жёлтый бейдж важнее, строка пометки остаётся
    "c-var-dev": cad("c-var-dev", 2, {"warnings": [NOTE], "design": DESIGN, "conformance": {"status": "deviated", "mismatches": []}}),
    "c-var-fail": cad("c-var-fail", 2, {"warnings": [NOTE], "checks": INHERITED, "design": {**DESIGN, "inherited_checks_from": 1},
                                        "checks_summary": {"verdict": "fail", "counts": {"fail": 1, "pass": 1}, "fails": ["lre.twg"],
                                                           "inherited_from_version": 1}}),
    "c-plain": cad("c-plain", 1, {"warnings": [], "checks": PASS, "checks_summary": {"verdict": "pass", "counts": {"pass": 1}, "fails": []}}),
}


class Mock(SiteMock):
    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        for conv, item in CADS.items():
            if path == f"/conversations/{conv}/cad":
                return self.ok(route, {"items": [item], "current_version": item["version"]})
            if path == f"/conversations/{conv}":
                return self.ok(route, {"id": conv, "user_id": USER["id"], "title": "Серия камер", "current_version": item["version"],
                                       "message_count": 0, "created_at": ago(days=1), "updated_at": ago(hours=2), "messages": [],
                                       "current_cad": item})
        return super().handle(route)


TEXT = {
    "ru": ("Проверки не выполнены", "Прочность, нагрев и течение для варианта не считались", "Модель создана"),
    "en": ("Checks not run", "Strength, heating and flow were not calculated for this variant", "Model created"),
    "zh": ("未执行校核", "未对该方案计算强度、传热和流动", None),
}


def badge(page):
    loc = page.locator("[data-cad-status]").first
    expect(loc).to_be_visible(timeout=20000)
    return loc


def run(browser, lang, theme, viewport, name):
    badge_text, line_text, ok_text = TEXT[lang]
    ctx = browser.new_context(viewport=viewport, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    Mock(stl_path="/tmp/test_chamber.stl").install(page)

    # 1. Вариант без расчётов физики, зелёные проверки → нейтральный бейдж и строка
    page.goto(BASE + "/lab?conversation=c-var-ok")
    b = badge(page)
    expect(b).to_have_attribute("data-cad-status", "not_run")
    assert b.inner_text().strip() == badge_text, b.inner_text()
    cls = b.get_attribute("class") or ""
    assert "success" not in cls and "danger" not in cls and "warning" not in cls, cls
    line = page.locator("[data-variant-physics]").first
    expect(line).to_be_visible()
    assert line.inner_text().strip() == line_text, line.inner_text()
    card = page.locator("section").filter(has=page.locator("[data-cad-status]")).first
    assert NOTE not in card.inner_text(), "серверная пометка продублирована в замечаниях"
    assert page.locator("[data-cad-verdict]").count() == 0
    line.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")

    page.goto(BASE + "/lab?conversation=c-var-pass")
    expect(badge(page)).to_have_attribute("data-cad-status", "not_run")
    expect(page.locator("[data-variant-physics]").first).to_be_visible()

    page.goto(BASE + "/lab?conversation=c-var-dev")
    expect(badge(page)).to_have_attribute("data-cad-status", "deviated")
    expect(page.locator("[data-variant-physics]").first).to_be_visible()

    # 2. Унаследованный отказ базы → красный бейдж, нейтральной строки нет
    page.goto(BASE + "/lab?conversation=c-var-fail")
    b = badge(page)
    expect(b).to_have_attribute("data-cad-status", "fail")
    assert page.locator("[data-variant-physics]").count() == 0
    expect(page.locator("[data-cad-verdict]").first).to_be_visible()
    page.locator("[data-cad-verdict]").first.scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}-fail.png"))

    # 3. Поля design нет → всё как раньше
    page.goto(BASE + "/lab?conversation=c-plain")
    b = badge(page)
    expect(b).to_have_attribute("data-cad-status", "ok")
    if ok_text:
        assert b.inner_text().strip() == ok_text, b.inner_text()
    assert page.locator("[data-variant-physics]").count() == 0
    assert not errors, errors
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
    run(browser, "ru", "light", {"width": 1440, "height": 900}, "v174-variant_physics-ru-1440-light")
    run(browser, "en", "dark", {"width": 390, "height": 844}, "v174-variant_physics-en-390-dark")
    run(browser, "zh", "dark", {"width": 390, "height": 844}, "v174-variant_physics-zh-390-dark")
    browser.close()
print("OK site_cad_variant_physics")
