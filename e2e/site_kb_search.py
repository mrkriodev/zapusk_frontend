"""«Ядро знаний» (/knowledge): поле поиска без чипов и без выбора раздела, примеры вопросов меняются в placeholder.

    python3 e2e/site_kb_search.py [OUT_DIR]   # BASE=http://localhost:4173

Проверяет: ширина поля = ширина поиска «Моделплейса»; чипов с примерами и select нет; подсказки «Поиск идёт по документам…»
нет; aria-label постоянный «Поиск по ядру знаний»; placeholder меняется по таймеру (в тесте 600 мс вместо 10 с) и не меняется,
пока поле в фокусе или в нём есть текст; при prefers-reduced-motion смена без fade; вопрос уходит на /rag/ask с domain=all;
en и zh — те же правила.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/site_kb_search")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
TICK = 600

TEXT = {
    "ru": ("Поиск по ядру знаний", ["Что такое коэффициент Пуассона материала?", "Как рассчитать прогиб консольной балки?",
                                    "Как определить потери давления в трубопроводе?"], "Поиск идёт по документам"),
    "en": ("Search the knowledge core", ["What is a material's Poisson's ratio?"], "Search covers the knowledge core"),
    "zh": ("搜索知识核心", ["什么是材料的泊松比？"], "检索范围包括"),
}


def open_page(browser, lang, path="/knowledge", reduced=False, width=1440):
    ctx = browser.new_context(viewport={"width": width, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow",
                              reduced_motion="reduce" if reduced else "no-preference")
    ctx.add_init_script(f"window.__ZAPUSK_KB_PLACEHOLDER_MS__={TICK};localStorage.setItem('zapusk.lang','{lang}');"
                        "localStorage.setItem('zapusk.theme','light');localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock(STL).install(page)
    asks = []

    def rag(route):
        asks.append(json.loads(route.request.post_data or "{}"))
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps({"answer": "Коэффициент Пуассона — отношение поперечной деформации к продольной.",
                                       "knowledge_status": "ok", "sources": []}, ensure_ascii=False))
    page.route("**/api/rag/ask*", rag)
    page.goto(BASE + path)
    return ctx, page, errors, asks


def placeholders(page, box, n=3):
    seen = []
    for _ in range(n):
        seen.append(box.get_attribute("placeholder"))
        page.wait_for_timeout(TICK + 400)
    return seen


def check(browser, lang, shots=False):
    label, examples, hint = TEXT[lang]
    ctx, page, errors, asks = open_page(browser, lang)
    box = page.get_by_label(label)
    expect(box).to_be_visible(timeout=15000)
    form = page.locator("form", has=box)
    assert form.locator("select").count() == 0, "в поле остался выбор раздела"
    assert form.get_by_role("combobox").count() == 0
    for text in examples:
        assert page.get_by_role("button", name=text).count() == 0, f"чип с примером: {text}"
    assert page.get_by_text(hint, exact=False).count() == 0, "подсказка под поиском не убрана"

    seen = placeholders(page, box)
    assert len(set(seen)) >= 2, f"placeholder не меняется: {seen}"
    assert seen[0] in examples or lang != "ru", seen
    assert box.get_attribute("aria-label") == label
    layer = form.locator("[data-placeholder]")
    expect(layer).to_have_text(box.get_attribute("placeholder"))
    if shots:
        page.screenshot(path=str(OUT / f"kb-search-{lang}-1440.png"))

    # Фокус — пример не меняется
    box.focus()
    frozen = box.get_attribute("placeholder")
    page.wait_for_timeout(TICK * 3)
    assert box.get_attribute("placeholder") == frozen, "placeholder сменился при фокусе"
    # Текст в поле — слой примера скрыт, пример не меняется и после потери фокуса
    box.fill("x")
    expect(layer).to_have_count(0)
    page.locator("h1").first.click()
    page.wait_for_timeout(TICK * 3)
    assert box.get_attribute("placeholder") == frozen, "placeholder сменился при тексте в поле"

    # Вопрос уходит по всему ядру
    box.fill(examples[0])
    box.press("Enter")
    expect(page.get_by_text("Коэффициент Пуассона — отношение")).to_be_visible(timeout=10000)
    assert asks and "domain" not in asks[-1], asks  # domain «all» сервер получает как отсутствие поля
    assert not errors, errors
    ctx.close()
    print("ok", lang, flush=True)


def check_reduced(browser):
    ctx, page, errors, _ = open_page(browser, "ru", reduced=True)
    box = page.get_by_label("Поиск по ядру знаний")
    expect(box).to_be_visible(timeout=15000)
    layer = page.locator("[data-placeholder]")
    opacities, seen = [], set()
    for _ in range(40):
        opacities.append(layer.evaluate("el => getComputedStyle(el).opacity"))
        seen.add(box.get_attribute("placeholder"))
        page.wait_for_timeout(50)
    assert len(seen) >= 2, f"при reduced motion пример не сменился: {seen}"
    assert set(opacities) == {"1"}, f"при reduced motion есть fade: {sorted(set(opacities))}"
    assert layer.evaluate("el => getComputedStyle(el).transitionProperty") == "none"
    assert not errors, errors
    ctx.close()
    print("ok reduced-motion", flush=True)


def check_width(browser):
    for width in (1440, 1024, 390):
        ctx, page, _, _ = open_page(browser, "ru", width=width)
        box = page.get_by_label("Поиск по ядру знаний")
        expect(box).to_be_visible(timeout=15000)
        kb = page.locator("form", has=box).bounding_box()
        page.goto(BASE + "/modelplace")
        mp = page.locator("form[role=search]").first
        expect(mp).to_be_visible(timeout=15000)
        mb = mp.bounding_box()
        assert abs(kb["width"] - mb["width"]) < 1 and abs(kb["x"] - mb["x"]) < 1, (width, kb, mb)
        ctx.close()
        print("ok width", width, round(kb["width"]), flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch()
        check(browser, "ru", shots=True)
        check(browser, "en")
        check(browser, "zh")
        check_reduced(browser)
        check_width(browser)
        browser.close()
    print("OK")
