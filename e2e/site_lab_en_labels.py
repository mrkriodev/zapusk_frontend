"""T151-15: на en/zh Лаборатория и /knowledge не показывают русские подписи и ошибки с бэкенда.

    BASE=http://localhost:4173 python3 e2e/site_lab_en_labels.py [OUT_DIR]

Мок как на prod: /capabilities и draft.summary с русскими подписями («ЖРД в сборе», «Давление в камере»),
служебный ответ диалога «Черновик обновлён.», /rag/ask → 502 (nginx) и 429 rag_queue_full с русским detail.
Проверки: название изделия, подписи полей и summary — на языке сайта (по id и ключу глоссария),
ответ «Черновик обновлён.» переведён, ошибки /knowledge — по коду и статусу. На ru всё по-прежнему по-русски.
Скриншоты: en 1440 светлая, zh 390 тёмная, ru 1440 светлая; /knowledge en 1440.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_confirm_card as cc  # noqa: E402
from site_mock_api import USER, ago  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
SUFFIX = os.environ.get("SHOT_SUFFIX", "")
CHECK = os.environ.get("CHECK", "1") != "0"

TEXTS = {
    "en": {"product": "Complete LRE", "updated": "Draft updated.", "pc": "Chamber pressure",
           "rag502": "The server did not prepare an answer in time", "rag429": "The knowledge core request queue is full. Try again in 30 s."},
    "zh": {"product": "液体火箭发动机总成", "updated": "草稿已更新。", "pc": None,
           "rag502": "服务器未能及时准备好回答", "rag429": "知识核心请求队列已满。请在 30 秒后重试。"},
    "ru": {"product": "ЖРД в сборе", "updated": "Черновик обновлён.", "pc": "Давление в камере",
           "rag502": "Сервер не успел подготовить ответ", "rag429": "Очередь запросов к ядру знаний заполнена. Повторите через 30 с."},
}
REACT_INPUT = "() => { const i = document.querySelector('main form input'); return !!i && Object.keys(i).some((k) => k.startsWith('__reactFiber')); }"
RU_LEAKS = ["ЖРД в сборе", "Черновик обновл", "Давление в камере", "Степень расширения сопла", "Сервер вернул ошибку",
            "Очередь запросов к базе знаний"]


class Mock(cc.CardMock):
    def __init__(self, lang):
        super().__init__()
        self.state = cc.draft(6, cc.CARD_OK)
        self.rag = []
        user_text = {"en": "Thrust 0.5 MN, pressure 6 MPa", "zh": "推力 0.5 MN，压力 6 MPa", "ru": "тяга 0,5 МН, давление 6 МПа"}[lang]
        self.messages = [
            {"id": "m-1", "conversation_id": cc.CONV, "role": "user", "content": user_text,
             "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=6)},
            {"id": "m-2", "conversation_id": cc.CONV, "role": "assistant", "content": "Черновик обновлён.",
             "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=5)},
        ]

    def handle(self, route):
        req = route.request
        if "/rag/ask" in req.url:
            self.rag.append(req.post_data)
            if len(self.rag) == 1:
                return route.fulfill(status=502, content_type="text/html", body="<html>502 Bad Gateway</html>")
            return route.fulfill(status=429, content_type="application/json", headers={"Retry-After": "30"},
                                 body=json.dumps({"detail": {"code": "rag_queue_full", "message": "Очередь запросов к базе знаний заполнена. Повторите позже.",
                                                             "retry_after_s": 30}}, ensure_ascii=False))
        return super().handle(route)


def context(p, lang, theme, width):
    mobile = width < 600
    browser = p.chromium.launch(args=cc.ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale={"ru": "ru-RU", "en": "en-US", "zh": "zh-CN"}[lang],
                              timezone_id="Europe/Moscow", has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    return browser, ctx


def shot(page, name):
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"{name}{SUFFIX}.png"))
    print("saved", OUT / f"{name}{SUFFIX}.png")


def lab(p, lang, theme, width):
    mock = Mock(lang)
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    tx = TEXTS[lang]
    expect(page.locator("[data-confirm-card]")).to_be_visible(timeout=20000)
    if CHECK:
        expect(page.get_by_text(tx["product"]).first).to_be_attached()
        expect(page.get_by_text(tx["updated"], exact=True)).to_be_visible()
        if tx["pc"]:
            expect(page.get_by_text(tx["pc"]).first).to_be_attached()
        if lang != "ru":
            page.wait_for_timeout(500)
            body = page.locator("body").inner_text()
            leaks = [s for s in RU_LEAKS if s in body]
            assert not leaks, (lang, leaks)
            if width >= 1024:   # на телефоне «Спецификация» — отдельная вкладка
                spec = page.locator("aside").last.inner_text()
                assert "МПа" not in spec and " Н" not in spec, spec
        assert not errors, errors
    shot(page, f"t151-15_lab-{lang}-{width}-{theme}")
    browser.close()


def knowledge(p, lang, theme, width):
    mock = Mock(lang)
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/knowledge")
    box = page.locator("main form input").first
    expect(box).to_be_visible(timeout=20000)
    # /knowledge пререндерится: до монтирования React (на en/zh — после загрузки словарей) видно статичное поле из HTML.
    # Ввод и Enter в него теряются — React заменяет DOM, запроса /rag/ask нет. Ждём поле, созданное React.
    page.wait_for_function(REACT_INPUT, timeout=20000)
    tx = TEXTS[lang]
    for n, want in ((1, tx["rag502"]), (2, tx["rag429"])):
        box.fill("Inconel 718 SLM")
        box.press("Enter")
        if CHECK:
            alert = page.get_by_text(re.compile(re.escape(want)))
            expect(alert.first).to_be_visible(timeout=20000)
            print(lang, n, "→", alert.first.inner_text())
        else:
            page.wait_for_timeout(3000)
    if CHECK:
        assert len(mock.rag) == 2, mock.rag
        if lang != "ru":
            body = page.locator("body").inner_text()
            leaks = [s for s in RU_LEAKS if s in body]
            assert not leaks, (lang, leaks)
        assert not errors, errors
    shot(page, f"t151-15_knowledge-{lang}-{width}-{theme}")
    browser.close()


with sync_playwright() as p:
    lab(p, "en", "light", 1440)
    lab(p, "zh", "dark", 390)
    lab(p, "ru", "light", 1440)
    knowledge(p, "en", "light", 1440)
    knowledge(p, "zh", "dark", 390)
print("OK site_lab_en_labels")
