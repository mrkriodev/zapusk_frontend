"""Распознано страниц в Ядре знаний админки (T211, контракт zapusk #320).

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/knowledge_ocr_pages.py [OUT_DIR]

Проверяется на 1440 и 390, светлая и тёмная тема:
- итог задания с result.ocr_pages > 0 — «Распознано страниц: N»; то же в карточке источника (last_job.ocr_pages)
  и в итоге задания на вкладке «Задания»;
- смешанный файл: result.scan_pages_skipped > 0 — «Не распознано сканов: M», а ocr_pages = 0 не показывается;
- обычный файл (ocr_pages = 0) и незавершённое задание (last_job.ocr_pages = null) — строк о распознавании нет;
- задание изображения в карточке источника: JobPanel получает расширение — текст «Изображения PNG, JPG, TIFF пока
  не распознаются» вместо общего;
- нет pageerror и горизонтальной прокрутки.
Снимки: OUT_DIR/ocrp-<что>-<ш>-<тема>.png (почта администратора закрыта).
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_knowledge  # noqa: E402
import knowledge_ocr_texts as kt  # noqa: E402
from ideas2_screens_helpers import ARGS  # noqa: E402

BASE = kt.BASE
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/knowledge_ocr_pages")
OUT.mkdir(parents=True, exist_ok=True)
kt.OUT = OUT
kt.FILES = OUT / "files"
kt.FILES.mkdir(exist_ok=True)
check = kt.check


def no_hscroll(page, label):
    sw = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check(sw[0] <= sw[1], f"{label}: без горизонтальной прокрутки {sw}")


def upload_done(page, name, title):
    kt.upload(page, kt.make(name), title)
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Источник добавлен в ядро")).to_be_visible(timeout=30000)
    return mock_knowledge.STATE["sources"][0]["id"]


def run(browser, width, dark):
    tag = f"{width}-{'dark' if dark else 'light'}"
    mock_knowledge.reset()
    ctx, page, errors = kt.admin_page(browser, width, dark)
    ocr = page.get_by_test_id("job-ocr-pages")

    # Скан распознан: итог задания и карточка
    sid = upload_done(page, "vestnik_1968_ocr.pdf", "Вестник 1968, скан")
    expect(ocr).to_have_text("Распознано страниц: 42")
    check(True, f"{tag}: итог загрузки — «Распознано страниц: 42»")
    no_hscroll(page, f"{tag} итог загрузки скана")
    kt.shot(page, f"ocrp-upload-done-{tag}")
    page.goto(f"{BASE}/knowledge/sources/{sid}")
    card = page.get_by_test_id("source-ocr-pages")
    expect(card).to_have_text("42", timeout=15000)
    check(page.get_by_text("Распознано страниц", exact=True).is_visible(), f"{tag}: карточка — «Распознано страниц» 42")
    no_hscroll(page, f"{tag} карточка")
    kt.shot(page, f"ocrp-source-card-{tag}")
    page.goto(f"{BASE}/knowledge/sources/{sid}?tab=jobs")
    expect(ocr).to_have_text("Распознано страниц: 42", timeout=15000)
    check(True, f"{tag}: вкладка «Задания» — «Распознано страниц: 42»")

    # Смешанный файл при выключенном распознавании
    upload_done(page, "otchet_mixed.pdf", "Отчёт, текст и сканы")
    expect(ocr).to_have_text("Не распознано сканов: 12")
    check("Распознано страниц" not in ocr.inner_text(), f"{tag}: смешанный — ocr_pages=0 не показан, «Не распознано сканов: 12»")
    no_hscroll(page, f"{tag} смешанный файл")
    kt.shot(page, f"ocrp-upload-mixed-{tag}")

    # Обычный файл: ocr_pages=0 — строки нет; в карточке тоже
    sid = upload_done(page, "spravochnik.pdf", "Справочник")
    check(ocr.count() == 0, f"{tag}: обычный файл — строки о распознавании нет")
    page.goto(f"{BASE}/knowledge/sources/{sid}")
    expect(page.get_by_role("heading", name="Сведения")).to_be_visible(timeout=15000)
    check(page.get_by_test_id("source-ocr-pages").count() == 0, f"{tag}: карточка обычного файла — без «Распознано страниц»")
    # Незавершённое задание (seed ks-0004, last_job без ocr_pages) — строки нет
    page.goto(f"{BASE}/knowledge/sources/ks-0004")
    expect(page.get_by_role("heading", name="Сведения")).to_be_visible(timeout=15000)
    check(page.get_by_test_id("source-ocr-pages").count() == 0, f"{tag}: last_job без ocr_pages — строки нет")

    # Изображение: в карточке на вкладке «Задания» JobPanel знает расширение
    kt.upload(page, kt.make("chertezh_1975.png", b"\x89PNG\r\n\x1a\n" + b"0" * 2000), "Чертёж 1975")
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text(f"Файл сохранён. {kt.IMAGE}.", exact=False)).to_be_visible(timeout=15000)
    sid = mock_knowledge.STATE["sources"][0]["id"]
    page.goto(f"{BASE}/knowledge/sources/{sid}?tab=jobs")
    msg = page.get_by_text(f"{kt.IMAGE}. Файл сохранён, в поиске источник пока не участвует.", exact=False)
    expect(msg.first).to_be_visible(timeout=15000)
    check(page.get_by_text("Нужно распознавание текста.", exact=False).count() == 0, f"{tag}: задание изображения — текст про изображения, не общий")
    kt.no_step2(page, f"{tag} задание изображения")
    kt.shot(page, f"ocrp-image-job-{tag}")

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
