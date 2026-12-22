"""no_evidence с фрагментами (бэкенд #282): «Ядро знаний» и чат Лаборатории.

    BASE=http://localhost:4173 python3 e2e/site_kb_no_evidence.py [OUT_DIR]

Ответ /rag/ask и /chat со status=no_evidence и непустыми sources. Проверяется:
- заголовок блока нейтральный — «Найденные фрагменты (N)», внутри N фрагментов;
- текст SELECTED_ONLY_ANSWER / INVALID_DECISION_ANSWER сам объясняет, что ниже фрагменты, — серой пометки нет;
- блок проверки величин T151 (answer_checks.explain, ссылки были) — пометка «Ответ не подтверждён — проверьте
  фрагменты ниже.» над блоком;
- в чате Лаборатории перед ответом CORE_FALLBACK_NOTE — правило то же (фраза ищется не только в начале);
- противоречивой «Подтверждение … не найдено» / «…не нашлось подтверждения…» нет ни в одном случае;
- no_evidence без sources — прежняя пометка и блока нет; grounded — прежний заголовок «Источники из ядра знаний (N)»;
- ru/en/zh; нет pageerror.
Скриншоты: светлая 1440 и тёмная 390 (ru), en и zh на 1440 — для SELECTED_ONLY и T151.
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
# Тексты api/rag.py: SELECTED_ONLY_ANSWER, INVALID_DECISION_ANSWER и answer_checks.explain (T151)
SELECTED = ("Модель не сформировала ответ со ссылками на источники. "
            "Ниже — фрагменты базы знаний, отобранные как относящиеся к вопросу. Прочитайте их или уточните вопрос.")
INVALID = ("Модель не смогла дать проверяемый ответ по найденным источникам. "
           "Ниже — фрагменты, найденные поиском; их относимость к вопросу не проверена. Повторите или уточните вопрос.")
T151 = ("Ответ не показан: проверка величин не пройдена (степень расширения 40 в ответе, в источнике 4,0). "
        "Вероятно, перепутаны столбцы таблицы. Откройте источники ниже или уточните вопрос.")
# api/dialog_knowledge.py: в чате Лаборатории перед ответом может стоять CORE_FALLBACK_NOTE
CORE_FALLBACK = "В приложенных файлах ответа нет; ответ дан по общему ядру ZAPUSK."
ANSWERS = {"selected": SELECTED, "invalid": INVALID, "t151": T151,
           "fallback": f"{CORE_FALLBACK}\n\n{SELECTED}", "fallback_t151": f"{CORE_FALLBACK}\n\n{T151}"}
SOURCES = [
    {"citation_id": 1, "chunk_id": "c-1", "source": "Сопла ЖРД.pdf", "page": 12, "chapter": "2.1",
     "excerpt": "Степень расширения — отношение площади среза сопла к площади горла."},
    {"citation_id": 2, "chunk_id": "c-2", "source": "Проектирование камер.pdf", "page": 41, "chapter": "4.3",
     "excerpt": "Оптимальная степень расширения соответствует давлению на срезе, равному давлению окружающей среды."},
]
TEXT = {
    "ru": {"head": "Найденные фрагменты ({n})", "note": "Ответ не подтверждён — проверьте фрагменты ниже.",
           "grounded": "Источники из ядра знаний ({n})", "box": "Поиск по ядру знаний",
           "old": ("Подтверждение в документах ядра знаний не найдено.", "В ядре знаний не нашлось подтверждения для этого ответа.")},
    "en": {"head": "Fragments found ({n})", "note": "The answer is not confirmed — check the fragments below.",
           "grounded": "Knowledge core sources ({n})", "box": "Search the knowledge core",
           "old": ("No supporting evidence found in knowledge core documents.", "No supporting evidence for this answer was found in the knowledge core.")},
    "zh": {"head": "找到的片段（{n}）", "note": "回答未经确认，请查看下方片段。",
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


def check_block(page, scope, lang, n, kind):
    """Блок «Найденные фрагменты (N)»; пометка над ним только для T151; противоречивой пометки нет."""
    tx = TEXT[lang]
    head = tx["head"].format(n=n)
    summary = scope.locator("summary", has_text=head)
    expect(summary).to_be_visible(timeout=15000)
    expect(scope.locator("summary", has_text=tx["grounded"].format(n=n))).to_have_count(0)
    for old in tx["old"]:
        expect(scope.get_by_text(old, exact=True)).to_have_count(0)
    if kind.endswith("t151"):
        note = scope.get_by_test_id("knowledge-note")
        expect(note).to_have_count(1)
        expect(note).to_have_text(tx["note"])
        assert note.bounding_box()["y"] < summary.bounding_box()["y"], "пометка должна стоять над блоком фрагментов"
    else:
        # Текст ответа сам говорит «ниже — фрагменты»: серая пометка его не повторяет
        expect(scope.get_by_test_id("knowledge-note")).to_have_count(0)
        expect(scope.get_by_text(tx["note"], exact=True)).to_have_count(0)
    summary.click()
    details = summary.locator("xpath=..")
    expect(details.locator("ol > li")).to_have_count(n)
    expect(details).to_contain_text("Сопла ЖРД.pdf")
    expect(details).to_contain_text("Оптимальная степень расширения")
    return details


def knowledge_page(browser, lang, theme, width, status="no_evidence", sources=SOURCES, kind="selected"):
    ctx, page, errors = context(browser, lang, theme, width)
    SiteMock(STL).install(page)
    page.route("**/api/rag/ask*", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(
        {"query": QUESTION, "answer": ANSWERS[kind] if sources else "Подтверждение не найдено.", "knowledge_status": status, "sources": sources},
        ensure_ascii=False)))
    page.goto(BASE + "/knowledge")
    box = page.get_by_label(TEXT[lang]["box"])
    expect(box).to_be_visible(timeout=15000)
    box.fill(QUESTION)
    box.press("Enter")
    main = page.locator("main")
    tag = f"{kind}-{lang}-{width}-{theme}"
    if status == "grounded":
        expect(main.locator("summary", has_text=TEXT[lang]["grounded"].format(n=len(sources)))).to_be_visible(timeout=15000)
        expect(main.get_by_test_id("knowledge-note")).to_have_count(0)
        print("knowledge grounded ok", tag)
    elif not sources:
        expect(main.get_by_text(TEXT[lang]["old"][0], exact=True)).to_be_visible(timeout=15000)
        expect(main.locator("details")).to_have_count(0)
        print("knowledge no_evidence without sources ok", tag)
    else:
        expect(main.get_by_text(ANSWERS[kind])).to_be_visible(timeout=15000)
        details = check_block(page, main, lang, len(sources), kind)
        details.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"kb-no-evidence-knowledge-{tag}.png"))
        print("knowledge ok", tag)
    assert not errors, errors
    ctx.close()


class LabMock(ProgressMock):
    def __init__(self, status, sources, kind):
        super().__init__("knowledge")
        self.kb = (status, sources, kind)

    def handle(self, route):
        req = route.request
        if req.url.split("?")[0].endswith("/chat") and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            if body.get("text") == QUESTION:
                self.chats.append(body)
                status, sources, kind = self.kb
                return self.knowledge(route, QUESTION, status, ANSWERS[kind] if sources else "Подтверждение не найдено.", sources, [])
        return super().handle(route)


def lab_chat(browser, lang, theme, width, status="no_evidence", sources=SOURCES, kind="selected"):
    ctx, page, errors = context(browser, lang, theme, width)
    LabMock(status, sources, kind).install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    expect(page.locator("[data-confirm-card]")).to_be_visible(timeout=15000)
    box = page.locator("#lab-chat-input")
    expect(box).to_be_enabled(timeout=15000)
    box.fill(QUESTION)
    box.press("Enter")
    tag = f"{kind}-{lang}-{width}-{theme}"
    if not sources:
        expect(page.get_by_text(TEXT[lang]["old"][1], exact=True)).to_be_visible(timeout=15000)
        expect(page.locator("summary", has_text=TEXT[lang]["head"].format(n=0))).to_have_count(0)
        print("lab no_evidence without sources ok", tag)
    else:
        reply = page.locator("li, article, div").filter(has_text=ANSWERS[kind].split("\n\n")[-1]).filter(has=page.locator("details")).last
        expect(reply).to_be_visible(timeout=15000)
        details = check_block(page, reply, lang, len(sources), kind)
        details.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"kb-no-evidence-lab-{tag}.png"))
        print("lab ok", tag)
    assert not errors, errors
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    for lang, theme, width in (("ru", "light", 1440), ("ru", "dark", 390), ("en", "light", 1440), ("zh", "light", 1440)):
        for kind in ("selected", "t151"):
            knowledge_page(browser, lang, theme, width, kind=kind)
            lab_chat(browser, lang, theme, width, kind=kind)
    knowledge_page(browser, "ru", "light", 1440, kind="invalid")
    # CORE_FALLBACK_NOTE перед ответом: SELECTED_ONLY всё равно без пометки, T151 — с пометкой
    lab_chat(browser, "ru", "light", 1440, kind="fallback")
    lab_chat(browser, "ru", "dark", 390, kind="fallback_t151")
    knowledge_page(browser, "ru", "light", 1440, sources=[])
    knowledge_page(browser, "ru", "light", 1440, status="grounded")
    lab_chat(browser, "ru", "light", 1440, sources=[])
    browser.close()
print("ALL OK")
