"""ZAP-006: список обязательных полей прокладки, старый и новый контракт каталога."""
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from t218_poll_common import BASE, CAPS, CONV, Mock
from ui_common import check_layout, ui_page

FIELDS = {
    "bore_diameter": "Диаметр центрального отверстия",
    "body_diameter": "Наружный диаметр корпуса",
    "plate_thickness": "Толщина детали",
    "bolt_circle": "Диаметр окружности болтов",
    "n_bolts": "Количество болтов",
    "bolt_hole_diameter": "Диаметр отверстия под болт",
}


class Gasket(Mock):
    def __init__(self, required):
        super().__init__()
        self.messages = []
        self.product = dict(id="flat_gasket", label="Прокладка плоская", input_policy="required_fields",
                            result_kind="cad", supports_fem=False, fields=[
                                dict(key=k, label=v, required=required, type="integer" if k == "n_bolts" else "number")
                                for k, v in FIELDS.items()])

    def handle(self, route):
        if urlsplit(route.request.url).path.endswith("/capabilities"):
            return self.ok(route, {"products": [*CAPS["products"], self.product]})
        return super().handle(route)


def check(browser, width, required):
    with ui_page(browser, Gasket(required), width=width, theme="dark" if width == 390 else "light",
                 allow_unmatched=(r"^/trial$", r"^/params/glossary$")) as page:
        page.goto(f"{BASE}/lab?conversation={CONV}")
        page.get_by_role("button", name="Прокладка плоская").first.click()
        panel = page.locator("details").filter(has=page.get_by_text("Параметры: Прокладка плоская", exact=True)).first
        expect(panel).to_be_visible()
        expect(panel.get_by_text("Обязательно", exact=True)).to_have_count(6 if required else 0)
        if not required:
            panel.get_by_text("Дополнительные параметры", exact=True).click()
        for label in FIELDS.values():
            expect(panel.get_by_text(label, exact=True)).to_be_visible()
        check_layout(page, "flat_gasket")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for w in (390, 1440):
            for enabled in (False, True):
                check(browser, w, enabled)
                print("ok", w, enabled)
        browser.close()
