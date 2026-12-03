"""T76: подсказки «i» к параметрам генерации в Лаборатории (глоссарий параметров).

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_glossary_screens.py [OUT_DIR]

Мок GET /params/glossary строится по e2e/fixtures/param_glossary.json (данные Исследователя):
ключи PARAMETERS и полей деталей, ETag по version и языку, 304 на If-None-Match.
Проверяет: «i» в «Спецификации», «Параметрах модели» и уточняющем вопросе чата; наведение с задержкой 300 мс,
клик, Escape (окно «Параметры» остаётся открытым), касание снаружи на телефоне, карточка не выходит за экран,
нет ключа — нет «i», язык сайта и перезапрос при смене языка, 304 после перезагрузки, ссылка в RAG-чат.
Скриншоты 1440 и 390 в светлой и тёмной теме.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock, ago  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
LANG_BTN = re.compile(r"^(Язык интерфейса|Interface language|界面语言)")
SOURCE = json.loads((Path(__file__).parent / "fixtures" / "param_glossary.json").read_text(encoding="utf-8"))
CONV = "c-nozzle"


def pick(value, lang):
    """В файле версии .2 unit/typical/default — объекты {ru,en,zh}, в первой версии — строки."""
    if isinstance(value, dict):
        return value.get(lang)
    return value


def glossary(lang):
    titles = {s["registry_id"]: s["title"] for s in SOURCE["sources"].values()}
    items = {}
    for group in ("parameters", "component_fields"):
        for key, item in SOURCE[group].items():
            items[key] = {"text": item[lang], "unit": pick(item.get("unit"), lang), "typical": pick(item.get("typical"), lang),
                          "default": pick(item.get("default"), lang),
                          "sources": [{"registry_id": r, "title": titles.get(r)} for r in item.get("sources", [])]}
    # Поле «custom_note» нарочно без описания: у него «i» быть не должно
    return {"version": SOURCE["version"], "lang": lang, "items": items}


NOZZLE_FIELDS = [
    {"key": "throat_diameter", "label": "Входной диаметр", "type": "number", "required": True, "unit": "мм", "minimum": 1, "maximum": 500},
    {"key": "exit_diameter", "label": "Выходной диаметр", "type": "number", "required": True, "unit": "мм", "minimum": 1, "maximum": 1500},
    {"key": "height", "label": "Длина", "type": "number", "required": True, "unit": "мм"},
    {"key": "wall_thickness", "label": "Толщина стенки", "type": "number", "required": False, "unit": "мм"},
    {"key": "custom_note", "label": "Примечание", "type": "string", "required": False},
]
ENGINE_FIELDS = [
    {"key": "thrust_N", "label": "Тяга", "type": "number", "required": True, "unit": "Н", "minimum": 1},
    {"key": "Pc_MPa", "label": "Давление в камере", "type": "number", "required": True, "unit": "МПа", "minimum": 0.1, "maximum": 50},
    {"key": "fuel", "label": "Горючее", "type": "enum", "required": True, "options": ["Methane", "Kerosene", "LH2"]},
    {"key": "oxidizer", "label": "Окислитель", "type": "enum", "required": True, "options": ["LOX", "NTO"]},
    {"key": "material", "label": "Материал", "type": "enum", "required": False, "options": ["CuCrZr", "Inconel718"]},
    {"key": "expansion_ratio", "label": "Степень расширения сопла", "type": "number", "required": False},
    {"key": "OF_ratio", "label": "Соотношение компонентов O/F", "type": "number", "required": False},
]
CAPS = {"products": [
    {"id": "nozzle", "label": "Сопло Лаваля", "fields": NOZZLE_FIELDS + ENGINE_FIELDS, "result_kind": "cad", "supports_fem": False, "input_policy": "dimensions_or_engine_conditions"},
    {"id": "engine_assembly", "label": "ЖРД в сборе", "fields": ENGINE_FIELDS, "result_kind": "cad", "supports_fem": False, "input_policy": "required_fields"},
]}
CAD = {"id": "cad-1", "conversation_id": CONV, "message_id": "m-2", "version": 1, "params": {"product_id": "nozzle"},
       "files": {"stl": "/files/nozzle.stl", "step": "/files/nozzle.step", "model_params": "/files/nozzle.json"}, "created_at": ago(hours=3)}
MESSAGES = [
    {"id": "m-1", "conversation_id": CONV, "role": "user", "content": "Сопло Лаваля под тягу 2 кН, давление в камере 3 МПа, входной диаметр 20 мм", "cad_state_id": None, "has_model_params": False, "created_at": ago(hours=4)},
    {"id": "m-2", "conversation_id": CONV, "role": "assistant", "content": "Готова первая версия сопла.", "cad_state_id": "cad-1", "has_model_params": False, "created_at": ago(hours=3)},
    {"id": "m-3", "conversation_id": CONV, "role": "user", "content": "Сделай сопло длиннее под вакуум", "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=5)},
    {"id": "m-4", "conversation_id": CONV, "role": "assistant", "content": "Уточните, пожалуйста: какой нужен выходной диаметр и длина сопла? Если не знаете, могу подобрать по степени расширения.", "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=4)},
]
DRAFT = {"params": {"product_id": "nozzle", "component_params": {"throat_diameter": 20}, "engine_conditions": {"thrust_N": 2000, "Pc_MPa": 3, "fuel": "Methane", "oxidizer": "LOX"}},
         "revision": 3, "confirmed_fields": ["throat_diameter", "thrust_N", "Pc_MPa"], "missing_inputs": ["exit_diameter", "height", "expansion_ratio"],
         "product_id": "nozzle", "ready_to_generate": False}
MODEL_PARAMS = {
    "component_params": {"throat_diameter": 20, "exit_diameter": 56, "height": 80, "wall_thickness": 2},
    "engine_conditions": {"thrust_N": 2000, "Pc_MPa": 3, "fuel": "Methane", "oxidizer": "LOX", "expansion_ratio": 8, "cooling_channels": {"n": 32, "width_mm": 1.2}},
    "physics": {"T_flame_K": 3510, "Isp_vac_s": 331},
    "meta": {"component": "nozzle", "units": "mm", "version": 1},
}


class LabMock(SiteMock):
    def __init__(self):
        super().__init__("/tmp/test_chamber.stl")
        self.glossary_calls = []  # (lang, If-None-Match, status)
        self.rag = []

    def convs(self):
        items = super().convs()
        return sorted(items, key=lambda c: c["id"] != CONV)

    def handle(self, route):
        req = route.request
        url = req.url.split("?")[0]
        path = re.sub(r"^https://zapusk\.io/api", "", url)
        q = dict(p.split("=", 1) for p in req.url.split("?", 1)[1].split("&")) if "?" in req.url else {}
        if path == "/params/glossary":
            lang = q.get("lang", "ru")
            etag = f'"glossary-{SOURCE["version"]}-{lang}"'
            sent = req.headers.get("if-none-match")
            status = 304 if sent == etag else 200
            self.glossary_calls.append((lang, sent, status))
            if status == 304:
                return route.fulfill(status=304, headers={"ETag": etag, "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "ETag"})
            return route.fulfill(status=200, content_type="application/json", headers={"ETag": etag, "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "ETag"},
                                 body=json.dumps(glossary(lang), ensure_ascii=False))
        if path == "/capabilities":
            return self.ok(route, CAPS)
        if path == f"/conversations/{CONV}" and req.method == "GET":
            conv = next(c for c in self.convs() if c["id"] == CONV)
            return self.ok(route, {**conv, "messages": MESSAGES, "current_cad": CAD, "dialog_state": {"draft": DRAFT, "generation": {}}})
        if path == f"/conversations/{CONV}/cad":
            return self.ok(route, {"items": [CAD], "current_version": 1})
        if path == f"/conversations/{CONV}/cad/1/download" and q.get("format") == "model_params":
            return self.ok(route, MODEL_PARAMS)
        if re.fullmatch(r"/conversations/[^/]+/fem", path):
            return self.ok(route, {"items": []})
        if path == "/rag/ask":
            self.rag.append(json.loads(req.post_data or "{}"))
            return self.ok(route, {"answer": "Степень расширения сопла — отношение площади среза к площади горла [1].", "knowledge_status": "grounded", "sources": []})
        return super().handle(route)


def chat_info(page, name):
    return page.get_by_role("list").filter(has_text="Сопло Лаваля под тягу").get_by_role("button", name=f"Что означает «{name}»")


def card(page):
    return page.locator("[data-param-card]")


def inside_viewport(page):
    box = card(page).bounding_box()
    vw = page.viewport_size["width"]
    vh = page.viewport_size["height"]
    assert box and box["x"] >= 0 and box["y"] >= 0 and box["x"] + box["width"] <= vw and box["y"] + box["height"] <= vh, (box, vw, vh)


def open_lab(ctx, mock, theme):
    page = ctx.new_page()
    page.add_init_script(f"localStorage.setItem('zapusk.theme','{theme}')")
    mock.install(page)
    page.goto(BASE + "/")
    expect(page.get_by_text("Уточните, пожалуйста").first).to_be_visible(timeout=15000)
    return page


def run(p, theme, width):
    mobile = width < 600
    mock = LabMock()
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = open_lab(ctx, mock, theme)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    tag = f"{width}_{theme}"

    # 1. Уточняющий вопрос чата: параметры, которых не хватает, с «i»
    expect(page.get_by_text("Нужно уточнить").first).to_be_visible()
    btn = chat_info(page, "Выходной диаметр")
    expect(btn).to_be_visible()
    if mobile:
        btn.tap()
    else:
        btn.hover()
        page.wait_for_timeout(120)
        assert card(page).count() == 0, "карточка открылась раньше 300 мс"
        page.wait_for_timeout(400)
    expect(card(page)).to_be_visible()
    expect(card(page)).to_have_attribute("role", "dialog")
    expect(card(page)).to_contain_text("Диаметр среза сопла")
    expect(card(page).get_by_role("link", name="Подробнее в ядре знаний")).to_be_visible()
    inside_viewport(page)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"chat_{tag}.png"))
    if mobile:
        page.mouse.click(5, 300)  # касание снаружи
        page.touchscreen.tap(5, 300)
    else:
        page.mouse.move(width - 5, 5)
    expect(card(page)).to_have_count(0)

    # 2. «Спецификация»
    if mobile:
        page.get_by_role("tab", name="Спецификация").tap()
    spec = page.get_by_role("complementary", name="Спецификация")
    expect(spec.get_by_text("Условия двигателя")).to_be_visible()
    # нет ключа в глоссарии — нет «i»
    expect(spec.get_by_text("Примечание")).to_be_visible()
    assert page.get_by_role("button", name="Что означает «Примечание»").count() == 0
    sbtn = spec.get_by_role("button", name="Что означает «Давление в камере»")
    if mobile:
        sbtn.tap()
    else:
        sbtn.click()  # клик закрепляет карточку
        page.mouse.move(width - 5, 5)
        page.wait_for_timeout(400)
    expect(card(page)).to_be_visible()
    expect(card(page)).to_contain_text("Типично")
    inside_viewport(page)
    assert spec.locator("[id^='spec-edit-']").count() == 0, "нажатие «i» не должно открывать правку значения"
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"spec_{tag}.png"))
    page.keyboard.press("Escape")
    expect(card(page)).to_have_count(0)

    # 3. «Параметры» модели (окно <dialog>): карточка поверх окна, Escape закрывает только её
    if mobile:
        page.get_by_role("tab", name="Диалог").tap()
    page.get_by_role("button", name="Параметры").first.click()
    dialog = page.get_by_role("dialog", name=re.compile("Параметры модели"))
    expect(dialog).to_be_visible()
    expect(dialog.get_by_text("Выходной диаметр").first).to_be_visible()
    # расчётные показатели без описания в глоссарии — без «i»
    assert dialog.get_by_role("button", name=re.compile("Температура пламени")).count() == 0
    pbtn = dialog.get_by_role("button", name="Что означает «Степень расширения сопла»")
    pbtn.scroll_into_view_if_needed()
    if mobile:
        pbtn.tap()
    else:
        dialog.get_by_text("Степень расширения").first.hover()  # наведение на название
        page.wait_for_timeout(450)
    expect(card(page)).to_be_visible()
    expect(card(page)).to_contain_text("По умолчанию")
    inside_viewport(page)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"params_{tag}_ratio.png"))
    page.keyboard.press("Escape")
    expect(card(page)).to_have_count(0)
    expect(dialog).to_be_visible()

    # Вложенные параметры: «Каналы охлаждения» раскрыты, с названиями и «i», без сырого ключа и «Объект»
    expect(dialog.get_by_text("Каналы охлаждения")).to_be_visible()
    assert dialog.get_by_text("cooling_channels").count() == 0 and dialog.get_by_text("Объект", exact=True).count() == 0
    cbtn = dialog.get_by_role("button", name="Что означает «Количество каналов»")
    expect(dialog.get_by_text("Ширина канала (мм)")).to_be_visible()
    cbtn.scroll_into_view_if_needed()
    if mobile:
        cbtn.tap()
    else:
        cbtn.click()
    expect(card(page)).to_contain_text("Число каналов охлаждения по окружности стенки")
    inside_viewport(page)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"params_{tag}.png"))
    page.keyboard.press("Escape")
    expect(card(page)).to_have_count(0)

    if width == 1440 and theme == "light":
        # Клавиатура: Enter на «i» открывает карточку и переводит фокус в неё
        pbtn.focus()
        page.keyboard.press("Enter")
        expect(card(page)).to_be_focused()
        page.keyboard.press("Escape")
        expect(pbtn).to_be_focused()
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)

        # Кэш и ETag: после перезагрузки — If-None-Match и 304
        assert mock.glossary_calls[0][0] == "ru" and mock.glossary_calls[0][2] == 200, mock.glossary_calls
        mock.glossary_calls.clear()
        page.reload()
        expect(chat_info(page, "Выходной диаметр")).to_be_visible(timeout=15000)
        assert mock.glossary_calls and mock.glossary_calls[0][1] == f'"glossary-{SOURCE["version"]}-ru"' and mock.glossary_calls[0][2] == 304, mock.glossary_calls

        # Смена языка: глоссарий перезапрашивается на новом языке, карточка на английском
        mock.glossary_calls.clear()
        page.get_by_role("button", name=LANG_BTN).first.click()
        en_btn = page.get_by_role("complementary", name="Specification").get_by_role("button", name=re.compile("^What “Chamber pressure|^What “Давление в камере"))
        expect(en_btn).to_be_visible(timeout=10000)
        assert any(lang == "en" for lang, _, _ in mock.glossary_calls), mock.glossary_calls
        en_btn.click()
        expect(card(page)).to_contain_text("Gas pressure in the combustion chamber")
        expect(card(page).get_by_role("link", name="More in the knowledge core")).to_be_visible()
        page.screenshot(path=str(OUT / f"spec_{tag}_en.png"))
        page.keyboard.press("Escape")
        page.get_by_role("button", name=LANG_BTN).first.click()  # en → zh
        page.get_by_role("button", name=LANG_BTN).first.click()  # zh → ru
        expect(page.get_by_text("Нужно уточнить").first).to_be_visible(timeout=10000)

        # «Подробнее в ядре знаний» → RAG-чат с вопросом о параметре
        chat_info(page, "Выходной диаметр").click()
        card(page).get_by_role("link", name="Подробнее в ядре знаний").click()
        expect(page).to_have_url(re.compile(r"/knowledge$"))
        expect(page.get_by_text("Что такое выходной диаметр в ЖРД?")).to_be_visible(timeout=10000)
        expect(page.get_by_text("Степень расширения сопла — отношение")).to_be_visible()
        assert mock.rag and mock.rag[0]["query"] == "Что такое выходной диаметр в ЖРД?", mock.rag

    assert not errors, errors
    assert not [u for u in mock.unmatched if not u[1].startswith(("/ideas", "/listings", "/notifications", "/knowledge"))], mock.unmatched
    browser.close()
    print("ok", tag)


with sync_playwright() as p:
    for theme in ("light", "dark"):
        for width in (1440, 390):
            run(p, theme, width)
print("OK")
