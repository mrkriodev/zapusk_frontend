"""Тексты о распознавании в Ядре знаний админки (T211): без «шага 2», причина сервера — как есть.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/knowledge_ocr_texts.py [OUT_DIR]

Проверяется на 1440 и 390:
- подпись под полем файла: «Полная обработка: PDF, DJVU, DOCX, XLSX, TXT, MD, CSV. Сканы PDF и DJVU распознаются, до 1000
  страниц. Изображения PNG, JPG, TIFF принимаются, но пока не распознаются.» и ограничение: в смешанных файлах
  отсканированные страницы могут пропускаться;
- неподдерживаемый формат — список форматов без «шага 2»;
- изображение: подсказка до загрузки и итог после — «Изображения PNG, JPG, TIFF пока не распознаются» (сервер и после T211
  присылает NEEDS_OCR_MESSAGE «…будет на шаге 2» — показывается понятный текст);
- скан больше 1000 страниц: причина сервера T211 показывается как есть;
- старое сообщение сервера о DJVU-скане («…будет на шаге 2») в задании и в карточке источника — понятный текст;
- ни на одной из этих страниц нет «шаг 2» / «шаге 2»; нет pageerror и горизонтальной прокрутки.
Снимки: OUT_DIR/ocr-<что>-<ш>-<тема>.png (почта администратора закрыта).
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_knowledge  # noqa: E402
from mock_api import ME, install_mocks  # noqa: E402
from ideas2_screens_helpers import ARGS, no_clip  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/knowledge_ocr_texts")
OUT.mkdir(parents=True, exist_ok=True)
FILES = OUT / "files"
FILES.mkdir(exist_ok=True)
STL = "/tmp/test_chamber.stl"

HINT = ("Полная обработка: PDF, DJVU, DOCX, XLSX, TXT, MD, CSV. Сканы PDF и DJVU распознаются, до 1000 страниц. "
        "Изображения PNG, JPG, TIFF принимаются, но пока не распознаются.")
MIXED = "Если в файле часть страниц с текстом, а часть — сканы, отсканированные страницы могут пропускаться."
IMAGE = "Изображения PNG, JPG, TIFF пока не распознаются"
BIG = "Скан 1240 страниц — больше лимита распознавания 1000; разделите файл"
DJVU_OLD = "В DJVU нет текстового слоя (скан). Сканы DJVU теперь распознаются — переиндексируйте источник"
STEP2 = re.compile(r"шаг[еау]?\s*2", re.I)

failures = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        failures.append(msg)


def admin_page(browser, width, dark=False):
    mobile = width < 600
    opts = {"viewport": {"width": width, "height": 844 if mobile else 950}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if mobile:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
                        % json.dumps(ME, ensure_ascii=False))
    ctx.add_init_script(f"localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}')")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=ME)
    return ctx, page, errors


def shot(page, name):
    page.mouse.move(2, 2)
    page.wait_for_timeout(300)
    no_clip(page)
    # почта администратора на снимках не видна
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True, mask=[page.get_by_text(ME["email"], exact=True)])


def no_step2(page, label):
    body = page.evaluate("document.body.innerText")
    found = STEP2.search(body)
    check(not found, f"{label}: нет «шага 2» на странице" + (f" (…{body[max(0, found.start() - 60):found.end()]})" if found else ""))
    sw = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check(sw[0] <= sw[1], f"{label}: без горизонтальной прокрутки {sw}")


def make(name, data=b"%PDF-1.4\n" + b"0" * 4000):
    path = FILES / name
    path.write_bytes(data)
    return path


def upload(page, path, title):
    page.goto(BASE + "/knowledge/upload")
    expect(page.get_by_text("Полная обработка:", exact=False)).to_be_visible(timeout=15000)
    page.get_by_label("Файл источника").set_input_files(str(path))
    page.get_by_label("Название *").fill(title)
    page.get_by_label("Основание прав *").select_option(label="Собственный материал")


def run(browser, width, dark):
    theme = "dark" if dark else "light"
    tag = f"{width}-{theme}"
    mock_knowledge.reset()
    ctx, page, errors = admin_page(browser, width, dark)

    # Форма: подпись форматов, неподдерживаемый формат, изображение до загрузки
    page.goto(BASE + "/knowledge/upload")
    hint = page.get_by_text("Полная обработка:", exact=False)
    expect(hint).to_be_visible(timeout=15000)
    check(HINT in hint.inner_text() and MIXED in hint.inner_text(), f"{tag}: подпись форматов — новый текст и ограничение смешанных файлов")
    page.get_by_label("Файл источника").set_input_files(str(make("model.exe", b"MZ" + b"0" * 100)))
    err = page.get_by_role("alert").filter(has_text="не поддерживается")
    expect(err).to_be_visible()
    check("PNG, JPG, TIFF (пока без распознавания)" in err.inner_text(), f"{tag}: неподдерживаемый формат — список без «шага 2»")
    page.get_by_label("Файл источника").set_input_files(str(make("chertezh_1975.png", b"\x89PNG\r\n\x1a\n" + b"0" * 2000)))
    pre = page.get_by_text(IMAGE + ". Файл сохранится", exact=False)
    expect(pre).to_be_visible()
    no_step2(page, f"{tag} форма, изображение выбрано")
    shot(page, f"ocr-upload-image-{tag}")

    # Изображение загружено: сервер прислал NEEDS_OCR_MESSAGE «…будет на шаге 2» — показан понятный текст
    page.get_by_label("Название *").fill("Чертёж форсуночной головки, 1975")
    page.get_by_label("Основание прав *").select_option(label="Собственный материал")
    page.get_by_role("button", name="Загрузить в ядро").click()
    done = page.get_by_text(f"Файл сохранён. {IMAGE}.", exact=False)
    expect(done).to_be_visible(timeout=15000)
    no_step2(page, f"{tag} изображение загружено")
    shot(page, f"ocr-upload-image-done-{tag}")

    # Скан больше 1000 страниц: причина T211 от сервера — как есть
    upload(page, make("nasa_bigscan.pdf"), "Сборник отчётов NASA, скан")
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text(BIG + ". Файл сохранён", exact=False).first).to_be_visible(timeout=20000)
    no_step2(page, f"{tag} скан больше 1000 страниц")
    shot(page, f"ocr-upload-bigscan-{tag}")

    # Старое сообщение о DJVU-скане в задании — понятный текст
    upload(page, make("katalog_1978_scan.djvu", b"AT&TFORM" + b"\0" * 4000), "Каталог 1978, скан")
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text(DJVU_OLD + ". Файл сохранён", exact=False).first).to_be_visible(timeout=20000)
    no_step2(page, f"{tag} DJVU-скан, старое сообщение")

    # Карточка источника со старым сообщением сервера
    page.goto(BASE + "/knowledge/sources/ks-0006")
    banner = page.get_by_text(DJVU_OLD + ". Файл сохранён, в поиске источник пока не участвует.", exact=False)
    expect(banner).to_be_visible(timeout=15000)
    no_step2(page, f"{tag} карточка DJVU-скана")
    shot(page, f"ocr-source-card-{tag}")

    check(not errors, f"{tag}: без ошибок {errors}")
    ctx.close()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        for width in (1440, 390):
            for dark in (False, True):
                run(browser, width, dark)
        browser.close()
    if failures:
        print(f"\n{len(failures)} FAIL")
        sys.exit(1)
    print("\nвсё ок")


if __name__ == "__main__":
    main()
