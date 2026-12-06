"""Инструкция: выделение текущего раздела в оглавлении «На этой странице» (статья «Лаборатория», 9 разделов).

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_help_toc.py [OUT_DIR]

Проверяет на 1440, светлая и тёмная: в начале активен первый раздел; прокрутка меняет активный пункт
(aria-current="location", полужирный, цвет акцента); клик по пункту выделяет его сразу; открытие по #якорю;
прокрутка до конца — последний раздел; размеры пунктов при смене выделения не меняются.
На 390: свёрнутое оглавление тоже выделяет текущий раздел.
Скриншоты 1440: начало и середина статьи (светлая), середина (тёмная).
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/help_toc")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
SLUG = "laboratory"
FIRST, MIDDLE, PENULT, LAST = "novyy-obekt", None, None, None


def context(p, theme, width):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock("/tmp/test_chamber.stl").install(page)
    return browser, page, errors


def ids(toc):
    return toc.get_by_test_id("help-toc-item").evaluate_all("els => els.map(e => e.dataset.id)")


def current(toc):
    cur = toc.locator('[aria-current="location"]')
    expect(cur).to_have_count(1, timeout=5000)
    return cur.get_attribute("data-id")


def expect_current(toc, id_):
    expect(toc.locator('[aria-current="location"]')).to_have_attribute("data-id", id_, timeout=5000)
    expect(toc.locator('[aria-current="location"]')).to_have_count(1)


def boxes(toc):
    return toc.get_by_test_id("help-toc-item").evaluate_all(
        "els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width*10), Math.round(r.height*10)]; })")


def scroll_to_heading(page, id_):
    """Прокрутка колёсиком-подобно: верх заголовка — на 40 px ниже верха области прокрутки."""
    page.evaluate("""id => { const m = document.querySelector('main'); const h = document.getElementById(id);
        m.scrollTop += h.getBoundingClientRect().top - m.getBoundingClientRect().top - 40; }""", id_)


def desktop(p, theme):
    browser, page, errors = context(p, theme, 1440)
    page.goto(f"{BASE}/help/{SLUG}")
    toc = page.get_by_test_id("help-toc")
    expect(toc).to_be_visible(timeout=15000)
    all_ids = ids(toc)
    assert len(all_ids) >= 6, all_ids
    assert all_ids[0] == FIRST, all_ids
    size0 = boxes(toc)

    # начало статьи — первый раздел; стиль активного пункта
    expect_current(toc, all_ids[0])
    cur = toc.locator('[aria-current="location"]')
    page.wait_for_timeout(400)  # transition-colors
    weight = cur.locator("span > span").nth(1).evaluate("e => getComputedStyle(e).fontWeight")
    assert int(weight) >= 600, weight
    other = toc.get_by_test_id("help-toc-item").nth(1)
    assert other.evaluate("e => getComputedStyle(e).color") != cur.evaluate("e => getComputedStyle(e).color")
    assert int(other.locator("span > span").nth(1).evaluate("e => getComputedStyle(e).fontWeight")) < 600
    if theme == "light":
        page.screenshot(path=str(OUT / f"help_toc_top_1440_{theme}.png"))

    # прокрутка меняет активный пункт: каждый раздел по очереди
    sizes = {all_ids[0]: size0}
    # разделы, заголовок которых ещё может подняться до верха (у конца страницы прокрутка упирается в низ — там последний)
    for id_ in all_ids[1:-1]:
        scroll_to_heading(page, id_)
        page.wait_for_timeout(120)
        if page.evaluate("() => { const m = document.querySelector('main'); return m.scrollTop + m.clientHeight >= m.scrollHeight - 2; }"):
            expect_current(toc, all_ids[-1])
            break
        expect_current(toc, id_)
        sizes[id_] = boxes(toc)
    else:
        raise AssertionError("страница не дошла до конца")
    reached = list(sizes)
    # чуть выше заголовка раздела — ещё предыдущий
    scroll_to_heading(page, reached[-1])
    page.evaluate("() => { document.querySelector('main').scrollTop -= 200; }")
    page.wait_for_timeout(120)
    assert current(toc) == reached[-2], (current(toc), reached)

    # ширина и высота пунктов не меняются при смене выделения
    for id_, sz in sizes.items():
        assert sz == size0, (id_, sz, size0)

    # середина статьи — скриншот
    mid = all_ids[len(all_ids) // 2]
    scroll_to_heading(page, mid)
    page.wait_for_timeout(150)
    expect_current(toc, mid)
    page.screenshot(path=str(OUT / f"help_toc_middle_1440_{theme}.png"))

    # до конца — последний раздел, даже если его заголовок не дошёл до верха
    page.evaluate("() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight; }")
    page.wait_for_timeout(150)
    expect_current(toc, all_ids[-1])
    assert boxes(toc) == size0

    # клик по пункту — сразу он, адрес с якорем; работает и для предпоследнего раздела у конца страницы
    for id_ in (all_ids[1], all_ids[-2], all_ids[3]):
        toc.locator(f'[data-id="{id_}"]').click()
        expect(page).to_have_url(f"{BASE}/help/{SLUG}#{id_}")
        expect_current(toc, id_)
        page.wait_for_timeout(300)
        expect_current(toc, id_)
    # прокрутка после клика снова считает раздел по положению
    scroll_to_heading(page, all_ids[5])
    page.wait_for_timeout(150)
    expect_current(toc, all_ids[5])

    # открытие по #якорю (в т. ч. раздел у конца страницы)
    for id_ in (all_ids[4], all_ids[-2]):
        page.goto(f"{BASE}/help/{SLUG}#{id_}")
        expect(toc).to_be_visible(timeout=15000)
        expect_current(toc, id_)
        page.wait_for_timeout(300)
        expect_current(toc, id_)
    assert not errors, errors
    browser.close()


def mobile(p, theme):
    browser, page, errors = context(p, theme, 390)
    page.goto(f"{BASE}/help/{SLUG}")
    toc = page.get_by_test_id("help-toc-mobile")
    expect(toc).to_be_visible(timeout=15000)
    toc.locator("summary").click()
    all_ids = ids(toc)
    expect_current(toc, all_ids[0])
    page.goto(f"{BASE}/help/{SLUG}#{all_ids[3]}")
    expect(toc).to_be_visible(timeout=15000)
    expect_current(toc, all_ids[3])
    scroll_to_heading(page, all_ids[5])
    page.wait_for_timeout(150)
    expect_current(toc, all_ids[5])
    assert not errors, errors
    browser.close()


with sync_playwright() as p:
    for theme in ("light", "dark"):
        desktop(p, theme)
        mobile(p, theme)
print("OK", OUT)
