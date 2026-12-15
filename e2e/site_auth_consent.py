"""Согласия в окне регистрации: отметки активны и обязательны (LEGAL_CONSENT_REQUIRED=true).

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_auth_consent.py [OUT_DIR]

Контракт — POST /auth/register {email, password, name?, legal_acceptance: {terms_version, pdn_consent_version}};
бэкенд feature/legal-acceptance (kb_collector_dev): без согласий 422 {detail: {code: legal_acceptance_required}};
сервер, который поле не знает и отклоняет (FastAPI 422 со списком, loc содержит legal_acceptance), — понятный текст.
Сценарии:
  1. 1440 светлая: окно регистрации, отметки активны и сняты; без обеих — ошибка про соглашение, POST не уходит,
     aria-invalid у обеих; с одной — ошибка про ПДн; клик по подписи переключает отметку, ссылка на документ —
     открывает документ в новой вкладке и отметку не трогает; клавиатура: Tab до отметки и пробел;
     с обеими — POST с legal_acceptance, вход выполнен; ответы сервера 422 — понятный текст.
  2. 390 тёмная (телефон): окно без горизонтальной прокрутки, тап по подписи, ошибка без галочек.
  3. en (светлая) и zh (тёмная): подписи и ошибка переведены, в legal_acceptance.lang — язык интерфейса.
Скриншоты: consent_1440_light_dialog/error, consent_390_dark_dialog/error, consent_en_light_error, consent_zh_dark_error.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_auth_guard import GuardMock, context  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
EMAIL = "new.user@rocketlab.ru"
PASSWORD = "Rocket-2026!"
LEGAL = {"terms_version": "1", "pdn_consent_version": "1", "lang": "ru"}  # lang — язык интерфейса (дополнение юриста)

TEXT = {
    "ru": {"terms": "Принимаю условия", "pdn": "Даю согласие на обработку персональных данных",
           "no_terms": "Чтобы зарегистрироваться, примите условия Пользовательского соглашения",
           "no_pdn": "Чтобы зарегистрироваться, дайте согласие на обработку персональных данных.",
           "required": "Чтобы зарегистрироваться, отметьте обе галочки",
           "unknown": "Сервер пока не принимает отметки согласий", "submit": "Зарегистрироваться", "link": "Пользовательского соглашения"},
    "en": {"terms": "I accept the", "pdn": "I give my", "no_terms": "To sign up, accept the User Agreement", "submit": "Sign up"},
    "zh": {"terms": "我接受", "pdn": "我依据", "no_terms": "注册前，请接受《用户协议》", "submit": "注册"},
}


class ConsentMock(GuardMock):
    def __init__(self):
        super().__init__()
        self.registers = []  # тела POST /auth/register
        self.reply = "ok"    # ok | required | unknown

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        if path == "/auth/register" and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.registers.append(body)
            if self.reply == "required":
                return self.err(route, 422, "legal_acceptance_required", "Нужно принять пользовательское соглашение и согласие на обработку персональных данных")
            if self.reply == "unknown":
                return route.fulfill(status=422, content_type="application/json", body=json.dumps({"detail": [
                    {"type": "extra_forbidden", "loc": ["body", "legal_acceptance"], "msg": "Extra inputs are not permitted", "input": LEGAL}]}))
            return route.fulfill(status=201, content_type="application/json", body=json.dumps(
                {"token": "site-token", "expires_at": "2030-01-01T00:00:00Z", "user": {**self.user, "email": body["email"]}, "claimed_conversations": 0}, ensure_ascii=False))
        return super().handle(route)


def open_register(page, mobile):
    page.goto(BASE + "/profile")
    expect(page.get_by_test_id("profile-guest")).to_be_visible(timeout=15000)
    dlg = page.get_by_role("dialog")
    expect(dlg.locator("#auth-email")).to_be_visible(timeout=10000)
    if not dlg.locator("#auth-name").count():
        dlg.locator("form").get_by_role("button", name=re.compile("Зарегистрироваться|Sign up|注册")).last.click()
    expect(dlg.locator("#auth-name")).to_be_visible()
    return dlg


def boxes(dlg):
    return dlg.get_by_test_id("consent-terms").locator("input[type=checkbox]"), dlg.get_by_test_id("consent-pdn").locator("input[type=checkbox]")


def fill(dlg):
    dlg.locator("#auth-email").fill(EMAIL)
    dlg.locator("#auth-password").fill(PASSWORD)


def submit(dlg):
    # без обеих отметок кнопка aria-disabled (выглядит неактивной), но нажатие показывает, чего не хватает
    dlg.locator("button[type=submit]").click(force=True)


def no_hscroll(page, tag):
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1] + 1, f"{tag}: горизонтальная прокрутка {w}"
    dlg_box = page.get_by_role("dialog").bounding_box()
    assert dlg_box["x"] >= -1 and dlg_box["x"] + dlg_box["width"] <= w[1] + 1, f"{tag}: окно шире экрана {dlg_box}"


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", name)


def run_desktop(p):
    browser, page, mobile, errors = context(p, "light", 1440)
    mock = ConsentMock()
    mock.install(page)
    dlg = open_register(page, mobile)
    terms, pdn = boxes(dlg)
    for b in (terms, pdn):
        expect(b).to_be_enabled()
        expect(b).not_to_be_checked()
    expect(dlg.get_by_test_id("consent-terms")).to_contain_text(TEXT["ru"]["terms"])
    expect(dlg.get_by_test_id("consent-pdn")).to_contain_text(TEXT["ru"]["pdn"])
    shot(page, "consent_1440_light_dialog")

    # без обеих: ошибка про соглашение, запрос не уходит, обе помечены
    fill(dlg)
    submit(dlg)
    alert = dlg.get_by_role("alert")
    expect(alert).to_contain_text(TEXT["ru"]["no_terms"])
    expect(terms).to_have_attribute("aria-invalid", "true")
    expect(pdn).to_have_attribute("aria-invalid", "true")
    assert not mock.registers, mock.registers
    shot(page, "consent_1440_light_error")

    # клик по тексту подписи (не по ссылке) переключает отметку
    dlg.get_by_test_id("consent-terms").get_by_text(TEXT["ru"]["terms"], exact=False).first.click(position={"x": 4, "y": 6})
    expect(terms).to_be_checked()
    expect(alert).to_have_count(0)
    expect(terms).not_to_have_attribute("aria-invalid", "true")
    submit(dlg)
    expect(alert).to_have_text(TEXT["ru"]["no_pdn"])
    assert not mock.registers, mock.registers

    # ссылки на документы внутри подписей открывают документ и отметку не переключают
    for testid, box, name, href in (("consent-terms", terms, TEXT["ru"]["link"], "/legal/terms"), ("consent-pdn", pdn, "согласие на обработку персональных данных", "/legal/consent")):
        link = dlg.get_by_test_id(testid).get_by_role("link", name=name)
        expect(link).to_have_attribute("href", href)
        before = box.is_checked()
        with page.context.expect_page() as popup:
            link.click()
        popup.value.close()
        page.bring_to_front()
        assert box.is_checked() == before, f"{testid}: ссылка переключила отметку"
    for testid in ("consent-terms", "consent-pdn"):
        for link in dlg.get_by_test_id(testid).get_by_role("link").all():
            assert link.get_attribute("target") == "_blank", link.get_attribute("href")
            assert "noopener" in (link.get_attribute("rel") or ""), link.get_attribute("href")
    expect(dlg.get_by_test_id("consent-terms").get_by_role("link")).to_have_count(3)
    expect(dlg.get_by_test_id("consent-pdn").get_by_role("link")).to_have_count(2)

    # клавиатура: Tab из поля пароля доходит до отметок, пробел переключает
    terms.focus()
    page.keyboard.press("Space")
    expect(terms).not_to_be_checked()
    page.keyboard.press("Space")
    expect(terms).to_be_checked()
    pdn.focus()
    expect(pdn).to_be_focused()
    page.keyboard.press("Space")
    expect(pdn).to_be_checked()
    dlg.locator("#auth-password").focus()
    for _ in range(12):
        page.keyboard.press("Tab")
        if page.evaluate("() => document.activeElement === document.querySelector('[data-testid=consent-pdn] input')"):
            break
    else:
        raise AssertionError("Tab не дошёл до отметки согласия на ПДн")

    # сервер: 422 legal_acceptance_required и 422 «неизвестное поле»
    mock.reply = "required"
    submit(dlg)
    expect(alert).to_contain_text(TEXT["ru"]["required"])
    mock.reply = "unknown"
    submit(dlg)
    expect(alert).to_contain_text(TEXT["ru"]["unknown"])

    # с обеими — legal_acceptance в теле, вход выполнен
    mock.reply = "ok"
    submit(dlg)
    expect(page.get_by_role("dialog")).to_have_count(0, timeout=10000)
    assert mock.registers and all(b.get("legal_acceptance") == LEGAL for b in mock.registers), mock.registers
    assert mock.registers[-1]["email"] == EMAIL and mock.registers[-1]["password"] == PASSWORD, mock.registers[-1]
    expect(page.get_by_test_id("profile-guest")).to_have_count(0, timeout=10000)
    assert not errors, errors
    browser.close()
    print("ok desktop")


def run_phone(p):
    browser, page, mobile, errors = context(p, "dark", 390)
    mock = ConsentMock()
    mock.install(page)
    dlg = open_register(page, mobile)
    terms, pdn = boxes(dlg)
    expect(terms).to_be_enabled()
    no_hscroll(page, "390")
    dlg.get_by_test_id("consent-pdn").scroll_into_view_if_needed()
    shot(page, "consent_390_dark_dialog")
    fill(dlg)
    submit(dlg)
    expect(dlg.get_by_role("alert")).to_contain_text(TEXT["ru"]["no_terms"])
    dlg.get_by_role("alert").scroll_into_view_if_needed()
    shot(page, "consent_390_dark_error")
    dlg.get_by_test_id("consent-pdn").get_by_text("Даю", exact=False).first.tap(position={"x": 4, "y": 6})
    expect(pdn).to_be_checked()
    dlg.get_by_test_id("consent-terms").get_by_text("Принимаю", exact=False).first.tap(position={"x": 4, "y": 6})
    expect(terms).to_be_checked()
    no_hscroll(page, "390 после ошибки")
    submit(dlg)
    expect(page.get_by_role("dialog")).to_have_count(0, timeout=10000)
    assert mock.registers[-1].get("legal_acceptance") == LEGAL, mock.registers
    assert not errors, errors
    browser.close()
    print("ok phone")


def run_lang(p, lang, theme):
    browser, page, mobile, errors = context(p, theme, 1440, lang=lang)
    mock = ConsentMock()
    mock.install(page)
    dlg = open_register(page, mobile)
    tx = TEXT[lang]
    expect(dlg.get_by_test_id("consent-terms")).to_contain_text(tx["terms"])
    expect(dlg.get_by_test_id("consent-pdn")).to_contain_text(tx["pdn"])
    expect(dlg).not_to_contain_text("Принимаю")
    fill(dlg)
    submit(dlg)
    expect(dlg.get_by_role("alert")).to_contain_text(tx["no_terms"])
    shot(page, f"consent_{lang}_{theme}_error")
    assert not mock.registers
    terms, pdn = boxes(dlg)
    terms.check()
    pdn.check()
    submit(dlg)
    expect(page.get_by_role("dialog")).to_have_count(0, timeout=10000)
    assert mock.registers[-1].get("legal_acceptance") == {**LEGAL, "lang": lang}, mock.registers
    assert not errors, errors
    browser.close()
    print("ok", lang)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_desktop(p)
        run_phone(p)
        run_lang(p, "en", "light")
        run_lang(p, "zh", "dark")
    print("OK site_auth_consent")
