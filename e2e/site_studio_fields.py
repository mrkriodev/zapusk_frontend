"""Студия, T124: поля результатов поверх модели (цветовая шкала, легенда с единицами, мин/макс).

    npm run build && npx vite preview --port 4199 --strictPort &
    BASE=http://localhost:4199 python3 e2e/site_studio_fields.py [OUT_DIR]

Окно просмотра открывается из «Моих объектов» на мок-API (как e2e/site_studio.py), вкладка «Поля результатов».
Проверки: тестовые данные помечены «не результат расчёта»; модель раскрашена (насыщенность пикселей холста);
легенда в слое поверх холста с единицей, шкалой и отметкой допускаемого; мин/макс с координатами CAD;
пересчёт единиц (MPa → Pa); ручной диапазон и ошибка при неверных границах; значение под курсором;
загрузка JSON zapusk.fields/1 (ошибка формата и рабочий файл e2e/fixtures/fields_chamber.json);
закрытие инструмента возвращает исходный материал модели; переводы en/zh.
Скриншоты 1440 и 390, светлая и тёмная тема.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from selectbox_pick import pick as sb_pick  # noqa: E402
from site_studio import ARGS, TITLE, new_page, open_viewer  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
SAMPLE = Path(__file__).parent / "fixtures" / "fields_chamber.json"

# Средняя насыщенность пикселей модели на холсте (фон прозрачный — не считается)
SATURATION = """() => {
  const src = document.querySelector('[role=dialog] canvas');
  const c = document.createElement('canvas'); c.width = 160; c.height = 120;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0, 160, 120);
  const d = g.getImageData(0, 0, 160, 120).data; let s = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    s += mx ? (mx - mn) / mx : 0; n++; }
  return n ? s / n : null;
}"""


def saturation(page):
    # Кадр WebGL без preserveDrawingBuffer иногда читается пустым — повторяем
    for _ in range(25):
        value = page.evaluate(SATURATION)
        if value is not None:
            return value
        page.wait_for_timeout(200)
    raise AssertionError("canvas пуст")


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"))


def open_fields(page, label="Поля результатов"):
    dialog = open_viewer(page)
    plain = saturation(page)
    dialog.get_by_role("tab", name=label).click()
    panel = dialog.locator("[data-studio-panel='fields']")
    expect(panel.get_by_test_id("fields-panel")).to_be_visible(timeout=15000)
    # T151-12: без результатов расчёта — пустое состояние, тестовые данные только по кнопке, модель не раскрашена
    expect(panel.get_by_test_id("fields-source")).to_contain_text("Поля результатов не загружены")
    expect(dialog.get_by_test_id("field-legend")).to_have_count(0)
    page.wait_for_timeout(300)
    assert abs(saturation(page) - plain) < 0.05, "без данных модель не раскрашивается"
    dark = page.evaluate("getComputedStyle(document.body).backgroundColor").replace(" ", "") not in ("rgb(255,255,255)", "rgba(0,0,0,0)")
    shot(page, f"fields-empty-{page.viewport_size['width']}-{'dark' if dark else 'light'}")
    panel.get_by_test_id("fields-show-test").click()
    expect(dialog.locator("[data-viewer-overlay] [data-testid=field-legend]")).to_be_visible()
    page.wait_for_timeout(500)
    return dialog, panel, plain


def full_check(page):
    dialog, panel, plain = open_fields(page)
    legend = dialog.get_by_test_id("field-legend")
    expect(panel.get_by_test_id("fields-source")).to_contain_text("Тестовые данные — не результат расчёта")
    expect(legend).to_contain_text("Температура")
    expect(legend).to_contain_text("Единица: °C")
    expect(legend).to_contain_text("Тестовые данные")
    colored = saturation(page)
    assert colored > plain + 0.15, (plain, colored)
    stats = panel.get_by_test_id("fields-stats")
    expect(stats).to_contain_text("Мин.")
    expect(stats).to_contain_text("X ")

    # Напряжения: единица, отметка допускаемого, пересчёт в Pa
    panel.locator("#fields-field").select_option("von_mises")
    expect(legend).to_contain_text("Единица: MPa")
    expect(legend.get_by_test_id("legend-limit")).to_have_count(1)
    expect(stats).to_contain_text("Допускаемое")
    expect(stats).to_contain_text("230 MPa")
    sb_pick(page, panel.locator("#fields-unit"), "Pa")  # свой список мышью
    expect(legend).to_contain_text("Единица: Pa")
    expect(stats).not_to_contain_text("MPa")
    panel.locator("#fields-unit").select_option("MPa")

    # Ручной диапазон
    panel.locator("#fields-range").select_option("manual")
    inputs = panel.locator("input[inputmode=decimal]")
    inputs.nth(0).fill("300")
    inputs.nth(1).fill("100")
    expect(panel).to_contain_text("Нижняя граница должна быть меньше верхней")
    inputs.nth(0).fill("50")
    expect(panel).not_to_contain_text("Нижняя граница должна быть меньше верхней")
    expect(legend).to_contain_text("50")
    panel.locator("#fields-range").select_option("auto")
    panel.locator("#fields-bands").select_option("0")

    # Знакопеременное поле — шкала холодно–тепло
    panel.locator("#fields-field").select_option("ux")
    expect(panel.locator("#fields-colormap")).to_have_value("coolwarm")
    panel.locator("#fields-field").select_option("von_mises")

    # Значение под курсором
    box = dialog.locator("canvas").bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.wait_for_timeout(300)
    page.mouse.move(box["x"] + box["width"] / 2 + 2, box["y"] + box["height"] / 2 + 2)
    expect(panel.get_by_test_id("fields-probe")).to_contain_text("MPa", timeout=5000)
    expect(dialog.get_by_test_id("fields-probe-tip")).to_be_visible()
    # Подсказка ставится общим разнесением подписей: у курсора (над ним, а если там легенда — рядом), не на легенде
    page.wait_for_timeout(200)
    tip = dialog.get_by_test_id("fields-probe-tip").bounding_box()
    leg = dialog.get_by_test_id("field-legend").bounding_box()
    cx, cy = box["x"] + box["width"] / 2 + 2, box["y"] + box["height"] / 2 + 2
    assert abs(tip["x"] + tip["width"] / 2 - cx) < 120 and abs(tip["y"] + tip["height"] / 2 - cy) < 120, (tip, cx, cy)
    assert not (tip["x"] < leg["x"] + leg["width"] and tip["x"] + tip["width"] > leg["x"]
                and tip["y"] < leg["y"] + leg["height"] and tip["y"] + tip["height"] > leg["y"]), (tip, leg)
    return dialog, panel, plain


def upload_check(page, dialog, panel):
    file_input = panel.get_by_test_id("fields-file")
    file_input.set_input_files(files=[{"name": "bad.json", "mimeType": "application/json",
                                       "buffer": json.dumps({"format": "zapusk.fields/1", "mesh": {"triangles": 5},
                                                             "source": {"kind": "fem"},
                                                             "fields": [{"name": "T", "unit": "K", "location": "vertex", "values": [1, 2]}]}).encode()}])
    expect(panel.get_by_test_id("fields-error")).to_contain_text("для vertex нужно")
    file_input.set_input_files(files=[{"name": "broken.json", "mimeType": "application/json", "buffer": b"{oops"}])
    expect(panel.get_by_test_id("fields-error")).to_contain_text("корректным JSON")
    # Только поля по точкам: mesh.triangles не указан, общие points на верхнем уровне (как отдаёт T103)
    sample = json.loads(SAMPLE.read_text(encoding="utf-8"))
    pts = sample["fields"][0]
    shared = {"format": "zapusk.fields/1", "mesh": {"conversation_id": "c-chamber", "version": 3},
              "source": {"kind": "fem", "solver": "CalculiX 2.21", "run_id": "fem-1"}, "points": pts["points"],
              "points_count": len(pts["values"]),
              "fields": [{"id": "p", "name": "Давление на стенку", "quantity": "pressure", "unit": "MPa", "location": "points", "values": pts["values"]},
                         {"id": "p2", "name": "Давление ×2", "quantity": "pressure", "unit": "MPa", "location": "points", "values": [v * 2 for v in pts["values"]]}]}
    file_input.set_input_files(files=[{"name": "fem.json", "mimeType": "application/json", "buffer": json.dumps(shared).encode()}])
    expect(panel.get_by_test_id("fields-error")).to_have_count(0)
    expect(panel.get_by_test_id("fields-source")).to_contain_text("Расчёт МКЭ · CalculiX 2.21")
    panel.locator("#fields-field").select_option("p2")
    expect(dialog.get_by_test_id("field-legend")).to_contain_text("Давление ×2")
    file_input.set_input_files(str(SAMPLE))
    expect(panel.get_by_test_id("fields-error")).to_have_count(0)
    expect(panel.get_by_test_id("fields-source")).to_contain_text("Импорт из файла")
    expect(panel.get_by_test_id("fields-source")).to_contain_text("fields_chamber.json")
    expect(dialog.get_by_test_id("field-legend")).to_contain_text("Давление на стенку")
    expect(dialog.get_by_test_id("field-legend")).not_to_contain_text("Тестовые данные")
    panel.locator("#fields-field").select_option("sf")
    expect(dialog.get_by_test_id("field-legend")).to_contain_text("Безразмерная величина")
    panel.get_by_role("button", name="Тестовые данные").click()
    expect(panel.get_by_test_id("fields-source")).to_contain_text("Тестовые данные")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        for viewport in ("desktop", "phone"):
            for theme in ("light", "dark"):
                page, mock, errors = new_page(browser, viewport, theme)
                dialog, panel, plain = full_check(page)
                shot(page, f"fields-{viewport}-{theme}-stress")
                panel.locator("#fields-field").select_option("temperature")
                panel.locator("#fields-bands").select_option("10")
                page.mouse.move(5, 5)
                page.wait_for_timeout(400)
                shot(page, f"fields-{viewport}-{theme}-temperature")
                if viewport == "desktop" and theme == "light":
                    upload_check(page, dialog, panel)
                    panel.locator("#fields-field").select_option("ux")
                    page.wait_for_timeout(300)
                    shot(page, f"fields-{viewport}-{theme}-signed")
                # Закрытие инструмента: материал модели возвращается, легенды нет
                page.keyboard.press("Escape")
                expect(dialog.locator("[data-studio-panel]")).to_have_count(0)
                expect(dialog.get_by_test_id("field-legend")).to_have_count(0)
                page.wait_for_timeout(400)
                after = saturation(page)
                if abs(after - plain) >= 0.05:
                    shot(page, f"debug-closed-{viewport}-{theme}")
                assert abs(after - plain) < 0.05, (plain, after)
                assert not errors, errors
                page.context.close()
                print("ok", viewport, theme, f"saturation {plain:.2f} → restored {after:.2f}")
        for lang, label, unit, view in (("en", "Result fields", "Unit: °C", f"3D view of “{TITLE}”"),
                                        ("zh", "结果场", "单位：°C", f"3D 查看“{TITLE}”")):
            page, mock, errors = new_page(browser, "desktop", "light", lang)
            page.goto(BASE + "/profile")
            page.get_by_role("button", name=view).click()
            dialog = page.get_by_role("dialog")
            expect(dialog.locator("canvas")).to_be_visible(timeout=20000)
            dialog.get_by_role("tab", name=label).click()
            expect(dialog.get_by_test_id("fields-source")).to_contain_text({"en": "Result fields are not loaded", "zh": "结果场未加载"}[lang], timeout=15000)
            dialog.get_by_test_id("fields-show-test").click()
            expect(dialog.get_by_test_id("field-legend")).to_contain_text(unit, timeout=15000)
            page.wait_for_timeout(400)
            shot(page, f"fields-desktop-light-{lang}")
            assert not errors, errors
            page.context.close()
            print("ok", lang)
        browser.close()


if __name__ == "__main__":
    main()
