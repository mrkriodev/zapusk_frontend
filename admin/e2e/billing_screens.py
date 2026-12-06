"""T179: раздел «Платежи» — список с фильтрами и статусами, карточка, возвраты (заявление → расчёт → подтверждение
«четырьмя глазами»), ручное начисление (в том числе «два ключа»), подписки, флаг billing_enabled, адаптив.

Мок-API (mock_billing по контракту T179_plan_contract.md, раздел 5), preview админки:
npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/billing_screens.py [OUT_DIR]
SHOTS_ONLY=1 — только скриншоты страниц без проверок; NO_SHOTS=1 — только проверки.

Скриншоты: /billing, карточка платежа, /billing/refunds, /billing/subscriptions, /billing/grants — 1440 светлая и тёмная, 390 светлая.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, USERS, install_mocks
from ideas2_screens_helpers import ARGS
from mock_billing import FINANCE, FINANCE2, SUPPORT, initial, install_billing

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/billing_shots")
OUT.mkdir(parents=True, exist_ok=True)
SHOTS_ONLY = os.environ.get("SHOTS_ONLY") == "1"
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
OWNER = {"user_id": "u-ag", "email": "agents@zapusk.io", "name": "Анна Белова", "roles": ["agent_owner"], "is_bootstrap": False}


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
    st = state or initial()
    st["me"] = me
    st["emails"] = {u["id"]: u["email"] for u in USERS}
    install_billing(page, st)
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


def reason(dlg, text):
    dlg.get_by_placeholder("Например: обращение в поддержку №123").fill(text)


PAGES = [("payments", "/billing", FINANCE), ("payment", "/billing/payments/pay_0005", FINANCE), ("refunds", "/billing/refunds", FINANCE),
         ("subscriptions", "/billing/subscriptions", SUPPORT), ("grants", "/billing/grants", ME)]
VIEWS = [(1440, False, "1440_light"), (1440, True, "1440_dark"), (390, False, "390_light")]

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    all_errors = []

    for width, dark, suffix in ([] if os.environ.get("NO_SHOTS") == "1" else VIEWS):
        for name, url, me in PAGES:
            page, errs, _ = admin_page(browser, me=me, width=width, dark=dark)
            page.goto(BASE + url)
            wait_ready(page)
            if not SHOTS_ONLY:
                no_hscroll(page, f"{url} {width}")
            shot(page, f"{name}_{suffix}")
            all_errors += errs
            page.context.close()

    if SHOTS_ONLY:
        browser.close()
        print("SHOTS ONLY")
        sys.exit(0)

    # 1. Меню: «Платежи» видят superadmin, finance, support; владелец агентов — нет, и прямая ссылка закрыта
    for me, visible in ((FINANCE, True), (SUPPORT, True), (OWNER, False)):
        page, errs, _ = admin_page(browser, me=me)
        page.goto(BASE + "/billing")
        if visible:
            expect(page.get_by_role("link", name="Платежи").first).to_be_visible()
        else:
            expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
            expect(page.get_by_role("link", name="Платежи")).to_have_count(0)
        all_errors += errs
        page.context.close()

    # 2. Флаг billing_enabled выключен — понятное состояние вместо таблиц
    page, errs, st = admin_page(browser, me=FINANCE, state=initial(enabled=False))
    page.goto(BASE + "/billing/refunds")
    expect(page.get_by_test_id("billing-off")).to_contain_text("Оплата выключена")
    expect(page.get_by_test_id("billing-off")).to_contain_text("billing_enabled")
    expect(page.get_by_role("table")).to_have_count(0)
    shot(page, "billing_off_1440_light")
    all_errors += errs
    page.context.close()

    # 3. Список: итоги, статусы по-русски, фильтры в адресе, поиск, пагинация
    page, errs, st = admin_page(browser, me=FINANCE)
    page.goto(BASE + "/billing")
    wait_ready(page)
    expect(page.get_by_label("Итоги")).to_contain_text("Оплачено")
    expect(page.get_by_text("Ожидают оплаты")).to_be_visible()
    rows = page.locator("tbody tr")
    expect(rows).to_have_count(25)
    expect(page.get_by_text("1–25 из 33")).to_be_visible()
    expect(rows.filter(has_text="m.petrova@bmstu.ru")).to_contain_text("Ожидает оплаты")
    expect(rows.filter(has_text="n.sokolova@mai.ru")).to_contain_text("Истёк")
    expect(rows.filter(has_text="i.morozov@energia.ru")).to_contain_text("Частичный возврат")
    # деньги во всём разделе — с двумя знаками копеек
    expect(rows.filter(has_text="i.morozov@energia.ru")).to_contain_text("1 990,00 ₽")
    expect(page.get_by_label("Итоги")).to_contain_text("95 420,00 ₽")
    expect(rows.filter(has_text="k.lebedev@cniimash.ru")).to_contain_text("PRO год · 12 × 30 дн.")
    expect(rows.filter(has_text="k.lebedev@cniimash.ru")).to_contain_text("возврат открыт")
    # счётчик открытых возвратов на вкладке
    expect(page.get_by_role("link", name=re.compile(r"Возвраты\s*2"))).to_be_visible()
    page.get_by_label("Статус", exact=True).select_option("failed")
    expect(page).to_have_url(re.compile(r"status=failed"))
    expect(rows).to_have_count(1)
    expect(rows.first).to_contain_text("Ошибка оплаты")
    page.get_by_label("Статус", exact=True).select_option("")
    page.get_by_label("Покупка").select_option("addon")
    expect(rows).to_have_count(1)
    expect(rows.first).to_contain_text("Доп. место «Бюро»")
    page.get_by_label("Покупка").select_option("")
    page.get_by_role("searchbox").fill("orlova")
    expect(rows).to_have_count(1)
    page.get_by_role("searchbox").fill("нет-такого")
    expect(page.get_by_text("По фильтрам платежей нет")).to_be_visible()
    all_errors += errs
    page.context.close()

    # 4. Поддержка: заявление на возврат — основание, текст, причина; рассчитать и подтвердить не может
    page, errs, st = admin_page(browser, me=SUPPORT)
    page.goto(BASE + "/billing/payments/pay_0001")
    wait_ready(page)
    expect(page.get_by_text("v2026-12-01").first).to_be_visible()
    expect(page.get_by_text("Чек прихода", exact=True)).to_be_visible()
    expect(page.get_by_text("заглушка ОФД", exact=True)).to_be_visible()
    page.get_by_role("button", name="Оформить возврат").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Основание").select_option("support")
    dlg.get_by_label("Текст заявления").fill("Не подошёл тариф, прошу вернуть")
    reason(dlg, "коротко")
    dlg.get_by_role("button", name="Создать заявление").click()
    expect(dlg.get_by_text("Причина — не короче 10 символов")).to_be_visible()
    reason(dlg, "Обращение №4901: ошибочная покупка")
    dlg.get_by_role("button", name="Создать заявление").click()
    expect(dlg).to_have_count(0)
    rf = page.get_by_role("article").first
    expect(rf).to_contain_text("Заявление")
    expect(rf).to_contain_text("Обращение в поддержку")
    expect(rf).to_contain_text("Рассчитает и подтвердит финансовый контролёр")
    expect(rf.get_by_role("button", name="Рассчитать сумму")).to_have_count(0)
    expect(page.get_by_role("button", name="Оформить возврат")).to_be_disabled()
    expect(page.get_by_text("По платежу уже есть открытый возврат")).to_be_visible()
    post = [x for x in st["posts"] if x[0].endswith("/refunds")][-1]
    assert post[1] == {"source": "support", "statement": "Не подошёл тариф, прошу вернуть", "reason": "Обращение №4901: ошибочная покупка"}, post
    # расхождение суммы с банком — выделено в карточке
    page.goto(BASE + "/billing/payments/pay_0009")
    expect(page.get_by_role("alert")).to_contain_text("ждёт ручного разбора")
    page.goto(BASE + "/billing/payments/pay_0010")
    expect(page.get_by_role("alert")).to_contain_text("после отмены или ошибки")
    page.goto(BASE + "/billing/payments/pay_0008")
    expect(page.get_by_text("Автовозврат: Двойная оплата")).to_be_visible()
    # неоплаченный платёж вернуть нельзя — кнопка выключена с объяснением
    page.goto(BASE + "/billing/payments/pay_0002")
    expect(page.get_by_role("button", name="Оформить возврат")).to_be_disabled()
    expect(page.get_by_text("Возврат доступен только для оплаченных платежей")).to_be_visible()
    # ручное начисление поддержке не видно
    expect(page.get_by_role("link", name="Ручное начисление")).to_have_count(0)
    page.goto(BASE + "/billing/grants")
    expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
    all_errors += errs
    page.context.close()

    # 5. Финансист: расчёт → подтверждение суммы с галочкой и причиной → «В банке»; ключ идемпотентности
    page, errs, st = admin_page(browser, me=FINANCE)
    page.goto(BASE + "/billing/payments/pay_0004")
    wait_ready(page)
    rf = page.get_by_role("article").first
    expect(rf).to_contain_text("Двойная оплата")
    rf.get_by_role("button", name="Рассчитать сумму").click()
    expect(rf.get_by_test_id("refund-calc")).to_contain_text("Израсходовано генераций пакета: 4 × 29 ₽")
    expect(rf.get_by_test_id("refund-calc")).to_contain_text("174")
    rf.get_by_role("button", name="Подтвердить возврат").click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_label("Сумма возврата")).to_have_value("174")
    dlg.get_by_label("Сумма возврата").fill("500")
    expect(dlg.get_by_text("не больше")).to_be_visible()
    dlg.get_by_label("Сумма возврата").fill("174")
    reason(dlg, "Двойное списание подтверждено выпиской")
    dlg.get_by_role("button", name=re.compile("Вернуть 174")).click()
    expect(dlg.get_by_text("Отметьте «Я проверил расчёт и сумму»")).to_be_visible()
    assert not any(x[0].endswith("/approve") for x in st["posts"])
    dlg.get_by_label("Я проверил расчёт и сумму").check()
    shot(page, "refund_approve_dialog_1440_light", full=False)
    dlg.get_by_role("button", name=re.compile("Вернуть 174")).click()
    expect(dlg).to_have_count(0)
    expect(rf).to_contain_text("В банке")
    ap = [x for x in st["posts"] if x[0].endswith("/approve")][-1]
    assert ap[1]["amount_kopecks"] == 17400 and ap[1]["revoke_plan"] is False and ap[2], ap
    all_errors += errs
    page.context.close()

    # 6. Четыре глаза: заявление финансиста подтверждает другой сотрудник
    page, errs, st = admin_page(browser, me=FINANCE)
    page.goto(BASE + "/billing/payments/pay_0003")
    wait_ready(page)
    page.get_by_role("button", name="Оформить возврат").click()
    dlg = page.get_by_role("dialog")
    reason(dlg, "Юрлицо расторгает договор, письмо №77")
    dlg.get_by_role("button", name="Создать заявление").click()
    rf = page.get_by_role("article").first
    rf.get_by_role("button", name="Рассчитать сумму").click()
    expect(rf.get_by_role("button", name="Подтвердить возврат")).to_be_disabled()
    expect(rf.get_by_text("Заявление создали вы — подтвердить должен другой сотрудник")).to_be_visible()
    shot(page, "four_eyes_1440_light")
    page.context.close()
    page, errs2, st = admin_page(browser, me=FINANCE2, state=st)
    page.goto(BASE + "/billing/payments/pay_0003")
    rf = page.get_by_role("article").first
    expect(rf.get_by_role("button", name="Подтвердить возврат")).to_be_enabled()
    all_errors += errs + errs2
    page.context.close()

    # 7. Очередь возвратов: открытые по умолчанию, расчёт с сайта, отклонение с причиной
    page, errs, st = admin_page(browser, me=FINANCE)
    page.goto(BASE + "/billing/refunds")
    wait_ready(page)
    arts = page.get_by_role("article")
    expect(arts).to_have_count(2)
    site = arts.filter(has_text="k.lebedev@cniimash.ru")
    # спор с расчётом сайта: выделен, ручной разбор — сначала свой расчёт, потом решение
    expect(site).to_contain_text("Спор с расчётом")
    expect(site.get_by_test_id("refund-calc")).to_contain_text("Расчёт на сайте — пользователь не согласен")
    expect(site.get_by_role("button", name="Отклонить")).to_have_count(0)
    shot(page, "refunds_dispute_1440_light")
    site.get_by_role("button", name="Рассчитать сумму").click()
    expect(site).to_contain_text("Рассчитан")
    site.get_by_role("button", name="Отклонить").click()
    dlg = page.get_by_role("dialog")
    reason(dlg, "Корпоративная лицензия не даёт права на возврат")
    dlg.get_by_role("button", name="Отклонить").click()
    expect(arts).to_have_count(1)
    expect(page.get_by_role("link", name=re.compile(r"Возвраты\s*1"))).to_be_visible()
    page.get_by_label("Статус возврата").select_option("all")
    expect(arts).to_have_count(3)
    expect(arts.filter(has_text="k.lebedev")).to_contain_text("Отклонён")
    all_errors += errs
    page.context.close()

    # 8. Ручное начисление (superadmin): поиск пользователя, тариф и периоды, причина, ключ идемпотентности
    page, errs, st = admin_page(browser, me=ME)
    page.goto(BASE + "/billing/grants")
    wait_ready(page)
    expect(page.get_by_role("button", name="Начислить…")).to_be_disabled()
    page.get_by_role("searchbox").fill("петр")
    page.get_by_role("button", name=re.compile("m.petrova@bmstu.ru")).click()
    page.get_by_label("Тариф").select_option("pro")
    page.get_by_label("Периодов").fill("2")
    page.get_by_role("button", name="Начислить…").click()
    dlg = page.get_by_role("dialog")
    expect(dlg).to_contain_text("m.petrova@bmstu.ru: тариф «PRO» на 2 × 30 дн.")
    reason(dlg, "Компенсация за простой 05.12")
    dlg.get_by_role("button", name="Начислить").click()
    expect(page.get_by_role("status")).to_contain_text("Начислено")
    g = [x for x in st["posts"] if x[0] == "/admin/billing/grants"][-1]
    assert g[1] == {"user_id": "u-1002", "kind": "plan", "plan": "pro", "periods": 2, "reason": "Компенсация за простой 05.12"} and g[2], g
    page.get_by_role("searchbox").fill("орлова")
    page.get_by_role("button", name=re.compile("e.orlova@spbstu.ru")).click()
    page.get_by_role("radio", name="Пакет генераций").click()
    page.get_by_label("Количество").fill("5000")
    page.get_by_role("button", name="Начислить…").click()
    expect(page.get_by_role("dialog")).to_contain_text("1000 шт. генераций")
    page.get_by_role("dialog").get_by_role("button", name="Отмена").click()
    all_errors += errs
    page.context.close()

    # 9. «Два ключа»: финансист создал — подтверждает другой
    two = initial(two_keys=True)
    page, errs, two = admin_page(browser, me=FINANCE, state=two)
    page.goto(BASE + "/billing/grants")
    wait_ready(page)
    row = page.get_by_role("listitem").filter(has_text="Грант для курсовой")
    expect(row).to_contain_text("Ждёт второго ключа")
    expect(row.get_by_role("button", name="Подтвердить (второй ключ)")).to_be_disabled()
    page.context.close()
    page, errs2, two = admin_page(browser, me=FINANCE2, state=two)
    page.goto(BASE + "/billing/grants")
    row = page.get_by_role("listitem").filter(has_text="Грант для курсовой")
    row.get_by_role("button", name="Подтвердить (второй ключ)").click()
    dlg = page.get_by_role("dialog")
    reason(dlg, "Письмо кафедры проверено")
    dlg.get_by_role("button", name="Подтвердить").click()
    expect(row).to_contain_text("Действует")
    expect(row).to_contain_text("подтвердил buh@zapusk.io")
    shot(page, "grants_two_keys_1440_light")
    all_errors += errs + errs2
    page.context.close()

    # 10. Каталог тарифов недоступен — встроенный список, форма работает
    st = initial()
    st["plans_404"] = True
    page, errs, st = admin_page(browser, me=ME, state=st)
    page.goto(BASE + "/billing/grants")
    expect(page.get_by_text("Каталог тарифов недоступен")).to_be_visible()
    expect(page.get_by_label("Тариф").locator("option")).to_have_count(4)
    expect(page.get_by_label("Тариф")).to_contain_text("PRO · 1 990,00 ₽")
    page.get_by_role("radio", name="Доп. место «Бюро»").click()
    expect(page.get_by_text("Место: 5 382,00 ₽ / 30 дн., +150 генераций")).to_be_visible()
    all_errors += errs
    page.context.close()

    # 11. Подписки: отключение автопродления с причиной
    page, errs, st = admin_page(browser, me=SUPPORT)
    page.goto(BASE + "/billing/subscriptions")
    wait_ready(page)
    r = page.locator("tbody tr").filter(has_text="a.smirnov@rocketlab.ru")
    expect(r).to_contain_text("Автопродление")
    expect(page.locator("tbody tr").filter(has_text="user12@example.ru")).to_contain_text("ссылка из письма")
    r.get_by_role("button", name="Отключить").click()
    dlg = page.get_by_role("dialog")
    reason(dlg, "Просьба пользователя в чате №5012")
    dlg.get_by_role("button", name="Отключить").click()
    expect(r).to_contain_text("Автопродление выключено")
    expect(r).to_contain_text("администратор")
    all_errors += errs
    page.context.close()

    # 12. 390: карточки без горизонтальной прокрутки, возврат и начисление работают на телефоне
    page, errs, st = admin_page(browser, me=FINANCE, width=390)
    page.goto(BASE + "/billing")
    wait_ready(page)
    expect(page.get_by_role("table")).to_have_count(0)
    expect(page.get_by_role("list", name="Платежи").get_by_role("listitem")).to_have_count(25)
    page.get_by_role("list", name="Платежи").get_by_role("link").filter(has_text="e.orlova@spbstu.ru").click()
    wait_ready(page)
    rf = page.get_by_role("article").first
    rf.get_by_role("button", name="Рассчитать сумму").click()
    rf.get_by_role("button", name="Подтвердить возврат").click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_label("Сумма возврата")).to_be_visible()
    no_hscroll(page, "approve 390")
    shot(page, "refund_approve_dialog_390_light", full=False)
    dlg.get_by_role("button", name="Отмена").click()
    for url in ("/billing/refunds", "/billing/subscriptions", "/billing/grants"):
        page.goto(BASE + url)
        wait_ready(page)
        no_hscroll(page, f"{url} 390")
    all_errors += errs
    page.context.close()

    browser.close()
    assert not all_errors, all_errors
    print("OK billing_screens")
