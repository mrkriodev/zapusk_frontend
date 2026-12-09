"""Информационные замечания читателя в «Как я понял» — серым примечанием, а не оранжевым предупреждением.

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    SITE_E2E_URL_USER_FILES=http://localhost:4174 BASE=http://localhost:4174 python3 e2e/site_doc_notes.py [OUT_DIR]

Сценарии (1440 светлая: ru, en, zh; 390 тёмная: ru, en):
  N01.xlsx (status=partial) — macro_ignored, formula_computed, hidden_sheet (_INFO в api/user_files_readers/table.py)
           серыми примечаниями с текстом на языке сайта, cols_limit — по-прежнему оранжевым предупреждением;
  N02.csv  (status=ok) — неизвестный код замечания тоже серым примечанием (при ok читатель счёл его некритичным),
           csv_dialect скрыт, предупреждений нет;
  N03.docx (status=ok) — values_truncated (как в kompas.py) и коды *_limit всегда оранжевым предупреждением, даже при ok.

DOC_NOTES_BEFORE=1 — только снимки экрана (для сравнения «до»), без проверок.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/doc_notes")
import site_chat_attach as attach  # noqa: E402

BEFORE = os.environ.get("DOC_NOTES_BEFORE") == "1"
MIX, OK, TRUNC = "N01.xlsx", "N02.csv", "N03.docx"
TRUNC_MSG = "Больше 400 значений: 12 размеров не выданы"
LIMIT_MSG = "Прочитаны первые 5000 строк таблицы."
COLS = "В 2 строках больше 200 столбцов: прочитаны первые 200, остальные отброшены."
FUTURE = "Новое замечание читателя: проверьте единицы."
TEXTS = {
    "ru": ["Макросы не выполнялись", "Формулы пересчитаны", "В файле есть скрытый лист · лист Скрытый"],
    "en": ["Macros were not run", "Formulas were recalculated", "The file has a hidden sheet · sheet Скрытый"],
    "zh": ["宏未执行", "公式已重新计算", "文件中有隐藏工作表"],
}

mix = attach.doc("f-n01", "table", [attach.param(0, "thrust_N", "Тяга", 5000, "Н", 5000, {"sheet": "Расчёт", "cell": "B2"}, 0.97)])
mix["status"] = "partial"
mix["errors"] = [
    {"code": "macro_ignored", "message": "В книге есть макросы VBA. Они не выполнялись."},
    {"code": "formula_computed", "message": "Значения 3 формул без кэша вычислены читателем, их нужно проверить."},
    {"code": "hidden_sheet", "message": "Лист «Скрытый» скрыт, но прочитан.", "ref": {"sheet": "Скрытый"}},
    {"code": "cols_limit", "message": COLS},
]
ok = attach.doc("f-n02", "table", [attach.param(0, "thrust_N", "Тяга", 4000, "Н", 4000, {"sheet": None, "cell": "B2"}, 0.97)])
ok["errors"] = [{"code": "csv_dialect", "message": "encoding=utf-8; delimiter=;; decimal=,"}, {"code": "future_note", "message": FUTURE}]
trunc = attach.doc("f-n03", "note", [attach.param(0, "thrust_N", "Тяга", 3000, "Н", 3000, {"page": 1}, 0.97)])
trunc["errors"] = [{"code": "values_truncated", "message": TRUNC_MSG}, {"code": "table_rows_limit", "message": LIMIT_MSG}]
for name, d, kind in ((MIX, mix, "table"), (OK, ok, "table"), (TRUNC, trunc, "note")):
    attach.DOCS[name] = d
    attach.EXT_KIND[name] = kind
    attach.SCHEDULE[name] = [("reading", 50, False), ("ready", 100, False)]


def shot(page, name):
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"{name}.png"))


def color(locator):
    return locator.evaluate("e => getComputedStyle(e).color")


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
    attach.pick(page, [MIX, OK, TRUNC])
    card_mix = page.locator("[data-understood]").filter(has_text=MIX)
    card_ok = page.locator("[data-understood]").filter(has_text=OK)
    card_trunc = page.locator("[data-understood]").filter(has_text=TRUNC)
    expect(card_mix).to_be_visible(timeout=30000)
    expect(card_ok).to_be_visible(timeout=30000)
    tag = f"{width}_{theme}_{lang}"
    card_mix.scroll_into_view_if_needed()
    shot(page, f"{'before' if BEFORE else 'after'}_notes_mix_{tag}")
    card_ok.scroll_into_view_if_needed()
    shot(page, f"{'before' if BEFORE else 'after'}_notes_ok_{tag}")
    expect(card_trunc).to_be_visible(timeout=30000)
    card_trunc.scroll_into_view_if_needed()
    shot(page, f"{'before' if BEFORE else 'after'}_notes_trunc_{tag}")
    if not BEFORE:
        # partial: три информационных кода — серые примечания на языке сайта, cols_limit — оранжевое предупреждение
        notes = card_mix.locator("[data-doc-notes] li")
        expect(notes).to_have_count(3)
        for i, text in enumerate(TEXTS[lang]):
            expect(notes.nth(i)).to_contain_text(text)
        warns = card_mix.locator("[data-doc-warnings] li")
        expect(warns).to_have_count(1)
        expect(warns.first).to_contain_text(COLS)
        expect(card_mix.locator("[data-doc-warnings]")).not_to_contain_text("макрос")
        assert color(notes.first) != color(warns.first), "примечание того же цвета, что предупреждение"
        if lang != "ru":
            expect(card_mix.locator("[data-doc-notes]")).not_to_contain_text("Макросы")
        # ok: неизвестный код — серым примечанием, служебная строка чтения скрыта, предупреждений нет
        expect(card_ok.locator("[data-doc-note='future_note']")).to_have_text(FUTURE)
        expect(card_ok.locator("[data-doc-warnings]")).to_have_count(0)
        expect(card_ok).not_to_contain_text("encoding=")
        # ok, но часть данных не выдана: усечение и лимиты — оранжевым предупреждением, не примечанием
        expect(card_trunc.locator("[data-doc-warning='values_truncated']")).to_contain_text(TRUNC_MSG)
        expect(card_trunc.locator("[data-doc-warning='table_rows_limit']")).to_contain_text(LIMIT_MSG)
        expect(card_trunc.locator("[data-doc-notes]")).to_have_count(0)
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
    print("site_doc_notes: ok")


if __name__ == "__main__":
    main()
