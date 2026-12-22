"""Сведения об источнике и короткие цитаты: «Ядро знаний» (/rag/ask) и чат Лаборатории (/chat).

    BASE=http://localhost:4173 python3 e2e/site_kb_source_info.py [OUT_DIR]

Необязательные поля источника: title, authors, source_url, license, license_url, display_mode (full|quote), truncated.
- full: название, автор, раздел и страница, «Открыть источник», лицензия со ссылкой; truncated — пометка «сокращено»;
- quote: подпись «Цитата», текст в кавычках языка интерфейса, «[…]» из текста, формула через MathText (KaTeX);
- quote с пустым excerpt: «Цитата приведена в [k]», k — более ранний номер того же источника (имя файла без учёта регистра,
  то же название и ссылка), ссылка ведёт к нему, у ссылки aria-label, у цели после перехода заметная обводка;
  разные файлы с одной ссылкой или одно имя файла с разными названиями — отсылки нет;
- известные значения переводятся: «Справочник ЗАПУСК» (en, zh), «public domain» (ru, zh); ссылка без хоста (http:evil.example) — не ссылка;
- опасные ссылки (javascript:, data:) — не ссылки, текст лицензии остаётся;
- без новых полей — прежний вид: имя файла, ни одной новой строки (SHOT_LEGACY=1 — скриншоты для сравнения со старой сборкой);
- ru/en/zh, светлая и тёмная, 1440×900 и 390×844, длинное имя файла переносится без горизонтальной прокрутки.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_chat_progress import ProgressMock  # noqa: E402
from site_confirm_card import ARGS, BASE  # noqa: E402
from site_mock_api import USER, SiteMock  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/kb_source_info")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
QUESTION = "Где тепловой поток в сопле максимален?"
ANSWER = "Тепловой поток максимален вблизи критического сечения [1], это же отмечено в открытых заметках [2]."
LONG = "очень_длинное_имя_файла_без_пробелов_для_проверки_переноса_Расчёт_охлаждения_камеры_сгорания_v2_final.pdf"
SOURCES = [
    {"citation_id": 1, "chunk_id": "general:1", "source": "lre_book.pdf", "page": 1, "chapter": "Сопло",
     "excerpt": "[…] Тепловой поток максимален вблизи критического сечения: $q = \\alpha (T_g - T_w)$. […]",
     "title": "Основы теории ЖРД", "authors": "Иванов И. И.", "source_url": "https://example.org/book",
     "display_mode": "quote", "truncated": True},
    {"citation_id": 2, "chunk_id": "general:2", "source": "open.pdf", "page": 2, "chapter": "Сопло",
     "excerpt": "Heat flux peaks near the throat.", "title": "Open nozzle notes", "source_url": "https://arxiv.org/abs/1",
     "license": "CC BY 4.0", "license_url": "https://creativecommons.org/licenses/by/4.0/", "display_mode": "full", "truncated": False},
    {"citation_id": 3, "chunk_id": "general:3", "source": "lre_book.pdf", "page": 7, "chapter": "Охлаждение",
     "excerpt": "", "title": "Основы теории ЖРД", "authors": "Иванов И. И.", "source_url": "https://example.org/book",
     "display_mode": "quote", "truncated": False},
    {"citation_id": 4, "chunk_id": "general:4", "source": LONG, "page": 3,
     "excerpt": "Расход охладителя выбирают по допустимой температуре стенки.", "source_url": "javascript:alert(1)",
     "license": "MIT", "license_url": "data:text/html,<script>alert(1)</script>", "display_mode": "full", "truncated": True},
]
AMBIG = [
    {"citation_id": 1, "chunk_id": "a:1", "source": "a.pdf", "page": 1, "excerpt": "Текст из файла a.", "title": "Общий сборник",
     "source_url": "https://example.org/same", "display_mode": "quote"},
    {"citation_id": 2, "chunk_id": "b:1", "source": "b.pdf", "page": 2, "excerpt": "", "title": "Общий сборник",
     "source_url": "https://example.org/same", "display_mode": "quote"},
    {"citation_id": 3, "chunk_id": "s:1", "source": "same.pdf", "page": 3, "excerpt": "Текст из тома 1.", "title": "Том 1", "display_mode": "quote"},
    {"citation_id": 4, "chunk_id": "s:2", "source": "SAME.pdf", "page": 4, "excerpt": "", "title": "Том 2", "display_mode": "quote"},
    {"citation_id": 5, "chunk_id": "f:1", "source": "facts", "excerpt": "Справочная запись.", "title": "Справочник ЗАПУСК",
     "license": "public domain", "source_url": "http:evil.example", "display_mode": "full"},
    {"citation_id": 6, "chunk_id": "s:3", "source": " Same.PDF ", "page": 5, "excerpt": "", "title": "Том 1", "display_mode": "quote"},
]
AMBIG_TEXT = {
    "ru": ("Справочник ЗАПУСК", "Лицензия: общественное достояние", "Цитата приведена в [3]", "Цитата приведена во фрагменте 3"),
    "en": ("ZAPUSK Reference", "License: public domain", "Quoted in [3]", "Quoted in fragment 3"),
    "zh": ("ZAPUSK 手册", "许可：公有领域", "引文见 [3]", "引文见片段 3"),
}
LEGACY = [
    {"citation_id": 1, "chunk_id": "c-1", "source": "Сопла ЖРД.pdf", "page": 12, "chapter": "2.1",
     "excerpt": "Степень расширения — отношение площади среза сопла к площади горла."},
    {"citation_id": 2, "chunk_id": "c-2", "source": "Проектирование камер.pdf", "page": 41, "chapter": "4.3",
     "excerpt": "Оптимальная степень расширения соответствует давлению на срезе, равному давлению окружающей среды."},
]
TEXT = {
    "ru": {"head": "Источники из ядра знаний ({n})", "box": "Поиск по ядру знаний", "open": "Открыть источник", "quote": "Цитата",
           "lic": "Лицензия: CC BY 4.0", "mit": "Лицензия: MIT", "cut": "сокращено", "in": "Цитата приведена в [1]", "in_label": "Цитата приведена во фрагменте 1", "q": ("«", "»"), "page": "стр. 1"},
    "en": {"head": "Knowledge core sources ({n})", "box": "Search the knowledge core", "open": "Go to source", "quote": "Quote",
           "lic": "License: CC BY 4.0", "mit": "License: MIT", "cut": "abridged", "in": "Quoted in [1]", "in_label": "Quoted in fragment 1", "q": ("“", "”"), "page": "p. 1"},
    "zh": {"head": "知识核心来源（{n}）", "box": "搜索知识核心", "open": "查看来源", "quote": "引文",
           "lic": "许可：CC BY 4.0", "mit": "许可：MIT", "cut": "已节选", "in": "引文见 [1]", "in_label": "引文见片段 1", "q": ("“", "”"), "page": "第 1 页"},
}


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


def check_full(page, details, lang):
    tx = TEXT[lang]
    items = details.locator("ol > li")
    expect(items).to_have_count(4)
    one, two, three, four = (items.nth(i) for i in range(4))
    # [1] quote: название, автор · раздел · стр., «Открыть источник», «Цитата», кавычки, формула KaTeX
    expect(one).to_contain_text("[1]")
    expect(one).to_contain_text("Основы теории ЖРД")
    expect(one).not_to_contain_text("lre_book.pdf")
    expect(one).to_contain_text(f"Иванов И. И. · Сопло · {tx['page']}")
    link = one.get_by_test_id("source-open")
    expect(link).to_have_text(tx["open"])
    expect(link).to_have_attribute("href", "https://example.org/book")
    expect(link).to_have_attribute("target", "_blank")
    expect(link).to_have_attribute("rel", "noopener noreferrer")
    expect(one.get_by_test_id("source-license")).to_have_count(0)
    quote = one.get_by_test_id("source-quote")
    expect(quote.locator("figcaption")).to_have_text(tx["quote"])
    bq = quote.locator("blockquote")
    expect(bq.locator(".katex").first).to_be_visible(timeout=10000)
    text = bq.inner_text()
    l, r = tx["q"]
    assert text.startswith(l + "[…]") and text.rstrip().endswith("[…]" + r), text
    expect(one.get_by_test_id("source-truncated")).to_have_count(0)
    # [2] full: лицензия со ссылкой, без «сокращено», текст без кавычек
    expect(two).to_contain_text("Open nozzle notes")
    lic = two.get_by_test_id("source-license")
    expect(lic).to_have_text(tx["lic"])
    expect(lic).to_have_attribute("href", "https://creativecommons.org/licenses/by/4.0/")
    expect(lic).to_have_attribute("rel", "noopener noreferrer")
    expect(two.get_by_test_id("source-open")).to_have_attribute("href", "https://arxiv.org/abs/1")
    expect(two.get_by_test_id("source-quote")).to_have_count(0)
    expect(two.get_by_test_id("source-truncated")).to_have_count(0)
    expect(two).to_contain_text("Heat flux peaks near the throat.")
    assert l + "Heat" not in two.inner_text()
    # [3] quote без текста: «Цитата приведена в [1]», ссылка ведёт к [1]; номер [3] и «Открыть источник» на месте
    expect(three).to_contain_text("[3]")
    expect(three.get_by_test_id("source-quote")).to_have_count(0)
    ref = three.get_by_test_id("source-quoted-in")
    expect(ref).to_have_text(tx["in"])
    expect(three.get_by_test_id("source-open")).to_be_visible()
    expect(ref.locator("a")).to_have_attribute("aria-label", tx["in_label"])
    target = ref.locator("a").get_attribute("href")
    assert target == "#" + one.get_attribute("id"), (target, one.get_attribute("id"))
    # [4] опасные ссылки: ни одной ссылки; лицензия текстом; «сокращено»; имя файла вместо названия, переносится
    expect(four.locator("a")).to_have_count(0)
    expect(four.get_by_test_id("source-open")).to_have_count(0)
    expect(four.get_by_test_id("source-license")).to_have_text(tx["mit"])
    expect(four.get_by_test_id("source-truncated")).to_have_text(tx["cut"])
    expect(four).to_contain_text(LONG)
    assert "javascript:" not in details.inner_html() and "data:text" not in details.inner_html()
    over = details.evaluate("d => [...d.querySelectorAll('li, li *')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible').length")
    assert over == 0, f"переполнение по ширине: {over}"
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "горизонтальная прокрутка страницы"


def check_focus(page, details, name):
    """Переход по [k], когда цель уже на экране: фокус и заметная обводка; после ухода фокуса отметка снимается."""
    items = details.locator("ol > li")
    one, three = items.nth(0), items.nth(2)
    link = three.get_by_test_id("source-quoted-in").locator("a")
    three.scroll_into_view_if_needed()
    one.scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    vh = page.viewport_size["height"]
    box = one.bounding_box()
    assert box and box["y"] >= 0 and box["y"] + 20 <= vh, ("цель не на экране", box)
    before = one.evaluate("e => getComputedStyle(e).outlineStyle")
    link.click()
    expect(one).to_be_focused()
    expect(one).to_have_attribute("data-cite-target", "")
    page.wait_for_timeout(500)
    st = one.evaluate("e => { const c = getComputedStyle(e); return [c.outlineStyle, parseFloat(c.outlineWidth), c.backgroundColor] }")
    assert before == "none" and st[0] != "none" and st[1] >= 2, (before, st)
    assert st[2] not in ("rgba(0, 0, 0, 0)", "transparent"), st
    page.screenshot(path=str(OUT / f"focus_{name}.png"))
    page.mouse.click(2, 2)
    expect(one).not_to_have_attribute("data-cite-target", "")
    # Клик мышью по самому пункту не включает обводку
    one.click(position={"x": 5, "y": 5})
    assert one.evaluate("e => getComputedStyle(e).outlineStyle") == "none"


def check_ambig(page, details, lang):
    title, lic, ref_text, ref_label = AMBIG_TEXT[lang]
    items = details.locator("ol > li")
    expect(items).to_have_count(6)
    # разные файлы с одной ссылкой, одно имя файла с разными названиями — отсылки нет
    for i in (1, 3):
        expect(items.nth(i).get_by_test_id("source-quoted-in")).to_have_count(0)
    # то же имя файла в другом регистре, то же название — отсылка к [3]
    ref = items.nth(5).get_by_test_id("source-quoted-in")
    expect(ref).to_have_text(ref_text)
    expect(ref.locator("a")).to_have_attribute("aria-label", ref_label)
    assert ref.locator("a").get_attribute("href") == "#" + items.nth(2).get_attribute("id")
    facts = items.nth(4)
    expect(facts).to_contain_text(title)
    expect(facts.get_by_test_id("source-license")).to_have_text(lic)
    expect(facts.locator("a")).to_have_count(0)
    assert "evil.example" not in details.inner_html()


def check_legacy(details):
    expect(details.locator("ol > li")).to_have_count(2)
    expect(details).to_contain_text("Сопла ЖРД.pdf")
    expect(details).to_contain_text("2.1 · стр. 12")
    for tid in ("source-links", "source-open", "source-license", "source-quote", "source-truncated", "source-quoted-in"):
        expect(details.get_by_test_id(tid)).to_have_count(0)
    expect(details.locator("a")).to_have_count(0)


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
    details = summary.locator("xpath=..")
    return ctx, page, errors, details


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
    details = summary.locator("xpath=..")
    return ctx, page, errors, details


def shot(page, details, name):
    details.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"{name}.png"))
    details.screenshot(path=str(OUT / f"{name}_block.png"))


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    if os.environ.get("SHOT_LEGACY") == "1":
        # Только прежний вид: для сравнения скриншотов со сборкой без этих изменений
        for where, fn in (("knowledge", knowledge_page), ("lab", lab_chat)):
            for theme, width in (("light", 1440), ("dark", 390)):
                ctx, page, errors, details = fn(browser, "ru", theme, width, LEGACY)
                expect(details.locator("ol > li")).to_have_count(2)
                page.wait_for_timeout(400)
                details.screenshot(path=str(OUT / f"legacy_{where}_{width}_{theme}_block.png"))
                ctx.close()
        browser.close()
        print("LEGACY SHOTS OK")
        sys.exit(0)
    runs = [("ru", "light", 1440), ("ru", "dark", 1440), ("ru", "light", 390), ("ru", "dark", 390), ("en", "light", 1440), ("zh", "dark", 390)]
    for where, fn in (("knowledge", knowledge_page), ("lab", lab_chat)):
        for lang, theme, width in runs:
            ctx, page, errors, details = fn(browser, lang, theme, width, SOURCES)
            check_full(page, details, lang)
            shot(page, details, f"{where}_{lang}_{width}_{theme}")
            check_focus(page, details, f"{where}_{lang}_{width}_{theme}")
            assert not errors, errors
            ctx.close()
            print("ok", where, lang, width, theme, flush=True)
        for lang, theme, width in (("ru", "dark", 390), ("en", "light", 1440), ("zh", "dark", 1440)):
            ctx, page, errors, details = fn(browser, lang, theme, width, AMBIG)
            check_ambig(page, details, lang)
            shot(page, details, f"{where}_ambig_{lang}_{width}_{theme}")
            assert not errors, errors
            ctx.close()
            print("ok ambig", where, lang, width, theme, flush=True)
        for theme, width in (("light", 1440), ("dark", 390)):
            ctx, page, errors, details = fn(browser, "ru", theme, width, LEGACY)
            check_legacy(details)
            shot(page, details, f"{where}_legacy_{width}_{theme}")
            assert not errors, errors
            ctx.close()
            print("ok legacy", where, width, theme, flush=True)
    browser.close()
print("ALL OK")
