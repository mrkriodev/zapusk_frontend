"""Шапки разделов: h1 начинается на одной высоте во всех основных разделах (общий PAGE_HERO_TOP).

    python3 e2e/site_page_hero.py [OUT_DIR]   # BASE=http://localhost:4173

Лаборатория без чатов и с открытым чатом, Моделплейс, Фабрика, Ядро знаний, Инструкция, Тарифы, О компании;
1440, 1024, 390; светлая и тёмная тема; гость и вошедший пользователь (у гостя открытого чата нет, T183 — только Лаборатория без чатов). getBoundingClientRect().top у h1 совпадает ±2 px.
Исключение: открытый чат Лаборатории на телефоне — над h1 вкладки «Диалог / Спецификация»; там тот же отступ
отсчитывается от низа вкладок. На Фабрике нет плитки-иконки над заголовком.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/site_page_hero")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
CONV = re.compile(r"/api/conversations(\?.*)?$")
PAGES = [("lab_empty", "/lab"), ("modelplace", "/modelplace"), ("factory", "/factory"), ("knowledge", "/knowledge"),
         ("help", "/help"), ("pricing", "/pricing"), ("about", "/about"), ("lab_chat", "/lab")]
TOP = "() => { const h = [...document.querySelectorAll('h1')].find((e) => e.offsetParent); return h ? h.getBoundingClientRect().top : null; }"


def no_chats(route):
    if route.request.method != "GET":
        return route.fallback()
    return route.fulfill(status=200, content_type="application/json", body=json.dumps({"items": [], "total": 0}))


def measure(browser, width, height, theme, user):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = f"localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','{theme}');"
    if user:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock(STL).install(page)
    tops = {}
    # T183: у гостя нет «Недавних проектов» и открытого чата — для гостя меряем только lab_empty
    for name, path in (PAGES if user else [x for x in PAGES if x[0] != "lab_chat"]):
        if name == "lab_empty":
            page.route(CONV, no_chats)
        elif name == "lab_chat":
            page.unroute(CONV)
        page.goto(BASE + path)
        h1 = page.locator("h1:visible").first
        expect(h1).to_be_visible(timeout=15000)
        if name == "lab_empty":
            # T183: гостю фразу про чаты не показываем, кнопка «Новый объект» остаётся
            expect(page.get_by_text("У вас пока нет чатов")).to_have_count(1 if user else 0)
            expect(page.get_by_role("button", name="Новый объект").locator("visible=true").first).to_be_visible()
        if name == "lab_chat":
            expect(page.get_by_text("У вас пока нет чатов")).to_have_count(0)
        page.wait_for_timeout(300)
        tops[name] = page.evaluate(TOP)
        if name == "factory":
            # Плитки-иконки (скруглённый квадрат) над заголовком больше нет
            assert page.evaluate("() => { const h = document.querySelector('h1'); return h.previousElementSibling === null; }"), "над h1 Фабрики что-то есть"
        if name == "lab_chat":
            tabs = page.get_by_role("tablist", name="Режим Лаборатории")
            tops["tabs_bottom"] = tabs.evaluate("el => el.parentElement.getBoundingClientRect().bottom") if tabs.is_visible() else None
        if width in (1440, 390) and ((width == 1440 and theme == "light") or (width == 390 and theme == "dark")):
            page.screenshot(path=str(OUT / f"{name}_{width}_{theme}_{'user' if user else 'guest'}.png"))
    assert not errors, errors
    ctx.close()
    return tops


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width, height in ((1440, 900), (1024, 768), (390, 844)):
            for theme in ("light", "dark"):
                for user in (False, True):
                    tops = measure(browser, width, height, theme, user)
                    base = tops["modelplace"]
                    names = [n for n, _ in PAGES if n in tops and (n != "lab_chat" or tops.get("tabs_bottom") is None)]
                    bad = {n: tops[n] for n in names if abs(tops[n] - base) > 2}
                    assert not bad, (width, theme, user, base, bad)
                    if tops.get("tabs_bottom") is not None:
                        # Телефон, открытый чат: тот же отступ, но от вкладок «Диалог / Спецификация»
                        header_bottom = 64
                        gap = tops["lab_chat"] - tops["tabs_bottom"]
                        assert abs(gap - (base - header_bottom)) <= 2, (width, theme, user, gap, base)
                    print("ok", width, theme, "user" if user else "guest", {k: round(v) for k, v in tops.items() if v is not None}, flush=True)
        browser.close()
    print("OK")
