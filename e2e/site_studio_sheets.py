"""С1: режим «Лист» в Студии из «Моих файлов», на мок-API (контракт zapusk: GET /passport с read и has_thumbnail,
GET /thumbnail, таблица «Спецификация» с последним столбцом «Раздел» — имена согласованы с бэкендом 26.12).

    VITE_USER_FILES_ENABLED=1 VITE_PART_PASSPORT_ENABLED=1 VITE_STUDIO_SHEETS_ENABLED=1 npx vite build --outDir dist-studio-sheets
    npx vite preview --outDir dist-studio-sheets --port 4179 &
    python3 e2e/site_studio_sheets.py [OUT_DIR]

Фикстуры — те же, что у «Технического паспорта» (e2e/fixtures/d2: настоящий ответ сервера для flange_gost.dxf).

Сценарии:
  A. Кнопка «В Студии» у DXF и STL, у записки DOCX — нет. DXF открывается на «Листе» без переключателя (3D у чертежа нет).
  B. Рамка ⌀50 H7 → карточка: номинал, посадка, источник, уверенность; «Подтвердить» → POST /values {value_id},
     surface: "studio_sheet" (паспорт поле не шлёт — site_part_passport.py сверяет тело целиком).
     Карточка размера с допуском: «+0,1 / −0,2». «Исправить» массу → POST {value: 1.3, unit: "kg"}.
  C. «Только неподтверждённые» прячет проверенные (кроме выбранного). J/K и ↓/↑ — следующее и предыдущее значение.
  D. Лист с клавиатуры: фокус на листе, «+» — крупнее, «0» — весь лист. Tab не уходит из окна, Esc закрывает.
  E. Значение без рамки — в списке «Без рамки на листе», карточка: «Рамки на листе нет».
  F. Неполное чтение: status partial без read → «Прочитано не полностью»; read {15, 3} → «Прочитано 15, не разобрано 3».
  G. .cdw с миниатюрой → картинка из /thumbnail и подпись; .frw без миниатюры → «Миниатюры в файле нет».
     У КОМПАС всегда строка «сверьте с чертежом». Значения — одним списком «Значения из файла».
  H. .spw → таблица спецификации по разделам («Детали», «Стандартные изделия»); старый ответ без «Раздела» — плоская.
  I. STL → сразу 3D (облегчённая сетка из /preview-mesh), без переключателя.
  J. en и zh — без кириллицы, кроме содержимого файла.
  L. Ссылка ?project=…&file=…&studio=1|3d|sheet открывает файл в Студии; параметр studio убирается из адреса.
  M. «3D» — по признаку сервера has_preview_mesh: false прячет кнопку у STL, true даёт её файлу .grb.
  N. Тариф (как в src/studio/access.ts: studio.lightweight_only из /users/me, иначе plan): FREE видит лист, рамки и карточку,
     вместо «Подтвердить»/«Исправить» — «Подтверждать и исправлять значения можно на платных тарифах» (ссылка), записи нет; платный — кнопки есть;
     пока /users/me не ответил — ни кнопок, ни строки. Паспорт в «Моих файлах» на FREE по-прежнему подтверждает (site_part_passport).
     Сервер отказал (403 plan_required, sheet_write), хотя /users/me считает тариф платным: одно сообщение — окно тарифа
     с текстом sheet_write, без строки ошибки под карточкой; кнопки сменяются строкой о тарифе, /users/me перечитывается.
  K. Только чтение (viewer): кнопок подтверждения нет, лист и карточка есть (как у паспорта; так же FREE).
Скриншоты: 1440 и 1024 светлая и тёмная, 390 светлая и тёмная; КОМПАС и спецификация — 1440 светлая.
"""
import copy
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_part_passport as pp  # noqa: E402
from site_mock_api import USER  # noqa: E402
from site_user_files import F_NOTE, F_STL, PROJECT, context, ufile  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL_STUDIO_SHEETS", "http://localhost:4179").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/studio_sheets")
OUT.mkdir(parents=True, exist_ok=True)
STL = (Path(__file__).parent / "fixtures" / "test_chamber.stl").read_bytes()
# Синтетический чертёж фланца (e2e/fixtures/studio/make_flange_drawing.py): лист, паспорт с рамками, миниатюра .cdw
SFX = Path(__file__).parent / "fixtures" / "studio"
DRAWING = json.loads((SFX / "flange_drawing.json").read_text(encoding="utf-8"))
DRAWING_SVG = (SFX / "flange_drawing.svg").read_bytes()
F_DXF = pp.F_DXF
F_CDW, F_FRW, F_SPW = "f-cdw", "f-frw", "f-spw"
FILE_TEXT = pp.FILE_TEXT + ["Деталь.grb", "Корпус.cdw", "Эскиз.frw", "Сборка.spw", "АБВГ.300000.000", "Сборка", "Детали", "Стандартные изделия",
                            "Корпус", "Крышка", "Винт М6×20 ГОСТ 11738-84", "АБВГ.300000.001", "АБВГ.300000.002", "Камера охлаждения.stl",
                            "Расчётная записка ЖРД.docx", "Чертёж"]


THUMB = (SFX / "flange_thumb.png").read_bytes()


def kompas_passport(fid, ext, thumb):
    """КОМПАС: листа нет (not_supported), значения без рамок, method kompas_reader"""
    p = copy.deepcopy(pp.PASSPORT)
    p["file_id"] = fid
    p["version"]["source_format"] = ext.lstrip(".")
    p["sheets"], p["sheets_hint"], p["sheets_reason"] = [], "not_supported", None
    p["has_thumbnail"] = thumb
    p["read"] = {"parsed": 15, "unparsed": 0, "reasons": []}
    for items in p["groups"].values():
        for i in items:
            i["source"] = {"file_id": fid, "block": "Чертёж"}
            i["method"] = "kompas_reader"
    return p


SPEC_HEADER = ["Формат", "Зона", "Поз.", "Обозначение", "Наименование", "Кол.", "Примечание"]
SPEC_ROWS = [["A3", None, 1, "АБВГ.300000.001", "Корпус", 1, None, "Детали"],
             ["A4", None, 2, "АБВГ.300000.002", "Крышка", 1, None, "Детали"],
             [None, None, 3, None, "Винт М6×20 ГОСТ 11738-84", 4, None, "Стандартные изделия"]]


def spw_doc(sections=True):
    rows = [r if sections else r[:-1] for r in SPEC_ROWS]
    header = SPEC_HEADER + (["Раздел"] if sections else [])
    return {"schema": "zapusk.doc/1", "file_id": F_SPW, "kind": "drawing", "reader": {"name": "kompas-cleanroom", "version": "3"},
            "status": "ok", "errors": [], "dimensions": [], "params": [], "formulas": [], "text_chunks": [],
            "title_block": None, "geometry": None,
            "tables": [{"title": "Спецификация", "header": header, "rows": rows, "units": [None] * len(header),
                        "ref": {"block": "spec:0"}, "kind": "other"}]}


class StudioMock(pp.PassportMock):
    def __init__(self, role="owner", sections=True, drawing=True, plan="PRO", studio=None):
        super().__init__(role=role)
        self.me = {**USER, "plan": plan, **({"studio": studio} if studio else {})}
        self.hold_me = False
        self.held = []
        self.refuse_sheet = False   # сервер закрывает запись из «Листа» на FREE: 403 sheet_write
        self.refused = []
        self.me_gets = 0
        if drawing:
            base = copy.deepcopy(DRAWING)
            base["groups"]["identification"][0]["confidence"] = 0.95
            base["groups"]["identification"][0]["needs_confirm"] = False
            self.docs[F_DXF] = base
        self.sheet_svg = DRAWING_SVG if drawing else pp.SHEET
        self.files.insert(2, ufile(F_CDW, "Корпус.cdw", ".cdw", 210_000, "ready", "drawing", total=15, confirm=15, chunks=2))
        self.files.insert(3, ufile(F_FRW, "Эскиз.frw", ".frw", 64_000, "ready", "drawing", total=15, confirm=15, chunks=1))
        self.files.insert(4, ufile(F_SPW, "Сборка.spw", ".spw", 48_000, "ready", "drawing", total=0, confirm=0, chunks=1))
        self.docs[F_CDW] = kompas_passport(F_CDW, ".cdw", True)
        self.docs[F_FRW] = kompas_passport(F_FRW, ".frw", False)
        spw = kompas_passport(F_SPW, ".spw", False)
        spw["groups"] = {g: [] for g in spw["groups"]}
        spw["part"] = {"designation": "АБВГ.300000.000", "name": "Сборка"}
        self.docs[F_SPW] = spw
        self.recount(F_SPW)
        self.spw = spw_doc(sections)
        self.thumb_gets = 0
        self.mesh_gets = 0

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        if self.refuse_sheet and req.method == "POST" and path == f"/user-files/{F_DXF}/values":
            body = json.loads(req.post_data)
            if body.get("surface") == "studio_sheet":
                self.refused.append(body)
                detail = {"code": "plan_required", "feature": "sheet_write", "plan": "FREE", "required_plan": "MIN",
                          "message": "На тарифе FREE в «Листе» Студии только просмотр: подтверждать и исправлять значения "
                                     "можно на платном тарифе"}
                return route.fulfill(status=403, content_type="application/json",
                                     body=json.dumps({"detail": detail}, ensure_ascii=False))
        if path == "/users/me" and req.headers.get("authorization", "").startswith("Bearer "):
            self.me_gets += 1
            if self.hold_me:
                self.held.append(route)
                return None
            return self.ok(route, self.me)
        if path == f"/user-files/{F_DXF}/sheets/1":
            return route.fulfill(status=200, content_type="image/svg+xml", body=self.sheet_svg, headers={"Cache-Control": "private, no-store"})
        if path == f"/user-files/{F_CDW}/thumbnail":
            self.thumb_gets += 1
            return route.fulfill(status=200, content_type="image/png", body=THUMB, headers={"Cache-Control": "private, no-store"})
        if path == f"/user-files/{F_FRW}/thumbnail":
            return self.err(route, 404, "thumbnail_missing")
        if path == f"/user-files/{F_SPW}/document":
            return self.ok(route, self.spw)
        if path == f"/user-files/{F_STL}/preview-mesh":
            self.mesh_gets += 1
            return route.fulfill(status=200, content_type="model/stl", body=STL)
        return super().handle(route)


def win(page):
    return page.locator("[data-studio-sheets]")


def open_studio(page, fid):
    page.locator(f"li[data-file='{fid}'] [data-open-studio-sheet]").click()


def no_overflow(page):
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"
    clipped = page.evaluate("""() => [...document.querySelectorAll('[data-studio-sheets] p, [data-studio-sheets] span, [data-studio-sheets] h2, [data-studio-sheets] h3, [data-studio-sheets] button, [data-studio-sheets] dd')]
        .filter(e => e.offsetParent && e.textContent.trim() && e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible')
        .map(e => e.textContent.trim().slice(0, 60))""")
    assert not clipped, f"обрезанный текст: {clipped}"


def fill_ratio(page):
    """Доля окна листа, которую занимают рамки значений вместе (по ширине и высоте)"""
    return page.evaluate("""() => {
        const vp = document.querySelector('[data-studio-sheets] [data-sheet-viewport]').getBoundingClientRect();
        const r = [...document.querySelectorAll('[data-studio-sheets] [data-box]')].map(e => e.getBoundingClientRect());
        const x0 = Math.min(...r.map(b => b.left)), x1 = Math.max(...r.map(b => b.right));
        const y0 = Math.min(...r.map(b => b.top)), y1 = Math.max(...r.map(b => b.bottom));
        return [(x1 - x0) / vp.width, (y1 - y0) / vp.height, x0 >= vp.left - 1 && x1 <= vp.right + 1 && y0 >= vp.top - 1 && y1 <= vp.bottom + 1];
    }""")


def shot(page, name):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"))


def selected(page):
    return win(page).locator("[data-value-card]").get_attribute("data-value-card")


def run_main(p, theme, width, full):
    mock = StudioMock()
    browser, ctx = context(p, "ru", theme, width)
    page = ctx.new_page()
    mock.install(page)
    tag = f"{theme}_{width}"
    page.goto(f"{BASE}/account/knowledge")
    # A
    expect(page.locator(f"li[data-file='{F_DXF}'] [data-open-studio-sheet]")).to_be_visible()
    expect(page.locator(f"li[data-file='{F_STL}'] [data-open-studio-sheet]")).to_have_count(1)
    expect(page.locator(f"li[data-file='{F_NOTE}'] [data-open-studio-sheet]")).to_have_count(0)
    open_studio(page, F_DXF)
    expect(win(page).locator("[data-sheet-view] img")).to_be_visible()
    expect(win(page).locator("[data-studio-modes]")).to_have_count(0)
    expect(page.locator("[data-box]")).to_have_count(10)
    expect(win(page).locator("[data-studio-part]")).to_have_text("АБВГ.123456.001 · Фланец")
    expect(win(page).locator("[data-value-card='empty']")).to_be_visible()
    expect(win(page).locator("[data-read-note]")).to_have_count(0)
    expect(win(page).locator("[data-kompas-note]")).to_have_count(0)
    page.wait_for_timeout(400)
    no_overflow(page)
    page.wait_for_timeout(300)
    fx, fy, inside = fill_ratio(page)
    assert inside and max(fx, fy) > 0.75, f"лист не вписан по содержимому: {fx:.2f} × {fy:.2f}, внутри {inside}"
    shot(page, f"01_sheet_{tag}")
    # B: рамка → карточка
    page.locator(f"[data-box='{pp.dia_id()}']").dispatch_event("click")
    card = win(page).locator(f"[data-value-card='{pp.dia_id()}']")
    expect(card).to_be_visible()
    expect(card.locator("[data-card-field='Номинал']")).to_have_text(re.compile(r"^⌀50\sH7\s(мм|mm|毫米)$"))
    expect(card.locator("[data-card-field='Посадка']")).to_have_text("H7")
    expect(card.locator("[data-card-field='Источник']")).to_contain_text("объекты DXF")
    expect(card.locator("[data-card-field='Уверенность']")).to_have_text(re.compile(r"^\d+ %$"))
    expect(win(page).locator(f"[data-row='{pp.dia_id()}']")).to_have_attribute("aria-current", "true")
    shot(page, f"02_card_{tag}")
    if not full:
        browser.close()
        return
    card.locator("[data-card-confirm]").click()
    expect(card).to_have_attribute("data-card-status", "confirmed")
    assert mock.passport_posts[-1] == {"values": [{"value_id": pp.dia_id()}], "surface": "studio_sheet"}, mock.passport_posts
    expect(win(page).locator("[data-studio-counts]")).to_have_text("Подтверждено 1 из 15")
    # допуск
    tol = next(i["value_id"] for i in pp.PASSPORT["groups"]["dimensions"] if i.get("shown") == "30 +0,1 -0,2")
    win(page).locator(f"[data-row='{tol}']").click()
    expect(win(page).locator(f"[data-value-card='{tol}'] [data-card-field='Допуск']")).to_have_text("+0,1 / −0,2")
    # исправить массу
    win(page).locator(f"[data-row='{pp.mass_id()}']").click()
    win(page).locator("[data-card-edit]").click()
    expect(win(page).locator("[data-edit-value]")).to_have_value("1,25")
    win(page).locator("[data-edit-value]").fill("1,3")
    shot(page, f"03_edit_{tag}")
    win(page).locator("[data-edit-save]").click()
    expect(win(page).locator(f"[data-value-card='{pp.mass_id()}']")).to_have_attribute("data-card-status", "corrected")
    assert mock.passport_posts[-1] == {"values": [{"value_id": pp.mass_id(), "value": 1.3, "unit": "kg"}],
                                       "surface": "studio_sheet"}, mock.passport_posts
    # C: фильтр — выбранная масса остаётся, ⌀50 H7 (подтверждён) скрыт
    win(page).locator("[data-only-todo]").check()
    expect(win(page).locator(f"[data-row='{pp.dia_id()}']")).to_have_count(0)
    expect(win(page).locator(f"[data-row='{pp.mass_id()}']")).to_have_count(1)
    expect(win(page).locator("[data-row]")).to_have_count(14)
    shot(page, f"04_only_todo_{tag}")
    win(page).locator("[data-only-todo]").uncheck()
    # J/K и стрелки по списку
    win(page).locator(f"[data-row='{pp.mass_id()}']").focus()
    rows = win(page).locator("[data-row]")
    ids = [rows.nth(i).get_attribute("data-row") for i in range(rows.count())]
    at = ids.index(pp.mass_id())
    # Выбор и фокус меняются после отрисовки — ждём их через expect, а не читаем сразу (на Playwright 1.65 читалось раньше)
    card = win(page).locator("[data-value-card]")
    page.keyboard.press("j")
    expect(card).to_have_attribute("data-value-card", ids[at + 1])
    page.keyboard.press("ArrowDown")
    expect(card).to_have_attribute("data-value-card", ids[at + 2])
    page.keyboard.press("k")
    expect(card).to_have_attribute("data-value-card", ids[at + 1])
    page.keyboard.press("ArrowUp")
    expect(card).to_have_attribute("data-value-card", ids[at])
    expect(win(page).locator(f"[data-row='{ids[at]}']")).to_be_focused()
    # D: лист с клавиатуры
    win(page).locator("[data-zoom-fit]").click()
    vp = win(page).locator("[data-sheet-viewport]")
    vp.focus()
    before = page.locator(f"[data-box='{pp.dia_id()}']").bounding_box()
    page.keyboard.press("+")
    page.wait_for_timeout(100)
    after = page.locator(f"[data-box='{pp.dia_id()}']").bounding_box()
    assert after["width"] > before["width"] * 1.3, (before, after)
    page.keyboard.press("ArrowLeft")
    page.wait_for_timeout(100)
    moved = page.locator(f"[data-box='{pp.dia_id()}']").bounding_box()
    assert moved["x"] > after["x"] + 30, (after, moved)
    page.keyboard.press("0")
    page.wait_for_timeout(100)
    back = page.locator(f"[data-box='{pp.dia_id()}']").bounding_box()
    assert abs(back["width"] - before["width"]) < 1, (before, back)
    # исправленный размер рядом с подтверждённым ⌀50 H7 — снимок для показа
    d20 = next(i["value_id"] for i in DRAWING["groups"]["dimensions"] if i.get("shown") == "20")
    win(page).locator(f"[data-row='{d20}']").click()
    win(page).locator("[data-card-edit]").click()
    win(page).locator("[data-edit-value]").fill("21")
    win(page).locator("[data-edit-save]").click()
    expect(win(page).locator(f"[data-value-card='{d20}']")).to_have_attribute("data-card-status", "corrected")
    expect(page.locator(f"[data-box='{d20}']")).to_have_attribute("data-box-status", "corrected")
    expect(page.locator(f"[data-box='{pp.dia_id()}']")).to_have_attribute("data-box-status", "confirmed")
    win(page).locator("[data-zoom-fit]").click()
    shot(page, f"05_confirmed_corrected_{tag}")
    # Tab по кругу внутри окна
    for _ in range(60):
        page.keyboard.press("Tab")
        inside = page.evaluate("!!document.activeElement.closest('[data-studio-sheets]')")
        assert inside, "фокус ушёл из окна Студии"
    page.keyboard.press("Escape")
    expect(win(page)).to_have_count(0)
    browser.close()


def run_unframed_partial(p, width):
    """E + F: значение без рамки и неполное чтение"""
    mock = StudioMock()
    doc = mock.docs[F_DXF]
    r5 = next(i for i in doc["groups"]["dimensions"] if i.get("shown") == "R5")
    r5["source"] = {"file_id": F_DXF, "block": "Model/DIMENSION#9A"}
    doc["status"] = "partial"
    browser, ctx = context(p, "ru", "light", width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    open_studio(page, F_DXF)
    off = win(page).locator("[data-value-list='off-sheet']")
    expect(off.locator("[data-row]")).to_have_count(1)
    expect(off).to_contain_text("Без рамки на листе")
    expect(win(page).locator("[data-value-list='on-sheet'] [data-row]")).to_have_count(14)
    off.locator("[data-row]").click()
    expect(win(page).locator(f"[data-value-card='{r5['value_id']}']")).to_contain_text("Рамки на листе нет")
    expect(win(page).locator("[data-read-note='partial']")).to_contain_text("Прочитано не полностью")
    no_overflow(page)
    shot(page, f"05_unframed_partial_light_{width}")
    page.keyboard.press("Escape")
    doc["read"] = {"parsed": 15, "unparsed": 3, "reasons": ["dims_unparsed"]}
    page.reload()
    open_studio(page, F_DXF)
    expect(win(page).locator("[data-read-note='counts']")).to_contain_text("Прочитано 15, не разобрано 3")
    browser.close()


def run_kompas(p, theme, width):
    """G + H: .cdw с миниатюрой, .frw без, .spw — спецификация"""
    mock = StudioMock()
    browser, ctx = context(p, "ru", theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    tag = f"{theme}_{width}"
    open_studio(page, F_CDW)
    expect(win(page).locator("[data-kompas-thumb='ok'] img")).to_be_visible()
    expect(win(page).locator("[data-kompas-thumb-caption]")).to_contain_text("Миниатюра, сохранённая в файле КОМПАС")
    expect(win(page).locator("[data-kompas-note]")).to_contain_text("Сверьте с чертежом")
    expect(win(page).locator("[data-value-list='off-sheet']")).to_contain_text("Значения из файла")
    expect(win(page).locator("[data-value-list='on-sheet']")).to_have_count(0)
    expect(win(page).locator("[data-row]")).to_have_count(15)
    expect(page.locator("[data-box]")).to_have_count(0)
    assert mock.thumb_gets == 1, mock.thumb_gets
    win(page).locator(f"[data-row='{pp.dia_id()}']").click()
    expect(win(page).locator(f"[data-value-card='{pp.dia_id()}'] [data-card-field='Источник']")).to_contain_text("чтение КОМПАС")
    no_overflow(page)
    shot(page, f"06_cdw_thumb_{tag}")
    page.keyboard.press("Escape")
    open_studio(page, F_FRW)
    expect(win(page).locator("[data-kompas-thumb='missing']")).to_contain_text("Миниатюры в файле нет")
    assert not [x for x in mock.paths if x == f"/user-files/{F_FRW}/thumbnail"], "без has_thumbnail /thumbnail не запрашиваем"
    no_overflow(page)
    shot(page, f"07_frw_no_thumb_{tag}")
    page.keyboard.press("Escape")
    open_studio(page, F_SPW)
    spec = win(page).locator("[data-spec='sections']")
    expect(spec).to_be_visible()
    expect(spec.locator("tbody[data-spec-section='Детали'] tr")).to_have_count(3)  # заголовок + 2 строки
    expect(spec.locator("tbody[data-spec-section='Стандартные изделия'] tr")).to_have_count(2)
    # значений нет — без счётчика, фильтра, карточки и списка; таблице вся высота
    expect(win(page).locator("[data-value-card], [data-studio-counts], [data-only-todo], [data-studio-list]")).to_have_count(0)
    expect(win(page)).not_to_contain_text("В файле не нашлось значений")
    region = win(page).locator("[data-spec] [role=region]").bounding_box()
    body = win(page).bounding_box()
    assert region["height"] > body["height"] * 0.55, (region, body)
    # обозначение не переносится — в одну строку, таблица прокручивается вбок
    cell = spec.locator("td", has_text="АБВГ.300000.001").first
    assert cell.evaluate("e => e.getClientRects().length === 1 && e.scrollHeight < 28"), "обозначение перенесено"
    # заголовок раздела виден и при узкой таблице (прилипает к левому краю)
    head = spec.locator("tbody[data-spec-section='Детали'] th span")
    assert head.evaluate("e => { const r = e.getBoundingClientRect(), p = e.closest('[role=region]').getBoundingClientRect(); return r.left >= p.left && r.right <= p.right; }"), "раздел обрезан"
    expect(spec.locator("thead th")).to_have_count(7)
    expect(spec).not_to_contain_text("Раздел")
    no_overflow(page)
    shot(page, f"08_spw_spec_{tag}")
    browser.close()


def run_spw_flat(p):
    mock = StudioMock(sections=False)
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    open_studio(page, F_SPW)
    expect(win(page).locator("[data-spec='flat'] tbody tr")).to_have_count(3)
    browser.close()


def run_stl(p):
    """I: STL — сразу 3D по облегчённой сетке"""
    mock = StudioMock()
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    open_studio(page, F_STL)
    expect(page.locator("#stl-viewer-title")).to_have_text("Камера охлаждения.stl")
    expect(win(page)).to_have_count(0)
    expect(page.locator("[data-studio-modes]")).to_have_count(0)
    page.wait_for_timeout(500)
    assert mock.mesh_gets >= 1, mock.paths
    shot(page, "09_stl_3d_light_1440")
    browser.close()


def run_lang(p, lang):
    mock = StudioMock()
    mock.docs[F_DXF]["read"] = {"parsed": 15, "unparsed": 3, "reasons": ["dims_unparsed"]}
    browser, ctx = context(p, lang, "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    for fid in (F_DXF, F_CDW, F_SPW):
        open_studio(page, fid)
        expect(win(page).locator("[data-spec] table" if fid == F_SPW else "[data-studio-list]")).to_be_visible()
        if fid == F_DXF:
            page.locator(f"[data-box='{pp.dia_id()}']").dispatch_event("click")
            expect(win(page).locator(f"[data-value-card='{pp.dia_id()}']")).to_be_visible()
        if fid == F_SPW:
            expect(win(page).locator("[data-spec] table")).to_be_visible()
        text = win(page).inner_text().replace("ШТАМП_ГОСТ", "")
        for s in sorted(FILE_TEXT, key=len, reverse=True):
            text = text.replace(s, "")
        left = sorted(set(re.findall(r"[А-Яа-яЁё][А-Яа-яЁё\s.,«»:-]*", text)))
        assert not left, f"{lang} {fid}: кириллица {left}"
        no_overflow(page)
        shot(page, f"10_{fid}_{lang}")
        page.keyboard.press("Escape")
    browser.close()


def run_viewer(p):
    mock = StudioMock(role="viewer")
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    page.locator("select").first.select_option(PROJECT["id"])
    open_studio(page, F_DXF)
    page.locator(f"[data-box='{pp.dia_id()}']").dispatch_event("click")
    expect(win(page).locator(f"[data-value-card='{pp.dia_id()}']")).to_be_visible()
    expect(win(page).locator("[data-card-confirm], [data-card-edit], [data-card-remove]")).to_have_count(0)
    browser.close()


def run_fit_wide(p):
    """A': лист сервера шире чертежа (прежний фикстур D2: 1050 × 190 мм) — вписывается нарисованное и рамки, не вся область"""
    for width in (1440, 1024, 390):
        mock = StudioMock(drawing=False)
        browser, ctx = context(p, "ru", "light", width)
        page = ctx.new_page()
        mock.install(page)
        page.goto(f"{BASE}/account/knowledge")
        open_studio(page, F_DXF)
        expect(page.locator(f"[data-box='{pp.dia_id()}']")).to_be_visible()
        page.wait_for_timeout(500)
        fx, fy, inside = fill_ratio(page)
        assert inside and max(fx, fy) > 0.75, f"{width}: лист не вписан по содержимому: {fx:.2f} × {fy:.2f}, внутри {inside}"
        win(page).locator("[data-zoom-in]").click()
        win(page).locator("[data-zoom-fit]").click()
        page.wait_for_timeout(200)
        again = fill_ratio(page)
        assert abs(again[0] - fx) < 0.02 and abs(again[1] - fy) < 0.02, ((fx, fy), again)
        if width == 1440:
            shot(page, "11_fit_wide_light_1440")
        browser.close()


def run_link(p):
    """L: ссылка «открыть в Студии»"""
    mock = StudioMock()
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge?project={PROJECT['id']}&file={F_STL}&studio=1")
    expect(page.locator("#stl-viewer-title")).to_have_text("Камера охлаждения.stl")
    expect(page).not_to_have_url(re.compile(r"studio="))
    page.keyboard.press("Escape")
    expect(page.locator("#stl-viewer-title")).to_have_count(0)
    page.goto(f"{BASE}/account/knowledge?project={PROJECT['id']}&file={F_DXF}&studio=sheet")
    expect(win(page).locator("[data-studio-list]")).to_be_visible()
    expect(page).not_to_have_url(re.compile(r"studio="))
    page.keyboard.press("Escape")
    expect(win(page)).to_have_count(0)
    # файла с таким режимом нет — Студия не открывается, файл просто раскрыт
    page.goto(f"{BASE}/account/knowledge?project={PROJECT['id']}&file={F_NOTE}&studio=1")
    expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
    page.wait_for_timeout(300)
    expect(win(page)).to_have_count(0)
    expect(page.locator("#stl-viewer-title")).to_have_count(0)
    browser.close()


def run_mesh_flag(p):
    """M: кнопка «3D» по has_preview_mesh, а не по расширению"""
    mock = StudioMock()
    for f in mock.files:
        if f["id"] == F_STL:
            f["has_preview_mesh"] = False
    grb = ufile("f-grb", "Деталь.grb", ".grb", 320_000, "ready", "model3d", total=0, confirm=0, chunks=0)
    grb["has_preview_mesh"] = True
    mock.files.insert(1, grb)
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    expect(page.locator("li[data-file='f-grb'] [data-open-studio-sheet]")).to_be_visible()
    expect(page.locator(f"li[data-file='{F_STL}'] [data-open-studio-sheet]")).to_have_count(0)
    browser.close()


def run_refit(p):
    """«0» после ручного масштаба снова вписывает и следит за размером окна (ревью #362)"""
    mock = StudioMock()
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    open_studio(page, F_DXF)
    expect(page.locator(f"[data-box='{pp.dia_id()}']")).to_be_visible()
    win(page).locator("[data-zoom-in]").click()
    win(page).locator("[data-zoom-in]").click()
    win(page).locator("[data-sheet-viewport]").focus()
    page.keyboard.press("0")
    page.set_viewport_size({"width": 1024, "height": 900})
    page.wait_for_timeout(500)
    fr = fill_ratio(page)
    assert fr[2] and max(fr[0], fr[1]) > 0.75, f"после «0» и смены размера лист не вписан: {fr}"
    browser.close()


WRITE_BUTTONS = "[data-card-confirm], [data-card-edit], [data-card-remove]"


def open_dia(page):
    open_studio(page, F_DXF)
    expect(win(page).locator("[data-sheet-viewport] img")).to_be_visible()
    page.locator(f"[data-box='{pp.dia_id()}']").dispatch_event("click")
    card = win(page).locator(f"[data-value-card='{pp.dia_id()}']")
    expect(card).to_be_visible()
    return card


def run_free(p, theme, width, lang="ru"):
    """N: FREE — только просмотр"""
    mock = StudioMock(plan="FREE")
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    card = open_dia(page)
    note = card.locator("[data-card-plan] a")
    expect(card.locator("[data-card-plan]")).to_have_text({"ru": "Подтверждать и исправлять значения можно на платных тарифах",
                                                           "en": "Confirming and correcting values is available on paid plans",
                                                           "zh": "付费套餐可确认和修改数值"}[lang])
    expect(note).to_have_text({"ru": "платных тарифах", "en": "paid plans", "zh": "付费套餐"}[lang])
    expect(note).to_have_attribute("href", "/account/plan")
    expect(win(page).locator(WRITE_BUTTONS)).to_have_count(0)
    expect(win(page).locator("[data-card-field]").first).to_be_visible()
    if lang == "ru":
        win(page).locator("[data-zoom-fit]").click()
        no_overflow(page)
        shot(page, f"13_free_{theme}_{width}")
    # J/K и клавиатура листа работают, записи нет
    win(page).locator("[data-studio-list]").focus()
    page.keyboard.press("j")
    expect(win(page).locator("[data-card-plan]")).to_be_visible()
    assert not mock.passport_posts, mock.passport_posts
    browser.close()


def run_plan_source(p):
    """N: решает studio.lightweight_only, как в access.ts; без него — plan"""
    for plan, studio, paid in (("PRO", {"lightweight_only": True, "can_download": False}, False),
                               ("FREE", {"lightweight_only": False, "can_download": True}, True), ("MIN", None, True), (None, None, False)):
        mock = StudioMock(plan=plan, studio=studio)
        browser, ctx = context(p, "ru", "light", 1440)
        page = ctx.new_page()
        mock.install(page)
        page.goto(f"{BASE}/account/knowledge")
        card = open_dia(page)
        expect(card.locator("[data-card-confirm]")).to_have_count(1 if paid else 0)
        expect(card.locator("[data-card-plan]")).to_have_count(0 if paid else 1)
        browser.close()


def run_plan_loading(p):
    """N: тариф ещё не загружен — ни кнопок записи, ни строки о тарифе; ответ пришёл — кнопки"""
    mock = StudioMock(plan="PRO")
    mock.hold_me = True
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    card = open_dia(page)
    page.wait_for_timeout(500)
    assert mock.held, "нет запроса /users/me"
    expect(win(page).locator(WRITE_BUTTONS)).to_have_count(0)
    expect(win(page).locator("[data-card-plan]")).to_have_count(0)
    mock.hold_me = False
    for r in mock.held:
        r.fulfill(status=200, content_type="application/json", body=json.dumps(mock.me, ensure_ascii=False))
    expect(card.locator("[data-card-confirm]")).to_be_visible()
    expect(win(page).locator("[data-card-plan]")).to_have_count(0)
    browser.close()


def run_refused(p, lang="ru"):
    """N: /users/me ещё считает тариф платным, а сервер отказал (403 sheet_write) — одно сообщение: окно тарифа
    с текстом FEATURE_TEXT.sheet_write; строки ошибки под карточкой нет; кнопки записи сменяются строкой о тарифе."""
    mock = StudioMock(plan="PRO")
    mock.refuse_sheet = True
    browser, ctx = context(p, lang, "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    card = open_dia(page)
    gets = mock.me_gets
    card.locator("[data-card-confirm]").click()
    gate = page.get_by_role("dialog").filter(has=page.locator("#gate-title"))
    expect(gate).to_be_visible()
    expect(gate.locator("#gate-text")).to_have_text({
        "ru": "На тарифе FREE «Лист» в Студии открывается только для просмотра: подтверждать и исправлять значения можно на платных тарифах.",
        "en": "On the FREE plan the Studio Sheet is view-only. Confirming and correcting values is available on paid plans.",
        "zh": "FREE 套餐下工作室的图纸仅可查看。付费套餐可确认和修改数值。"}[lang])
    expect(win(page).locator("[data-studio-save-error]")).to_have_count(0)
    expect(win(page).locator(WRITE_BUTTONS)).to_have_count(0)
    expect(card.locator("[data-card-plan]")).to_be_visible()
    assert len(mock.refused) == 1 and not mock.passport_posts, (mock.refused, mock.passport_posts)
    for _ in range(20):
        if mock.me_gets > gets:
            break
        page.wait_for_timeout(100)
    assert mock.me_gets > gets, "после 403 /users/me не перечитан"
    # Escape: сначала закрывается окно тарифа, «Лист» остаётся (кнопок записи нет); второй Escape — «Лист»
    page.keyboard.press("Escape")
    expect(gate).to_have_count(0)
    expect(win(page)).to_be_visible()
    expect(card.locator("[data-card-plan]")).to_be_visible()
    expect(win(page).locator(WRITE_BUTTONS)).to_have_count(0)
    assert page.evaluate("() => !!document.activeElement?.closest('[data-studio-sheets]')"), "после окна тарифа фокус не в «Листе»"
    if lang == "ru":
        shot(page, "14_refused_light_1440")
    page.keyboard.press("Escape")
    expect(win(page)).to_have_count(0)
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        run_main(p, "light", 1440, True)
        run_main(p, "dark", 390, True)
        run_main(p, "light", 1024, False)
        if os.environ.get("FULL") == "1":  # остальные снимки — для ревью
            run_main(p, "dark", 1440, False)
            run_main(p, "dark", 1024, False)
            run_main(p, "light", 390, False)
            run_kompas(p, "dark", 1440)
            run_kompas(p, "light", 390)
        run_unframed_partial(p, 1440)
        run_kompas(p, "light", 1440)
        run_spw_flat(p)
        run_stl(p)
        run_lang(p, "en")
        run_lang(p, "zh")
        run_viewer(p)
        run_link(p)
        run_fit_wide(p)
        run_mesh_flag(p)
        run_free(p, "light", 1440)
        run_free(p, "dark", 390)
        run_free(p, "light", 1440, "en")
        run_free(p, "light", 1440, "zh")
        run_plan_source(p)
        run_plan_loading(p)
        run_refused(p)
        run_refused(p, "en")
        run_refused(p, "zh")
        run_refit(p)
    print("site_studio_sheets: ok", OUT)
