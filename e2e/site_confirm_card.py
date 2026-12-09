"""T80: карточка «Как я понял» перед расчётом сборки в Лаборатории.

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_confirm_card.py [OUT_DIR]

Мок /chat отдаёт draft.confirm_card по контракту бэкенда (drafts/confirm-card/backend-contract.md, PR mrkriodev/zapusk#38).
Сценарий: карточка из dialog_state (ε = 300 — жёлтый, «60 бар» → 6 МПа, «5 кН» → 5000 Н) → «i» у поля →
«Не спрашивать» (PATCH /settings) → «Исправить» (POST /chat «Исправить», карточка уходит) → «давление 6 мПа» (красный,
«Запустить» нет) → «тяга 0,5 МН, давление 6 МПа» (всё в норме) → «Запустить» → 409 со свежей ревизией → «Запустить» →
POST /chat «Сгенерируй модель» с expected_draft_revision = confirm_card.revision → generation_started.
Глоссарий для «i» — реальные ответы API из e2e/fixtures/param_glossary.<lang>.json.
Скриншоты: компьютер (1440) и телефон (390), светлая и тёмная тема.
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
GLOSSARY = {lang: json.loads((Path(__file__).parent / "fixtures" / f"param_glossary.{lang}.json").read_text(encoding="utf-8"))
            for lang in ("ru", "en", "zh")}
CONV = "c-chamber"
MSG = "Вы ответите «да» или нажмёте «Запустить»"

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
    {"id": "engine_assembly", "label": "ЖРД в сборе", "fields": ENGINE_FIELDS, "result_kind": "cad", "supports_fem": False, "input_policy": "required_fields"},
]}


def field(key, label, value, unit, si_value, si_unit, display, source_text, origin, level="ok", message=None):
    return {"key": key, "label": label, "value": value, "unit": unit, "si_value": si_value, "si_unit": si_unit, "display": display,
            "source_text": source_text, "origin": origin, "level": level, "message": message, "glossary_key": key}


def card(revision, fields, awaiting=True):
    levels = [f["level"] for f in fields]
    status = "invalid" if "invalid" in levels else "atypical" if "atypical" in levels else "ok"
    message = None if status == "invalid" else "Запустить расчёт с этими значениями? Ответьте «да» или нажмите «Запустить»; «Исправить» — вернуться к правке."
    return {"title": "Как я понял", "revision": revision, "status": status, "blocking": status == "invalid", "fields": fields,
            "awaiting_confirmation": awaiting, "skip_allowed": status == "ok", "skip_requested": False, "will_skip": False, "message": message}


def base_fields(thrust=(5000.0, "5000 Н", "5 кН"), pc=(6.0, "6 МПа", "60 бар", "ok", None), eps=(300.0, "300", "степень расширения 300", "atypical",
                                                                                                "Вне типичного диапазона 5–200. Проверьте значение и единицы.")):
    return [
        field("thrust_N", "Тяга", thrust[0], "Н", thrust[0], "Н", thrust[1], thrust[2], "user"),
        field("Pc_MPa", "Давление в камере", pc[0], "МПа", pc[0] * 1e6, "Па", pc[1], pc[2], "user", pc[3], pc[4]),
        field("fuel", "Топливо", "Kerosene", None, None, None, "керосин", None, "previous"),
        field("oxidizer", "Окислитель", "LOX", None, None, None, "жидкий кислород", None, "previous"),
        field("OF_ratio", "Соотношение компонентов", 2.6, None, 2.6, None, "2,6", None, "default"),
        field("expansion_ratio", "Степень расширения сопла", eps[0], None, eps[0], None, eps[1], eps[2], "user", eps[3], eps[4]),
        field("material", "Материал", "Inconel718", None, None, None, "Inconel718", None, "previous"),
    ]


def draft(revision, confirm_card, ready=True):
    # Черновик согласован с карточкой: панель «Спецификация» показывает те же значения
    conditions = {f["key"]: f["value"] for f in confirm_card["fields"]}
    return {"params": {"product_id": "engine_assembly", "engine_conditions": conditions},
            "revision": revision, "confirmed_fields": [f["key"] for f in confirm_card["fields"] if f["origin"] == "user"], "missing_inputs": [], "product_id": "engine_assembly",
            "ready_to_generate": ready, "confirm_card": confirm_card,
            "summary": [{"key": f["key"], "label": f["label"], "value": f["value"], "unit": f["unit"]} for f in confirm_card["fields"]]}


CARD_ATYPICAL = card(3, base_fields())
CARD_INVALID = card(5, base_fields(pc=(0.000000006, "6 мПа", "6 мПа", "invalid",
                                       "6 мПа (миллипаскаль) = 0,006 Па — ниже допустимого 0,1 МПа. Возможно, вы имели в виду 6 МПа? Уточните единицы."),
                                   eps=(150.0, "150", "степень расширения 150", "ok", None)))
CARD_OK = card(6, base_fields(thrust=(500000.0, "500 000 Н", "0,5 МН"), eps=(150.0, "150", "степень расширения 150", "ok", None)))
CARD_OK_FRESH = card(7, CARD_OK["fields"])


class CardMock(SiteMock):
    def __init__(self):
        super().__init__("/tmp/test_chamber.stl")
        self.chats = []
        self.patches = []
        self.skip = False
        self.state = draft(3, CARD_ATYPICAL)
        self.stale_once = True
        self.messages = [
            {"id": "m-1", "conversation_id": CONV, "role": "user", "content": "ЖРД в сборе: тяга 5 кН, давление 60 бар, керосин и кислород, степень расширения 300",
             "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=6)},
            {"id": "m-2", "conversation_id": CONV, "role": "assistant", "content": "Как я понял: тяга 5000 Н ← «5 кН», давление 6 МПа ← «60 бар». " + MSG + ".",
             "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=5)},
        ]

    def reply(self, route, text, state, action="draft_updated", generation=None):
        n = len(self.messages)
        now = datetime.now(timezone.utc)  # реальное время: новые сообщения в ленте после прежних
        user = {"id": f"m-{n + 1}", "conversation_id": CONV, "role": "user", "content": text, "cad_state_id": None, "has_model_params": False, "created_at": iso(now)}
        answer = {"id": f"m-{n + 2}", "conversation_id": CONV, "role": "assistant", "content": state.pop("_answer"), "cad_state_id": None, "has_model_params": False, "created_at": iso(now + timedelta(milliseconds=1))}
        self.messages += [user, answer]
        self.state = state
        return self.ok(route, {"conversation_id": CONV, "request_id": "r", "user_message": user, "assistant_message": answer, "action": action,
                               "knowledge_status": "not_requested", "draft": state, "generation": generation or {}})

    def handle(self, route):
        req = route.request
        url = req.url.split("?")[0]
        path = re.sub(r"^https://zapusk\.io/api", "", url)
        q = dict(p.split("=", 1) for p in req.url.split("?", 1)[1].split("&")) if "?" in req.url else {}
        if path == "/params/glossary":
            lang = q.get("lang", "ru")
            return route.fulfill(status=200, content_type="application/json", headers={"ETag": f'"glossary-2026-12-03.2-{lang}"'},
                                 body=json.dumps(GLOSSARY[lang], ensure_ascii=False))
        if path == "/capabilities":
            return self.ok(route, CAPS)
        if path == "/settings":
            if req.method == "PATCH":
                body = json.loads(req.post_data or "{}")
                self.patches.append(body)
                self.skip = bool(body.get("skip_confirm_card"))
            return self.ok(route, {"skip_confirm_card": self.skip})
        if path == f"/conversations/{CONV}" and req.method == "GET":
            conv = next(c for c in self.convs() if c["id"] == CONV)
            return self.ok(route, {**conv, "messages": self.messages, "current_cad": None, "dialog_state": {"draft": self.state, "generation": {}}})
        if path == f"/conversations/{CONV}/cad":
            return self.ok(route, {"items": [], "current_version": 0})
        if re.fullmatch(r"/conversations/[^/]+/fem", path):
            return self.ok(route, {"items": []})
        if path == "/jobs/job-1":
            return self.ok(route, {"id": "job-1", "conversation_id": CONV, "status": "running", "kind": "cad", "progress": {"step": 1, "total": 4, "label": "Расчёт камеры"},
                                   "result": None, "error": None, "created_at": ago(seconds=1), "started_at": ago(seconds=1), "finished_at": None})
        if path == f"/conversations/{CONV}/chat":
            body = json.loads(req.post_data or "{}")
            self.chats.append(body)
            text = body.get("text", "")
            if text == "Исправить":
                state = draft(4, {**copy.deepcopy(self.state["confirm_card"]), "revision": 4, "awaiting_confirmation": False}, ready=False)
                state["_answer"] = "Хорошо, что изменить? Напишите новое значение, например «давление 6 МПа»."
                return self.reply(route, text, state)
            if "6 мПа" in text:
                state = draft(5, copy.deepcopy(CARD_INVALID), ready=False)
                state["_answer"] = "Как я понял: давление 6 мПа = 0,006 Па ← «6 мПа» — ниже допустимого. Уточните единицы."
                return self.reply(route, text, state)
            if "0,5 МН" in text:
                state = draft(6, copy.deepcopy(CARD_OK))
                state["_answer"] = "Как я понял: тяга 500 000 Н ← «0,5 МН», давление 6 МПа. " + MSG + "."
                return self.reply(route, text, state)
            if text == "Сгенерируй модель":
                if self.stale_once:
                    self.stale_once = False
                    fresh = draft(7, copy.deepcopy(CARD_OK_FRESH))
                    self.state = fresh
                    return route.fulfill(status=409, content_type="application/json",
                                         body=json.dumps({"detail": {"code": "stale_draft", "message": "stale", "draft": fresh}}, ensure_ascii=False))
                state = draft(7, {**copy.deepcopy(CARD_OK_FRESH), "awaiting_confirmation": False})
                state["_answer"] = "Запускаю расчёт сборки."
                return self.reply(route, text, state, action="generation_started",
                                  generation={"active_job_id": "job-1", "active_draft_revision": 7, "launched_draft_revision": 7})
        return super().handle(route)


def cc(page):
    return page.locator("[data-confirm-card]")


def row(page, key_label):
    return cc(page).locator("li[data-level]").filter(has_text=key_label)


def send(page, text):
    box = page.get_by_placeholder("Опишите нужную вам деталь")
    box.fill(text)
    box.press("Enter")


def run(p, theme, width):
    mobile = width < 600
    mock = CardMock()
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=" + CONV)
    tag = f"{width}_{theme}"

    # 1. Карточка из dialog_state: семь строк, жёлтая ε, «60 бар» → 6 МПа и СИ в Па
    expect(cc(page)).to_be_visible(timeout=15000)
    expect(cc(page).get_by_role("heading", name="Как я понял")).to_be_visible()
    expect(cc(page).locator("li[data-level]")).to_have_count(7)
    expect(cc(page)).to_have_attribute("data-status", "atypical")
    expect(row(page, "Степень расширения сопла")).to_have_attribute("data-level", "atypical")
    expect(row(page, "Степень расширения сопла")).to_contain_text("Вне типичного диапазона 5–200")
    expect(row(page, "Давление в камере")).to_contain_text("6 МПа")
    expect(row(page, "Давление в камере")).to_contain_text("вы написали «60 бар»")
    expect(row(page, "Давление в камере")).to_contain_text("в СИ: 6 000 000 Па")
    expect(row(page, "Тяга")).to_contain_text("вы написали «5 кН»")
    expect(row(page, "Тяга")).not_to_contain_text("в СИ")  # внутренняя единица уже СИ
    expect(row(page, "Соотношение компонентов")).to_contain_text("по умолчанию")
    expect(row(page, "Топливо")).to_contain_text("из прошлой версии")
    launch = cc(page).get_by_role("button", name="Запустить")
    expect(launch).to_be_visible()
    expect(cc(page).get_by_role("button", name="Исправить")).to_be_visible()
    # «i» у поля карточки — подсказка из глоссария
    info = cc(page).get_by_role("button", name="Что означает «Давление в камере»")
    info.scroll_into_view_if_needed()
    info.tap() if mobile else info.click()
    expect(page.locator("[data-param-card]")).to_contain_text("Давление газа в камере сгорания")
    page.keyboard.press("Escape")
    expect(page.locator("[data-param-card]")).to_have_count(0)
    page.mouse.move(1, 1)  # курсор не должен оставаться над «i» после перестройки ленты
    cc(page).evaluate("e => e.scrollIntoView({block: 'start'})")
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"confirm_{tag}_atypical.png"))

    # 2. «Не спрашивать» → PATCH /settings
    skip = cc(page).get_by_role("checkbox", name=re.compile("Не спрашивать"))
    expect(skip).not_to_be_checked()
    skip.check()
    expect(skip).to_be_checked()
    page.wait_for_timeout(200)
    assert mock.patches == [{"skip_confirm_card": True}], mock.patches

    # 3. «Исправить» → POST /chat «Исправить», карточка уходит
    fix = cc(page).get_by_role("button", name="Исправить")
    fix.tap() if mobile else fix.click()
    expect(page.get_by_text("Хорошо, что изменить?")).to_be_visible(timeout=10000)
    expect(cc(page)).to_have_count(0)
    assert mock.chats[-1]["text"] == "Исправить" and "expected_draft_revision" not in mock.chats[-1], mock.chats[-1]

    # 4. «6 мПа» — красный, запуск заблокирован
    send(page, "давление 6 мПа, степень расширения 150")
    expect(cc(page)).to_be_visible(timeout=10000)
    expect(cc(page)).to_have_attribute("data-status", "invalid")
    expect(row(page, "Давление в камере")).to_have_attribute("data-level", "invalid")
    expect(row(page, "Давление в камере")).to_contain_text("Уточните единицы")
    expect(cc(page).get_by_role("alert")).to_contain_text("Запуск заблокирован")
    expect(cc(page).get_by_role("button", name="Запустить")).to_have_count(0)
    page.mouse.move(1, 1)  # курсор не должен оставаться над «i» после перестройки ленты
    cc(page).evaluate("e => e.scrollIntoView({block: 'start'})")
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"confirm_{tag}_invalid.png"))

    # 5. «0,5 МН» — всё в норме; «Запустить» → 409 со свежей ревизией → «Запустить» → generation_started
    send(page, "тяга 0,5 МН, давление 6 МПа")
    expect(cc(page)).to_have_attribute("data-status", "ok", timeout=10000)
    expect(row(page, "Тяга")).to_contain_text("500 000 Н")
    expect(row(page, "Тяга")).to_contain_text("вы написали «0,5 МН»")
    expect(cc(page).locator("li[data-level='ok']")).to_have_count(7)
    page.mouse.move(1, 1)  # курсор не должен оставаться над «i» после перестройки ленты
    # На телефоне — низ карточки: кнопки «Исправить» / «Запустить» и «Не спрашивать»
    cc(page).evaluate("(e, m) => e.scrollIntoView({block: m ? 'end' : 'start'})", mobile)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"confirm_{tag}_ok.png"))
    cc(page).get_by_role("button", name="Запустить").click()
    expect(cc(page)).to_contain_text("Ревизия 7", timeout=10000)
    expect(page.get_by_text("Параметры изменились").first).to_be_visible()
    assert mock.chats[-1] == {**mock.chats[-1], "text": "Сгенерируй модель", "expected_draft_revision": 6}, mock.chats[-1]
    cc(page).get_by_role("button", name="Запустить").click()
    expect(page.get_by_text("Запускаю расчёт сборки.")).to_be_visible(timeout=10000)
    expect(cc(page)).to_have_count(0)
    assert mock.chats[-1]["text"] == "Сгенерируй модель" and mock.chats[-1]["expected_draft_revision"] == 7, mock.chats[-1]

    assert not errors, errors
    assert not [u for u in mock.unmatched if not u[1].startswith(("/ideas", "/listings", "/notifications", "/knowledge", "/trial"))], mock.unmatched
    # T186: пока ход в пути, фронт опрашивает этап; мок отвечает «working»
    assert mock.progress_polls and all(p.startswith(f"/conversations/{CONV}/chat/") for p in mock.progress_polls), mock.progress_polls
    browser.close()
    print("ok", tag)


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run(p, theme, width)
    print("OK")
