"""«Аккаунт»: пароль, список и удаление объектов, размещение в Моделплейсе, имя автора, запросы на покупку — на мок-API.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_ui_account.py            # ONLY=password — только сценарии с этим словом в названии
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from playwright.sync_api import expect  # noqa: E402
from site_mock_api import USER, SiteMock, ago  # noqa: E402
from ui_common import BASE, STL, calls, check_layout, focus_inside, known_defect, run, ui_page  # noqa: E402

# Необязательные ручки: без них экран работает как со старым сервером
OPTIONAL = (r"^/trial", r"^/capabilities", r"^/credits", r"^/plans", r"^/billing", r"^/consents", r"^/users/me/", r"^/params/glossary", r"^/conversations/[^/]+/cad/\d+/preview-mesh")
DRAFT = {
    "title": "Крыльчатка ТНА", "category": "other", "summary": "Крыльчатка насоса", "tags": ["SLM"],
    "tech_specs": {"material": "Inconel 718", "technology": "slm", "dims_mm": {"x": 80, "y": 80, "z": 32}, "mass_g": 410, "volume_cm3": 50,
                   "purpose": None, "recommended_tech": ["cnc"], "params": [{"key": "blades", "label": "Число лопаток", "value": 7, "unit": None}]},
    "model_fields_locked": ["dims_mm", "mass_g", "volume_cm3"],
}


class AccountMock(SiteMock):
    """force[(метод, хвост пути)] = (статус, detail) — отказ сервера; "drop" вместо статуса — обрыв связи."""

    def __init__(self, **kw):
        super().__init__(STL, **kw)
        self.force, self.deleted, self.empty = {}, set(), False
        self.user = dict(USER)
        self.purchases = [
            {"id": f"pr-{s}", "listing_id": "lst-3", "listing_title": f"Модель {s}", "license": "commercial" if s == "new" else "personal", "status": s,
             "units": 5 if s == "new" else None, "comment": "Нужен STEP" if s == "new" else None, "created_at": ago(days=i + 1)}
            for i, s in enumerate(("new", "contacted", "closed", "cancelled"))]

    def convs(self):
        return [] if self.empty else [c for c in super().convs() if c["id"] not in self.deleted]

    def handle(self, route):
        req = route.request
        path = re.sub(r"^https://zapusk\.io/api|\?.*$", "", req.url)
        for (method, tail), (status, detail) in self.force.items():
            if req.method == method and path.endswith(tail):
                self.log.append((req.method, path, req.post_data_json if req.post_data else {}, True))
                if status == "drop":
                    return route.abort()
                return self.ok(route, {"detail": detail}, status)
        own = self.own(req.method, path, req)
        if own is None:
            return super().handle(route)
        self.log.append((req.method, path, req.post_data_json if req.post_data else {}, True))
        return self.ok(route, own[1], own[0]) if own[1] is not None else self.ok(route, None)

    def own(self, method, path, req):
        if path == "/users/me" and method == "GET":
            return 200, self.user
        if path == "/users/me/password":
            return 204, None
        if method == "DELETE" and path.startswith("/conversations/"):
            self.deleted.add(path.rsplit("/", 1)[1])
            return 204, None
        if path == "/listings/draft":
            return 200, DRAFT
        if path.endswith("/author-name"):
            li = next(x for x in self.listings if x["id"] == path.split("/")[2])
            li["show_author_name"] = req.post_data_json["show_author_name"]
            return 200, li
        if path == "/modelplace/purchase-requests":
            return 200, {"items": self.purchases}
        if path.endswith("/cancel"):
            pr = next(x for x in self.purchases if x["id"] == path.split("/")[3])
            pr["status"] = "cancelled"
            return 200, pr
        return None


def account(browser, mock, **kw):
    return ui_page(browser, mock, allow_unmatched=OPTIONAL, **kw)


def fill_password(block, old, new, repeat=None):
    if old is not None:
        block.get_by_label("Текущий пароль").fill(old)
    block.get_by_label("Новый пароль", exact=True).fill(new)
    block.get_by_label("Повторите новый пароль").fill(new if repeat is None else repeat)
    block.get_by_role("button", name=re.compile("^(Сменить|Установить) пароль$")).click()


def password_change(browser):
    mock = AccountMock()
    with account(browser, mock) as page:
        page.goto(BASE + "/profile")
        block = page.get_by_test_id("password-block")
        block.get_by_role("button", name="Сменить пароль").click()
        alert = block.get_by_role("alert")
        # проверки до отправки
        for old, new, repeat, text in [("", "new-secret-1", None, "Введите текущий пароль."), ("old-secret", "short", None, "Пароль — не короче 8 символов."),
                                       ("old-secret", "old-secret", None, "Новый пароль совпадает с текущим."), ("old-secret", "new-secret-1", "new-secret-2", "Пароли не совпадают.")]:
            fill_password(block, old, new, repeat)
            expect(alert).to_have_text(text)
            expect(block.locator("[aria-invalid=true]")).to_have_count(1)
        assert not calls(mock, "POST", "/users/me/password"), "неверные данные ушли на сервер"
        # ответы сервера
        for status, detail, text in [
            (400, {"code": "invalid_password"}, "Текущий пароль неверен."),
            (400, {"code": "weak_password", "reason": "common"}, "Этот пароль есть в списках утёкших паролей"),
            (400, {"code": "weak_password", "reason": "trivial"}, "Пароль слишком простой"),
            (422, {"code": "weak_password", "reason": "length"}, "Пароль — не короче 8 символов."),
            (429, {"code": "too_many_attempts", "retry_after_s": 130}, "Попробуйте через 3 мин."),
            (500, {"code": "internal"}, "Не удалось сменить пароль."),
            ("drop", None, "Нет связи с сервером."),
        ]:
            mock.force[("POST", "/users/me/password")] = (status, detail)
            fill_password(block, "old-secret", "new-secret-1")
            expect(alert).to_contain_text(text)
        mock.force.clear()
        block.get_by_role("button", name="Показать пароль").click()
        expect(block.get_by_label("Новый пароль", exact=True)).to_have_attribute("type", "text")
        block.get_by_role("button", name="Скрыть пароль").click()
        expect(block.get_by_label("Новый пароль", exact=True)).to_have_attribute("type", "password")
        fill_password(block, "old-secret", "new-secret-1")
        expect(block.get_by_role("status")).to_have_text("Пароль изменён. Остальные сеансы завершены.")
        assert calls(mock, "POST", "/users/me/password")[-1] == {"old_password": "old-secret", "new_password": "new-secret-1"}, ("смена пароля: тело запроса", calls(mock, "POST", "/users/me/password"))
        # отмена стирает введённое
        block.get_by_role("button", name="Сменить пароль").click()
        block.get_by_label("Текущий пароль").fill("typed")
        block.get_by_role("button", name="Отмена").click()
        block.get_by_role("button", name="Сменить пароль").click()
        expect(block.get_by_label("Текущий пароль")).to_have_value("")


def password_first(browser):
    mock = AccountMock()
    mock.user["has_password"] = False
    with account(browser, mock, user=mock.user, width=390) as page:
        page.goto(BASE + "/profile")
        block = page.get_by_test_id("password-block")
        expect(block).to_contain_text("ещё нет пароля")
        block.get_by_role("button", name="Установить пароль").click()
        expect(block.get_by_label("Текущий пароль")).to_have_count(0)
        mock.user["has_password"] = True
        fill_password(block, None, "new-secret-1")
        expect(block.get_by_role("status")).to_have_text("Пароль установлен. Остальные сеансы завершены.")
        assert calls(mock, "POST", "/users/me/password") == [{"new_password": "new-secret-1"}], ("установка пароля: тело запроса", calls(mock, "POST", "/users/me/password"))
        expect(block.get_by_role("button", name="Сменить пароль")).to_be_visible()


def profile_guest(browser):
    with account(browser, AccountMock(), user=False, width=390) as page:
        page.goto(BASE + "/profile")
        expect(page.get_by_role("dialog")).to_be_visible()
        page.keyboard.press("Escape")
        guest = page.get_by_test_id("profile-guest")
        expect(guest).to_be_visible()
        check_layout(page, "профиль гостя 390")
        for name in ("Войти", "Зарегистрироваться"):
            guest.get_by_role("button", name=name).click()
            expect(page.get_by_role("dialog")).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.get_by_role("dialog")).to_have_count(0)


def objects_empty_and_error(browser):
    mock = AccountMock(listings=[])
    mock.force[("GET", "/conversations")] = (500, {"code": "internal"})
    with account(browser, mock) as page:
        page.goto(BASE + "/profile")
        alert = page.get_by_role("alert").filter(has_text="Не удалось загрузить объекты.")
        expect(alert).to_be_visible()
        mock.force.clear()
        mock.empty = True
        alert.get_by_role("button", name="Повторить").click()
        expect(page.get_by_text("У вас пока нет объектов.")).to_be_visible()
        page.locator("p:has-text('У вас пока нет объектов.') + button").click()
        expect(page).to_have_url(re.compile("/lab"))


def object_delete(browser):
    mock = AccountMock()
    with account(browser, mock) as page:
        page.goto(BASE + "/profile")
        trash = page.get_by_role("button", name="Удалить объект «Крыльчатка ТНА»")
        dialog = page.get_by_role("alertdialog", name="Удалить объект?")
        trash.click()
        expect(dialog).to_contain_text("«Крыльчатка ТНА» будет удалён безвозвратно")
        dialog.get_by_role("button", name="Отмена").click()
        expect(dialog).to_have_count(0)
        assert not calls(mock, "DELETE", ".*"), ("объект удалён без подтверждения", calls(mock, "DELETE", ".*"))
        mock.force[("DELETE", "/conversations/c-new")] = (500, {"code": "internal"})
        trash.click()
        dialog.get_by_role("button", name="Удалить").click()
        expect(dialog.get_by_role("alert")).to_contain_text("Не удалось удалить объект.")
        mock.force.clear()
        dialog.get_by_role("button", name="Удалить").click()
        expect(dialog).to_have_count(0)
        expect(trash).to_have_count(0)


def object_delete_keyboard(browser):
    with account(browser, AccountMock()) as page:
        page.goto(BASE + "/profile")
        page.get_by_role("button", name="Удалить объект «Крыльчатка ТНА»").click()
        dialog = page.get_by_role("alertdialog")
        expect(dialog).to_be_visible()
        with known_defect("Д3", "фокус не переходит в окно удаления", "фокус вне окна"):
            focus_inside(page, dialog)
        with known_defect("Д4", "Escape не закрывает окно удаления", "expected to have count '0'"):
            page.keyboard.press("Escape")
            expect(dialog).to_have_count(0, timeout=1500)


def publish(browser):
    mock = AccountMock()
    with account(browser, mock) as page:
        page.goto(BASE + "/profile")
        page.get_by_role("button", name="Разместить «Крыльчатка ТНА» в Моделплейсе").click()
        form = page.get_by_role("dialog")
        title = form.get_by_label("Название в каталоге")
        expect(title).to_have_value("Крыльчатка ТНА")
        expect(form.get_by_label("Габарит X, мм")).to_have_attribute("readonly", "")  # поле из модели
        send = form.get_by_role("button", name="Отправить на проверку")
        alert = form.get_by_role("alert")
        # проверки до отправки
        title.fill("ab")
        send.click()
        expect(alert).to_have_text("Название — от 3 до 120 символов.")
        title.fill("Крыльчатка ТНА, 7 лопаток")
        price = form.get_by_label("Цена лицензии, ₽")
        price.fill("дорого")
        send.click()
        expect(alert).to_have_text("Цена — число от 0. 0 — бесплатно.")
        price.fill("1 500")
        summary = form.locator("#publish-summary")
        summary.fill("я" * 201)
        send.click()
        expect(alert).to_have_text("Краткое описание — не длиннее 200 символов.")
        summary.fill("Крыльчатка насоса")
        form.get_by_label("Не больше, шт.").last.fill("3")
        assert not calls(mock, "POST", "/listings"), "форма с ошибкой ушла на сервер"
        # заполнение
        form.locator("#publish-desc").fill("Для стендовых испытаний")
        form.locator("#publish-tags").fill("SLM, насос, SLM")
        expect(form.get_by_role("list", name="Теги").get_by_role("listitem")).to_have_text(["#SLM", "#насос"])
        form.get_by_role("button", name="Добавить параметр").click()
        for label, value in (("Параметр", "Обороты"), ("Значение", "30000"), ("Единица", "об/мин")):
            form.get_by_label(label, exact=True).last.fill(value)
        form.get_by_role("switch", name="Можно изменять модель").focus()
        page.keyboard.press("Space")
        form.get_by_test_id("publish-show-name").get_by_role("checkbox").check()
        # ответы сервера
        for status, detail, text in [
            (409, {"code": "listing_exists"}, "уже подана заявка"), (409, {"code": "model_not_ready"}, "ещё нет модели STL"),
            (404, {"code": "version_not_found"}, "не найдены"), (422, {"code": "invalid_description"}, "не длиннее 5000"),
            (422, {"code": "invalid_license"}, "Проверьте лицензию"), (409, {"code": "legal_version_outdated"}, "Текст согласия обновился"),
            (403, {"code": "account_blocked"}, "Аккаунт заблокирован"), (500, {"code": "internal"}, "Не удалось отправить заявку"), ("drop", None, "Нет связи"),
        ]:
            mock.force[("POST", "/listings")] = (status, detail)
            send.click()
            expect(alert).to_contain_text(text)
        mock.force.clear()
        send.click()
        expect(page.get_by_role("status").filter(has_text="отправлена на проверку")).to_be_visible()
        body = calls(mock, "POST", "/listings")[-1]
        assert body["price_rub"] == 1500 and body["tags"] == ["SLM", "насос"] and body["show_author_name"] is True, body
        assert body["distribution"]["max_units"] == 3 and body["distribution"]["resale_forbidden"] is True, body["distribution"]
        assert [p["label"] for p in body["tech_specs"]["params"]] == ["Число лопаток", "Обороты"], body["tech_specs"]
        assert body["author_name_consent_version"], "нет версии согласия на показ имени"


def publish_needs_step(browser):
    mock = AccountMock()
    mock.force[("GET", "/listings/draft")] = (409, {"code": "step_required"})
    with account(browser, mock, width=390, theme="dark") as page:
        page.goto(BASE + "/profile")
        page.get_by_role("button", name="Разместить «Крыльчатка ТНА» в Моделплейсе").click()
        form = page.get_by_role("dialog")
        expect(form).to_contain_text("Для этой версии нет STEP")
        expect(form.get_by_role("button", name="Отправить на проверку")).to_be_disabled()
        check_layout(page, "размещение без STEP 390")
        form.get_by_role("button", name="Закрыть").click()
        expect(form).to_have_count(0)


def listing_edit_withdraw_author(browser):
    mock = AccountMock()
    with account(browser, mock) as page:
        page.goto(BASE + "/profile#listing-lst-1")
        # замечания модератора видны у полей, правка уходит PUT
        page.get_by_role("button", name="Исправить и отправить «Камера сгорания ЖРД 2 кН»").click()
        form = page.get_by_role("dialog")
        expect(form).to_contain_text("Добавьте материал, давление и компоненты топлива.")
        expect(form.get_by_test_id("publish-show-name-note")).to_be_visible()
        form.locator("#publish-desc").fill("Inconel 718, 3 МПа, кислород и метан")
        form.get_by_role("button", name="Отправить на проверку").click()
        expect(page.get_by_role("status").filter(has_text="Исправленная заявка")).to_be_visible()
        assert "show_author_name" not in calls(mock, "PUT", "/listings/lst-1")[0], ("имя автора отправлено, хотя его не меняли", calls(mock, "PUT", "/listings/lst-1"))
        # отзыв: отказ, новая заявка, правка опубликованной
        withdraw = page.get_by_role("button", name="Отозвать «Сопло Лаваля 1:8» с проверки")
        mock.force[("POST", "/withdraw")] = (409, {"code": "invalid_status"})
        withdraw.click()
        expect(page.get_by_role("alert").filter(has_text="Статус заявки изменился")).to_be_visible()
        mock.force.clear()
        withdraw.click()
        expect(page.get_by_role("status").filter(has_text="Заявка на размещение «Сопло Лаваля 1:8» отозвана.")).to_be_visible()
        page.get_by_role("button", name="Отозвать правку «Коллектор форсунок»").click()
        expect(page.get_by_role("status").filter(has_text="В каталоге остаётся опубликованная версия.")).to_be_visible()
        # имя автора
        card = page.locator("#listing-lst-3")
        toggle = card.get_by_role("switch")
        for status, detail, text in [(409, {"code": "legal_version_outdated"}, "Текст согласия обновился"), (404, {}, "не подключена на сервере"), (500, {}, "Не удалось сохранить")]:
            mock.force[("PUT", "/author-name")] = (status, detail)
            toggle.focus()
            page.keyboard.press("Space")
            expect(card.get_by_role("alert")).to_contain_text(text)
            expect(toggle).not_to_be_checked()
            expect(toggle).to_be_enabled()
        mock.force.clear()
        toggle.focus()
        page.keyboard.press("Space")
        expect(card).to_contain_text("видно всем посетителям Моделплейса")
        expect(toggle).to_be_enabled()
        toggle.focus()
        page.keyboard.press("Space")
        expect(card).to_contain_text("Сейчас в карточке — «Автор скрыт».")
        bodies = calls(mock, "PUT", "/listings/lst-3/author-name")
        assert bodies[-2]["author_name_consent_version"] and bodies[-1] == {"show_author_name": False}, bodies[-2:]


def purchases(browser):
    mock = AccountMock()
    with account(browser, mock) as page:
        page.goto(BASE + "/account/purchases")
        items = page.locator("main li")
        expect(items).to_have_count(4)
        for i, label in enumerate(("Отправлен автору", "Автор ответил", "Закрыт", "Отменён")):
            expect(items.nth(i)).to_contain_text(label)
        expect(items.first).to_contain_text("5 шт.")
        expect(items.first).to_contain_text("Нужен STEP")
        expect(items.first.get_by_role("link")).to_have_attribute("href", "/modelplace/lst-3")
        page.get_by_role("button", name="Отменить запрос").click()
        expect(items.first).to_contain_text("Отменён")
        expect(page.get_by_role("button", name="Отменить запрос")).to_have_count(0)
        assert len(calls(mock, "POST", "/modelplace/purchase-requests/pr-new/cancel")) == 1, ("отмена запроса отправлена не один раз", calls(mock, "POST", "/modelplace/purchase-requests/pr-new/cancel"))


def purchases_states(browser):
    mock = AccountMock()
    mock.force[("GET", "/modelplace/purchase-requests")] = (500, {"code": "internal"})
    mock.purchases = []
    with account(browser, mock, width=390) as page:
        page.goto(BASE + "/account/purchases")
        page.get_by_role("alert").get_by_role("button", name="Повторить").wait_for()
        mock.force.clear()
        page.get_by_role("alert").get_by_role("button", name="Повторить").click()
        expect(page.get_by_text("Запросов пока нет")).to_be_visible()
        expect(page.locator("main").get_by_role("link", name="Открыть Моделплейс")).to_have_attribute("href", "/modelplace")
    with account(browser, AccountMock(), user=False) as page:
        page.goto(BASE + "/account/purchases")
        page.locator("main").get_by_role("button", name="Войти").click()
        expect(page.get_by_role("dialog")).to_be_visible()


def purchase_cancel_error(browser):
    mock = AccountMock()
    mock.force[("POST", "/pr-new/cancel")] = (500, {"code": "internal"})
    with account(browser, mock) as page:
        page.goto(BASE + "/account/purchases")
        page.get_by_role("button", name="Отменить запрос").click()
        with known_defect("Д5", "отказ сервера при отмене запроса не показывается", "expected to be visible"):
            expect(page.locator("main").get_by_role("alert")).to_be_visible(timeout=1500)


def layout(browser):
    for lang, theme, width in (("ru", "light", 390), ("en", "dark", 390), ("zh", "light", 1440)):
        with account(browser, AccountMock(), width=width, theme=theme, lang=lang) as page:
            for path in ("/profile", "/account/purchases", "/account/settings"):
                page.goto(BASE + path)
                expect(page.locator("h1").first).to_be_attached()
                page.wait_for_load_state("networkidle")
                check_layout(page, f"{path} {lang} {theme} {width}")


if __name__ == "__main__":
    run(password_change, password_first, profile_guest, objects_empty_and_error, object_delete, object_delete_keyboard, publish, publish_needs_step,
        listing_edit_withdraw_author, purchases, purchases_states, purchase_cancel_error, layout)
