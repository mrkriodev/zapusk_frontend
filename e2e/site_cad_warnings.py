"""P3 (T151): замечания харнесса в карточке модели — словами, а не «[warn] WALL_OVERHEATED @ chamber: …».

    BASE=http://localhost:4793 python3 e2e/site_cad_warnings.py [OUT_DIR]

Диалог c-chamber, CAD v1 с generation_report.warnings в формате Violation.as_note() бэкенда.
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

WARNINGS = [
    "[warn] WALL_OVERHEATED @ chamber: стенка 3346 K выше допустимой 657 K — увеличьте расход охладителя",
    "[error] OVER_SERVICE_TEMPERATURE @ chamber: 3346 K выше рабочей температуры CuCrZr",
    "[warn] CHANNEL_DEEPER_THAN_CAP @ dimensions.cooling_channels.depth_mm: глубина 2.10 мм выше потолка 1.80 мм",
    "[info] SOME_NEW_CODE @ —: новое замечание",
    "Обычная строка без кода",
]
PARAMS = {"product_id": "engine_assembly", "thrust_N": 5000, "Pc_MPa": 3, "fuel": "kerosene", "oxidizer": "lox", "material": "CuCrZr"}
CAD = {"id": "cad-1", "conversation_id": "c-chamber", "message_id": None, "version": 1, "base_version": None, "params": PARAMS, "physics": None,
       "generation_report": {"warnings": WARNINGS, "requested_params": PARAMS, "applied_params": PARAMS},
       "files": {"stl": "v1.stl", "step": None, "model_params": None}, "created_at": ago(hours=3)}
# Ревью #300: только «к сведению» — рамка нейтральная; в строке вердикта проверки «с оговорками», не «предупреждений»
INFO_ONLY = ["[info] SOME_NEW_CODE @ —: новое замечание", "Обычная строка без кода"]
CAD_INFO = {**CAD, "id": "cad-2", "conversation_id": "c-info",
            "generation_report": {"warnings": INFO_ONLY, "requested_params": PARAMS, "applied_params": PARAMS,
                                  "checks_summary": {"verdict": "fail", "counts": {"fail": 1, "warn": 3}, "fails": []}}}
RAW = re.compile(r"\[(warn|error|info)\]|WALL_OVERHEATED|OVER_SERVICE_TEMPERATURE|@ chamber")


class Mock(SiteMock):
    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/conversations/c-chamber/cad":
            return self.ok(route, {"items": [CAD], "current_version": 1})
        if path == "/conversations/c-info/cad":
            return self.ok(route, {"items": [CAD_INFO], "current_version": 1})
        if path == "/conversations/c-info":
            return self.ok(route, {"id": "c-info", "user_id": USER["id"], "title": "ЖРД в сборе", "current_version": 1, "message_count": 0,
                                   "created_at": ago(days=1), "updated_at": ago(hours=3), "messages": [], "current_cad": CAD_INFO})
        if path == "/conversations/c-chamber":
            return self.ok(route, {"id": "c-chamber", "user_id": USER["id"], "title": "ЖРД в сборе", "current_version": 1, "message_count": 0,
                                   "created_at": ago(days=1), "updated_at": ago(hours=3), "messages": [], "current_cad": CAD})
        return super().handle(route)


def run(browser, lang, theme, viewport, name):
    ctx = browser.new_context(viewport=viewport, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    Mock(stl_path="/tmp/test_chamber.stl").install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    card = page.locator("section").filter(has=page.locator("[data-violation]")).first
    expect(card).to_be_visible(timeout=20000)
    short = card.locator("div.border-warning\\/30").first
    text = short.inner_text()
    print(lang, "short:", text.replace("\n", " | "))
    assert not RAW.search(text), text
    # d50: заголовок — «Замечания построения», а не «Предупреждения (5)», с составом по уровням; ошибка — первой
    head = short.locator("h4").inner_text()
    assert short.get_attribute("data-build-notes") == "5", head
    assert short.get_attribute("data-build-notes-tone") == "warn", head
    assert short.locator("p").first.locator("[data-severity]").get_attribute("data-severity") == "error", text
    if lang == "ru":
        assert head == "Замечания построения (5) · ошибок: 1 · предупреждений: 2 · к сведению: 2", head
        assert "Ещё 3 — в подробном отчёте" in text, text
        assert "Предупреждение: Перегрев стенки · Камера — стенка 3346 K" in text, text
        assert "Ошибка: Температура выше рабочей для материала · Камера" in text, text
    else:
        assert head == "Build notes (5) · errors: 1 · warnings: 2 · for information: 2", head
        assert "Warning: Wall overheating · Chamber" in text and "Error: Temperature above the material service limit" in text, text
    card.get_by_text(re.compile("Подробный отчёт|Detailed CAD")).first.click()
    full = card.locator("li [data-violation]")
    expect(full).to_have_count(4)
    all_text = card.inner_text()
    assert "Каналы охлаждения · depth_mm" in all_text or "Cooling channels · depth_mm" in all_text, all_text
    assert "SOME_NEW_CODE" in all_text and "Обычная строка без кода" in all_text, all_text
    card.locator("[data-violation]").first.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    short.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")
    assert not errors, errors
    # только «к сведению»: нейтральная рамка; вердикт — «с оговорками»
    page.goto(BASE + "/lab?conversation=c-info")
    notes = page.locator("[data-build-notes]").first
    expect(notes).to_be_visible(timeout=20000)
    assert notes.get_attribute("data-build-notes-tone") == "info"
    cls = notes.get_attribute("class") or ""
    assert "border-line" in cls and "warning" not in cls, cls
    verdict = page.locator("[data-cad-verdict]").first.inner_text()
    if lang == "ru":
        assert "Не пройдено проверок: 1 · с оговорками: 3" in verdict, verdict
        assert "предупрежд" not in verdict, verdict
    else:
        assert "Failed checks: 1 · passed with reservations: 3" in verdict, verdict
    notes.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / f"{name}-info.png"))
    print("saved", OUT / f"{name}-info.png")
    assert not errors, errors
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
    run(browser, "ru", "light", {"width": 1440, "height": 900}, "t151-p3_warnings-ru-1440-light")
    run(browser, "en", "dark", {"width": 390, "height": 844}, "t151-p3_warnings-en-390-dark")
    browser.close()
print("OK site_cad_warnings")
