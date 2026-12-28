"""Страницы источника «стр. N–M» по необязательному page_end — «Ядро знаний» (/rag/ask) и чат Лаборатории (/chat), на моках.

    BASE=http://localhost:4173 python3 e2e/site_kb_page_range.py [OUT_DIR]

Контракт (backend #478): page остаётся; page_end необязателен — фрагмент (или цитата) идёт через несколько страниц.
- page_end больше page — «стр. 214–216» (en «pp. 214–216», zh «第 214–216 页»);
- page_end нет или равен page — «стр. 12», как раньше;
- ru/en/zh; 1440×900 и 390×844 без горизонтальной прокрутки.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import ARGS, BASE  # noqa: E402
from site_chat_progress import ProgressMock  # noqa: E402
from site_mock_api import USER, SiteMock  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/kb_page_range")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
QUESTION = "Какой коэффициент теплоотдачи в канале охлаждения?"
ANSWER = "Коэффициент теплоотдачи в канале около 25 кВт/(м²·К) [1], формула Михеева приведена в [2], выбор скорости — в [3]."
TEXT = {
    "ru": {"head": "Источники из ядра знаний ({n})", "box": "Поиск по ядру знаний"},
    "en": {"head": "Knowledge core sources ({n})", "box": "Search the knowledge core"},
    "zh": {"head": "知识核心来源（{n}）", "box": "搜索知识核心"},
}
PAGES = {"ru": ("стр. 214–216", "стр. 12", "стр. 5"), "en": ("pp. 214–216", "p. 12", "p. 5"),
         "zh": ("第 214–216 页", "第 12 页", "第 5 页")}


def sources():
    return [
        {"citation_id": 1, "chunk_id": "q:1", "source": "teploobmen.pdf", "page": 214, "page_end": 216, "chapter": "Глава 4",
         "excerpt": "Коэффициент теплоотдачи в канале около 25 кВт/(м²·К).", "display_mode": "full"},
        {"citation_id": 2, "chunk_id": "q:2", "source": "mikheev.pdf", "page": 12, "chapter": "",
         "excerpt": "Формула Михеева для турбулентного течения.", "display_mode": "full"},
        {"citation_id": 3, "chunk_id": "t:1", "source": "notes.pdf", "page": 5, "page_end": 5, "chapter": "",
         "excerpt": "Скорость охладителя выбирают по допустимой температуре стенки.", "display_mode": "full"},
    ]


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


def shot(page, details, name):
    details.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"{name}.png"))
    details.screenshot(path=str(OUT / f"{name}_block.png"))


def knowledge_page(browser, lang, theme, width, src):
    ctx, page, errors = context(browser, lang, theme, width)
    SiteMock(STL).install(page)
    page.route("**/api/rag/ask*", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"query": QUESTION, "answer": ANSWER, "knowledge_status": "grounded", "sources": src}, ensure_ascii=False)))
    page.goto(BASE + "/knowledge")
    box = page.get_by_label(TEXT[lang]["box"])
    expect(box).to_be_visible(timeout=15000)
    box.fill(QUESTION)
    box.press("Enter")
    summary = page.locator("main summary", has_text=TEXT[lang]["head"].format(n=len(src)))
    expect(summary).to_be_visible(timeout=15000)
    summary.click()
    return ctx, page, errors, summary.locator("xpath=..")


def check(page, details, lang, label):
    items = details.locator("ol > li")
    expect(items).to_have_count(3)
    wide, one, same = PAGES[lang]
    expect(items.nth(0)).to_contain_text(wide)
    expect(items.nth(1)).to_contain_text(one)
    expect(items.nth(2)).to_contain_text(same)
    for i in (1, 2):
        assert "–" not in items.nth(i).inner_text().split(one if i == 1 else same)[1][:2], f"{label}: диапазон у одной страницы"
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{label}: горизонтальная прокрутка"
    print("ok", label)


all_errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    for where, fn in (("knowledge", knowledge_page), ("lab", lab_chat)):
        for lang, theme, width in (("ru", "light", 1440), ("ru", "dark", 390), ("en", "light", 1440), ("zh", "dark", 390)):
            ctx, page, errors, details = fn(browser, lang, theme, width, sources())
            label = f"{where}_{lang}_{width}_{theme}"
            check(page, details, lang, label)
            shot(page, details, label)
            all_errors += errors
            ctx.close()
    browser.close()
assert not all_errors, all_errors
print("PASS site_kb_page_range")
