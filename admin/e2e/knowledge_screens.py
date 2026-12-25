"""Ядро знаний (T43): админка на мок-API. Сборка админки на :4194.

BASE=http://localhost:4240 python3 admin/e2e/knowledge_screens.py [OUT_DIR]   (по умолчанию :4194)
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_knowledge
from mock_api import ENGINEER, ME, SUPPORT, TRAINER, install_mocks
from ideas2_screens_helpers import ARGS, no_clip

BASE = os.environ.get("BASE", "http://localhost:4194").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/knowledge/mock")
OUT.mkdir(parents=True, exist_ok=True)
FILES = Path("/tmp/knowledge_e2e_files")
FILES.mkdir(exist_ok=True)


def make_pdf(name, kb=900):
    """Свой маленький PDF с текстом и «весом» в потоке комментариев — для проверки прогресса отправки."""
    text = "BT /F1 14 Tf 72 720 Td (ZAPUSK test: heat transfer in cooling channels) Tj ET"
    body = (
        "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
        "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n"
        f"4 0 obj<</Length {len(text)}>>stream\n{text}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n"
    )
    pad = ("% " + "x" * 98 + "\n") * (kb * 10)
    p = FILES / name
    p.write_bytes((body + pad + "trailer<</Root 1 0 R>>\n%%EOF\n").encode())
    return p


# Отправка через XHR в моке завершается мгновенно. Для кадра «середина отправки»
# подменяем только событие прогресса: держим запрос, пока тест не отпустит.
SLOW_XHR = """
(() => {
  const send = XMLHttpRequest.prototype.send;
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this.__url = u; return open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    if (!window.__slowUpload || !String(this.__url).endsWith('/admin/knowledge/sources')) return send.call(this, body);
    const total = body.get('file').size, xhr = this;
    let loaded = 0;
    const tick = () => {
      if (window.__releaseUpload) { xhr.upload.dispatchEvent(new ProgressEvent('progress', {lengthComputable: true, loaded: total, total})); return send.call(xhr, body); }
      loaded = Math.min(total * 0.47, loaded + total * 0.08);
      xhr.upload.dispatchEvent(new ProgressEvent('progress', {lengthComputable: true, loaded, total}));
      setTimeout(tick, 150);
    };
    tick();
  };
})();
"""


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(500)
    if full:
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        page.wait_for_timeout(150)
    no_clip(page)
    page.screenshot(path=str(OUT / (name + ".png")), full_page=full)
    print("saved", OUT / (name + ".png"))


def admin_page(browser, me=ME, width=1440, height=950, dark=False, log=None, mobile=False):
    opts = {"viewport": {"width": width, "height": height}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if mobile:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    ctx.add_init_script(SLOW_XHR)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, "/tmp/test_chamber.stl", me=me, log=log)
    return page, errors


def heading(page):
    expect(page.get_by_role("heading", name="Ядро знаний", exact=True)).to_be_visible()


def fill_form(page, path, rights="Открытая лицензия", probes=True):
    page.get_by_label("Файл источника").set_input_files(str(path))
    page.get_by_label("Основание прав *").select_option(label=rights)
    page.get_by_label("Ссылка на лицензию").fill("https://creativecommons.org/licenses/by/4.0/")
    page.get_by_label("ID в реестре Исследователя").fill("SRC-0161")
    page.get_by_label("Авторы").fill("Кузнецов В. А.")
    page.get_by_label("Год").fill("2025")
    page.get_by_label("Домен").select_option(label="Термодинамика")
    if probes:
        page.get_by_label("Контрольные запросы · 0 из 10").fill("Коэффициент теплоотдачи в канале охлаждения\nТолщина стенки камеры после SLM")


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # ── мониторинг ────────────────────────────────────────────────────────────
    mock_knowledge.reset()
    page, errors = admin_page(browser)
    page.goto(BASE + "/knowledge")
    heading(page)
    expect(page.get_by_text("Сервис поиска · Работает")).to_be_visible()
    expect(page.get_by_text("685 313").first).to_be_visible()
    expect(page.get_by_role("img", name="Ядро знаний: Точки")).to_be_visible()
    shot(page, "01_monitoring")
    page.get_by_role("button", name="hit@k", exact=True).click()
    page.get_by_role("button", name="90 дн.").click()
    expect(page.get_by_role("img", name="Ядро знаний: hit@k")).to_be_visible()
    page.wait_for_timeout(300)
    page.mouse.move(900, 2)
    page.locator("section").filter(has=page.get_by_role("img", name="Ядро знаний: hit@k")).last.screenshot(path=str(OUT / "02_monitoring_hitk_90d.png"))

    # ── источники ─────────────────────────────────────────────────────────────
    page.get_by_role("link", name="Источники", exact=True).click()
    expect(page.locator("tbody tr")).to_have_count(10)
    expect(page.locator("tbody")).to_contain_text("Нужно распознавание")
    expect(page.locator("tbody")).to_contain_text("Из прежней базы")
    shot(page, "03_sources")
    page.get_by_label("Статус").select_option(label="Активен")
    expect(page.locator("tbody tr")).to_have_count(4)
    page.get_by_label("Статус").select_option("")

    # ── карточка «Влияние» ────────────────────────────────────────────────────
    page.goto(BASE + "/knowledge/sources/ks-0001?tab=impact")
    expect(page.get_by_text("63 %", exact=True)).to_be_visible()
    expect(page.get_by_text("+2,6 п. п.").first).to_be_visible()
    expect(page.get_by_text("Источник в топ-5 по 3 из 4")).to_be_visible()
    expect(page.get_by_role("img", name="Обращения к источнику по дням")).to_be_visible()
    shot(page, "04_card_impact")
    page.get_by_role("tab", name="Сведения и права").click()
    expect(page.get_by_text("Открытая лицензия")).to_be_visible()
    shot(page, "05_card_info")
    page.get_by_role("tab", name="Обработка").click()
    expect(page.get_by_text("Источник добавлен в ядро")).to_be_visible()
    shot(page, "06_card_jobs")
    # Низкая новизна — предупреждение
    page.goto(BASE + "/knowledge/sources/ks-0005?tab=impact")
    expect(page.get_by_text("почти полностью повторяет имеющиеся материалы ядра").first).to_be_visible()
    shot(page, "07_card_low_novelty")

    # ── загрузка: середина отправки и стадия эмбеддингов ─────────────────────
    big = make_pdf("teploobmen_kanaly_2025.pdf", kb=1200)
    page.goto(BASE + "/knowledge/upload")
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Укажите основание прав")).to_be_visible()
    expect(page.get_by_text("Выберите файл", exact=True)).to_be_visible()
    shot(page, "08_upload_validation")
    page.get_by_label("Файл источника").set_input_files({"name": "scan.exe", "mimeType": "application/octet-stream", "buffer": b"MZ"})
    expect(page.get_by_text("Формат .exe не поддерживается", exact=False)).to_be_visible()
    fill_form(page, big)
    expect(page.get_by_label("Название *")).to_have_value("teploobmen kanaly 2025")
    page.get_by_label("Название *").fill("Теплообмен в каналах охлаждения: эксперимент 2025")
    page.evaluate("window.__slowUpload = true")
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Отправка файла")).to_be_visible()
    page.wait_for_function("""() => { const b = document.querySelector('[aria-label="Отправка файла"]'); return b && +b.getAttribute('aria-valuenow') >= 40; }""")
    expect(page.get_by_text(re.compile(r"^4\d % из 1,2 МБ$"))).to_be_visible(timeout=5000)
    shot(page, "09_upload_sending")
    mock_knowledge.STATE["pause_at"] = "embed"
    page.evaluate("window.__releaseUpload = true")
    expect(page.get_by_text("44 из 81 пакетов")).to_be_visible(timeout=20000)
    expect(page.get_by_text("Чанков: 1284. Эмбеддинги")).to_be_visible()
    shot(page, "10_upload_embed")
    up = mock_knowledge.STATE["uploads"][-1]
    assert up["rights_basis"] == ["open_license"] and up["registry_id"] == ["SRC-0161"] and len(up["probe_queries"]) == 2, up
    assert up["__filename"] == "teploobmen_kanaly_2025.pdf"
    mock_knowledge.STATE["pause_at"] = None
    expect(page.get_by_text("Источник добавлен в ядро")).to_be_visible(timeout=20000)
    expect(page.get_by_text("+2,6 п. п.")).to_be_visible()
    shot(page, "11_upload_done")

    # ── ошибка и «Повторить» ─────────────────────────────────────────────────
    page.get_by_role("button", name="Добавить ещё источник").click()
    fill_form(page, make_pdf("lekcii_fail_protected.pdf", kb=100), rights="Собственный материал", probes=False)
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Обработка остановилась на стадии «Разбор»")).to_be_visible(timeout=20000)
    expect(page.get_by_role("button", name="Повторить")).to_be_visible()
    shot(page, "12_upload_failed_retry")
    page.get_by_role("button", name="Повторить").click()
    expect(page.get_by_text("попытка 2")).to_be_visible()
    expect(page.get_by_text("Источник добавлен в ядро")).to_be_visible(timeout=25000)
    assert ("knowledge.retry", mock_knowledge.STATE["jobs"][1]["id"]) in mock_knowledge.STATE["audit"] or any(a[0] == "knowledge.retry" for a in mock_knowledge.STATE["audit"])

    # Отмена
    page.get_by_role("button", name="Добавить ещё источник").click()
    fill_form(page, make_pdf("cancel_me.pdf", kb=100), rights="Собственный материал", probes=False)
    page.get_by_role("button", name="Загрузить в ядро").click()
    page.get_by_role("button", name="Отменить").click()
    expect(page.get_by_text("Задание отменено")).to_be_visible()
    assert any(a[0] == "knowledge.cancel" for a in mock_knowledge.STATE["audit"])

    # Дубликат 409, DJVU, мало места 507
    page.get_by_role("button", name="Запустить заново").wait_for()
    page.goto(BASE + "/knowledge/upload")
    fill_form(page, make_pdf("dup_teploobmen.pdf", kb=50), probes=False)
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Такой файл уже есть в ядре")).to_be_visible()
    shot(page, "13_upload_duplicate")
    page.get_by_role("link", name="Открыть существующий источник").click()
    expect(page).to_have_url(BASE + "/knowledge/sources/ks-0001")
    page.goto(BASE + "/knowledge/upload")
    fill_form(page, make_pdf("nospace.pdf", kb=50), probes=False)
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("Загрузка новых файлов временно невозможна", exact=False)).to_be_visible()
    page.goto(BASE + "/knowledge/upload")
    # T164: DJVU — в полной обработке (предупреждения до загрузки нет); скан без текстового слоя
    # получает needs_ocr после разбора.
    expect(page.get_by_text("Полная обработка: PDF, DJVU, DOCX", exact=False)).to_be_visible()
    djvu = FILES / "katalog_1978_scan.djvu"
    djvu.write_bytes(b"AT&TFORM" + b"\0" * 4000)
    fill_form(page, djvu, rights="Собственный материал", probes=False)
    expect(page.get_by_text("Файл сохранится со статусом", exact=False)).to_have_count(0)
    page.get_by_role("button", name="Загрузить в ядро").click()
    expect(page.get_by_text("В DJVU нет текстового слоя (скан)", exact=False).first).to_be_visible()
    expect(page.get_by_text("в поиске источник пока не участвует", exact=False).first).to_be_visible()
    shot(page, "14_upload_needs_ocr")

    # ── задания и качество ───────────────────────────────────────────────────
    page.goto(BASE + "/knowledge/jobs")
    expect(page.locator("tbody")).to_contain_text("файл защищён паролем")
    shot(page, "15_jobs")
    page.goto(BASE + "/knowledge/quality")
    page.locator("tbody tr").nth(1).click()
    page.locator("tbody tr").nth(3).click()
    expect(page.get_by_text("Сравнение прогонов")).to_be_visible()
    shot(page, "16_quality_compare")
    page.get_by_role("button", name="Запустить оценку").click()
    page.get_by_role("dialog").get_by_role("button", name="Запустить").click()
    expect(page.get_by_role("dialog")).to_contain_text("Оценка качества")
    page.get_by_role("dialog").get_by_role("button", name="Закрыть", exact=True).last.click()
    assert any(a[0] == "knowledge.eval" for a in mock_knowledge.STATE["audit"])
    assert not errors, errors

    # ── правка домена → предложение переиндексации ───────────────────────────
    page.goto(BASE + "/knowledge/sources/ks-0002")
    page.get_by_role("button", name="Изменить").click()
    page.get_by_role("dialog").get_by_label("Домен").select_option("general")
    expect(page.get_by_text("После сохранения предложим переиндексацию", exact=False)).to_be_visible()
    page.get_by_role("dialog").get_by_role("button", name="Сохранить").click()
    expect(page.get_by_role("dialog", name="Переиндексировать источник")).to_be_visible()
    expect(page.get_by_text("Домен изменён на «Общая инженерия»", exact=False)).to_be_visible()
    shot(page, "16b_reindex_suggest")
    page.get_by_role("dialog").get_by_role("button", name="Переиндексировать").click()
    expect(page.get_by_role("tab", name="Обработка")).to_have_attribute("aria-selected", "true")
    assert any(a[0] == "knowledge.reindex" for a in mock_knowledge.STATE["audit"])
    # Источник из прежней базы нельзя отключить: кнопки нет
    page.goto(BASE + "/knowledge/sources/ks-0009")
    expect(page.get_by_text("Источник из прежней базы", exact=False)).to_be_visible()
    expect(page.get_by_role("button", name="Отключить")).to_have_count(0)

    # ── отключение и включение (superadmin) ─────────────────────────────────
    page.goto(BASE + "/knowledge/sources/ks-0003")
    page.get_by_role("button", name="Отключить").click()
    d = page.get_by_role("dialog")
    d.get_by_role("textbox").fill("Дублирует NASA SP-125 из прежней базы, оставляем одну копию")
    d.get_by_role("button", name="Отключить").click()
    expect(page.get_by_role("button", name="Включить")).to_be_visible()
    assert any(a[0] == "knowledge.disable" for a in mock_knowledge.STATE["audit"])

    # ── тёмная тема и телефон ────────────────────────────────────────────────
    mock_knowledge.reset()
    page, errors = admin_page(browser, dark=True)
    page.goto(BASE + "/knowledge")
    heading(page)
    expect(page.get_by_role("img", name="Ядро знаний: Точки")).to_be_visible()
    shot(page, "17_monitoring_dark")
    page.goto(BASE + "/knowledge/sources/ks-0001?tab=impact")
    expect(page.get_by_text("63 %", exact=True)).to_be_visible()
    shot(page, "18_card_impact_dark")
    page, errors2 = admin_page(browser, width=1280, height=900)
    page.goto(BASE + "/knowledge/sources")
    expect(page.locator("tbody tr")).to_have_count(10)
    shot(page, "19_sources_1280")
    mphone, e3 = admin_page(browser, width=390, height=844, mobile=True)
    mphone.goto(BASE + "/knowledge")
    heading(mphone)
    shot(mphone, "20_monitoring_phone")
    mphone.goto(BASE + "/knowledge/upload")
    expect(mphone.get_by_text("Перетащите файл сюда или выберите его")).to_be_visible()
    shot(mphone, "21_upload_phone")
    mphone.goto(BASE + "/knowledge/sources/ks-0001?tab=impact")
    expect(mphone.get_by_text("63 %", exact=True)).to_be_visible()
    shot(mphone, "22_card_impact_phone")
    assert not errors + errors2 + e3, errors + errors2 + e3

    # ── роли ─────────────────────────────────────────────────────────────────
    page, _ = admin_page(browser)
    page.goto(BASE + "/members")
    expect(page.get_by_label("Обучение ядра знаний").first).to_be_visible()
    page.get_by_label("Обучение ядра знаний").first.check()
    # имя встречается и в списке, и в «Служебных токенах» — проверяем строку списка администраторов
    expect(page.get_by_role("row").filter(has_text="Анна Соколова").filter(has_text="Обучение ядра знаний").first).to_be_visible()
    shot(page, "23_roles_members")

    mock_knowledge.reset()
    tr, _ = admin_page(browser, me=TRAINER)
    tr.goto(BASE + "/knowledge/sources")
    expect(tr.get_by_role("link", name="Добавить источник").first).to_be_visible()
    expect(tr.get_by_role("navigation", name="Разделы")).to_contain_text("Ядро знаний")
    shot(tr, "25_trainer_sources")
    tr.goto(BASE + "/knowledge/sources/ks-0003")  # чужой источник
    heading_text = tr.get_by_role("heading", name="NASA SP-125", exact=False)
    expect(heading_text).to_be_visible()
    expect(tr.get_by_role("button", name="Изменить")).to_have_count(0)
    expect(tr.get_by_role("button", name="Отключить")).to_have_count(0)
    tr.goto(BASE + "/knowledge/sources/ks-0001")  # свой
    expect(tr.get_by_role("button", name="Отключить")).to_be_visible()
    shot(tr, "26_trainer_own_source")
    tr.goto(BASE + "/knowledge/quality")
    expect(tr.get_by_role("button", name="Запустить оценку")).to_be_visible()
    expect(tr.get_by_role("button", name="Инвентаризация")).to_have_count(0)

    en, _ = admin_page(browser, me=ENGINEER)
    en.goto(BASE + "/knowledge")
    heading(en)
    expect(en.get_by_role("link", name="Добавить источник")).to_have_count(0)
    en.goto(BASE + "/knowledge/upload")
    expect(en.get_by_text("Нет доступа", exact=True).first).to_be_visible()
    en.goto(BASE + "/knowledge/sources/ks-0001")
    expect(en.get_by_role("button", name="Отключить")).to_have_count(0)
    en.goto(BASE + "/knowledge/quality")
    expect(en.get_by_role("button", name="Запустить оценку")).to_be_visible()
    shot(en, "27_core_engineer_quality")

    su, _ = admin_page(browser, me=SUPPORT)
    su.goto(BASE + "/")
    expect(su.get_by_role("navigation", name="Разделы")).not_to_contain_text("Ядро знаний")
    su.goto(BASE + "/knowledge")
    expect(su.get_by_text("Нет доступа", exact=True).first).to_be_visible()
    shot(su, "28_support_forbidden")
    print("OK")
