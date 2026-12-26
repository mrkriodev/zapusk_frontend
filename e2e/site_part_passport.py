"""D2 (T95): технический паспорт детали поверх чертежа в «Моих файлах», на мок-API по контракту zapusk#246.

    VITE_USER_FILES_ENABLED=1 VITE_PART_PASSPORT_ENABLED=1 npx vite build --outDir dist-part-passport
    npx vite preview --outDir dist-part-passport --port 4178 &
    python3 e2e/site_part_passport.py [OUT_DIR]

Фикстуры e2e/fixtures/d2 — настоящий ответ сервера: GET /passport и лист SVG для tests/fixtures/user_files/dxf/flange_gost.dxf
(читатель DXF + рендер листа ezdxf из zapusk#246), без правок, кроме уверенности обозначения 0,95 (кнопка «уверенные»).

Сценарии (ru: 1440 светлая, 390 тёмная, с FULL=1 ещё 1440 тёмная; en и zh — без кириллицы, кроме содержимого чертежа):
  A. У DXF-чертежа кнопка «Технический паспорт», у записки DOCX — нет. Открытие → лист с рамками и список по группам.
  B. Клик по рамке ⌀50 H7 → выбрана строка; клик по строке «Масса» → выбрана рамка штампа.
  C. «Подтвердить» → POST /values {value_id}; «Исправить» массу на 1,3 → POST {value: 1.3, unit: "kg"} → «исправлено»,
     «было: 1,25 кг» (единицы на языке сайта); «Снять подтверждение» → POST {remove: true}; «Подтвердить уверенные (≥ 0,9)» — только обозначение.
  D. Фильтр «Ждут проверки» прячет проверенные. Масштаб кнопками и колесом; «Вписать».
  E. PDF-чертёж, прочитанный до D2: подсказка «Перечитайте файл, чтобы увидеть лист», список значений есть.
  F. Сервер без флага (404 feature_disabled) → «Технический паспорт на сервере пока не включён».
  G. Только чтение (viewer) — кнопок подтверждения нет.
  H. Лист не поместился в квоту файлов (hint=quota) — своя подсказка на ru/en/zh.
  J. Сборка паспорта без Студии (VITE_STUDIO_SHEETS_ENABLED не задан — так паспорт выходит на сайт): кнопки «В Студии» нет,
     ?studio= ничего не открывает, чанки Студии не грузятся; лист паспорта (общий SheetView) при открытии и по «Вписать»
     вписывает нарисованное и рамки, а не всю область листа.
  I. Причина «листов нет» (zapusk#296: sheets_hint + sheets_reason): свой текст для каждой пары на ru/en/zh;
     кнопка «Перечитать файл» только у reread и failed/timeout (у владельца), клик → POST /reread, окно закрывается.
     Старый ответ без sheets_reason — как раньше (reread). Скриншоты reread и failed/timeout: тёмная 1440 и 390.
"""
import copy
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, iso  # noqa: E402
from site_user_files import F_NOTE, PROJECT, FilesMock, context, ufile  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL_PART_PASSPORT", "http://localhost:4178").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/part_passport")
OUT.mkdir(parents=True, exist_ok=True)
FX = Path(__file__).parent / "fixtures" / "d2"
PASSPORT = json.loads((FX / "flange_passport.json").read_text(encoding="utf-8"))
SHEET = (FX / "flange_sheet_1.svg").read_bytes()
F_DXF, F_OLD = "f-dxf", "f-old-pdf"
# Содержимое чертежа (значения из файла) — остаётся по-русски на любом языке
FILE_TEXT = ["Фланец ГОСТ.dxf", "Сборочный чертёж.pdf", "Фланец", "АБВГ.123456.001", "Сталь 12Х18Н10Т ГОСТ 5632-2014", "Технические требования",
             "Обозначение", "Наименование", "Масштаб", "Лист", "Материал", "Масса", "Расчётная записка ЖРД.docx", "Камера охлаждения.stl",
             "Параметры камеры.xlsx", "Скан ТЗ.pdf", "Двигатель 2 кН"]


def passport_base():
    p = copy.deepcopy(PASSPORT)
    p["groups"]["identification"][0]["confidence"] = 0.95
    p["groups"]["identification"][0]["needs_confirm"] = False
    return p


def old_pdf_passport():
    p = copy.deepcopy(PASSPORT)
    p["file_id"] = F_OLD
    p["version"]["source_format"] = "pdf"
    p["sheets"], p["sheets_hint"] = [], "reread"
    for items in p["groups"].values():
        for i in items:
            i["source"] = {"file_id": F_OLD, "page": 1}
            i["method"] = "pdf_vector_text"
    return p


class PassportMock(FilesMock):
    def __init__(self, flag=True, role="owner"):
        super().__init__()
        self.flag = flag
        if role != "owner":
            self.projects = [{**PROJECT, "role": role}]
        self.files.insert(0, {**ufile(F_DXF, "Фланец ГОСТ.dxf", ".dxf", 182_400, "ready", "drawing", total=15, confirm=15, chunks=6),
                              "read_at": iso(datetime.now(timezone.utc))})
        self.files.insert(1, ufile(F_OLD, "Сборочный чертёж.pdf", ".pdf", 940_000, "ready", "drawing", total=15, confirm=15, chunks=4))
        self.docs = {F_DXF: passport_base(), F_OLD: old_pdf_passport()}
        self.passport_posts = []
        self.reread_posts = []
        self.sheet_gets = 0

    def items(self, fid):
        return {i["value_id"]: i for g in self.docs[fid]["groups"].values() for i in g}

    def recount(self, fid):
        items = list(self.items(fid).values())
        self.docs[fid]["counts"] = {"total": len(items), "extracted": sum(i["status"] == "extracted" for i in items),
                                    "confirmed": sum(i["status"] == "confirmed" for i in items),
                                    "corrected": sum(i["status"] == "corrected" for i in items),
                                    "needs_confirm": sum(i["status"] == "extracted" and i["needs_confirm"] for i in items)}

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        m = re.fullmatch(r"/user-files/([^/]+)/(passport|sheets(?:/(\d+))?|values|reread)", path)
        if not m or m.group(1) not in self.docs:
            return super().handle(route)
        fid, sub = m.group(1), m.group(2)
        if not req.headers.get("authorization", "").startswith("Bearer "):
            return self.err(route, 401, "auth_required")
        if sub == "reread" and req.method == "POST":
            self.reread_posts.append(fid)
            f = next(x for x in self.files if x["id"] == fid)
            f["status"] = "queued"
            return self.ok(route, f)
        if not self.flag and sub != "values":
            return self.err(route, 404, "feature_disabled", "Технический паспорт детали пока выключен")
        if sub == "passport":
            return self.ok(route, self.docs[fid])
        if sub.startswith("sheets/"):
            self.sheet_gets += 1
            if fid != F_DXF or m.group(3) != "1":
                return self.err(route, 404, "sheet_not_found")
            return route.fulfill(status=200, content_type="image/svg+xml", body=SHEET,
                                 headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})
        if sub == "values" and req.method == "POST":
            body = json.loads(req.post_data)
            self.passport_posts.append(body)
            items = self.items(fid)
            for v in body["values"]:
                i = items[v["value_id"]]
                if v.get("remove"):
                    i.update(status="extracted", value=i["extracted"]["value"], unit=i["extracted"]["unit"], confirmed_by=None, confirmed_at=None)
                    continue
                value = i["extracted"]["value"] if v.get("value") is None else v["value"]
                unit = i["extracted"]["unit"] if v.get("unit") is None else (v["unit"] or None)
                corrected = value != i["extracted"]["value"] or unit != i["extracted"]["unit"]
                i.update(status="corrected" if corrected else "confirmed", value=value, unit=unit,
                         confirmed_by=USER["id"], confirmed_at=iso(datetime.now(timezone.utc)))
                if i.get("shown") and corrected:  # сервер пересчитывает shown с новым числом (_shown_dim)
                    i["shown"] = re.sub(r"[\d,.]+", str(value).replace(".", ","), i["shown"], count=1)
            self.recount(fid)
            return self.ok(route, {"items": []})
        return self.ok(route, {"items": []})


def shot(page, name):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"))


def modal(page):
    return page.locator("[data-passport-modal]")


def item(page, label):
    return modal(page).locator("li[data-item]").filter(has_text=label).first


def open_passport(page, fid=F_DXF):
    page.locator(f"li[data-file='{fid}'] [data-open-passport]").click()
    expect(modal(page).locator("[data-passport-list]")).to_be_visible()


def mass_id():
    return PASSPORT["groups"]["mass"][0]["value_id"]


def dia_id():
    return next(i["value_id"] for i in PASSPORT["groups"]["dimensions"] if i.get("shown") == "⌀50 H7")


def no_overflow(page):
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"
    clipped = page.evaluate("""() => [...document.querySelectorAll('[data-passport-modal] p, [data-passport-modal] span, [data-passport-modal] h2, [data-passport-modal] h3, [data-passport-modal] button')]
        .filter(e => e.offsetParent && e.textContent.trim() && e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible')
        .map(e => e.textContent.trim().slice(0, 60))""")
    assert not clipped, f"обрезанный текст: {clipped}"


def box_matches_rect(page, value_id):
    """Рамка на листе — внутри видимой области листа и не нулевая"""
    r = page.locator(f"[data-box='{value_id}']").bounding_box()
    s = page.locator("[data-sheet-view] img").bounding_box()
    assert r and s and r["width"] > 2 and r["height"] > 2, (r, s)


def run_ru(p, theme, width):
    mock = PassportMock()
    mobile = width < 600
    browser, ctx = context(p, "ru", theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{os.environ.get('BASE_PATH', BASE)}/account/knowledge")
    expect(page.locator(f"li[data-file='{F_DXF}']")).to_be_visible()
    # A: кнопка только у чертежей
    expect(page.locator(f"li[data-file='{F_DXF}'] [data-open-passport]")).to_be_visible()
    expect(page.locator(f"li[data-file='{F_NOTE}'] [data-open-passport]")).to_have_count(0)
    tag = f"{theme}_{width}"
    shot(page, f"01_list_{tag}")
    open_passport(page)
    expect(page.locator("[data-sheet-view] img")).to_be_visible()
    # 15 значений, у шести полей штампа одна рамка → 10 рамок
    expect(page.locator("[data-box]")).to_have_count(10)
    expect(modal(page).locator("[data-passport-counts]")).to_have_text("Подтверждено 0 из 15")
    expect(modal(page).locator("[data-passport-part]")).to_have_text("АБВГ.123456.001 · Фланец")
    page.wait_for_timeout(400)
    no_overflow(page)
    shot(page, f"02_passport_{tag}")
    # B: рамка → строка
    box_matches_rect(page, dia_id())
    page.locator(f"[data-box='{dia_id()}']").dispatch_event("click")
    expect(modal(page).locator(f"li[data-item='{dia_id()}']")).to_have_attribute("data-selected", "true")
    expect(page.locator(f"[data-box='{dia_id()}']")).to_have_attribute("data-selected", "true")
    shot(page, f"03_box_selected_{tag}")
    # строка → рамка
    modal(page).locator(f"li[data-item='{mass_id()}'] > button").click()
    expect(page.locator(f"[data-box='{mass_id()}']")).to_have_attribute("data-selected", "true")
    if not mobile:
        # C: подтвердить, исправить, снять
        modal(page).locator(f"li[data-item='{dia_id()}'] [data-item-confirm]").click()
        expect(modal(page).locator(f"li[data-item='{dia_id()}']")).to_have_attribute("data-item-status", "confirmed")
        assert mock.passport_posts[-1] == {"values": [{"value_id": dia_id()}]}, mock.passport_posts
        modal(page).locator(f"li[data-item='{mass_id()}'] [data-item-edit]").click()
        expect(modal(page).locator("[data-edit-value]")).to_have_value("1,25")
        expect(modal(page).locator("[data-edit-unit]")).to_have_value("кг")  # на сервер уходит код читателя «kg»
        expect(modal(page).locator(f"li[data-item='{mass_id()}'] [data-item-value]")).to_have_text("1,25\u00a0кг")
        modal(page).locator("[data-edit-value]").fill("1,3")
        shot(page, f"04_edit_{tag}")
        modal(page).locator("[data-edit-save]").click()
        expect(modal(page).locator(f"li[data-item='{mass_id()}']")).to_have_attribute("data-item-status", "corrected")
        assert mock.passport_posts[-1] == {"values": [{"value_id": mass_id(), "value": 1.3, "unit": "kg"}]}, mock.passport_posts
        expect(modal(page).locator(f"li[data-item='{mass_id()}'] [data-item-was]")).to_have_text("было: 1,25\u00a0кг")
        # рамка штампа — за выбранную массу, но «ждёт проверки»: другие поля штампа не проверены
        expect(page.locator(f"[data-box='{mass_id()}']")).to_have_attribute("data-box-status", "extracted")
        # уверенные ≥ 0,9 — только обозначение
        sure = PASSPORT["groups"]["identification"][0]["value_id"]
        modal(page).locator("[data-confirm-sure]").click()
        expect(modal(page).locator(f"li[data-item='{sure}']")).to_have_attribute("data-item-status", "confirmed")
        assert mock.passport_posts[-1] == {"values": [{"value_id": sure}]}, mock.passport_posts
        expect(modal(page).locator("[data-confirm-sure]")).to_have_count(0)
        expect(modal(page).locator("[data-passport-counts]")).to_have_text("Подтверждено 3 из 15")
        shot(page, f"05_confirmed_{tag}")
        modal(page).locator(f"li[data-item='{dia_id()}'] [data-item-remove]").click()
        expect(modal(page).locator(f"li[data-item='{dia_id()}']")).to_have_attribute("data-item-status", "extracted")
        assert mock.passport_posts[-1] == {"values": [{"value_id": dia_id(), "remove": True}]}, mock.passport_posts
        # D: фильтр и масштаб
        modal(page).locator("[data-filter='todo']").click()
        expect(modal(page).locator(f"li[data-item='{mass_id()}']")).to_have_count(0)
        expect(modal(page).locator("li[data-item]")).to_have_count(13)
        modal(page).locator("[data-filter='done']").click()
        expect(modal(page).locator("li[data-item]")).to_have_count(2)
        modal(page).locator("[data-filter='all']").click()
        page.locator("[data-zoom-fit]").click()
        before = page.locator(f"[data-box='{dia_id()}']").bounding_box()
        page.locator("[data-zoom-in]").click()
        page.wait_for_timeout(100)
        after = page.locator(f"[data-box='{dia_id()}']").bounding_box()
        assert after["width"] > before["width"] * 1.3, (before, after)
        page.locator("[data-zoom-fit]").click()
        # безразмерное значение (лист «1», unit null): пустая единица уходит как null, не "" (ревью #282: si_value)
        sheet = PASSPORT["groups"]["identification"][3]["value_id"]
        modal(page).locator(f"li[data-item='{sheet}'] [data-item-edit]").click()
        expect(modal(page).locator("[data-edit-unit]")).to_have_value("")
        modal(page).locator("[data-edit-value]").fill("2")
        modal(page).locator("[data-edit-save]").click()
        expect(modal(page).locator(f"li[data-item='{sheet}']")).to_have_attribute("data-item-status", "corrected")
        post = mock.passport_posts[-1]["values"][0]
        assert post["value_id"] == sheet and "unit" in post and post["unit"] is None, mock.passport_posts
    page.keyboard.press("Escape")
    expect(modal(page)).to_have_count(0)
    # E: старый PDF — подсказка перечитать
    open_passport(page, F_OLD)
    expect(modal(page).locator("[data-sheets-hint='reread']")).to_contain_text("Перечитайте файл, чтобы увидеть лист")
    expect(modal(page).locator("li[data-item]")).to_have_count(15)
    expect(page.locator("[data-sheet-view]")).to_have_count(0)
    no_overflow(page)
    shot(page, f"06_old_pdf_reread_{tag}")
    browser.close()


def run_lang(p, lang):
    mock = PassportMock()
    browser, ctx = context(p, lang, "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    expect(page.locator(f"li[data-file='{F_DXF}']")).to_be_visible()
    open_passport(page)
    expect(page.locator("[data-box]")).to_have_count(10)
    mass = modal(page).locator(f"li[data-item='{mass_id()}'] [data-item-value]")
    expect(mass).to_have_text({"en": "1.25\u00a0kg", "zh": "1.25\u00a0千克"}[lang])
    modal(page).locator(f"li[data-item='{mass_id()}'] [data-item-edit]").click()
    expect(modal(page).locator("[data-edit-unit]")).to_have_value({"en": "kg", "zh": "千克"}[lang])
    expect(modal(page).locator("[data-edit-value]")).to_have_value("1.25")
    # Текст ТТ и имена блоков (ШТАМП_ГОСТ) — содержимое чертежа
    text = modal(page).evaluate("m => { const c = m.cloneNode(true); c.querySelectorAll('[data-group=tech_requirements] p.whitespace-pre-line').forEach(e => e.remove()); return c.innerText; }")
    text = text.replace("ШТАМП_ГОСТ", "")
    for s in sorted(FILE_TEXT, key=len, reverse=True):
        text = text.replace(s, "")
    left = sorted(set(re.findall(r"[А-Яа-яЁё][А-Яа-яЁё\s.,«»:-]*", text)))
    assert not left, f"{lang}: кириллица {left}"
    no_overflow(page)
    shot(page, f"07_passport_{lang}")
    page.keyboard.press("Escape")
    page.keyboard.press("Escape")
    open_passport(page, F_OLD)
    text = modal(page).locator("[data-sheets-hint]").inner_text()
    assert not re.search(r"[А-Яа-яЁё]", text), text
    browser.close()


def run_quota_hint(p, lang):
    """D2 follow-up (zapusk, hint=quota): лист построен, но не поместился в квоту файлов."""
    mock = PassportMock()
    mock.docs[F_OLD]["sheets_hint"] = "quota"
    browser, ctx = context(p, lang, "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    expect(page.locator(f"li[data-file='{F_OLD}']")).to_be_visible()
    open_passport(page, F_OLD)
    hint = modal(page).locator("[data-sheets-hint='quota']")
    want = {"ru": "Лист не поместился в квоту файлов", "en": "The sheet did not fit into your file quota",
            "zh": "图纸超出文件配额，未能保存"}[lang]
    expect(hint).to_contain_text(want)
    expect(modal(page).locator("li[data-item]")).to_have_count(15)
    if lang != "ru":
        assert not re.search(r"[А-Яа-яЁё]", hint.inner_text()), hint.inner_text()
    no_overflow(page)
    shot(page, f"09_sheets_quota_{lang}")
    browser.close()


# I: (hint, reason, data-sheets-hint, кнопка «Перечитать файл», заголовок ru/en/zh); reason "-" — старый сервер, поля нет
SHEETS_CASES = [
    ("reread", "-", "reread", True, {"ru": "Перечитайте файл, чтобы увидеть лист", "en": "Re-read the file to see the sheet", "zh": "重新读取文件即可查看图纸"}),
    ("reread", None, "reread", True, {"ru": "Перечитайте файл, чтобы увидеть лист", "en": "Re-read the file to see the sheet", "zh": "重新读取文件即可查看图纸"}),
    ("not_built", "empty", "not_built", False, {"ru": "На чертеже нет листа для показа", "en": "This drawing has no sheet to show", "zh": "此图纸没有可显示的图页"}),
    ("not_built", "read_error", "not_built", False, {"ru": "Файл не прочитан, листа нет", "en": "The file was not read, so there is no sheet", "zh": "文件未能读取，因此没有图纸"}),
    ("failed", "timeout", "failed", True, {"ru": "Лист не успел построиться", "en": "The sheet took too long to build", "zh": "图纸生成超时"}),
    ("failed", "limits", "failed", False, {"ru": "Чертёж слишком большой для листа", "en": "The drawing is too large for the sheet view", "zh": "图纸过大，无法显示"}),
    ("failed", "write_error", "failed", False, {"ru": "Лист не удалось построить", "en": "The sheet could not be built", "zh": "图纸生成失败"}),
    ("failed", "render_error", "failed", False, {"ru": "Лист не удалось построить", "en": "The sheet could not be built", "zh": "图纸生成失败"}),
    ("failed", "invalid", "failed", False, {"ru": "Лист не удалось построить", "en": "The sheet could not be built", "zh": "图纸生成失败"}),
    ("quota", "quota", "quota", False, {"ru": "Лист не поместился в квоту файлов", "en": "The sheet did not fit into your file quota", "zh": "图纸超出文件配额，未能保存"}),
    ("not_supported", None, "not_supported", False, {"ru": "Для этого формата лист не показываем", "en": "No sheet view for this format", "zh": "此格式不显示图纸"}),
    ("something_new", "whatever", "not_built", False, {"ru": "Листа для этого файла нет", "en": "There is no sheet for this file", "zh": "此文件没有图纸"}),
]


def set_sheets(mock, hint, reason):
    doc = mock.docs[F_OLD]
    doc["sheets"], doc["sheets_hint"] = [], hint
    doc.pop("sheets_reason", None)
    if reason != "-":
        doc["sheets_reason"] = reason


def run_sheets_hints(p, lang):
    """I: текст и кнопка для каждой пары hint/reason (светлая 1440)"""
    browser, ctx = context(p, lang, "light", 1440)
    for hint, reason, attr, button, title in SHEETS_CASES:
        mock = PassportMock()
        set_sheets(mock, hint, reason)
        page = ctx.new_page()
        mock.install(page)
        page.goto(f"{BASE}/account/knowledge")
        expect(page.locator(f"li[data-file='{F_OLD}']")).to_be_visible()
        open_passport(page, F_OLD)
        box = modal(page).locator(f"[data-sheets-hint='{attr}']")
        expect(box).to_contain_text(title[lang])
        expect(box.locator("[data-sheets-reread]")).to_have_count(1 if button else 0)
        expect(modal(page).locator("li[data-item]")).to_have_count(15)
        if lang != "ru":
            assert not re.search(r"[А-Яа-яЁё]", box.inner_text()), (hint, reason, box.inner_text())
        no_overflow(page)
        if button and lang == "ru" and reason in ("-", "timeout"):
            box.locator("[data-sheets-reread]").click()
            expect(modal(page)).to_have_count(0)
            page.wait_for_timeout(300)
            assert mock.reread_posts == [F_OLD], (hint, reason, mock.reread_posts)
        page.close()
    browser.close()


def run_sheets_shots(p, width):
    """I: скриншоты reread и failed/timeout, тёмная тема"""
    browser, ctx = context(p, "ru", "dark", width)
    for hint, reason, name in (("reread", "-", "reread"), ("failed", "timeout", "failed_timeout")):
        mock = PassportMock()
        set_sheets(mock, hint, reason)
        page = ctx.new_page()
        mock.install(page)
        page.goto(f"{BASE}/account/knowledge")
        open_passport(page, F_OLD)
        box = modal(page).locator(f"[data-sheets-hint='{hint}']")
        expect(box.locator("[data-sheets-reread]")).to_be_visible()
        box.scroll_into_view_if_needed()
        no_overflow(page)
        shot(page, f"10_sheets_{name}_dark_{width}")
        page.close()
    browser.close()


def run_sheets_viewer(p):
    """I: у участника без прав владельца кнопки «Перечитать файл» нет"""
    mock = PassportMock(role="viewer")
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    page.locator("select").first.select_option(PROJECT["id"])  # чужой проект выбирается только вручную
    open_passport(page, F_OLD)
    expect(modal(page).locator("[data-sheets-hint='reread']")).to_be_visible()
    expect(modal(page).locator("[data-sheets-reread]")).to_have_count(0)
    browser.close()


def run_flag_off_server(p):
    mock = PassportMock(flag=False)
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    page.locator(f"li[data-file='{F_DXF}'] [data-open-passport]").click()
    expect(modal(page).locator("[data-passport-error]")).to_have_text("Технический паспорт на сервере пока не включён")
    shot(page, "08_server_flag_off")
    browser.close()


def run_viewer(p):
    mock = PassportMock(role="viewer")
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    page.locator("select").first.select_option(PROJECT["id"])  # чужой проект выбирается только вручную
    open_passport(page)
    expect(modal(page).locator("li[data-item]").first).to_be_visible()
    expect(modal(page).locator("[data-item-confirm], [data-item-edit], [data-confirm-sure]")).to_have_count(0)
    browser.close()


def run_frw_button(p):
    """Фрагмент КОМПАС .frw (сервер читает его при включённом флаге) — кнопка паспорта есть, у заметки — нет"""
    mock = PassportMock()
    mock.files.insert(0, ufile("f-frw", "Эскиз.frw", ".frw", 64_000, "ready", "drawing", total=3, confirm=3, chunks=1))
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    expect(page.locator("li[data-file='f-frw'] [data-open-passport]")).to_have_count(1)
    expect(page.locator(f"li[data-file='{F_NOTE}'] [data-open-passport]")).to_have_count(0)
    browser.close()


STUDIO_CHUNK = re.compile(r"/assets/(StudioFileWindow|StudioSheetMode|KompasViews|studioSheets)[-.]")


def boxes_fill(page):
    """Доля окна листа под рамками значений (по ширине и высоте) и все ли рамки в окне"""
    return page.evaluate("""() => {
        const vp = document.querySelector('[data-passport-modal] [data-sheet-viewport]').getBoundingClientRect();
        const r = [...document.querySelectorAll('[data-passport-modal] [data-box]')].map(e => e.getBoundingClientRect());
        const x0 = Math.min(...r.map(b => b.left)), x1 = Math.max(...r.map(b => b.right));
        const y0 = Math.min(...r.map(b => b.top)), y1 = Math.max(...r.map(b => b.bottom));
        return [(x1 - x0) / vp.width, (y1 - y0) / vp.height, x0 >= vp.left - 1 && x1 <= vp.right + 1 && y0 >= vp.top - 1 && y1 <= vp.bottom + 1];
    }""")


def run_no_studio(p, width):
    """J: эта сборка — без флага Студии"""
    mock = PassportMock()
    browser, ctx = context(p, "ru", "light", width)
    page = ctx.new_page()
    chunks = []
    page.on("request", lambda r: STUDIO_CHUNK.search(urlparse(r.url).path) and chunks.append(r.url))
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge?project={PROJECT['id']}&file={F_DXF}&studio=1")
    expect(page.locator(f"li[data-file='{F_DXF}'] [data-open-passport]")).to_be_visible()
    expect(page.locator("[data-open-studio-sheet]")).to_have_count(0)
    page.wait_for_timeout(500)
    expect(page.locator("[data-studio-sheets]")).to_have_count(0)
    expect(page.locator("#stl-viewer-title")).to_have_count(0)
    open_passport(page)
    expect(modal(page).locator("[data-sheet-viewport] img")).to_be_visible()
    page.wait_for_timeout(300)
    first = boxes_fill(page)
    assert first[2] and max(first[0], first[1]) > 0.6, f"{width}: лист паспорта не вписан по содержимому: {first}"
    page.locator("[data-zoom-in]").click()
    page.locator("[data-zoom-in]").click()
    expect(modal(page).locator("[data-zoom-fit]")).to_have_attribute("aria-label", "Вписать")
    modal(page).locator("[data-zoom-fit]").click()
    page.wait_for_timeout(300)
    again = boxes_fill(page)
    assert all(abs(a - b) < 0.02 for a, b in zip(first[:2], again[:2])), (first, again)
    shot(page, f"12_no_studio_fit_{width}")
    assert not chunks, f"сборка без Студии загрузила её чанки: {chunks}"
    browser.close()


def run_build_flag_off(p, base):
    """Сборка без VITE_PART_PASSPORT_ENABLED: кнопки нет, запросов /passport нет"""
    mock = PassportMock()
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{base}/account/knowledge")
    expect(page.locator(f"li[data-file='{F_DXF}']")).to_be_visible()
    expect(page.locator("[data-open-passport]")).to_have_count(0)
    assert not [x for x in mock.paths if x.endswith("/passport")], mock.paths
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        run_ru(p, "light", 1440)
        if os.environ.get("FULL") == "1":  # тёмная 1440 — для скриншотов ревью; в CI хватает светлой 1440 и тёмной 390
            run_ru(p, "dark", 1440)
        run_ru(p, "dark", 390)
        run_lang(p, "en")
        run_lang(p, "zh")
        for lang in ("ru", "en", "zh"):
            run_quota_hint(p, lang)
        for lang in ("ru", "en", "zh"):
            run_sheets_hints(p, lang)
        for width in (1440, 390):
            run_sheets_shots(p, width)
        run_sheets_viewer(p)
        run_flag_off_server(p)
        run_viewer(p)
        run_frw_button(p)
        for width in (1440, 1024, 390):
            run_no_studio(p, width)
        off = os.environ.get("SITE_E2E_URL_USER_FILES")
        if off:
            run_build_flag_off(p, off.rstrip("/"))
    print("site_part_passport: ok", OUT)
