"""Плашка status_message у активного источника в карточке (zapusk #320, 4f1b38e).

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/knowledge_status_note.py [OUT_DIR]

На 1440 и 390, светлая и тёмная тема (состояние источников задаётся в моке, без загрузок):
- распознавание выключено: «Не распознаны страницы без текстового слоя — сканы или рисунки (12 из 136 стр.): … —
  распознавание выключено, в поиск они не попали; после включения переиндексируйте источник.» — плашкой, как есть;
- сбой распознавания с длинным списком страниц и пустыми страницами — текст полностью, переносится, плашка в ширине
  экрана, без горизонтальной прокрутки;
- активный источник без сообщения (и с сообщением из пробелов) — плашки нет;
- неудачная, прерванная или отменённая переиндексация (last_job.status failed/cancelled, источник active) —
  «Последняя обработка не удалась: <текст>. В поиске прежняя версия источника.» / «Последняя обработка отменена. …»;
- точка не добавляется после «…», «?», «!»;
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

KEEP = " В поиске прежняя версия источника."
CASES = [
    (4, "failed", "Внутренняя ошибка обработки", "Последняя обработка не удалась: Внутренняя ошибка обработки." + KEEP, "переиндексация не удалась"),
    (5, "failed", "Обработка прервалась.", "Последняя обработка не удалась: Обработка прервалась." + KEEP, "переиндексация прервалась"),
    (6, "cancelled", "Обработка отменена", "Последняя обработка отменена." + KEEP, "переиндексация отменена"),
    (7, "failed", "Нет ответа от модели эмбеддингов…", "Последняя обработка не удалась: Нет ответа от модели эмбеддингов…" + KEEP, "ошибка с «…»"),
]
PUNCT = [(4, "Часть страниц пропущена…"), (5, "Проверьте файл?"), (6, "Страницы 3–5 не прочитаны!")]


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
    # для случаев переиндексации и пунктуации — ещё источники, переведённые в active (кроме ks-0006: он needs_ocr)
    active += [x for x in mock_knowledge.STATE["sources"] if x["status"] != "active" and x["id"] != "ks-0006"][:4]
    for x in active:
        x["status"] = "active"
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

    # Неудачная/отменённая переиндексация (_restore_source вернул active) — с пояснением по last_job.status
    for x, st, msg, want, what in CASES:
        x = active[x]
        x["status_message"] = msg
        x["last_job"] = {"id": f"kj-{x['id']}", "status": st, "stage": "parse", "progress": 30, "kind": "reindex"}
        open_card(page, x["id"], x["title"][:10])
        expect(note).to_have_text(want)
        check(True, f"{tag}: {what} — «{want}»")
        if what == "переиндексация не удалась":
            layout_ok(page, note, f"{tag} {what}")
            kt.shot(page, f"note-reindex-failed-{tag}")
    # Точка не добавляется после «…», «?» и «!»
    for x, msg in PUNCT:
        x = active[x]
        x["status_message"] = msg
        x["last_job"] = {"id": f"kj-{x['id']}", "status": "done", "stage": "done", "progress": 100, "kind": "reindex", "ocr_pages": 0}
        open_card(page, x["id"], x["title"][:10])
        expect(note).to_have_text(msg)
        check(True, f"{tag}: без лишней точки — «{msg}»")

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
