"""Метка «Распознано со скана, сверьте с оригиналом» у источников: «Ядро знаний» (/rag/ask) и чат Лаборатории (/chat).

    BASE=http://localhost:4173 python3 e2e/site_kb_ocr_label.py [OUT_DIR]

Контракт: sources[].ocr = true только у источника, распознанного со скана; поля нет — обычный текст.
- ocr: true — метка в строке названия рядом с меткой источника (тот же стиль пилюли), значок скрыт от диктора;
- ocr: false и без поля — метки нет, вид прежний;
- предупреждение внутри текста ответа приходит с сервера и не дублируется: метка на странице ровно одна
  на каждый ocr-источник;
- ru/en/zh; светлая и тёмная; 1440×900 и 390×844; без горизонтальной прокрутки; контраст текста метки не ниже 4.5:1.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_chat_progress import ProgressMock  # noqa: E402
from site_confirm_card import ARGS, BASE  # noqa: E402
from site_mock_api import USER, SiteMock  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/kb_ocr_label")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
QUESTION = "Какой коэффициент теплоотдачи в канале охлаждения?"
# Предупреждение в тексте ответа — с сервера (answer_checks), фронт его только показывает
ANSWER = ("Коэффициент теплоотдачи в канале около 25 кВт/(м²·К) [1], формула Михеева приведена в [2].\n\n"
          "Часть чисел взята из распознанного скана — сверьте их с оригиналом.")
SOURCES = [
    {"citation_id": 1, "chunk_id": "scan:1", "source": "teploobmen_1975_scan.djvu", "page": 214, "chapter": "Глава 6",
     "excerpt": "Коэффициент теплоотдачи в канале охлаждения составляет 25 кВт/(м²·К) при скорости 20 м/с.",
     "title": "Теплообмен в ЖРД", "authors": "Кудрявцев В. М.", "display_mode": "full", "ocr": True},
    {"citation_id": 2, "chunk_id": "text:1", "source": "mikheev.pdf", "page": 12, "chapter": "Конвекция",
     "excerpt": "Nu = 0,021 Re^0,8 Pr^0,43", "title": "Основы теплопередачи", "display_mode": "full", "ocr": False},
    {"citation_id": 3, "chunk_id": "text:2", "source": "notes.pdf", "page": 3,
     "excerpt": "Скорость охладителя выбирают по допустимой температуре стенки."},
]
TEXT = {
    "ru": {"head": "Источники из ядра знаний ({n})", "box": "Поиск по ядру знаний", "ocr": "Распознано со скана, сверьте с оригиналом"},
    "en": {"head": "Knowledge core sources ({n})", "box": "Search the knowledge core", "ocr": "Recognized from a scan, check against the original"},
    "zh": {"head": "知识核心来源（{n}）", "box": "搜索知识核心", "ocr": "由扫描件识别，请与原文核对"},
}

CONTRAST = """el => {
  const rgb = (c) => { const m = c.match(/[\\d.]+/g).map(Number); return {r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1}; };
  const over = (f, b) => ({r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1});
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const st = []; for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.a > 0) st.push(c); if (c.a >= 1) break; }
  const bg = st.reverse().reduce((acc, c) => over(c, acc), {r: 255, g: 255, b: 255, a: 1});
  const fg = over(rgb(getComputedStyle(el).color), bg), l1 = lum(fg), l2 = lum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}"""


def context(browser, lang, theme, width):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.cookieConsent','necessary');localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return ctx, page, errors


def knowledge_page(browser, lang, theme, width, sources):
    ctx, page, errors = context(browser, lang, theme, width)
    SiteMock(STL).install(page)
    page.route("**/api/rag/ask*", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"query": QUESTION, "answer": ANSWER, "knowledge_status": "grounded", "sources": sources}, ensure_ascii=False)))
    page.goto(BASE + "/knowledge")
    box = page.get_by_label(TEXT[lang]["box"])
    expect(box).to_be_visible(timeout=15000)
    box.fill(QUESTION)
    box.press("Enter")
    summary = page.locator("main summary", has_text=TEXT[lang]["head"].format(n=len(sources)))
    expect(summary).to_be_visible(timeout=15000)
    summary.click()
    return ctx, page, errors, summary.locator("xpath=..")


class LabMock(ProgressMock):
    def __init__(self, sources):
        super().__init__("knowledge")
        self.src = sources

    def handle(self, route):
        req = route.request
        if req.url.split("?")[0].endswith("/chat") and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            if body.get("text") == QUESTION:
                self.chats.append(body)
                return self.knowledge(route, QUESTION, "grounded", ANSWER, self.src, [])
        return super().handle(route)


def lab_chat(browser, lang, theme, width, sources):
    ctx, page, errors = context(browser, lang, theme, width)
    LabMock(sources).install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    expect(page.locator("[data-confirm-card]")).to_be_visible(timeout=15000)
    box = page.locator("#lab-chat-input")
    expect(box).to_be_enabled(timeout=15000)
    box.fill(QUESTION)
    box.press("Enter")
    summary = page.locator("summary", has_text=TEXT[lang]["head"].format(n=len(sources))).last
    expect(summary).to_be_visible(timeout=15000)
    summary.click()
    return ctx, page, errors, summary.locator("xpath=..")


def check(page, details, lang, label):
    tx = TEXT[lang]
    items = details.locator("ol > li")
    expect(items).to_have_count(3)
    badge = items.nth(0).get_by_test_id("source-ocr")
    expect(badge).to_have_text(tx["ocr"])
    expect(badge.locator("svg")).to_have_attribute("aria-hidden", "true")
    # метка в строке названия, рядом с номером и названием
    assert badge.evaluate("e => e.parentElement.tagName") == "P", label
    expect(items.nth(1).get_by_test_id("source-ocr")).to_have_count(0)  # ocr: false
    expect(items.nth(2).get_by_test_id("source-ocr")).to_have_count(0)  # поля нет
    # предупреждение из текста ответа не дублируется: метка ровно одна на ocr-источник
    expect(page.get_by_test_id("source-ocr")).to_have_count(1)
    ratio = badge.locator("span").last.evaluate(CONTRAST)
    assert ratio >= 4.5, f"{label}: контраст метки {ratio:.2f}"
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{label}: горизонтальная прокрутка"
    over = details.evaluate("d => [...d.querySelectorAll('li, li *')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible').length")
    assert over == 0, f"{label}: переполнение по ширине {over}"
    print("ok", label, f"контраст {ratio:.2f}")


def shot(page, details, name):
    details.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"{name}.png"))
    details.screenshot(path=str(OUT / f"{name}_block.png"))


all_errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    for where, fn in (("knowledge", knowledge_page), ("lab", lab_chat)):
        for lang, theme, width in (("ru", "light", 1440), ("ru", "dark", 1440), ("ru", "light", 390), ("ru", "dark", 390),
                                   ("en", "light", 1440), ("zh", "dark", 390)):
            ctx, page, errors, details = fn(browser, lang, theme, width, SOURCES)
            label = f"{where}_{lang}_{width}_{theme}"
            check(page, details, lang, label)
            shot(page, details, label)
            all_errors += errors
            ctx.close()
        # без поля ocr (старый сервер) — метки нет нигде
        legacy = [{k: v for k, v in s.items() if k != "ocr"} for s in SOURCES]
        ctx, page, errors, details = fn(browser, "ru", "light", 1440, legacy)
        expect(details.locator("ol > li")).to_have_count(3)
        expect(page.get_by_test_id("source-ocr")).to_have_count(0)
        all_errors += errors
        ctx.close()
        print("legacy ok", where)
    browser.close()
assert not all_errors, all_errors
print("PASS site_kb_ocr_label")
