"""Черновики Справочника в админке (T230) на моке.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/spravochnik_drafts_screens.py [OUT_DIR]

Проверяется:
- раздел выключен на сервере (404) — нет вкладки и пункта меню, адрес раздела уводит в Ядро знаний;
- список: статусы, проверка, фильтры по статусу и проверке;
- темы: сборка черновика ведёт в карточку; «нет подтверждённых фактов» — причина и статистика; ядро недоступно;
- карточка: плашка черновика, текст с формулой (KaTeX) и исходник md, таблица фактов — источники, страницы, «скан»,
  итог ИИ-инженера Лаборатории и его замечания;
- «Одобрить» недоступно до проверки и пока не закрыты помеченные строки; закрытие строк сохраняется при перезагрузке;
  при «не сошлось» — отдельное подтверждение; в причину решения уходит список закрытых строк;
- «Вернуть» без причины не отправляется; «Отклонить»; черновик, решённый кем-то ещё, — карточка обновляется;
- выгрузка md одобренного: имя файла и путь в репозитории сайта;
- владелец агентов: пункт меню есть, кнопок решения и выгрузки нет;
- 1440 и 390, светлая и тёмная темы: без горизонтальной прокрутки, обрезанного текста и ошибок страницы.
Снимки: OUT_DIR/sd-<что>-<ш>-<тема>.png (почта администратора закрыта).
"""
import json
import re
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_spravochnik_drafts as sd  # noqa: E402
from mock_api import ME, install_mocks  # noqa: E402
from ideas2_screens_helpers import ARGS, no_clip  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/spravochnik_drafts")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
OWNER = {"user_id": "u-1009", "email": "agents@zapusk.io", "name": "Анна Белова", "roles": ["agent_owner"], "is_bootstrap": False}

failures = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        failures.append(msg)


def admin_page(browser, width, dark=False, me=ME, enabled=True):
    mobile = width < 600
    opts = {"viewport": {"width": width, "height": 844 if mobile else 950}, "locale": "ru-RU", "timezone_id": "Europe/Moscow", "accept_downloads": True}
    if mobile:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
                        % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script(f"localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}')")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=me)
    log = []
    sd.install(page, me, log, enabled=enabled)
    return ctx, page, errors, log


def shot(page, name, me=ME):
    page.mouse.move(2, 2)
    page.evaluate("window.scrollTo(0, 0)")
    page.wait_for_timeout(300)
    try:
        # служебная MathML-копия KaTeX скрыта самой библиотекой (1×1 px) — это не обрезка
        page.evaluate("() => document.querySelectorAll('.katex-mathml').forEach(e => e.setAttribute('aria-hidden', 'true'))")
        no_clip(page)
        check(True, f"{name}: текст не обрезан")
    except AssertionError as e:
        check(False, f"{name}: {e}")
    sw = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check(sw[0] <= sw[1], f"{name}: без горизонтальной прокрутки {sw}")
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True, mask=[page.get_by_text(re.compile(re.escape(me["email"])))])


def open_menu(page, mobile):
    if mobile:
        page.get_by_role("button", name="Меню", exact=False).first.click()
        page.wait_for_timeout(300)


def nav_has(page, mobile, label):
    open_menu(page, mobile)
    n = page.get_by_role("link", name=label, exact=True).count()
    if mobile:
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
    return n > 0


def decisions(log):
    return [b for (m, p, _q, b) in log if m == "POST" and p.endswith("/decision")]


def run(browser, width, dark):
    theme = "dark" if dark else "light"
    tag = f"{width}-{theme}"
    mobile = width < 600

    # 1. Раздел выключен на сервере (404) или сервер ответил ошибкой — раздела нет
    for mode, label in ((False, "выключен (404)"), ("error", "ошибка сервера (500)")):
        sd.reset()
        ctx, page, errors, _ = admin_page(browser, width, dark, enabled=mode)
        page.goto(BASE + "/knowledge")
        expect(page.get_by_role("heading", name="Ядро знаний").first).to_be_visible(timeout=15000)
        page.wait_for_timeout(500)
        check(page.get_by_role("link", name="Черновики Справочника").count() == 0, f"{tag}: раздел {label} — нет вкладки «Черновики»")
        if mode == "error":
            # Временный сбой: прямой адрес карточки не уводит, а предлагает повторить
            page.goto(BASE + "/knowledge/drafts/" + sd.D1)
            alert = page.get_by_role("alert").filter(has_text="Не удалось проверить раздел черновиков")
            expect(alert).to_be_visible(timeout=10000)
            check(("/knowledge/drafts/" + sd.D1) in page.url, f"{tag}: {label} — адрес карточки остаётся, есть «Повторить»")
            shot(page, f"sd-probe-fail-{tag}")
            sd.STATE["enabled"] = True
            alert.get_by_role("button", name="Повторить").click()
            expect(page.get_by_role("button", name="Одобрить").first).to_be_visible(timeout=10000)
            check(True, f"{tag}: {label} — после «Повторить» карточка открылась")
            sd.STATE.pop("enabled", None)
        else:
            page.goto(BASE + "/knowledge/drafts")
            page.wait_for_url("**/knowledge", timeout=10000)
            check(page.url.rstrip("/").endswith("/knowledge"), f"{tag}: раздел {label} — адрес уводит в Ядро знаний")
        check(not errors, f"{tag}: {label} — без ошибок страницы {errors}")
        ctx.close()

    # 2. Список и фильтры
    sd.reset()
    ctx, page, errors, log = admin_page(browser, width, dark)
    page.goto(BASE + "/knowledge")
    tab = page.get_by_role("link", name="Черновики Справочника", exact=True)
    expect(tab.first).to_be_visible(timeout=15000)
    tab.first.click()
    expect(page.get_by_text("Здесь ничего не публикуется.", exact=False)).to_be_visible(timeout=15000)
    check("/knowledge/drafts" in page.url, f"{tag}: вкладка «Черновики Справочника» в Ядре знаний")
    expect(page.get_by_text("Теплопроводность металлов").locator("visible=true").first).to_be_visible()
    for title in ("Температуропроводность", "Теплота плавления металлов", "Степень черноты поверхностей", "Теплота сгорания топлив"):
        check(page.get_by_text(title).locator("visible=true").first.is_visible(), f"{tag}: в списке «{title}»")
    check(page.get_by_text("ждёт проверки").locator("visible=true").first.is_visible(), f"{tag}: непроверенный черновик — «ждёт проверки»")
    shot(page, f"sd-list-{tag}")

    page.get_by_label("Статус").select_option("approved")
    expect(page.get_by_text("Температуропроводность")).to_have_count(0)
    check(page.get_by_text("Теплота плавления металлов").locator("visible=true").first.is_visible() and "status=approved" in page.url, f"{tag}: фильтр «одобрен» и адрес")
    page.get_by_label("Статус").select_option("")
    page.get_by_label("Проверка").select_option("pending")
    expect(page.get_by_text("Теплота плавления металлов")).to_have_count(0)
    check(page.get_by_text("Температуропроводность").locator("visible=true").first.is_visible(), f"{tag}: фильтр «ждёт проверки»")
    page.get_by_label("Проверка").select_option("")

    # 3. Темы: ошибки сборки и успешная сборка
    page.get_by_role("button", name="Темы", exact=False).first.click()
    expect(page.get_by_text("Плотность металлов")).to_be_visible(timeout=10000)
    check(page.get_by_text("тема вне Справочника", exact=True).is_visible(), f"{tag}: исключённая тема с причиной")
    items = page.locator("li").filter(has_text="Плотность металлов")
    items.get_by_role("button", name="Собрать черновик").click()
    err = items.get_by_role("alert")
    expect(err).to_be_visible()
    t = err.inner_text()
    check("Строки:" in t and "Отброшено фрагментов: нет прав на источник — 5 · у источника нет ссылки — 1 · Источник не подходит — 2" in t and "rule_x" not in t,
          f"{tag}: нет подтверждённых фактов — статистика, подписи причин с сервера, неизвестный код нейтрально ({t!r})")
    li2 = page.locator("li").filter(has_text="Линейное расширение")
    li2.get_by_role("button", name="Собрать черновик").click()
    expect(li2.get_by_role("alert")).to_be_visible()
    check(page.locator("li").filter(has_text="Теплопроводность металлов").get_by_role("button", name="Собрать черновик").count() == 0,
          f"{tag}: у занятой темы нет кнопки сборки")
    shot(page, f"sd-topics-{tag}")
    page.locator("li").filter(has_text="Теплоёмкость сплавов").get_by_role("button", name="Собрать черновик").click()
    page.wait_for_url(f"**/knowledge/drafts/{sd.NEW}", timeout=10000)
    expect(page.get_by_role("heading", name="Теплоёмкость сплавов")).to_be_visible()
    check(True, f"{tag}: собранный черновик открывается в карточке")

    # 4. Карточка с проверкой и помеченными строками
    page.goto(BASE + f"/knowledge/drafts/{sd.D1}")
    expect(page.get_by_role("heading", name="Теплопроводность металлов")).to_be_visible(timeout=15000)
    check(page.get_by_text("reviewed: false, indexable: false", exact=False).locator("visible=true").first.is_visible(), f"{tag}: плашка черновика")
    expect(page.locator(".katex").locator("visible=true").first).to_be_visible()
    check(page.locator(".katex").count() >= 1, f"{tag}: формула в тексте — KaTeX")
    body = page.evaluate("document.body.innerText")
    check("---" not in body.split("Текст", 1)[-1][:200], f"{tag}: frontmatter не в тексте")
    check("с.\u00a074\u2060–\u206075" in body, f"{tag}: диапазон страниц, «с.» не отрывается от номера")
    check(page.get_by_text("скан", exact=True).locator("visible=true").first.is_visible(), f"{tag}: значение из скана помечено")
    for word in ("сошлось", "не сошлось", "проверить не могу"):
        check(page.get_by_text(word, exact=True).locator("visible=true").first.is_visible(), f"{tag}: итог ИИ-инженера «{word}»")
    check("Touloukian, с. 1210" in body, f"{tag}: замечание ИИ-инженера в строке")
    approve = page.get_by_role("button", name="Одобрить", exact=True)
    check(approve.is_disabled(), f"{tag}: «Одобрить» недоступно, пока строки не закрыты")
    check(page.get_by_text("Закрыто 0 из 4.", exact=False).is_visible(), f"{tag}: счётчик «закрыто N из M»")
    shot(page, f"sd-card-{tag}")

    boxes = page.get_by_role("checkbox", name="просмотрено, закрываю")
    n = boxes.count()
    check(n == 4, f"{tag}: строк с needs_closing 4 (не сошлось, проверить не могу, скан, несопоставимо) — {n}")
    for i in range(n - 1):
        boxes.nth(i).check()
    page.reload()
    expect(page.get_by_text("Закрыто 3 из 4.", exact=False)).to_be_visible(timeout=15000)
    check(True, f"{tag}: отметки сохраняются при перезагрузке")
    page.get_by_role("checkbox", name="просмотрено, закрываю").nth(3).check()
    expect(approve).to_be_enabled()

    # Сервер не принял одну строку: 409 facts_not_closed — подсветка, отметка снята, одобрить снова нельзя
    sd.STATE["drop_closed"] = "f3"
    approve.click()
    page.get_by_role("dialog").get_by_role("button", name="Одобрить", exact=True).click()
    alert = page.get_by_role("alert").filter(has_text="Сервер не принял одобрение")
    expect(alert).to_be_visible(timeout=10000)
    check("не закрыто строк — 1" in alert.inner_text(), f"{tag}: 409 facts_not_closed — сообщение")
    row = page.locator('[data-row="f3"]').locator("visible=true").first
    check("bg-danger-soft" in (row.get_attribute("class") or ""), f"{tag}: незакрытая строка подсвечена")
    check(not row.get_by_role("checkbox").is_checked() and approve.is_disabled() and page.get_by_text("Закрыто 3 из 4.", exact=False).is_visible(),
          f"{tag}: у незакрытой строки снята отметка, «Одобрить» недоступно")
    shot(page, f"sd-not-closed-{tag}")
    row.get_by_role("checkbox").check()

    approve.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_text("Есть строки «не сошлось». Одобрить?")).to_be_visible()
    dlg.get_by_label("Комментарий (необязательно)").fill("Сверил сталь по оригиналу.")
    shot(page, f"sd-approve-{tag}")
    dlg.get_by_role("button", name="Одобрить", exact=True).click()
    expect(page.get_by_text("Черновик одобрен.", exact=False)).to_be_visible(timeout=10000)
    body = (decisions(log) or [{}])[-1]
    check(body.get("decision") == "approve" and body.get("note") == "Сверил сталь по оригиналу." and sorted(body.get("closed_facts") or []) == ["f2", "f3", "f4", "f5"],
          f"{tag}: одобрение — closed_facts со всеми строками needs_closing, комментарий без списка строк ({body})")
    check(page.get_by_text("закрыта", exact=True).locator("visible=true").count() == 4, f"{tag}: после одобрения у строк «закрыта», кто и когда")
    check(page.get_by_text("29.12.2026, 13:05").locator("visible=true").count() >= 1, f"{tag}: время решения и закрытия строк")
    check(page.evaluate(f"sessionStorage.getItem('zapusk.admin.sd.closed.{sd.D1}')") in (None, "[]"), f"{tag}: отметки в браузере очищены после решения")
    with page.expect_download() as dl:
        page.get_by_role("button", name="Скачать md").click()
    check(dl.value.suggested_filename == "teploprovodnost-metallov.md", f"{tag}: имя файла {dl.value.suggested_filename}")
    expect(page.get_by_text("src/spravochnik/content/teplofizika/teploprovodnost-metallov.md")).to_be_visible()
    shot(page, f"sd-export-{tag}")

    # 5. Без проверки — нельзя одобрить; вернуть без причины нельзя
    page.goto(BASE + f"/knowledge/drafts/{sd.D2}")
    expect(page.get_by_role("heading", name="Температуропроводность")).to_be_visible(timeout=15000)
    check(page.get_by_role("button", name="Одобрить", exact=True).is_disabled(), f"{tag}: без проверки «Одобрить» недоступно")
    check(page.get_by_text("Одобрить можно после проверки ИИ-инженера Лаборатории.").is_visible(), f"{tag}: подсказка про проверку")
    before = len(decisions(log))
    page.get_by_role("button", name="Вернуть", exact=True).click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_role("button", name="Вернуть", exact=True).click()
    page.wait_for_timeout(300)
    check(len(decisions(log)) == before and dlg.is_visible(), f"{tag}: без причины «Вернуть» не отправляется")
    shot(page, f"sd-return-{tag}")
    dlg.get_by_label("Причина (обязательно)").fill("Нужен второй источник по теплоёмкости.")
    dlg.get_by_role("button", name="Вернуть", exact=True).click()
    expect(page.get_by_text("Черновик возвращён.")).to_be_visible(timeout=10000)
    check(decisions(log)[-1] == {"decision": "return", "note": "Нужен второй источник по теплоёмкости."}, f"{tag}: «Вернуть» с причиной")
    check(page.get_by_text("Нужен второй источник по теплоёмкости.").locator("visible=true").first.is_visible(), f"{tag}: причина в карточке")

    # 6. Решён кем-то ещё: карточка обновляется
    d = next(x for x in sd.STATE["drafts"] if x["id"] == sd.NEW)
    page.goto(BASE + f"/knowledge/drafts/{sd.NEW}")
    expect(page.get_by_role("heading", name="Теплоёмкость сплавов")).to_be_visible(timeout=15000)
    d["status"], d["decided_by"], d["decision_note"] = "rejected", "core@zapusk.io", "Тема снята."
    page.get_by_role("button", name="Отклонить", exact=True).click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Причина (обязательно)").fill("Дубль")
    dlg.get_by_role("button", name="Отклонить", exact=True).click()
    expect(page.get_by_text("Черновик уже решён — карточка обновлена.")).to_be_visible(timeout=10000)
    expect(page.get_by_text("Тема снята.").locator("visible=true").first).to_be_visible()
    check(page.get_by_role("button", name="Отклонить", exact=True).count() == 0, f"{tag}: решённый черновик — кнопок решения нет")

    # 7. Отклонить
    sd.reset()
    page.goto(BASE + f"/knowledge/drafts/{sd.D2}")
    expect(page.get_by_role("heading", name="Температуропроводность")).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Отклонить", exact=True).click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Причина (обязательно)").fill("Тема вне Справочника.")
    dlg.get_by_role("button", name="Отклонить", exact=True).click()
    expect(page.get_by_text("Черновик отклонён.")).to_be_visible(timeout=10000)
    check(decisions(log)[-1]["decision"] == "reject", f"{tag}: «Отклонить»")

    # Исходник md
    page.goto(BASE + f"/knowledge/drafts/{sd.D3}")
    expect(page.get_by_role("heading", name="Теплота плавления металлов")).to_be_visible(timeout=15000)
    page.get_by_role("tab", name="Markdown").click()
    src = page.get_by_label("Исходник Markdown")
    expect(src).to_be_visible()
    check("reviewed: false" in src.inner_text(), f"{tag}: исходник md с frontmatter")
    check(page.get_by_role("button", name="Скачать md").is_visible(), f"{tag}: у одобренного — выгрузка")
    check(not errors, f"{tag}: без ошибок страницы {errors}")
    ctx.close()

    # 8. Владелец агентов: только просмотр
    sd.reset()
    ctx, page, errors, _ = admin_page(browser, width, dark, me=OWNER)
    page.goto(BASE + "/")
    page.wait_for_timeout(1500)
    check(nav_has(page, mobile, "Черновики Справочника"), f"{tag}: владелец агентов — пункт меню «Черновики Справочника»")
    page.goto(BASE + "/knowledge/drafts")
    expect(page.get_by_role("heading", name="Черновики Справочника")).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Темы", exact=False).first.click()
    expect(page.get_by_text("Плотность металлов")).to_be_visible(timeout=10000)
    check(page.get_by_role("button", name="Собрать черновик").count() == 0, f"{tag}: владелец агентов — без сборки")
    page.goto(BASE + f"/knowledge/drafts/{sd.D3}")
    expect(page.get_by_role("heading", name="Теплота плавления металлов")).to_be_visible(timeout=15000)
    owner_btns = [b for b in ("Скачать md", "Вернуть", "Отклонить", "Одобрить") if page.get_by_role("button", name=b, exact=True).count()]
    check(not owner_btns, f"{tag}: владелец агентов — без решения и выгрузки {owner_btns}")
    page.goto(BASE + f"/knowledge/drafts/{sd.D1}")
    expect(page.get_by_role("heading", name="Теплопроводность металлов")).to_be_visible(timeout=15000)
    check(page.get_by_role("checkbox").count() == 0 and page.get_by_role("button", name="Одобрить").count() == 0, f"{tag}: владелец агентов — строки не закрывает")
    shot(page, f"sd-owner-card-{tag}", me=OWNER)
    check(not errors, f"{tag}: владелец — без ошибок страницы {errors}")
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    for width, dark in ((1440, False), (390, True), (390, False), (1440, True)):
        try:
            run(browser, width, dark)
        except Exception as e:  # noqa: BLE001
            failures.append(f"{width}-{dark}: {e}")
            print("FAIL", width, dark, e, flush=True)
    browser.close()

print(f"\nснимки: {OUT}")
if failures:
    print("ПРОВАЛЕНО:", len(failures))
    for f in failures:
        print(" -", f)
    sys.exit(1)
print("ВСЁ ПРОШЛО")
