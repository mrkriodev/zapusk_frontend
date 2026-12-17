"""no_evidence с фрагментами (бэкенд #282): «Ядро знаний» и чат Лаборатории.

    BASE=http://localhost:4173 python3 e2e/site_kb_no_evidence.py [OUT_DIR]

Ответ /rag/ask и /chat со status=no_evidence и непустыми sources — фиксированный текст SELECTED_ONLY_ANSWER и
отобранные фрагменты. Проверяется:
- блок фрагментов виден, заголовок «Найденные фрагменты, ответ не сформирован (N)», внутри N фрагментов;
- пометка нейтральная — «Модель не сослалась на фрагменты — посмотрите их ниже.», стоит над блоком;
  противоречивой «Подтверждение … не найдено» / «…не нашлось подтверждения…» нет;
- no_evidence без sources — прежняя пометка и блока нет; grounded — прежний заголовок «Источники из ядра знаний (N)»;
- ru/en/zh; нет pageerror.
Скриншоты: светлая 1440 и тёмная 390 (ru), en и zh на 1440.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_chat_progress import ProgressMock  # noqa: E402
from site_confirm_card import ARGS, BASE  # noqa: E402
from site_mock_api import USER, SiteMock  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/kb_no_evidence")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
QUESTION = "Как выбрать степень расширения сопла?"
ANSWER = "Ответ по документам не сформирован: модель не сослалась ни на один фрагмент. Ниже — фрагменты, отобранные по вопросу."
SOURCES = [
    {"citation_id": 1, "chunk_id": "c-1", "source": "Сопла ЖРД.pdf", "page": 12, "chapter": "2.1",
     "excerpt": "Степень расширения — отношение площади среза сопла к площади горла."},
    {"citation_id": 2, "chunk_id": "c-2", "source": "Проектирование камер.pdf", "page": 41, "chapter": "4.3",
     "excerpt": "Оптимальная степень расширения соответствует давлению на срезе, равному давлению окружающей среды."},
]
TEXT = {
    "ru": {"head": "Найденные фрагменты, ответ не сформирован ({n})", "note": "Модель не сослалась на фрагменты — посмотрите их ниже.",
           "grounded": "Источники из ядра знаний ({n})", "box": "Поиск по ядру знаний",
           "old": ("Подтверждение в документах ядра знаний не найдено.", "В ядре знаний не нашлось подтверждения для этого ответа.")},
    "en": {"head": "Fragments found, no answer formed ({n})", "note": "The model did not cite the fragments — see them below.",
           "grounded": "Knowledge core sources ({n})", "box": "Search the knowledge core",
           "old": ("No supporting evidence found in knowledge core documents.", "No supporting evidence for this answer was found in the knowledge core.")},
    "zh": {"head": "找到的片段，未形成回答（{n}）", "note": "模型未引用这些片段，请在下方查看。",
           "grounded": "知识核心来源（{n}）", "box": "搜索知识核心",
           "old": ("未在知识核心文档中找到依据。", "知识核心中未找到支持此回答的依据。")},
}


def context(browser, lang, theme, width):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return ctx, page, errors


def check_block(page, scope, lang, n):
    """Нейтральная пометка над блоком «Найденные фрагменты…», N фрагментов, без противоречивой пометки."""
    tx = TEXT[lang]
    head = tx["head"].format(n=n)
    summary = scope.locator("summary", has_text=head)
    expect(summary).to_be_visible(timeout=15000)
    expect(scope.locator("summary", has_text=tx["grounded"].format(n=n))).to_have_count(0)
    note = scope.get_by_test_id("knowledge-note").last
    expect(note).to_have_text(tx["note"])
    for old in tx["old"]:
        expect(scope.get_by_text(old, exact=True)).to_have_count(0)
    assert note.bounding_box()["y"] < summary.bounding_box()["y"], "пометка должна стоять над блоком фрагментов"
    summary.click()
    details = summary.locator("xpath=..")
    expect(details.locator("ol > li")).to_have_count(n)
    expect(details).to_contain_text("Сопла ЖРД.pdf")
    expect(details).to_contain_text("Оптимальная степень расширения")
    return details


def knowledge_page(browser, lang, theme, width, status="no_evidence", sources=SOURCES):
    ctx, page, errors = context(browser, lang, theme, width)
    SiteMock(STL).install(page)
    page.route("**/api/rag/ask*", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"query": QUESTION, "answer": ANSWER if sources else "Подтверждение не найдено.", "knowledge_status": status, "sources": sources},
        ensure_ascii=False)))
    page.goto(BASE + "/knowledge")
    box = page.get_by_label(TEXT[lang]["box"])
    expect(box).to_be_visible(timeout=15000)
    box.fill(QUESTION)
    box.press("Enter")
    main = page.locator("main")
    tag = f"{lang}-{width}-{theme}"
    if status == "grounded":
        expect(main.locator("summary", has_text=TEXT[lang]["grounded"].format(n=len(sources)))).to_be_visible(timeout=15000)
        expect(main.get_by_test_id("knowledge-note")).to_have_count(0)
        print("knowledge grounded ok", tag)
    elif not sources:
        expect(main.get_by_text(TEXT[lang]["old"][0], exact=True)).to_be_visible(timeout=15000)
        expect(main.locator("details")).to_have_count(0)
        print("knowledge no_evidence without sources ok", tag)
    else:
        expect(main.get_by_text(ANSWER)).to_be_visible(timeout=15000)
        details = check_block(page, main, lang, len(sources))
        details.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"kb-no-evidence-knowledge-{tag}.png"))
        print("knowledge ok", tag)
    assert not errors, errors
    ctx.close()


class LabMock(ProgressMock):
    def __init__(self, status, sources):
        super().__init__("knowledge")
        self.kb = (status, sources)

    def handle(self, route):
        req = route.request
        if req.url.split("?")[0].endswith("/chat") and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            if body.get("text") == QUESTION:
                self.chats.append(body)
                status, sources = self.kb
                return self.knowledge(route, QUESTION, status, ANSWER if sources else "Подтверждение не найдено.", sources, [])
        return super().handle(route)


def lab_chat(browser, lang, theme, width, status="no_evidence", sources=SOURCES):
    ctx, page, errors = context(browser, lang, theme, width)
    LabMock(status, sources).install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    expect(page.locator("[data-confirm-card]")).to_be_visible(timeout=15000)
    box = page.locator("#lab-chat-input")
    expect(box).to_be_enabled(timeout=15000)
    box.fill(QUESTION)
    box.press("Enter")
    tag = f"{lang}-{width}-{theme}"
    if not sources:
        expect(page.get_by_text(TEXT[lang]["old"][1], exact=True)).to_be_visible(timeout=15000)
        expect(page.locator("summary", has_text=TEXT[lang]["head"].format(n=0))).to_have_count(0)
        print("lab no_evidence without sources ok", tag)
    else:
        reply = page.locator("li, article, div").filter(has_text=ANSWER).filter(has=page.locator("details")).last
        expect(reply).to_be_visible(timeout=15000)
        details = check_block(page, reply, lang, len(sources))
        details.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"kb-no-evidence-lab-{tag}.png"))
        print("lab ok", tag)
    assert not errors, errors
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    for lang, theme, width in (("ru", "light", 1440), ("ru", "dark", 390), ("en", "light", 1440), ("zh", "light", 1440)):
        knowledge_page(browser, lang, theme, width)
        lab_chat(browser, lang, theme, width)
    knowledge_page(browser, "ru", "light", 1440, sources=[])
    knowledge_page(browser, "ru", "light", 1440, status="grounded")
    lab_chat(browser, "ru", "light", 1440, sources=[])
    browser.close()
print("ALL OK")
