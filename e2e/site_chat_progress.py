"""T186: этапы ответа ИИ под индикатором ожидания вместо одного «Генерируем ответ...».

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_chat_progress.py [OUT_DIR]

Пока POST /chat держится, фронт раз в 1,5 с опрашивает
GET /v1/conversations/{id}/chat/{request_id}/progress (тот же request_id, что ушёл в /chat).
Сценарии (ru; 1440 и 390, светлая и тёмная):
  1. queued(2) → model → applying: подписи «В очереди к модели (2)…», «Модель формирует ответ…»,
     «Обновляю черновик…» и секунды; ответ пришёл — индикатор исчез, опрос прекратился.
  2. Быстрый путь (parsing, без модели): пояснения «Первый ответ после перерыва» нет даже через 20 с.
  3. Промах воркера ({stage: "working", known: false}) и ошибка эндпоинта (500) — прежний текст «Генерируем ответ...».
  4. en/zh: подписи этапов переведены.
"""
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import ARGS, BASE, CardMock, send  # noqa: E402
from site_mock_api import USER  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/chat_progress")
OUT.mkdir(parents=True, exist_ok=True)
TEXT = "Тяга 0,5 МН"
PLACEHOLDER = {"en": "Describe the part you need", "zh": "描述您需要的零件"}


class ProgressMock(CardMock):
    def __init__(self, stage="queued", status=200):
        super().__init__()
        self.stage = stage
        self.status = status
        self.held = []
        self.polls = []
        self.request_id = None
        self.t0 = time.time()

    def progress(self):
        known = self.stage != "working"
        body = {"stage": self.stage, "elapsed_s": round(time.time() - self.t0, 1) if known else None,
                "stages": ["received", self.stage] if known else [], "known": known}
        if self.stage == "queued":
            body["queue_position"] = 2
        return body

    def handle(self, route):
        req = route.request
        path = req.url.split("?")[0]
        if path.endswith("/progress") and req.method == "GET":
            self.polls.append(path.rsplit("/", 2)[-2])
            if self.status != 200:
                return route.fulfill(status=self.status, content_type="application/json", body='{"detail":"boom"}')
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(self.progress()))
        if path.endswith("/chat") and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            if body.get("text") == TEXT and not self.held and self.request_id is None:
                self.chats.append(body)
                self.request_id = body.get("request_id")
                self.t0 = time.time()
                self.held.append(route)
                return None
        return super().handle(route)

    def release(self):
        # повтор с тем же request_id после 503 llm_busy — ход доходит до обычного мока
        self.held.pop(0).fulfill(status=503, content_type="application/json",
                                 body=json.dumps({"detail": {"code": "llm_busy", "message": "Модель занята", "retry_after_s": 1}}))


def page_for(p, mock, theme, width, lang="ru"):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/")
    expect(page.locator("[data-confirm-card]")).to_be_visible(timeout=15000)
    return browser, page, errors


def stages(p, theme, width):
    mock = ProgressMock("queued")
    browser, page, errors = page_for(p, mock, theme, width)
    send(page, TEXT)
    label = page.get_by_test_id("chat-progress")
    expect(label).to_contain_text("В очереди к модели (2)…", timeout=10000)
    expect(label).to_contain_text(" с", timeout=5000)
    assert mock.polls and set(mock.polls) == {mock.request_id}, f"опрос с request_id хода: {set(mock.polls)} != {mock.request_id}"
    page.screenshot(path=str(OUT / f"progress_queued_{width}_{theme}.png"), full_page=False)
    mock.stage = "model"
    expect(label).to_contain_text("Модель формирует ответ…", timeout=5000)
    page.screenshot(path=str(OUT / f"progress_model_{width}_{theme}.png"), full_page=False)
    mock.stage = "applying"
    expect(label).to_contain_text("Обновляю черновик…", timeout=5000)
    mock.release()
    expect(page.get_by_text("Как я понял: тяга 500 000 Н", exact=False).last).to_be_visible(timeout=15000)
    expect(label).to_have_count(0)
    page.wait_for_timeout(1000)  # запрос, ушедший до ответа, может завершиться позже
    n = len(mock.polls)
    page.wait_for_timeout(3500)
    assert len(mock.polls) == n, f"после ответа опрос прекращается: {n} → {len(mock.polls)}"
    assert not errors, errors
    browser.close()


def fast_no_slow_notice(p):
    mock = ProgressMock("parsing")
    browser, page, errors = page_for(p, mock, "light", 1440)
    send(page, TEXT)
    expect(page.get_by_test_id("chat-progress")).to_contain_text("Разбираю сообщение…", timeout=10000)
    page.wait_for_timeout(22000)
    expect(page.get_by_test_id("chat-slow-notice")).to_have_count(0)
    page.screenshot(path=str(OUT / "progress_fast_1440_light.png"), full_page=False)
    mock.release()
    expect(page.get_by_text("Как я понял: тяга 500 000 Н", exact=False).last).to_be_visible(timeout=15000)
    assert not errors, errors
    browser.close()


def fallback(p, stage, status):
    mock = ProgressMock(stage, status)
    browser, page, errors = page_for(p, mock, "light", 1440)
    send(page, TEXT)
    label = page.get_by_test_id("chat-progress")
    expect(label).to_have_text("Генерируем ответ...", timeout=10000)
    page.wait_for_timeout(3500)
    assert mock.polls, "опрос шёл"
    expect(label).to_have_text("Генерируем ответ...")
    mock.release()
    expect(page.get_by_text("Не удалось получить ответ", exact=False)).to_have_count(0)
    assert not errors, errors
    browser.close()


def translated(p, lang, expected):
    mock = ProgressMock("model")
    browser, page, errors = page_for(p, mock, "light", 1440, lang)
    box = page.get_by_placeholder(PLACEHOLDER[lang])
    box.fill(TEXT)
    box.press("Enter")
    expect(page.get_by_test_id("chat-progress")).to_contain_text(expected, timeout=10000)
    page.screenshot(path=str(OUT / f"progress_model_1440_{lang}.png"), full_page=False)
    mock.release()
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                stages(p, theme, width)
        fast_no_slow_notice(p)
        fallback(p, "working", 200)
        fallback(p, "queued", 500)
        translated(p, "en", "The model is writing a reply…")
        translated(p, "zh", "模型正在生成回复…")
    print("ok", OUT)
