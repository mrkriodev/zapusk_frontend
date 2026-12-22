"""Свои выпадающие списки на компьютере (T74, PR B по замечаниям дизайнера) — на мок-API.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_selectbox.py [OUT_DIR]          # BASE=http://localhost:4173
    MODE=before python3 e2e/site_selectbox.py OUT    # только снимки «до» (сборка без изменений)

1. Моделплейс, 1440: сортировка (pill) и фильтр «Категория» — нажатие открывает свой список [role=listbox] со
   галочкой у выбранного; aria-expanded/aria-controls/aria-activedescendant; ↓ ↑ Home End, набор по буквам, Enter,
   Escape (значение не меняется), Tab выбирает и уводит фокус; нажатие мимо закрывает список и до страницы не доходит.
2. «Предложить идею»: список поверх панели, не обрезан; Escape закрывает только список, второй Escape — панель;
   «Описание идеи» без уголка растягивания, растёт по тексту до 320 px, дальше прокрутка.
3. Форма «Производителям»: стрелка по центру поля; у нижнего края экрана список открывается вверх.
4. Сенсорный экран (390, has_touch, is_mobile): своего списка нет, остаётся системный.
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


def active_text(page, select):
    aid = select.get_attribute("aria-activedescendant")
    assert aid, "нет aria-activedescendant"
    return page.locator(f"#{aid}").inner_text().strip()


def modelplace(browser, theme):
    page, errors = new_page(browser, 1440, theme, "mp")
    page.goto(BASE + "/modelplace")
    expect(page.get_by_text("Моделей: 9")).to_be_visible(timeout=15000)
    sort = page.get_by_label("Сортировка")
    sort.click()
    if BEFORE:
        shot(page, f"mp_sort_1440_{theme}")
        page.close()
        return
    lb = page.locator(LIST)
    expect(lb).to_be_visible()
    expect(sort).to_be_focused()
    expect(sort).to_have_attribute("aria-expanded", "true")
    assert sort.get_attribute("aria-controls") == lb.get_attribute("id")
    assert sort.get_attribute("aria-haspopup") == "listbox"
    expect(lb.locator("[role=option][aria-selected=true]")).to_have_text("Сначала новые")
    assert page.evaluate(VISIBLE) == "", page.evaluate(VISIBLE)
    sb, lbb = sort.bounding_box(), lb.bounding_box()
    assert lbb["y"] >= sb["y"] + sb["height"] and lbb["width"] >= sb["width"] - 1, (sb, lbb)
    shot(page, f"mp_sort_1440_{theme}")
    # клавиатура: ↓ ↓ ↑ End Home, Escape не меняет значение
    page.keyboard.press("ArrowDown")
    assert active_text(page, sort) == "Популярные"
    page.keyboard.press("End")
    assert active_text(page, sort) == "Сначала дорогие"
    page.keyboard.press("Home")
    assert active_text(page, sort) == "Сначала новые"
    page.keyboard.press("Escape")
    expect(lb).to_have_count(0)
    expect(sort).to_have_value("new")
    expect(sort).to_have_attribute("aria-expanded", "false")
    expect(sort).to_be_focused()
    # закрытый: ↓ открывает, набор «сначала д» — к «Сначала дешёвые», Enter выбирает
    page.keyboard.press("ArrowDown")
    expect(lb).to_be_visible()
    keys(page, "сначала д")
    assert active_text(page, sort) == "Сначала дешёвые"
    page.keyboard.press("Enter")
    expect(lb).to_have_count(0)
    expect(sort).to_have_value("price_asc")
    expect(page).to_have_url(re.compile(r"sort=price_asc"))
    # закрытый: буква открывает и переходит; повтор той же буквы — к следующему на неё
    page.wait_for_timeout(700)
    keys(page, "п")
    expect(lb).to_be_visible()
    assert active_text(page, sort) == "Популярные"
    # Tab выбирает активный и уводит фокус
    page.keyboard.press("Tab")
    expect(lb).to_have_count(0)
    expect(sort).to_have_value("popular")
    expect(sort).not_to_be_focused()
    # мышь: «Категория» — выбор нажатием; нажатие мимо закрывает и до страницы не доходит
    cat = page.get_by_test_id("catalog-panel").get_by_label("Категория")
    cat.click()
    expect(lb).to_be_visible()
    shot(page, f"mp_category_1440_{theme}")
    before_url = page.url
    page.get_by_test_id("catalog-results").locator("li a").first.click()
    expect(lb).to_have_count(0)
    page.wait_for_timeout(300)
    assert page.url == before_url, "нажатие мимо списка дошло до страницы"
    cat.click()
    lb.get_by_role("option").nth(2).click()
    expect(lb).to_have_count(0)
    assert cat.input_value() != ""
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
    section = dlg.get_by_label("Раздел платформы")
    section.click()
    tag = f"{width}_{theme}"
    if BEFORE:
        shot(page, f"idea_{tag}")
        page.close()
        return
    lb = page.locator(LIST)
    expect(lb).to_be_visible()
    assert page.evaluate(VISIBLE) == "", page.evaluate(VISIBLE)
    expect(lb.locator("[role=option][aria-selected=true]")).to_have_text("Лаборатория")
    shot(page, f"idea_{tag}")
    # набор «ст» — «Студия»; Escape закрывает только список
    keys(page, "ст")
    assert active_text(page, section) == "Студия"
    page.keyboard.press("Escape")
    expect(lb).to_have_count(0)
    expect(dlg).to_be_visible()
    expect(section).to_have_value("lab")
    expect(section).to_be_focused()
    # мышь: «Тип»; нажатие мимо (по полю описания) закрывает только список
    kind = dlg.get_by_label("Тип")
    kind.click()
    expect(lb).to_be_visible()
    text.click()
    expect(lb).to_have_count(0)
    expect(dlg).to_be_visible()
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
    sort = page.get_by_label("Сортировка")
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
        for width in (1440, 390):
            idea(browser, theme, width)
            idea_long_text(browser, theme, width)
            vendor(browser, theme, width)
        touch(browser, theme)
    browser.close()
print("OK site_selectbox", SUFFIX)
