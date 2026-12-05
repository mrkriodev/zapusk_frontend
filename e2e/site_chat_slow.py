"""T151-7: первый ответ чата после простоя — не «Не удалось получить ответ», а ожидание с пояснением и повтор.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_chat_slow.py [OUT_DIR]

Было: таймаут /chat на фронте 90 с и один повтор только на 502/503; бэкенд ждёт слот LLM до 200 с
(LLM_DIALOG_WAIT_S), nginx обрывает на ~90 с → первый ответ гостя падал с ошибкой.
Сценарии (ru; 1440 и 390, светлая и тёмная):
  1. Ответ держится > 20 с → под «Генерируем ответ...» пояснение «Ответ готовится дольше обычного…»;
     затем 504 от шлюза → фронт сам повторяет с тем же request_id → ответ в ленте, ошибки нет.
  2. Шлюз трижды отвечает 502 → два повтора (всего 3 запроса), после них — ошибка с кнопкой повтора.
"""
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import ARGS, BASE, CardMock, send  # noqa: E402
from site_mock_api import USER  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/chat_slow")
OUT.mkdir(parents=True, exist_ok=True)
TEXT = "Тяга 0,5 МН"
NOTICE = "Ответ готовится дольше обычного"


class SlowMock(CardMock):
    def __init__(self, fails):
        super().__init__()
        self.fails = list(fails)  # статусы шлюза для первых запросов /chat; "hold" — держать ответ
        self.held = []

    def handle(self, route):
        req = route.request
        if req.url.split("?")[0].endswith("/chat") and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            if body.get("text") == TEXT and self.fails:
                self.chats.append(body)
                kind = self.fails.pop(0)
                if kind == "hold":
                    self.held.append(route)
                    return None
                return route.fulfill(status=kind, content_type="text/html", body=f"<html><body>{kind} Bad Gateway</body></html>")
        return super().handle(route)


def page_for(p, mock, theme, width):
    mobile = width < 600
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
    page.goto(BASE + "/")
    expect(page.locator("[data-confirm-card]")).to_be_visible(timeout=15000)
    return browser, page, errors


def slow_then_retry(p, theme, width):
    mock = SlowMock(["hold"])
    browser, page, errors = page_for(p, mock, theme, width)
    send(page, TEXT)
    notice = page.get_by_test_id("chat-slow-notice")
    expect(page.get_by_text("Генерируем ответ...")).to_be_visible(timeout=10000)
    expect(notice).to_have_count(0)
    t0 = time.time()
    expect(notice).to_be_visible(timeout=30000)
    assert time.time() - t0 > 15, "пояснение — только после ~20 с ожидания"
    expect(notice).to_contain_text(NOTICE)
    page.screenshot(path=str(OUT / f"chat_slow_notice_{width}_{theme}.png"), full_page=False)
    # шлюз оборвал держащийся запрос — фронт повторяет сам
    mock.held.pop(0).fulfill(status=504, content_type="text/html", body="<html><body>504 Gateway Time-out</body></html>")
    expect(page.get_by_text("Как я понял: тяга 500 000 Н", exact=False).last).to_be_visible(timeout=15000)
    expect(notice).to_have_count(0)
    expect(page.get_by_text("Не удалось получить ответ", exact=False)).to_have_count(0)
    ids = [c.get("request_id") for c in mock.chats if c.get("text") == TEXT]
    assert len(ids) == 2 and ids[0] == ids[1], f"повтор с тем же request_id: {ids}"
    page.screenshot(path=str(OUT / f"chat_slow_answered_{width}_{theme}.png"), full_page=False)
    assert not errors, errors
    browser.close()


def gateway_down(p):
    mock = SlowMock([502, 502, 502])
    browser, page, errors = page_for(p, mock, "light", 1440)
    send(page, TEXT)
    expect(page.get_by_text("Не удалось получить ответ", exact=False).last).to_be_visible(timeout=20000)
    sent = [c for c in mock.chats if c.get("text") == TEXT]
    assert len(sent) == 3, f"первый запрос и два повтора: {len(sent)}"
    page.screenshot(path=str(OUT / "chat_gateway_down_1440_light.png"), full_page=False)
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                slow_then_retry(p, theme, width)
        gateway_down(p)
    print("ok", OUT)
