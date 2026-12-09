"""T151-13: «Предпросмотр плитки» в окне размещения не показывает ключи словаря (thrust_N, Pc_MPa, fuel) и латинские единицы.

    BASE=http://localhost:4793 python3 e2e/site_modelplace_spec_labels.py [OUT_DIR]

Черновик /listings/draft отдаёт params с label == key и единицами N/MPa — как прод на диалоге «ЖРД в сборе».
Проверки: ru без глоссария (запасные подписи), en с глоссарием (подписи глоссария), заблокированные строки параметров,
редактируемые строки (замок снят, замечание к #104): подписи вместо ключей, key сохраняется при отправке.
"""
import json
import os
import re
import sys
from urllib.parse import urlparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_modelplace_mock import ModelplaceMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4191")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
RAW = re.compile(r"thrust_N|Pc_MPa|\bfuel\b|\bMPa\b")

DRAFT = {
    "title": "Камера сгорания ЖРД 2 кН", "category": "engine_chamber", "summary": "ЖРД в сборе", "tags": ["ЖРД"],
    "tech_specs": {"material": "CuCrZr", "params": [
        {"key": "thrust_N", "label": "thrust_N", "value": 5000, "unit": "N"},
        {"key": "Pc_MPa", "label": "Pc_MPa", "value": 3, "unit": "MPa"},
        {"key": "fuel", "label": "fuel", "value": "керосин", "unit": None},
    ]},
    "distribution": {"factory_serial_allowed": True, "max_units": None, "modification_allowed": True, "attribution_required": False,
                     "resale_forbidden": True, "territory": "world", "term": "perpetual", "notes": None},
    "model_fields_locked": ["material", "params"],
}
GLOSSARY_EN = {"version": "t151", "items": {
    "thrust_N": {"label": "Thrust", "text": "Engine thrust", "unit": "N"},
    "Pc_MPa": {"label": "Chamber pressure", "text": "Chamber pressure", "unit": "MPa"},
    "fuel": {"label": "Fuel", "text": "Fuel", "unit": None},
}}


CAD = {"id": "cad-1", "conversation_id": "c-chamber", "message_id": None, "version": 1, "base_version": None, "physics": None,
       "params": {"product_id": "engine_assembly", "thrust_N": 5000, "Pc_MPa": 3, "fuel": "kerosene", "oxidizer": "lox"},
       "generation_report": None, "files": {"stl": "v1.stl", "step": None, "model_params": None}, "created_at": "2026-12-05T08:00:00Z"}


class Mock(ModelplaceMock):
    glossary = None
    draft = DRAFT

    def route_any(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/conversations/c-chamber/cad":
            return self.ok(route, {"items": [CAD], "current_version": 1})
        if path == "/conversations/c-chamber":
            return self.ok(route, {"id": "c-chamber", "user_id": USER["id"], "title": "ЖРД в сборе", "current_version": 1, "message_count": 0,
                                   "created_at": CAD["created_at"], "updated_at": CAD["created_at"], "messages": [], "current_cad": CAD})
        if path == "/listings/draft":
            return self.ok(route, self.draft)
        if path == "/params/glossary":
            return self.ok(route, self.glossary) if self.glossary else self.err(route, 503, "unavailable")
        return super().route_any(route)


def open_modal(browser, mock, lang, name):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.authUser',JSON.stringify({json.dumps(USER, ensure_ascii=False)}));")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    mock.listings = [x for x in mock.listings if x["conversation_id"] != "c-chamber"]
    page.goto(BASE + "/profile")
    btn = page.locator("button[aria-label*='Камера сгорания ЖРД 2 кН'][aria-label*='Моделплейс'], button[aria-label*='Камера сгорания ЖРД 2 кН'][aria-label*='Modelplace']").first
    expect(btn).to_be_visible(timeout=15000)
    btn.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.locator("dl").last).to_contain_text("CuCrZr", timeout=10000)
    page.wait_for_timeout(600)
    tile = dlg.locator("dl").last
    tile.scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")
    return page, dlg, tile, errors


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])

    # ru, глоссарий недоступен → запасные подписи интерфейса
    mock = Mock()
    page, dlg, tile, errors = open_modal(browser, mock, "ru", "t151-13_tile-preview-ru")
    text = tile.inner_text()
    print("ru tile:", text.replace("\n", " | "))
    assert not RAW.search(text), text
    for want in ("Тяга", "5 000 Н", "Давление в камере", "3 МПа", "Топливо"):
        assert want.replace(" ", "") in text.replace("\u00a0", "").replace(" ", ""), (want, text)
    # Заблокированные строки параметров модели тоже без ключей
    labels = dlg.get_by_label("Параметр", exact=True)
    vals = [labels.nth(i).input_value() for i in range(labels.count())]
    units = [u for u in (dlg.get_by_label("Единица", exact=True).nth(i).input_value() for i in range(labels.count()))]
    print("ru rows:", vals, units)
    assert vals == ["Тяга", "Давление в камере", "Топливо"] and units[:2] == ["Н", "МПа"], (vals, units)
    assert not errors, errors
    page.context.close()

    # Замок снят (params не в model_fields_locked): редактируемые строки тоже без ключей
    mock = Mock()
    mock.draft = {**DRAFT, "model_fields_locked": ["material"]}
    page, dlg, tile, errors = open_modal(browser, mock, "ru", "t151-13_params-editable-ru")
    labels = dlg.get_by_label("Параметр", exact=True)
    units = dlg.get_by_label("Единица", exact=True)
    vals = [labels.nth(i).input_value() for i in range(labels.count())]
    unit_vals = [units.nth(i).input_value() for i in range(labels.count())]
    print("editable rows:", vals, unit_vals)
    assert vals == ["Тяга", "Давление в камере", "Топливо"] and unit_vals[:2] == ["Н", "МПа"], (vals, unit_vals)
    assert labels.first.get_attribute("readonly") is None, "строка должна редактироваться"
    expect(dlg.get_by_role("button", name="Удалить параметр «Тяга»")).to_be_visible()
    labels.first.scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / "t151-13_params-editable-rows-ru.png"))
    labels.nth(1).fill("Давление в камере, номинал")
    expect(labels.nth(1)).to_have_value("Давление в камере, номинал")
    posted = []
    page.on("request", lambda r: posted.append(r.post_data_json) if r.method == "POST" and urlparse(r.url).path.endswith("/listings") else None)
    dlg.get_by_role("button", name="Отправить на проверку").click()
    page.wait_for_timeout(1000)
    assert posted, "POST /listings не отправлен"
    params = posted[0]["tech_specs"]["params"]
    print("posted params:", params)
    assert [x.get("key") for x in params] == ["thrust_N", "Pc_MPa", "fuel"], params
    assert params[1]["label"] == "Давление в камере, номинал", params
    assert not errors, errors
    page.context.close()

    # en, подписи из глоссария
    mock = Mock()
    mock.glossary = GLOSSARY_EN
    page, dlg, tile, errors = open_modal(browser, mock, "en", "t151-13_tile-preview-en")
    text = tile.inner_text()
    print("en tile:", text.replace("\n", " | "))
    for want in ("Thrust", "N", "Chamber pressure", "Fuel"):
        assert want in text, (want, text)
    assert "thrust_N" not in text and "Pc_MPa" not in text and "керосин" not in text, text
    assert not errors, errors
    page.context.close()

    # Карточка CAD в чате без /capabilities: подписи глоссария, а не thrust_N
    mock = Mock()
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');")
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    dl = page.locator("section[aria-label*='CAD v1'] dl").first
    expect(dl).to_contain_text("Тяга", timeout=20000)
    text = dl.inner_text()
    print("chat card:", text.replace("\n", " | "))
    assert "thrust_N" not in text and "Pc_MPa" not in text and "Давление в камере" in text and "Н" in text, text
    page.screenshot(path=str(OUT / "t151-13_chat-card-ru.png"))
    ctx.close()
    browser.close()
print("OK site_modelplace_spec_labels")
