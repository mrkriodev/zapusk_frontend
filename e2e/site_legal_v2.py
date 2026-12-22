"""Legal v2: документы без плашки «Проект», окно повторного принятия, согласие показывать имя автора на Моделплейсе.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_legal_v2.py [OUT_DIR]

Контракт (kb_collector_dev, feature/legal-consent-store):
  UserOut.legal_reaccept_required: bool, legal_current {terms_version, pdn_consent_version};
  POST /users/me/legal-acceptance {terms_version, pdn_consent_version, lang} → UserOut; 409 legal_version_outdated;
  legal_reaccept: ["terms_bundle"|"pdn_consent"]; 422 legal_acceptance_required / legal_version_unknown;
  серверной блокировки нет — окно держит фронт; 403 legal_reaccept_required фронт понимает на всякий случай;
  POST /listings … show_author_name: bool (по умолчанию false); Listing.show_author_name;
  PUT /listings/{id}/author-name {show_author_name, author_name_consent_version?} → Listing (без повторной проверки);
  author_name_consent_version="1" (/legal/consent-modelplace) — только при включении; PUT /listings/{id} имя не меняет;
  pdn_consent_revoked: после отзыва pdn_consent не попадает в legal_reaccept, в теле — только требуемые версии.
  AuthorOut.name_hidden=true и name=«Автор скрыт» без согласия.
Сценарии:
  1. /legal, /legal/terms, /legal/privacy, /legal/consent, /legal/consent-modelplace: плашки «Проект документа» нет (1440 светлая, 390 тёмная).
  2. Повторное принятие (legal_reaccept_required=true): окно поверх профиля, Escape и клик по фону не закрывают,
     Tab не уходит из окна, без галочек — ошибки, с обеими — POST с версиями "2" и lang, окно закрыто;
     «Выйти из аккаунта» — POST /auth/logout, токен забыт; 403 legal_reaccept_required от API — окно появляется.
  3. «Разместить в Моделплейсе»: галочка имени по умолчанию снята, в предпросмотре «Автор скрыт»; отмеченная —
     имя в предпросмотре, show_author_name=true и author_name_consent_version="1" в POST; снятая — false без версии;
     ссылка на согласие — новая вкладка, галочку не переключает; повторная подача — без галочки и без поля.
  4. «Мои объекты»: переключатель имени у опубликованной модели — PUT …/author-name true, затем false.
  5. Каталог и карточка: «Автор скрыт» у модели без согласия; en и zh.
  6. Бэкенд без новых ручек (404): в окне — «пока не подключено», выход работает; переключатель возвращается.
  2а. legal_reaccept=["terms_bundle"] (и после отзыва ПДн): только отметка условий, в теле terms_version;
     ["pdn_consent"] — только согласие на ПДн; отозвано и ничего не требуется — окна нет;
     422 legal_acceptance_required (данные устарели) — «Чтобы продолжить, отметьте согласия.» (ru/en/zh), а не
     сообщение сервера «Для регистрации…»; недостающая отметка появляется.
  7. Телефон 390 тёмная: окно повторного принятия, галочка в размещении; en/zh — окно повторного принятия.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from selectbox_pick import pick as sb_pick  # noqa: E402
from site_mock_api import USER  # noqa: E402
from site_modelplace_mock import ModelplaceMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
STL = os.environ.get("STL", "/tmp/test_chamber.stl")
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
CURRENT = {"terms_version": "2", "pdn_consent_version": "2"}
REACCEPT_TITLE = {"ru": "Документы платформы обновлены", "en": "Platform documents have been updated", "zh": "平台文件已更新"}
HIDDEN = {"ru": "Автор скрыт", "en": "Author hidden", "zh": "作者已隐藏"}


class LegalMock(ModelplaceMock):
    def __init__(self, reaccept=False, block=False, missing=False, reaccept_list=None, pdn_revoked=False, server_requires=None):
        super().__init__(stl_path=STL)
        self.reaccept_list = reaccept_list  # legal_reaccept: что просит сервер (None — поле не приходит)
        self.pdn_revoked = pdn_revoked      # pdn_consent_revoked: согласие на ПДн отозвано
        self.server_requires = server_requires  # что на самом деле требует сервер (если legal_reaccept в /users/me устарел)
        self.missing = missing  # бэкенд ещё без ручек legal-acceptance и author-name — 404
        self.reaccept = reaccept  # legal_reaccept_required в /users/me
        self.block = block        # защищённые ручки отвечают 403 legal_reaccept_required
        self.accepts = []
        self.author_puts = []
        for li in self.listings:
            li["show_author_name"] = False

    def user(self):
        u = {**USER, "legal_reaccept_required": self.reaccept, "legal_current": CURRENT, "pdn_consent_revoked": self.pdn_revoked}
        if self.reaccept_list is not None:
            u["legal_reaccept"] = self.reaccept_list
        return u

    def route_any(self, route):
        req = route.request
        url = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        if re.fullmatch(r"/modelplace/listings/[^/]+/preview\.(png|stl)", url):
            return self.err(route, 404, "no_preview")  # ассеты превью для этого теста не нужны
        if url == "/users/me" and authed and req.method == "GET":
            return self.ok(route, self.user())
        if self.missing and (url == "/users/me/legal-acceptance" or url.endswith("/author-name")):
            self.log.append((req.method, url, json.loads(req.post_data or "{}"), authed))
            return self.err(route, 404, "not_found")
        if url == "/users/me/legal-acceptance" and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.accepts.append(body)
            need = {"terms_bundle": "terms_version", "pdn_consent": "pdn_consent_version"}
            required = [need[x] for x in (self.server_requires or self.reaccept_list or need)]
            lacking = [k for k in required if k not in body]
            if lacking:
                # message — как у бэкенда: написан для регистрации, окно его показывать не должно
                return route.fulfill(status=422, content_type="application/json", body=json.dumps({"detail": {
                    "code": "legal_acceptance_required", "missing": lacking,
                    "message": "Для регистрации нужно принять пользовательское соглашение и дать согласие на обработку персональных данных"}}, ensure_ascii=False))
            if any(body[k] != CURRENT[k] for k in CURRENT if k in body):
                return route.fulfill(status=409, content_type="application/json", body=json.dumps({"detail": {"code": "legal_version_outdated", "current": CURRENT}}))
            self.reaccept = False
            self.block = False
            return self.ok(route, self.user())
        if url == "/auth/logout" and req.method == "POST":
            self.log.append(("POST", url, {}, authed))
            return route.fulfill(status=204, body="")
        if self.block and authed and url.startswith("/conversations"):
            return self.err(route, 403, "legal_reaccept_required", "Примите новые редакции документов")
        m = re.fullmatch(r"/listings/([^/]+)/author-name", url)
        if m and req.method == "PUT":
            body = json.loads(req.post_data or "{}")
            self.author_puts.append((m.group(1), body))
            li = next((x for x in self.listings if x["id"] == m.group(1)), None)
            if not li:
                return self.err(route, 404, "listing_not_found")
            li["show_author_name"] = bool(body.get("show_author_name"))
            return self.ok(route, li)
        if re.fullmatch(r"/listings/[^/]+", url) and req.method == "PUT":
            self.log.append(("PUT-BODY", url, json.loads(req.post_data or "{}"), authed))
        if url == "/listings" and req.method == "POST":
            self.log.append(("POST-BODY", url, json.loads(req.post_data or "{}"), authed))
        return super().route_any(route)


def context(browser, theme="light", width=1440, lang="ru", authed=True):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');localStorage.setItem('zapusk.cookieConsent','necessary');"
    if authed:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return ctx, page, errors


def shot(page, name):
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", name)


def no_hscroll(page, tag):
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1] + 1, f"{tag}: горизонтальная прокрутка {w}"


def run_docs(browser):
    for theme, width in (("light", 1440), ("dark", 390)):
        ctx, page, errors = context(browser, theme, width, authed=False)
        LegalMock().install(page)
        for path in ("/legal", "/legal/terms", "/legal/privacy", "/legal/consent", "/legal/consent-modelplace"):
            page.goto(BASE + path)
            expect(page.locator("main")).to_be_visible(timeout=15000)
            if path != "/legal":
                expect(page.locator(".legal-doc")).to_be_visible(timeout=15000)
            expect(page.get_by_text("Проект документа")).to_have_count(0)
            expect(page.get_by_text("Проекты документов")).to_have_count(0)
            no_hscroll(page, f"{path} {width}")
        page.goto(BASE + "/legal")
        expect(page.get_by_role("link", name="Согласие на распространение имени в Моделплейсе")).to_have_attribute("href", "/legal/consent-modelplace", timeout=15000)
        page.goto(BASE + "/legal/consent-modelplace")
        expect(page.locator(".legal-doc")).to_contain_text("РАЗРЕШЁННЫХ ДЛЯ РАСПРОСТРАНЕНИЯ", timeout=15000)
        shot(page, f"v2_legal_consent_modelplace_{width}_{theme}")
        page.goto(BASE + "/legal/terms")
        expect(page.locator(".legal-doc")).to_be_visible(timeout=15000)
        shot(page, f"v2_legal_terms_{width}_{theme}")
        assert not errors, errors
        ctx.close()
    print("ok docs")


def reaccept_dialog(page):
    dlg = page.get_by_test_id("legal-reaccept").get_by_role("dialog")
    expect(dlg).to_be_visible(timeout=15000)
    return dlg


def run_reaccept(browser):
    ctx, page, errors = context(browser)
    mock = LegalMock(reaccept=True)
    mock.install(page)
    page.goto(BASE + "/profile")
    dlg = reaccept_dialog(page)
    expect(dlg.get_by_role("heading")).to_have_text(REACCEPT_TITLE["ru"])
    terms = dlg.get_by_test_id("consent-terms").locator("input")
    pdn = dlg.get_by_test_id("consent-pdn").locator("input")
    expect(terms).not_to_be_checked()
    expect(terms).to_be_focused()
    expect(dlg.get_by_role("button", name="Закрыть")).to_have_count(0)
    shot(page, "v2_reaccept_1440_light")
    # закрыть нельзя: Escape и клик по фону
    page.keyboard.press("Escape")
    page.mouse.click(10, 10)
    expect(dlg).to_be_visible()
    # Tab не уходит из окна
    for _ in range(14):
        page.keyboard.press("Tab")
        assert page.evaluate("() => !!document.activeElement.closest('[data-testid=legal-reaccept]')"), "фокус ушёл из окна"
    page.keyboard.press("Shift+Tab")
    assert page.evaluate("() => !!document.activeElement.closest('[data-testid=legal-reaccept]')")
    # ссылки — в новой вкладке
    for link in dlg.get_by_role("link").all():
        assert link.get_attribute("target") == "_blank" and "noopener" in (link.get_attribute("rel") or ""), link.get_attribute("href")
    # без галочек
    dlg.get_by_test_id("reaccept-submit").click(force=True)
    expect(dlg.get_by_role("alert")).to_contain_text("Чтобы продолжить, примите условия Пользовательского соглашения")
    expect(terms).to_have_attribute("aria-invalid", "true")
    shot(page, "v2_reaccept_1440_light_error")
    terms.check()
    dlg.get_by_test_id("reaccept-submit").click(force=True)
    expect(dlg.get_by_role("alert")).to_have_text("Чтобы продолжить, дайте согласие на обработку персональных данных.")
    assert not mock.accepts
    pdn.check()
    dlg.get_by_test_id("reaccept-submit").click()
    expect(page.get_by_test_id("legal-reaccept")).to_have_count(0, timeout=10000)
    assert mock.accepts == [{**CURRENT, "lang": "ru"}], mock.accepts
    # после перезагрузки окна нет
    page.reload()
    expect(page.get_by_test_id("password-block")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("legal-reaccept")).to_have_count(0)
    assert not errors, errors
    ctx.close()

    # «Выйти из аккаунта»
    ctx, page, errors = context(browser)
    mock = LegalMock(reaccept=True)
    mock.install(page)
    page.goto(BASE + "/profile")
    dlg = reaccept_dialog(page)
    dlg.get_by_test_id("reaccept-logout").click()
    expect(page.get_by_test_id("legal-reaccept")).to_have_count(0, timeout=10000)
    assert page.evaluate("() => localStorage.getItem('zapusk.authToken')") is None
    assert any(m == "POST" and pth == "/auth/logout" for (m, pth, _, _) in mock.log)
    assert not mock.accepts
    assert not errors, errors
    ctx.close()

    # 403 legal_reaccept_required от API, хотя /users/me ещё без флага
    ctx, page, errors = context(browser)
    mock = LegalMock(reaccept=False, block=True)
    mock.install(page)
    page.goto(BASE + "/profile")
    dlg = reaccept_dialog(page)
    dlg.get_by_test_id("consent-terms").locator("input").check()
    dlg.get_by_test_id("consent-pdn").locator("input").check()
    dlg.get_by_test_id("reaccept-submit").click()
    expect(page.get_by_test_id("legal-reaccept")).to_have_count(0, timeout=10000)
    expect(page.get_by_role("button", name=re.compile("Открыть объект «Кронштейн маховика»")).first).to_be_visible(timeout=15000)
    assert not errors, errors
    ctx.close()
    print("ok reaccept")


PLACE = {"ru": "Разместить «{t}» в Моделплейсе", "en": "Place “{t}” in Modelplace", "zh": "将“{t}”发布到模型市场"}


def open_publish(page, title="Кронштейн маховика", lang="ru"):
    page.goto(BASE + "/profile")
    btn = page.get_by_role("button", name=PLACE[lang].format(t=title))
    expect(btn).to_be_visible(timeout=15000)
    btn.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_test_id("publish-show-name")).to_be_visible(timeout=15000)
    return dlg


def run_publish(browser):
    ctx, page, errors = context(browser)
    mock = LegalMock()
    mock.install(page)
    dlg = open_publish(page)
    # Свой выпадающий список в модальном окне (T74, PR B): не обрезается окном, Escape закрывает только список
    category = dlg.locator("#publish-category")
    category.click()
    lb = page.locator("[data-select-list]")
    expect(lb).to_be_visible()
    expect(dlg.locator("[data-select-list]")).to_have_count(1)  # внутри окна aria-modal: фокус в списке окно не закрывает
    expect(lb).to_be_focused()
    page.wait_for_timeout(300)
    expect(dlg).to_be_visible()
    assert page.evaluate("""() => { const l = document.querySelector('[data-select-list]'); const r = l.getBoundingClientRect();
        const o = [...l.querySelectorAll('[role=option]')].filter(e => { const b = e.getBoundingClientRect(); return b.bottom <= r.bottom && b.top >= r.top; });
        return r.bottom <= innerHeight && r.top >= 0 && o.length > 0 && o.every(e => { const b = e.getBoundingClientRect();
          return l.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); }); }"""), "список в окне обрезан или перекрыт"
    page.keyboard.press("Escape")
    expect(lb).to_have_count(0)
    expect(dlg.get_by_test_id("publish-show-name")).to_be_visible()
    expect(category).to_be_focused()
    sb_pick(page, category, "bracket")
    box = dlg.get_by_test_id("publish-show-name").locator("input")
    expect(box).not_to_be_checked()
    expect(dlg.get_by_test_id("publish-show-name")).to_contain_text("Показывать моё имя как автора этой модели всем посетителям сайта — даю согласие на распространение")
    # ссылка на согласие — в новой вкладке и галочку не переключает
    link = dlg.get_by_test_id("publish-show-name").get_by_role("link", name="согласие на распространение")
    expect(link).to_have_attribute("href", "/legal/consent-modelplace")
    assert link.get_attribute("target") == "_blank" and "noopener" in (link.get_attribute("rel") or "")
    with page.context.expect_page() as tab:
        link.click()
    tab.value.close()
    expect(box).not_to_be_checked()
    expect(dlg.get_by_text(HIDDEN["ru"], exact=True)).to_have_count(1)
    dlg.get_by_test_id("publish-show-name").scroll_into_view_if_needed()
    shot(page, "v2_publish_name_off_1440_light")
    dlg.get_by_test_id("publish-show-name").get_by_text("Без согласия в карточке", exact=False).click()
    expect(box).to_be_checked()
    expect(dlg.get_by_text(USER["name"], exact=True)).to_have_count(1)
    expect(dlg.get_by_text(HIDDEN["ru"], exact=True)).to_have_count(0)
    shot(page, "v2_publish_name_on_1440_light")
    dlg.get_by_role("button", name="Отправить на проверку").click()
    expect(page.get_by_role("dialog")).to_have_count(0, timeout=10000)
    posts = [b for (m, pth, b, _) in mock.log if m == "POST-BODY" and pth == "/listings"]
    assert posts and posts[-1].get("show_author_name") is True and posts[-1].get("author_name_consent_version") == "1", posts
    assert not errors, errors
    ctx.close()

    ctx, page, errors = context(browser)
    mock = LegalMock()
    mock.install(page)
    dlg = open_publish(page)
    dlg.get_by_role("button", name="Отправить на проверку").click()
    expect(page.get_by_role("dialog")).to_have_count(0, timeout=10000)
    posts = [b for (m, pth, b, _) in mock.log if m == "POST-BODY" and pth == "/listings"]
    assert posts and posts[-1].get("show_author_name") is False and "author_name_consent_version" not in posts[-1], posts
    assert not errors, errors
    ctx.close()

    # Повторная подача отклонённой заявки: PUT /listings/{id} показ имени не меняет — галочки нет, поле не уходит
    ctx, page, errors = context(browser)
    mock = LegalMock()
    mock.install(page)
    page.goto(BASE + "/profile")
    item = page.locator("#listing-lst-4")
    expect(item).to_be_visible(timeout=15000)
    item.get_by_role("button", name="Исправить и отправить", exact=False).first.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_test_id("publish-show-name-note")).to_contain_text("Изменить это можно переключателем в карточке модели в профиле.", timeout=15000)
    expect(dlg.get_by_test_id("publish-show-name")).to_have_count(0)
    dlg.locator("button[type=submit]").click()
    expect(page.get_by_role("dialog")).to_have_count(0, timeout=10000)
    puts = [b for (m, pth, b, _) in mock.log if m == "PUT-BODY" and pth == "/listings/lst-4"]
    assert puts and "show_author_name" not in puts[-1] and "author_name_consent_version" not in puts[-1], puts
    assert not errors, errors
    ctx.close()
    print("ok publish")


def run_toggle(browser):
    ctx, page, errors = context(browser)
    mock = LegalMock()
    mock.install(page)
    page.goto(BASE + "/profile")
    item = page.locator("#listing-lst-3")
    expect(item).to_be_visible(timeout=15000)
    tg = item.get_by_test_id("author-name-toggle")
    sw = tg.get_by_role("switch")
    expect(sw).not_to_be_checked()
    expect(tg).to_contain_text("Сейчас в карточке — «Автор скрыт».")
    expect(tg).to_contain_text("Показывать моё имя как автора этой модели всем посетителям сайта — даю согласие на распространение")
    expect(sw).to_have_attribute("aria-label", "Показывать моё имя как автора этой модели всем посетителям сайта — даю согласие на распространение")
    link = tg.get_by_role("link", name="согласие на распространение")
    expect(link).to_have_attribute("href", "/legal/consent-modelplace")
    with page.context.expect_page() as tab:
        link.click()
    tab.value.close()
    expect(sw).not_to_be_checked()
    assert not mock.author_puts, mock.author_puts
    for rid in ("lst-1", "lst-2", "lst-5"):
        expect(page.locator(f"#listing-{rid}").get_by_test_id("author-name-toggle")).to_have_count(1)
    expect(page.locator("#listing-lst-4").get_by_test_id("author-name-toggle")).to_have_count(0)  # отклонена
    tg.locator("label > span[aria-hidden]").click()
    expect(sw).to_be_checked()
    expect(tg).to_contain_text(f"Имя «{USER['name']}» видно всем посетителям Моделплейса.")
    item.scroll_into_view_if_needed()
    shot(page, "v2_toggle_on_1440_light")
    assert mock.author_puts[-1] == ("lst-3", {"show_author_name": True, "author_name_consent_version": "1"}), mock.author_puts
    # клавиатура: пробел на переключателе отзывает
    sw.focus()
    page.keyboard.press("Space")
    expect(sw).not_to_be_checked()
    assert mock.author_puts[-1] == ("lst-3", {"show_author_name": False}), mock.author_puts
    assert not errors, errors
    ctx.close()
    print("ok toggle")


def run_catalog(browser):
    for lang, theme, width in (("ru", "light", 1440), ("en", "light", 1440), ("zh", "dark", 1440), ("ru", "dark", 390)):
        ctx, page, errors = context(browser, theme, width, lang=lang, authed=False)
        LegalMock().install(page)
        page.goto(BASE + "/modelplace")
        tile = page.locator("a[href='/modelplace/mp-bracket2']").first
        expect(tile).to_be_visible(timeout=20000)
        expect(tile).to_contain_text(HIDDEN[lang])
        if lang == "ru":
            expect(page.locator("a[href='/modelplace/mp-chamber']").first).to_contain_text("Ирина Белова")
        tile.scroll_into_view_if_needed()
        shot(page, f"v2_catalog_hidden_{lang}_{width}_{theme}")
        page.goto(BASE + "/modelplace/mp-bracket2")
        hidden = page.get_by_text(HIDDEN[lang], exact=True).first
        expect(hidden).to_be_visible(timeout=20000)
        hidden.scroll_into_view_if_needed()
        if width < 600:
            no_hscroll(page, "card 390")
        shot(page, f"v2_card_hidden_{lang}_{width}_{theme}")
        assert not errors, errors
        ctx.close()
    print("ok catalog")


def run_phone_and_langs(browser):
    ctx, page, errors = context(browser, "dark", 390)
    mock = LegalMock(reaccept=True)
    mock.install(page)
    page.goto(BASE + "/profile")
    dlg = reaccept_dialog(page)
    no_hscroll(page, "reaccept 390")
    box = dlg.bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= 391, box
    shot(page, "v2_reaccept_390_dark")
    dlg.get_by_test_id("consent-terms").get_by_text("Принимаю", exact=False).first.tap(position={"x": 4, "y": 6})
    expect(dlg.get_by_test_id("consent-terms").locator("input")).to_be_checked()
    dlg.get_by_test_id("consent-pdn").get_by_text("Даю", exact=False).first.tap(position={"x": 4, "y": 6})
    dlg.get_by_test_id("reaccept-submit").click()
    expect(page.get_by_test_id("legal-reaccept")).to_have_count(0, timeout=10000)
    dlg = open_publish(page)
    dlg.get_by_test_id("publish-show-name").scroll_into_view_if_needed()
    no_hscroll(page, "publish 390")
    shot(page, "v2_publish_name_390_dark")
    assert not errors, errors
    ctx.close()

    for lang, theme in (("en", "light"), ("zh", "dark")):
        ctx, page, errors = context(browser, theme, 1440, lang=lang)
        mock = LegalMock(reaccept=True)
        mock.install(page)
        page.goto(BASE + "/profile")
        dlg = reaccept_dialog(page)
        expect(dlg.get_by_role("heading")).to_have_text(REACCEPT_TITLE[lang])
        expect(dlg).not_to_contain_text("Принимаю")
        shot(page, f"v2_reaccept_{lang}_{theme}")
        dlg.get_by_test_id("consent-terms").locator("input").check()
        dlg.get_by_test_id("consent-pdn").locator("input").check()
        dlg.get_by_test_id("reaccept-submit").click()
        expect(page.get_by_test_id("legal-reaccept")).to_have_count(0, timeout=10000)
        assert mock.accepts[-1] == {**CURRENT, "lang": lang}, mock.accepts
        dlg = open_publish(page, lang=lang)
        expect(dlg.get_by_test_id("publish-show-name")).not_to_contain_text("Показывать")
        expect(dlg.get_by_test_id("publish-show-name").get_by_role("link")).to_have_attribute("href", "/legal/consent-modelplace")
        dlg.get_by_test_id("publish-show-name").scroll_into_view_if_needed()
        shot(page, f"v2_publish_name_{lang}_{theme}")
        assert not errors, errors
        ctx.close()
    print("ok phone and langs")


def run_partial(browser):
    """legal_reaccept=["terms_bundle"] (в т.ч. после отзыва согласия на ПДн): только отметка условий, в теле — terms_version"""
    for lst, revoked in ((["terms_bundle"], False), (["terms_bundle"], True)):
        ctx, page, errors = context(browser)
        mock = LegalMock(reaccept=True, reaccept_list=lst, pdn_revoked=revoked)
        mock.install(page)
        page.goto(BASE + "/profile")
        dlg = reaccept_dialog(page)
        expect(dlg.get_by_test_id("consent-pdn")).to_have_count(0)
        terms = dlg.get_by_test_id("consent-terms").locator("input")
        dlg.get_by_test_id("reaccept-submit").click(force=True)
        expect(dlg.get_by_role("alert")).to_contain_text("Чтобы продолжить, примите условия")
        assert not mock.accepts
        if not revoked:
            shot(page, "v2_reaccept_terms_only_1440_light")
        terms.check()
        dlg.get_by_test_id("reaccept-submit").click()
        expect(page.get_by_test_id("legal-reaccept")).to_have_count(0, timeout=10000)
        assert mock.accepts == [{"terms_version": CURRENT["terms_version"], "lang": "ru"}], mock.accepts
        assert not errors, errors
        ctx.close()

    # 422 legal_acceptance_required (legal_reaccept в /users/me устарел, сервер просит и ПДн): своё сообщение окна,
    # не «Для регистрации…» от сервера; недостающая отметка появляется, после неё — принято
    for lang, text in (("ru", "Чтобы продолжить, отметьте согласия."), ("en", "To continue, tick the consent boxes."), ("zh", "请勾选同意项后继续。")):
        ctx, page, errors = context(browser, lang=lang)
        mock = LegalMock(reaccept=True, reaccept_list=["terms_bundle"], server_requires=["terms_bundle", "pdn_consent"])
        mock.install(page)
        page.goto(BASE + "/profile")
        dlg = reaccept_dialog(page)
        expect(dlg.get_by_test_id("consent-pdn")).to_have_count(0)
        dlg.get_by_test_id("consent-terms").locator("input").check()
        dlg.get_by_test_id("reaccept-submit").click()
        expect(dlg.get_by_role("alert")).to_have_text(text)
        expect(dlg).not_to_contain_text("регистрац")
        pdn = dlg.get_by_test_id("consent-pdn").locator("input")
        expect(pdn).to_be_visible()
        expect(pdn).to_have_attribute("aria-invalid", "true")
        if lang == "ru":
            shot(page, "v2_reaccept_422_1440_light")
        pdn.check()
        dlg.get_by_test_id("reaccept-submit").click()
        expect(page.get_by_test_id("legal-reaccept")).to_have_count(0, timeout=10000)
        assert mock.accepts[-1] == {**CURRENT, "lang": lang}, mock.accepts
        assert not errors, errors
        ctx.close()

    # Только pdn_consent: отметка согласия на ПДн, без условий
    ctx, page, errors = context(browser)
    mock = LegalMock(reaccept=True, reaccept_list=["pdn_consent"])
    mock.install(page)
    page.goto(BASE + "/profile")
    dlg = reaccept_dialog(page)
    expect(dlg.get_by_test_id("consent-terms")).to_have_count(0)
    dlg.get_by_test_id("consent-pdn").locator("input").check()
    dlg.get_by_test_id("reaccept-submit").click()
    expect(page.get_by_test_id("legal-reaccept")).to_have_count(0, timeout=10000)
    assert mock.accepts == [{"pdn_consent_version": CURRENT["pdn_consent_version"], "lang": "ru"}], mock.accepts
    assert not errors, errors
    ctx.close()

    # Отозвано и сервер больше ничего не просит (legal_reaccept_required=false) — окна нет
    ctx, page, errors = context(browser)
    mock = LegalMock(reaccept=False, reaccept_list=[], pdn_revoked=True)
    mock.install(page)
    page.goto(BASE + "/profile")
    expect(page.get_by_test_id("password-block")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("legal-reaccept")).to_have_count(0)
    assert not errors, errors
    ctx.close()
    print("ok partial")


def run_not_connected(browser):
    """Бэкенд ещё без новых ручек (404): окно не тупик — понятная ошибка и выход; переключатель возвращается"""
    ctx, page, errors = context(browser)
    mock = LegalMock(reaccept=True, missing=True)
    mock.install(page)
    page.goto(BASE + "/profile")
    dlg = reaccept_dialog(page)
    dlg.get_by_test_id("consent-terms").locator("input").check()
    dlg.get_by_test_id("consent-pdn").locator("input").check()
    dlg.get_by_test_id("reaccept-submit").click()
    expect(dlg.get_by_role("alert")).to_have_text("Повторное принятие документов пока не подключено на сервере.")
    expect(dlg.get_by_test_id("reaccept-submit")).to_be_enabled()
    shot(page, "v2_reaccept_404_1440_light")
    dlg.get_by_test_id("reaccept-logout").click()
    expect(page.get_by_test_id("legal-reaccept")).to_have_count(0, timeout=10000)
    assert page.evaluate("() => localStorage.getItem('zapusk.authToken')") is None
    assert not errors, errors
    ctx.close()

    ctx, page, errors = context(browser)
    mock = LegalMock(missing=True)
    mock.install(page)
    page.goto(BASE + "/profile")
    tg = page.locator("#listing-lst-3").get_by_test_id("author-name-toggle")
    expect(tg).to_be_visible(timeout=15000)
    tg.locator("label > span[aria-hidden]").click()
    expect(tg.get_by_role("alert")).to_have_text("Настройка пока не подключена на сервере.")
    expect(tg.get_by_role("switch")).not_to_be_checked()
    assert ("PUT", "/listings/lst-3/author-name", {"show_author_name": True, "author_name_consent_version": "1"}, True) in mock.log, mock.log[-3:]
    assert not errors, errors
    ctx.close()
    print("ok not connected")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        run_docs(browser)
        run_reaccept(browser)
        run_partial(browser)
        run_publish(browser)
        run_toggle(browser)
        run_not_connected(browser)
        run_catalog(browser)
        run_phone_and_langs(browser)
        browser.close()
    print("OK site_legal_v2")
