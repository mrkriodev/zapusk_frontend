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
  5. Вопрос в Ядро знаний (T185): этап knowledge — «Ищу в Ядре знаний…»; Ядро не ответило
     (knowledge_status=unavailable, options=["Повторить"]) — под ответом кнопка «Повторить»,
     она отправляет «Повторить» (сервер повторяет тот же вопрос); ответ с источниками — кнопки нет.
"""
import copy
import json
import sys
import time
from pathlib import Path

from datetime import datetime, timedelta, timezone

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import ARGS, BASE, CardMock, send  # noqa: E402
from site_mock_api import USER  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/chat_progress")
OUT.mkdir(parents=True, exist_ok=True)
TEXT = "Тяга 0,5 МН"
QUESTION = "Что такое степень расширения сопла?"
SOURCE = {"citation_id": 1, "chunk_id": "c-1", "source": "Сопла ЖРД.pdf", "page": 12, "chapter": "2.1", "excerpt": "Степень расширения — отношение площади среза к площади горла."}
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
            if body.get("text") in (QUESTION, "Повторить"):
                self.chats.append(body)
                if body["text"] == QUESTION and not self.held and self.request_id is None:
                    self.request_id = body.get("request_id")
                    self.t0 = time.time()
                    self.held.append((route, body["text"]))
                    return None
                return self.knowledge(route, body["text"], "grounded", "Степень расширения сопла — отношение площади среза к площади горла [1].", [SOURCE], [])
            if body.get("text") == TEXT and not self.held and self.request_id is None:
                self.chats.append(body)
                self.request_id = body.get("request_id")
                self.t0 = time.time()
                self.held.append(route)
                return None
        return super().handle(route)

    def knowledge(self, route, text, status, answer, sources, options):
        n = len(self.messages)
        now = datetime.now(timezone.utc)
        user = {"id": f"m-{n + 1}", "conversation_id": self.messages[0]["conversation_id"], "role": "user", "content": text,
                "cad_state_id": None, "has_model_params": False, "created_at": now.isoformat()}
        reply = {**user, "id": f"m-{n + 2}", "role": "assistant", "content": answer,
                 "created_at": (now + timedelta(milliseconds=1)).isoformat()}
        self.messages += [user, reply]
        return route.fulfill(status=200, content_type="application/json", body=json.dumps({
            "conversation_id": user["conversation_id"], "request_id": "r", "user_message": user, "assistant_message": reply,
            "action": "reply", "knowledge_status": status, "sources": sources, "options": options,
            "draft": copy.deepcopy(self.state), "generation": {}}, ensure_ascii=False))

    def release_unavailable(self):
        route, text = self.held.pop(0)
        self.knowledge(route, text, "unavailable", "Ядро знаний сейчас не ответило. Нажмите «Повторить», чтобы задать вопрос ещё раз.", [], ["Повторить"])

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
    page.goto(BASE + "/lab?conversation=c-chamber")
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


def knowledge_retry(p, theme, width):
    mock = ProgressMock("knowledge")
    browser, page, errors = page_for(p, mock, theme, width)
    send(page, QUESTION)
    expect(page.get_by_test_id("chat-progress")).to_contain_text("Ищу в Ядре знаний…", timeout=10000)
    page.screenshot(path=str(OUT / f"knowledge_stage_{width}_{theme}.png"), full_page=False)
    mock.release_unavailable()
    retry = page.get_by_test_id("knowledge-retry")
    expect(retry).to_be_visible(timeout=10000)
    expect(retry).to_have_text("Повторить")
    retry.scroll_into_view_if_needed()
    page.screenshot(path=str(OUT / f"knowledge_unavailable_{width}_{theme}.png"), full_page=False)
    retry.click()
    expect(page.get_by_text("отношение площади среза к площади горла [1]", exact=False).last).to_be_visible(timeout=10000)
    texts = [c.get("text") for c in mock.chats]
    assert texts == [QUESTION, "Повторить"], texts
    ids = [c.get("request_id") for c in mock.chats]
    assert ids[0] != ids[1], "повтор — новый ход с новым request_id"
    expect(page.get_by_test_id("knowledge-retry")).to_have_count(0)
    expect(page.get_by_text("Источники из ядра знаний (1)")).to_be_visible()
    page.screenshot(path=str(OUT / f"knowledge_retried_{width}_{theme}.png"), full_page=False)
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
        for theme in ("light", "dark"):
            for width in (1440, 390):
                knowledge_retry(p, theme, width)
    print("ok", OUT)
