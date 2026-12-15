"""Раздел «Кредиты» админки (ТЗ 9.2.6, zapusk docs/contracts/credits_ledger.md, разделы 5.1–5.4): журнал всех счетов
с теневыми записями и замерами, начисление и корректировка с причиной и кодом 2FA, сверка; права finance и superadmin.

Мок-API (mock_credits по контракту), preview админки:
npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/credits_screens.py [OUT_DIR]
SHOTS_ONLY=1 — только скриншоты; NO_SHOTS=1 — только проверки.

Скриншоты: /credits (и раскрытый запуск), /credits/grant (и окно подтверждения), /credits/reconcile — 1440 светлая и тёмная, 390 светлая и тёмная.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, SUPPORT, install_mocks  # noqa: E402
from ideas2_screens_helpers import ARGS  # noqa: E402
from mock_credits import TOTP_OK, generation, initial_credits, install_credits  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/credits_shots")
OUT.mkdir(parents=True, exist_ok=True)
SHOTS_ONLY = os.environ.get("SHOTS_ONLY") == "1"
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
FINANCE = {"user_id": "u-fin", "email": "finance@zapusk.io", "name": "Ирина Финансова", "roles": ["finance"], "is_bootstrap": False}


def admin_page(browser, me=FINANCE, width=1440, dark=False, state=None):
    opts = {"viewport": {"width": width, "height": 950 if width > 600 else 844}, "locale": "ru-RU", "timezone_id": "Europe/Moscow", "accept_downloads": True}
    if width < 600:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=me)
    st = state or initial_credits(me=me)
    st["me"] = me
    install_credits(page, st)
    return page, errors, st


def wait_ready(page):
    page.wait_for_function("() => !document.querySelector('main')?.textContent.includes('Загрузка…')", timeout=15000)
    page.wait_for_timeout(300)


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p,span,h1,h2,h3,a,button,label,li,td,dd,dt')].filter(e => {
      const s=getComputedStyle(e);
      if(!e.offsetParent || !e.textContent.trim() || e.closest('.sr-only,[aria-hidden=true],.truncate'))return false;
      return (s.overflow==='hidden'||s.overflowX==='hidden'||s.textOverflow==='ellipsis') && e.clientWidth>0 && (e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+2);
    }).map(e=>e.textContent.trim().slice(0,100))""")
    assert not bad, f"Обрезан текст: {bad}"


def no_hscroll(page, label):
    sw = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert sw[0] <= sw[1], f"{label}: горизонтальная прокрутка {sw}"


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(250)
    if not SHOTS_ONLY:
        no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", name)


def grants(st):
    return [b for p, b in st["posts"] if p == "/admin/credits/grant"]


def pick_user(page):
    page.get_by_role("searchbox").fill("петр")
    page.get_by_role("button", name=re.compile("m.petrova@bmstu.ru")).click()


def open_confirm(page, amount="500"):
    page.get_by_label("Сумма").fill(amount)
    page.get_by_test_id("credits-grant-open").click()
    return page.get_by_role("dialog")


def reason(dlg, text):
    dlg.get_by_placeholder("Например: обращение в поддержку №123").fill(text)


PAGES = [("ledger", "/credits"), ("grant", "/credits/grant"), ("reconcile", "/credits/reconcile")]
VIEWS = [(1440, False, "1440_light"), (1440, True, "1440_dark"), (390, False, "390_light"), (390, True, "390_dark")]

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    all_errors = []

    for width, dark, suffix in ([] if os.environ.get("NO_SHOTS") == "1" else VIEWS):
        for name, url in PAGES:
            page, errs, _ = admin_page(browser, width=width, dark=dark)
            page.goto(BASE + url)
            wait_ready(page)
            if name == "grant":
                pick_user(page)
                page.get_by_label("Сумма").fill("5000")
                page.get_by_label("Срок, дней").fill("90")
            if not SHOTS_ONLY:
                no_hscroll(page, f"{url} {width}")
            shot(page, f"credits_{name}_{suffix}")
            if name == "ledger":
                page.locator("tbody tr[data-run=charged]").first.get_by_role("button", name="Записи и замеры").click()
                shot(page, f"credits_ledger_run_{suffix}")
            if name == "grant":
                page.get_by_test_id("credits-grant-open").click()
                reason(page.get_by_role("dialog"), "Компенсация за сбой генерации 14.12, обращение №512")
                page.get_by_label("Код 2FA").fill(TOTP_OK)
                shot(page, f"credits_grant_dialog_{suffix}", full=False)
            all_errors += errs
            page.context.close()

    if SHOTS_ONLY:
        browser.close()
        print("SHOTS ONLY")
        sys.exit(0)

    # 1. Меню и права: «Кредиты» видят finance и superadmin; поддержка — нет, прямая ссылка закрыта
    for me, visible in ((FINANCE, True), (ME, True), (SUPPORT, False)):
        page, errs, st = admin_page(browser, me=me)
        page.goto(BASE + "/")
        wait_ready(page)
        expect(page.get_by_role("link", name="Кредиты")).to_have_count(1 if visible else 0)
        if not visible:
            page.goto(BASE + "/credits")
            expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
            assert not [c for c in st["calls"] if c[1].startswith("/admin/credits/")], st["calls"]
        all_errors += errs
        page.context.close()
    print("OK меню и права")

    # 2. Журнал: live и теневые, фильтр режима, замеры с токенами модели, «Показать ещё» (before_id), CSV
    st = initial_credits(me=FINANCE)
    for i in range(16):
        st["entries"][:0] = generation(200 + 10 * i, "acc-u1", f"job-p{i}", "c-chamber", 0.9 - 0.05 * i)
    page, errs, st = admin_page(browser, state=st)
    page.goto(BASE + "/credits")
    wait_ready(page)
    rows = page.locator("tbody tr[data-mode]")
    # запуск — одной строкой: 50 записей первой страницы = 16 запусков + начало запуска job-t2 (возврат и списание)
    expect(rows).to_have_count(17)
    top = rows.first
    expect(top).to_have_attribute("data-run", "charged")
    expect(top).to_contain_text("Генерация сборки")
    expect(top).to_contain_text("−3 000")
    expect(top).to_contain_text("из резерва 15 000, возвращено 12 000")
    expect(page.locator("tbody tr[data-mode]:not([data-run])").filter(has_text="Возврат резерва")).to_have_count(0)
    # страница оборвалась до резерва job-t2 (ревью #273): итога нет — «неполные данные, загрузите ещё»
    cut = rows.filter(has_text="job-t2")
    expect(cut).to_have_attribute("data-run", "partial")
    expect(cut).to_contain_text("неполные данные — загрузите ещё")
    expect(cut).not_to_contain_text("−3 000")
    page.get_by_role("button", name="Показать ещё").click()
    # job-t2 склеился с резервом со второй страницы; всего 20 запусков + 4 одиночные записи
    expect(rows).to_have_count(24)
    assert any(c[2].get("before_id") for c in st["calls"] if c[1] == "/admin/credits/ledger"), st["calls"]
    expect(page.get_by_role("button", name="Показать ещё")).to_have_count(0)
    expect(rows.filter(has_text="job-t2")).to_have_count(1)
    expect(rows.filter(has_text="job-t2")).to_have_attribute("data-run", "charged")
    expect(page.locator("tbody tr[data-run=partial]")).to_have_count(0)
    expect(rows.filter(has_text="job-t2")).to_contain_text("из резерва 15 000")
    page.get_by_label("Режим").select_option("shadow")
    page.get_by_role("button", name="Показать", exact=True).click()
    expect(rows).to_have_count(2)
    expect(page.locator("tbody tr[data-mode=live]")).to_have_count(0)
    expect(rows.first).to_contain_text("теневая")
    expect(rows.first).to_contain_text("не списано")
    assert st["calls"][-1][2].get("mode") == "shadow", st["calls"][-1]
    rows.first.get_by_role("button", name="Записи и замеры").click()
    details = page.locator("tbody tr[data-run-details]").first
    expect(details.locator("li")).to_have_count(3)
    expect(details.locator("li[data-entry=charge]")).to_contain_text("по факту 3 000 (в журнале 0)")
    expect(details.locator("li[data-entry=release]")).not_to_contain_text("+")
    expect(details).to_contain_text("Токены модели")
    expect(details).to_contain_text("1 200 вх. / 800 вых.")
    expect(details).to_contain_text("Списано по факту")
    expect(details).to_contain_text("Ставки")
    # фильтр по типу записи — записи как есть, без группировки
    page.get_by_label("Тип записи").select_option("charge")
    page.get_by_role("button", name="Показать", exact=True).click()
    expect(page.locator("tbody tr[data-run]")).to_have_count(0)
    expect(rows).to_have_count(2)
    expect(rows.first).to_contain_text("Списание")
    rows.first.get_by_role("button", name="Замеры").click()
    expect(page.locator("tbody tr:not([data-mode])").first).to_contain_text("Токены модели")
    with page.expect_download() as d:
        page.get_by_role("button", name="CSV").click()
    assert d.value.suggested_filename == "credits_ledger_admin.csv", d.value.suggested_filename
    first_line = Path(d.value.path()).read_text(encoding="utf-8").splitlines()[0]
    assert first_line.startswith("account_id,id,at"), first_line
    all_errors += errs
    page.context.close()
    print("OK журнал")

    # 3. Начисление: причина ≥ 3, код 2FA, неверный код, успех 201, тело по контракту 5.3
    page, errs, st = admin_page(browser)
    page.goto(BASE + "/credits/grant")
    wait_ready(page)
    expect(page.get_by_test_id("credits-grant-open")).to_be_disabled()
    pick_user(page)
    expect(page.get_by_role("radio", name="Списать")).to_be_disabled()  # бонусом не списывают
    dlg = open_confirm(page, "500")
    expect(dlg).to_contain_text("m.petrova@bmstu.ru: начислить 500 кредитов (бонус), бессрочно.")
    reason(dlg, "ab")
    dlg.get_by_role("button", name="Начислить").click()
    expect(dlg).to_contain_text("Причина — не короче 3 символов")
    reason(dlg, "Компенсация за сбой 14.12")
    dlg.get_by_role("button", name="Начислить").click()
    expect(dlg).to_contain_text("Введите 6-значный код из приложения 2FA.")
    assert not grants(st), st["posts"]
    dlg.get_by_label("Код 2FA").fill("000000")
    dlg.get_by_role("button", name="Начислить").click()
    expect(dlg).to_contain_text("Код 2FA неверный или устарел")
    expect(dlg.get_by_label("Код 2FA")).to_have_value("")
    rid = grants(st)[-1]["request_id"]
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(page.get_by_test_id("credits-grant-done")).to_contain_text("Готово: +500 на счёт acc-u2. Доступно теперь: 8")
    body = grants(st)[-1]
    assert body["request_id"] == rid, (body, rid)  # повтор после ошибки — тот же request_id
    assert body == {"user_id": "u-1002", "amount": 500, "kind": "bonus", "direction": "credit", "reason": "Компенсация за сбой 14.12",
                    "request_id": rid, "totp_code": TOTP_OK}, body
    # следующее начисление — новый request_id
    dlg = open_confirm(page, "100")
    reason(dlg, "Пилот")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(page.get_by_test_id("credits-grant-done")).to_contain_text("+100")
    assert grants(st)[-1]["request_id"] != rid
    # корректировка-списание больше остатка — 409 credits_insufficient; срок для списания не показывается
    page.get_by_role("radio", name="Корректировка").click()
    page.get_by_role("radio", name="Списать").click()
    expect(page.get_by_label("Срок, дней")).to_have_count(0)
    dlg = open_confirm(page, "1000000")
    expect(dlg).to_contain_text("списать 1 000 000 кредитов (корректировка)")
    reason(dlg, "Ошибочное начисление")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Списать").click()
    expect(dlg).to_contain_text("На счёте недостаточно кредитов для такого списания.")
    assert grants(st)[-1]["direction"] == "debit" and "expires_in_days" not in grants(st)[-1], grants(st)[-1]
    dlg.get_by_role("button", name="Отмена").click()
    # служебный токен — totp_session_required
    st["service_token"] = True
    page.get_by_role("radio", name="Начислить").click()
    dlg = open_confirm(page, "10")
    reason(dlg, "Проверка")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(dlg).to_contain_text("только из личной сессии сотрудника с 2FA")
    dlg.get_by_role("button", name="Отмена").click()
    # сумма вне границ (follow-up #230): ≥ 1e11 — кнопка выключена; сервер с более строгой границей — 422 валидации
    st["service_token"] = False
    page.get_by_label("Сумма").fill("100000000000")
    expect(page.get_by_text("Сумма должна быть больше нуля и меньше 100 000 000 000.")).to_be_visible()
    expect(page.get_by_test_id("credits-grant-open")).to_be_disabled()
    st["amount_max"] = 1000
    dlg = open_confirm(page, "5000")
    reason(dlg, "Проверка границы")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(dlg).to_contain_text("Сервер не принял данные: сумма должна быть больше нуля и меньше 100 000 000 000")
    dlg.get_by_role("button", name="Отмена").click()
    st.pop("amount_max")
    # ответ потерян (обрыв): запрос выполнен, request_id прежний; оператор меняет сумму — 409 credits_request_conflict,
    # номер обновляется, следующий клик — новый запрос
    st["drop_response"] = True
    dlg = open_confirm(page, "300")
    reason(dlg, "Компенсация по обращению №7")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(dlg).to_contain_text("Нет связи с сервером")
    lost = grants(st)[-1]["request_id"]
    dlg.get_by_role("button", name="Отмена").click()
    dlg = open_confirm(page, "350")
    reason(dlg, "Компенсация по обращению №7")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(dlg).to_contain_text("Этот запрос уже выполнен с другими данными")
    assert grants(st)[-1]["request_id"] == lost and grants(st)[-1]["amount"] == 350, grants(st)[-1]
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(page.get_by_test_id("credits-grant-done")).to_contain_text("+350")
    assert grants(st)[-1]["request_id"] != lost, grants(st)[-1]
    # тот же request_id с тем же телом — 200, created: false (повтор без новой записи)
    n = len(st["entries"])
    dlg = open_confirm(page, "40")
    reason(dlg, "Повтор")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    st["drop_response"] = True
    dlg.get_by_role("button", name="Начислить").click()
    expect(dlg).to_contain_text("Нет связи с сервером")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(page.get_by_test_id("credits-grant-done")).to_contain_text("Этот запрос уже выполнен — повтор не создал новой записи")
    assert len(st["entries"]) == n + 1, (len(st["entries"]), n)
    # команда «Бюро»: team_id и срок партии
    st["service_token"] = False
    page.get_by_role("radio", name="Команда «Бюро»").click()
    page.get_by_label("ID команды").fill("team-1")
    page.get_by_label("Срок, дней").fill("30")
    dlg = open_confirm(page, "2000")
    expect(dlg).to_contain_text("команда team-1: начислить 2 000 кредитов (корректировка), срок 30 дн.")
    expect(dlg).not_to_contain_text("дн..")
    reason(dlg, "Пилот «Бюро»")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(page.get_by_test_id("credits-grant-done")).to_contain_text("acc-t1")
    b = grants(st)[-1]
    assert b["team_id"] == "team-1" and "user_id" not in b and b["expires_in_days"] == 30 and b["kind"] == "adjust", b
    all_errors += errs
    page.context.close()
    print("OK начисление")

    # 4. Сверка: расхождение acc-u2 сверху, висящий резерв job-x
    page, errs, st = admin_page(browser)
    page.goto(BASE + "/credits/reconcile")
    wait_ready(page)
    expect(page.get_by_test_id("credits-reconcile-status")).to_have_attribute("data-ok", "false")
    expect(page.get_by_test_id("credits-reconcile-status")).to_contain_text("с расхождением: 1; висящих резервов: 1")
    first = page.locator("tbody tr").first
    expect(first).to_contain_text("acc-u2")
    expect(first).to_contain_text("расхождение")
    expect(first).to_contain_text("−500")
    expect(page.locator("tbody").last).to_contain_text("job-x")
    all_errors += errs
    page.context.close()
    print("OK сверка")

    # 5. Учёт выключен: журнал и сверка — пояснение; начисление — 409 credits_ledger_disabled
    st = initial_credits(me=FINANCE, enabled=False)
    page, errs, st = admin_page(browser, state=st)
    for url in ("/credits", "/credits/reconcile"):
        page.goto(BASE + url)
        wait_ready(page)
        expect(page.get_by_test_id("credits-off")).to_be_visible()
    page.goto(BASE + "/credits/grant")
    wait_ready(page)
    pick_user(page)
    dlg = open_confirm(page, "10")
    reason(dlg, "Проверка")
    dlg.get_by_label("Код 2FA").fill(TOTP_OK)
    dlg.get_by_role("button", name="Начислить").click()
    expect(dlg).to_contain_text("Учёт кредитов выключен")
    all_errors += errs
    page.context.close()
    print("OK учёт выключен")

    browser.close()
    assert not all_errors, all_errors
    print("OK credits_screens")
