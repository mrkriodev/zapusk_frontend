"""T128: варианты у чипов «Нужно уточнить» в Лаборатории.

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_lab_clarify_options.py [OUT_DIR]

Каталог полей — живой ответ test.zapusk.io/api/capabilities (e2e/fixtures/capabilities.t128.json), справочник
материалов — e2e/fixtures/materials.<lang>.json (та же ручка /materials, что у «Свойств» Студии).
Сценарий (головка форсуночная, не хватает пяти условий):
  чип «топливо» → список из /capabilities + «Другое значение» → стрелки, Esc (фокус обратно на чип) →
  Enter на «керосин» → POST /chat «топливо: керосин» → чип отмечен, затем исчезает, «Спецификация» обновилась →
  «давление в камере» → пресет 3 МПа кликом → «давление в камере: 3 МПа» →
  «материал» → названия и плотности из /materials → «Inconel 718» → «материал: Inconel718» →
  «степень расширения сопла» → «Другое значение» → строка диалога в фокусе с «степень расширения сопла: » → «12» → Enter.
Ни одного запроса, кроме /chat с точной строкой; варианты выбора без модели (бэкенд: mrkriodev/zapusk PR #65).
Скриншоты: 1440 светлая/тёмная, 390 светлая/тёмная (нижний лист), 1440 en и zh.
"""
import copy
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock, ago, iso  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
FIX = Path(__file__).parent / "fixtures"
GLOSSARY = {lang: json.loads((FIX / f"param_glossary.{lang}.json").read_text(encoding="utf-8")) for lang in ("ru", "en", "zh")}
MATERIALS = {lang: json.loads((FIX / f"materials.{lang}.json").read_text(encoding="utf-8")) for lang in ("ru", "en", "zh")}
CAPS = json.loads((FIX / "capabilities.t128.json").read_text(encoding="utf-8"))
CONV = "c-chamber"
PRODUCT = "injector_head"
LABELS = {"thrust_N": ("тяга", "Н"), "fuel": ("топливо", None), "oxidizer": ("окислитель", None),
          "Pc_MPa": ("давление в камере", "МПа"), "material": ("материал", None), "expansion_ratio": ("степень расширения сопла", None)}
MISSING = ["fuel", "oxidizer", "Pc_MPa", "material", "expansion_ratio"]
DIMENSIONS = {"outer_diameter": 60.0, "igniter_diameter": 8.0, "bottom_thickness": 6.0, "n_elements": 12, "pitch_radius": 20.0, "hole_radius": 0.8}
QUESTION = ("Выбрано изделие: Головка форсуночная.\nтяга: 100.0 Н\nУкажите условия работы: топливо, окислитель, давление в камере (МПа), материал, "
            "степень расширения сопла.\nКакое топливо использовать? Доступны: этанол (Ethanol), керосин (Kerosene), жидкий водород (LH2), "
            "монометилгидразин (MMH), метан (Methane), несимметричный диметилгидразин (UDMH).")
# Что отвечает бэкенд PR #65 на точную строку: поле записано, остальные недостающие — те же
EXACT = {"топливо: керосин": ("fuel", "Kerosene"), "давление в камере: 3 МПа": ("Pc_MPa", 3.0),
         "материал: Inconel718": ("material", "Inconel718"), "степень расширения сопла: 12": ("expansion_ratio", 12.0)}


def draft(revision, conditions):
    missing = [key for key in MISSING if key not in conditions]
    return {"params": {"product_id": PRODUCT, "component_params": DIMENSIONS, "engine_conditions": conditions},
            "revision": revision, "confirmed_fields": list(conditions), "missing_inputs": missing, "product_id": PRODUCT,
            "ready_to_generate": not missing, "confirm_card": None, "pair_check": None,
            "summary": [{"key": key, "label": LABELS[key][0], "value": value, "unit": LABELS[key][1]} for key, value in conditions.items()]}


class ClarifyMock(SiteMock):
    def __init__(self):
        super().__init__("/tmp/test_chamber.stl")
        self.chats = []
        self.state = draft(1, {"thrust_N": 100.0})
        self.messages = [
            {"id": "m-1", "conversation_id": CONV, "role": "user", "content": "Тяга 100 Н", "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=6)},
            {"id": "m-2", "conversation_id": CONV, "role": "assistant", "content": QUESTION, "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=5)},
        ]

    def reply(self, route, text, state, answer):
        n = len(self.messages)
        now = datetime.now(timezone.utc)
        user = {"id": f"m-{n + 1}", "conversation_id": CONV, "role": "user", "content": text, "cad_state_id": None, "has_model_params": False, "created_at": iso(now)}
        bot = {"id": f"m-{n + 2}", "conversation_id": CONV, "role": "assistant", "content": answer, "cad_state_id": None, "has_model_params": False,
               "created_at": iso(now + timedelta(milliseconds=1))}
        self.messages += [user, bot]
        self.state = state
        return self.ok(route, {"conversation_id": CONV, "request_id": "r", "user_message": user, "assistant_message": bot, "action": "draft_updated",
                               "knowledge_status": "not_requested", "draft": state, "generation": {}})

    def handle(self, route):
        req = route.request
        path = re.sub(r"^https://zapusk\.io/api", "", req.url.split("?")[0])
        q = dict(p.split("=", 1) for p in req.url.split("?", 1)[1].split("&")) if "?" in req.url else {}
        if path == "/params/glossary":
            lang = q.get("lang", "ru")
            return route.fulfill(status=200, content_type="application/json", headers={"ETag": f'"glossary-{lang}"'}, body=json.dumps(GLOSSARY[lang], ensure_ascii=False))
        if path == "/materials":
            return self.ok(route, MATERIALS[q.get("lang", "ru")])
        if path == "/capabilities":
            return self.ok(route, CAPS)
        if path == "/settings":
            return self.ok(route, {"skip_confirm_card": False})
        if path == f"/conversations/{CONV}" and req.method == "GET":
            conv = next(c for c in self.convs() if c["id"] == CONV)
            return self.ok(route, {**conv, "messages": self.messages, "current_cad": None, "dialog_state": {"draft": self.state, "generation": {}}})
        if path == f"/conversations/{CONV}/cad":
            return self.ok(route, {"items": [], "current_version": 0})
        if re.fullmatch(r"/conversations/[^/]+/fem", path):
            return self.ok(route, {"items": []})
        if path == f"/conversations/{CONV}/chat":
            body = json.loads(req.post_data or "{}")
            self.chats.append(body)
            text = body.get("text", "")
            assert text in EXACT, f"неожиданный текст в /chat: {text!r}"
            key, value = EXACT[text]
            conditions = {**copy.deepcopy(self.state["params"]["engine_conditions"]), key: value}
            state = draft(self.state["revision"] + 1, conditions)
            rest = ", ".join(LABELS[k][0] for k in state["missing_inputs"])
            return self.reply(route, text, state, f"{LABELS[key][0]}: {value}\nУкажите условия работы: {rest}." if rest else f"{LABELS[key][0]}: {value}")
        return super().handle(route)


def block(page):
    return page.get_by_test_id("clarify-block")


def chip(page, key):
    return block(page).locator(f"[data-clarify-chip='{key}']")


def chip_button(page, key):
    return chip(page, key).locator("button[aria-haspopup='listbox']")


def listbox(page):
    return page.get_by_role("listbox")


def no_overflow(page):
    width = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert width[0] <= width[1], width
    box = page.get_by_test_id("clarify-options").bounding_box()
    vw = page.viewport_size["width"]
    vh = page.viewport_size["height"]
    assert box and box["x"] >= 0 and box["x"] + box["width"] <= vw + 0.5, (box, vw)
    assert box["y"] >= 0 and box["y"] + box["height"] <= vh + 0.5, (box, vh)
    # Последний пункт не обрезан прокруткой ленты: его центр — это сам пункт списка
    last = page.get_by_role("option").last
    last.scroll_into_view_if_needed()
    lb = last.bounding_box()
    hit = page.evaluate("([x, y]) => document.elementFromPoint(x, y)?.closest('[role=option]')?.textContent", [lb["x"] + 20, lb["y"] + lb["height"] / 2])
    assert hit and "Другое значение" in hit, hit


def context(p, theme, width, lang="ru"):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    return browser, ctx.new_page(), mobile


def shot(page, name):
    page.mouse.move(1, 1)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / name))


def wait_chats(page, mock, text=None):
    """Оптимистичное сообщение видно раньше, чем POST /chat дошёл до мока: ждём запрос (до 5 с)."""
    for _ in range(50):
        if mock.chats and (text is None or mock.chats[-1].get("text") == text):
            return
        page.wait_for_timeout(100)


def run(p, theme, width):
    browser, page, mobile = context(p, theme, width)
    mock = ClarifyMock()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=" + CONV)
    tag = f"{width}_{theme}"
    # Нажатие у левого края чипа: в центре короткого чипа может оказаться «i» глоссария
    tap = (lambda loc: loc.tap(position={"x": 12, "y": 12})) if mobile else (lambda loc: loc.click(position={"x": 12, "y": 12}))

    # 1. Пять чипов под вопросом ассистента, у каждого — кнопка списка и «i» глоссария
    expect(block(page)).to_be_visible(timeout=15000)
    expect(block(page).locator("[data-clarify-chip]")).to_have_count(5)
    expect(chip_button(page, "fuel")).to_have_attribute("aria-expanded", "false")
    expect(chip(page, "fuel").get_by_role("button", name="Что означает «топливо»")).to_be_visible()
    block(page).scroll_into_view_if_needed()

    # 2. «топливо»: варианты из /capabilities + «Другое значение»; стрелки, Esc
    tap(chip_button(page, "fuel"))
    expect(listbox(page)).to_be_visible()
    expect(chip_button(page, "fuel")).to_have_attribute("aria-expanded", "true")
    options = listbox(page).get_by_role("option")
    expect(options).to_have_count(7)
    expect(options.nth(0)).to_contain_text("этанол")
    expect(options.nth(1)).to_contain_text("керосин")
    expect(options.nth(3)).to_contain_text("ММГ")
    expect(options.last).to_have_text("Другое значение")
    expect(listbox(page)).to_be_focused()
    expect(listbox(page)).to_have_attribute("aria-labelledby", re.compile(".+"))
    expect(options.nth(0)).to_have_attribute("aria-selected", "true")
    # T189: курсор на первом пункте — только фон, без галочки «выбрано» (на prod выглядело как предвыбранный «этанол»)
    expect(listbox(page).locator("svg.lucide-check")).to_have_count(0)
    page.keyboard.press("ArrowUp")  # с первого пункта — на последний
    expect(options.last).to_have_attribute("aria-selected", "true")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowDown")
    expect(options.nth(1)).to_have_attribute("aria-selected", "true")
    no_overflow(page)
    shot(page, f"clarify_{tag}_fuel.png")
    page.keyboard.press("Escape")
    expect(listbox(page)).to_have_count(0)
    expect(chip_button(page, "fuel")).to_be_focused()
    assert not mock.chats

    # 3. Enter на чипе открывает список снова, Enter на «керосин» — точная строка в /chat, без модели
    page.keyboard.press("Enter")
    expect(listbox(page)).to_be_visible()
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    expect(page.get_by_text("топливо: керосин", exact=True)).to_be_visible(timeout=10000)
    wait_chats(page, mock, "топливо: керосин")
    assert mock.chats[-1]["text"] == "топливо: керосин" and mock.chats[-1].get("product_id") in (None, PRODUCT), mock.chats[-1]
    expect(chip(page, "fuel")).to_have_count(0, timeout=10000)  # бэкенд убрал поле из missing_inputs
    expect(block(page).locator("[data-clarify-chip]")).to_have_count(4)
    spec = page.get_by_role("complementary", name="Спецификация")
    if not mobile:
        expect(spec.get_by_role("button", name="Изменить «топливо»")).to_have_text("керосин")  # T189: значение словами, как в чате
        expect(spec).to_contain_text("Заполнено 2 из 6")

    # 3a. окислитель после керосина — только допустимые пары из /capabilities propellant_pairs (H2O2, LOX)
    tap(chip_button(page, "oxidizer"))
    ox = listbox(page).get_by_role("option")
    expect(ox).to_have_count(3)
    expect(listbox(page)).not_to_contain_text("NTO")
    page.keyboard.press("Escape")
    expect(listbox(page)).to_have_count(0)

    # 4. «давление в камере»: пресеты 1/2/3/5/7 МПа, клик по 3 МПа
    tap(chip_button(page, "Pc_MPa"))
    pc = listbox(page).get_by_role("option")
    expect(pc).to_have_count(6)
    expect(pc.nth(0)).to_have_text(re.compile(r"1 МПа"))
    expect(pc.nth(4)).to_have_text(re.compile(r"7 МПа"))
    no_overflow(page)
    shot(page, f"clarify_{tag}_pressure.png")
    tap(pc.nth(2))
    expect(chip(page, "Pc_MPa")).to_have_count(0, timeout=10000)
    wait_chats(page, mock, "давление в камере: 3 МПа")
    assert mock.chats[-1]["text"] == "давление в камере: 3 МПа", mock.chats[-1]

    # 5. «материал»: названия и плотности из /materials, только сплавы каталога полей
    tap(chip_button(page, "material"))
    mat = listbox(page).get_by_role("option")
    expect(mat).to_have_count(5)
    expect(mat.nth(1)).to_contain_text("Inconel 718")
    expect(mat.nth(1)).to_contain_text("8,22 г/см³")
    no_overflow(page)
    shot(page, f"clarify_{tag}_material.png")
    tap(mat.nth(1))
    expect(chip(page, "material")).to_have_count(0, timeout=10000)
    wait_chats(page, mock, "материал: Inconel718")
    assert mock.chats[-1]["text"] == "материал: Inconel718", mock.chats[-1]

    # 6. «Другое значение»: префикс в строке диалога, фокус, пользователь дописывает и отправляет
    tap(chip_button(page, "expansion_ratio"))
    eps = listbox(page).get_by_role("option")
    expect(eps).to_have_count(6)
    expect(eps.nth(3)).to_have_text(re.compile(r"^16$"))
    tap(eps.last)
    box = page.locator("#lab-chat-input")
    expect(box).to_be_focused()
    expect(box).to_have_value("степень расширения сопла: ")
    assert box.evaluate("e => e.selectionStart") == len("степень расширения сопла: ")
    page.keyboard.type("12")
    page.keyboard.press("Enter")
    expect(chip(page, "expansion_ratio")).to_have_count(0, timeout=10000)
    wait_chats(page, mock, "степень расширения сопла: 12")
    assert mock.chats[-1]["text"] == "степень расширения сопла: 12", mock.chats[-1]
    expect(block(page).locator("[data-clarify-chip]")).to_have_count(1)
    block(page).scroll_into_view_if_needed()
    shot(page, f"clarify_{tag}_after.png")

    assert [c["text"] for c in mock.chats] == list(EXACT)[:4], [c["text"] for c in mock.chats]
    assert not errors, errors
    assert not [u for u in mock.unmatched if not u[1].startswith(("/ideas", "/listings", "/notifications", "/knowledge", "/trial"))], mock.unmatched
    browser.close()
    print("ok", tag)


def run_lang(p, lang, theme="light"):
    browser, page, _ = context(p, theme, 1440, lang)
    mock = ClarifyMock()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=" + CONV)
    # Подписи чипов — из /params/glossary?lang= (e2e/fixtures/param_glossary.*.json), а не из словаря
    names = {"en": ("Fuel", "Options: Fuel", "kerosene", "Other value", "Choose a value: Material"),
             "zh": ("燃料", "选项：燃料", "煤油", "其他值", "选择数值：材料")}[lang]
    expect(chip(page, "fuel")).to_contain_text(names[0], timeout=15000)
    expect(chip_button(page, "material")).to_have_attribute("aria-label", names[4])
    # Все чипы «Нужно уточнить» на языке сайта, в том числе поля без записи в словаре (подпись из глоссария)
    chips_text = page.get_by_test_id("clarify-block").locator("[data-clarify-chip]").all_inner_texts()
    assert chips_text and not any(re.search("[А-Яа-яЁё]", c) for c in chips_text), chips_text
    print(lang, "chips:", chips_text)
    chip_button(page, "fuel").click(position={"x": 12, "y": 12})  # центр короткого чипа — «i» глоссария
    expect(page.get_by_test_id("clarify-options")).to_contain_text(names[1])
    expect(listbox(page).get_by_role("option").nth(1)).to_contain_text(names[2])
    expect(listbox(page).get_by_role("option").last).to_have_text(names[3])
    shot(page, f"clarify_1440_{theme}_{lang}.png")
    page.keyboard.press("Enter")  # первый пункт: этанол — в /chat всё равно русская строка для бэкенда
    expect(chip(page, "fuel")).to_have_count(0, timeout=10000)
    wait_chats(page, mock)
    assert mock.chats[-1]["text"] == "топливо: этанол" or mock.chats[-1]["text"] in EXACT, mock.chats[-1]
    assert not errors, errors
    browser.close()
    print("ok", lang)


if __name__ == "__main__":
    EXACT["топливо: этанол"] = ("fuel", "Ethanol")
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run(p, theme, width)
        run_lang(p, "en")
        run_lang(p, "zh", "dark")
    print("OK")
