"""Вкладка «ТЗ» раздела «Обновления платформы» (zapusk docs/contracts/admin_spec.md): версия и время синхронизации,
ссылка на gist, оглавление и текст (markdown, KaTeX, таблицы, якоря), поиск, история ревизий, сравнение двух версий
по разделам, «Синхронизировать сейчас» только для superadmin, на телефоне оглавление сворачивается.

Мок-API (mock_spec по контракту, текст ТЗ синтетический), preview админки:
npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/spec_screens.py [OUT_DIR]
SHOTS_ONLY=1 — только скриншоты; NO_SHOTS=1 — только проверки.
"""
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, SUPPORT, install_mocks  # noqa: E402
from ideas2_screens_helpers import ARGS  # noqa: E402
from mock_updates import initial_state, install_updates, spec_card  # noqa: E402
from mock_spec import initial_spec, install_spec  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/spec_shots")
OUT.mkdir(parents=True, exist_ok=True)
SHOTS_ONLY = os.environ.get("SHOTS_ONLY") == "1"
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")

A_92 = "92-тарификация-через-кредиты-доп-версия-742"
A_9 = "9-личный-кабинет-игорь"
A_43 = "43-физическое-вычислительное-ядро-бт-п-41"
A_742 = "изменения-в-версии-742"


def admin_page(browser, me=ME, width=1440, dark=False, state=None):
    opts = {"viewport": {"width": width, "height": 950 if width > 600 else 844}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if width < 600:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=me)
    ust = initial_state(me)
    card = spec_card()
    ust["updates"][card["id"]] = card
    install_updates(page, ust)
    st = state or initial_spec(me)
    st["me"] = me
    install_spec(page, st)
    return page, errors, st


def wait_ready(page):
    page.wait_for_function("() => !document.querySelector('main')?.textContent.match(/Загрузка…|Загрузка ТЗ…|Сравнение…/)", timeout=20000)
    page.wait_for_timeout(300)


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p,span,h1,h2,h3,h4,a,button,label,li,td,dd,dt')].filter(e => {
      const s=getComputedStyle(e);
      if(!e.offsetParent || !e.textContent.trim() || e.closest('.sr-only,[aria-hidden=true],.truncate,.katex'))return false;
      return (s.overflow==='hidden'||s.overflowX==='hidden'||s.textOverflow==='ellipsis') && e.clientWidth>0 && (e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+2);
    }).map(e=>e.textContent.trim().slice(0,100))""")
    assert not bad, f"Обрезан текст: {bad}"


def no_hscroll(page, label):
    sw = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert sw[0] <= sw[1], f"{label}: горизонтальная прокрутка {sw}"


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(300)
    if not SHOTS_ONLY:
        no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", name)


def spec_url(s=None, **extra):
    qs = []
    if s:
        qs.append("s=" + quote(s))
    qs += [f"{k}={quote(v)}" for k, v in extra.items()]
    return "/updates/spec" + ("?" + "&".join(qs) if qs else "")


VIEWS = [(1440, False, "1440_light"), (1440, True, "1440_dark"), (390, False, "390_light"), (390, True, "390_dark")]
PAGES = [
    ("text", spec_url(A_9)),
    ("formula", spec_url(A_43)),
    ("search", spec_url(q="кредит")),
    ("history", "/updates/spec/history"),
    ("diff", "/updates/spec/diff"),
]

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    all_errors = []

    for width, dark, suffix in ([] if os.environ.get("NO_SHOTS") == "1" else VIEWS):
        for name, url in PAGES:
            page, errs, _ = admin_page(browser, width=width, dark=dark)
            page.goto(BASE + url)
            wait_ready(page)
            if name == "formula":
                page.locator(".katex").first.wait_for(timeout=15000)
            if name == "search":
                page.get_by_test_id("spec-search-results").get_by_role("button").nth(1).click()
                page.wait_for_timeout(400)
            if not SHOTS_ONLY:
                no_hscroll(page, f"{url} {width}")
            # Текст и поиск — по экрану (боковая колонка липкая), остальное — целиком
            shot(page, f"spec_{name}_{suffix}", full=name in ("history", "diff") or width < 600 and name != "search")
            if name == "text" and width < 600:
                page.get_by_test_id("spec-toc-toggle").click()
                page.get_by_test_id("spec-toc-toggle").evaluate("e => e.scrollIntoView({block: 'start'})")
                page.evaluate("window.scrollBy(0, -80)")
                shot(page, f"spec_toc_open_{suffix}", full=False)
            all_errors += errs
            page.context.close()

    if SHOTS_ONLY:
        browser.close()
        print("SHOTS ONLY")
        sys.exit(0)

    # 1. Вкладки: «ТЗ» из ленты видна любой роли; у поддержки нет кнопки синхронизации
    for me, sync in ((ME, True), (SUPPORT, False)):
        page, errs, st = admin_page(browser, me=me)
        page.goto(BASE + "/updates")
        wait_ready(page)
        page.get_by_role("navigation", name="Обновления платформы").get_by_role("link", name="ТЗ").click()
        expect(page).to_have_url(re.compile(r"/updates/spec$"))
        wait_ready(page)
        expect(page.get_by_test_id("spec-version")).to_have_text("ТЗ v7.42")
        expect(page.get_by_test_id("spec-synced-at")).to_have_text("15.12.2026, 16:00")
        expect(page.get_by_test_id("spec-gist-link")).to_have_attribute("href", "https://gist.github.com/Igor-Zapusk/ddeff5e84dea5ee53c7321989c93835f/8f5816a1b4801547b4e6a4cb820112cb0b7ff010")
        expect(page.get_by_test_id("spec-meta")).to_contain_text("автоматически раз в 60 мин")
        # Размер — десятичные МБ, как в gist (386 570 байт → 0,39; двоичные дали бы 0,37)
        expect(page.get_by_test_id("spec-meta")).to_contain_text("· 0,39 МБ")
        # Имя файла переносится только после «_» и «-» (<wbr>), «v7.42.md» целиком; полное имя в title
        fname = page.get_by_test_id("spec-file-name")
        expect(fname).to_have_attribute("title", "ZAPUSK_funkcionalnoe_opisanie_v7.42.md")
        assert fname.locator("wbr").count() == 3, fname.inner_html()
        expect(page.get_by_test_id("spec-sync")).to_have_count(1 if sync else 0)
        expect(page.get_by_role("link", name="Карточка в ленте")).to_have_attribute("href", re.compile(r"/updates/upd-spec-742$"))
        all_errors += errs
        page.context.close()
    print("OK вкладка и права")

    # 2. Оглавление, страницы, якоря, таблицы, KaTeX
    page, errs, st = admin_page(browser)
    page.goto(BASE + "/updates/spec")
    wait_ready(page)
    body = page.get_by_test_id("spec-body")
    toc = page.get_by_test_id("spec-toc")
    # Первая страница — заголовок документа; история (> 150 КБ) разбита по «Изменения в версии»
    expect(body.locator("h1")).to_have_text(re.compile("ЗАПУСК — функциональное описание платформы"))
    expect(toc).to_contain_text("· история, 42")
    page.get_by_role("link", name=re.compile(r"Изменения в версии 7\.42 · 2 пункта")).click()
    expect(page).to_have_url(re.compile("s=" + quote(A_742)))
    expect(body.locator(f"[id='{A_742}']")).to_be_visible()
    expect(body.locator("h3")).to_have_count(1)
    expect(body).not_to_contain_text("Изменения в версии 7.41")
    # Внутренняя ссылка на якорь другой страницы
    body.get_by_role("link", name="9.2 Тарификация через кредиты").click()
    expect(page.locator(f"[id='{A_92}']")).to_be_in_viewport()
    expect(page).to_have_url(re.compile("s=" + quote(A_92)))
    expect(toc.locator("[aria-current=true]")).to_have_text(re.compile(r"^9\.2 Тарификация"))
    tbl = body.locator("[data-spec-table]").first
    expect(tbl.locator("th")).to_have_count(4)
    expect(tbl.locator("tbody tr")).to_have_count(3)
    expect(tbl.locator("td").nth(5)).to_have_css("text-align", "right")
    # Назад в браузере — прежняя страница
    page.go_back()
    expect(body.locator(f"[id='{A_742}']")).to_be_visible()
    # Формулы: \( \) и \[ \] — KaTeX; одиночный $ в коде — не формула
    toc.get_by_role("link", name=re.compile(r"^4\. Ядро знаний")).click()
    expect(body.locator(".katex").first).to_be_visible(timeout=15000)
    assert body.locator(".katex-display").count() == 1
    expect(body.locator("li li")).to_have_count(2)
    # Соседний раздел: «4. Ядро знаний» → «9. Личный кабинет»
    page.get_by_test_id("spec-next").click()
    expect(body.locator("h2")).to_have_text(re.compile(r"^9\. Личный кабинет"))
    toc.get_by_role("link", name=re.compile(r"^12\. Сквозные")).click()
    expect(body.locator("code").first).to_have_text("try_files $uri $uri/index.html /spa.html")
    assert body.locator(".katex").count() == 0
    expect(body.get_by_role("link", name="https://github.com/mrkriodev/zapusk/pull/230")).to_have_attribute("target", "_blank")
    all_errors += errs
    page.context.close()
    print("OK оглавление и текст")

    # 3. Поиск: совпадения со сниппетами, переход к n-му совпадению, подсветка
    page, errs, st = admin_page(browser)
    page.goto(BASE + spec_url(A_9))
    wait_ready(page)
    page.get_by_placeholder("Поиск по тексту ТЗ").fill("кредит")
    res = page.get_by_test_id("spec-search-results")
    expect(res).to_contain_text(re.compile(r"Найдено совпадений: \d+"))
    expect(page).to_have_url(re.compile("q=" + quote("кредит")))
    hit = res.get_by_role("button").filter(has_text="Тарификация через кредиты").filter(has_text="единица оплаты").first
    hit.click()
    cur = page.locator("mark[data-current]")
    expect(cur).to_have_count(1)
    expect(cur).to_be_in_viewport()
    expect(cur).to_have_text(re.compile("кредит", re.I))
    assert page.get_by_test_id("spec-body").locator("mark[data-hit]").count() >= 3
    page.get_by_placeholder("Поиск по тексту ТЗ").fill("несуществующая строка")
    expect(res).to_contain_text("Ничего не найдено")
    page.get_by_placeholder("Поиск по тексту ТЗ").fill("")
    expect(page.get_by_test_id("spec-toc")).to_be_visible()
    expect(page.get_by_test_id("spec-body").locator("mark")).to_have_count(0)
    all_errors += errs
    page.context.close()
    print("OK поиск")

    # 4. Телефон: оглавление свёрнуто, открывается и закрывается после перехода
    page, errs, st = admin_page(browser, width=390)
    page.goto(BASE + "/updates/spec")
    wait_ready(page)
    expect(page.get_by_test_id("spec-toc")).to_be_hidden()
    page.get_by_test_id("spec-toc-toggle").click()
    expect(page.get_by_test_id("spec-toc")).to_be_visible()
    page.get_by_test_id("spec-toc").get_by_role("link", name=re.compile(r"^10\. ИИ-агенты")).click()
    expect(page.get_by_test_id("spec-toc")).to_be_hidden()
    expect(page.get_by_test_id("spec-toc-toggle")).to_contain_text("10. ИИ-агенты")
    no_hscroll(page, "spec 390")
    all_errors += errs
    page.context.close()
    print("OK телефон")

    # 5. История ревизий → сравнение: по разделам, добавленное зелёным, удалённое красным
    page, errs, st = admin_page(browser)
    page.goto(BASE + "/updates/spec/history")
    wait_ready(page)
    rows = page.get_by_test_id("spec-revision")
    expect(rows).to_have_count(3)
    expect(rows.first).to_contain_text("Текущая")
    expect(rows.first.locator("[data-card-sync=created]")).to_have_text("карточка создана")
    expect(rows.nth(1).locator("[data-card-sync]")).to_have_count(0)
    expect(page.get_by_role("radio", name="Было: v7.41").first).to_be_checked()
    page.get_by_role("radio", name="Было: v7.41").last.check()
    page.get_by_test_id("spec-compare").click()
    expect(page).to_have_url(re.compile(r"/updates/spec/diff\?from=1c0ffee&to=8f5816a"))
    wait_ready(page)
    expect(page.get_by_test_id("spec-diff-summary")).to_contain_text("v7.41 → v7.42")
    expect(page.get_by_test_id("spec-diff-summary")).to_contain_text("изменено разделов: 5")
    secs = page.get_by_test_id("spec-diff-section")
    expect(secs).to_have_count(7)
    added = page.locator("[data-status=added]")
    expect(added).to_contain_text("Изменения в версии 7.42")
    removed = page.locator("[data-status=removed]")
    expect(removed).to_contain_text("11. Расчёты и выплаты")
    expect(removed.locator("[data-op=del]").first).to_have_class(re.compile("bg-danger-soft"))
    ch = secs.filter(has=page.locator("summary", has_text="9.2 Тарификация через кредиты"))
    expect(ch).to_contain_text("Заголовок был: 9.2 Тарификация через кредиты [Доп., версия 6.45]")
    expect(ch.locator("[data-op=add]").first).to_have_class(re.compile("bg-success-soft"))
    expect(ch.locator("[data-op=del]")).to_contain_text("Журнал — позже.")
    page.get_by_role("button", name="Удалённые").click()
    expect(secs).to_have_count(1)
    page.get_by_role("button", name="Все").click()
    # «в ТЗ» ведёт к якорю текущей ревизии
    ch.get_by_role("link", name="в ТЗ").click()
    expect(page).to_have_url(re.compile(r"/updates/spec\?s="))
    expect(page.locator(f"[id='{A_92}']")).to_be_in_viewport()
    all_errors += errs
    page.context.close()
    print("OK история и сравнение")

    # 6. Старая ревизия по ?rev=: плашка, синхронизации нет, «Сравнить с текущей»
    page, errs, st = admin_page(browser)
    page.goto(BASE + "/updates/spec?rev=1c0ffee")
    wait_ready(page)
    expect(page.get_by_test_id("spec-old-revision")).to_contain_text("Открыта ревизия v7.41")
    expect(page.get_by_test_id("spec-sync")).to_have_count(0)
    page.get_by_role("link", name="Сравнить с текущей").click()
    wait_ready(page)
    expect(page.get_by_test_id("spec-diff-summary")).to_contain_text("v7.41 → v7.42")
    page.goto(BASE + "/updates/spec?rev=deadbeef")
    wait_ready(page)
    expect(page.get_by_role("main")).to_contain_text("Ревизия не найдена")
    all_errors += errs
    page.context.close()
    print("OK старая ревизия")

    # 7. Синхронизация: новая ревизия → v7.43 и ссылка на черновик; затем «без изменений»; ошибки
    page, errs, st = admin_page(browser)
    page.goto(BASE + "/updates/spec")
    wait_ready(page)
    page.get_by_test_id("spec-sync").click()
    notice = page.get_by_test_id("spec-sync-notice")
    expect(notice).to_contain_text("Получена новая ревизия ТЗ. Версия 7.43.")
    expect(notice.get_by_role("link", name="Черновик карточки «ТЗ обновлено»")).to_have_attribute("href", re.compile(r"/updates/upd-spec-743$"))
    expect(page.get_by_test_id("spec-version")).to_have_text("ТЗ v7.43")
    assert st["posts"] == [("/admin/spec/sync", {})], st["posts"]
    page.get_by_test_id("spec-sync").click()
    expect(notice).to_contain_text("Без изменений: gist не менялся с прошлой проверки.")
    for code, text in (("busy", "Синхронизация уже идёт"), ("rate", "Лимит запросов GitHub исчерпан"), ("unavailable", "Gist недоступен"), ("disabled", "Синхронизация выключена на сервере")):
        st["sync_next"] = code
        page.get_by_test_id("spec-sync").click()
        expect(notice).to_contain_text(text)
        expect(notice).to_have_attribute("role", "alert")
        expect(page.get_by_test_id("spec-version")).to_have_text("ТЗ v7.43")
    all_errors += errs
    page.context.close()
    print("OK синхронизация")

    # 7б. Синк правки той же версии: карточку правил человек → card_sync=conflict, предложение — в истории карточки
    page, errs, st = admin_page(browser)
    st["sync_next"] = "conflict"
    page.goto(BASE + "/updates/spec")
    wait_ready(page)
    page.get_by_test_id("spec-sync").click()
    notice = page.get_by_test_id("spec-sync-notice")
    expect(notice).to_contain_text("Карточку правил человек — она не перезаписана")
    expect(notice.get_by_test_id("spec-sync-conflict")).to_have_attribute("href", re.compile(r"/updates/upd-spec-742#history$"))
    shot(page, "sync_conflict_notice", full=False)
    page.goto(BASE + "/updates/spec/history")
    wait_ready(page)
    expect(page.get_by_test_id("spec-revision").first.locator("[data-card-sync=conflict]")).to_have_text("предложение в истории карточки")
    shot(page, "history_card_sync")
    all_errors += errs
    page.context.close()

    page, errs, st = admin_page(browser)
    page.goto(BASE + "/updates/upd-spec-742#history")
    prop = page.locator("[data-revision=spec_sync_conflict]")
    expect(prop).to_contain_text("Предложение синхронизации ТЗ")
    expect(prop).to_contain_text("агент синхронизация ТЗ")
    expect(prop).to_contain_text("8f5816a → b7e6d5c")
    expect(prop.locator("[data-proposal-field=summary]")).to_contain_text("в карточке: Изменения в версии 7.42: кредиты и журнал — проверено")
    expect(prop.locator("[data-proposal-field=summary]")).to_contain_text("предложение: Изменения в версии 7.42: 9 пунктов")
    expect(prop.locator("[data-proposal-field=spec_revision]")).to_have_count(0)
    expect(prop.locator("s")).to_have_count(0)
    body = prop.locator("[data-proposal-field=body]")
    body.get_by_text("Предложение целиком").click()
    expect(body.locator("pre")).to_contain_text("Раздел 9.8: уточнены правила тарификации")
    expect(page.locator("#history")).to_be_in_viewport()
    shot(page, "card_sync_proposal", full=False)
    all_errors += errs
    page.context.close()
    print("OK предложение синхронизации в карточке")

    # 8. ТЗ ещё не загружено; ошибка последней синхронизации; автосинхронизация выключена
    page, errs, st = admin_page(browser, state=initial_spec(ME, empty=True, enabled=False))
    page.goto(BASE + "/updates/spec")
    wait_ready(page)
    expect(page.get_by_test_id("spec-version")).to_have_text("ТЗ ещё не загружено")
    expect(page.get_by_role("main")).to_contain_text("ТЗ ещё не загружено. Последняя попытка синхронизации: 15.12.2026, 16:00")
    expect(page.get_by_test_id("spec-meta")).to_contain_text("автосинхронизация выключена")
    page.goto(BASE + "/updates/spec/history")
    wait_ready(page)
    expect(page.get_by_role("main")).to_contain_text("Ревизий пока нет")
    page.goto(BASE + "/updates/spec/diff")
    wait_ready(page)
    expect(page.get_by_role("main")).to_contain_text("Для сравнения нужны хотя бы две ревизии ТЗ")
    page.context.close()
    page, errs2, st = admin_page(browser, me=SUPPORT, state=initial_spec(SUPPORT, last_error="rate_limited"))
    page.goto(BASE + "/updates/spec")
    wait_ready(page)
    expect(page.get_by_test_id("spec-sync-error")).to_contain_text("исчерпан лимит запросов GitHub")
    expect(page.get_by_test_id("spec-sync-error")).to_contain_text("следующая попытка не раньше 15.12.2026, 17:00")
    expect(page.get_by_test_id("spec-version")).to_have_text("ТЗ v7.42")
    all_errors += errs + errs2
    page.context.close()
    print("OK пустое состояние и ошибки")

    browser.close()
    assert not all_errors, all_errors
    print("OK spec_screens")
