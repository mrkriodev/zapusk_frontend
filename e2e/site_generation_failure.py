"""T207 (d46): неудачная генерация видна в чате после перезагрузки, с кнопкой «Исправить параметры».

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_generation_failure.py [OUT_DIR]

Бэкенд (mrkriodev/zapusk#257) пишет при сбое задания assistant-сообщение с полем generation_failure,
content — понятная причина. Сценарий: GET /conversations/{id} отдаёт такое сообщение (задание e161a4d8,
маршрут systems, ТНА) → в ленте блок «Ошибка генерации» с причиной, а не обычный ответ → «Исправить
параметры» открывает «Спецификацию» (компьютер: панель закрыта крестиком и открывается снова; телефон:
вкладка «Спецификация»). Обычное сообщение ассистента кнопки не получает.
Скриншоты: компьютер (1440) и телефон (390), светлая и тёмная тема.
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
CONV = "c-systems"
REASON = ("Не удалось построить модель: сбой на этапе «Турбонасосный агрегат». Причина: ТНА: размеры насосной секции "
          "не оставляют полости. Проверьте размеры камеры и сопла (радиус и длина камеры, коэффициент сжатия, степень "
          "расширения) или уберите явные размеры, чтобы их рассчитала Лаборатория.")
ENGINE_FIELDS = [
    {"key": "thrust_N", "label": "Тяга", "type": "number", "required": True, "unit": "Н", "minimum": 1},
    {"key": "Pc_MPa", "label": "Давление в камере", "type": "number", "required": True, "unit": "МПа", "minimum": 0.1, "maximum": 50},
]
CAPS = {"products": [{"id": "engine_assembly", "label": "ЖРД в сборе", "fields": ENGINE_FIELDS, "result_kind": "cad",
                      "supports_fem": False, "input_policy": "required_fields"}]}
DRAFT = {"params": {"product_id": "engine_assembly", "engine_conditions": {"thrust_N": 5000.0, "Pc_MPa": 6.0}},
         "revision": 4, "confirmed_fields": ["thrust_N", "Pc_MPa"], "missing_inputs": [], "product_id": "engine_assembly",
         "ready_to_generate": True, "confirm_card": None,
         "summary": [{"key": "thrust_N", "label": "Тяга", "value": 5000.0, "unit": "Н"},
                     {"key": "Pc_MPa", "label": "Давление в камере", "value": 6.0, "unit": "МПа"}]}


def msg(i, role, content, minutes, **extra):
    return {"id": f"m-{i}", "conversation_id": CONV, "role": role, "content": content, "cad_state_id": None,
            "has_model_params": False, "created_at": ago(minutes=minutes), **extra}


class FailureMock(SiteMock):
    def __init__(self):
        super().__init__("/tmp/test_chamber.stl")
        self.messages = [
            msg(1, "user", "ЖРД в сборе с ТНА: тяга 5 кН, давление 60 бар", 6),
            msg(2, "assistant", "Запускаю расчёт сборки.", 5),
            msg(3, "assistant", REASON, 1, generation_failure={"job_id": "e161a4d8", "stage": "turbopump", "failure_code": "geometry_fail"}),
        ]

    def handle(self, route):
        req = route.request
        path = re.sub(r"^https://zapusk\.io/api", "", req.url.split("?")[0])
        if path == "/capabilities":
            return self.ok(route, CAPS)
        if path == f"/conversations/{CONV}" and req.method == "GET":
            conv = next(c for c in self.convs() if c["id"] == CONV)
            return self.ok(route, {**conv, "messages": self.messages, "current_cad": None,
                                   "dialog_state": {"draft": DRAFT, "generation": {}}})
        if path == f"/conversations/{CONV}/cad":
            return self.ok(route, {"items": [], "current_version": 0})
        if re.fullmatch(r"/conversations/[^/]+/fem", path):
            return self.ok(route, {"items": []})
        return super().handle(route)

    def convs(self):
        items = super().convs()
        if not any(c["id"] == CONV for c in items):
            items = [{"id": CONV, "title": "ЖРД с ТНА", "user_id": "u:" + USER["id"], "current_version": None,
                      "created_at": ago(minutes=7), "updated_at": ago(minutes=1), "message_count": len(self.messages)}] + items
        return items


def run(p, theme, width):
    mobile = width < 600
    mock = FailureMock()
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

    failure = page.locator("[data-generation-failure]")
    expect(failure).to_have_count(1, timeout=15000)
    expect(failure.get_by_role("alert")).to_contain_text("Ошибка генерации")
    expect(failure).to_contain_text("сбой на этапе «Турбонасосный агрегат»")
    expect(failure).to_contain_text("ТНА: размеры насосной секции не оставляют полости")
    expect(failure).not_to_contain_text("generation_failed")
    expect(page.get_by_text("Запускаю расчёт сборки.")).to_be_visible()
    fix = failure.get_by_role("button", name="Исправить параметры")
    expect(fix).to_be_visible()
    expect(page.get_by_role("button", name="Исправить параметры")).to_have_count(1)  # у обычного ответа кнопки нет
    failure.evaluate("e => e.scrollIntoView({block: 'center'})")
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"genfail_{tag}.png"))

    spec = page.locator("aside[aria-label='Спецификация']")
    if mobile:
        expect(spec).to_be_hidden()
    else:
        spec.get_by_role("button", name=re.compile("Закрыть")).first.click()
        expect(spec).to_be_hidden()
    fix.tap() if mobile else fix.click()
    expect(spec).to_be_visible()
    expect(spec).to_be_focused()
    if mobile:
        expect(page.get_by_role("tab", name="Спецификация")).to_have_attribute("aria-selected", "true")
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"genfail_{tag}_spec.png"))

    assert not errors, errors
    browser.close()
    print("ok", tag)


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run(p, theme, width)
    print("OK")
