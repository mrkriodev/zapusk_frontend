"""Студия, T125: сравнение двух версий CAD — наложение, рядом, разница габаритов и параметров.

    npm run build && npx vite preview --port 4199 --strictPort &
    BASE=http://localhost:4199 python3 e2e/site_studio_compare.py [OUT_DIR]

Мок-API как в e2e/site_studio.py, плюс GET /conversations/c-chamber/cad с тремя версиями. v3 — /tmp/test_chamber.stl;
v2 — та же камера, растянутая по X/Y на 5 % и укороченная по Z на 10 % (STL собирается здесь же), v1 — недоступна (500).
Проверки: версия по умолчанию — base_version; вторая модель добавляется в сцену (оранжевые пиксели на холсте);
ключ цветов в наложении; «Рядом» — две подписи версий; габариты и Δ по осям; объём и площадь; изменённые параметры
с подписями из /capabilities и Δ; «Только изменённые»; ошибка загрузки STL с повтором; закрытие убирает вторую модель
и возвращает камеру; одна версия — сообщение. Переводы en/zh. Скриншоты 1440 и 390, светлая и тёмная тема.
"""
import os
import re
import struct
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_studio  # noqa: E402
from site_mock_api import SiteMock, ago  # noqa: E402
from site_studio import ARGS, STL, TITLE, VIEWPORTS, open_viewer  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)


def scaled_stl(data, sx, sy, sz):
    n = struct.unpack_from("<I", data, 80)[0]
    out = bytearray(data[:84 + n * 50])
    for t in range(n):
        for c in range(3):
            off = 84 + t * 50 + 12 + c * 12
            x, y, z = struct.unpack_from("<3f", out, off)
            struct.pack_into("<3f", out, off, x * sx, y * sy, z * sz)
    return bytes(out)


def cad_state(v, base, params, physics):
    return {"id": f"cad-{v}", "conversation_id": "c-chamber", "message_id": None, "version": v, "base_version": base,
            "params": params, "physics": physics, "generation_report": None,
            "files": {"stl": f"v{v}.stl", "step": None, "model_params": None}, "created_at": ago(days=4 - v)}


P1 = {"product_id": "engine_assembly", "thrust_N": 1500, "Pc_MPa": 2.0, "fuel": "ethanol", "oxidizer": "lox", "OF_ratio": 1.4,
      "expansion_ratio": 4.0, "material": "inconel718", "cooling_channels": {"count": 24, "width_mm": 1.0}}
P2 = {**P1, "thrust_N": 1800, "material": "alsi10mg"}
P3 = {**P2, "thrust_N": 2000, "Pc_MPa": 2.5, "cooling_channels": {"count": 32, "width_mm": 1.0}}
PH2 = {"T_chamber_K": 3150, "sigma_vm_MPa": 180, "t_wall_mm": 1.5, "Isp_vac_s": 262.4}
PH3 = {"T_chamber_K": 3230, "sigma_vm_MPa": 205.5, "t_wall_mm": 1.5, "Isp_vac_s": 268.1}
CAPS = {"products": [{"id": "engine_assembly", "label": "Камера ЖРД", "fields": [
    {"key": "thrust_N", "label": "Тяга", "type": "number", "required": True, "unit": "Н"},
    {"key": "Pc_MPa", "label": "Давление в камере", "type": "number", "required": True, "unit": "МПа"},
    {"key": "material", "label": "Материал", "type": "enum", "required": False},
    {"key": "count", "label": "Число каналов охлаждения", "type": "integer", "required": False},
]}]}


class CompareMock(SiteMock):
    def __init__(self, single=False, **kw):
        super().__init__(stl_path=STL, **kw)
        self.v2 = scaled_stl(self.stl, 1.05, 1.05, 0.9)
        self.fail_v1 = True
        self.single = single

    def handle(self, route):
        path = re.sub(r"^/api", "", route.request.url.split("zapusk.io", 1)[1].split("?")[0])
        if path == "/conversations/c-chamber/cad":
            items = [cad_state(3, 2, P3, PH3)] if self.single else [cad_state(3, 2, P3, PH3), cad_state(2, 1, P2, PH2), cad_state(1, None, P1, None)]
            return self.ok(route, {"items": items, "current_version": 3})
        if path == "/capabilities":
            return self.ok(route, CAPS)
        if path == "/conversations/c-chamber/cad/2/download" and "format=stl" in route.request.url:
            return route.fulfill(status=200, body=self.v2, headers={"Content-Type": "model/stl"})
        if path == "/conversations/c-chamber/cad/1/download" and "format=stl" in route.request.url and self.fail_v1:
            return route.fulfill(status=500, body="boom")
        return super().handle(route)


# Доля «оранжевых» пикселей холста (вторая версия)
ORANGE = """() => {
  const src = document.querySelector('[role=dialog] canvas');
  const c = document.createElement('canvas'); c.width = 200; c.height = 150;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0, 200, 150);
  const d = g.getImageData(0, 0, 200, 150).data; let o = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 100 && d[i] > 150 && d[i] - d[i + 2] > 70 && d[i + 1] > 60) o++;
  return o / (200 * 150);
}"""


def new_page(browser, viewport="desktop", theme="light", lang="ru", single=False):
    ctx = browser.new_context(viewport=VIEWPORTS[viewport], device_scale_factor=1, color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock = CompareMock(single=single)
    mock.install(page)
    return page, mock, errors


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"))


def camera(page):
    """Положение камеры по изображению холста: при той же камере кадр совпадает почти побайтно"""
    return page.evaluate("() => document.querySelector('[role=dialog] canvas').toDataURL().length")


def open_tab(page, dialog, name="Сравнение версий"):
    dialog.get_by_role("tab", name=name).click()
    panel = dialog.locator("[data-studio-panel='compare']")
    expect(panel.get_by_test_id("compare-panel")).to_be_visible(timeout=15000)
    return panel


def check(page, dialog, panel, viewport, theme, mock):
    expect(panel.locator("#compare-version")).to_have_value("2")
    geo = panel.get_by_test_id("compare-geometry")
    expect(geo).to_be_visible(timeout=15000)
    page.wait_for_timeout(500)
    assert page.evaluate(ORANGE) > 0.005, page.evaluate(ORANGE)
    expect(dialog.get_by_test_id("compare-key")).to_contain_text("v3 · текущая")
    # v2 — X/Y × 1.05, Z × 0.9 → у v3 X меньше, Z больше
    expect(geo.locator("[data-row=x]")).to_contain_text("−")
    expect(geo.locator("[data-row=z]")).to_contain_text("+")
    expect(geo.locator("[data-row=z]")).to_contain_text("%")
    expect(geo.locator("[data-row=triangles]")).to_contain_text("—")
    expect(panel.get_by_test_id("compare-changed")).to_contain_text("Изменено 6 из")
    table = panel.get_by_test_id("compare-params-table")
    expect(table.locator("[data-param=thrust_N]")).to_contain_text("Тяга, Н")
    expect(table.locator("[data-param=thrust_N]")).to_contain_text("+200")
    expect(table.locator("[data-param=thrust_N]")).to_contain_text("+11,1%")
    expect(table.locator("[data-param='cooling_channels.count']")).to_contain_text("Число каналов охлаждения")
    expect(table.locator("[data-param=sigma_vm_MPa]")).to_contain_text("расчёт")
    expect(table.locator("[data-param=fuel]")).to_have_count(0)
    shot(page, f"compare-{viewport}-{theme}-overlay")

    panel.get_by_text("Только изменённые").click()
    expect(table.locator("[data-param=fuel]")).to_have_count(1)
    panel.get_by_text("Только изменённые").click()

    panel.locator("#compare-align").select_option("center")
    panel.get_by_role("radio", name="Рядом").click()
    expect(panel.get_by_role("radio", name="Рядом")).to_have_attribute("aria-checked", "true")
    expect(dialog.get_by_test_id("compare-key")).to_have_count(0)
    page.wait_for_timeout(500)
    expect(dialog.get_by_test_id("compare-tag-other")).to_have_css("opacity", "1")
    expect(dialog.get_by_test_id("compare-tag-main")).to_have_css("opacity", "1")
    shot(page, f"compare-{viewport}-{theme}-side")

    if viewport == "desktop" and theme == "light":
        # Недоступная версия: ошибка, второй модели нет; после «Повторить» — загрузилась
        panel.locator("#compare-version").select_option("1")
        expect(panel.get_by_role("alert")).to_contain_text("Не удалось загрузить STL версии v1")
        page.wait_for_timeout(300)
        assert page.evaluate(ORANGE) < 0.001
        mock.fail_v1 = False
        panel.get_by_role("button", name="Повторить").click()
        expect(panel.get_by_role("alert")).to_have_count(0)
        expect(geo).to_be_visible(timeout=15000)
        expect(panel.get_by_test_id("compare-changed")).to_contain_text("Изменено")
        panel.locator("#compare-version").select_option("2")
        expect(geo).to_be_visible(timeout=15000)


def main():
    site_studio.BASE = BASE
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        for viewport in ("desktop", "phone"):
            for theme in ("light", "dark"):
                page, mock, errors = new_page(browser, viewport, theme)
                dialog = open_viewer(page)
                page.wait_for_timeout(500)
                before = camera(page)
                panel = open_tab(page, dialog)
                check(page, dialog, panel, viewport, theme, mock)
                # Закрытие: второй модели и подписей нет, камера на месте
                page.keyboard.press("Escape")
                expect(dialog.locator("[data-studio-panel]")).to_have_count(0)
                expect(dialog.get_by_test_id("compare-tag-main")).to_have_count(0)
                page.wait_for_timeout(800)
                assert page.evaluate(ORANGE) < 0.001, page.evaluate(ORANGE)
                after = camera(page)
                assert abs(after - before) / before < 0.03, (before, after)
                assert not errors, errors
                page.context.close()
                print("ok", viewport, theme)
        page, mock, errors = new_page(browser, "desktop", "light", single=True)
        dialog = open_viewer(page)
        dialog.get_by_role("tab", name="Сравнение версий").click()
        expect(dialog.get_by_test_id("compare-empty")).to_be_visible(timeout=15000)
        assert not errors, errors
        page.context.close()
        print("ok single version")
        for lang, label, key, view in (("en", "Version comparison", "v3 · current", f"3D view of “{TITLE}”"),
                                       ("zh", "版本对比", "v3 · 当前", f"3D 查看“{TITLE}”")):
            page, mock, errors = new_page(browser, "desktop", "light", lang)
            page.goto(BASE + "/profile")
            page.get_by_role("button", name=view).click()
            dialog = page.get_by_role("dialog")
            expect(dialog.locator("canvas")).to_be_visible(timeout=20000)
            dialog.get_by_role("tab", name=label).click()
            expect(dialog.get_by_test_id("compare-key")).to_contain_text(key, timeout=15000)
            page.wait_for_timeout(400)
            shot(page, f"compare-desktop-light-{lang}")
            assert not errors, errors
            page.context.close()
            print("ok", lang)
        browser.close()


if __name__ == "__main__":
    main()
