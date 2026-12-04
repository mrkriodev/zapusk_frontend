"""T132: пробный режим гостя, тариф FREE и лимиты тарифа в Лаборатории (решения Игоря 18, 41 и 04.12).

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_trial_free.py [OUT_DIR]

Контракт — бэкенд feature/trial-free (infra_backend_dev): GET /trial, X-Device-Token, 403 guest_limit | auth_required |
plan_required в detail.code; v2 (PR #72): 402 generation_limit_reached | token_limit_reached, usage_warning {percent, …} в ответе /chat.
Сценарии:
  guest — счётчик «осталось 1 из 3», CTA «Зарегистрируйтесь, чтобы сгенерировать» вместо запуска, X-Device-Token во всех
          запросах после /trial, /chat → 403 auth_required — ограничение в ленте без «Повторить», «Новый объект» →
          POST /conversations 403 guest_limit — экран регистрации, регистрация с X-Device-Token → «История перенесена»;
  free  — плашка тарифа, запуск — ссылка на /account/plan, «Изготовить деталь» и «Опубликовать» — ссылки на тариф,
          /chat → 402 generation_limit_reached — плашка остановки с «Тарифный план»; в Профиле публикация и заказ — ссылки на тариф;
  pro   — /chat с usage_warning {percent: 85} → «Израсходовано 85 % лимита», затем 402 token_limit_reached → плашка остановки
          с «Тарифный план», поле ввода заблокировано;
  off   — флаги сервера выключены (лимиты null): ни счётчика, ни плашек, обычный запуск.
Скриншоты: 1440 и 390, светлая и тёмная тема; en и zh на 1440.
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, ago, iso  # noqa: E402
from site_studio_mock import PlanMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
CONV = "c-chamber"
DEVICE = "dev.signed-token-42"
FIX = Path(__file__).parent / "fixtures"
CAPS = json.loads((FIX / "capabilities.t128.json").read_text(encoding="utf-8"))
GLOSSARY = {lang: json.loads((FIX / f"param_glossary.{lang}.json").read_text(encoding="utf-8")) for lang in ("ru", "en", "zh")}
CONDITIONS = {"thrust_N": 100.0, "fuel": "Kerosene", "oxidizer": "LOX", "Pc_MPa": 3.0, "material": "Inconel718", "expansion_ratio": 12.0}
DIMENSIONS = {"outer_diameter": 60.0, "igniter_diameter": 8.0, "bottom_thickness": 6.0, "n_elements": 12, "pitch_radius": 20.0, "hole_radius": 0.8}
DRAFT = {"params": {"product_id": "injector_head", "component_params": DIMENSIONS, "engine_conditions": CONDITIONS},
         "revision": 6, "confirmed_fields": list(CONDITIONS), "missing_inputs": [], "product_id": "injector_head", "ready_to_generate": True,
         "confirm_card": None, "pair_check": None, "summary": [{"key": k, "label": k, "value": v, "unit": None} for k, v in CONDITIONS.items()]}
FEATURES_OFF = {"revise": False, "publish": False, "factory": False, "download": False}


def trial(mode, used=1):
    if mode == "guest":
        return {"guest": True, "plan": None, "dialogs_used": used, "dialogs_limit": 3, "can_create_dialog": used < 3, "can_generate": False,
                "generations_used": None, "generations_limit": None, "features": FEATURES_OFF, "enforce": {"guest": True, "free": True}, "device_token": DEVICE}
    if mode == "free":
        return {"guest": False, "plan": "FREE", "dialogs_used": None, "dialogs_limit": None, "can_create_dialog": True, "can_generate": False,
                "generations_used": 1, "generations_limit": 1, "features": FEATURES_OFF, "enforce": {"guest": True, "free": True, "limits": True},
                "period_start": "2026-12-01T00:00:00Z", "period_end": "2027-01-01T00:00:00Z", "device_token": None}
    # pro | off: ограничений нет (флаги сервера выключены — лимиты null, всё разрешено)
    return {"guest": mode == "off", "plan": "PRO" if mode == "pro" else None, "dialogs_used": None, "dialogs_limit": None, "can_create_dialog": True,
            "can_generate": True, "generations_used": None, "generations_limit": None, "features": {k: True for k in FEATURES_OFF},
            "enforce": {"guest": False, "free": False}, "device_token": None}


class TrialMock(PlanMock):
    def __init__(self, mode):
        plan = {"free": "FREE", "pro": "PRO"}.get(mode)
        super().__init__({**USER, "plan": plan} if plan else USER)
        self.mode = mode
        self.used = 1  # гость: 1 из 3 диалогов по устройству
        self.chats = []
        self.headers = []  # (метод, путь, X-Device-Token)
        self.registered = None
        self.messages = [
            {"id": "m-1", "conversation_id": CONV, "role": "user", "content": "Головка форсуночная, тяга 100 Н", "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=6)},
            {"id": "m-2", "conversation_id": CONV, "role": "assistant", "content": "Все параметры заполнены. Можно запускать генерацию.", "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=5)},
        ]

    def convs(self):
        items = super().convs()
        return items[: self.used] if self.mode == "guest" and not self.registered else items

    def reply(self, route, text, extra=None):
        now = datetime.now(timezone.utc)
        n = len(self.messages)
        user = {"id": f"m-{n + 1}", "conversation_id": CONV, "role": "user", "content": text, "cad_state_id": None, "has_model_params": False, "created_at": iso(now)}
        bot = {"id": f"m-{n + 2}", "conversation_id": CONV, "role": "assistant", "content": "Принято, параметры обновлены.", "cad_state_id": None,
               "has_model_params": False, "created_at": iso(now + timedelta(milliseconds=1))}
        self.messages += [user, bot]
        return self.ok(route, {"conversation_id": CONV, "request_id": "r", "user_message": user, "assistant_message": bot, "action": "draft_updated",
                               "knowledge_status": "not_requested", "draft": DRAFT, "generation": {}, **(extra or {})})

    def limit(self, route, code, resource, plan, used, limit, message):
        detail = {"code": code, "resource": resource, "plan": plan, "used": used, "limit": limit, "percent": 100, "period_start": "2026-12-01T00:00:00Z",
                  "period_end": "2027-01-01T00:00:00Z", "plan_url": "/account/plan", "message": message}
        return route.fulfill(status=402, content_type="application/json", body=json.dumps({"detail": detail}, ensure_ascii=False))

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        self.headers.append((req.method, path, req.headers.get("x-device-token")))
        if path == "/trial":
            # гость после регистрации — аккаунт без ограничений FREE (STUDIO_FREE_ENFORCE выключен)
            return self.ok(route, trial("pro" if self.mode == "guest" and authed else self.mode, self.used))
        if path in ("/settings",):
            return self.ok(route, {"skip_confirm_card": False})
        if path == "/params/glossary":
            lang = (re.search(r"lang=(\w+)", req.url) or [None, "ru"])[1]
            return route.fulfill(status=200, content_type="application/json", headers={"ETag": f'"glossary-{lang}"'}, body=json.dumps(GLOSSARY[lang], ensure_ascii=False))
        if path == "/capabilities":
            return self.ok(route, CAPS)
        if path == "/auth/register" and req.method == "POST":
            self.registered = json.loads(req.post_data or "{}")
            return self.ok(route, {"token": "site-token", "expires_at": ago(days=-30), "user": USER, "claimed_conversations": self.used})
        if path == "/conversations" and req.method == "POST":
            if self.mode == "guest" and not authed and self.used >= 3:
                return route.fulfill(status=403, content_type="application/json",
                                     body=json.dumps({"detail": {"code": "guest_limit", "limit": 3, "used": 3, "reason": "device", "message": "Пробные диалоги закончились"}}, ensure_ascii=False))
            self.used += 1
            return self.ok(route, {**super().convs()[0], "id": "c-new", "title": "Новый объект"})
        if path == f"/conversations/{CONV}" and req.method == "GET":
            conv = next(c for c in super().convs() if c["id"] == CONV)
            cad = self.cad_item(CONV, conv["current_version"]) if self.mode in ("free", "pro") else None
            return self.ok(route, {**conv, "messages": self.messages, "current_cad": cad, "dialog_state": {"draft": DRAFT, "generation": {}}})
        if path == f"/conversations/{CONV}/cad" and self.mode not in ("free", "pro"):
            return self.ok(route, {"items": [], "current_version": 0})
        if re.fullmatch(r"/conversations/[^/]+/fem", path):
            return self.ok(route, {"items": []})
        if path == f"/conversations/{CONV}/chat":
            body = json.loads(req.post_data or "{}")
            self.chats.append(body)
            text = body.get("text", "")
            if self.mode == "guest":
                return route.fulfill(status=403, content_type="application/json", body=json.dumps({"detail": {"code": "auth_required", "feature": "generation"}}))
            if self.mode == "free":
                return self.limit(route, "generation_limit_reached", "generations", "FREE", 1, 1, "Бесплатная генерация на тарифе FREE в этом месяце использована.")
            if self.mode == "pro" and len(self.chats) >= 2:
                return self.limit(route, "token_limit_reached", "llm_tokens", "PRO", 2_000_000, 2_000_000, "Лимит токенов тарифа PRO исчерпан.")
            warn = {"percent": 85, "resource": "llm_tokens", "state": "warn", "used": 1_700_000, "limit": 2_000_000, "period_end": "2026-12-20T00:00:00Z", "plan_url": "/account/plan"}
            return self.reply(route, text, {"usage_warning": warn} if self.mode == "pro" else None)
        return super().handle(route)


def context(p, theme, width, user=True, lang="ru"):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
    if user:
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


def send(page, text):
    box = page.locator("#lab-chat-input")
    expect(box).to_be_enabled(timeout=15000)
    box.fill(text)
    box.press("Enter")


def run_guest(p, theme, width):
    browser, page, mobile, errors = context(p, theme, width, user=None)
    mock = TrialMock("guest")
    mock.install(page)
    page.goto(BASE + "/")
    tag = f"{width}_{theme}"
    bar = page.get_by_test_id("trial-bar")
    expect(bar).to_contain_text("Пробный режим: осталось 2 из 3 диалогов", timeout=15000)
    expect(bar).to_contain_text("Генерация модели — после регистрации")
    # Запуск генерации закрыт: CTA регистрации (в «Спецификации» на десктопе)
    if not mobile:
        locked = page.get_by_role("complementary", name="Спецификация").get_by_test_id("launch-locked")
        expect(locked).to_have_text("Зарегистрируйтесь, чтобы сгенерировать")
        expect(page.get_by_role("button", name="Подтвердить и запустить")).to_have_count(0)
    no_overflow(page)
    shot(page, f"trial_{tag}_guest.png")
    # После GET /trial токен устройства — в localStorage и в заголовке X-Device-Token
    assert page.evaluate("() => localStorage.getItem('zapusk.deviceToken')") == DEVICE
    # (/params/glossary — общий справочник без заголовков пользователя, его не считаем)
    # запросы, ушедшие параллельно с первым GET /trial, токена ещё не знают — проверяем всё, что после
    mark = len(mock.headers)

    # /chat → 403 auth_required: в ленте — ограничение с регистрацией, без «Повторить» и «Не удалось получить ответ»
    send(page, "сгенерируй модель")
    note = page.get_by_test_id("gate-note-auth_required")
    expect(note).to_be_visible(timeout=10000)
    expect(note).to_contain_text("Генерация — после регистрации")
    expect(page.get_by_role("button", name="Повторить")).to_have_count(0)
    expect(page.get_by_text("Не удалось получить ответ")).to_have_count(0)
    note.scroll_into_view_if_needed()
    shot(page, f"trial_{tag}_note.png")

    # Третий диалог создаётся, четвёртый — 403 guest_limit и экран регистрации
    def new_chat():
        if mobile:
            page.get_by_role("button", name="Открыть панель").click()
        page.get_by_role("button", name="Новый объект").first.click()
        page.get_by_role("button", name="Создать").click()
    new_chat()
    expect(bar).to_contain_text("Пробный режим: осталось 1 из 3 диалогов", timeout=10000)
    new_chat()
    expect(bar).to_contain_text("Пробные диалоги закончились", timeout=10000)
    new_chat()
    gate = page.get_by_test_id("gate-guest_limit")
    expect(gate).to_be_visible(timeout=10000)
    expect(gate).to_contain_text("Пробные диалоги закончились")
    after = [h for h in mock.headers[mark:] if h[1] != "/params/glossary"]
    assert any(h[0] == "POST" and h[1] == "/conversations" for h in after) and all(h[2] == DEVICE for h in after), after[:5]
    expect(gate).to_contain_text("Вы использовали 3 из 3 пробных диалогов")
    no_overflow(page)
    shot(page, f"trial_{tag}_gate.png")
    # Регистрация: X-Device-Token уходит в /auth/register, после входа — «История перенесена»
    gate.get_by_role("button", name="Зарегистрироваться").click()
    expect(gate).to_have_count(0)
    dlg = page.get_by_role("dialog").filter(has_text="Регистрация")
    expect(dlg).to_be_visible()
    dlg.locator("#auth-email").fill("guest@example.com")
    dlg.locator("input[type=password]").first.fill("Secret-pass-123")
    for box in dlg.locator("input[type=checkbox]:not([disabled])").all():
        box.check()
    dlg.locator("button[type=submit]").click()
    notice = page.get_by_test_id("auth-notice")
    expect(notice).to_contain_text("История перенесена", timeout=10000)
    reg = [h for h in mock.headers if h[1] == "/auth/register"]
    assert reg and reg[0][2] == DEVICE, reg
    expect(page.get_by_test_id("trial-bar")).to_have_count(0, timeout=10000)
    shot(page, f"trial_{tag}_notice.png")
    assert not errors, errors
    browser.close()
    print("ok guest", tag)


def run_free(p, theme, width):
    browser, page, mobile, errors = context(p, theme, width, user={**USER, "plan": "FREE"})
    mock = TrialMock("free")
    mock.install(page)
    page.goto(BASE + "/")
    tag = f"{width}_{theme}"
    bar = page.get_by_test_id("plan-bar")
    expect(bar).to_contain_text("Тариф FREE: бесплатная генерация использована", timeout=15000)
    expect(bar.get_by_role("link", name="Выбрать тариф")).to_have_attribute("href", "/account/plan")
    if not mobile:
        locked = page.get_by_role("complementary", name="Спецификация").get_by_test_id("launch-locked")
        expect(locked).to_have_text("Доступно на платном тарифе")
        expect(locked).to_have_attribute("href", "/account/plan")
    # Фабрика и публикация в шапке чата — ссылки на тариф
    factory = page.locator("[data-plan-locked='factory']").first
    expect(factory).to_have_attribute("href", "/account/plan", timeout=15000)
    expect(factory).to_have_attribute("aria-label", "Изготовить деталь: доступно на платном тарифе")
    expect(page.locator("[data-plan-locked='publish']").first).to_have_attribute("href", "/account/plan")
    no_overflow(page)
    shot(page, f"free_{tag}_lab.png")
    send(page, "сгенерируй ещё вариант")
    note = page.get_by_test_id("gate-note-generation_limit_reached")
    expect(note).to_contain_text("Лимит генераций тарифа исчерпан", timeout=10000)
    expect(note).to_contain_text("Бесплатная генерация на тарифе FREE в этом месяце использована.")
    expect(note.get_by_role("link", name="Тарифный план")).to_have_attribute("href", "/account/plan")
    expect(page.locator("#lab-chat-input")).to_be_disabled()
    expect(page.get_by_role("button", name="Повторить")).to_have_count(0)
    note.scroll_into_view_if_needed()
    shot(page, f"free_{tag}_note.png")
    # Профиль: публикация и заказ на производство — ссылки на тариф
    page.goto(BASE + "/profile")
    pub = page.locator("[data-plan-locked='publish']").first
    expect(pub).to_have_attribute("href", "/account/plan", timeout=15000)
    expect(page.locator("[data-plan-locked='factory']").first).to_be_visible()
    expect(page.get_by_role("button", name=re.compile("^Разместить «"))).to_have_count(0)
    # features.download=false при enforce.free — «Скачать STL» скрыта
    expect(page.get_by_role("button", name="Скачать STL")).to_have_count(0)
    shot(page, f"free_{tag}_profile.png")
    assert not errors, errors
    browser.close()
    print("ok free", tag)


def run_pro(p, theme, width):
    browser, page, mobile, errors = context(p, theme, width, user={**USER, "plan": "PRO"})
    mock = TrialMock("pro")
    mock.install(page)
    page.goto(BASE + "/")
    tag = f"{width}_{theme}"
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("plan-bar")).to_have_count(0)
    expect(page.get_by_test_id("trial-bar")).to_have_count(0)
    expect(page.get_by_test_id("usage-warning")).to_have_count(0)
    send(page, "увеличь толщину днища до 7 мм")
    warn = page.get_by_test_id("usage-warning")
    expect(warn).to_contain_text("Израсходовано 85 % лимита тарифа", timeout=10000)
    expect(warn.get_by_role("link", name="Тарифный план")).to_have_attribute("href", "/account/plan")
    shot(page, f"limits_{tag}_warning.png")
    send(page, "и диаметр 62 мм")
    note = page.get_by_test_id("gate-note-token_limit_reached")
    expect(note).to_contain_text("Лимит токенов тарифа исчерпан", timeout=10000)
    expect(note).to_contain_text("Лимит токенов тарифа PRO исчерпан.")  # текст сервера на русском интерфейсе
    expect(note.get_by_role("link", name="Тарифный план")).to_have_attribute("href", "/account/plan")
    expect(page.get_by_text("Не удалось получить ответ")).to_have_count(0)
    expect(page.get_by_role("button", name="Повторить")).to_have_count(0)
    expect(page.locator("#lab-chat-input")).to_be_disabled()
    note.scroll_into_view_if_needed()
    no_overflow(page)
    shot(page, f"limits_{tag}_stopped.png")
    assert len(mock.chats) == 2, mock.chats
    assert not errors, errors
    browser.close()
    print("ok pro", tag)


def run_off(p):
    """Флаги сервера выключены: гость без счётчика и CTA, обычный запуск."""
    browser, page, _, errors = context(p, "light", 1440, user=None)
    mock = TrialMock("off")
    mock.install(page)
    page.goto(BASE + "/")
    spec = page.get_by_role("complementary", name="Спецификация")
    expect(spec.get_by_role("button", name="Подтвердить и запустить")).to_be_visible(timeout=15000)
    page.wait_for_timeout(800)
    for tid in ("trial-bar", "plan-bar", "launch-locked", "usage-warning"):
        expect(page.get_by_test_id(tid)).to_have_count(0)
    assert not errors, errors
    browser.close()
    print("ok off")


def run_lang(p, lang, theme):
    texts = {"en": ("Trial mode: 2 of 3 dialogs left", "Sign up to generate", "Trial dialogs are over", "Plan token limit reached", "85% of your plan limit used"),
             "zh": ("试用模式：剩余 2/3 次对话", "注册后生成", "试用对话已用完", "套餐令牌额度已用完", "已使用套餐额度的 85%")}[lang]
    browser, page, _, errors = context(p, theme, 1440, user=None, lang=lang)
    mock = TrialMock("guest")
    mock.install(page)
    page.goto(BASE + "/")
    expect(page.get_by_test_id("trial-bar")).to_contain_text(texts[0], timeout=15000)
    expect(page.get_by_test_id("launch-locked").first).to_have_text(texts[1])
    shot(page, f"trial_1440_{theme}_{lang}.png")
    page.evaluate("() => localStorage.removeItem('zapusk.deviceToken')")
    browser.close()
    browser, page, _, errors2 = context(p, theme, 1440, user={**USER, "plan": "PRO"}, lang=lang)
    mock = TrialMock("pro")
    mock.install(page)
    page.goto(BASE + "/")
    send(page, "7 mm")
    expect(page.get_by_test_id("usage-warning")).to_contain_text(texts[4], timeout=10000)
    send(page, "62 mm")
    note = page.get_by_test_id("gate-note-token_limit_reached")
    expect(note).to_contain_text(texts[3], timeout=10000)
    expect(note).not_to_contain_text("Лимит токенов")  # русский текст сервера на en/zh не показываем
    shot(page, f"limits_1440_{theme}_{lang}.png")
    assert not errors and not errors2, errors + errors2
    browser.close()
    print("ok", lang)


if __name__ == "__main__":
    only = os.environ.get("ONLY", "")
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                for name, fn in (("guest", run_guest), ("free", run_free), ("pro", run_pro)):
                    if not only or only == name:
                        fn(p, theme, width)
        if not only or only == "off":
            run_off(p)
        if not only or only == "lang":
            run_lang(p, "en", "light")
            run_lang(p, "zh", "dark")
    print("OK")
