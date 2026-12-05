"""T165: загрузка источника по ссылке (Ядро знаний → Загрузка). Админка на мок-API.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4194 --strictPort &
python3 admin/e2e/knowledge_url_screens.py [OUT_DIR] [BASE]

С BASE сборки без T165 снимает только кадр «до» (00_before_upload).
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_knowledge
from mock_api import ME, install_mocks
from ideas2_screens_helpers import ARGS, no_clip

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/t165")
BASE = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:4194"
BEFORE = len(sys.argv) > 3 and sys.argv[3] == "before"
OUT.mkdir(parents=True, exist_ok=True)
FILES = Path("/tmp/knowledge_e2e_files")
FILES.mkdir(exist_ok=True)
NTRS = "https://ntrs.nasa.gov/api/citations/19740027035/downloads/19740027035.pdf"


def shot(page, name):
    page.mouse.move(2, 2)
    page.wait_for_timeout(400)
    page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    page.wait_for_timeout(150)
    no_clip(page)
    page.screenshot(path=str(OUT / (name + ".png")), full_page=True)
    print("saved", OUT / (name + ".png"))


def admin_page(browser, log=None):
    ctx = browser.new_context(viewport={"width": 1440, "height": 950}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
                        % __import__("json").dumps(ME, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','light')")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, "/tmp/test_chamber.stl", me=ME, log=log)
    return page, errors


def meta(page):
    page.get_by_label("Основание прав *").select_option(label="Открытая лицензия")
    page.get_by_label("Ссылка на лицензию").fill("https://www.nasa.gov/nasa-brand-center/images-and-media/")
    page.get_by_label("Авторы").fill("Бартц Д. Р.")
    page.get_by_label("Год").fill("1974")
    page.get_by_label("Домен").select_option(label="Термодинамика")


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock_knowledge.reset()
    page, errors = admin_page(browser)
    page.goto(BASE + "/knowledge/upload")
    expect(page.get_by_label("Основание прав *")).to_be_visible()
    if BEFORE:
        shot(page, "00_before_upload")
        assert not errors, errors
        sys.exit(0)

    # Режим «Файл» — как раньше, плюс переключатель
    expect(page.get_by_role("button", name="Файл", exact=True)).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_label("Файл источника")).to_be_attached()
    shot(page, "01_after_file_mode")

    # Режим «По ссылке»: пустая форма → ошибки проверки
    page.get_by_role("button", name="По ссылке").click()
    expect(page.get_by_label("Ссылка на файл")).to_be_visible()
    expect(page.get_by_text("Разрешённые сайты: ntrs.nasa.gov, archive.org", exact=False)).to_be_visible()
    expect(page.get_by_label("Файл источника")).to_have_count(0)
    # подсказка о форматах общая с режимом «Файл» (T164)
    expect(page.get_by_text("Полная обработка: PDF, DJVU, DOCX, XLSX, TXT, MD, CSV. Сканы DJVU без текстового слоя", exact=False)).to_be_visible()
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Вставьте ссылку на файл")).to_be_visible()
    shot(page, "02_after_url_mode_empty")
    page.get_by_label("Ссылка на файл").fill("http://ntrs.nasa.gov/file.pdf")
    expect(page.get_by_text("Нужна ссылка https://")).to_be_visible()

    # Сайт не из списка → 422 url_not_allowed от сервера
    page.get_by_label("Ссылка на файл").fill("https://docs.google.com/uc?id=1AbC&export=download")
    meta(page)
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Сайт не в списке разрешённых").first).to_be_visible()
    shot(page, "03_after_url_not_allowed")

    # Повтор ссылки → 409 duplicate_url со ссылкой на источник
    page.get_by_label("Ссылка на файл").fill("https://arxiv.org/pdf/dup-2101.00001")
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Эта ссылка уже загружена").first).to_be_visible()

    # Разрешённая ссылка: название из имени файла, задание «Скачивается по ссылке»
    mock_knowledge.STATE["pause_at"] = "upload"
    page.get_by_label("Ссылка на файл").fill(NTRS)
    expect(page.get_by_label("Название *")).to_have_value("19740027035")
    page.get_by_label("Название *").fill("Bartz D. R. Turbulent boundary-layer heat transfer from rapidly accelerating flow of rocket combustion gases")
    shot(page, "04_after_url_filled")
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Скачивается по ссылке", exact=False).first).to_be_visible()
    shot(page, "05_after_url_downloading")
    req = mock_knowledge.STATE["uploads"][-1]
    assert req["__url"] == NTRS and req["rights_basis"] == "open_license" and req["year"] == 1974, req
    assert ("knowledge.upload_url", req and mock_knowledge.STATE["sources"][0]["id"], NTRS) in mock_knowledge.STATE["audit"]

    # Карточка источника: строка «Скачан по ссылке»
    sid = mock_knowledge.STATE["sources"][0]["id"]
    page.goto(BASE + f"/knowledge/sources/{sid}?tab=info")
    page.get_by_role("tab", name="Сведения и права").click()
    expect(page.get_by_role("link", name=NTRS)).to_be_visible()
    shot(page, "06_after_card_source_url")
    assert not errors, errors
    print("ok")
