"""Замечания распознавания сканов (scan_ocr_*) в «Как я понял» чата.

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    SITE_E2E_URL_USER_FILES=http://localhost:4174 BASE=http://localhost:4174 python3 e2e/site_scan_ocr.py [OUT_DIR]

Сценарий (1440 светлая: ru, en, zh; 390 тёмная: ru, en): скан чертежа S01.pdf (status=partial). Предупреждения: no_text_layer
и три scan_ocr_*; примечания: три информационных и scan_ocr_check_designation (информационное, у сервера последним).
В чате видны первые три каждого списка (limit=3): «сверьте обозначение» — первым серым примечанием, не выпадает;
у поля «Обозначение» — своя пометка. На ru у остальных scan_ocr_* — подробное сообщение сервера,
на en/zh — перевод сайта без русского текста (и у no_text_layer).

SCAN_OCR_BEFORE=1 — только снимки экрана (для сравнения «до»), без проверок.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/scan_ocr")
import site_chat_attach as attach  # noqa: E402

BEFORE = os.environ.get("SCAN_OCR_BEFORE") == "1"
SCAN = "S01.pdf"
NO_TEXT = ("Нет текстового слоя (страницы: 1): это скан. Со скана распознаётся только основная надпись "
           "(значения отмечены «распознано со скана» — проверьте по картинке); размеры и технические требования "
           "введите вручную или выгрузите из CAD векторный PDF.")
UNSURE = "Страница 1: со скана не прочитаны уверенно графы: масса — введите их вручную (рукописное и неразборчивое не угадываем)."
CHECK = {
    "ru": "Прочитано без дообученной модели: сверьте обозначение с чертежом · с. 1",
    "en": "Read without the fine-tuned model: check the designation against the drawing",
    "zh": "未使用微调模型读取：请对照图纸核对代号",
}
MARK = {
    "ru": "Прочитано без дообученной модели — сверьте с чертежом",
    "en": "Read without the fine-tuned model: check it against the drawing",
    "zh": "未使用微调模型读取：请对照图纸核对",
}
UNSURE_TEXT = {"ru": UNSURE, "en": "Some title block cells on the scan were not read reliably", "zh": "扫描件上部分标题栏栏目未能可靠识别"}

scan = attach.doc("f-s01", "drawing")
scan["status"] = "partial"
scan["title_block"] = {"designation": "АБВГ.301122.004", "name": "Корпус форсунки", "material": None, "mass_kg": None,
                       "scale": "1:1", "sheet": None, "ref": {"page": 1}, "confidence": 0.9}
scan["errors"] = [
    {"code": "no_text_layer", "message": NO_TEXT, "ref": {"page": 1}},
    {"code": "scan_ocr_unsure", "message": UNSURE, "ref": {"page": 1}},
    {"code": "scan_ocr_pages_limit", "message": "Страниц-сканов 4, распознаны первые 3; страницы 4–4 не распознавались (лимит 3).",
     "ref": {"page": 4}},
    {"code": "scan_ocr_timeout", "message": "Страница 3: распознавание не уложилось в 20 с.", "ref": {"page": 3}},
    {"code": "persons_hidden", "message": "Фамилии (2) не выданы"},
    {"code": "units_guess", "message": "Единицы чертежа не указаны, приняты миллиметры."},
    {"code": "dwg_converted", "message": "Файл прочитан после преобразования."},
    {"code": "scan_ocr_check_designation", "message": "Прочитано без дообученной модели: сверьте обозначение с чертежом.",
     "ref": {"page": 1}},
]
attach.DOCS[SCAN] = scan
attach.EXT_KIND[SCAN] = "drawing"
attach.SCHEDULE[SCAN] = [("reading", 50, False), ("ready", 100, False)]


def run(p, theme, width, lang):
    mock = attach.AttachMock()
    browser, ctx = attach.context(p, theme, width)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(attach.BASE + "/lab?conversation=c-chamber")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    attach.pick(page, [SCAN])
    card = page.locator("[data-understood]").filter(has_text=SCAN)
    expect(card).to_be_visible(timeout=30000)
    card.scroll_into_view_if_needed()
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"{'before' if BEFORE else 'after'}_scan_ocr_{width}_{theme}_{lang}.png"))
    if not BEFORE:
        # примечания: лимит чата прежний (3), «сверьте обозначение» — первым, хотя у сервера последнее из четырёх
        notes = card.locator("[data-doc-notes] li")
        expect(notes).to_have_count(3)
        expect(notes.nth(0)).to_have_attribute("data-doc-note", "scan_ocr_check_designation")
        expect(notes.nth(0)).to_contain_text(CHECK[lang])
        expect(card.locator("[data-doc-warning='scan_ocr_check_designation']")).to_have_count(0)  # не оранжевым
        warns = card.locator("[data-doc-warnings] li")
        expect(warns).to_have_count(3)
        expect(warns.nth(0)).to_have_attribute("data-doc-warning", "no_text_layer")
        expect(warns.nth(1)).to_have_attribute("data-doc-warning", "scan_ocr_unsure")
        expect(warns.nth(1)).to_contain_text(UNSURE_TEXT[lang])
        row = card.locator("[data-field-key='title_block/designation']")
        expect(row).to_contain_text("АБВГ.301122.004")
        expect(row).to_contain_text(MARK[lang])
        expect(row).to_have_attribute("data-level", "atypical")
        expect(row.locator("[data-low]")).to_have_count(0)  # уверенность 90 % — не «низкая», причина в пометке
        # счёт «сверить с чертежом» — отдельно от «С низкой уверенностью»
        expect(card.locator("[data-check-count]")).to_have_attribute("data-check-count", "1")
        expect(card.locator("[data-check-count]")).to_contain_text({"ru": "Нужно сверить с чертежом: 1", "en": "To check against the drawing: 1", "zh": "需对照图纸核对：1"}[lang])
        # остальные поля основной надписи — без пометки
        expect(card.locator("[data-field-key='title_block/name']")).not_to_contain_text(MARK[lang])
        if lang != "ru":
            # на en/zh — без русских сообщений сервера, включая no_text_layer
            expect(card.locator("[data-doc-warnings]")).not_to_contain_text("Страница")
            expect(card.locator("[data-doc-warnings]")).not_to_contain_text("Нет текстового слоя")
            expect(warns.nth(0)).to_contain_text({"en": "No text layer", "zh": "无文本层"}[lang])
        else:
            expect(warns.nth(0)).to_contain_text(NO_TEXT)
        if width < 600:
            attach.no_overflow(page)
    assert not errors, errors
    browser.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        for theme, width, langs in (("light", 1440, ("ru", "en", "zh")), ("dark", 390, ("ru", "en"))):
            for lang in langs:
                run(p, theme, width, lang)
            print(f"ok {width} {theme}")
    print("site_scan_ocr: ok")


if __name__ == "__main__":
    main()
