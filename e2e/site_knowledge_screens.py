"""Сайт /knowledge (бывший /statistics): данные из GET /knowledge/stats, блок «Развитие ядра» (пропуски дней, методика hit@k),
последние известные данные при недоступном API, тёмная тема, телефон, EN/ZH — на мок-API.

    npm run build && npx vite preview --port 4193 --strictPort &
    python3 e2e/site_knowledge_screens.py [OUT_DIR] [BASE]
"""
import json
import re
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


CHUNKS = "Фрагментов в индексе по дням"
QUALITY = "Качество поиска по дням"


def check_live(page):
    expect(page.get_by_role("heading", name="Развитие ядра")).to_be_visible(timeout=15000)
    expect(page.get_by_text("690 007", exact=True).first).to_be_visible()  # чанков из API
    expect(page.get_by_text("284", exact=True).first).to_be_visible()
    expect(page.get_by_role("img", name=CHUNKS)).to_be_visible()
    expect(page.get_by_role("img", name=QUALITY)).to_be_visible()


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock = SiteMock(STL)

    # ── светлая тема, данные из API ──────────────────────────────────────────
    page, errors = new_page(browser, mock)
    # S19: старый адрес /statistics перенаправляет на /knowledge (query и hash сохраняются)
    page.goto(BASE + "/statistics?from=old#top")
    expect(page).to_have_url(BASE + "/knowledge?from=old#top")
    page.goto(BASE + "/knowledge")
    check_live(page)
    expect(page.get_by_text("Добавлено за 30 дней")).to_be_visible()
    expect(page.get_by_text("новых публичных источников")).to_be_visible()
    expect(page.get_by_text("Теплообмен в каналах охлаждения ЖРД", exact=False)).to_be_visible()
    # «Обновлено» — по времени изменения данных (data_updated_at 09:55Z = 12:55 МСК), не времени ответа
    expect(page.get_by_text("Обновлено 1 декабря 2026 г. в 12:55", exact=False)).to_be_visible()
    expect(page.get_by_role("columnheader", name="Источников")).to_be_visible()
    # п. 2: сумма по коллекциям больше числа источников — пояснение
    expect(page.get_by_text("сумма по столбцу «Источников» (1 048) больше числа источников в ядре (284)", exact=False)).to_be_visible()
    # п. 4: период — по фактическому диапазону ряда, пропуски названы
    expect(page.get_by_text("3 сентября – 1 декабря 2026 г.", exact=False).first).to_be_visible()
    expect(page.get_by_text("дней без среза: 3", exact=False)).to_be_visible()
    expect(page.get_by_text("дней без замера: 10", exact=False)).to_be_visible()
    expect(page.get_by_text("за 90 дней")).to_have_count(0)
    # п. 7: дата замера отдельно и методика
    expect(page.get_by_text("замер 1 декабря 2026 г. в 03:30", exact=False)).to_be_visible()
    expect(page.get_by_text("контрольный набор из 90 вопросов", exact=False)).to_be_visible()
    expect(page.get_by_text("данные на 26.11.2026", exact=False)).to_have_count(0)
    assert any(path == "/knowledge/stats" for _, path, _, _ in mock.log), mock.log
    # п. 3: точки по датам — в пропущенные дни линия рвётся (у графика чанков 2 отрезка)
    assert page.get_by_role("img", name=CHUNKS).locator("path").count() == 2
    assert page.get_by_role("img", name=QUALITY).locator("path").count() >= 3
    chunks_box = page.get_by_role("img", name=CHUNKS).bounding_box()
    for frac in [0.70 + i * 0.005 for i in range(30)]:   # найти пропущенный день наведением
        page.get_by_role("img", name=CHUNKS).hover(position={"x": chunks_box["width"] * frac, "y": 60})
        if page.get_by_text("нет данных за день").count():
            break
    expect(page.get_by_text("нет данных за день")).to_be_visible()
    shot(page, "s01_statistics_light")
    page.get_by_role("img", name=QUALITY).hover(position={"x": 300, "y": 60})
    shot(page, "s01b_statistics_light_hover", full=False)
    assert not errors, errors

    # ── тёмная тема ──────────────────────────────────────────────────────────
    page, errors_d = new_page(browser, mock, dark=True)
    page.goto(BASE + "/knowledge")
    check_live(page)
    shot(page, "s02_statistics_dark")

    # ── телефон, светлая и тёмная ────────────────────────────────────────────
    ph, e2 = new_page(browser, mock, width=390, height=844)
    ph.goto(BASE + "/knowledge")
    check_live(ph)
    expect(ph.get_by_text("сумма по столбцу «Источников»", exact=False)).to_be_visible()
    shot(ph, "s03_statistics_phone", max_h=6500)
    phd, e2d = new_page(browser, mock, width=390, height=844, dark=True)
    phd.goto(BASE + "/knowledge")
    check_live(phd)
    shot(phd, "s03b_statistics_phone_dark", max_h=6500)

    # ── английский и китайский ───────────────────────────────────────────────
    en, e3 = new_page(browser, mock, lang="en")
    en.goto(BASE + "/knowledge")
    expect(en.get_by_role("heading", name="Core growth")).to_be_visible(timeout=15000)
    expect(en.get_by_text("Added in 30 days")).to_be_visible()
    expect(en.get_by_text("Latest sources")).to_be_visible()
    expect(en.get_by_text("Updated December 1, 2026", exact=False)).to_be_visible()
    expect(en.get_by_role("columnheader", name="Sources")).to_be_visible()
    expect(en.get_by_text("benchmark of 90 questions", exact=False)).to_be_visible()
    expect(en.get_by_role("img", name="Indexed chunks by day")).to_be_visible()
    shot(en, "s04_statistics_en")
    zh, e4 = new_page(browser, mock, lang="zh")
    zh.goto(BASE + "/knowledge")
    expect(zh.get_by_role("heading", name="核心发展")).to_be_visible(timeout=15000)
    expect(zh.get_by_text("近 30 天新增")).to_be_visible()
    shot(zh, "s05_statistics_zh")

    # ── API недоступен: последние известные данные из кэша браузера с датой ──
    ctx_page, e5 = new_page(browser, mock)            # первый визит: API жив, ответ сохраняется
    ctx_page.goto(BASE + "/knowledge")
    check_live(ctx_page)
    ctx_page.wait_for_function("!!localStorage.getItem('zapusk.knowledgeStats.v1')")
    mock.knowledge_stats = None                       # сервер статистики упал
    ctx_page.reload()
    expect(ctx_page.get_by_text("Сервер статистики недоступен — последние известные данные на 1 декабря 2026 г. в 12:55", exact=False)).to_be_visible(timeout=20000)
    expect(ctx_page.get_by_text("690 007", exact=True).first).to_be_visible()
    expect(ctx_page.get_by_role("img", name=CHUNKS)).to_be_visible()
    expect(ctx_page.get_by_text("685 313", exact=True)).to_have_count(0)   # зашитого снимка 26.11 больше нет
    expect(ctx_page.get_by_text("279", exact=True)).to_have_count(0)
    shot(ctx_page, "s06_statistics_unavailable_cached")
    for w, name in ((390, "s06b_statistics_unavailable_cached_phone"),):
        ctx_page.set_viewport_size({"width": w, "height": 844})
        ctx_page.reload()
        expect(ctx_page.get_by_text("последние известные данные", exact=False)).to_be_visible(timeout=20000)
        shot(ctx_page, name, max_h=6500)

    # API недоступен и кэша нет: прочерки и честная пометка
    fb, e6 = new_page(browser, mock)
    fb.goto(BASE + "/knowledge")
    expect(fb.get_by_text("Сервер статистики недоступен, сохранённых данных пока нет")).to_be_visible(timeout=20000)
    expect(fb.get_by_text("Сервер статистики сейчас недоступен", exact=False)).to_be_visible()
    expect(fb.get_by_text("279", exact=True)).to_have_count(0)
    shot(fb, "s07_statistics_unavailable_empty")

    # бэкенд ответил status=unavailable — тоже последние известные данные
    mock.knowledge_stats = knowledge_stats(status="unavailable")
    ctx_page.set_viewport_size({"width": 1440, "height": 900})
    ctx_page.reload()
    expect(ctx_page.get_by_text("последние известные данные на", exact=False)).to_be_visible(timeout=20000)

    # ── degraded: пометка о перебоях ─────────────────────────────────────────
    mock.knowledge_stats = knowledge_stats(status="degraded")
    mock.knowledge_stats["quality"] = None
    dg, e7 = new_page(browser, mock)
    dg.goto(BASE + "/knowledge")
    expect(dg.get_by_text("Часть сервисов отвечает с перебоями", exact=False)).to_be_visible(timeout=15000)
    expect(dg.get_by_text("Оценок качества ещё не было")).to_be_visible()
    shot(dg, "s08_statistics_degraded", full=False)

    # ── смена контрольного набора: линия рвётся, метка с пояснением ───────────
    mock.knowledge_stats = knowledge_stats(switch_at=80)
    sw, e8 = new_page(browser, mock)
    sw.goto(BASE + "/knowledge")
    mark = sw.get_by_role("note", name=re.compile(r"новый контрольный набор \(90 вопросов\)"))
    expect(mark).to_be_visible(timeout=15000)
    expect(sw.get_by_text("Как считается: контрольный набор из 90 вопросов", exact=False)).to_be_visible()
    # в старых днях — 16 вопросов, линия качества из двух кусков на смене набора
    assert sw.locator("svg[aria-label='Качество поиска по дням'] path").count() >= 3
    no_clip(sw)
    sw.locator("#core-growth").scroll_into_view_if_needed()
    sw.evaluate("window.scrollBy(0, -40)")
    mark.hover()
    expect(sw.get_by_role("tooltip")).to_contain_text("из-за смены набора, а не поиска")
    shot(sw, "s09_statistics_dataset_switch", full=False)
    # вне метки при наведении на старый день — обычная подсказка значения
    mock.knowledge_stats = knowledge_stats()
    sw.reload()
    expect(sw.get_by_role("note", name=re.compile("новый контрольный набор"))).to_have_count(0)

    all_errors = errors + errors_d + e2 + e2d + e3 + e4 + e5 + e6 + e7 + e8
    assert not all_errors, all_errors
    print("OK")
