"""Сайт /statistics: данные из GET /knowledge/stats, блок «Развитие ядра», запасной вариант, тёмная тема, телефон, EN/ZH — на мок-API.

    npm run build && npx vite preview --port 4193 --strictPort &
    python3 e2e/site_knowledge_screens.py [OUT_DIR] [BASE]
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock, knowledge_stats  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/knowledge/mock")
BASE = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:4193"
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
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



def tiles(page):
    return page.locator("section").filter(has=page.get_by_role("heading", name="Зрелость платформы"))


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock = SiteMock(STL)

    # ── светлая тема, данные из API ──────────────────────────────────────────
    page, errors = new_page(browser, mock)
    page.goto(BASE + "/statistics")
    expect(page.get_by_role("heading", name="Развитие ядра")).to_be_visible(timeout=15000)
    expect(page.get_by_text("690 007", exact=True).first).to_be_visible()  # чанков из API, не статичные 685 313
    expect(page.get_by_text("284", exact=True).first).to_be_visible()
    expect(page.get_by_text("Добавлено за 30 дней")).to_be_visible()
    expect(page.get_by_role("img", name="Чанков в индексе за 90 дней")).to_be_visible()
    expect(page.get_by_role("img", name="Качество поиска за 90 дней")).to_be_visible()
    expect(page.get_by_text("Теплообмен в каналах охлаждения ЖРД", exact=False)).to_be_visible()
    expect(page.get_by_text("Обновлено 1 декабря 2026", exact=False)).to_be_visible()
    expect(page.get_by_role("columnheader", name="Источников")).to_be_visible()
    expect(page.get_by_text("данные на 26.11.2026", exact=False)).to_have_count(0)
    assert any(path == "/knowledge/stats" for _, path, _, _ in mock.log), mock.log
    page.get_by_role("img", name="Качество поиска за 90 дней").hover(position={"x": 300, "y": 60})
    shot(page, "s01_statistics_light")
    assert not errors, errors

    # ── тёмная тема ──────────────────────────────────────────────────────────
    page, errors = new_page(browser, mock, dark=True)
    page.goto(BASE + "/statistics")
    expect(page.get_by_role("heading", name="Развитие ядра")).to_be_visible(timeout=15000)
    expect(page.get_by_role("img", name="Чанков в индексе за 90 дней")).to_be_visible()
    shot(page, "s02_statistics_dark")

    # ── телефон ──────────────────────────────────────────────────────────────
    ph, e2 = new_page(browser, mock, width=390, height=844)
    ph.goto(BASE + "/statistics")
    expect(ph.get_by_role("heading", name="Развитие ядра")).to_be_visible(timeout=15000)
    expect(ph.get_by_role("img", name="Качество поиска за 90 дней")).to_be_visible()
    shot(ph, "s03_statistics_phone", max_h=6000)

    # ── английский и китайский ───────────────────────────────────────────────
    en, e3 = new_page(browser, mock, lang="en")
    en.goto(BASE + "/statistics")
    expect(en.get_by_role("heading", name="Core growth")).to_be_visible(timeout=15000)
    expect(en.get_by_text("Added in 30 days")).to_be_visible()
    expect(en.get_by_text("Latest sources")).to_be_visible()
    expect(en.get_by_text("Updated December 1, 2026", exact=False)).to_be_visible()
    expect(en.get_by_role("columnheader", name="Sources")).to_be_visible()
    shot(en, "s04_statistics_en")
    zh, e4 = new_page(browser, mock, lang="zh")
    zh.goto(BASE + "/statistics")
    expect(zh.get_by_role("heading", name="核心发展")).to_be_visible(timeout=15000)
    expect(zh.get_by_text("近 30 天新增")).to_be_visible()
    shot(zh, "s05_statistics_zh")

    # ── сервер статистики недоступен: прежние статичные цифры с пометкой ─────
    mock.knowledge_stats = None
    fb, e5 = new_page(browser, mock)
    fb.goto(BASE + "/statistics")
    expect(fb.get_by_text("Сервер статистики недоступен — данные на 26.11.2026")).to_be_visible(timeout=15000)
    expect(fb.get_by_text("685 313", exact=True).first).to_be_visible()
    expect(fb.get_by_text("279", exact=True).first).to_be_visible()
    expect(fb.get_by_text("Сервер статистики сейчас недоступен", exact=False)).to_be_visible()
    shot(fb, "s06_statistics_fallback")

    # ── degraded: пометка о перебоях ─────────────────────────────────────────
    mock.knowledge_stats = knowledge_stats(status="degraded")
    mock.knowledge_stats["quality"] = None
    dg, e6 = new_page(browser, mock)
    dg.goto(BASE + "/statistics")
    expect(dg.get_by_text("Часть сервисов отвечает с перебоями", exact=False)).to_be_visible(timeout=15000)
    expect(dg.get_by_text("Оценок качества ещё не было")).to_be_visible()
    shot(dg, "s07_statistics_degraded", full=False)

    assert not errors + e2 + e3 + e4 + e5 + e6, errors + e2 + e3 + e4 + e5 + e6
    print("OK")
