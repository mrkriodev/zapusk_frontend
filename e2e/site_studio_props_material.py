"""Студия, «Свойства»: материал по умолчанию — материал объекта.

    npm run build && npx vite preview --port 4199 --strictPort &
    BASE=http://localhost:4199 python3 e2e/site_studio_props_material.py [OUT_DIR]

Мок-API как в e2e/site_studio.py, плюс GET /conversations/c-chamber/cad и /conversations/c-chamber.
Сценарии:
  cad      — params.material открытой версии = «cucrzr» → CU-05 («по умолчанию для сплава»), масса 766,0 г, подпись;
  draft    — у CAD материала нет, в черновике беседы «Ti6Al4V» → TI-01;
  unknown  — материал «AlSi10Mg» в справочнике не найден → первый (IN-01) и пояснение;
  none     — CAD и беседа недоступны (404) → первый (IN-01), без пояснения;
  user     — выбор пользователя запоминается для объекта и важнее материала объекта.
Скриншот 1440, светлая и тёмная тема.
"""
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock, ago  # noqa: E402
from site_studio import ARGS, STL, VIEWPORTS  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
TITLE = "Камера сгорания ЖРД 2 кН"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)

PARAMS = {"product_id": "engine_assembly", "thrust_N": 2000, "Pc_MPa": 2.5, "fuel": "ethanol", "oxidizer": "lox"}


def cad_state(v, params):
    return {"id": f"cad-{v}", "conversation_id": "c-chamber", "message_id": None, "version": v, "base_version": None,
            "params": params, "physics": None, "generation_report": None,
            "files": {"stl": f"v{v}.stl", "step": None, "model_params": None}, "created_at": ago(days=4 - v)}


class MaterialMock(SiteMock):
    def __init__(self, cad_material=None, draft_material=None, available=True, **kw):
        super().__init__(stl_path=STL, **kw)
        self.cad_material = cad_material
        self.draft_material = draft_material
        self.available = available
        self.conv_requests = 0

    def handle(self, route):
        path = re.sub(r"^/api", "", route.request.url.split("zapusk.io", 1)[1].split("?")[0])
        if path in ("/conversations/c-chamber/cad", "/conversations/c-chamber") and not self.available:
            return self.err(route, 404, "not_found")
        if path == "/conversations/c-chamber/cad":
            params = {**PARAMS, **({"material": self.cad_material} if self.cad_material else {})}
            return self.ok(route, {"items": [cad_state(3, params), cad_state(2, PARAMS)], "current_version": 3})
        if path == "/conversations/c-chamber":
            self.conv_requests += 1
            draft = {**PARAMS, **({"material": self.draft_material} if self.draft_material else {})}
            return self.ok(route, {"id": "c-chamber", "title": TITLE, "current_version": 3, "messages": [],
                                   "current_cad": cad_state(3, PARAMS),
                                   "dialog_state": {"draft": {"params": draft, "revision": 1, "confirmed_fields": [], "missing_inputs": []},
                                                    "generation": {}}})
        return super().handle(route)


def new_page(browser, mock, theme="light", lang="ru", ctx=None):
    if ctx is None:
        ctx = browser.new_context(viewport=VIEWPORTS["desktop"], device_scale_factor=1, color_scheme=theme)
        ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                            f"localStorage.setItem('zapusk.theme','{theme}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return page, errors


def open_props(page, button=f"Просмотр 3D модели «{TITLE}»", tab="Свойства"):
    page.goto(BASE + "/profile")
    page.get_by_role("button", name=button).click()
    dialog = page.get_by_role("dialog")
    expect(dialog.locator("canvas")).to_be_visible(timeout=20000)
    dialog.get_by_role("tab", name=tab).click()
    panel = dialog.locator("[data-studio-panel='props']")
    expect(panel.locator("[data-props-material]")).to_be_visible(timeout=15000)
    return dialog, panel


def material(panel):
    return panel.locator("[data-props-material]")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)

        for theme in ("light", "dark"):
            mock = MaterialMock(cad_material="cucrzr")
            page, errors = new_page(browser, mock, theme)
            dialog, panel = open_props(page)
            expect(material(panel)).to_have_value("CU-05")
            expect(material(panel)).to_have_attribute("data-props-material-origin", "object")
            expect(panel.locator("[data-props-value='mass']")).to_have_text("766,0 г")
            expect(panel.locator("[data-props-material-note]")).to_have_text("По материалу объекта: CuCrZr")
            assert mock.conv_requests == 0, "беседа запрошена, хотя материал есть в CAD"
            page.mouse.move(5, 5)
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT / f"props-default-desktop-{theme}.png"))
            assert not errors, errors
            page.context.close()
            print("ok cad", theme)

        mock = MaterialMock(draft_material="Ti6Al4V")
        page, errors = new_page(browser, mock)
        dialog, panel = open_props(page)
        expect(material(panel)).to_have_value("TI-01")
        expect(material(panel)).to_have_attribute("data-props-material-origin", "object")
        assert not errors, errors
        page.context.close()
        print("ok draft")

        mock = MaterialMock(cad_material="AlSi10Mg")
        page, errors = new_page(browser, mock)
        dialog, panel = open_props(page)
        expect(material(panel)).to_have_attribute("data-props-material-origin", "fallback")
        expect(material(panel)).to_have_value("IN-01")
        expect(panel.locator("[data-props-material-note]")).to_contain_text("«AlSi10Mg» не найден в справочнике")
        page.context.close()
        print("ok unknown")

        mock = MaterialMock(available=False)
        page, errors = new_page(browser, mock)
        dialog, panel = open_props(page)
        expect(material(panel)).to_have_attribute("data-props-material-origin", "fallback")
        expect(material(panel)).to_have_value("IN-01")
        expect(panel.locator("[data-props-material-note]")).to_have_count(0)
        expect(panel.locator("[data-props-value='mass']")).to_have_text("712,3 г")
        page.context.close()
        print("ok none")

        # Выбор пользователя важнее материала объекта и сохраняется после перезагрузки
        mock = MaterialMock(cad_material="CuCrZr")
        page, errors = new_page(browser, mock)
        dialog, panel = open_props(page)
        expect(material(panel)).to_have_value("CU-05")
        material(panel).select_option("SS-01")
        expect(material(panel)).to_have_attribute("data-props-material-origin", "user")
        expect(panel.locator("[data-props-material-note]")).to_have_count(0)
        stored = page.evaluate("localStorage.getItem('zapusk.studio.material:c-chamber')")
        assert stored == "SS-01", stored
        dialog, panel = open_props(page)
        expect(material(panel)).to_have_value("SS-01")
        assert not errors, errors
        page.context.close()
        print("ok user")

        # Переводы
        for lang, button, tab, note in (("en", f"3D view of “{TITLE}”", "Properties", "From the object material: CuCrZr"),
                                        ("zh", f"3D 查看“{TITLE}”", "属性", "按对象材料：CuCrZr")):
            mock = MaterialMock(cad_material="cucrzr")
            page, errors = new_page(browser, mock, lang=lang)
            dialog, panel = open_props(page, button, tab)
            expect(material(panel)).to_have_value("CU-05")
            expect(panel.locator("[data-props-material-note]")).to_have_text(note)
            assert not errors, errors
            page.context.close()
            print("ok", lang)

        browser.close()


if __name__ == "__main__":
    main()
