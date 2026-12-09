"""T180: без аккаунта объекты не создаются, профиль гостя — окно входа, смена пароля в профиле.

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_auth_guard.py [OUT_DIR]

Контракт — бэкенд infra_backend_dev (T180): создающие запросы без Bearer → 401 {detail: {code: auth_required, feature}};
пробный режим гостя выключен (GET /trial: guest_trial_enabled=false); POST /users/me/password {old_password?, new_password}
→ 204 | 400 invalid_password | 400 weak_password {reason} | 429 too_many_attempts {retry_after_s}; UserOut.has_password.
Сценарии (гость):
  create  — «Новый объект» → название → «Создать»: окно «Зарегистрируйтесь или войдите», POST /conversations не уходит;
            вход → окно создания снова открыто с тем же названием, «Создать» → POST /conversations с Bearer;
  prompt  — у гостя нет открытого проекта и поля чата (T183); после входа сообщение уходит в /chat;
  idea    — «Лампочка»: идея → «Отправить»: окно входа; после входа панель открыта с той же идеей;
  profile — блока профиля в меню у гостя нет; прямой заход на /profile — окно (профиль), после входа — профиль;
  server  — у гостя нет списка проектов и кнопок удаления чатов (T183), GET /conversations не уходит;
Пароль (аккаунт): неверный текущий, слабый, несовпадение, 429, успех; has_password=false — «Установить пароль» без текущего.
Скриншоты: 1440 светлая и тёмная, 390 тёмная (и светлая); en и zh — подписи окна и блока «Пароль».
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_trial_free import CONV, TrialMock, trial  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
PRO = {**USER, "plan": "PRO", "has_password": True}
PASSWORD = "secret123"
TITLE = "Зарегистрируйтесь или войдите"
AUTH_REQUIRED = {"detail": {"code": "auth_required", "message": "Нужно войти в аккаунт", "feature": "lab"}}


class GuardMock(TrialMock):
    def __init__(self, has_password=True):
        super().__init__("pro")
        self.user = {**PRO, "has_password": has_password}
        self.passwords = []  # тела POST /users/me/password
        self.limited = False

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        if path == "/trial":
            return self.ok(route, {**trial("pro" if authed else "off"), "guest_trial_enabled": False, "dialogs_limit": 0})
        if path == "/auth/login" and req.method == "POST":
            self.log.append((req.method, path, {}, authed))
            return self.ok(route, {"token": "site-token", "expires_at": "2030-01-01T00:00:00Z", "user": self.user, "claimed_conversations": 0})
        if path == "/users/me":
            return self.ok(route, self.user) if authed else self.err(route, 401, "auth_required")
        if path == "/users/me/password" and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.passwords.append(body)
            if self.limited:
                return route.fulfill(status=429, content_type="application/json", headers={"Retry-After": "90"},
                                     body=json.dumps({"detail": {"code": "too_many_attempts", "message": "Слишком много попыток", "retry_after_s": 90}}))
            if self.user["has_password"] and body.get("old_password") != PASSWORD:
                return self.err(route, 400, "invalid_password", "Текущий пароль неверен")
            new = body.get("new_password", "")
            if new == "12345678":
                return route.fulfill(status=400, content_type="application/json", body=json.dumps({"detail": {"code": "weak_password", "reason": "trivial"}}))
            if new == "password1":
                return route.fulfill(status=400, content_type="application/json", body=json.dumps({"detail": {"code": "weak_password", "reason": "common"}}))
            self.user = {**self.user, "has_password": True}
            return route.fulfill(status=204, body="")
        # T180: создающие запросы гостя — 401 auth_required (сервер)
        if not authed and req.method in ("POST", "PUT", "PATCH", "DELETE") and not path.startswith("/auth/"):
            self.log.append((req.method, path, {}, authed))
            return route.fulfill(status=401, content_type="application/json", body=json.dumps(AUTH_REQUIRED, ensure_ascii=False))
        if path == "/conversations" and req.method == "POST":
            self.log.append((req.method, path, json.loads(req.post_data or "{}"), authed))
        return super().handle(route)

    def posts(self, path):
        return [e for e in self.log if e[0] == "POST" and e[1] == path]


def context(p, theme, width, authed=False, lang="ru", user=PRO):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
    if authed:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(user, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return browser, page, mobile, errors


def shot(page, name):
    page.mouse.move(1, 1)
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / name))


def no_overflow(page):
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1], w


def auth_dialog(page):
    return page.get_by_role("dialog").filter(has=page.locator("#auth-title"))


def expect_gate(page, profile=False):
    dlg = auth_dialog(page)
    expect(dlg.get_by_role("heading", name=TITLE)).to_be_visible(timeout=10000)
    sub = "Профиль, объекты и настройки доступны в аккаунте" if profile else "Создавать объекты можно только в аккаунте"
    expect(dlg).to_contain_text(sub)
    return dlg


def login(page):
    dlg = auth_dialog(page)
    dlg.get_by_role("button", name="Войти", exact=True).click()  # переключатель «Уже есть аккаунт? Войти»
    dlg.locator("#auth-email").fill(USER["email"])
    dlg.locator("#auth-password").fill(PASSWORD)
    dlg.get_by_role("button", name="Войти", exact=True).click()
    expect(page.locator("#auth-title")).to_have_count(0, timeout=10000)


def intent(page):
    return page.evaluate("() => JSON.parse(sessionStorage.getItem('zapusk.authIntent') || 'null')")


def run_create(p, theme, width):
    tag = f"{width}_{theme}"
    browser, page, mobile, errors = context(p, theme, width)
    mock = GuardMock()
    mock.install(page)
    page.goto(BASE + "/lab")
    if mobile:
        page.get_by_role("button", name="Открыть панель").first.click()
    page.get_by_role("button", name="Новый объект").first.click()
    page.get_by_label("Название объекта").fill("Кронштейн T180")
    page.get_by_role("button", name="Создать", exact=True).click()
    expect_gate(page)
    assert not mock.posts("/conversations"), mock.log
    assert intent(page)["kind"] == "lab_create" and intent(page)["data"] == "Кронштейн T180", intent(page)
    no_overflow(page)
    shot(page, f"guard_{tag}_create.png")
    login(page)
    box = page.get_by_label("Название объекта")
    expect(box).to_have_value("Кронштейн T180", timeout=10000)
    page.get_by_role("button", name="Создать", exact=True).click()
    expect(box).to_have_count(0, timeout=10000)
    posts = mock.posts("/conversations")
    assert posts and posts[-1][3] and posts[-1][2]["title"] == "Кронштейн T180", posts
    assert intent(page) is None
    assert not errors, errors
    browser.close()
    print("ok create", tag)


def run_prompt(p, theme, width):
    tag = f"{width}_{theme}"
    browser, page, _, errors = context(p, theme, width)
    mock = GuardMock()
    mock.install(page)
    page.goto(BASE + "/lab")
    box = page.locator("#lab-chat-input")
    # T183: у гостя нет «Недавних проектов» и открытого проекта — поля чата нет, начать можно только с «Новый объект»
    expect(page.get_by_role("button", name="Войти").first).to_be_visible(timeout=15000)
    page.wait_for_load_state("networkidle")
    expect(box).to_have_count(0)
    assert not mock.chats, mock.chats
    page.get_by_role("button", name="Войти").locator("visible=true").first.click()
    login(page)
    # После входа /lab открывает стартовую страницу, объект — только явным выбором
    expect(page.get_by_test_id("lab-start-new")).to_be_visible(timeout=15000)
    page.goto(BASE + "/lab?conversation=" + CONV)
    expect(box).to_be_enabled(timeout=15000)
    box.fill("Толщина днища 7 мм")
    box.press("Enter")
    for _ in range(50):
        if mock.chats:
            break
        page.wait_for_timeout(200)
    assert mock.chats and mock.chats[-1]["text"] == "Толщина днища 7 мм", mock.chats
    assert not errors, errors
    browser.close()
    print("ok prompt", tag)


def run_idea(p, theme, width):
    tag = f"{width}_{theme}"
    browser, page, _, errors = context(p, theme, width)
    mock = GuardMock()
    mock.install(page)
    page.goto(BASE + "/modelplace")
    page.wait_for_load_state("networkidle")  # Layout перемонтируется после загрузки каталога
    page.locator("header button:has(.lamp-bulb)").click()
    panel = page.get_by_role("dialog", name="Предложить идею")
    panel.locator("#idea-description").fill("Экспорт в STEP AP242\nНужен экспорт с PMI для передачи на производство.")
    panel.get_by_role("button", name="Отправить идею").click()
    expect_gate(page)
    assert not any(e[1].startswith("/ideas") and e[0] == "POST" for e in mock.log)
    shot(page, f"guard_{tag}_idea.png")
    login(page)
    panel = page.get_by_role("dialog", name="Предложить идею")
    expect(panel.locator("#idea-description")).to_have_value("Экспорт в STEP AP242\nНужен экспорт с PMI для передачи на производство.", timeout=10000)
    panel.get_by_role("button", name="Отправить идею").click()
    page.wait_for_timeout(800)
    assert mock.idea_posts, "идея не отправлена после входа"
    assert not errors, errors
    browser.close()
    print("ok idea", tag)


def run_profile(p, theme, width):
    tag = f"{width}_{theme}"
    browser, page, mobile, errors = context(p, theme, width)
    mock = GuardMock()
    mock.install(page)
    page.goto(BASE + "/modelplace")
    page.wait_for_load_state("networkidle")
    if mobile:
        page.get_by_role("button", name="Открыть панель").first.click()
        page.wait_for_timeout(500)
    # Блока профиля в меню у гостя нет (вход — в шапке), см. site_guest_sidebar.py
    # 08.12: в разделах ссылок внизу меню нет (они в футере главной) — ждём пункт меню «Фабрика»
    expect(page.get_by_role("link", name="Фабрика").locator("visible=true").first).to_be_visible(timeout=10000)
    expect(page.get_by_test_id("footer-help")).to_have_count(0)
    expect(page.get_by_role("link", name="Профиль")).to_have_count(0)
    # Прямой заход
    page.goto(BASE + "/profile")
    expect(page.get_by_test_id("profile-guest")).to_be_visible(timeout=15000)
    expect_gate(page, profile=True)
    no_overflow(page)
    shot(page, f"guard_{tag}_profile.png")
    login(page)
    expect(page.get_by_test_id("password-block")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("profile-guest")).to_have_count(0)
    assert page.url.endswith("/profile"), page.url
    assert not errors, errors
    browser.close()
    print("ok profile", tag)


def run_server(p):
    """T183: у гостя нет списка проектов, поэтому мутаций без клиентской проверки (удаление чата) в интерфейсе гостя не осталось.
    Проверяем, что их не видно и что список проектов гость не запрашивает. Страховка baseApi (401 auth_required → окно входа) в коде остаётся."""
    browser, page, _, errors = context(p, "light", 1440)
    mock = GuardMock()
    mock.install(page)
    convs = []
    page.on("request", lambda r: convs.append(r.url) if r.method == "GET" and r.url.split("?")[0].rstrip("/").endswith("/conversations") else None)
    page.goto(BASE + "/lab")
    expect(page.get_by_role("button", name="Войти").first).to_be_visible(timeout=15000)
    page.wait_for_load_state("networkidle")
    expect(page.locator("li[title]").filter(has_text="Сопло Лаваля")).to_have_count(0)
    expect(page.get_by_role("button", name="Удалить чат")).to_have_count(0)
    assert not convs, convs
    assert not any(e[0] == "DELETE" for e in mock.log), mock.log
    assert not errors, errors
    browser.close()
    print("ok server: у гостя нет списка проектов и удаления чатов")


def open_password(page, name="Сменить пароль"):
    block = page.get_by_test_id("password-block")
    expect(block).to_be_visible(timeout=15000)
    block.get_by_role("button", name=name).click()
    return block


def fill(block, cur, new, rep):
    if cur is not None:
        block.locator("#password-current").fill(cur)
    block.locator("#password-new").fill(new)
    block.locator("#password-repeat").fill(rep)
    block.locator("button[type=submit]").click()


def run_password(p, theme, width):
    tag = f"{width}_{theme}"
    browser, page, _, errors = context(p, theme, width, authed=True)
    mock = GuardMock()
    mock.install(page)
    page.goto(BASE + "/profile")
    block = open_password(page)
    expect(block).to_contain_text("остальные сеансы будут завершены")
    fill(block, "wrong-one", "Nozzle-2026", "Nozzle-2026")
    expect(block.get_by_role("alert")).to_have_text("Текущий пароль неверен.", timeout=10000)
    expect(block.locator("#password-current")).to_have_attribute("aria-invalid", "true")
    no_overflow(page)
    shot(page, f"password_{tag}_error.png")
    fill(block, PASSWORD, "12345678", "12345678")
    expect(block.get_by_role("alert")).to_contain_text("Пароль слишком простой", timeout=10000)
    fill(block, PASSWORD, "password1", "password1")
    expect(block.get_by_role("alert")).to_have_text("Этот пароль есть в списках утёкших паролей. Придумайте другой.", timeout=10000)
    n = len(mock.passwords)
    fill(block, PASSWORD, "short", "short")
    expect(block.get_by_role("alert")).to_have_text("Пароль — не короче 8 символов.")
    fill(block, PASSWORD, "Nozzle-2026", "Nozzle-2027")
    expect(block.get_by_role("alert")).to_have_text("Пароли не совпадают.")
    assert len(mock.passwords) == n, "клиентские проверки не должны уходить на сервер"
    mock.limited = True
    fill(block, PASSWORD, "Nozzle-2026", "Nozzle-2026")
    expect(block.get_by_role("alert")).to_have_text("Слишком много попыток. Попробуйте через 2 мин.", timeout=10000)
    mock.limited = False
    fill(block, PASSWORD, "Nozzle-2026", "Nozzle-2026")
    expect(block.get_by_role("status")).to_have_text("Пароль изменён. Остальные сеансы завершены.", timeout=10000)
    assert mock.passwords[-1] == {"old_password": PASSWORD, "new_password": "Nozzle-2026"}, mock.passwords[-1]
    expect(block.locator("#password-new")).to_have_count(0)
    shot(page, f"password_{tag}_done.png")
    # Остаёмся в аккаунте
    expect(page.locator("#auth-title")).to_have_count(0)
    assert page.evaluate("() => localStorage.getItem('zapusk.authToken')") == "site-token"
    assert not errors, errors
    browser.close()
    print("ok password", tag)


def run_set_password(p, theme, width):
    tag = f"{width}_{theme}"
    user = {**PRO, "has_password": False}
    browser, page, _, errors = context(p, theme, width, authed=True, user=user)
    mock = GuardMock(has_password=False)
    mock.install(page)
    page.goto(BASE + "/profile")
    block = open_password(page, "Установить пароль")
    expect(block.locator("#password-current")).to_have_count(0)
    shot(page, f"password_{tag}_set.png")
    fill(block, None, "Nozzle-2026", "Nozzle-2026")
    expect(block.get_by_role("status")).to_have_text("Пароль установлен. Остальные сеансы завершены.", timeout=10000)
    assert mock.passwords[-1] == {"new_password": "Nozzle-2026"}, mock.passwords[-1]
    expect(block.get_by_role("button", name="Сменить пароль")).to_be_visible()
    assert not errors, errors
    browser.close()
    print("ok set password", tag)


def run_lang(p, lang, theme):
    texts = {"en": ("Sign up or sign in", "Change password", "Current password", "The current password is incorrect."),
             "zh": ("注册或登录", "更改密码", "当前密码", "当前密码不正确。")}[lang]
    browser, page, _, errors = context(p, theme, 1440, lang=lang)
    GuardMock().install(page)
    page.goto(BASE + "/profile")
    expect(page.locator("#auth-title")).to_have_text(texts[0], timeout=15000)
    shot(page, f"guard_1440_{theme}_{lang}.png")
    browser.close()
    browser, page, _, errors2 = context(p, theme, 1440, authed=True, lang=lang)
    GuardMock().install(page)
    page.goto(BASE + "/profile")
    block = open_password(page, texts[1])
    expect(block).to_contain_text(texts[2])
    fill(block, "wrong-one", "Nozzle-2026", "Nozzle-2026")
    expect(block.get_by_role("alert")).to_have_text(texts[3], timeout=10000)
    shot(page, f"password_1440_{theme}_{lang}.png")
    assert not errors and not errors2, errors + errors2
    browser.close()
    print("ok", lang)


if __name__ == "__main__":
    only = os.environ.get("ONLY", "")
    with sync_playwright() as p:
        for theme, width in (("light", 1440), ("dark", 1440), ("dark", 390), ("light", 390)):
            for name, fn in (("create", run_create), ("prompt", run_prompt), ("idea", run_idea), ("profile", run_profile),
                             ("password", run_password), ("set", run_set_password)):
                if (not only or only == name) and (width == 1440 or name not in ("create", "prompt") or theme == "dark"):
                    fn(p, theme, width)
        if not only or only == "server":
            run_server(p)
        if not only or only == "lang":
            run_lang(p, "en", "light")
            run_lang(p, "zh", "dark")
    print("OK")
