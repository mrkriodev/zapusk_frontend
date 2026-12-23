"""Плашка status_message у активного источника в карточке (zapusk #320, 4f1b38e).

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/knowledge_status_note.py [OUT_DIR]

На 1440 и 390, светлая и тёмная тема (состояние источников задаётся в моке, без загрузок):
- распознавание выключено: «Не распознаны страницы без текстового слоя — сканы или рисунки (12 из 136 стр.): … —
  распознавание выключено, в поиск они не попали; после включения переиндексируйте источник.» — плашкой, как есть;
- сбой распознавания с длинным списком страниц и пустыми страницами — текст полностью, переносится, плашка в ширине
  экрана, без горизонтальной прокрутки;
- активный источник без сообщения (и с сообщением из пробелов) — плашки нет;
- у needs_ocr по-прежнему своя плашка, вторая не появляется.
Снимки: OUT_DIR/note-<что>-<ш>-<тема>.png (почта администратора закрыта).
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_knowledge  # noqa: E402
import knowledge_ocr_texts as kt  # noqa: E402
from ideas2_screens_helpers import ARGS  # noqa: E402

BASE = kt.BASE
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/knowledge_status_note")
OUT.mkdir(parents=True, exist_ok=True)
kt.OUT = OUT
check = kt.check

OFF = mock_knowledge.page_notes(12)
GLITCH = mock_knowledge.page_notes(37, "tesseract завершился с ошибкой.", 3)


def src(sid):
    return next(x for x in mock_knowledge.STATE["sources"] if x["id"] == sid)


def open_card(page, sid, title_part):
    page.goto(f"{BASE}/knowledge/sources/{sid}")
    expect(page.get_by_role("heading", name="Сведения")).to_be_visible(timeout=15000)
    expect(page.get_by_role("heading", level=1)).to_contain_text(title_part)


def layout_ok(page, note, label):
    box = note.bounding_box()
    vw = page.viewport_size["width"]
    check(bool(box) and box["x"] >= 0 and box["x"] + box["width"] <= vw, f"{label}: плашка в ширине экрана {box}")
    sw = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check(sw[0] <= sw[1], f"{label}: без горизонтальной прокрутки {sw}")


def run(browser, width, dark):
    tag = f"{width}-{'dark' if dark else 'light'}"
    mock_knowledge.reset()
    active = [x for x in mock_knowledge.STATE["sources"] if x["status"] == "active"]
    a, b, c = active[0], active[1], active[2]
    a["status_message"] = OFF
    b["status_message"] = GLITCH
    c["status_message"] = "   "
    ctx, page, errors = kt.admin_page(browser, width, dark)
    note = page.get_by_test_id("source-status-note")

    open_card(page, a["id"], a["title"][:10])
    expect(note).to_have_text(OFF + ".")
    check(True, f"{tag}: распознавание выключено — текст сервера как есть")
    layout_ok(page, note, f"{tag} выключено")
    kt.shot(page, f"note-ocr-off-{tag}")

    open_card(page, b["id"], b["title"][:10])
    expect(note).to_have_text(GLITCH + ".")
    check("и ещё 17" in note.inner_text() and "повторите переиндексацией" in note.inner_text(), f"{tag}: сбой распознавания — текст полностью")
    layout_ok(page, note, f"{tag} сбой")
    kt.shot(page, f"note-ocr-glitch-{tag}")

    open_card(page, c["id"], c["title"][:10])
    check(note.count() == 0, f"{tag}: сообщение из пробелов — плашки нет")
    plain = active[3]
    open_card(page, plain["id"], plain["title"][:10])
    check(note.count() == 0, f"{tag}: активный источник без сообщения — плашки нет")

    page.goto(f"{BASE}/knowledge/sources/ks-0006")
    expect(page.get_by_text(kt.DJVU_OLD, exact=False)).to_be_visible(timeout=15000)
    check(note.count() == 0, f"{tag}: needs_ocr — своя плашка, второй нет")

    check(not errors, f"{tag}: без ошибок {errors}")
    ctx.close()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        for width in (1440, 390):
            for dark in (False, True):
                run(browser, width, dark)
        browser.close()
    if kt.failures:
        print(f"\n{len(kt.failures)} FAIL")
        sys.exit(1)
    print("\nвсё ок")


if __name__ == "__main__":
    main()
