"""Кабинет производителя целиком: заявка из шести шагов, статусы проверки, документы, сотрудники, паспорт А–Ж, приглашение.

    BASE=http://localhost:4173 python3 e2e/site_ui_factory.py        # ONLY=passport — один раздел
"""
import copy
import re
from datetime import date, timedelta

from playwright.sync_api import expect
from selectbox_pick import pick
from site_factory_mock import ACC, ALL, BIK, CATALOG, CORR, INN, INN_IP, OGRN, FactoryMock, make_org
from ui_common import BASE, STL, calls, check_layout, run, ui_page

PDF = {"name": "document.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"}
CAP = {"id": "cap-0", "process_code": "slm", "tech_class": "A", "materials": ["in718"], "envelope_mm": {"x": 250, "y": 250, "z": 300}, "lead_time_days": 20,
       "params": {"machines": [{"id": "m-1", "model": "EP-M250", "count": 2, "lasers": 1, "envelope_mm": {"x": 250, "y": 250, "z": 300}, "as_built_tolerance_mm": 0.1}],
                  "min_wall_mm": 0.4, "layer_um": 30, "stress_relief": True, "powders_own_cert": False},
       "qty_min": 1, "qty_max": 50, "post_processing": [], "inspection": ["cmm"], "package_levels": ["U1"], "active": True, "verified": True, "verified_at": None, "file_ids": []}
OTHER = {"user_id": "u-2", "email": "tech@example.com", "name": "Технолог Тестовый", "role": "technologist", "added_at": "2026-12-01T09:00:00Z", "is_me": False}


def btn(page, name, exact=True):
    return page.get_by_role("button", name=name, exact=exact)


def fill(page, **values):
    for label, value in values.items():
        page.get_by_role("textbox", name=re.compile(rf"^{label.replace('_', ' ')}( \*)?$")).fill(value)


def dialog(page):
    return page.get_by_role("dialog")


def join_full_path(browser):
    """Новая заявка от пустой формы до отправки: каждый шаг, ошибки ввода и точные тела запросов."""
    mock = FactoryMock(STL)
    with ui_page(browser, mock) as page:
        page.goto(BASE + "/factory/join")
        save = btn(page, "Сохранить и дальше")
        expect(btn(page, "2 Реквизиты")).to_be_disabled()  # пока черновика нет, дальше первого шага не пройти
        save.click()
        expect(page.get_by_text("Укажите полное наименование")).to_be_visible()
        expect(page.get_by_text("Укажите ИНН")).to_be_visible()
        fill(page, ИНН=INN, ОГРН=OGRN, КПП="12", Полное_наименование="ООО «Пример»", Почта_для_связи="не-почта")
        save.click()
        expect(page.get_by_text("КПП — 9 символов.")).to_be_visible()
        expect(page.get_by_text("Проверьте почту.")).to_be_visible()
        assert not calls(mock, "POST", "/factory/orgs"), "форма с ошибками ушла на сервер"
        page.get_by_label("Фактический адрес совпадает с юридическим").uncheck()
        fill(page, КПП="999901001", Почта_для_связи="info@example.com", Телефон="+7 000 000-00-00", Город="Примерск", Регион="Тестовая область", Юридический_адрес="Тестовая, 1",
             О_производстве="Печать металлом")
        page.get_by_label("Фактический адрес (производство)").fill("Заводская, 2")
        # Сервер: ИНН занят — ошибка у поля, а не общая
        mock.force[("POST", "/factory/orgs")] = (409, {"code": "inn_taken"})
        save.click()
        expect(page.get_by_text("Организация с этим ИНН уже зарегистрирована")).to_be_visible()
        expect(page.get_by_role("textbox", name="ИНН *")).to_have_attribute("aria-invalid", "true")
        mock.force[("POST", "/factory/orgs")] = (409, {"code": "org_limit"})
        save.click()
        expect(page.get_by_text("Можно создать не больше 5 организаций.")).to_be_visible()
        save.click()
        expect(page).to_have_url(re.compile(r"org=org-new-1&step=2"))
        body = calls(mock, "POST", "/factory/orgs")[-1]
        want = {"inn": INN, "ogrn": OGRN, "kpp": "999901001", "legal_name": "ООО «Пример»", "actual_address": "Заводская, 2", "country": "RU", "website": None}
        assert {k: body[k] for k in want} == want, body

        # Реквизиты: пустые, неверные ключи, отказ сервера, верные
        save.click()
        for text in ("Укажите банк", "БИК — 9 цифр, начинается с 04.", "Расчётный счёт — 20 цифр", "Корр. счёт — 20 цифр, начинается с 301"):
            expect(page.get_by_text(text)).to_be_visible()
        bad = str((int(ACC[-1]) + 1) % 10)
        fill(page, Банк="Банк «Пример»", БИК=BIK, Расчётный_счёт=ACC[:-1] + bad, Корреспондентский_счёт=CORR[:-1] + str((int(CORR[-1]) + 1) % 10))
        save.click()
        expect(page.get_by_text("Расчётный счёт не совпадает с БИК")).to_be_visible()
        expect(page.get_by_text("Корреспондентский счёт не совпадает с БИК")).to_be_visible()
        fill(page, Расчётный_счёт=ACC, Корреспондентский_счёт=CORR)
        mock.force[("PUT", "/bank")] = (422, {"code": "invalid_bik"})
        save.click()
        expect(page.get_by_text("БИК — 9 цифр, начинается с 04.")).to_be_visible()
        save.click()
        expect(page).to_have_url(re.compile("step=3"))
        assert calls(mock, "PUT", ".*/bank")[-1] == {"bank_name": "Банк «Пример»", "bik": BIK, "account": ACC, "corr_account": CORR}, ("реквизиты банка: тело запроса", calls(mock, "PUT", ".*/bank"))

        # Документы: выписка без даты не уходит
        expect(page.get_by_text("Документов пока нет.")).to_be_visible()
        page.locator("input[type=file]").set_input_files(PDF)
        expect(page.get_by_role("alert")).to_have_text("Укажите дату выписки.")
        page.get_by_label("Дата выписки").fill(str(date.today() - timedelta(days=3)))
        page.locator("input[type=file]").set_input_files(PDF)
        expect(page.get_by_text("document.pdf")).to_be_visible()
        assert calls(mock, "POST", ".*/files")[-1] == {"kind": "egrul_extract", "doc_date": str(date.today() - timedelta(days=3)), "name": "document.pdf"}, ("документ: тело запроса", calls(mock, "POST", ".*/files"))
        btn(page, "Дальше").click()

        # Паспорт пуст — на «Отправке» он в списке нехватки, ссылка ведёт на свой шаг
        expect(page.get_by_text("Добавьте хотя бы одну строку")).to_be_visible()
        btn(page, "6 Отправка").click()
        expect(btn(page, "Отправить на проверку")).to_be_disabled()
        expect(page.get_by_text("— Принять текущую редакцию правил")).to_be_visible()
        btn(page, "к шагу «Паспорт»").click()
        expect(page).to_have_url(re.compile("step=4"))
        page.get_by_role("listitem").filter(has_text="Аддитивные по металлу").get_by_role("button", name="Добавить").click()
        dialog(page).get_by_role("button", name="Инконель 718").click()
        for axis, v in zip("XYZ", ("100", "120", "140")):
            dialog(page).get_by_label(f"Наибольшая деталь (X × Y × Z), мм: {axis}").fill(v)
        dialog(page).get_by_label("Срок изготовления, рабочих дней").fill("15")
        btn(page, "Сохранить строку").click()
        expect(dialog(page)).to_have_count(0)
        btn(page, "Дальше").click()

        # Правила: без галочки не принять; устаревшая редакция
        accept = btn(page, "Принять и продолжить")
        expect(accept).to_be_disabled()
        page.get_by_role("checkbox").check()
        mock.force[("POST", "/accept-rules")] = (409, {"code": "rules_outdated"})
        accept.click()
        expect(page.get_by_text("Правила обновились. Откройте страницу снова")).to_be_visible()
        accept.click()
        expect(page.get_by_text("Всё готово к отправке")).to_be_visible()
        assert calls(mock, "POST", ".*/accept-rules")[-1] == {"rules_version": "2026-12-01"}, ("правила приняты не той версии", calls(mock, "POST", ".*/accept-rules"))

        # Отправка: сервер нашёл нехватку, общая ошибка, успех
        send = btn(page, "Отправить на проверку")
        mock.force[("POST", "/submit")] = (409, {"code": "invalid_status"})
        send.click()
        expect(page.get_by_text("В этом статусе заявку изменить нельзя.")).to_be_visible()
        send.click()
        expect(page).to_have_url(re.compile(r"/factory/vendor\?org=org-new-1"))
        expect(page.get_by_text("Заявка на проверке")).to_be_visible()


def join_states(browser):
    """Вход без аккаунта, продолжение черновика, новая заявка рядом, назад, ИП, нехватка с сервера, чужие роли."""
    with ui_page(browser, FactoryMock(STL), user=False) as page:
        for path in ("/factory/join", "/factory/vendor"):
            page.goto(BASE + path)
            page.get_by_role("main").get_by_role("button", name="Войти").click()
            expect(dialog(page)).to_be_visible()
    mock = FactoryMock(STL, [make_org(full=True, status="changes_requested", status_reason={"text": "Проверьте адрес", "comment": "Нет корпуса", "rule_ref": "п. 2.1"})])
    with ui_page(browser, mock) as page:
        page.goto(BASE + "/factory/join")
        expect(page.get_by_text("Нет корпуса")).to_be_visible()
        expect(page.get_by_role("textbox", name="Полное наименование *")).to_have_value(re.compile("Пример"))
        page.goto(BASE + "/factory/join?new=1")
        expect(page.get_by_role("textbox", name="Полное наименование *")).to_have_value("")
        fill(page, ИНН=INN_IP)
        expect(page.get_by_role("textbox", name="ОГРНИП *")).to_be_visible()
        expect(page.get_by_role("textbox", name="КПП *")).to_have_count(0)
        page.goto(BASE + "/factory/join?org=org-1&step=2")
        btn(page, "Назад").click()
        expect(page).to_have_url(re.compile("step=1"))
        page.goto(BASE + "/factory/join?org=org-1&step=4")
        btn(page, "Назад").click()
        expect(page.get_by_text("vypiska.pdf")).to_be_visible()
        # строка паспорта есть, но сервер всё равно вернул нехватку — список берётся из ответа
        mock.caps["org-1"].append(copy.deepcopy(CAP))
        page.goto(BASE + "/factory/join?org=org-1&step=6")
        mock.force[("POST", "/submit")] = (422, {"code": "incomplete", "missing": ["egrul_extract_stale"]})
        btn(page, "Отправить на проверку").click()
        expect(page.get_by_text("Выписка старше 30 дней — загрузите свежую")).to_be_visible()
        btn(page, "к шагу «Документы»").click()
        expect(page).to_have_url(re.compile("step=3"))
        page.goto(BASE + "/factory/join?org=missing&step=1")
        expect(page.get_by_text("Организация не найдена.")).to_be_visible()
    for org in (make_org(role="manager"), make_org(status="approved", full=True)):
        with ui_page(browser, FactoryMock(STL, [org])) as page:
            page.goto(BASE + "/factory/join?org=org-1")
            expect(page).to_have_url(re.compile(r"/factory/vendor\?org=org-1"))


def vendor_statuses(browser):
    """Восемь статусов: заголовок, текст баннера, метка и куда ведёт кнопка исправления."""
    why = {"text": "Причина проверки", "comment": "Пояснение", "rule_ref": "п. 4.2"}
    cases = [("draft", "Черновик", "Заявка ещё не отправлена", "Продолжить заявку", "step=6"), ("submitted", "На проверке", "Заявка на проверке", None, None),
             ("changes_requested", "Нужны исправления", "Нужны исправления", "Исправить и отправить", "step=1"), ("approved", "Проверена", "Организация проверена", None, None),
             ("rejected", "Отклонена", "Заявка отклонена", None, None), ("suspended", "Отключена", "Организация отключена", None, None),
             ("closing", "Выход запрошен", "Выход запрошен", None, None), ("closed", "Закрыта", "Организация закрыта", None, None)]
    orgs = [make_org(f"o-{s}", s, full=True, short_name=f"Цех {i}", status_reason=why, verified_at="2026-12-02T10:00:00Z", due_at="2026-12-30T10:00:00Z", data_purge_due_at="2027-01-15T10:00:00Z")
            for i, (s, *_) in enumerate(cases)]
    mock = FactoryMock(STL, orgs, caps={o["id"]: [copy.deepcopy(CAP)] for o in orgs})
    with ui_page(browser, mock) as page:
        page.goto(BASE + "/factory/vendor")
        for i, (status, pill, title, action, to) in enumerate(cases):
            if i:
                pick(page, page.get_by_label("Организация", exact=True), f"o-{status}", focus=False)
            head = page.get_by_role("heading", level=1, name=f"Цех {i}")
            expect(head).to_be_visible()
            expect(head.locator("..")).to_contain_text(pill)
            expect(page.get_by_role("main").get_by_text(title, exact=True).last).to_be_visible()
            if status in ("changes_requested", "rejected", "suspended", "closing", "closed"):
                expect(page.get_by_text("Пояснение")).to_be_visible()
                expect(page.get_by_text("Основание: п. 4.2")).to_be_visible()
            if action:
                btn(page, action).click()
                expect(page).to_have_url(re.compile(to))
                page.goto(BASE + f"/factory/vendor?org=o-{status}")
                expect(head).to_be_visible()
        btn(page, "Ещё организация").click()
        expect(page).to_have_url(re.compile("new=1"))
    with ui_page(browser, FactoryMock(STL)) as page:
        page.goto(BASE + "/factory/vendor")
        btn(page, "Стать фабрикантом").click()
        expect(page).to_have_url(re.compile("/factory/join"))
        page.goto(BASE + "/factory/vendor?org=нет")
        expect(page.get_by_text("Организация не найдена.")).to_be_visible()


def vendor_company(browser):
    """Вкладка «Компания»: правка в окне, маска реквизитов, документы (скачать, удалить, отказы), правила, только просмотр."""
    stale = {"id": "f-old", "kind": "egrul_extract", "name": "staraya.pdf", "size": 3 * 1024 * 1024, "doc_date": "2026-01-10", "uploaded_at": "2026-01-10T10:00:00Z", "uploaded_by": {"staff": True}}
    org = make_org(full=True, status="approved", requisites_pending=True, files=[stale])
    org["bank_details"].update(account="4070…0001", corr_account="3010…0000", masked=True)
    org["rules"].update(accepted_version="2026-01-01", current_accepted=False)
    mock = FactoryMock(STL, [org])
    with ui_page(browser, mock) as page:
        page.goto(BASE + "/factory/vendor?org=org-1")
        expect(page.get_by_text("Полностью реквизиты видит только владелец.")).to_be_visible()
        expect(page.get_by_text("Выписка старше 30 дней — загрузите свежую")).to_be_visible()
        expect(page.get_by_text("3.0 МБ")).to_be_visible()
        expect(page.get_by_role("link", name="example.com")).to_have_attribute("rel", "noreferrer")
        # другой ИНН в сохранённой заявке: прежние название и ОГРН не остаются; вернули ИНН — вернулись и они
        btn(page, "Изменить").first.click()
        inn = dialog(page).locator("input[maxlength='12']")
        name_f, ogrn_f = dialog(page).get_by_label(re.compile("^Полное наименование")), dialog(page).locator("input[maxlength='15']")
        old_name, old_ogrn = name_f.input_value(), ogrn_f.input_value()
        assert old_name and old_ogrn
        inn.press("End")
        inn.press("Backspace")
        expect(name_f).to_have_value("")
        expect(ogrn_f).to_have_value("")
        expect(dialog(page).get_by_label(re.compile("^Сайт"))).to_have_value("https://example.com")
        inn.press(INN[-1])
        expect(name_f).to_have_value(old_name)
        expect(ogrn_f).to_have_value(old_ogrn)
        page.keyboard.press("Escape")
        expect(dialog(page)).to_have_count(0)
        btn(page, "Изменить").first.click()
        fill(page, Город="Новый город")
        dialog(page).get_by_role("button", name="Сохранить", exact=True).click()
        expect(dialog(page)).to_have_count(0)
        expect(page.get_by_role("main").get_by_text("Новый город, Тестовая область")).to_be_visible()
        btn(page, "Изменить").first.click()
        mock.force[("PATCH", "org-1")] = (409, {"code": "org_locked"})
        dialog(page).get_by_role("button", name="Сохранить", exact=True).click()
        expect(dialog(page).get_by_text("изменения недоступны")).to_be_visible()
        page.keyboard.press("Escape")
        expect(dialog(page)).to_have_count(0)
        btn(page, "Изменить").nth(1).click()
        expect(dialog(page).get_by_text("Сохранены реквизиты со счётом 4070…0001")).to_be_visible()
        expect(page.get_by_role("textbox", name="Расчётный счёт *")).to_have_value("")  # маска не подставляется в поле
        fill(page, Расчётный_счёт=ACC, Корреспондентский_счёт=CORR)
        btn(page, "Сохранить реквизиты").click()
        expect(page.get_by_text(ACC)).to_be_visible()

        # Документы
        with page.expect_download() as d:
            btn(page, "Скачать").click()
        assert d.value.suggested_filename == "staraya.pdf", ("имя скачанного файла", d.value.suggested_filename)
        mock.force[("GET", "/files/f-old")] = (500, {})
        btn(page, "Скачать").click()
        expect(page.get_by_role("alert")).to_have_text("Не удалось скачать файл.")
        mock.force[("DELETE", "/files/f-old")] = (409, {"code": "file_in_use"})
        btn(page, "Удалить").click()
        expect(page.get_by_role("alert")).to_contain_text("удалить его нельзя")
        btn(page, "Удалить").click()
        expect(page.get_by_text("staraya.pdf")).to_have_count(0)
        pick(page, page.get_by_label("Вид документа"), "charter")
        expect(page.get_by_label("Дата выписки")).to_have_count(0)
        mock.force[("POST", "/files")] = (422, {"code": "invalid_file"})
        page.locator("input[type=file]").set_input_files(PDF)
        expect(page.get_by_role("alert")).to_have_text("Подходят только PDF, PNG и JPG.")
        page.locator("input[type=file]").set_input_files(PDF)
        expect(page.get_by_text("Устав · 2 КБ")).to_be_visible()
        page.evaluate("""() => { const i = document.querySelector('input[type=file]'), d = new DataTransfer();
          const f = new File(['x'], 'big.pdf'); Object.defineProperty(f, 'size', { value: 26 * 1024 * 1024 }); d.items.add(f);
          Object.defineProperty(i, 'files', { value: [f], configurable: true }); i.dispatchEvent(new Event('change', { bubbles: true })); }""")
        expect(page.get_by_role("alert")).to_have_text("Файл больше 25 МБ.")
        page.get_by_role("link", name="Принять правила").click()
        expect(page).to_have_url(re.compile("/factory/vendor"))  # проверенной организации мастер заявки закрыт
    view = make_org(full=True, status="approved", role="technologist", available_actions=[], bank_details=None)
    with ui_page(browser, FactoryMock(STL, [view], caps={"org-1": [copy.deepcopy(CAP)]})) as page:
        page.goto(BASE + "/factory/vendor?org=org-1")
        expect(page.get_by_text("Реквизиты не заполнены.")).to_be_visible()
        for name in ("Изменить", "Удалить", "Загрузить файл"):
            expect(btn(page, name)).to_have_count(0)
        page.get_by_role("tab", name="Паспорт").click()
        expect(page.get_by_text("Проверено платформой")).to_be_visible()
        expect(btn(page, "Добавить")).to_have_count(0)


def members(browser):
    """Сотрудники: роль, удаление с подтверждением, приглашение, отзыв, копирование ссылки, выход из организации."""
    org = make_org(full=True, status="approved")
    org["members"].append(dict(OTHER))
    mock = FactoryMock(STL, [org])
    with ui_page(browser, mock) as page:
        page.goto(BASE + "/factory/vendor?org=org-1")
        page.get_by_role("tab", name="Сотрудники").click()
        expect(page.get_by_role("tab", name="Сотрудники")).to_have_attribute("aria-selected", "true")
        pick(page, page.get_by_label("Роль Технолог Тестовый"), "manager", focus=False)
        assert calls(mock, "PATCH", ".*/members/u-2") == [{"role": "manager"}], ("роль сотрудника: тело запроса", calls(mock, "PATCH", ".*/members/u-2"))
        send = btn(page, "Пригласить")
        expect(send).to_be_disabled()
        page.get_by_label("Почта", exact=True).fill("криво")
        send.click()
        expect(page.get_by_text("Проверьте почту.")).to_be_visible()
        page.get_by_label("Почта", exact=True).fill("new@example.com")
        mock.force[("POST", "/invites")] = (409, {"code": "invite_exists"})
        send.click()
        expect(page.get_by_text("Активное приглашение на эту почту уже есть.")).to_be_visible()
        pick(page, page.get_by_label("Роль", exact=True), "technologist")
        send.click()
        expect(page.get_by_text("Приглашение создано.")).to_be_visible()
        assert calls(mock, "POST", ".*/invites")[-1] == {"email": "new@example.com", "role": "technologist"}, ("приглашение: тело запроса", calls(mock, "POST", ".*/invites"))
        btn(page, "Копировать").click()
        expect(btn(page, "Скопировано")).to_be_visible()
        assert page.evaluate("navigator.clipboard.readText()") == BASE + "/factory/vendor/invite?token=fi_test", "в буфере не ссылка приглашения"
        btn(page, "Отозвать").click()
        expect(page.get_by_text("Ждут ответа")).to_have_count(0)
        btn(page, "Удалить из организации").click()
        btn(page, "Отмена").click()
        assert not calls(mock, "DELETE", ".*/members/.*"), ("сотрудник удалён без подтверждения", calls(mock, "DELETE", ".*/members/.*"))
        btn(page, "Удалить из организации").click()
        mock.force[("DELETE", "/members/u-2")] = (409, {"code": "last_owner"})
        btn(page, "Удалить").click()
        expect(page.get_by_text("должен остаться хотя бы один владелец")).to_be_visible()
        btn(page, "Удалить").click()
        expect(page.get_by_text("tech@example.com")).to_have_count(0)
    org = make_org(full=True, status="approved", role="manager", available_actions=["leave"])
    with ui_page(browser, FactoryMock(STL, [org])) as page:
        page.goto(BASE + "/factory/vendor?org=org-1&tab=members")
        expect(btn(page, "Пригласить")).to_have_count(0)
        btn(page, "Выйти из организации").click()
        btn(page, "Выйти").click()
        expect(page).to_have_url(re.compile(r"/factory$"))


def passport_classes(browser):
    """Новая строка каждого класса А–Ж: свои поля и точные параметры в запросе."""
    catalog = copy.deepcopy(CATALOG)
    next(p for p in catalog["processes"] if p["code"] == "ded")["enabled"] = True
    CATALOG["processes"], saved = catalog["processes"], CATALOG["processes"]
    org = make_org(full=True)
    org["files"].append({"id": "f-c", "kind": "certificate", "name": "sertifikat.pdf", "size": 100, "doc_date": None, "uploaded_at": "2026-12-01T10:00:00Z"})
    mock = FactoryMock(STL, [org])

    def a(d):
        d.get_by_label("Модель установки").fill("EP-M250")
        for axis in "XYZ":
            d.get_by_label(f"Рабочая зона установки, мм: {axis}").fill("250")
        d.get_by_role("button", name="Ещё установка").click()
        d.get_by_label("Модель установки").nth(1).fill("лишняя")
        d.get_by_role("button", name="Убрать установку").nth(1).click()
        d.get_by_label("Минимальная стенка, мм").fill("0.4")
        d.get_by_label("Толщина слоя, мкм").fill("30")
        d.get_by_label("Отжиг для снятия напряжений").check()

    def b(d):
        for x in ("SLS", "FDM", "FDM", "PEEK"):  # повторное нажатие снимает выбор
            d.get_by_role("button", name=x, exact=True).click()

    def v(d):
        pick(d.page, d.get_by_label("Число осей"), "5")
        d.get_by_label("Точность, мм").fill("0.02")
        d.get_by_label("Электроэрозия").check()

    def g(d):
        d.get_by_label("Толщина листа от, мм").fill("1")
        d.get_by_label("Толщина листа до, мм").fill("20")
        d.get_by_label("Сварка").check()

    def cast(d):
        d.get_by_label("Сплавы").fill("ВТ6, АК7ч; ")
        d.get_by_label("Масса отливки до, кг").fill("12.5")
        d.get_by_label("Способ формовки").fill("в оболочку")
        d.get_by_label("Своя оснастка").check()

    def zh(d):
        d.get_by_label("Виды термообработки").fill("закалка, старение")
        for axis in "XYZ":
            d.get_by_label(f"Рабочая зона ГИП, мм: {axis}").fill("300")
        d.get_by_label("3D-сканирование").check()

    alloy = {"alloys": ["ВТ6", "АК7ч"], "casting_mass_kg": 12.5, "molding": "в оболочку", "printed_patterns": False, "tooling": True}
    box = {"x": 250, "y": 250, "z": 250}
    cases = [("Аддитивные по металлу", "slm", a, {"machines": [{"model": "EP-M250", "count": 1, "lasers": 1, "envelope_mm": box}], "powders_own_cert": False, "min_wall_mm": 0.4, "layer_um": 30, "stress_relief": True}),
             ("Аддитивные по полимерам", "sls", b, {"technologies": ["sls"], "high_temp": ["peek"]}),
             ("Механообработка ЧПУ", "cnc", v, {"axes": 5, "accuracy_mm": 0.02, "roughness_ra_um": None, "edm": True, "cmm": False}),
             ("Листовые и сварные", "laser_cut", g, {"thickness_mm": {"min": 1, "max": 20}, "bending": False, "welding": True}),
             ("Литьё и формование", "casting", cast, alloy), ("Гибридные и композиты", "ded", cast, alloy),
             ("Финишная обработка и контроль", "hip", zh, {"heat_treatment": ["закалка", "старение"], "hip_envelope_mm": {"x": 300, "y": 300, "z": 300}, "coatings": [], "ct_envelope_mm": None, "scan_3d": True})]
    try:
        with ui_page(browser, mock) as page:
            page.goto(BASE + "/factory/vendor?org=org-1&tab=passport")
            for title, code, act, params in cases:
                page.get_by_role("main").get_by_role("listitem").filter(has_text=title).get_by_role("button", name="Добавить").click()
                d = dialog(page)
                d.get_by_role("button", name="Инконель 718").click()
                for axis in "XYZ":
                    d.get_by_label(f"Наибольшая деталь (X × Y × Z), мм: {axis}").fill("200")
                d.get_by_label("Срок изготовления, рабочих дней").fill("10")
                act(d)
                d.get_by_role("button", name="Термообработка", exact=True).click()
                d.get_by_role("button", name="sertifikat.pdf").click()
                btn(page, "Сохранить строку").click()
                expect(dialog(page)).to_have_count(0)
                body = calls(mock, "POST", ".*/capabilities")[-1]
                assert body["process_code"] == code and body["params"] == params, (title, body)
                assert body["file_ids"] == ["f-c"] and body["post_processing"] == ["heat"] and body["qty_max"] is None, body
            expect(page.get_by_text("Ждёт проверки")).to_have_count(7)
    finally:
        CATALOG["processes"] = saved


def passport_edit(browser):
    """Правка: проверки ввода, ошибка 422 с путём, сохранение скрытых полей установки, выключатель, удаление."""
    mock = FactoryMock(STL, [make_org(full=True)], caps={"org-1": [copy.deepcopy(CAP)]})
    with ui_page(browser, mock) as page:
        page.goto(BASE + "/factory/vendor?org=org-1&tab=passport")
        expect(page.get_by_text("Подключим позже")).to_be_visible()  # класс Е ещё не открыт
        expect(page.get_by_text("250 × 250 × 300 мм · 20 раб. дн. · партия 1–50 шт.")).to_be_visible()
        btn(page, "Изменить").click()
        d, save = dialog(page), btn(page, "Сохранить строку")
        expect(d.get_by_text("Строка проверена платформой.")).to_be_visible()
        expect(d.locator("select").first).to_be_disabled()
        d.get_by_role("button", name="Инконель 718").click()
        save.click()
        expect(d.get_by_text("Выберите хотя бы один материал").first).to_be_visible()
        d.get_by_role("button", name="Силумин").click()
        d.get_by_label("Наибольшая деталь (X × Y × Z), мм: X").fill("0")
        save.click()
        expect(d.get_by_text("Укажите рабочую зону: три размера больше нуля").first).to_be_visible()
        d.get_by_label("Наибольшая деталь (X × Y × Z), мм: X").fill("100")
        for bad in ("0", "366", "1.5"):
            d.get_by_label("Срок изготовления, рабочих дней").fill(bad)
            save.click()
            expect(d.get_by_text("Срок — от 1 до 365 дней").first).to_be_visible()
        assert not calls(mock, "PATCH", ".*/capabilities/.*"), ("строка паспорта сохранена с ошибкой в поле", calls(mock, "PATCH", ".*/capabilities/.*"))
        d.get_by_label("Срок изготовления, рабочих дней").fill("365")
        mock.force[("PATCH", "/capabilities/cap-0")] = (422, {"code": "params_invalid", "message": "Слишком мало", "path": "params.machines[0].count"})
        save.click()
        expect(d.get_by_text("Слишком мало (Установки 1 → Количество установок)").first).to_be_visible()
        expect(d.get_by_label("Сколько")).to_have_attribute("aria-invalid", "true")
        save.click()
        expect(dialog(page)).to_have_count(0)
        body = calls(mock, "PATCH", ".*/capabilities/cap-0")[-1]
        assert "process_code" not in body and body["materials"] == ["al12"] and body["lead_time_days"] == 365, body
        assert body["params"]["machines"][0]["as_built_tolerance_mm"] == 0.1 and body["params"]["machines"][0]["id"] == "m-1", body
        expect(page.get_by_text("Ждёт проверки")).to_be_visible()
        page.get_by_role("switch").focus()
        page.keyboard.press("Space")
        expect(page.get_by_role("switch")).not_to_be_checked()
        assert calls(mock, "PATCH", ".*/capabilities/cap-0")[-1] == {"active": False}, ("выключение строки паспорта: тело запроса", calls(mock, "PATCH", ".*/capabilities/cap-0"))
        btn(page, "Удалить").click()
        btn(page, "Отмена").click()
        btn(page, "Удалить").click()
        btn(page, "Удалить").last.click()
        expect(page.get_by_text("Добавьте хотя бы одну строку")).to_be_visible()


def invite(browser):
    """Приглашение: нет токена, гость, истекло, чужая почта, отказ при принятии, принятие, «Не сейчас»."""
    def inv(match):
        return {"org": {"id": "org-1", "short_name": "ООО «Пример»"}, "role": "technologist", "email": "a@example.com", "expires_at": "2026-12-31T10:00:00Z", "email_matches": match}
    url = BASE + "/factory/vendor/invite"
    with ui_page(browser, FactoryMock(STL), user=False) as page:
        page.goto(url)
        expect(page.get_by_text("Приглашение не найдено.")).to_be_visible()
        page.goto(url + "?token=ok")
        page.get_by_role("main").get_by_role("button", name="Войти").click()
        expect(dialog(page)).to_be_visible()
    mock = FactoryMock(STL, [make_org(full=True, status="approved")], invites={"ok": inv(True), "other": inv(False)})
    with ui_page(browser, mock) as page:
        page.goto(url + "?token=old")
        expect(page.get_by_text("Приглашение истекло, отозвано или уже принято.")).to_be_visible()
        page.goto(url + "?token=other")
        expect(page.get_by_text("Войдите с нужной почтой.")).to_be_visible()
        expect(btn(page, "Принять приглашение")).to_be_disabled()
        btn(page, "Не сейчас").click()
        expect(page).to_have_url(re.compile(r"/factory$"))
        page.goto(url + "?token=ok")
        expect(page.get_by_text("Технолог", exact=True)).to_be_visible()
        mock.force[("POST", "/invites/accept")] = (409, {"code": "already_member"})
        btn(page, "Принять приглашение").click()
        expect(page.get_by_text("Этот человек уже в организации.")).to_be_visible()
        btn(page, "Принять приглашение").click()
        expect(page).to_have_url(re.compile(r"/factory/vendor\?org=org-1"))


def step_names(browser):
    """На телефоне кнопки шагов заявки должны называться, как на компьютере."""
    with ui_page(browser, FactoryMock(STL, [make_org(full=True)]), width=390) as page:
        page.goto(BASE + "/factory/join?org=org-1&step=1")
        nav = page.get_by_role("navigation", name="Шаги заявки")
        expect(nav.get_by_role("button")).to_have_count(6)
        expect(nav.get_by_role("button", name="Реквизиты")).to_be_visible()  # Д1 исправлен в #359
        page.goto(BASE + "/factory/join?org=org-1&step=3")
        field = page.locator("input[type=file]")
        expect(field).to_have_count(1)
        expect(field).to_have_accessible_name(re.compile(r"\S"))  # Д2 исправлен в #359
        expect(field).to_have_attribute("tabindex", "-1")  # и Tab его пропускает: загрузка — через видимую кнопку


def layout(browser):
    """Все экраны кабинета: телефон и компьютер, три языка, обе темы — без прокрутки вбок и безымянных кнопок."""
    for width, theme, lang in ((390, "dark", "ru"), (390, "light", "en"), (1440, "dark", "zh")):
        org = make_org(full=True, legal_name="Общество с ограниченной ответственностью «Очень длинное наименование производственной компании»", short_name="ООО «Очень длинное наименование производственной компании»")
        org["members"].append(dict(OTHER))
        mock = FactoryMock(STL, [org], caps={"org-1": [copy.deepcopy(CAP)]}, invites={"ok": {"org": {"id": "org-1", "short_name": org["short_name"]}, "role": "owner", "email": "a@example.com", "expires_at": "2026-12-31T10:00:00Z", "email_matches": True}})
        with ui_page(browser, mock, width=width, theme=theme, lang=lang) as page:
            for path in [f"/factory/join?org=org-1&step={n}" for n in range(1, 7)] + [f"/factory/vendor?org=org-1&tab={x}" for x in ("company", "members", "passport")] + ["/factory/vendor/invite?token=ok"]:
                page.goto(BASE + path)
                expect(page.get_by_role("main").locator("section, h1").first).to_be_visible()
                page.wait_for_load_state("networkidle")
                check_layout(page, (path, width, lang))
                if lang == "en":
                    text = page.get_by_role("main").inner_text()
                    left = [s for s in re.findall(r"[А-Яа-яЁё][А-Яа-яЁё ]{3,}", text) if not re.search("^ООО|Очень|Общество|Пример|Тест|Завод|Смирнов|наименование|огранич|Алексей|ул$|Банк|Правила для", s)]
                    assert not left, (path, "не переведено", left[:5])


if __name__ == "__main__":
    assert set(ALL), "пустой список производства"
    run(join_full_path, join_states, vendor_statuses, vendor_company, members, passport_classes, passport_edit, invite, step_names, layout)
