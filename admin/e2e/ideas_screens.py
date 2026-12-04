"""Раздел «Идеи» в админке на мок-API: очередь, карточка, решение, объединение, шаблоны, сводка.

    npm run build:admin
    npx vite preview -c admin/vite.config.ts --port 4174 &
    python3 admin/e2e/ideas_screens.py [OUT_DIR]
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_ideas  # noqa: E402
from mock_api import ME, MODERATOR, SUPPORT, install_mocks  # noqa: E402

BASE = "http://localhost:4174"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/ideas_out")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
AUTH = "sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"


def shot(page, name, full=True):
    page.mouse.move(5, 5)
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", OUT / f"{name}.png")


def new_page(browser, me=ME, width=1440, height=900, dark=False, log=None):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", accept_downloads=True)
    ctx.add_init_script(AUTH % json.dumps(me, ensure_ascii=False))
    if dark:
        ctx.add_init_script("localStorage.setItem('zapusk.theme','dark')")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    install_mocks(page, STL, me=me, log=log)
    return page, errors


def calls(log, method, suffix):
    return [(pth, parse_qs(q), b) for (m, pth, q, b) in log if m == method and pth.endswith(suffix)]


def no_clip(page, selector="main"):
    """Ни один текстовый элемент не обрезан по ширине (кроме намеренного truncate с title)."""
    bad = page.evaluate(
        """(sel) => [...document.querySelectorAll(sel + ' *')].filter(e => {
            if (!e.childNodes.length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return false;
            const cs = getComputedStyle(e);
            if (cs.display === 'none' || cs.visibility === 'hidden') return false;
            const clips = cs.overflow === 'hidden' || cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis';
            return clips && e.scrollWidth > e.clientWidth + 1 && !e.closest('[title]');
        }).map(e => e.textContent.trim().slice(0, 60))""",
        selector,
    )
    assert not bad, f"обрезанный текст: {bad}"


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    mock_ideas.reset()

    # 1. Меню и очередь (superadmin)
    log = []
    page, errors = new_page(browser, log=log)
    page.goto(BASE + "/ideas")
    expect(page.get_by_role("heading", name="Идеи", exact=True)).to_be_visible()
    nav = page.get_by_role("navigation", name="Разделы")
    expect(nav.locator("[data-group=ideas] > button")).to_have_attribute("aria-expanded", "true")
    expect(nav.get_by_role("link", name="Все идеи")).to_have_attribute("aria-current", "page")
    expect(nav.get_by_label("Открытых идей: 5")).to_be_visible()
    expect(page.get_by_label("Будущие модули").get_by_text("Идеи", exact=True)).to_have_count(0)
    rows = page.locator("tbody tr")
    expect(rows).to_have_count(9)
    expect(rows.first).to_contain_text("№41")
    expect(rows.first).to_contain_text("Без ответа 14 дней")
    expect(rows.first).to_contain_text("просрочено на")
    expect(page.locator("tbody").get_by_text("осталось 13 дн.").first).to_be_visible()
    no_clip(page)
    shot(page, "01_queue")

    # фильтры и счётчики
    page.get_by_label("Раздел", exact=True).select_option("lab")
    expect(rows).to_have_count(3)
    assert calls(log, "GET", "/admin/ideas")[-1][1].get("section") == ["lab"]
    page.get_by_label("Раздел", exact=True).select_option("")
    page.get_by_role("button", name="Новые").click()
    expect(rows).to_have_count(4)
    assert calls(log, "GET", "/admin/ideas")[-1][1].get("status") == ["submitted"]
    page.get_by_role("button", name="Просроченные").click()
    expect(rows).to_have_count(1)
    page.get_by_role("button", name="Просроченные").click()
    page.get_by_role("button", name="Новые").click()
    expect(rows).to_have_count(9)

    # 2. Карточка №41: вложение-изображение, контекст, похожие, история
    rows.first.click()
    expect(page).to_have_url(BASE + "/ideas/idea-41")
    expect(page.get_by_role("heading", name="№41 Расчёт теплового потока в сопле по сечениям")).to_be_visible()
    page.get_by_role("button", name="Показать изображение").click()
    expect(page.get_by_alt_text("Вложение к идее №41")).to_be_visible()
    assert any(pth.endswith("/admin/ideas/idea-41/attachment") for (_, pth, _, _) in log)
    expect(page.get_by_text("https://zapusk.io/lab")).to_be_visible()
    expect(page.get_by_text("Thermal flux along the nozzle in sections")).to_be_visible()
    expect(page.get_by_text("сходство 81%")).to_be_visible()
    # superadmin видит все переходы
    for name in ["Только ответить", "На рассмотрение", "Принять в план", "Отклонить"]:
        expect(page.get_by_role("radio", name=name)).to_be_enabled()
    no_clip(page)
    shot(page, "02_card")

    # 3. Ответ с шаблоном и предпросмотром: «Взять на рассмотрение»
    page.get_by_role("button", name="Взять в работу").click()
    expect(page.get_by_text("Идея закреплена за вами")).to_be_visible()
    page.get_by_role("radio", name="На рассмотрение").click()
    page.get_by_label("Шаблон ответа").select_option(label="Спасибо, взяли на рассмотрение")
    reply = page.get_by_placeholder("Текст ответа увидит автор в «Моих идеях»")
    expect(reply).to_have_value("Спасибо за идею №41! Мы взяли её на рассмотрение и вернёмся с ответом.")
    preview = page.get_by_label("Предпросмотр уведомления")
    expect(preview).to_contain_text("Идея №41: На рассмотрении")
    expect(preview).to_contain_text("Ответ платформы: Спасибо за идею №41!")
    expect(preview).to_contain_text("Статус идеи «Расчёт теплового потока в сопле по сечениям»: На рассмотрении.")  # текст от сервера
    assert any(pth.endswith("/admin/ideas/idea-41/notice-preview") for (_, pth, _, _) in log)
    shot(page, "03_reply_preview")
    page.get_by_role("button", name="Взять на рассмотрение").click()
    expect(page.get_by_text("Статус изменён: На рассмотрении, автор получит уведомление")).to_be_visible()
    st = calls(log, "POST", "/admin/ideas/idea-41/status")[-1][2]
    assert st["status"] == "in_review" and st["notify"] is True and "№41" in st["reply"], st

    # заметка
    page.get_by_placeholder("Внутренняя заметка — видят только администраторы").fill("Проверить, есть ли данные по сечениям в отчёте теплового расчёта.")
    page.get_by_role("button", name="Добавить заметку").click()
    expect(page.get_by_text("Заметка добавлена")).to_be_visible()
    expect(page.get_by_text("Проверить, есть ли данные по сечениям").first).to_be_visible()
    assert calls(log, "POST", "/admin/ideas/idea-41/note")

    # «Только ответить» без смены статуса
    page.get_by_role("radio", name="Только ответить").click()
    page.get_by_placeholder("Текст ответа увидит автор в «Моих идеях»").fill("Уточните, пожалуйста, нужен ли шаг меньше 5 мм?")
    page.get_by_role("button", name="Отправить ответ").click()
    expect(page.get_by_text("Ответ опубликован, автор получит уведомление")).to_be_visible()
    assert calls(log, "POST", "/admin/ideas/idea-41/reply")[-1][2] == {"text": "Уточните, пожалуйста, нужен ли шаг меньше 5 мм?"}

    # 4. Предпросмотр на языке автора: №42 (en) — объединение в №41
    page.goto(BASE + "/ideas/idea-42")
    expect(page.get_by_label("Язык ответа")).to_have_value("en")
    page.get_by_role("radio", name="На рассмотрение").click()
    page.get_by_label("Шаблон ответа").select_option(label="Спасибо, взяли на рассмотрение")
    expect(page.get_by_label("Предпросмотр уведомления")).to_contain_text("Idea #42: Under review")
    expect(page.get_by_label("Предпросмотр уведомления")).to_contain_text("Platform reply: Thank you for idea #42!")
    shot(page, "04_preview_en")
    page.get_by_role("listitem").filter(has_text="№41").get_by_role("button", name="Объединить").click()
    dlg = page.get_by_role("dialog")
    expect(dlg).to_contain_text("Объединить №42 с №41")
    shot(page, "05_merge_modal", full=False)
    dlg.get_by_placeholder("Например: обращение в поддержку №123").fill("Дубль №41 на английском")
    dlg.get_by_role("button", name="Объединить").click()
    expect(page.get_by_text("Идея объединена с №41, автор получит уведомление")).to_be_visible()
    expect(page.get_by_text("Объединена с №41").first).to_be_visible()
    mg = calls(log, "POST", "/admin/ideas/idea-42/merge")[-1][2]
    assert mg == {"into_id": "idea-41", "reason": "Дубль №41 на английском"}, mg
    shot(page, "06_merged_card")
    page.goto(BASE + "/ideas/idea-41")
    expect(page.get_by_text("Объединены с этой идеей · 2")).to_be_visible()

    # 5. Отклонение (superadmin) — шаблон, основание обязательно
    page.goto(BASE + "/ideas/idea-44")
    page.get_by_role("radio", name="Отклонить").click()
    page.get_by_role("button", name="Отклонить идею").click()
    expect(page.get_by_text("Напишите ответ автору")).to_be_visible()
    assert not calls(log, "POST", "/admin/ideas/idea-44/status")
    page.get_by_label("Шаблон ответа").select_option(label="Отклонена — уже есть")
    page.get_by_placeholder("Видят только администраторы", exact=True).fill("Импорт с именами тел уже есть в 6.39")
    page.get_by_role("button", name="Отклонить идею").click()
    # Подтверждение перед отклонением (аудит A9): до него запрос не уходит
    confirm = page.get_by_role("dialog", name=re.compile(r"^Отклонить идею №\d+\?$"))
    expect(confirm).to_be_visible()
    assert not calls(log, "POST", "/admin/ideas/idea-44/status")
    confirm.get_by_role("button", name="Отклонить", exact=True).click()
    expect(page.get_by_text("Статус изменён: Отклонена, автор получит уведомление")).to_be_visible()
    rj = calls(log, "POST", "/admin/ideas/idea-44/status")[-1][2]
    assert rj["status"] == "rejected" and rj["reason"] and rj["reply"].startswith("Спасибо! Такая"), rj
    # вложение-текст — только скачивание
    with page.expect_download() as dl:
        page.get_by_role("button", name="Скачать").click()
    assert dl.value.suggested_filename == "step-log.txt"
    shot(page, "07_rejected_card")

    # объединение по номеру: в отклонённую нельзя, в открытую — окно подтверждения
    page.goto(BASE + "/ideas/idea-43")
    page.get_by_label("Объединить с идеей по номеру").fill("25")
    page.get_by_role("button", name="Найти и объединить").click()
    expect(page.get_by_role("alert").filter(has_text="№25 — отклонена, в неё объединять нельзя")).to_be_visible()
    page.get_by_label("Объединить с идеей по номеру").fill("№41")
    page.get_by_role("button", name="Найти и объединить").click()
    expect(page.get_by_role("dialog")).to_contain_text("Объединить №43 с №41")
    page.get_by_role("dialog").get_by_role("button", name="Отмена").click()

    # 6. Принять в план — нужен этап
    page.goto(BASE + "/ideas/idea-45")
    page.get_by_role("radio", name="Принять в план").click()
    page.get_by_label("Шаблон ответа").select_option(label="Принята в план")
    page.get_by_placeholder("Например: этап 2, I квартал 2027").fill("этап 3")
    expect(page.get_by_label("Предпросмотр уведомления")).to_contain_text("第45号想法：已列入计划")
    expect(page.get_by_label("Предпросмотр уведомления")).to_contain_text("预计阶段：этап 3")
    page.get_by_role("button", name="Принять в план").last.click()
    expect(page.get_by_text("Статус изменён: Принята в план")).to_be_visible()
    assert calls(log, "POST", "/admin/ideas/idea-45/status")[-1][2]["stage"] == "этап 3"
    assert not errors, errors

    # 7. Шаблоны ответов (superadmin правит)
    page.goto(BASE + "/idea-templates")
    expect(page.get_by_role("heading", name="Шаблоны ответов")).to_be_visible()
    expect(page.locator("tbody tr")).to_have_count(7)
    no_clip(page)
    shot(page, "08_templates")
    page.get_by_role("button", name="Изменить Дубль").click()
    dlg = page.get_by_role("dialog")
    shot(page, "09_template_edit", full=False)
    dlg.get_by_placeholder("Например: уточнили формулировку").fill("Короче")
    dlg.get_by_role("button", name="Сохранить").click()
    expect(page.get_by_text("Шаблон «Дубль» сохранён")).to_be_visible()
    assert calls(log, "PUT", "/admin/ideas/templates/7")[-1][2]["reason"] == "Короче"

    # 8. Сводка: карточка «Идеи»
    page.goto(BASE + "/")
    expect(page.get_by_role("link", name="Идеи").last).to_be_visible()
    expect(page.get_by_text("Открытых идей")).to_be_visible()
    expect(page.get_by_text("люди: 23 · агенты: 6")).to_be_visible()
    expect(page.get_by_text("86%")).to_be_visible()
    shot(page, "10_dashboard")
    assert not errors, errors

    # 9. Support: нет «Принять в план»/«Реализована»/«Отклонить», шаблоны только читать
    mock_ideas.reset()
    log = []
    page, errors = new_page(browser, me=SUPPORT, log=log)
    page.goto(BASE + "/ideas/idea-41")
    expect(page.get_by_role("radio", name="На рассмотрение")).to_be_enabled()
    expect(page.get_by_role("radio", name="Принять в план")).to_be_disabled()
    expect(page.get_by_role("radio", name="Отклонить")).to_be_disabled()
    expect(page.get_by_text("«Принять в план», «Реализована» и «Отклонить» ставит только суперадминистратор.")).to_be_visible()
    shot(page, "11_support_card")
    page.goto(BASE + "/ideas/idea-25")
    expect(page.get_by_role("radio", name="Вернуть на рассмотрение")).to_be_disabled()
    page.goto(BASE + "/idea-templates")
    expect(page.get_by_text("Изменять шаблоны может только суперадминистратор.")).to_be_visible()
    expect(page.get_by_role("button", name="Добавить шаблон")).to_have_count(0)
    expect(page.get_by_role("button", name="Изменить Дубль")).to_have_count(0)
    assert not errors, errors

    # 10. Модератор раздела не видит
    page, errors = new_page(browser, me=MODERATOR)
    page.goto(BASE + "/ideas")
    expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
    expect(page.get_by_role("navigation", name="Разделы").get_by_role("link", name="Идеи")).to_have_count(0)

    # 11. Телефон и тёмная тема
    mock_ideas.reset()
    page, errors = new_page(browser, width=390, height=844)
    page.goto(BASE + "/ideas")
    expect(page.get_by_role("list", name="Идеи").get_by_role("listitem")).to_have_count(9)
    assert page.evaluate("document.documentElement.scrollWidth") <= 390
    no_clip(page)
    shot(page, "12_phone_queue")
    page.goto(BASE + "/ideas/idea-41")
    expect(page.get_by_role("heading", name="№41 Расчёт теплового потока в сопле по сечениям")).to_be_visible()
    no_clip(page)
    shot(page, "13_phone_card")
    page, errors = new_page(browser, dark=True)
    page.goto(BASE + "/ideas")
    expect(page.locator("tbody tr")).to_have_count(9)
    shot(page, "14_dark_queue")
    page.goto(BASE + "/ideas/idea-43")
    expect(page.get_by_text("Уточнить у технологов").first).to_be_visible()
    shot(page, "15_dark_card")
    page, errors = new_page(browser, width=390, height=844, dark=True)
    page.goto(BASE + "/idea-templates")
    expect(page.get_by_role("heading", name="Шаблоны ответов")).to_be_visible()
    shot(page, "16_phone_dark_templates")
    assert not errors, errors
    browser.close()
    print("OK")
