"""Свои выпадающие списки на компьютере (T74, PR B по замечаниям дизайнера) — на мок-API.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_selectbox.py [OUT_DIR]          # BASE=http://localhost:4173
    MODE=before python3 e2e/site_selectbox.py OUT    # только снимки «до» (сборка без изменений)

1. Моделплейс, 1440: сортировка (pill) и «Категория» — нажатие открывает свой список: фокус в listbox с именем поля,
   select скрыт из дерева доступности (CDP Accessibility: одно поле или один список, варианты по одному разу,
   активный вариант — aria-activedescendant); ↓ Home End, набор по буквам, Enter, Escape; Tab и Shift+Tab выбирают
   и уводят фокус на соседнее поле; нажатие мимо полей закрывает и до страницы не доходит; нажатие на другой
   SelectBox сразу открывает его; на другое поле — фокус остаётся на нём; размонтирование не оставляет aria-hidden.
2. Внешнее значение и варианты при открытом списке; сбой чанка списка (без preloadReloadAt): без перезагрузки и
   плашки, введённое в форму на месте, поле — системный select; vite:preloadError других чанков — как раньше;
   фокус ушёл, пока чанк грузился; мышь, затем касание того же поля — один список; blur окна закрывает список;
   внутри iframe список не мигает.
3. «Предложить идею»: список внутри окна aria-modal, не обрезан; Escape закрывает только список; Tab / Shift+Tab
   из списка — соседние поля окна; «Описание идеи» растёт по тексту до 320 px, пересчёт при смене ширины.
4. Форма «Производителям»: стрелка по центру поля; у нижнего края экрана список открывается вверх.
5. Сенсорный экран (390, has_touch, is_mobile): своего списка нет, остаётся системный.
Снимки 1440×900 и 390×844, светлая и тёмная тема.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402
from site_modelplace_mock import ModelplaceMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/site_selectbox")
OUT.mkdir(parents=True, exist_ok=True)
BEFORE = os.environ.get("MODE") == "before"
SUFFIX = "before" if BEFORE else "after"
DEMO = {**USER, "name": "Демо-профиль", "email": "demo@example.test"}
LIST = "[data-select-list]"
CDP = {}


class Mp(ModelplaceMock):
    def route_any(self, route):
        if re.search(r"/modelplace/listings/[^/]+/preview\.(png|stl)", route.request.url):
            return self.err(route, 404, "no_preview")
        return super().route_any(route)


def new_page(browser, width, theme, kind="site", touch=False):
    ctx = browser.new_context(viewport={"width": width, "height": 900 if width > 500 else 844}, locale="ru-RU",
                              timezone_id="Europe/Moscow", service_workers="block", has_touch=touch, is_mobile=touch)
    ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
    init = (f"localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','{theme}');"
            "localStorage.setItem('zapusk.cookieConsent','necessary');"
            "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));"
            % json.dumps(DEMO, ensure_ascii=False))
    ctx.add_init_script(init)
    page = ctx.new_page()
    # Одна CDP-сессия на страницу, до загрузки и без detach: в Chromium 131 (Playwright 1.49) detach сбрасывает
    # эмуляцию, и (pointer: fine) на странице меняется — SelectBox законно закрыл бы список
    CDP[page] = ctx.new_cdp_session(page)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if kind == "mp":
        mp = Mp()
        mp.install(page)
        page.route(re.compile(r".*/api/users/me$"), lambda route: mp.ok(route, DEMO))  # без почты из мока на снимках
    else:
        mock = SiteMock(os.devnull, listings=[], notifications=[], ideas=[])
        mock.install(page)
        page.route("https://zapusk.io/api/users/me", lambda route: mock.ok(route, DEMO))
    return page, errors


def shot(page, name):
    page.wait_for_timeout(250)
    path = OUT / f"{name}_{SUFFIX}.png"
    page.screenshot(path=str(path))
    print("saved", path)


VISIBLE = """() => { const l = document.querySelector('[data-select-list]'); if (!l) return 'нет списка';
  const r = l.getBoundingClientRect();
  if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return 'за краем экрана ' + JSON.stringify(r);
  const o = [...l.querySelectorAll('[role=option]')].filter(e => { const b = e.getBoundingClientRect(); return b.top >= r.top && b.bottom <= r.bottom; });
  if (!o.length) return 'нет видимых вариантов';
  const bad = o.filter(e => { const b = e.getBoundingClientRect(); return !l.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); });
  return bad.length ? 'перекрыто: ' + bad.map(e => e.textContent).join(', ') : ''; }"""


def keys(page, text):
    """Набор по буквам: keydown с key = буква (keyboard.press не знает кириллицу, keyboard.type шлёт только input)."""
    for ch in text:
        page.evaluate("ch => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }))", ch)
        page.wait_for_timeout(60)


def field(scope, label):
    """Поле SelectBox по подписи. У открытого списка то же имя — уточняем до самого select."""
    return scope.get_by_label(label).and_(scope.locator("select"))


def active_text(page):
    aid = page.locator(LIST).get_attribute("aria-activedescendant")
    assert aid, "нет aria-activedescendant"
    return page.locator(f"#{aid}").inner_text().strip()


def ax(page, name, labels=()):
    """Дерево доступности Chromium (CDP): сколько полей combobox и списков listbox с этим именем, фокус и
    активный вариант списка, сколько раз в дереве каждый вариант из labels."""
    nodes = CDP[page].send("Accessibility.getFullAXTree")["nodes"]
    by_dom = {n.get("backendDOMNodeId"): n for n in nodes}
    live = [n for n in nodes if not n.get("ignored")]
    role = lambda n: (n.get("role") or {}).get("value")
    nm = lambda n: str((n.get("name") or {}).get("value", "")).strip()

    def prop(n, key):
        return next((p["value"] for p in n.get("properties", []) if p["name"] == key), {})

    lists = [n for n in live if role(n) == "listbox" and nm(n) == name]
    res = {"combobox": sum(1 for n in live if role(n) == "combobox" and nm(n) == name), "listbox": len(lists)}
    if lists:
        rel = prop(lists[0], "activedescendant").get("relatedNodes") or []
        res["focused"] = bool(prop(lists[0], "focused").get("value"))
        res["active"] = nm(by_dom.get(rel[0].get("backendDOMNodeId"), {})) if rel else None
    res["options"] = {label: sum(1 for n in live if "option" in str(role(n)).lower() and nm(n) == label) for label in labels}
    return res


# Описание элемента с фокусом и соседей по Tab (без самого списка): для проверок Tab / Shift+Tab из списка
TAB_NEIGHBOURS = """sel => { const q = 'a[href],button,input,select,textarea,[tabindex]';
  const ok = e => !e.disabled && e.tabIndex >= 0 && !e.closest('[data-select-list]') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const all = [...document.querySelectorAll(q)].filter(ok); const i = all.indexOf(sel);
  const d = e => e ? e.tagName + ':' + (e.getAttribute('aria-label') || e.name || e.id || e.textContent.trim().slice(0, 30)) : null;
  return { prev: d(all[i - 1]), next: d(all[i + 1]) }; }"""
FOCUSED = """() => { const e = document.activeElement; return e ? e.tagName + ':' + (e.getAttribute('aria-label') || e.name || e.id || e.textContent.trim().slice(0, 30)) : null; }"""
SORTS = ["Сначала новые", "Популярные", "Сначала дешёвые", "Сначала дорогие"]


def expect_closed(page, select):
    expect(page.locator(LIST)).to_have_count(0)
    expect(select).not_to_have_attribute("aria-hidden", "true")
    expect(select).not_to_have_attribute("data-select-open", "true")


def modelplace(browser, theme):
    page, errors = new_page(browser, 1440, theme, "mp")
    page.goto(BASE + "/modelplace")
    expect(page.get_by_text("Моделей: 9")).to_be_visible(timeout=15000)
    sort = field(page, "Сортировка")
    sort.click()
    if BEFORE:
        shot(page, f"mp_sort_1440_{theme}")
        page.close()
        return
    lb = page.locator(LIST)
    expect(lb).to_be_visible()
    # Фокус в списке, у списка имя поля; select скрыт из дерева, рамка фокуса на поле остаётся
    expect(lb).to_be_focused()
    expect(lb).to_have_attribute("role", "listbox")
    expect(lb).to_have_attribute("aria-label", "Сортировка")
    expect(sort).to_have_attribute("aria-hidden", "true")
    expect(sort).to_have_attribute("data-select-open", "true")
    ring = sort.evaluate("e => getComputedStyle(e).boxShadow")
    assert ring and ring != "none", ring
    expect(lb.locator("[role=option][aria-selected=true]")).to_have_text("Сначала новые")
    tree = ax(page, "Сортировка", SORTS)
    assert tree["combobox"] == 0 and tree["listbox"] == 1 and tree["focused"] and tree["active"] == "Сначала новые", tree
    assert all(v == 1 for v in tree["options"].values()), ("варианты в дереве не по одному разу", tree)
    assert page.evaluate(VISIBLE) == "", page.evaluate(VISIBLE)
    sb, lbb = sort.bounding_box(), lb.bounding_box()
    assert lbb["y"] >= sb["y"] + sb["height"] and lbb["width"] >= sb["width"] - 1, (sb, lbb)
    shot(page, f"mp_sort_1440_{theme}")
    # клавиатура: ↓ End Home — активный вариант и в DOM, и в дереве доступности; Escape не меняет значение
    page.keyboard.press("ArrowDown")
    assert active_text(page) == "Популярные"
    assert ax(page, "Сортировка")["active"] == "Популярные"
    page.keyboard.press("End")
    assert active_text(page) == "Сначала дорогие"
    page.keyboard.press("Home")
    assert active_text(page) == "Сначала новые"
    page.keyboard.press("Escape")
    expect_closed(page, sort)
    expect(sort).to_have_value("new")
    expect(sort).to_be_focused()
    tree = ax(page, "Сортировка", SORTS)
    assert tree["combobox"] == 1 and tree["listbox"] == 0, tree
    # закрытый: ↓ открывает, набор «сначала д» — к «Сначала дешёвые», Enter выбирает
    page.keyboard.press("ArrowDown")
    expect(lb).to_be_focused()
    keys(page, "сначала д")
    assert active_text(page) == "Сначала дешёвые"
    page.keyboard.press("Enter")
    expect_closed(page, sort)
    expect(sort).to_have_value("price_asc")
    expect(sort).to_be_focused()
    expect(page).to_have_url(re.compile(r"sort=price_asc"))
    # закрытый: буква открывает и переходит
    page.wait_for_timeout(700)
    keys(page, "п")
    expect(lb).to_be_visible()
    assert active_text(page) == "Популярные"
    # Tab выбирает активный и уводит фокус на следующее поле (список стоит в конце body), Shift+Tab — на предыдущее
    near = sort.evaluate(TAB_NEIGHBOURS)
    page.keyboard.press("Tab")
    expect_closed(page, sort)
    expect(sort).to_have_value("popular")
    assert page.evaluate(FOCUSED) == near["next"], (page.evaluate(FOCUSED), near)
    sort.focus()
    near = sort.evaluate(TAB_NEIGHBOURS)
    page.keyboard.press("ArrowDown")
    expect(lb).to_be_focused()
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Shift+Tab")
    expect_closed(page, sort)
    expect(sort).to_have_value("price_asc")
    assert page.evaluate(FOCUSED) == near["prev"], (page.evaluate(FOCUSED), near)
    # мышь: «Категория» — выбор нажатием; нажатие мимо полей закрывает, до страницы не доходит, фокус — на поле
    cat = field(page.get_by_test_id("catalog-panel"), "Категория")
    cat.click()
    expect(lb).to_be_visible()
    shot(page, f"mp_category_1440_{theme}")
    before_url = page.url
    page.get_by_test_id("catalog-results").locator("li a").first.click()
    expect_closed(page, cat)
    expect(cat).to_be_focused()
    page.wait_for_timeout(300)
    assert page.url == before_url, "нажатие мимо списка дошло до страницы"
    cat.click()
    lb.get_by_role("option").nth(2).click()
    expect_closed(page, cat)
    assert cat.input_value() != ""
    # нажатие на другой SelectBox при открытом списке: первый закрыт, второй сразу открыт, фокус в его списке
    sort.click()
    expect(lb).to_have_attribute("aria-label", "Сортировка")
    cat.click()
    expect(lb).to_have_count(1)
    expect(lb).to_have_attribute("aria-label", "Категория")
    expect(lb).to_be_focused()
    expect(sort).not_to_have_attribute("aria-hidden", "true")
    expect(cat).to_have_attribute("data-select-open", "true")
    page.keyboard.press("Escape")
    expect_closed(page, cat)
    expect(cat).to_be_focused()
    # нажатие на другое поле (ввод цены) закрывает список, фокус остаётся на этом поле, назад не прыгает
    sort.click()
    expect(lb).to_be_visible()
    price = page.get_by_label("Цена от")
    price.click()
    expect_closed(page, sort)
    expect(price).to_be_focused()
    page.wait_for_timeout(300)
    expect(price).to_be_focused()
    # размонтирование при открытом списке (переход на другую страницу): aria-hidden на select не остаётся
    sort.click()
    expect(lb).to_be_visible()
    sort.evaluate("e => { window.__sbSort = e; }")
    page.evaluate("() => { history.pushState({}, '', '/lab'); dispatchEvent(new PopStateEvent('popstate')); }")
    expect(page.locator(LIST)).to_have_count(0, timeout=10000)
    page.wait_for_function("() => !window.__sbSort.isConnected")
    assert page.evaluate("() => window.__sbSort.hasAttribute('aria-hidden')") is False
    assert not errors, errors
    page.close()


def external(browser, theme):
    """Отметка и варианты открытого списка следуют за полем: значение и варианты меняются снаружи."""
    page, errors = new_page(browser, 1440, theme, "mp")
    page.goto(BASE + "/modelplace")
    sort = field(page, "Сортировка")
    expect(sort).to_be_visible(timeout=15000)
    sort.click()
    lb = page.locator(LIST)
    expect(lb.locator("[role=option][aria-selected=true]")).to_have_text("Сначала новые")
    sort.evaluate("e => { e.value = 'price_desc'; }")
    expect(lb.locator("[role=option][aria-selected=true]")).to_have_text("Сначала дорогие")
    assert active_text(page) == "Сначала новые"  # активный вариант (под клавиатурой) не прыгает
    sort.evaluate("e => { const o = document.createElement('option'); o.value = 'x'; o.text = 'Новый вариант'; e.append(o); }")
    expect(lb.locator('[role=option][data-value="x"]')).to_have_text("Новый вариант")
    sort.evaluate("e => e.querySelector('option[value=new]').remove()")
    expect(lb.locator('[role=option][data-value="new"]')).to_have_count(0)
    expect(lb.locator("[role=option][aria-selected=true]")).to_have_text("Сначала дорогие")
    aid = lb.get_attribute("aria-activedescendant")
    assert aid and page.locator(f"#{aid}").count() == 1, aid  # активный вариант — существующий
    page.keyboard.press("End")
    assert active_text(page) == "Новый вариант"
    page.keyboard.press("Escape")
    expect_closed(page, sort)
    assert not errors, errors
    page.close()


POPUP_JS = re.compile(r".*/SelectPopup[^/]*\.js$")
NO_RELOAD = """() => ({ mark: window.__sbMark || 0, banner: !!document.getElementById('zapusk-update-banner'),
  key: sessionStorage.getItem('zapusk.preloadReloadAt') })"""


def broken_chunk(browser, theme):
    """Чанк списка не загрузился (preloadReloadAt не задан): без перезагрузки и плашки, поле — системный select,
    клавиши и мышь не подавлены, aria-expanded/aria-hidden не зависают."""
    page, errors = new_page(browser, 1440, theme, "mp")
    page.route(POPUP_JS, lambda route: route.abort())
    page.goto(BASE + "/modelplace")
    sort = field(page, "Сортировка")
    expect(sort).to_be_visible(timeout=15000)
    page.evaluate("() => { window.__sbMark = 1; }")
    sort.focus()
    page.keyboard.press("ArrowDown")  # первое нажатие ушло на попытку загрузки
    page.wait_for_timeout(800)
    assert page.evaluate(NO_RELOAD) == {"mark": 1, "banner": False, "key": None}, page.evaluate(NO_RELOAD)
    expect_closed(page, sort)
    expect(sort).to_be_focused()
    for attr in ("aria-expanded", "aria-haspopup", "aria-hidden"):
        assert sort.get_attribute(attr) is None, attr
    page.keyboard.press("ArrowDown")  # дальше — как у системного select: стрелка меняет значение
    expect(sort).not_to_have_value("new")
    expect(page).to_have_url(re.compile(r"sort="))
    sort.click()
    page.wait_for_timeout(300)
    expect(page.locator(LIST)).to_have_count(0)
    page.keyboard.press("Escape")
    sort.select_option("price_desc")
    expect(sort).to_have_value("price_desc")
    assert page.evaluate(NO_RELOAD) == {"mark": 1, "banner": False, "key": None}, page.evaluate(NO_RELOAD)
    errors = [e for e in errors if "dynamically imported module" not in e]
    assert not errors, errors
    page.close()


def broken_chunk_form(browser, theme):
    """Форма «Производителям» заполнена, чанк списка не грузится: наведение (предзагрузка) и открытие не
    перезагружают страницу, введённое на месте, выбор работает. vite:preloadError этого чанка до общего
    обработчика не доходит, других чанков — доходит (плашка «Вышло обновление»)."""
    page, errors = new_page(browser, 1440, theme)
    page.route(POPUP_JS, lambda route: route.abort())
    page.goto(BASE + "/")
    company = page.get_by_test_id("vendor-company")
    tech = page.get_by_test_id("vendor-technology")
    tech.evaluate("e => e.scrollIntoView({ block: 'center' })")
    page.evaluate("() => { window.__sbMark = 1; }")
    company.fill("ООО «Аддитив»")
    tech.hover()
    page.wait_for_timeout(1000)
    assert page.evaluate(NO_RELOAD) == {"mark": 1, "banner": False, "key": None}, page.evaluate(NO_RELOAD)
    expect(company).to_have_value("ООО «Аддитив»")
    tech.click()
    page.wait_for_timeout(500)
    expect(page.locator(LIST)).to_have_count(0)
    assert tech.get_attribute("aria-hidden") is None
    page.keyboard.press("Escape")
    tech.select_option("EBM")
    expect(tech).to_have_value("EBM")
    expect(company).to_have_value("ООО «Аддитив»")
    assert page.evaluate(NO_RELOAD) == {"mark": 1, "banner": False, "key": None}, page.evaluate(NO_RELOAD)
    # vite:preloadError: своего чанка — останавливается, чужого — доходит до общего обработчика
    fire = "url => dispatchEvent(Object.assign(new Event('vite:preloadError', { cancelable: true }), { payload: new Error('Failed to fetch dynamically imported module: ' + url) }))"
    page.evaluate(fire, BASE + "/assets/SelectPopup-x1.js")
    page.wait_for_timeout(300)
    assert page.evaluate(NO_RELOAD) == {"mark": 1, "banner": False, "key": None}, page.evaluate(NO_RELOAD)
    page.evaluate("() => sessionStorage.setItem('zapusk.preloadReloadAt', String(Date.now()))")  # вместо перезагрузки — плашка
    page.evaluate(fire, BASE + "/assets/DualCompare-x1.js")
    expect(page.locator("#zapusk-update-banner")).to_be_visible()
    assert page.evaluate("() => window.__sbMark") == 1
    errors = [e for e in errors if "dynamically imported module" not in e]
    assert not errors, errors
    page.close()


def window_blur(browser, theme):
    """Уход из вкладки или окна (blur window) закрывает список и снимает aria-hidden; фокус — на поле.
    Внутри iframe открытие не мигает: список открыт и остаётся открытым."""
    page, errors = new_page(browser, 1440, theme, "mp")
    page.goto(BASE + "/modelplace")
    sort = field(page, "Сортировка")
    expect(sort).to_be_visible(timeout=15000)
    sort.click()
    lb = page.locator(LIST)
    expect(lb).to_be_focused()
    page.evaluate("() => dispatchEvent(new Event('blur'))")
    expect_closed(page, sort)
    expect(sort).to_be_focused()
    sort.click()
    expect(lb).to_be_focused()
    page.keyboard.press("Escape")
    expect_closed(page, sort)
    # Сайт внутри iframe: страница-обёртка с тем же адресом сайта
    page.route(BASE + "/__sb_frame", lambda route: route.fulfill(content_type="text/html",
               body='<!doctype html><input id="outer" aria-label="Снаружи"><iframe src="/modelplace" style="width:1400px;height:860px;border:0"></iframe>'))
    page.goto(BASE + "/__sb_frame")
    page.locator("#outer").focus()
    frame = page.frame_locator("iframe")
    inner = frame.get_by_label("Сортировка").and_(frame.locator("select"))
    expect(inner).to_be_visible(timeout=15000)
    fr = next(f for f in page.frames if f != page.main_frame)
    fr.evaluate("""() => { window.__sbRemoved = 0; new MutationObserver(ms => ms.forEach(m => [...m.removedNodes]
        .forEach(n => { if (n.matches && n.matches('[data-select-list]')) window.__sbRemoved++; }))).observe(document, { childList: true, subtree: true }); }""")
    inner.click()
    flb = frame.locator(LIST)
    for _ in range(4):
        expect(flb).to_be_visible()
        page.wait_for_timeout(200)
    expect(flb).to_be_focused()
    assert fr.evaluate("() => window.__sbRemoved") == 0, "список в iframe закрылся сам"
    flb.locator('[role=option][data-value="popular"]').click()
    expect(flb).to_have_count(0)
    expect(inner).to_have_value("popular")
    assert inner.get_attribute("aria-hidden") is None
    assert not errors, errors
    page.close()


def slow_chunk(browser, theme):
    """Фокус ушёл, пока грузится чанк: список не открывается и фокус не крадёт, поле дальше работает."""
    page, errors = new_page(browser, 1440, theme, "mp")
    held = []
    page.route(re.compile(r".*/SelectPopup[^/]*\.js$"), lambda route: held.append(route))
    page.goto(BASE + "/modelplace")
    sort = field(page, "Сортировка")
    expect(sort).to_be_visible(timeout=15000)
    sort.focus()
    near = sort.evaluate(TAB_NEIGHBOURS)
    page.keyboard.press("ArrowDown")
    page.wait_for_timeout(300)
    assert held, "чанк списка не запрашивался"
    page.keyboard.press("Tab")
    assert page.evaluate(FOCUSED) == near["next"], (page.evaluate(FOCUSED), near)
    for route in held:
        route.continue_()
    page.wait_for_timeout(800)
    expect_closed(page, sort)
    assert page.evaluate(FOCUSED) == near["next"], (page.evaluate(FOCUSED), near)
    sort.focus()
    page.keyboard.press("ArrowDown")
    expect(page.locator(LIST)).to_be_focused()
    page.keyboard.press("Escape")
    expect_closed(page, sort)
    expect(sort).to_be_focused()
    assert not errors, errors
    page.close()


def hybrid(browser, theme):
    """Мышь, потом касание того же поля (ноутбук с сенсорным экраном): свой список закрывается, двух сразу нет."""
    page, errors = new_page(browser, 1440, theme, "mp")
    page.goto(BASE + "/modelplace")
    sort = field(page, "Сортировка")
    expect(sort).to_be_visible(timeout=15000)
    assert page.evaluate("matchMedia('(pointer: fine)').matches"), "в этом контексте нет pointer: fine"
    sort.click()
    expect(page.locator(LIST)).to_be_visible()
    b = sort.bounding_box()
    pt = {"x": b["x"] + b["width"] / 2, "y": b["y"] + b["height"] / 2}
    CDP[page].send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [pt]})
    CDP[page].send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(400)
    expect_closed(page, sort)
    assert not errors, errors
    page.close()


def idea(browser, theme, width):
    page, errors = new_page(browser, width, theme)
    page.goto(BASE + "/lab")
    lamp = page.locator("header button:has(.lamp-bulb)")
    expect(lamp).to_be_visible(timeout=15000)
    lamp.click()
    dlg = page.get_by_role("dialog", name="Предложить идею")
    expect(dlg).to_be_visible()
    text = dlg.get_by_label("Описание идеи")
    text.fill("Пресеты сетки для камер сгорания\nХочу сохранять настройки сетки для типовых камер и применять их в один клик.")
    section = field(dlg, "Раздел платформы")
    section.click()
    tag = f"{width}_{theme}"
    if BEFORE:
        shot(page, f"idea_{tag}")
        page.close()
        return
    lb = page.locator(LIST)
    expect(lb).to_be_visible()
    # список — внутри окна aria-modal (иначе Chromium прячет его от диктора), окно открыто, фокус в списке
    expect(dlg.locator(LIST)).to_have_count(1)
    expect(lb).to_be_focused()
    assert page.evaluate(VISIBLE) == "", page.evaluate(VISIBLE)
    expect(lb.locator("[role=option][aria-selected=true]")).to_have_text("Лаборатория")
    tree = ax(page, "Раздел платформы")
    assert tree["combobox"] == 0 and tree["listbox"] == 1 and tree["focused"] and tree["active"] == "Лаборатория", tree
    shot(page, f"idea_{tag}")
    # набор «ст» — «Студия»; Escape закрывает только список
    keys(page, "ст")
    assert active_text(page) == "Студия"
    page.keyboard.press("Escape")
    expect_closed(page, section)
    expect(dlg).to_be_visible()
    expect(section).to_have_value("lab")
    expect(section).to_be_focused()
    # Tab и Shift+Tab из списка в окне: соседние поля окна, окно открыто, ловушка фокуса не возвращает назад
    near = section.evaluate(TAB_NEIGHBOURS)
    page.keyboard.press("ArrowDown")
    expect(lb).to_be_focused()
    page.keyboard.press("Tab")
    expect_closed(page, section)
    expect(dlg).to_be_visible()
    assert page.evaluate(FOCUSED) == near["next"], (page.evaluate(FOCUSED), near)
    section.focus()
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Shift+Tab")
    expect_closed(page, section)
    expect(dlg).to_be_visible()
    assert page.evaluate(FOCUSED) == near["prev"], (page.evaluate(FOCUSED), near)
    # мышь: «Тип»; нажатие на поле описания закрывает только список, фокус — в описании
    kind = field(dlg, "Тип")
    kind.click()
    expect(lb).to_be_visible()
    text.click()
    expect_closed(page, kind)
    expect(dlg).to_be_visible()
    expect(text).to_be_focused()
    # поле идеи: без уголка, растёт по тексту до 320 px, дальше прокрутка
    st = text.evaluate("e => ({ resize: getComputedStyle(e).resize, h: e.getBoundingClientRect().height, oy: getComputedStyle(e).overflowY })")
    assert st["resize"] == "none" and st["oy"] == "hidden" and st["h"] < 200, st
    text.fill("\n".join(f"Строка {i} с описанием" for i in range(6)))
    h6 = text.evaluate("e => e.getBoundingClientRect().height")
    assert h6 > st["h"], (h6, st)
    text.fill("\n".join(f"Строка {i} с описанием" for i in range(40)))
    big = text.evaluate("e => ({ h: e.getBoundingClientRect().height, oy: getComputedStyle(e).overflowY, sh: e.scrollHeight })")
    assert 300 <= big["h"] <= 322 and big["oy"] == "auto" and big["sh"] > big["h"], big
    text.fill("Коротко")
    expect(text).to_have_js_property("value", "Коротко")
    small = text.evaluate("e => e.getBoundingClientRect().height")
    assert 80 <= small <= st["h"] + 2, (small, st)
    if width == 390:
        # смена ширины (поворот экрана, 390 → 320): высота пересчитана, текст не обрезан
        text.fill("Пресеты сетки для камер сгорания: хочу сохранять настройки сетки для типовых камер, "
                  "применять их в один клик и делиться ими с командой проекта без ручной переделки.")
        page.wait_for_timeout(100)
        page.set_viewport_size({"width": 320, "height": 844})
        page.wait_for_timeout(400)
        fit = text.evaluate("e => ({ h: e.clientHeight, sh: e.scrollHeight, oy: getComputedStyle(e).overflowY })")
        assert fit["oy"] == "hidden" and abs(fit["h"] - fit["sh"]) <= 1, fit
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(400)
        fit2 = text.evaluate("e => ({ h: e.clientHeight, sh: e.scrollHeight })")
        assert abs(fit2["h"] - fit2["sh"]) <= 1 and fit2["h"] <= fit["h"], (fit2, fit)
    assert not errors, errors
    page.close()


def idea_long_text(browser, theme, width):
    """Снимок поля идеи с длинным текстом: высота ограничена, прокрутка внутри поля."""
    page, errors = new_page(browser, width, theme)
    page.goto(BASE + "/lab")
    page.locator("header button:has(.lamp-bulb)").click()
    dlg = page.get_by_role("dialog", name="Предложить идею")
    text = dlg.get_by_label("Описание идеи")
    text.fill("Экспорт в STEP AP242\n" + "\n".join(f"{i}. Нужна передача PMI и допусков на производство без ручной переделки." for i in range(1, 16)))
    page.wait_for_timeout(200)
    shot(page, f"idea_text_{width}_{theme}")
    page.close()


def vendor(browser, theme, width):
    page, errors = new_page(browser, width, theme)
    page.goto(BASE + "/")
    tech = page.get_by_test_id("vendor-technology")
    tech.scroll_into_view_if_needed()
    tech.evaluate("e => e.scrollIntoView({ block: 'center' })")
    page.wait_for_timeout(300)
    # стрелка по вертикали — по центру поля
    if not BEFORE:
        c = tech.evaluate("""e => { const r = e.getBoundingClientRect(); const i = e.parentElement.querySelector('svg').getBoundingClientRect();
            return [r.top + r.height / 2, i.top + i.height / 2]; }""")
        assert abs(c[0] - c[1]) <= 1, c
    shot(page, f"vendor_{width}_{theme}")
    if BEFORE:
        page.close()
        return
    # у нижнего края — список вверх
    tech.evaluate("e => e.scrollIntoView({ block: 'end' })")  # поле у нижнего края экрана
    page.wait_for_timeout(300)
    tb0 = tech.bounding_box()
    assert tb0["y"] + tb0["height"] > page.viewport_size["height"] - 60, ("поле не у нижнего края", tb0)
    tech.click()
    lb = page.locator(LIST)
    expect(lb).to_be_visible()
    tb, lbb = tech.bounding_box(), lb.bounding_box()
    assert lbb["y"] + lbb["height"] <= tb["y"] + 1, ("список не вверх", tb, lbb)
    assert page.evaluate(VISIBLE) == "", page.evaluate(VISIBLE)
    shot(page, f"vendor_up_{width}_{theme}")
    lb.locator('[role=option][data-value="EBM"]').click()
    expect(tech).to_have_value("EBM")
    assert not errors, errors
    page.close()


def touch(browser, theme):
    page, errors = new_page(browser, 390, theme, "mp", touch=True)
    page.goto(BASE + "/modelplace")
    sort = field(page, "Сортировка")
    expect(sort).to_be_visible(timeout=15000)
    sort.tap()
    page.wait_for_timeout(300)
    if not BEFORE:
        expect(page.locator(LIST)).to_have_count(0)
        assert sort.get_attribute("aria-haspopup") is None
    sort.select_option("popular")
    expect(page).to_have_url(re.compile(r"sort=popular"))
    shot(page, f"mp_touch_390_{theme}")
    assert not errors, errors
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for theme in ("light", "dark"):
        modelplace(browser, theme)
        if not BEFORE and theme == "light":
            external(browser, theme)
            broken_chunk(browser, theme)
            broken_chunk_form(browser, theme)
            window_blur(browser, theme)
            slow_chunk(browser, theme)
            hybrid(browser, theme)
        for width in (1440, 390):
            idea(browser, theme, width)
            idea_long_text(browser, theme, width)
            vendor(browser, theme, width)
        touch(browser, theme)
    browser.close()
print("OK site_selectbox", SUFFIX)
