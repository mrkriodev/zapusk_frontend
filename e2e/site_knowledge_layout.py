"""T142: /knowledge — каркас не растягивает документ и ожидание ответа ИИ-инженера, на мок-API без LLM.

1) При 1440×900, 1024×768 и 390×844 (светлая и тёмная тема) окно не прокручивается: высота документа равна
   вьюпорту, после End и прокрутки до конца белой полосы снизу нет, а таблица «Знания по дисциплинам» видна
   при прокрутке контента. Раньше sr-only «Доля» в шапке таблицы (absolute без позиционированного предка)
   выпадал из overflow-hidden и при 1024×768 растягивал документ на 33 px.
2) Те же проверки на остальных публичных страницах.
3) /rag/ask не отвечает: через 25 с — «Модель думает, ответ может занять до 3 минут» (ru/en/zh),
   через 200 с — понятная ошибка таймаута. Время ускорено page.clock, запрос к модели не уходит.

    npm run build && npx vite preview --port 4173 --strictPort &
    python3 e2e/site_knowledge_layout.py [OUT_DIR]   # BASE=http://localhost:4173
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/knowledge_layout")
BASE = os.environ.get("BASE", "http://localhost:4173")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
SIZES = [(1440, 900), (1024, 768), (390, 844)]
PAGES = ["/lab", "/modelplace", "/factory", "/factory/join", "/legal", "/legal/terms", "/legal/license",
         "/legal/aup", "/legal/privacy", "/legal/consent", "/settings", "/no-such-page"]

# Окно не должно прокручиваться: вся прокрутка — внутри main
WINDOW = """() => { window.scrollTo(0, 1e6); const de = document.documentElement;
  return { docH: de.scrollHeight, H: innerHeight, scrollY: Math.round(scrollY), bodyH: document.body.scrollHeight }; }"""


def new_context(browser, width, height, dark=False, lang="ru"):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = f"localStorage.setItem('zapusk.lang','{lang}');"
    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    init += "localStorage.setItem('zapusk.theme','%s');" % ("dark" if dark else "light")
    ctx.add_init_script(init)
    return ctx


def assert_window_fixed(page, where):
    page.keyboard.press("End")
    page.wait_for_timeout(300)
    r = page.evaluate(WINDOW)
    assert r["docH"] <= r["H"] and r["scrollY"] == 0, f"{where}: документ выше вьюпорта {r}"


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock = SiteMock(STL)
    errors = []

    # ── 1. /knowledge: размеры × темы ─────────────────────────────────────────
    for w, h in SIZES:
        for dark in (False, True):
            theme = "dark" if dark else "light"
            ctx = new_context(browser, w, h, dark)
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            mock.install(page)
            page.goto(BASE + "/knowledge")
            heading = page.get_by_role("heading", name="Знания по дисциплинам")
            expect(heading).to_be_visible(timeout=15000)
            expect(page.get_by_text("690 007", exact=True).first).to_be_visible()
            page.wait_for_timeout(800)
            assert_window_fixed(page, f"/knowledge {w}×{h} {theme}")
            # Таблица (на телефоне — карточки) коллекций видна при прокрутке контента
            heading.scroll_into_view_if_needed()
            section = page.locator("section").filter(has=heading)
            rows = section.locator("table tbody tr") if w >= 640 else section.locator("div.sm\\:hidden > div")
            assert rows.count() >= 3, f"строк коллекций {rows.count()}"
            last = rows.last
            last.scroll_into_view_if_needed()
            box = last.bounding_box()
            assert box and box["y"] >= 0 and box["y"] + box["height"] <= h + 1, f"таблица не видна {w}×{h}: {box}"
            page.screenshot(path=str(OUT / f"after_{w}_{theme}_table.png"))
            # До конца страницы: шапка на месте, снизу нет белой полосы
            page.evaluate("() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight; }")
            page.keyboard.press("End")
            page.wait_for_timeout(400)
            assert page.evaluate("() => scrollY") == 0
            main_bottom = page.evaluate("() => Math.round(document.querySelector('main').getBoundingClientRect().bottom)")
            assert main_bottom == h, f"main кончается на {main_bottom}, вьюпорт {h}"
            page.screenshot(path=str(OUT / f"after_{w}_{theme}.png"))
            print("ok /knowledge", w, h, theme, flush=True)
            ctx.close()

    # ── 2. Остальные публичные страницы ───────────────────────────────────────
    for w, h in SIZES:
        ctx = new_context(browser, w, h)
        for path in PAGES:
            page = ctx.new_page()
            mock.install(page)
            page.goto(BASE + path)
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(600)
            assert_window_fixed(page, f"{path} {w}×{h}")
            page.close()
        print("ok pages", w, h, flush=True)
        ctx.close()

    # ── 3. Долгий ответ: подсказка через 25 с и таймаут 200 с ─────────────────
    held = []
    for lang, notice, timeout_text in (
        ("ru", "Модель думает, ответ может занять до 3 минут", "Ответ не получен за 200 секунд"),
        ("en", "The model is thinking, the answer may take up to 3 minutes", "No answer within 200 seconds"),
        ("zh", "模型正在思考，回答可能需要最多 3 分钟", "200 秒内未收到回答"),
    ):
        ctx = new_context(browser, 1440, 900, lang=lang)
        page = ctx.new_page()
        page.clock.install()
        mock.install(page)
        page.route("**/rag/ask**", lambda route: held.append(route))   # ответа нет — ждём таймаута фронта
        page.goto(BASE + "/knowledge")
        field = page.locator("main form input[aria-label]")  # vite preview сначала отдаёт пререндер «/» (лендинг) — у его полей нет aria-label
        expect(field).to_be_visible(timeout=15000)
        field.fill("Как рассчитать охлаждение камеры ЖРД?")
        field.press("Enter")
        status = page.locator("[role=status][aria-live=polite]")  # у блока «Развитие ядра» свой role=status без aria-live
        expect(status).to_be_visible()
        page.clock.run_for(20_000)
        expect(page.get_by_test_id("rag-slow-notice")).to_have_count(0)
        page.clock.run_for(6_000)
        expect(page.get_by_test_id("rag-slow-notice")).to_have_text(notice)
        if lang == "ru":
            status.scroll_into_view_if_needed()
            page.screenshot(path=str(OUT / "pending_ru_26s.png"))
        page.clock.run_for(150_000)                     # 176 с — бэк ещё может ответить, ошибки нет
        expect(page.get_by_text(timeout_text, exact=False)).to_have_count(0)
        expect(status).to_be_visible()
        page.clock.run_for(25_000)                      # 201 с — фронт сдаётся
        expect(page.get_by_text(timeout_text, exact=False)).to_be_visible(timeout=10000)
        expect(page.get_by_test_id("rag-slow-notice")).to_have_count(0)
        if lang == "ru":
            page.screenshot(path=str(OUT / "timeout_ru_200s.png"))
        print("ok pending", lang, flush=True)
        ctx.close()
    assert len(held) == 3, f"ожидалось 3 запроса /rag/ask, было {len(held)}"

    assert not errors, errors
    browser.close()
print("PASS site_knowledge_layout")
