"""«Опишите деталь» на лендинге «/» (09.12, Игорь): компактное поле и НОВЫЙ объект в Лаборатории.

    BASE=http://localhost:4173 python3 e2e/site_landing_prompt.py [OUT_DIR]

Проверки:
  1. Поле: пустое — одна-две строки (не выше 84 px; телефон — три, 108 px), кнопка внутри справа; форма уже 464 px — стрелка 56 px
     с подписью для чтения с экрана; растёт по тексту до ~7 строк, дальше прокрутка внутри; форма в колонке заголовка,
     не заходит на двигатель; без горизонтальной прокрутки — 360/390/640/768/1024/1280/1440/1920, ru/en/zh, обе темы.
  2. Вошедший: текст → «Перейти в Лабораторию» → POST /conversations (как «Новый объект»), открыт новый объект
     (?conversation=c-new), текст в поле ввода и фокус в нём, не отправлен; старый объект не изменён (в /chat ничего).
     Переносы строк — пробелы (поле Лаборатории однострочное), повторы схлопываются.
     Пустое поле — тоже новый объект, поле ввода пустое. Ctrl+Enter — то же, что кнопка.
  3. Гость: текст → окно регистрации → вход → новый объект с текстом (POST /conversations с Bearer, /chat не уходит).
  4. Переход из справочника с готовым запросом — по-прежнему в последний объект, нового не создаёт.
Скриншоты: OUT_DIR/prompt-<lang>-<width>-<theme>.png, prompt-grow-390.png, lab-new-1440.png, lab-new-guest-390.png.
Стартовая страница /lab — в site_lab_start.py.
"""
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_auth_guard import ARGS, GuardMock  # noqa: E402
from site_mock_api import ago  # noqa: E402
from site_trial_free import CONV  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/landing-prompt")
OUT.mkdir(parents=True, exist_ok=True)
PROMPT = "Кронштейн из Д16Т под нагрузку 2 кН, габарит 120 × 60 мм"
NEW = "c-new"
LABEL = {"ru": ("Попробовать бесплатно", "Перейти в Лабораторию"), "en": ("Try for free", "Go to the Lab"), "zh": ("免费试用", "进入实验室")}

failures: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        failures.append(msg)


class LandingMock(GuardMock):
    """GuardMock + новый объект c-new: после POST /conversations он первым в списке, пустой, без моделей"""

    def __init__(self):
        super().__init__()
        self.created = []

    def convs(self):
        base = super().convs()
        made = [{**base[0], "id": NEW, "title": c.get("title") or "Новый объект", "current_version": 0, "message_count": 0,
                 "created_at": ago(seconds=5), "updated_at": ago(seconds=5)} for c in self.created[:1]]
        return made + base

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        if path == "/conversations" and req.method == "POST" and authed:
            body = json.loads(req.post_data or "{}")
            self.log.append((req.method, path, body, authed))
            self.created.append(body)
            return self.ok(route, {**self.convs()[0]})
        if path == f"/conversations/{NEW}" and req.method == "GET":
            return self.ok(route, {**self.convs()[0], "messages": [], "current_cad": None, "dialog_state": None})
        if path == f"/conversations/{NEW}/cad":
            return self.ok(route, {"items": [], "current_version": 0})
        return super().handle(route)

    def chat_posts(self):
        return [e for e in self.log if e[0] == "POST" and e[1].endswith("/chat")]


_browser = None


def context(p, *, width=1440, theme="light", lang="ru", authed=False):
    """Один Chromium на весь прогон (песочница CI перегружена), у каждого сценария свой контекст"""
    global _browser
    mobile = width < 600
    if _browser is None:
        _browser = p.chromium.launch(args=ARGS)
    ctx = _browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU", base_url=BASE,
                              has_touch=mobile, is_mobile=mobile)
    init = {"zapusk.lang": lang, "zapusk.theme": theme, "zapusk.cookieConsent": "necessary"}
    if authed:
        init["zapusk.authToken"] = "site-token"
        init["zapusk.authUser"] = json.dumps(GuardMock().user, ensure_ascii=False)
    ctx.add_init_script(f"if (!sessionStorage.getItem('__e2e_init')) {{ sessionStorage.setItem('__e2e_init', '1'); "
                        f"for (const [k, v] of Object.entries({json.dumps(init)})) localStorage.setItem(k, v); }}")
    page = ctx.new_page()
    page.errors = []
    page.on("pageerror", lambda e: page.errors.append(str(e)))
    page.mock = LandingMock()
    page.route(re.compile(r"^https://zapusk\.io/api/.*"), page.mock.handle)
    return ctx, page


def rect(page, q):
    return page.evaluate(f"() => {{ const r = document.querySelector({json.dumps(q)}).getBoundingClientRect(); "
                         "return {l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height}; }")


def layout(p, width, theme, lang):
    tag = f"{lang} {width} {theme}"
    ctx, page = context(p, width=width, theme=theme, lang=lang)
    page.set_viewport_size({"width": width, "height": 844 if width < 600 else (768 if width < 1280 else (1080 if width >= 1920 else 900))})
    page.goto("/")
    expect(page.get_by_test_id("landing-prompt-form")).to_be_visible(timeout=20000)
    page.evaluate("() => document.fonts.ready")
    page.wait_for_timeout(300)
    form, btn, h1 = rect(page, "[data-testid=landing-prompt-form]"), rect(page, "[data-testid=landing-start]"), rect(page, "[data-testid=landing-hero] h1")
    art = rect(page, "[data-testid=landing-hero-art] img")
    check(form["h"] <= (108 if form["w"] < 464 else 84), f"{tag}: пустое поле — не выше двух строк (телефон — трёх) ({form['h']:.0f} px)")
    check(btn["l"] >= form["l"] and btn["r"] <= form["r"] + 0.5 and btn["t"] >= form["t"] and btn["b"] <= form["b"] + 0.5 and form["r"] - btn["r"] <= 12,
          f"{tag}: кнопка внутри поля справа ({btn}, {form})")
    check(btn["h"] >= 44 and form["l"] >= h1["l"] - 0.5 and form["r"] <= h1["r"] + 0.5, f"{tag}: кнопка не меньше 44 px, форма в колонке заголовка")
    if form["w"] < 464:
        check(abs(btn["w"] - 56) < 1, f"{tag}: узкая форма — кнопка-стрелка 56 px ({btn['w']:.0f})")
    else:
        check(btn["w"] > 60, f"{tag}: кнопка с подписью ({btn['w']:.0f})")
    # 22.12 (Игорь): кнопка во всю высоту поля, отступы 6 px сверху, снизу и справа
    check(all(abs(x - 6) < 1 for x in (btn["t"] - form["t"], form["b"] - btn["b"], form["r"] - btn["r"])),
          f"{tag}: кнопка во всю высоту поля ({btn['h']:.0f} из {form['h']:.0f} px)")
    name = page.get_by_test_id("landing-start").evaluate("(b) => b.textContent.trim()")
    if LABEL.get(lang):
        check(name == LABEL[lang][0], f"{tag}: подпись кнопки «{name}» (для чтения с экрана — и у стрелки)")
    hint = page.get_by_test_id("landing-prompt-hint").inner_text().strip()
    check(bool(hint), f"{tag}: подсказка видна ({hint[:40]!r})")
    if width >= 1024:
        check(form["r"] <= art["l"], f"{tag}: форма не заходит на двигатель ({form['r']:.0f} ≤ {art['l']:.0f})")
    else:
        check(form["b"] <= art["t"], f"{tag}: двигатель под формой ({form['b']:.0f} ≤ {art['t']:.0f})")
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check(w[0] <= w[1], f"{tag}: без горизонтальной прокрутки ({w})")
    page.screenshot(path=str(OUT / f"prompt-{lang}-{width}-{theme}.png"))
    if lang == "ru" and theme == "light":
        box = page.get_by_test_id("landing-prompt")
        box.fill("Короткий текст")
        one = rect(page, "[data-testid=landing-prompt-form]")["h"]
        check(abs(one - form["h"]) < 1, f"{tag}: короткий текст — поле и кнопка не сжимаются ({one:.0f} из {form['h']:.0f} px)")
        if width in (390, 1440):
            page.screenshot(path=str(OUT / f"prompt-short-{width}.png"))
        box.fill("\n".join(f"Строка {i}: кронштейн, нагрузка, материал" for i in range(1, 15)))
        grown = rect(page, "[data-testid=landing-prompt-form]")["h"]
        sh = box.evaluate("(e) => [e.scrollHeight, e.clientHeight]")
        low = rect(page, "[data-testid=landing-start]")
        check(abs(low["h"] - 68) < 1, f"{tag}: длинный текст — кнопка у нижнего края, в две строки ({low['h']:.0f} px)")
        check(150 <= grown <= 230 and sh[0] > sh[1], f"{tag}: растёт до ~7 строк, дальше прокрутка ({grown:.0f} px, {sh})")
        if width == 390:
            page.screenshot(path=str(OUT / "prompt-grow-390.png"))
    check(not page.errors, f"{tag}: без ошибок JS ({page.errors[:2]})")
    ctx.close()


def lab_input(page, value):
    expect(page.locator("#lab-chat-input")).to_have_value(value, timeout=15000)


def conversation(page):
    return (parse_qs(urlparse(page.url).query).get("conversation") or [None])[0]


def authed_flow(p):
    # Старый объект: открываем его по адресу (/lab без адреса — стартовая страница), поле пустое
    ctx, page = context(p, authed=True)
    page.goto(f"/lab?conversation={CONV}")
    lab_input(page, "")
    before = len(page.mock.messages)
    page.goto("/")
    expect(page.get_by_test_id("landing-start")).to_have_text("Перейти в Лабораторию", timeout=20000)
    page.get_by_test_id("landing-prompt").fill(PROMPT)
    page.get_by_test_id("landing-start").click()
    page.wait_for_url(re.compile(rf"/lab\?.*conversation={NEW}"), timeout=15000)
    lab_input(page, PROMPT)
    # Изделие ещё не выбрано — поле закрыто, фокус на первом изделии каталога; после выбора — в поле ввода
    expect(page.locator("button[aria-pressed]").first).to_be_focused(timeout=5000)
    page.keyboard.press("Enter")
    expect(page.locator("#lab-chat-input")).to_be_focused(timeout=10000)
    expect(page.locator("#lab-chat-input")).to_have_value(PROMPT)
    check(True, "вошедший: фокус на каталоге, после выбора изделия — в поле ввода нового объекта, текст на месте")
    posts = page.mock.posts("/conversations")
    check(len(posts) == 1 and posts[0][3] and posts[0][2].get("title") == "Новый объект",
          f"вошедший: создан один новый объект, как «Новый объект» ({posts})")
    page.wait_for_timeout(800)
    check(conversation(page) == NEW, f"вошедший: открыт новый объект ({page.url})")
    check(not page.mock.chat_posts() and len(page.mock.messages) == before, "вошедший: текст не отправлен, старый объект не изменён")
    page.screenshot(path=str(OUT / "lab-new-1440.png"))
    # Пустое поле — тоже новый объект, поле ввода пустое; Ctrl+Enter — то же, что кнопка
    page.mock.created.clear()
    page.goto("/")
    expect(page.get_by_test_id("landing-prompt-form")).to_be_visible(timeout=20000)
    page.get_by_test_id("landing-start").click()
    page.wait_for_url(re.compile(rf"/lab\?.*conversation={NEW}"), timeout=15000)
    lab_input(page, "")
    check(len(page.mock.posts("/conversations")) == 2, "вошедший: пустое поле — тоже новый объект")
    page.mock.created.clear()
    page.goto("/")
    page.get_by_test_id("landing-prompt").fill("Корпус насоса\nСтрока 2\n\n  Строка 3")
    page.get_by_test_id("landing-prompt").press("Control+Enter")
    page.wait_for_url(re.compile(rf"/lab\?.*conversation={NEW}"), timeout=15000)
    lab_input(page, "Корпус насоса Строка 2 Строка 3")
    check(True, "переносы строк → пробелы, повторы схлопнуты")
    check(len(page.mock.posts("/conversations")) == 3 and not page.mock.chat_posts(), "Ctrl+Enter: новый объект с текстом, без отправки")
    check(not page.errors, f"вошедший: без ошибок JS ({page.errors[:2]})")
    # Справочник с готовым запросом — прежний переход: текст в открытый объект, нового объекта нет
    page.mock.created.clear()
    n = len(page.mock.posts("/conversations"))
    page.goto("/spravochnik/raschety/progib-balki")
    pr = page.get_by_test_id("sprav-lab-prompt")
    pr.scroll_into_view_if_needed()
    text = pr.input_value().strip()
    page.get_by_test_id("sprav-lab-go").click()
    page.wait_for_url(re.compile(r"/lab"), timeout=15000)
    lab_input(page, text)
    page.wait_for_timeout(800)
    check(len(page.mock.posts("/conversations")) == n and conversation(page) == CONV, f"справочник: нового объекта нет, открыт последний ({page.url})")
    ctx.close()


def guest_flow(p):
    ctx, page = context(p, width=390)
    page.goto("/")
    expect(page.get_by_test_id("landing-prompt-form")).to_be_visible(timeout=20000)
    page.get_by_test_id("landing-prompt").fill(PROMPT)
    page.get_by_test_id("landing-start").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.locator("#auth-email")).to_be_visible(timeout=5000)
    check(not page.mock.posts("/conversations"), "гость: до входа объект не создаётся")
    if dialog.locator("#auth-name").count():
        dialog.get_by_role("button", name="Войти", exact=True).last.click()
    dialog.locator("#auth-email").fill("a.smirnov@rocketlab.ru")
    dialog.locator("#auth-password").fill("secret123")
    dialog.locator("button[type=submit]").click()
    page.wait_for_url(re.compile(rf"/lab\?.*conversation={NEW}"), timeout=15000)
    lab_input(page, PROMPT)
    posts = page.mock.posts("/conversations")
    check(len(posts) == 1 and posts[0][3], f"гость после входа: один новый объект с Bearer ({posts})")
    page.wait_for_timeout(800)
    check(conversation(page) == NEW and not page.mock.chat_posts(), "гость после входа: открыт новый объект, текст не отправлен")
    check(page.evaluate("() => sessionStorage.getItem('zapusk.authIntent')") in (None, "null"), "гость: отложенное действие израсходовано")
    page.screenshot(path=str(OUT / "lab-new-guest-390.png"))
    check(not page.errors, f"гость: без ошибок JS ({page.errors[:2]})")
    ctx.close()


def run(p):
    for theme in ("light", "dark"):
        for lang in ("ru", "en", "zh"):
            for width in (360, 390, 640, 768, 1024, 1280, 1440, 1920):
                layout(p, width, theme, lang)
    authed_flow(p)
    guest_flow(p)
    if _browser:
        _browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        run(p)
    if failures:
        print(f"\n{len(failures)} FAIL")
        sys.exit(1)
    print("\nALL OK")
