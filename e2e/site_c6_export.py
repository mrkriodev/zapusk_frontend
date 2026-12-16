"""C6 / T93: «Скачать пакет с паспортом» и «Отправить на Фабрику» в карточке «Мои объекты» (бэкенд zapusk #253).

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_c6_export.py [OUT_DIR] [before|after]

Контракт — docs/contracts/c6_export_package.md (zapusk #253): GET …/cad/{v}/export-package → ZIP,
POST …/cad/{v}/factory-handoff → {export, factory_url, …}; флаг сервера — features.export_package в GET /capabilities.
Сценарии (after):
  off      — поля features.export_package нет (старый сервер): кнопки пакета нет, «Разместить заказ на производство» ведёт
             на /factory?object=…&version=… без запроса handoff;
  research — флаг включён: кнопка пакета, «Отправить на Фабрику» → 409 research_confirmation_required → окно подтверждения →
             повтор с confirm_research:true → переход по factory_url (токен из фрагмента #handoff=… сверяется и убирается до перехода —
             в адресе Фабрики его нет, и после перезагрузки тоже), на Фабрике плашка экспортного контроля
             (export_review_required) и пометка «передано с паспортом»; 1440 светлая, 390 тёмная, 1024;
  package  — «Скачать пакет с паспортом»: ZIP с именем из Content-Disposition, в запросе formats и lang; 403 plan_required,
             404 export_files_not_found, 503 export_build_failed, 404 без кода (обычная ошибка, кнопка остаётся)
             и 404 feature_disabled — понятные тексты, в последнем кнопка пропадает;
  errors   — handoff: 403 plan_required → общий экран тарифа, 409 factory_not_allowed — текст и пояснение сервера, 401 → окно входа,
             503 handoff_not_configured — «временно недоступна», пакет при этом скачивается;
             404 без кода — обычная ошибка «Объект или версия не найдены»; 404 feature_disabled — откат на старый переход;
  free     — тариф FREE (Фабрика и скачивание закрыты): ссылка на тариф вместо «Отправить на Фабрику», кнопки пакета нет;
  en, zh   — подписи кнопок, окно подтверждения и плашка на Фабрике на английском и китайском.
Режим before — только скриншоты «Моих объектов» и Фабрики с объектом (сравнение до/после).
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_trial_free as tf  # noqa: E402
from site_mock_api import USER  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/c6_export")
MODE = sys.argv[2] if len(sys.argv) > 2 else "after"
OUT.mkdir(parents=True, exist_ok=True)
tf.OUT = OUT
CONV = tf.CONV
TITLE = "Камера сгорания ЖРД 2 кН"
TOKEN = "fh1.eyJjIjoiYy1jaGFtYmVyIn0.sig"


class Mock(tf.TrialMock):
    def __init__(self, mode="pro", flag=True, handoff="research", package="ok", export=True):
        super().__init__(mode)
        self.flag = flag          # True | False | None (поля нет — старый сервер)
        self.handoff = handoff    # research | ok | auth | plan | not_allowed | unconfigured | notfound | off
        self.package = package    # ok | plan | missing | build_failed | notfound | off
        self.export = export
        self.handoffs = []
        self.packages = []

    def version(self):
        return next(c for c in self.convs() if c["id"] == CONV)["current_version"]

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        v = self.version()
        if path == "/capabilities":
            caps = json.loads(json.dumps(tf.CAPS))
            if self.flag is not None:
                caps["features"] = {**caps.get("features", {}), "export_package": self.flag}
            return self.ok(route, caps)
        if path == f"/conversations/{CONV}/cad/{v}/factory-handoff" and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.handoffs.append(body)
            if self.handoff == "off":
                return route.fulfill(status=404, content_type="application/json", body=json.dumps({"detail": {"code": "feature_disabled", "feature": "export_package"}}))
            if self.handoff == "notfound":
                return route.fulfill(status=404, content_type="application/json", body=json.dumps({"detail": "Not Found"}))
            if self.handoff == "unconfigured":
                return self.err(route, 503, "handoff_not_configured", "Передача на Фабрику не настроена")
            if self.handoff == "auth":
                return self.err(route, 401, "auth_required", "Чтобы отправить модель на Фабрику, войдите в аккаунт")
            if self.handoff == "plan":
                return route.fulfill(status=403, content_type="application/json", body=json.dumps(
                    {"detail": {"code": "plan_required", "feature": "factory", "plan_url": "/account/plan", "message": "Фабрика — на платном тарифе"}}, ensure_ascii=False))
            if self.handoff == "not_allowed":
                return route.fulfill(status=409, content_type="application/json", body=json.dumps(
                    {"detail": {"code": "factory_not_allowed", "message": "Ответственное изделие в универсальном режиме: отправка на Фабрику закрыта", "group": {"id": "lre"}}}, ensure_ascii=False))
            if self.handoff == "research" and not body.get("confirm_research"):
                return route.fulfill(status=409, content_type="application/json", body=json.dumps(
                    {"detail": {"code": "research_confirmation_required", "message": "Изделие в статусе «исследование»: подтвердите отправку",
                                "research": {"mode": "research", "message": "Класс изделия не подтверждён"}}}, ensure_ascii=False))
            export = ({"export_class_hint": "lrd", "export_review_required": True, "reasons": ["group:lre"],
                       "message": "Нужно решение экспортного контроля при отправке заказа; маршрут — только российский"}
                      if self.export else {"export_class_hint": None, "export_review_required": False, "reasons": [], "message": None})
            return self.ok(route, {
                "object": {"conversation_id": CONV, "version": v, "title": TITLE, "product_class": "lre_chamber", "research_mode": "research"},
                "research": {"mode": "research", "confirmed": bool(body.get("confirm_research")), "confirmed_at": "2026-12-16T01:00:00Z", "reason": None},
                "export": export,
                "package": {"manifest": {"schema": "zapusk.export/1"}, "manifest_sha256": "ab" * 32,
                            "href": f"/v1/conversations/{CONV}/cad/{v}/export-package?formats=step,3mf,stl&lang=ru"},
                "handoff_token": TOKEN, "expires_at": "2026-12-23T01:00:00Z",
                "factory_url": f"/factory?object={CONV}&version={v}#handoff={TOKEN}"})
        if path == f"/conversations/{CONV}/cad/{v}/export-package":
            self.packages.append(req.url)
            if self.package == "plan":
                return self.err(route, 403, "plan_required", "Скачивание — на платном тарифе")
            if self.package == "missing":
                return self.err(route, 404, "export_files_not_found", "Файлов модели нет")
            if self.package == "notfound":
                return route.fulfill(status=404, content_type="application/json", body=json.dumps({"detail": "Not Found"}))
            if self.package == "build_failed":
                return self.err(route, 503, "export_build_failed", "Не удалось собрать пакет")
            if self.package == "off":
                return route.fulfill(status=404, content_type="application/json", body=json.dumps({"detail": {"code": "feature_disabled", "feature": "export_package"}}))
            return route.fulfill(status=200, content_type="application/zip", body=b"PK\x05\x06" + b"\x00" * 18,
                                 headers={"Content-Disposition": f'attachment; filename="zapusk_v{v}_package.zip"', "X-Manifest-Sha256": "ab" * 32,
                                          "Access-Control-Expose-Headers": "Content-Disposition"})
        return super().handle(route)


def open_profile(p, theme, width, lang="ru", plan="PRO", **kw):
    browser, page, mobile, errors = tf.context(p, theme, width, user={**USER, "plan": plan}, lang=lang)
    mock = Mock("free" if plan == "FREE" else "pro", **kw)
    mock.install(page)
    page.goto(tf.BASE + "/profile", wait_until="domcontentloaded")
    card = page.locator("div.group").filter(has=page.get_by_role("button", name=f"Открыть объект «{TITLE}» в Лаборатории")).first \
        if lang == "ru" else page.locator("div.group").filter(has_text=TITLE).first
    expect(card).to_be_visible(timeout=20000)
    page.wait_for_timeout(600)
    return browser, page, mobile, errors, mock, card


def send_button(card, lang="ru"):
    name = {"ru": "Отправить на Фабрику", "en": "Send to Factory", "zh": "发送到工厂"}[lang]
    # подпись кнопки (aria-label с названием объекта в en/zh начинается иначе)
    return card.get_by_role("button").filter(has_text=name)


def package_button(card, lang="ru"):
    name = {"ru": "Скачать пакет с паспортом", "en": "Download package with passport", "zh": "下载含护照的数据包"}[lang]
    return card.get_by_role("button").filter(has_text=name)


def run_before(p, theme, width):
    browser, page, mobile, errors, mock, card = open_profile(p, theme, width, flag=None)
    card.scroll_into_view_if_needed()
    tf.shot(page, f"before-profile-{width}-{theme}.png")
    page.goto(tf.BASE + f"/factory?object={CONV}&version={mock.version()}")
    expect(page.get_by_role("region", name="Объект для заказа")).to_be_visible(timeout=15000)
    page.wait_for_timeout(600)
    tf.shot(page, f"before-factory-{width}-{theme}.png")
    assert not errors, errors
    browser.close()


def run_off(p):
    browser, page, mobile, errors, mock, card = open_profile(p, "light", 1440, flag=None)
    expect(package_button(card)).to_have_count(0)
    expect(send_button(card)).to_have_count(0)
    order = card.get_by_role("button", name=f"Разместить заказ на производство «{TITLE}»")
    expect(order).to_be_visible()
    order.click()
    expect(page).to_have_url(tf.BASE + f"/factory?object={CONV}&version={mock.version()}")
    assert mock.handoffs == [], mock.handoffs
    expect(page.get_by_test_id("export-review")).to_have_count(0)
    assert not errors, errors
    browser.close()
    print("ok off")


def run_research(p, theme, width):
    browser, page, mobile, errors, mock, card = open_profile(p, theme, width)
    v = mock.version()
    expect(package_button(card)).to_be_visible()
    send = send_button(card)
    expect(send).to_be_visible()
    expect(card.get_by_role("button", name=f"Разместить заказ на производство «{TITLE}»")).to_have_count(0)
    tf.no_overflow(page)
    card.scroll_into_view_if_needed()
    tf.shot(page, f"after-profile-{width}-{theme}.png")
    send.click()
    dialog = page.get_by_role("alertdialog", name="Отправить исследовательскую модель?")
    expect(dialog).to_be_visible(timeout=10000)
    expect(dialog).to_contain_text("Класс изделия не подтверждён")
    assert mock.handoffs[0].get("confirm_research") is False and mock.handoffs[0].get("lang") == "ru", mock.handoffs
    tf.shot(page, f"after-confirm-{width}-{theme}.png")
    # Отмена — повторного запроса нет
    dialog.get_by_role("button", name="Отмена").click()
    expect(dialog).to_have_count(0)
    assert len(mock.handoffs) == 1, mock.handoffs
    send.click()
    expect(dialog).to_be_visible(timeout=10000)
    dialog.get_by_role("button", name="Подтверждаю, отправить").click()
    # токен из фрагмента в адрес не попадает (Метрика, Вебвизор): переход сразу на адрес без #handoff=
    expect(page).to_have_url(tf.BASE + f"/factory?object={CONV}&version={v}", timeout=10000)
    assert mock.handoffs[-1].get("confirm_research") is True, mock.handoffs
    region = page.get_by_role("region", name="Объект для заказа")
    expect(region).to_be_visible(timeout=15000)
    expect(region).to_contain_text(TITLE)
    note = page.get_by_test_id("export-review")
    expect(note).to_contain_text("Потребуется решение экспортного контроля при отправке заказа")
    expect(page.get_by_test_id("handoff-done")).to_contain_text("Модель передана на Фабрику с паспортом изделия")
    tf.no_overflow(page)
    page.wait_for_timeout(500)
    tf.shot(page, f"after-factory-{width}-{theme}.png")
    # перезагрузка страницы: пометка экспортного контроля сохраняется (sessionStorage)
    page.reload()
    expect(page.get_by_test_id("export-review")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("handoff-done")).to_be_visible()
    assert "handoff" not in page.evaluate("() => location.href"), page.url
    assert not errors, errors
    browser.close()
    print("ok research", width, theme)


def run_no_export(p):
    """handoff без пометки экспортного контроля: плашки нет; прямой заход на /factory?object без handoff — тоже нет"""
    browser, page, mobile, errors, mock, card = open_profile(p, "light", 1440, handoff="ok", export=False)
    send_button(card).click()
    expect(page).to_have_url(re.compile(r"/factory\?object=c-chamber&version=\d+$"), timeout=10000)
    expect(page.get_by_test_id("handoff-done")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("export-review")).to_have_count(0)
    assert mock.handoffs[0].get("confirm_research") is False
    assert not errors, errors
    browser.close()
    print("ok no-export")


def run_package(p):
    browser, page, mobile, errors, mock, card = open_profile(p, "light", 1440)
    with page.expect_download() as dl:
        package_button(card).click()
    assert dl.value.suggested_filename == f"zapusk_v{mock.version()}_package.zip", dl.value.suggested_filename
    assert "formats=step%2C3mf%2Cstl" in mock.packages[-1] or "formats=step,3mf,stl" in mock.packages[-1], mock.packages
    assert "lang=ru" in mock.packages[-1], mock.packages
    alert = page.get_by_role("alert")
    for scenario, text in (("plan", "Скачивание недоступно на тарифе FREE"), ("missing", "У этой версии нет файлов модели для пакета."),
                           ("build_failed", "Не удалось собрать пакет. Попробуйте ещё раз.")):
        mock.package = scenario
        package_button(card).click()
        expect(alert.filter(has_text=text)).to_be_visible(timeout=10000)
    tf.shot(page, "after-package-error-1440-light.png")
    # 404 без кода — обычная ошибка, фича не считается выключенной: кнопка остаётся
    mock.package = "notfound"
    package_button(card).click()
    expect(alert.filter(has_text="Не удалось скачать пакет. Попробуйте ещё раз.")).to_be_visible(timeout=10000)
    expect(package_button(card)).to_be_visible()
    mock.package = "off"
    package_button(card).click()
    expect(alert.filter(has_text="Пакет с паспортом сейчас недоступен.")).to_be_visible(timeout=10000)
    expect(package_button(card)).to_have_count(0)
    assert not errors, errors
    browser.close()
    print("ok package")


def run_errors(p):
    browser, page, mobile, errors, mock, card = open_profile(p, "light", 1440)
    alert = page.get_by_role("alert")
    # 403 plan_required — общий экран-ограничение тарифа (T132), как у остальных платных функций
    mock.handoff = "plan"
    send_button(card).click()
    gate = page.get_by_test_id("gate-plan_required")
    expect(gate).to_contain_text("Заказ изготовления на Фабрике доступен на платном тарифе.", timeout=10000)
    expect(page).to_have_url(tf.BASE + "/profile")
    gate.locator("[data-close]").click()
    expect(gate).to_have_count(0)
    mock.handoff = "not_allowed"
    send_button(card).click()
    blocked = alert.filter(has_text="Это изделие нельзя отправить на Фабрику")
    expect(blocked).to_be_visible(timeout=10000)
    expect(blocked).to_contain_text("Ответственное изделие в универсальном режиме")
    tf.no_overflow(page)
    tf.shot(page, "after-handoff-error-1440-light.png")
    # 503 handoff_not_configured — отправка временно недоступна, пакет по-прежнему скачивается
    mock.handoff = "unconfigured"
    send_button(card).click()
    unconfigured = alert.filter(has_text="Отправка на Фабрику временно недоступна. Пакет с паспортом можно скачать.")
    expect(unconfigured).to_be_visible(timeout=10000)
    expect(page).to_have_url(tf.BASE + "/profile")
    unconfigured.evaluate("e => e.scrollIntoView({block: 'center'})")
    tf.shot(page, "after-handoff-503-1440-light.png")
    mock.package = "ok"
    with page.expect_download() as dl:
        package_button(card).click()
    assert dl.value.suggested_filename.endswith("_package.zip"), dl.value.suggested_filename
    # 404 без кода — обычная ошибка (не выключенная фича): остаёмся в «Моих объектах», кнопка на месте
    mock.handoff = "notfound"
    send_button(card).click()
    expect(alert.filter(has_text="Объект или версия модели не найдены. Обновите страницу.")).to_be_visible(timeout=10000)
    expect(page).to_have_url(tf.BASE + "/profile")
    expect(send_button(card)).to_be_visible()
    # флаг выключили между загрузкой и нажатием — 404 feature_disabled: старый переход на Фабрику
    mock.handoff = "off"
    send_button(card).click()
    expect(page).to_have_url(tf.BASE + f"/factory?object={CONV}&version={mock.version()}", timeout=10000)
    expect(page.get_by_test_id("handoff-done")).to_have_count(0)
    assert not errors, errors
    browser.close()
    # 401 auth_required — окно входа
    browser, page, mobile, errors, mock, card = open_profile(p, "light", 1440, handoff="auth")
    send_button(card).click()
    expect(page.get_by_role("dialog").filter(has_text="Войти").first).to_be_visible(timeout=10000)
    assert not errors, errors
    browser.close()
    print("ok errors")


def run_free(p):
    browser, page, mobile, errors, mock, card = open_profile(p, "light", 1440, plan="FREE")
    expect(package_button(card)).to_have_count(0)
    expect(send_button(card)).to_have_count(0)
    expect(card.locator("[data-plan-locked='factory']")).to_have_attribute("href", "/account/plan")
    assert mock.handoffs == []
    assert not errors, errors
    browser.close()
    print("ok free")


def run_lang(p, lang):
    texts = {
        "en": ("Send to Factory", "Send a research model?", "Confirm and send", "Export control clearance will be required when the order is sent"),
        "zh": ("发送到工厂", "发送研究模型？", "确认并发送", "发送订单时需要出口管制决定"),
    }[lang]
    browser, page, mobile, errors, mock, card = open_profile(p, "light", 1440, lang=lang)
    expect(package_button(card, lang)).to_be_visible()
    send_button(card, lang).click()
    dialog = page.get_by_role("alertdialog", name=texts[1])
    expect(dialog).to_be_visible(timeout=10000)
    # сообщение сервера на русском показываем только в русском интерфейсе
    expect(dialog).not_to_contain_text("Класс изделия не подтверждён")
    tf.shot(page, f"after-confirm-{lang}-1440-light.png")
    dialog.get_by_role("button", name=texts[2]).click()
    expect(page.get_by_test_id("export-review")).to_contain_text(texts[3], timeout=15000)
    tf.shot(page, f"after-factory-{lang}-1440-light.png")
    assert not errors, errors
    browser.close()
    print("ok", lang)


if __name__ == "__main__":
    with sync_playwright() as p:
        if MODE == "before":
            for theme, width in (("light", 1440), ("light", 1024), ("dark", 390)):
                run_before(p, theme, width)
        else:
            run_off(p)
            for theme, width in (("light", 1440), ("light", 1024), ("dark", 390)):
                run_research(p, theme, width)
            run_no_export(p)
            run_package(p)
            run_errors(p)
            run_free(p)
            run_lang(p, "en")
            run_lang(p, "zh")
    print("OK site_c6_export", MODE)
