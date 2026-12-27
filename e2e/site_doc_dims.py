"""Размеры чертежа в «Как я понял» и техническом паспорте: знаки ⌀/R/M, отклонения с посадкой, углы, единицы на языке сайта,
счётчики и раскрываемый просмотр таблиц и текста. Показ общий (src/userFiles/dimText.ts), подтверждаемые значения прежние.

    VITE_USER_FILES_ENABLED=1 VITE_PART_PASSPORT_ENABLED=1 npx vite build --outDir dist-part-passport
    npx vite preview --outDir dist-part-passport --port 4178 &
    python3 e2e/site_doc_dims.py [OUT_DIR]

Фрагмент КОМПАС .frw (поля — как в ответе /document и /passport сервера): 9 размеров с уверенностью 0,75, два — card=folded.
Сценарии (ru: 1440 светлая и 390 тёмная; en, zh: 1440 светлая):
  1. Строка файла: «с низкой уверенностью: 9» (счёт сервера при чтении), в карточке — «Ждут ручного подтверждения: 7»
     и «Ещё 2 значения — проверьте» (7 видимых + 2 свёрнутых).
  2. Карточка: «⌀16 мм», «R8 мм», «M12», «37°38′», «⌀8 H10 (+0,058) мм», «20 h6 (−0,013) мм», «25 ±0,15 мм»; свёрнутые
     «40 (−0,025 −0,05) мм» (без «+-»), «3 (+0,14) мм»; подписи «Диаметр», «Радиус», «Резьба», «Угол».
  3. «Ещё в файле: таблиц: 3, фрагментов текста: 2» раскрывается: таблица «Размеры» с подписями столбцов на языке сайта и текст;
     разряды только в столбцах размеров («12 500»), артикул 1234567 общей таблицы — как в файле, «Листы» — на языке сайта.
  4. Паспорт: те же размеры как на чертеже, без «мм»; «3 (+0,14)» не теряется.
  5. «Подтвердить» размер в паспорте → POST {value_id} без значения (отправка прежняя).
"""
import copy
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/doc_dims")
import site_part_passport as pp  # noqa: E402
from site_user_files import context, ufile  # noqa: E402

F_FRW = "f-frw"
NAME = "fragment.frw"
M = "\u2212"
# (value, unit, prefix, fit, tol_plus, tol_minus, folded)
DIMS = [
    (25, "mm", None, None, 0.15, -0.15, False),
    (16, "mm", "⌀", None, None, None, False),
    (8, "mm", "R", None, None, None, False),
    (37.633333, "deg", None, None, None, None, False),
    (8, "mm", "⌀", "H10", 0.058, 0, False),
    (20, "mm", None, "h6", 0, -0.013, False),
    (12, "mm", "M", None, None, None, False),
    (40, "mm", None, None, -0.025, -0.05, True),
    (3, "mm", None, None, 0.14, None, True),
]
CARD = {
    "ru": ["25 ±0,15 мм", "⌀16 мм", "R8 мм", "37°38′", "⌀8 H10 (+0,058) мм", f"20 h6 ({M}0,013) мм", "M12", f"40 ({M}0,025 {M}0,05) мм", "3 (+0,14) мм"],
    "en": ["25 ±0.15 mm", "⌀16 mm", "R8 mm", "37°38′", "⌀8 H10 (+0.058) mm", f"20 h6 ({M}0.013) mm", "M12", f"40 ({M}0.025 {M}0.05) mm", "3 (+0.14) mm"],
    "zh": ["25 ±0.15 毫米", "⌀16 毫米", "R8 毫米", "37°38′", "⌀8 H10 (+0.058) 毫米", f"20 h6 ({M}0.013) 毫米", "M12", f"40 ({M}0.025 {M}0.05) 毫米", "3 (+0.14) 毫米"],
}
LABELS = {
    "ru": ["Размер", "Диаметр", "Радиус", "Угол", "Диаметр", "Размер", "Резьба"],
    "en": ["Dimension", "Diameter", "Radius", "Angle", "Diameter", "Dimension", "Thread"],
}
HEADER = ["№", "Вид", "Текст на чертеже", "Знак", "Номинал", "Ед.", "Верх. откл.", "Ниж. откл.", "Посадка", "Подпись", "По геометрии", "Проверка", "Ссылка"]


def doc():
    dims = []
    for i, (v, u, pre, fit, tp, tm, folded) in enumerate(DIMS):
        d = {"value_id": f"dimensions/{i}", "value": v, "unit": u, "ref": {"block": f"flat@0x{100 + i:x}"}, "confidence": 0.75, "needs_confirm": True}
        d.update({k: x for k, x in (("prefix", pre), ("fit", fit), ("tol_plus", tp), ("tol_minus", tm)) if x is not None})
        if folded:
            d["card"] = "folded"
        dims.append(d)
    rows = [[1, "линейный", "25±0,15", None, 25, "mm", 0.15, -0.15, None, None, 25, "совпадает с геометрией", "flat@0x64"],
            [2, "диаметр", "⌀16", "⌀", 16, "mm", None, None, None, None, 16, "совпадает с геометрией", "flat@0x65"],
            [3, "линейный", "12500", None, 12500, "mm", None, None, None, None, 12500, "совпадает с геометрией", "flat@0x66"]]
    # общие таблицы файла: число — как в файле (артикул без разрядов), подпись читателя «Листы» — на языке сайта
    info = {"title": "Сведения о файле", "header": ["Поле", "Значение"], "rows": [["Листы", "Model, Лист1"]], "ref": {"block": "HEADER"}, "kind": "other"}
    sheet = {"title": "Лист1", "header": ["Артикул", "Наименование"], "rows": [[1234567, "Болт М8"]], "ref": {"block": "Лист1"}, "kind": "other"}
    return {"schema": "zapusk.doc/1", "file_id": F_FRW, "kind": "drawing", "reader": {"name": "kompas-cleanroom", "version": "2"}, "status": "ok",
            "errors": [], "geometry": None, "title_block": None, "params": [], "dimensions": dims,
            "tables": [{"title": "Размеры", "header": HEADER, "rows": rows, "units": [None] * len(HEADER), "ref": {"block": "flat@0x64"}, "kind": "other"}, info, sheet],
            "formulas": [], "text_chunks": [{"text": "1. Неуказанные предельные отклонения размеров H14, h14, ±IT14/2.", "ref": {"block": "flat@0x900"}},
                                            {"text": "2. Острые кромки притупить.", "ref": {"block": "flat@0x950"}}]}


def passport():
    p = copy.deepcopy(pp.PASSPORT)
    p["file_id"] = F_FRW
    p["version"]["source_format"] = "frw"
    p["sheets"], p["sheets_hint"] = [], None
    tpl = p["groups"]["dimensions"][0]
    items = []
    for d in doc()["dimensions"]:
        i = copy.deepcopy(tpl)
        i.update(value_id=d["value_id"], value=d["value"], unit=d["unit"], extracted={"value": d["value"], "unit": d["unit"]}, confidence=0.75,
                 needs_confirm=True, method="kompas_reader", source={"file_id": F_FRW, "block": d["ref"]["block"]}, status="extracted",
                 tol_plus=d.get("tol_plus"), tol_minus=d.get("tol_minus"), fit=d.get("fit"), prefix=d.get("prefix"))
        i["shown"] = "старый показ сервера"  # сайт собирает строку сам из полей пункта
        items.append(i)
    p["groups"] = {g: [] for g in p["groups"]}
    p["groups"]["dimensions"] = items
    p["part"] = {"designation": None, "name": "fragment"}
    return p


class DimsMock(pp.PassportMock):
    def __init__(self):
        super().__init__()
        self.files.insert(0, ufile(F_FRW, NAME, ".frw", 3_100, "ready", "drawing", total=9, confirm=9, chunks=2))
        self.docs[F_FRW] = passport()
        self.recount(F_FRW)

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == f"/user-files/{F_FRW}/document":
            return self.ok(route, doc())
        if path == f"/user-files/{F_FRW}/values" and route.request.method == "GET":
            return self.ok(route, {"items": []})
        return super().handle(route)


def text(locator):
    return re.sub(r"\s+", " ", locator.inner_text().replace("\u00a0", " ")).strip()


def run(p, lang, theme, width):
    mock = DimsMock()
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(f"{os.environ.get('BASE_PATH', pp.BASE)}/account/knowledge")
    row = page.locator(f"li[data-file='{F_FRW}']")
    expect(row).to_be_visible()
    counts = {"ru": "с низкой уверенностью: 9", "en": "low confidence: 9", "zh": "低置信度：9"}[lang]
    expect(row.locator("[data-counts]")).to_contain_text(counts)
    row.locator("[data-open-card]").click()
    card = page.locator(f"[data-file-card='{F_FRW}']")
    expect(card).to_be_visible()
    expect(card.locator("[data-waiting]")).to_have_attribute("data-waiting", "7")
    tag = f"{lang}_{theme}_{width}"
    card.scroll_into_view_if_needed()
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"01_card_{tag}.png"), full_page=False)
    for i in range(7):
        li = card.locator(f"li[data-field-key='dimensions/{i}']")
        got = text(li)
        assert CARD[lang][i] in got, f"{lang} dimensions/{i}: «{got}» без «{CARD[lang][i]}»"
        if lang in LABELS:
            assert got.startswith(LABELS[lang][i]), f"{lang} dimensions/{i}: подпись «{got[:30]}»"
    assert "+-" not in text(card) and "+−" not in text(card)
    if lang != "ru":
        assert " мм" not in text(card) and "deg" not in text(card)
    # свёрнутые: «Ещё 2 значения — проверьте»
    card.locator("[data-folded-toggle]").click()
    for i in (7, 8):
        got = text(card.locator(f"li[data-field-key='dimensions/{i}']"))
        assert CARD[lang][i] in got, f"{lang} dimensions/{i}: «{got}»"
    # таблица и текст файла — по раскрытию
    toggle = card.locator("[data-extras-toggle]")
    expect(toggle).to_have_attribute("aria-expanded", "false")
    toggle.click()
    expect(toggle).to_have_attribute("aria-expanded", "true")
    table = card.locator("[data-doc-table='Размеры']")
    expect(table.locator("tbody tr")).to_have_count(3)
    # разряды — только в столбцах размеров: «Номинал» 12 500, «№» и артикул — как в файле
    NB = "\u00a0"
    big = {"ru": f"12{NB}500", "en": "12,500", "zh": "12,500"}[lang]
    expect(table.locator("tbody tr").nth(2).locator("td").nth(4)).to_have_text(big)
    expect(table.locator("tbody tr").nth(2).locator("td").nth(10)).to_have_text(big)
    expect(table.locator("tbody tr").nth(2).locator("td").nth(2)).to_have_text("12500")
    expect(card.locator("[data-doc-table='Лист1'] tbody td").first).to_have_text("1234567")
    expect(card.locator("[data-doc-table='Сведения о файле'] tbody td").first).to_have_text({"ru": "Листы", "en": "Sheets", "zh": "图纸页"}[lang])
    expect(table.locator("thead")).to_contain_text({"ru": "Текст на чертеже", "en": "Text on the drawing", "zh": "图纸上的文字"}[lang])
    expect(table.locator("tbody")).to_contain_text({"ru": "диаметр", "en": "diameter", "zh": "直径"}[lang])
    # столбец «Ед.» — на языке сайта
    expect(table.locator("tbody tr").first.locator("td").nth(5)).to_have_text({"ru": "мм", "en": "mm", "zh": "毫米"}[lang])
    expect(card.locator("[data-doc-text]")).to_have_count(2)
    expect(card.locator("[data-doc-text]").first).to_contain_text("±IT14/2")
    table.scroll_into_view_if_needed()
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"02_extras_{tag}.png"))
    if width < 600:
        overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"
    # паспорт: тот же вид, что в карточке, с единицей
    pp.open_passport(page, F_FRW)
    for i in range(9):
        want = CARD[lang][i]
        got = text(pp.modal(page).locator(f"li[data-item='dimensions/{i}'] [data-item-value]"))
        assert got == want, f"паспорт {lang} dimensions/{i}: «{got}» != «{want}»"
    if lang in LABELS:
        expect(pp.modal(page).locator("li[data-item='dimensions/3']")).to_contain_text(LABELS[lang][3])
        expect(pp.modal(page).locator("li[data-item='dimensions/6']")).to_contain_text(LABELS[lang][6])
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"03_passport_{tag}.png"))
    if lang == "ru" and width > 600:
        # отправка прежняя: подтверждение размера — только value_id
        pp.modal(page).locator("li[data-item='dimensions/4'] button").filter(has_text="Подтвердить").first.click()
        expect(pp.modal(page).locator("li[data-item='dimensions/4']")).to_have_attribute("data-item-status", "confirmed")
        assert mock.passport_posts[-1] == {"values": [{"value_id": "dimensions/4"}]}, mock.passport_posts
    assert not errors, errors
    browser.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        for lang, theme, width in (("ru", "light", 1440), ("ru", "dark", 390), ("en", "light", 1440), ("zh", "light", 1440), ("en", "dark", 390)):
            run(p, lang, theme, width)
            print(f"ok {lang} {theme} {width}")
    print("site_doc_dims: ok")


if __name__ == "__main__":
    main()
