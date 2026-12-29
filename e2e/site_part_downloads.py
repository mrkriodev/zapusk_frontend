"""«Детали по отдельности» в списке моделей чата: состав версии, STEP/STL части (frame=part), отказ — текстом сайта на языке интерфейса.

    npx vite build && npx vite preview --port 4173 &
    BASE=http://localhost:4173 python3 e2e/site_part_downloads.py [OUT_DIR]

Только моки. 1. Список: режущих тел нет, про насосный агрегат — строка. 2. Скачивание: адрес с frame=part, имя файла — по части.
3. Отказ 409 и 403: свой текст с названием детали, ru/en/zh. Старая версия: «Пересоберите модель» вместо кнопок. 4. Ошибка списка и «Повторить». 5. en и zh, телефон.
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_ui_a11y import Mock as Mock, new_page, close  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=10_000)
REFUSAL = "Деталь «fuel_valve» нельзя вынуть из сборки отдельной деталью: сетка не замкнута."
IDS = [("injector_head", "Головка форсуночная"), ("cooling_jacket", "Рубашка охлаждения"), ("cooling_grooves", "cooling_grooves"),
       ("cooling_inlet_bore", "cooling_inlet_bore"), ("cooling_inlet_collector", "cooling_inlet_collector"),
       ("fuel_head_header", "fuel_head_header"), ("fuel_valve", "fuel_valve"),
       ("oxidizer_pump", "oxidizer_pump"), ("tna_bracket", "tna_bracket")]


class PartsMock(Mock):
    def __init__(self):
        super().__init__()
        self.fail_list = 0
        self.rebuild = None  # False — пересборка файлов деталей не даст
        self.prepared = None  # None — поля в ответе нет (старый сервер)
        self.parts = []

    def route_any(self, route):
        url = route.request.url
        if re.search(r"/cad/1/composition", url):
            if self.fail_list:
                self.fail_list -= 1
                return self.err(route, 500, "boom")
            nodes = [{"id": f"part:{i}", "label": label, "type": "component", "built": True, "count": None, "children": [],
                      "files": {"step": "x", "stl": "x", "model_params": "x"}} for i, label in IDS]
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"version": 1, "available": True,
                **({} if self.prepared is None else {"parts_prepared": self.prepared, "parts_rebuild": self.rebuild}), "nodes": [
                {"id": "group:other", "label": "Прочее", "type": "group", "built": None, "count": None, "files": {}, "children": nodes}]}))
        m = re.search(r"/cad/1/components/([^/]+)/download\?(.+)", url)
        if m:
            self.parts.append((m.group(1), m.group(2)))
            if m.group(1) == "fuel_head_header":
                return route.fulfill(status=403, content_type="application/json",
                                     body=json.dumps({"detail": {"code": "part_closed", "message": REFUSAL}}))
            if m.group(1) == "fuel_valve":
                return route.fulfill(status=409, content_type="application/json",
                                     body=json.dumps({"detail": {"code": "part_not_extractable", "message": REFUSAL}}))
            return route.fulfill(status=200, body=b"ISO-10303-21;", headers={"Content-Type": "model/step", "Content-Disposition": 'attachment; filename="part_v1.step"'})
        m = re.search(r"/api/conversations/([^/?]+)/cad(?:\?|$)", url)
        if m and route.request.method == "GET":
            cid = m.group(1)
            item = {"id": f"cad-{cid}-1", "conversation_id": cid, "message_id": f"m-{cid}-1", "version": 1, "base_version": None,
                    "params": {}, "physics": None, "generation_report": {"requested_params": {}, "applied_params": {}},
                    "files": {f: f"/conversations/{cid}/cad/1/download?format={f}" for f in ("stl", "step")}, "formats": ["stl", "step"], "source": "kernel", "created_at": "2026-12-29T10:00:00Z", "compare": None}
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"items": [item], "current_version": 1}))
        return super().route_any(route)


def open_list(page, mobile=False):
    page.goto(page.base + "/lab")
    if mobile:
        page.get_by_role("button", name="Открыть панель").first.click()
    row = page.locator("li[title^='Кронштейн маховика']:visible").first
    row.wait_for()
    page.wait_for_timeout(300)
    row.hover()
    row.get_by_label(re.compile("Показать сгенерированные модели|generated models|模型", re.I)).first.press("Enter")
    toggle = page.get_by_role("dialog").locator("button[aria-expanded]")
    expect(toggle).to_have_attribute("aria-expanded", "false")
    toggle.click()
    return page.get_by_role("dialog")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        mock = PartsMock()
        page = new_page(browser, mock)
        dlg = open_list(page)
        rows = dlg.locator("li[data-part]")
        expect(rows).to_have_count(4)
        assert [r.get_attribute("data-part") for r in rows.all()] == ["injector_head", "cooling_jacket", "fuel_head_header", "fuel_valve"]
        expect(rows.nth(2)).to_contain_text("Коллектор горючего у головки")
        expect(dlg.get_by_text("Части насосного агрегата отдельно пока не отдаются.")).to_be_visible()
        with page.expect_download() as d:
            dlg.get_by_role("button", name="Скачать STEP: Форсуночная головка").click()
        assert d.value.suggested_filename == "injector_head_v1.step", d.value.suggested_filename
        assert mock.parts == [("injector_head", "format=step&frame=part&lang=ru")], mock.parts
        dlg.get_by_role("button", name="Скачать STL: Клапан горючего").click()
        expect(dlg.get_by_role("alert")).to_contain_text("«Клапан горючего» нельзя выгрузить отдельным файлом из этой версии. Скачайте сборку целиком.")
        page.screenshot(path=str(OUT / "parts_1440.png"))
        close(page)

        mock = PartsMock()
        mock.fail_list = 1
        page = new_page(browser, mock)
        dlg = open_list(page)
        expect(dlg.get_by_role("alert")).to_contain_text("Не удалось загрузить список деталей.")
        dlg.get_by_role("button", name="Повторить").click()
        expect(dlg.locator("li[data-part]")).to_have_count(4)
        close(page)

        for lang, title in (("en", "Fuel manifold at the injector"), ("zh", "喷注器燃料集液器")):
            page = new_page(browser, PartsMock(), lang=lang)
            dlg = open_list(page)
            expect(dlg.get_by_text(title)).to_be_visible()
            assert not re.search("[А-Яа-я]", dlg.locator("ul").inner_text()), dlg.locator("ul").inner_text()
            for part in ("fuel_head_header", "fuel_valve"):
                dlg.locator(f"li[data-part={part}] button").first.click()
            expect(dlg.get_by_role("alert")).to_have_count(2)
            for alert in dlg.get_by_role("alert").all():
                assert not re.search("[А-Яа-я]", alert.inner_text()), alert.inner_text()
            close(page)

        for lang, rebuild, text in (("ru", True, "Пересоберите модель, чтобы скачать детали отдельно."), ("en", None, "Rebuild the model to download parts separately."),
                                    ("zh", True, "请重新构建模型以单独下载零件。"),
                                    ("ru", False, "Для этой модели отдельные детали не готовятся. Скачайте модель целиком."),
                                    ("en", False, "Separate parts are not prepared for this model. Download the whole model."),
                                    ("zh", False, "此模型不提供单独零件，请下载完整模型。")):
            mock = PartsMock()
            mock.prepared, mock.rebuild = False, rebuild
            page = new_page(browser, mock, **({} if lang == "ru" else {"lang": lang}))
            dlg = open_list(page)
            expect(dlg.get_by_test_id("parts-rebuild")).to_have_text(text)
            expect(dlg.locator("li[data-part]")).to_have_count(0)
            expect(dlg.get_by_role("alert")).to_have_count(0)
            assert mock.parts == []
            if lang == "ru":
                page.screenshot(path=str(OUT / f"parts_old_{rebuild}_1440.png"))
            close(page)

        mock = PartsMock()
        mock.prepared = True
        page = new_page(browser, mock)
        expect(open_list(page).locator("li[data-part]")).to_have_count(4)
        close(page)

        page = new_page(browser, PartsMock(), width=390, theme="dark")
        dlg = open_list(page, mobile=True)
        expect(dlg.locator("li[data-part]")).to_have_count(4)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.screenshot(path=str(OUT / "parts_390.png"))
        close(page)
        browser.close()
        print("OK: список деталей, скачивание, отказ, повтор, языки, телефон")


if __name__ == "__main__":
    main()
