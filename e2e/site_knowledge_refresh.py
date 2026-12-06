"""T170: /knowledge — «Последние источники» обновляются в открытой вкладке, до загрузки — заглушка,
при пререндере (window.__PRERENDER__) живые данные в HTML не попадают — ни статистика, ни граф кластеров
(запроса /knowledge/graph нет, вместо среза и чисел — нейтральная заглушка). Мок-API.

    npm run build && npx vite preview --port 4193 --strictPort &
    python3 e2e/site_knowledge_refresh.py [OUT_DIR] [BASE]
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/drafts/t170")
BASE = sys.argv[2] if len(sys.argv) > 2 else os.environ.get("BASE", "http://localhost:4193")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
# помощники как в site_knowledge_screens.py
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]


def shot(page, name, full=True, max_h=4200):
    page.wait_for_timeout(500)
    size = page.viewport_size
    if full:
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 48, size["height"]), max_h)})
        page.wait_for_timeout(800)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def no_clip(page):
    """Текст не должен обрезаться: у элементов с текстом и overflow:hidden содержимое влезает."""
    bad = page.evaluate("""() => [...document.querySelectorAll('p, span, h1, h2, h3, a, button, label, li')].filter(e => {
        const s = getComputedStyle(e);
        if (!e.offsetParent || !e.textContent.trim() || e.closest('[aria-hidden=true], .sr-only')) return false;
        const clip = s.overflow !== 'visible' || s.textOverflow === 'ellipsis';
        return clip && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && e.clientWidth > 0;
      }).map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, f"обрезанный текст: {bad}"


def new_page(browser, mock, width=1440, height=900, dark=False, lang="ru", seen=None):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = f"localStorage.setItem('zapusk.lang','{lang}');"
    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    if seen is not None:
        init += "if(!sessionStorage.getItem('seeded')){localStorage.setItem('zapusk.ideas.seen',JSON.stringify(%s));sessionStorage.setItem('seeded','1')}" % json.dumps(seen)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return page, errors



STATS = re.compile(r"^https://zapusk\.io/api/knowledge/stats(\?.*)?$")
NEW = "Fatigue Characteristics of Additively Manufactured Aerospace Materials"


def growth(page):
    return page.locator("section[aria-labelledby=core-growth]")


def stats_calls(mock):
    return sum(1 for _, path, _, _ in mock.log if path == "/knowledge/stats")


def graph_calls(mock):
    return sum(1 for _, path, _, _ in mock.log if path == "/knowledge/graph")


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock = SiteMock(STL)
    Path(STL).exists() or Path(STL).write_bytes(b"solid t\nendsolid t\n")

    # ── до загрузки: запрос статистики задержан — заглушка, без старых данных из кэша ──
    page, errors = new_page(browser, mock)
    held = []
    page.route(STATS, lambda route: held.append(route))
    # в кэше браузера — старый ответ: пока идёт загрузка, его не показываем
    page.add_init_script("localStorage.setItem('zapusk.knowledgeStats.v1', JSON.stringify({updated_at:'2026-11-01T00:00:00Z',"
                         "collections:[],sources_total:1,points_total:1,latex_chunks:0,sources_added_30d:0,status:'ok',quality:null,"
                         "recent_public_sources:[{title:'СТАРЫЙ ИСТОЧНИК ИЗ КЭША',domain:'general',activated_at:'2026-11-01T00:00:00Z'}]}))")
    page.goto(BASE + "/knowledge")
    expect(growth(page).get_by_text("Загружаем статистику…")).to_be_visible(timeout=15000)
    expect(growth(page)).to_have_attribute("aria-labelledby", "core-growth")
    expect(page.get_by_text("СТАРЫЙ ИСТОЧНИК ИЗ КЭША")).to_have_count(0)
    page.wait_for_timeout(300)
    growth(page).scroll_into_view_if_needed()
    growth(page).screenshot(path=str(OUT / "01_loading_placeholder.png"))
    print("saved", OUT / "01_loading_placeholder.png")
    # Контроль для проверки пререндера ниже: в обычном режиме граф запрашивается
    for _ in range(50):
        if graph_calls(mock):
            break
        page.wait_for_timeout(100)
    assert graph_calls(mock) > 0, mock.log
    page.unroute(STATS)
    for r in held:
        r.fallback()

    # ── живые данные ──
    expect(growth(page).get_by_text("Последние источники")).to_be_visible(timeout=15000)
    expect(growth(page).get_by_text("Теплообмен в каналах охлаждения ЖРД", exact=False)).to_be_visible()
    expect(page.get_by_text("СТАРЫЙ ИСТОЧНИК ИЗ КЭША")).to_have_count(0)
    page.wait_for_timeout(300)
    growth(page).screenshot(path=str(OUT / "02_live_recent_sources.png"))
    print("saved", OUT / "02_live_recent_sources.png")

    # ── вкладка открыта, на сервере появился источник: возврат на вкладку — свежий список без перезагрузки ──
    before = stats_calls(mock)
    mock.knowledge_stats["recent_public_sources"].insert(0, {"title": NEW, "year": 2018, "domain": "structural", "activated_at": "2026-12-01T12:18:34Z"})
    mock.knowledge_stats["sources_total"] += 1
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(growth(page).get_by_text(NEW)).to_be_visible(timeout=10000)
    assert stats_calls(mock) > before, mock.log[-5:]
    page.wait_for_timeout(300)
    growth(page).screenshot(path=str(OUT / "03_live_after_focus_refresh.png"))
    print("saved", OUT / "03_live_after_focus_refresh.png")

    # ── повтор упал (503): остаются свежие числа и список, а не снимок кэша с момента открытия ──
    fails = []
    page.route(STATS, lambda route: (fails.append(1), route.fulfill(status=503, body="unavailable")))
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(page.get_by_text("последние известные данные", exact=False)).to_be_visible(timeout=10000)
    assert fails, "повтор по фокусу не ушёл"
    expect(growth(page).get_by_text(NEW)).to_be_visible()
    expect(page.get_by_text("СТАРЫЙ ИСТОЧНИК ИЗ КЭША")).to_have_count(0)
    expect(page.get_by_text("сохранённых данных пока нет", exact=False)).to_have_count(0)
    page.wait_for_timeout(300)
    shot(page, "05_refetch_failed_keeps_fresh")
    page.unroute(STATS)
    assert not errors, errors
    page.context.close()

    # ── пререндер: запроса нет, вместо чисел и списка — нейтральный текст ──
    mock.log.clear()
    page, errors = new_page(browser, mock)
    page.add_init_script("window.__PRERENDER__ = true")
    page.goto(BASE + "/knowledge")
    expect(growth(page).get_by_text("Ядро пополняется каждый день", exact=False)).to_be_visible(timeout=15000)
    expect(page.get_by_text("Теплообмен в каналах охлаждения ЖРД", exact=False)).to_have_count(0)
    expect(page.get_by_text("Загружаем статистику…")).to_have_count(0)
    expect(page.locator("[aria-busy=true]")).to_have_count(0)
    expect(page.get_by_text("Сервер статистики", exact=False)).to_have_count(0)
    # Граф кластеров (T173): тоже без запроса — ни среза, ни чисел, ни имён узлов, только нейтральная заглушка
    graph = page.locator("section[aria-labelledby=concept-graph]")
    expect(graph.get_by_text("Граф кластеров строится по ночному срезу", exact=False)).to_be_visible()
    expect(graph.locator("g[data-id]")).to_have_count(0)
    expect(graph.get_by_text("Срез ядра", exact=False)).to_have_count(0)
    expect(graph.get_by_text("Загружаем граф кластеров…")).to_have_count(0)
    for label in ("Кластеров", "Связей", "Покрытие"):
        expect(graph.locator("dt", has_text=label).locator("xpath=following-sibling::dd[1]")).to_have_text("—")
    page.wait_for_timeout(500)
    assert stats_calls(mock) == 0, mock.log
    assert graph_calls(mock) == 0, mock.log
    shot(page, "04_prerender_neutral")
    assert not errors, errors
    print("ok")
