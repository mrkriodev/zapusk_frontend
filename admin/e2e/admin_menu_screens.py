"""T139: меню с группами и панель вкладок Ядра знаний. Сборка админки на :4194.

python3 admin/e2e/admin_menu_screens.py [OUT_DIR] [before|after]
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_knowledge  # noqa: F401  (мок-API ядра знаний регистрируется в install_mocks)
from mock_api import ENGINEER, EXPORT, ME, SUPPORT, TRAINER, install_mocks
from ideas2_screens_helpers import ARGS

BASE = "http://localhost:4194"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/admin-menu")
MODE = sys.argv[2] if len(sys.argv) > 2 else "after"
OUT.mkdir(parents=True, exist_ok=True)


def ctx_page(browser, width, height=900, dark=False, me=ME, collapsed=False):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    ctx.add_init_script("localStorage.setItem('zapusk.admin.nav.collapsed','%s')" % ("1" if collapsed else "0"))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, "/tmp/test_chamber.stl", me=me)
    return page, errors


def tabs_report(page):
    """Геометрия кнопок панели Ядра знаний: высоты, вылезание за контейнер, перекрытия."""
    return page.evaluate("""() => {
      const nav = document.querySelector('nav[aria-label="Ядро знаний"]');
      if (!nav) return null;
      const nb = nav.getBoundingClientRect();
      const main = nav.closest('main') || document.body;
      const mb = main.getBoundingClientRect();
      const items = [...nav.querySelectorAll('a')].map(a => { const r = a.getBoundingClientRect(); const s = getComputedStyle(a);
        return {t: a.textContent.trim(), x: Math.round(r.left), r: Math.round(r.right), y: Math.round(r.top), h: Math.round(r.height), color: s.color, bg: s.backgroundColor}; });
      return {nav: {l: Math.round(nb.left), r: Math.round(nb.right), sw: nav.scrollWidth, cw: nav.clientWidth}, main: {l: Math.round(mb.left), r: Math.round(mb.right)}, items,
              docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth};
    }""")


def knowledge_shots(browser, prefix):
    for w in (1440, 1024, 390):
        for dark in (False, True):
            page, errors = ctx_page(browser, w, dark=dark)
            page.goto(BASE + "/knowledge")
            expect(page.get_by_role("heading", name="Ядро знаний", exact=True)).to_be_visible()
            page.wait_for_timeout(700)
            name = f"{prefix}_knowledge_{w}_{'dark' if dark else 'light'}"
            page.screenshot(path=str(OUT / (name + ".png")), full_page=False)
            print(name, json.dumps(tabs_report(page), ensure_ascii=False))
            assert not errors, errors
            page.context.close()


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    if MODE == "before":
        knowledge_shots(browser, "before")
        browser.close()
        sys.exit(0)
    knowledge_shots(browser, "after")

    # ── меню: группы, подсветка, авто-раскрытие ───────────────────────────────
    for dark in (False, True):
        page, errors = ctx_page(browser, 1440, dark=dark)
        side = page.get_by_role("navigation", name="Разделы")
        page.goto(BASE + "/reasons")  # старый маршрут = закладка
        expect(page.get_by_role("heading", name="Правила модерации", exact=True)).to_be_visible()
        expect(page.get_by_role("navigation", name="Навигационная цепочка")).to_contain_text("Моделплейс")
        mp = side.get_by_role("button", name="Моделплейс")
        expect(mp).to_have_attribute("aria-expanded", "true")  # открыт подпункт → группа раскрыта
        expect(side.get_by_role("link", name="Правила модерации")).to_have_attribute("aria-current", "page")
        expect(side.get_by_role("link", name="Причины модерации")).to_have_count(0)
        ideas = side.locator("[data-group=ideas] > button")
        expect(ideas).to_have_attribute("aria-expanded", "false")
        ideas.click()
        expect(ideas).to_have_attribute("aria-expanded", "true")
        expect(side.get_by_role("link", name="Шаблоны ответов")).to_be_visible()
        expect(side.get_by_role("link", name="Все идеи")).to_be_visible()
        # Свернуть и развернуть группу вручную
        mp.click(); expect(side.get_by_role("link", name="Словари автопроверки")).to_be_hidden()
        mp.click(); expect(side.get_by_role("link", name="Словари автопроверки")).to_be_visible()
        page.mouse.move(700, 400); page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"after_menu_groups_{'dark' if dark else 'light'}.png"))
        expect(side.get_by_role("link", name="Агенты")).to_be_visible()  # раздел из #86 на месте
        # «Модули»: подписи в одну строку, последняя видна целиком после прокрутки меню
        mods = page.evaluate("""() => { const n = document.querySelector('nav[aria-label="Разделы"]'); n.scrollTop = 1e5;
          const nb = n.getBoundingClientRect();
          return [...n.querySelectorAll('li[aria-disabled]')].map(l => { const s = l.querySelector('span'), r = l.getBoundingClientRect();
            return {t: s.textContent, h: Math.round(r.height), over: s.scrollWidth > s.clientWidth + 1, lines: Math.round(s.getBoundingClientRect().height / 16), inside: r.bottom <= nb.bottom + 1}; }); }""")
        assert all(m["h"] == 36 and not m["over"] and m["lines"] == 1 and m["inside"] for m in mods), mods
        page.wait_for_timeout(200)
        page.screenshot(path=str(OUT / f"after_menu_modules_{'dark' if dark else 'light'}.png"), clip={"x": 0, "y": 900 - 420, "width": 264, "height": 420})
        # Переход в «Шаблоны ответов»: подсветка, крошки
        side.get_by_role("link", name="Шаблоны ответов").click()
        expect(page.get_by_role("heading", name="Шаблоны ответов", exact=True)).to_be_visible()
        expect(side.get_by_role("link", name="Шаблоны ответов")).to_have_attribute("aria-current", "page")
        expect(page.get_by_role("navigation", name="Навигационная цепочка").get_by_role("link", name="Идеи")).to_be_visible()
        assert not errors, errors
        page.context.close()

    # ── свёрнутое меню: подсказки и всплывающий список группы ────────────────
    for dark in (False, True):
        page, errors = ctx_page(browser, 1440, dark=dark, collapsed=True)
        page.goto(BASE + "/terms")
        expect(page.get_by_role("heading", name="Словари автопроверки", exact=True)).to_be_visible()
        side = page.get_by_role("navigation", name="Разделы")
        dash = side.get_by_role("link", name="Сводка")
        dash.hover()
        expect(page.get_by_role("tooltip")).to_have_text("Сводка")
        mp = side.get_by_role("button", name="Моделплейс")
        mp.hover()
        expect(mp).to_have_attribute("aria-expanded", "true")
        fly = page.locator("#rail-group-modelplace")
        expect(fly.get_by_role("link", name="Словари автопроверки")).to_have_attribute("aria-current", "page")
        expect(fly.get_by_role("link", name="Правила модерации")).to_be_visible()
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"after_menu_collapsed_{'dark' if dark else 'light'}.png"))
        # Клавиатура: Esc закрывает, ArrowRight открывает и ставит фокус в список
        page.keyboard.press("Escape")
        page.mouse.move(900, 500)
        expect(mp).to_have_attribute("aria-expanded", "false")
        mp.focus(); page.keyboard.press("ArrowRight")
        expect(fly.get_by_role("link").first).to_be_focused()
        fly.get_by_role("link", name="Правила модерации").click()
        expect(page.get_by_role("heading", name="Правила модерации", exact=True)).to_be_visible()
        # Развернуть меню — сохраняется
        page.get_by_role("button", name="Развернуть меню").click()
        expect(page.get_by_role("button", name="Свернуть меню")).to_be_visible()
        assert page.evaluate("localStorage.getItem('zapusk.admin.nav.collapsed')") == "0"
        assert not errors, errors
        page.context.close()

    # ── права: подпункт по своему праву, пустая группа скрыта ────────────────
    cases = [
        (ME, {"Моделплейс": ["Каталог", "Словари автопроверки", "Правила модерации"], "Идеи": ["Все идеи", "Шаблоны ответов"]}),
        (SUPPORT, {"Моделплейс": ["Каталог", "Словари автопроверки"], "Идеи": ["Все идеи", "Шаблоны ответов"]}),
        (EXPORT, {"Моделплейс": ["Словари автопроверки"], "Идеи": None}),
        (TRAINER, {"Моделплейс": None, "Идеи": None}),
        (ENGINEER, {"Моделплейс": None, "Идеи": None}),
    ]
    for me, groups in cases:
        page, errors = ctx_page(browser, 1440, me=me)
        page.goto(BASE + "/jobs")
        side = page.get_by_role("navigation", name="Разделы")
        expect(side).to_be_visible()
        for g, kids in groups.items():
            gid = "modelplace" if g == "Моделплейс" else "ideas"
            btn = side.locator(f"[data-group={gid}] > button")
            if kids is None:
                expect(btn).to_have_count(0)
                continue
            if btn.get_attribute("aria-expanded") == "false":
                btn.click()
            got = side.locator(f"#nav-group-{gid} a").all_inner_texts()
            got = [x.split("\n")[0].strip() for x in got]
            assert got == kids, (me["roles"], g, got)
        print("roles ok", me["roles"])
        page.context.close()

    # ── телефон: выдвижное меню с группами ───────────────────────────────────
    page, errors = ctx_page(browser, 390, height=844)
    page.goto(BASE + "/idea-templates")
    page.get_by_role("button", name="Открыть меню").click()
    side = page.get_by_role("navigation", name="Разделы")
    expect(side.locator("[data-group=ideas] > button")).to_have_attribute("aria-expanded", "true")
    expect(side.get_by_role("link", name="Шаблоны ответов")).to_have_attribute("aria-current", "page")
    page.screenshot(path=str(OUT / "after_menu_mobile_390.png"))
    assert not errors, errors
    page.context.close()

    # ── Ядро знаний: панель разделов не вылезает, все пункты видны ───────────
    for w in (1440, 1024, 390):
        page, _ = ctx_page(browser, w)
        for path in ("/knowledge", "/knowledge/quality", "/knowledge/sources/ks-0001"):
            page.goto(BASE + path)
            nav = page.get_by_role("navigation", name="Ядро знаний")
            expect(nav).to_be_visible()
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(500)  # графики подстраиваются под ширину после первого кадра
            r = tabs_report(page)
            hs = {i["h"] for i in r["items"]}
            assert len(hs) == 1, (w, path, r["items"])
            assert r["nav"]["sw"] <= r["nav"]["cw"] + 1, (w, path, r["nav"])
            for i in r["items"]:
                assert i["x"] >= r["main"]["l"] and i["r"] <= r["main"]["r"], (w, path, i)
            assert r["docOverflow"] <= 0, (w, path, r["docOverflow"])
            expect(nav.get_by_role("link", name="Добавить источник")).to_be_visible()
        page.context.close()
    print("knowledge tabs ok")
    browser.close()
