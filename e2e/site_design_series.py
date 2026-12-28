"""Ссылки серии вариантов в ответах чата Лаборатории → действия сайта и экран «Серия вариантов».

    npx vite build && npx vite preview --port 4173 &
    BASE=http://localhost:4173 python3 e2e/site_design_series.py [OUT_DIR]

Сценарий (1440 светлая: ru, en, zh; 390 тёмная: ru, en). В истории диалога — старые ответы сервера со ссылками
«[Серия](/v1/…)», «[Сравнить](/v1/…/comparison)», «[Подробности](/v1/…)» и чужой /v1/-ссылкой:
1. В тексте ответов нет разметки «](» и адресов /v1/; под ответами — кнопки «Открыть серию» / «Сравнить варианты»;
   чужая /v1/-ссылка — подписью без адреса.
2. «Открыть серию»: статус серии, три варианта; у собранного по шаблону — «Собран по шаблону: модель не ответила»;
   у отклонённого — причина текстом сайта (без текста сервера), карточка не растянута по соседней; «Выбрать» — только у готовых.
   Превью и сравнение — картинки по blob-адресам, запросы с токеном.
3. «STEP» варианта — тот же механизм скачивания, что у версий: один запрос …/candidates/{id}/files/step, файл сохраняется.
4. Закрытие (Escape) — blob-адреса картинок освобождены; фокус возвращается на кнопку в чате.
5. «Сравнить варианты» — экран серии сразу у картинки сравнения.
6. Серия другого пользователя или удалённая (404) — «Не найдено» без подробностей.
   «Выбрать» отправляет в чат «Сохрани вариант N» (en/zh — «Save variant N») и закрывает окно; двойной клик — одна отправка.
7. FREE (studio.can_download=false): кнопки STEP нет, вместо неё — пометка тарифа.
8. База готова, серия строится: экран серии и лента сами получают варианты и итог без перезагрузки; опрос затем стихает.
   При скрытой вкладке опрос стоит; серия, завершившаяся ошибкой (failed), не опрашивается. Временный сбой (503)
   опрос не останавливает — итог приходит; 404 посреди построения — «Не удалось обновить…» и «Проверить ещё раз».
9. «Выбрать» — только у серии из последнего ответа; в окне Tab не уходит наружу, фон не прокручивается.
"""
import json
import os
import re
import struct
import sys
import time
import zlib
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import CONV, CardMock  # noqa: E402
from site_mock_api import USER, ago  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/design_series")
GL = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]

C = "5f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f"
SID = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d"
GONE = "0e0e0e0e-1111-4222-8333-444444444444"
URL = f"/v1/conversations/{C}/cad/3/design-series/{SID}"


def png(w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


PREVIEW = png(160, 120, (120, 150, 190))
COMPARISON = png(480, 160, (190, 170, 120))
# SERIES_PREVIEWS=<папка> с preview_1.png, preview_3.png, comparison.png — снимки с картинками деталей вместо заливок
_REAL = Path(os.environ["SERIES_PREVIEWS"]) if os.environ.get("SERIES_PREVIEWS") else None


def picture(name, fallback):
    f = _REAL / name if _REAL else None
    return f.read_bytes() if f and f.is_file() else fallback
STEP = b"ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n" * 50

SUMMARY = (f"Варианты для версии 3\n1. Плавная — готов\n2. Гранёная — отклонён\n3. Органическая — готов\n"
           f"[Сравнить]({URL}/comparison)\nДля выбора напишите «Сохрани вариант 1».\n[Подробности]({URL})")
# итог серии — последний ответ: «Выбрать» есть только у актуальной серии, у той же серии из старого сообщения — нет
MESSAGES = [
    ("m-3", "Варианты формы строятся. [Серия](%s)" % URL),
    ("m-4", f"Серия прервана. Базовая версия сохранена.\n[Подробности](/v1/conversations/{C}/cad/3/design-series/{GONE})"),
    ("m-5", "Отчёт сохранён, см. [отчёт](/v1/conversations/x/files/17) в файлах."),
    ("m-6", SUMMARY),
]


def files(cid):
    base = f"{URL}/candidates/{cid}/files"
    return {k: f"{base}/{k}" for k in ("step", "stl", "model_params", "recipe", "preview", "validation")}


SERIES = {
    "id": SID, "version": 3, "job_id": "job-s", "status": "partial", "intent": {}, "draft_revision": 4,
    "candidates": [
        {"id": "c-1", "number": 1, "status": "ready", "family": "smooth", "strategy": "template", "fallback": "ModelBusyTimeout",
         "fallback_reason": "model_busy", "model": "m", "attempts": [{"status": "passed"}], "files": files("c-1")},
        {"id": "c-2", "number": 2, "status": "rejected", "family": "faceted", "strategy": "generated_plan", "model": "m",
         "attempts": [{"error": "geometry_rejected", "reason": "collision", "stage": "validation"}], "files": {}},
        {"id": "c-3", "number": 3, "status": "ready", "family": "organic", "strategy": "generated_plan", "model": "m",
         "attempts": [{"status": "passed"}], "files": files("c-3")},
    ],
    "comparison": f"{URL}/comparison", "selection": None, "url": URL,
}

TEXT = {
    "ru": {"open": "Открыть серию", "cmp": "Сравнить варианты", "tpl": "Собран по шаблону: модель не ответила", "rej": "Детали пересекаются",
           "pick": "Сохрани вариант 3", "nf": "Не найдено", "title": "Серия вариантов", "cmp_title": "Сравнение вариантов", "status": "Готово вариантов: 2 из 3"},
    "en": {"open": "Open series", "cmp": "Compare variants", "tpl": "Built from a template: the model did not respond", "rej": "Parts intersect",
           "pick": "Save variant 3", "nf": "Not found", "title": "Variant series", "cmp_title": "Variant comparison", "status": "Variants ready: 2 of 3"},
    "zh": {"open": "打开系列", "cmp": "比较方案", "tpl": "按模板生成：模型未响应", "rej": "零件相交",
           "pick": "Save variant 3", "nf": "未找到", "title": "方案系列", "cmp_title": "方案比较", "status": "已完成方案：2/3"},
}

# видимость вкладки: document.visibilityState и событие visibilitychange
HIDE = "Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => '%s'}); document.dispatchEvent(new Event('visibilitychange'))"

# blob-адреса картинок: создание и освобождение
BLOBS = """
(() => {
  const made = [], freed = [];
  const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (b) => { const u = c(b); made.push([u, b && b.type]); return u; };
  URL.revokeObjectURL = (u) => { freed.push(u); return r(u); };
  window.__blobs = { made, freed };
})();
"""


class SeriesMock(CardMock):
    def __init__(self, can_download=True, live=False, failed=False, errors=None):
        super().__init__()
        self.can_download = can_download
        self.series_log = []
        # live: база готова, серия ещё строится; на третьем чтении серии она завершается и сервер пишет итог
        self.live = live
        self.series_reads = 0
        self.failed = failed
        # errors: {номер чтения серии: код ответа} — временный сбой (503) или потеря доступа (404) посреди построения
        self.errors = errors or {}
        self.read_times = []
        self.done = 3 + len(self.errors)  # на каком чтении серия завершается
        for mid, text in (MESSAGES[:1] if live else MESSAGES):
            self.messages.append({"id": mid, "conversation_id": CONV, "role": "assistant", "content": text,
                                  "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=4)})

    def handle(self, route):
        req = route.request
        path = re.sub(r"^https://zapusk\.io/api", "", req.url.split("?")[0])
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        if path == "/users/me" and not self.can_download:
            return self.ok(route, {**USER, "plan": "FREE", "studio": {"lightweight_only": True, "can_download": False, "enforce": True}})
        if path == f"/conversations/{CONV}/chat" and req.method == "POST":
            text = json.loads(req.post_data or "{}").get("text", "")
            if re.fullmatch(r"(Сохрани|Save) (вариант|variant) \d", text):
                self.chats.append({"text": text})
                state = {**self.state, "_answer": f"Вариант {text[-1]} сохранён как версия 4."}
                return self.reply(route, text, state)
        prefix = f"/conversations/{C}/cad/3/design-series/"
        if path.startswith(prefix) or "/design-series/" in path:
            self.series_log.append((req.method, path, authed))
            if not authed:
                return self.err(route, 401, "auth_required")
            rest = path[len(prefix):] if path.startswith(prefix) else ""
            if rest == SID:
                self.series_reads += 1
                self.read_times.append(round(time.time(), 2))
                if self.series_reads in self.errors:
                    return self.err(route, self.errors[self.series_reads], "unavailable")
                if self.failed:
                    return self.ok(route, {**SERIES, "status": "failed", "candidates": [], "comparison": None})
                done = self.done
                if self.live and self.series_reads < done:
                    return self.ok(route, {**SERIES, "status": "running", "candidates": [], "comparison": None})
                if self.live and self.series_reads == done:
                    self.messages.append({"id": "m-7", "conversation_id": CONV, "role": "assistant", "content": SUMMARY,
                                          "cad_state_id": None, "has_model_params": False, "created_at": ago(minutes=0)})
                return self.ok(route, SERIES)
            if rest == f"{SID}/comparison":
                return route.fulfill(status=200, body=picture("comparison.png", COMPARISON), headers={"Content-Type": "image/png"})
            m = re.fullmatch(rf"{SID}/candidates/(c-\d)/files/(\w+)", rest)
            if m and m[2] == "preview":
                return route.fulfill(status=200, body=picture(f"preview_{m[1][2:]}.png", PREVIEW), headers={"Content-Type": "image/png"})
            if m and m[2] == "step":
                if not self.can_download:
                    return self.err(route, 403, "plan_required")
                return route.fulfill(status=200, body=STEP, headers={"Content-Type": "application/step",
                                     "Content-Disposition": 'attachment; filename="assembly.step"'})
            return self.err(route, 404, "series not found", "series not found")
        return super().handle(route)


def context(p, theme, width, lang, user=None):
    mobile = width < 600
    browser = p.chromium.launch(args=GL)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1, accept_downloads=True)
    u = user or USER
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');sessionStorage.clear();"
                        "localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(u, ensure_ascii=False) + BLOBS)
    return browser, ctx


def answer(page, mid_text):
    return page.locator("li").filter(has_text=mid_text).last


def run(p, theme, width, lang):
    tx = TEXT[lang]
    tag = f"{width}_{theme}_{lang}"
    mock = SeriesMock()
    browser, ctx = context(p, theme, width, lang)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + f"/lab?conversation={CONV}")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)

    # 1. Разметки и адресов API в ленте нет; кнопки под ответами
    log = page.locator("body")
    expect(log).to_contain_text("Варианты для версии 3", timeout=15000)
    body = log.inner_text()
    assert "](" not in body and "/v1/" not in body, "в ленте осталась разметка или адрес API"
    expect(log).to_contain_text("Отчёт сохранён, см. отчёт в файлах.")
    summary = answer(page, "Варианты для версии 3")
    expect(summary.locator("[data-series-action]")).to_have_count(2)
    expect(summary.locator("[data-series-action='comparison']")).to_have_text(tx["cmp"])
    expect(summary.locator("[data-series-action='series']")).to_have_text(tx["open"])
    expect(answer(page, "Варианты формы строятся.").locator("[data-series-action='series']")).to_have_count(1)
    expect(answer(page, "Отчёт сохранён").locator("[data-series-action]")).to_have_count(0)
    summary.locator("[data-series-action]").first.scroll_into_view_if_needed()
    page.wait_for_timeout(200)
    page.screenshot(path=str(OUT / f"01_chat_{tag}.png"))

    # 2. Экран серии
    opener = summary.locator("[data-series-action='series']")
    opener.click()
    modal = page.locator("[data-testid='series-modal']")
    expect(modal).to_be_visible()
    expect(modal.locator("#series-title")).to_have_text(tx["title"])
    expect(modal.locator("[data-series-status]")).to_have_text(tx["status"])
    cards = modal.locator("[data-candidate]")
    expect(cards).to_have_count(3)
    expect(modal.locator("[data-candidate='1'] [data-template-note]")).to_contain_text(tx["tpl"])
    expect(modal.locator("[data-candidate='3'] [data-template-note]")).to_have_count(0)
    expect(modal.locator("[data-candidate='2']")).to_have_attribute("data-status", "rejected")
    expect(modal.locator("[data-candidate='2'] [data-reject-reason]")).to_have_text(tx["rej"])
    assert "geometry_rejected" not in modal.inner_text() and "collision" not in modal.inner_text(), "серверные коды на экране"
    # «Выбрать» — у готовых вариантов, у отклонённого нет; подсказки «напишите в чате» больше нет
    expect(modal.locator("[data-series-select]")).to_have_count(2)
    expect(modal.locator("[data-candidate='2'] [data-series-select]")).to_have_count(0)
    expect(modal.locator("[data-series-hint='select']")).to_have_count(0)
    # отклонённый вариант не растянут на высоту соседней карточки с превью
    h1 = modal.locator("[data-candidate='1']").bounding_box()["height"]
    h2 = modal.locator("[data-candidate='2']").bounding_box()["height"]
    assert h2 < h1 * 0.6, f"отклонённый растянут: {h2} из {h1}"
    expect(modal.locator("img[data-blob]")).to_have_count(3, timeout=10000)  # сравнение + два превью
    # «Открыть серию» — сначала варианты, сравнение под ними (не то же окно, что у «Сравнить варианты»)
    expect(modal.locator("[data-series-comparison]")).to_have_attribute("data-series-order", "last")
    assert modal.locator("[data-series-comparison]").bounding_box()["y"] > modal.locator("[data-candidate='1']").bounding_box()["y"], \
        "в серии сравнение выше вариантов"
    for src in modal.locator("img[data-blob]").evaluate_all("els => els.map(e => e.src)"):
        assert src.startswith("blob:"), src
    assert all(a for (_m, pth, a) in mock.series_log), "запрос серии без токена"
    if width < 600:
        overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"02_series_{tag}.png"))

    # 3. STEP варианта — общий механизм скачивания
    step = modal.locator("[data-candidate='1'] [data-cad-download='step']")
    expect(step).to_be_visible()
    expect(modal.locator("[data-candidate='2'] [data-cad-download]")).to_have_count(0)
    with page.expect_download() as dl:
        step.click()
    assert dl.value.suggested_filename == "variant_1_v3.step", dl.value.suggested_filename
    steps = [x for x in mock.series_log if x[1].endswith("/candidates/c-1/files/step")]
    assert len(steps) == 1, steps
    expect(step).to_have_attribute("data-download-state", "idle")

    # 4. Закрытие: blob-адреса картинок освобождены, фокус — на кнопке в чате
    page.keyboard.press("Escape")
    expect(modal).to_have_count(0)
    blobs = page.evaluate("window.__blobs")
    images = [u for u, kind in blobs["made"] if kind == "image/png"]
    assert len(images) >= 3, blobs
    left = [u for u in images if u not in blobs["freed"]]
    assert not left, f"не освобождены: {left}"
    assert page.evaluate("document.activeElement?.dataset?.seriesAction") == "series", "фокус не вернулся"

    # 5. «Сравнить варианты» — сразу у картинки сравнения
    summary.locator("[data-series-action='comparison']").click()
    expect(modal).to_be_visible()
    expect(modal.locator("[data-series-comparison] img[data-blob]")).to_be_visible(timeout=10000)
    expect(modal.locator("#series-title")).to_have_text(tx["cmp_title"])
    expect(modal.locator("[data-series-comparison]")).to_have_attribute("data-series-order", "first")
    assert modal.locator("[data-series-comparison]").bounding_box()["y"] < modal.locator("[data-candidate='1']").bounding_box()["y"], \
        "в сравнении варианты выше картинки сравнения"
    page.wait_for_timeout(300)
    box = modal.locator("[data-series-comparison]").bounding_box()
    assert box and box["y"] < (844 if width < 600 else 960), "сравнение не в видимой области"
    if lang == "ru":
        page.screenshot(path=str(OUT / f"03_comparison_{tag}.png"))
    page.keyboard.press("Escape")

    # та же серия из старого сообщения — без «Выбрать» (сервер откажет, если базовая версия сменилась)
    answer(page, "Варианты формы строятся.").locator("[data-series-action='series']").click()
    expect(modal.locator("[data-candidate]")).to_have_count(3)
    expect(modal.locator("[data-series-select]")).to_have_count(0)
    # окно модальное: Tab не уходит на страницу под ним, фон не прокручивается
    assert page.evaluate("document.body.style.overflow") == "hidden", "фон прокручивается"
    for _ in range(25):
        page.keyboard.press("Tab")
        assert page.evaluate("!!document.activeElement?.closest('[data-testid=series-modal]')"), "фокус ушёл из окна"
    page.keyboard.press("Shift+Tab")
    assert page.evaluate("!!document.activeElement?.closest('[data-testid=series-modal]')"), "фокус ушёл из окна (Shift+Tab)"
    page.keyboard.press("Escape")
    assert page.evaluate("document.body.style.overflow") != "hidden", "прокрутка фона не вернулась"

    # 6. Чужая или удалённая серия — «Не найдено»
    answer(page, "Серия прервана.").locator("[data-series-action='series']").click()
    expect(modal.locator("[data-series-state='not-found']")).to_have_text(tx["nf"])
    assert "series not found" not in modal.inner_text()
    page.keyboard.press("Escape")

    # 7. «Выбрать» варианта 3: та же фраза в чат, окно закрывается; двойной клик — одна отправка
    summary.locator("[data-series-action='series']").click()
    pick = modal.locator("[data-candidate='3'] [data-series-select]")
    expect(pick).to_be_enabled()
    pick.dblclick()
    expect(modal).to_have_count(0)
    expect(page.locator("body")).to_contain_text("Вариант 3 сохранён как версия 4.")
    sent = [c["text"] for c in mock.chats if "ариант" in c.get("text", "") or "variant" in c.get("text", "")]
    assert sent == [tx["pick"]], sent

    assert not errors, errors
    browser.close()


def run_live(p):
    """База готова, серия строится: итог и варианты появляются без перезагрузки страницы"""
    mock = SeriesMock(live=True)
    browser, ctx = context(p, "light", 1440, "ru")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + f"/lab?conversation={CONV}")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    base = answer(page, "Варианты формы строятся.")
    expect(base.locator("[data-series-action='series']")).to_have_count(1)
    expect(page.locator("body")).not_to_contain_text("Варианты для версии 3")
    # вкладка скрыта — опрос стоит; снова видна — продолжается
    page.evaluate(HIDE % "hidden")
    hidden_at = mock.series_reads
    page.wait_for_timeout(7000)
    assert mock.series_reads == hidden_at and hidden_at < 3, f"опрос при скрытой вкладке: {hidden_at} → {mock.series_reads}"
    page.evaluate(HIDE % "visible")
    loads = []
    page.on("framenavigated", lambda f: loads.append(f.url) if f == page.main_frame else None)
    # экран серии, открытый во время построения, тоже обновляется сам
    base.locator("[data-series-action='series']").click()
    modal = page.locator("[data-testid='series-modal']")
    expect(modal.locator("[data-series-status]")).to_have_attribute("data-series-status", "running")
    expect(modal.locator("[data-candidate]")).to_have_count(3, timeout=15000)
    expect(modal.locator("[data-series-status]")).to_have_text("Готово вариантов: 2 из 3")
    page.keyboard.press("Escape")
    summary = answer(page, "Варианты для версии 3")
    expect(summary).to_be_visible(timeout=15000)
    expect(summary.locator("[data-series-action]")).to_have_count(2)
    assert not loads, f"страница перезагружалась: {loads}"
    reads = mock.series_reads
    page.wait_for_timeout(7000)
    assert mock.series_reads <= reads + 1, f"опрос серии не остановился: {reads} → {mock.series_reads}"
    page.screenshot(path=str(OUT / "05_live_1440_light_ru.png"))
    assert not errors, errors
    browser.close()

    # временный сбой (503) посреди построения: опрос продолжается с паузой, лента сама получает итог
    mock = SeriesMock(live=True, errors={2: 503})
    browser, ctx = context(p, "light", 1440, "ru")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + f"/lab?conversation={CONV}")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    expect(answer(page, "Варианты формы строятся.").locator("[data-series-action='series']")).to_have_count(1)
    expect(answer(page, "Варианты для версии 3")).to_be_visible(timeout=30000)
    assert mock.series_reads >= 4, mock.series_reads
    assert not errors, errors
    browser.close()

    # доступ к серии потерян (404) посреди построения: опрос стоит, «Проверить ещё раз» возобновляет его
    mock = SeriesMock(live=True)
    browser, ctx = context(p, "light", 1440, "ru")
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + f"/lab?conversation={CONV}")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    answer(page, "Варианты формы строятся.").locator("[data-series-action='series']").click()
    modal = page.locator("[data-testid='series-modal']")
    expect(modal.locator("[data-series-status]")).to_have_attribute("data-series-status", "running")
    # доступ потерян: дальше на каждое чтение — 404
    mock.done = 10**6
    mock.errors = {n: 404 for n in range(mock.series_reads + 1, mock.series_reads + 100)}
    note = modal.locator("[data-series-state='interrupted']")
    try:
        expect(note).to_contain_text("Не удалось обновить состояние серии.", timeout=15000)
    except AssertionError:
        raise AssertionError(f"нет «Не удалось обновить»: чтения {[round(t - mock.read_times[0], 1) for t in mock.read_times]}, окно: {modal.inner_text()[:200]}")
    reads = mock.series_reads
    page.wait_for_timeout(9000)
    assert mock.series_reads <= reads + 1, f"опрос после 404: {[round(t - mock.read_times[0], 1) for t in mock.read_times]}"
    # доступ вернулся — «Проверить ещё раз» возобновляет опрос, серия доходит до итога
    mock.errors = {}
    mock.done = mock.series_reads + 2
    note.get_by_role("button", name="Проверить ещё раз").click()
    expect(modal.locator("[data-candidate]")).to_have_count(3, timeout=20000)
    expect(note).to_have_count(0)
    browser.close()

    # серия завершилась ошибкой — опроса нет
    mock = SeriesMock(live=True, failed=True)
    browser, ctx = context(p, "light", 1440, "ru")
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + f"/lab?conversation={CONV}")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    answer(page, "Варианты формы строятся.").locator("[data-series-action='series']").click()
    expect(page.locator("[data-series-status]")).to_have_text("Серия прервана. Базовая версия сохранена.")
    reads = mock.series_reads
    page.wait_for_timeout(7000)
    assert mock.series_reads <= reads + 1, f"опрос после ошибки серии: {reads} → {mock.series_reads}"
    browser.close()


def run_free(p):
    """FREE: скачивания нет — пометка тарифа вместо кнопки STEP"""
    mock = SeriesMock(can_download=False)
    user = {**USER, "plan": "FREE", "studio": {"lightweight_only": True, "can_download": False, "enforce": True}}
    browser, ctx = context(p, "light", 1440, "ru", user)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + f"/lab?conversation={CONV}")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    answer(page, "Варианты для версии 3").locator("[data-series-action='series']").click()
    modal = page.locator("[data-testid='series-modal']")
    expect(modal.locator("[data-candidate]")).to_have_count(3)
    expect(modal.locator("[data-cad-download]")).to_have_count(0)
    expect(modal.locator("[data-testid='plan-download-note']")).to_be_visible()
    page.screenshot(path=str(OUT / "04_free_1440_light_ru.png"))
    browser.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        for theme, width, langs in (("light", 1440, ("ru", "en", "zh")), ("dark", 390, ("ru", "en"))):
            for lang in langs:
                run(p, theme, width, lang)
            print(f"ok {width} {theme}")
        run_free(p)
        run_live(p)
    print("site_design_series: ok")


if __name__ == "__main__":
    main()
