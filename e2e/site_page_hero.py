"""Шапки разделов: h1 начинается на одной высоте во всех основных разделах; шапка прозрачная (08.12).

    python3 e2e/site_page_hero.py [OUT_DIR]   # BASE=http://localhost:4173

Лаборатория без чатов и с открытым чатом, Моделплейс, Фабрика, Ядро знаний, Инструкция, Тарифы, О компании;
1440, 1024, 390; светлая и тёмная тема; гость и вошедший пользователь (у гостя открытого чата нет, T183 — только Лаборатория без чатов). getBoundingClientRect().top у h1 совпадает ±2 px: с 1024 px — 30 px (на уровне кнопок шапки; +16 px над заголовками разделов, замечание дизайнера 22.12), на телефоне — 76 px
(под кнопками). Моделплейс и Ядро знаний с кнопкой действия в шапке — с 1024 px тоже 76 px (HERO_BELOW_HEADER), заголовки по центру (Лаборатория, Фабрика) — 76 px при 1024–1343 (HERO_CENTER_CLEAR). Строки h1 не пересекают кнопки шапки; если кнопки шире (у вошедшего в Лаборатории «Локальный файл»), h1 по центру уходит под них. Шапка без фона и линии, pointer-events: none, у кнопок свой фон.
Исключение: открытый чат Лаборатории — шапка над контентом (overlayHeader=false), h1 сразу под ней (64 px), на телефоне —
сразу под вкладками «Диалог / Спецификация». На Фабрике нет плитки-иконки над заголовком.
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
         ("help", "/help"), ("pricing", "/pricing"), ("about", "/about"), ("lab_chat", "/lab?conversation=c-chamber")]
# Строки текста h1 (Range.getClientRects) не пересекаются с кнопками шапки
HIT = """() => { const hdr = document.querySelector('header'); const r = (e) => e.getBoundingClientRect();
  const btns = [...hdr.querySelectorAll('[data-header-actions] > *, button[aria-label]')].filter((e) => r(e).width > 0);
  const h = [...document.querySelectorAll('h1')].find((e) => e.offsetParent);
  const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT); const rects = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) { const g = document.createRange(); g.selectNodeContents(n); rects.push(...g.getClientRects()); }
  return rects.filter((a) => a.width > 1 && btns.some((b) => { const q = r(b);
    return a.left < q.right && a.right > q.left && a.top < q.bottom && a.bottom > q.top; })).length; }"""
HEADER = """() => { const h = document.querySelector('header'); const s = getComputedStyle(h);
  const pills = [...h.querySelectorAll('[data-header-actions] :is(button, a)')].filter((e) => e.getBoundingClientRect().width > 0)
    .map((e) => getComputedStyle(e).backgroundColor);
  return { bg: s.backgroundColor, line: s.borderBottomWidth, shadow: s.boxShadow, pe: s.pointerEvents, pos: s.position, pills }; }"""
# Верх h1 с учётом его padding-top (HERO_CENTER_CLEAR / HERO_BELOW_HEADER опускают текст отступом внутри h1)
TOP = "() => { const h = [...document.querySelectorAll('h1')].find((e) => e.offsetParent); return h ? h.getBoundingClientRect().top + parseFloat(getComputedStyle(h).paddingTop) : null; }"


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
            expect(page.get_by_text("У вас пока нет объектов")).to_have_count(1 if user else 0)
            expect(page.get_by_role("button", name="Новый объект").locator("visible=true").first).to_be_visible()
        if name == "lab_chat":
            expect(page.get_by_text("У вас пока нет объектов")).to_have_count(0)
        page.wait_for_timeout(300)
        tops[name] = page.evaluate(TOP)
        assert page.evaluate(HIT) == 0, (name, width, "h1 заезжает под кнопки шапки")
        hd = page.evaluate(HEADER)
        assert hd["bg"] == "rgba(0, 0, 0, 0)" and hd["line"] == "0px" and hd["shadow"] == "none", (name, hd)
        assert hd["pe"] == "none" and hd["pos"] == "absolute", (name, hd)
        assert hd["pills"] and all(c != "rgba(0, 0, 0, 0)" for c in hd["pills"]), (name, hd)
        if name == "lab_empty" and user and width >= 1344:
            # Регрессия после #211: у вошедшего в Лаборатории в шапке есть «Локальный файл» (сборка с VITE_ENABLE_KOMPAS_LAB) —
            # кнопки шире 190 px, и h1 по центру должен уйти под них (data-hdr-wide). Здесь такая кнопка подставляется в шапку.
            page.evaluate("""() => { const b = document.createElement('button'); b.type = 'button'; b.dataset.e2eWide = '';
              b.textContent = 'Локальный файл'; b.className = 'h-9 w-40 shrink-0 rounded-lg bg-surface';
              document.querySelector('[data-header-actions]').prepend(b); }""")
            expect(page.locator("[data-hdr][data-hdr-wide]")).to_have_count(1)
            page.wait_for_timeout(100)
            assert abs(page.evaluate(TOP) - 76) <= 2, (width, "h1 не ушёл под широкие кнопки шапки", page.evaluate(TOP))
            assert page.evaluate(HIT) == 0, (width, "h1 заезжает под широкие кнопки шапки")
            page.evaluate("() => document.querySelector('[data-e2e-wide]').remove()")
            expect(page.locator("[data-hdr][data-hdr-wide]")).to_have_count(0)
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
                    base = tops["help"]
                    # С lg под кнопки опускаются: Моделплейс и Ядро знаний (кнопка действия в шапке) всегда, заголовки по центру
                    # (Лаборатория без чатов, Фабрика) — если область уже 1056 px (1024–1343 px при развёрнутом сайдбаре)
                    below = ("modelplace", "knowledge") + (("lab_empty", "factory") if width < 1344 else ()) if width >= 1024 else ()
                    for n in below:
                        assert abs(tops[n] - 76) <= 2, (width, theme, user, n, tops[n])
                    names = [n for n, _ in PAGES if n in tops and (n != "lab_chat" or tops.get("tabs_bottom") is None)]
                    bad = {n: tops[n] for n in names if abs(tops[n] - base) > 2}
                    names = [n for n in names if n != "lab_chat" and n not in below]
                    bad = {n: tops[n] for n in names if abs(tops[n] - base) > 2}
                    assert not bad, (width, theme, user, base, bad)
                    assert abs(base - (30 if width >= 1024 else 76)) <= 2, (width, theme, user, base)
                    if tops.get("tabs_bottom") is not None:
                        # Телефон, открытый чат: h1 сразу под вкладками «Диалог / Спецификация»
                        assert abs(tops["lab_chat"] - tops["tabs_bottom"]) <= 2, (width, theme, user, tops)
                    elif "lab_chat" in tops:
                        assert abs(tops["lab_chat"] - 64) <= 2, (width, theme, user, tops)
                    print("ok", width, theme, "user" if user else "guest", {k: round(v) for k, v in tops.items() if v is not None}, flush=True)
        browser.close()
    print("OK")
