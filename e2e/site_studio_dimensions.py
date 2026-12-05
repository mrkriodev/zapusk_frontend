"""Студия, T126: размеры и допуски техпаспорта 12.9 поверх модели с подтверждением и исправлением.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_studio_dimensions.py [OUT_DIR]     # BASE=http://localhost:4173

Мок — контракт бэка #51 (dev-manager/drafts/studio/backend-contract.md):
GET  /conversations/{id}/cad/{v}/passport/dimensions?lang=ru|en|zh → {version, source, items[]}
PATCH …/passport/dimensions/{dim_id} {action: confirm|correct|reset, value?, tol_plus?, tol_minus?} → элемент.

1. Вкладка «Размеры и допуски»: список, «Проверено 0 из 5», подписи размеров с привязкой на модели, метка «stale».
   Скриншоты 1440 и 390, светлая и тёмная тема.
2. Подтвердить → PATCH confirm; Исправить (значение и допуски) → PATCH correct; неверные числа — «Сохранить» недоступна;
   Сбросить → PATCH reset; щелчок по подписи на модели выделяет строку.
3. Версия без чертежа (items []) и старый сервер (404) — понятный текст; английский интерфейс — lang=en и перевод.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_studio_mock import PlanMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
TITLE = "Камера сгорания ЖРД 2 кН"
PRO = {**USER, "plan": "PRO", "studio": {"lightweight_only": False, "can_download": True, "enforce": False}}


def dim(id_, name, kind, nominal, anchor=None, stale=False, unit="mm"):
    return {"id": id_, "name": name, "kind": kind, "unit": unit, "nominal_mm": nominal, "tol_plus_mm": None, "tol_minus_mm": None,
            "anchor": anchor, "status": "extracted", "source": f"model_params:{id_}", "method": "generator",
            "corrected_value": None, "updated_by": None, "updated_at": None, "stale": stale}


# Тестовая камера: Ø60 цилиндр до z=60, горло Ø24 на z=112, срез сопла Ø80 на z=185
def sample_dims():
    return [
        dim("chamber.diameter", "Камера — диаметр", "diameter", 60.0, {"a": [-30, 0, 30], "b": [30, 0, 30]}),
        dim("throat.diameter", "Горло — диаметр", "diameter", 24.0, {"a": [-12, 0, 112], "b": [12, 0, 112]}),
        dim("nozzle.exit.diameter", "Срез сопла — диаметр", "diameter", 80.0, {"a": [-40, 0, 185], "b": [40, 0, 185]}, stale=True),
        dim("chamber.length", "Камера — длина", "linear", 185.0),
        dim("nozzle.half_angle", "Сопло — полуугол раскрытия", "angle", 15.0, unit="deg"),
    ]


class DimMock(PlanMock):
    def __init__(self, user, dims=None, missing=False):
        super().__init__(user)
        self.dims = sample_dims() if dims is None else dims
        self.missing = missing
        self.patches = []
        self.queries = []
        self.drop_get = 0  # T151-12: столько первых GET обрываются (нет ответа сервера)

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        query = req.url.split("?", 1)[1] if "?" in req.url else ""
        m = re.fullmatch(r"/conversations/[^/]+/cad/(\d+)/passport/dimensions(?:/([^/]+))?", path)
        if not m:
            return super().handle(route)
        self.queries.append((req.method, path, query))
        if self.missing:
            return self.err(route, 404, "not_found", "Not Found")
        if req.method == "GET" and self.drop_get:
            self.drop_get -= 1
            return route.abort("timedout")
        if req.method == "GET":
            return self.ok(route, {"version": int(m.group(1)), "source": "model_params" if self.dims else None, "items": self.dims})
        body = json.loads(req.post_data or "{}")
        self.patches.append((m.group(2), body))
        item = next((d for d in self.dims if d["id"] == m.group(2)), None)
        if not item:
            return self.err(route, 404, "dimension_not_found", "Размер не найден")
        action = body.get("action")
        if action == "correct" and not (isinstance(body.get("value"), (int, float)) and body["value"] > 0):
            return self.err(route, 422, "value_required", "Нужно значение")
        if action == "reset":
            item.update(status="extracted", corrected_value=None, tol_plus_mm=None, tol_minus_mm=None, updated_by=None, updated_at=None)
        else:
            item.update(status="confirmed" if action == "confirm" else "corrected",
                        corrected_value=body.get("value") if action == "correct" else None,
                        tol_plus_mm=body.get("tol_plus"), tol_minus_mm=body.get("tol_minus"), stale=False,
                        updated_by={"user_id": "u1", "name": "Алексей Смирнов", "anonymous": False}, updated_at="2026-12-03T09:30:00Z")
        return self.ok(route, item)


def new_page(browser, mock, width=1440, height=900, dark=False, lang="ru"):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = f"localStorage.setItem('zapusk.lang','{lang}');"
    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(PRO, ensure_ascii=False)
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/profile")
    return page, errors


def open_tool(page, view_name=f"Просмотр 3D модели «{TITLE}»", tab="Размеры и допуски"):
    page.get_by_role("button", name=view_name).click()
    dlg = page.get_by_role("dialog")
    expect(dlg.locator("canvas")).to_be_visible(timeout=20000)
    tab_btn = dlg.locator('[data-studio-tool="dimensions"]')
    expect(tab_btn).to_be_enabled(timeout=20000)
    expect(tab_btn).to_have_text(tab)
    tab_btn.click()
    return dlg


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Список и подписи на модели
    for width, height in ((1440, 900), (390, 844)):
        for dark in (False, True):
            mock = DimMock(PRO)
            page, errors = new_page(browser, mock, width, height, dark)
            dlg = open_tool(page)
            panel = dlg.locator("[data-dimensions-panel]")
            expect(panel.locator("[data-dimensions-summary]")).to_have_text("Проверено 0 из 5")
            expect(panel.locator("[data-dimension-row]")).to_have_count(5)
            expect(panel.locator('[data-dimension-row="throat.diameter"] [data-dimension-value]')).to_have_text("Ø 24,00 мм")
            expect(panel.locator('[data-dimension-row="nozzle.half_angle"] [data-dimension-value]')).to_have_text("15,0°")
            expect(panel.locator('[data-dimension-row="nozzle.exit.diameter"] [data-dimension-stale]')).to_be_visible()
            expect(panel.locator('[data-dimension-row="chamber.length"]')).to_contain_text("Без привязки к модели")
            expect(dlg.locator("[data-dimension-label]")).to_have_count(3)
            expect(dlg.locator('[data-dimension-label="throat.diameter"]')).to_be_visible()
            assert any("lang=ru" in q for (_, _, q) in mock.queries), mock.queries
            page.wait_for_timeout(900)
            page.screenshot(path=str(OUT / f"t126_{width}_{'dark' if dark else 'light'}.png"))
            assert not errors, errors
            page.context.close()
    print("OK 1: список, подписи на модели, stale")

    # 2. Подтвердить, исправить, сбросить
    mock = DimMock(PRO)
    page, errors = new_page(browser, mock)
    dlg = open_tool(page)
    panel = dlg.locator("[data-dimensions-panel]")
    throat = panel.locator('[data-dimension-row="throat.diameter"]')
    throat.get_by_role("button", name="Подтвердить «Горло — диаметр»").click()
    expect(throat).to_have_attribute("data-status", "confirmed")
    expect(throat).to_contain_text("Подтверждено")
    expect(throat).to_contain_text("Алексей Смирнов")
    expect(panel.locator("[data-dimensions-summary]")).to_have_text("Проверено 1 из 5")
    assert mock.patches[-1] == ("throat.diameter", {"action": "confirm", "tol_plus": None, "tol_minus": None}), mock.patches

    length = panel.locator('[data-dimension-row="chamber.length"]')
    length.get_by_role("button", name="Исправить «Камера — длина»").click()
    value = length.get_by_label("Значение, мм")
    expect(value).to_have_value("185")
    value.fill("0")
    expect(length.get_by_role("button", name="Сохранить")).to_be_disabled()
    expect(length).to_contain_text("Проверьте числа")
    value.fill("182,5")
    length.get_by_label("Допуск +").fill("0,1")
    length.get_by_label("Допуск −").fill("0,05")
    length.get_by_role("button", name="Сохранить").click()
    expect(length).to_have_attribute("data-status", "corrected")
    expect(length.locator("[data-dimension-value]")).to_have_text("182,50 мм")
    expect(length.locator("[data-dimension-tolerance]")).to_have_text("+0,10 / −0,05")
    expect(length).to_contain_text("185,00 мм")
    assert mock.patches[-1] == ("chamber.length", {"action": "correct", "value": 182.5, "tol_plus": 0.1, "tol_minus": 0.05}), mock.patches

    # Тот же номинал с допусками — подтверждение с допусками; ±, если допуски равны
    chamber = panel.locator('[data-dimension-row="chamber.diameter"]')
    chamber.get_by_role("button", name="Исправить «Камера — диаметр»").click()
    chamber.get_by_label("Допуск +").fill("0,2")
    chamber.get_by_label("Допуск −").fill("0,2")
    chamber.get_by_role("button", name="Сохранить").click()
    expect(chamber.locator("[data-dimension-tolerance]")).to_have_text("±0,20")
    assert mock.patches[-1] == ("chamber.diameter", {"action": "confirm", "tol_plus": 0.2, "tol_minus": 0.2}), mock.patches
    expect(dlg.locator('[data-dimension-label="chamber.diameter"]')).to_have_text("Ø 60,00 мм ±0,20")
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / "t126_1440_light_edited.png"))

    length.get_by_role("button", name="Сбросить «Камера — длина»").click()
    expect(length).to_have_attribute("data-status", "extracted")
    expect(length.locator("[data-dimension-value]")).to_have_text("185,00 мм")
    assert mock.patches[-1] == ("chamber.length", {"action": "reset"}), mock.patches
    expect(panel.locator("[data-dimensions-summary]")).to_have_text("Проверено 2 из 5")

    exit_row = panel.locator('[data-dimension-row="nozzle.exit.diameter"]')
    dlg.locator('[data-dimension-label="nozzle.exit.diameter"]').click()
    expect(exit_row).to_have_class(re.compile("ring-danger"))

    panel.get_by_label("Показывать размеры на модели").uncheck()
    expect(dlg.locator("[data-dimension-label]")).to_have_count(0)
    dlg.get_by_role("button", name="Закрыть инструмент").click()
    expect(dlg.locator("[data-dimensions-panel]")).to_have_count(0)
    expect(dlg.locator("[data-dimension-label]")).to_have_count(0)
    assert not errors, errors
    page.context.close()
    print("OK 2: подтвердить, исправить, сбросить, выделение по подписи")

    # 3. Без чертежа, старый сервер, английский
    mock = DimMock(PRO, dims=[])
    page, errors = new_page(browser, mock)
    dlg = open_tool(page)
    expect(dlg.get_by_role("status").filter(has_text="нет чертежа")).to_be_visible()
    page.context.close()
    mock = DimMock(PRO, missing=True)
    page, errors = new_page(browser, mock)
    dlg = open_tool(page)
    expect(dlg.get_by_text("Для этой версии размеров техпаспорта нет.")).to_be_visible()
    page.context.close()
    # T151-12: сервер не ответил — вместо вечного спиннера понятная ошибка и «Повторить»
    mock = DimMock(PRO)
    mock.drop_get = 1
    page, errors = new_page(browser, mock)
    dlg = open_tool(page)
    expect(dlg.get_by_role("status").filter(has_text="Нет связи с сервером — размеры не загрузились.")).to_be_visible(timeout=10000)
    page.screenshot(path=str(OUT / "dimensions-no-answer-1440.png"))
    dlg.locator("[data-dimensions-retry]").click()
    expect(dlg.locator("[data-dimensions-summary]")).to_have_text("Проверено 0 из 5")
    page.context.close()
    mock = DimMock(PRO)
    page, errors = new_page(browser, mock, lang="en")
    dlg = open_tool(page, view_name=f"3D view of “{TITLE}”", tab="Dimensions & tolerances")
    expect(dlg.locator("[data-dimensions-summary]")).to_have_text("Checked 0 of 5")
    expect(dlg.locator('[data-dimension-row="throat.diameter"] [data-dimension-value]')).to_have_text("Ø 24.00 mm")
    assert any("lang=en" in q for (_, _, q) in mock.queries), mock.queries
    assert not errors, errors
    page.context.close()
    print("OK 3: без чертежа, старый сервер, английский")
    browser.close()
print("OK: site_studio_dimensions")
