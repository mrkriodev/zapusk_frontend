"""Замечания дизайнера 22.12 (PR A): главная, свёрнутое меню, Лаборатория, Ядро знаний, Проекты, тариф, заголовки кабинета.

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 --strictPort &
    SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_designer_pages.py OUT_DIR

Проверки:
  — главная: h1 36/52/60 px, надзаголовок прежний; кнопка поля идеи по центру при 1–2 строках и у нижнего края при
    высоком поле; первый экран по центру по вертикали только от lg; стрелки между шагами от lg (aria-hidden), на
    телефоне их нет; вопросы — <details>, ответы в HTML;
  — свёрнутое меню: на месте логотипа одна кнопка «Развернуть панель» 44×44, ссылок «На главную» нет; значок панели
    при наведении/фокусе с клавиатуры и всегда без hover; кнопка не сдвигается; после разворота фокус — на кнопке
    сворачивания; «+» без рамки и фона;
  — Лаборатория: «Новый объект» и «Приложить файл» в одну строку, на телефоне — друг под другом;
  — Ядро знаний: две метки смены контрольного набора рядом — подписи не накладываются; под графиками нет пустоты;
  — Проекты: в «Мои проекты» своего @владельца не видно, в «Участвую» — видно; журнал — аватар, текст и время на одной оси;
  — тариф: бонус — в карточке генераций, разбивка токенов — в карточке токенов;
  — кабинет: видимый h1 28/36 px, заголовка в шапке нет, h1 один, вводный текст и h1 на одной левой линии;
  — разделы: h1 не заходит под кнопки шапки на 1024/1280/1440;
  — ревью #314: главная без горизонтальной прокрутки на 360–1440 (ru/en/zh); подписи меток Ядра знаний (zh, ru) не
    накладываются и не выходят за график на ширинах 360–1440 с шагом 30 px.
Снимки: OUT_DIR/<страница>-<ш>x<в>-<тема>.png. CHECKS=0 — только снимки (для «до» на старой сборке); FULL=1 — и тёмная
тема, и кабинет на 1440/1280/1024/390 (в CI — только светлая тема, чтобы уложиться в 240 с).
"""
import copy
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_projects as sp  # noqa: E402
import site_plan_screens as ps  # noqa: E402
from site_mock_api import knowledge_stats  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL_PROJECTS", "http://localhost:4177")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/designer_pages")
OUT.mkdir(parents=True, exist_ok=True)
CHECKS = os.environ.get("CHECKS", "1") != "0"
SHOTS = os.environ.get("SHOTS", "1") != "0"
# FULL=1 — снимки и в тёмной теме и проверка кабинета на всех ширинах (локально, для PR); в CI — светлая тема, 1440 и 390
FULL = os.environ.get("FULL") == "1"
THEMES = (False, True) if FULL else (False,)

failures: list[str] = []


def check(cond, msg):
    if not CHECKS:
        return
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)


def two_switch_stats():
    """Два новых контрольных набора с разницей в 4 дня — подписи меток рядом (как на макете дизайнера)."""
    st = knowledge_stats(switch_at=78)
    for i, p in enumerate(st["quality"]["series"]):
        if p["dataset_version"] and i >= 82:
            p["dataset_version"] = "v3-designer"
            p["queries"] = 120
    return st


class Mock(sp.ProjectsMock):
    """Проекты + тариф (/account/*) + Ядро знаний с двумя метками."""

    def __init__(self, my_role="owner"):
        super().__init__(my_role)
        self.plan = ps.PlanMock()
        self.plan.usage = lambda: {**ps.PlanMock.usage(self.plan), "bonus": {"welcome_generations": 2, "extra_generations": 12}}
        self.knowledge_stats = two_switch_stats()

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/capabilities":  # скрепка «Приложить файл» в Лаборатории
            caps = sp.json.loads((Path(__file__).parent / "fixtures" / "capabilities.t128.json").read_text(encoding="utf-8"))
            return self.ok(route, {**caps, "features": {**caps.get("features", {}), "chat_attach": True}})
        if path.startswith("/account/usage") or path.startswith("/account/plans") or path.startswith("/account/subscription"):
            return self.plan.handle(route)
        return super().handle(route)


MASK = "[data-testid=sidebar-bottom] p, [data-testid=sidebar-bottom] span"  # почта и имя в нижнем блоке меню


def shot(page, name):
    if SHOTS:
        # почта на снимках не видна: нижний блок меню и строка почты в карточке профиля закрыты
        page.screenshot(path=str(OUT / f"{name}.png"), mask=[page.locator(MASK), page.get_by_text(re.compile(r"@\w+\.\w+$"))])


def open_page(browser, path, w, h, dark=False, guest=False, collapsed=False, mock=None, lang="ru"):
    mock = mock or Mock()
    ctx = browser.new_context(viewport={"width": w, "height": h}, locale={"ru": "ru-RU", "en": "en-US", "zh": "zh-CN"}[lang],
                              timezone_id="Europe/Moscow", service_workers="block", device_scale_factor=2 if w < 500 else 1)
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
    init += "localStorage.setItem('zapusk.cookieConsent','accepted');localStorage.setItem('zapusk.cookies','accepted');"
    if collapsed:
        init += "localStorage.setItem('zapusk.sidebarCollapsed','1');"
    if not guest:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % sp.json.dumps(sp.ME, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + path)
    page.wait_for_selector("#root *", timeout=20000)
    page.wait_for_timeout(900)
    return page, errors


def rect(page, sel):
    return page.evaluate("""(s) => { const e = [...document.querySelectorAll(s)].find(x => x.getBoundingClientRect().width > 0);
      if (!e) return null; const r = e.getBoundingClientRect(); return {l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height}; }""", sel)


def landing(browser):
    for w, h in ((1440, 900), (390, 844)):
        for dark in THEMES:
            page, errors = open_page(browser, "/", w, h, dark=dark, guest=True)
            theme = "dark" if dark else "light"
            shot(page, f"landing-hero-{w}x{h}-{theme}")
            how = page.locator("#how, [data-testid=landing-how]").first
            if how.count():
                how.scroll_into_view_if_needed()
            else:
                page.get_by_role("heading", name=re.compile("Как это работает")).first.scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            shot(page, f"landing-how-{w}x{h}-{theme}")
            faq = page.locator("[data-testid=landing-faq-item]")
            if faq.count():
                faq.first.scroll_into_view_if_needed()
                faq.first.locator("summary").click()
            else:
                page.locator("dl").last.scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            shot(page, f"landing-faq-{w}x{h}-{theme}")
            if dark or not CHECKS:
                page.context.close()
                continue
            page.evaluate("scrollTo(0, 0)")
            page.wait_for_timeout(200)
            fs = page.evaluate("parseFloat(getComputedStyle(document.querySelector('main h1')).fontSize)")
            check(fs == (60 if w >= 1280 else 36), f"главная {w}: h1 {fs}px")
            form = page.locator("form").filter(has=page.locator("textarea")).first
            btn = form.locator("button[type=submit]").first
            fr, br = form.bounding_box(), btn.bounding_box()
            check(abs((fr["y"] + fr["height"] / 2) - (br["y"] + br["height"] / 2)) <= 1.5,
                  f"главная {w}: кнопка поля идеи по центру при пустом поле")
            form.locator("textarea").fill("Камера сгорания ЖРД тягой 2 кН с регенеративным охлаждением, " * 6)
            page.wait_for_timeout(300)
            fr, br = form.bounding_box(), btn.bounding_box()
            check(fr["height"] > 90 and (fr["y"] + fr["height"]) - (br["y"] + br["height"]) <= 12,
                  f"главная {w}: при высоком поле кнопка у нижнего края ({fr['height']:.0f}px)")
            form.locator("textarea").fill("")
            arrows = page.evaluate("""() => [...document.querySelectorAll('[data-testid=landing-how-arrow]')].map(e =>
              ({vis: e.getBoundingClientRect().width > 0, hidden: e.getAttribute('aria-hidden')}))""")
            vis = sum(a["vis"] for a in arrows)
            check(len(arrows) == 3 and all(a["hidden"] == "true" for a in arrows), f"главная {w}: 3 стрелки aria-hidden")
            check(vis == (3 if w >= 1024 else 0), f"главная {w}: видимых стрелок {vis}")
            sec = page.evaluate("""() => { const s = document.querySelector('[data-testid=landing-hero]'); const r = s.getBoundingClientRect();
              const kids = [...s.children].map(e => e.getBoundingClientRect()).filter(q => q.height > 0);
              return {top: r.top, h: r.height, gt: Math.min(...kids.map(q => q.top)), gb: Math.max(...kids.map(q => q.bottom))}; }""")
            gap_t, gap_b = sec["gt"] - sec["top"], sec["top"] + sec["h"] - sec["gb"]
            if w >= 1024:
                check(abs(gap_t - gap_b) <= 2 and sec["h"] >= h - 61, f"главная {w}: первый экран по центру (сверху {gap_t:.0f}, снизу {gap_b:.0f})")
            else:
                check(gap_t <= 1 and gap_b <= 1, f"главная {w}: на телефоне первый экран без центровки (сверху {gap_t:.0f}, снизу {gap_b:.0f})")
            items = page.locator("[data-testid=landing-faq-item]")
            check(items.count() >= 4 and page.evaluate("document.querySelectorAll('[data-testid=landing-faq-answer]').length") == items.count(),
                  f"главная {w}: вопросы — details с ответами в HTML")
            check(not errors, f"главная {w}: без ошибок {errors}")
            page.context.close()


def landing_hscroll(browser):
    """Ревью #314: главная не прокручивается по горизонтали (было 2–15 px от свечения за картинкой первого экрана)."""
    if not CHECKS:
        return
    for lang in ("ru", "en", "zh"):
        page, errors = open_page(browser, "/", 1440, 900, guest=True, lang=lang)
        for w in (360, 390, 768, 1024, 1280, 1440):
            page.set_viewport_size({"width": w, "height": 900})
            page.wait_for_timeout(350)
            sw = page.evaluate("""() => [...document.querySelectorAll('main, html')].map(e => e.scrollWidth - e.clientWidth)""")
            check(max(sw) <= 0, f"главная {lang} {w}: без горизонтальной прокрутки (лишние px: {sw})")
        check(not errors, f"главная {lang}: без ошибок {errors}")
        page.context.close()


def knowledge_labels_sweep(browser):
    """Ревью #314: ширина подписей меток — по факту (zh шире оценки по числу знаков); на любой ширине не накладываются."""
    if not CHECKS:
        return
    for lang in ("zh", "ru"):
        page, errors = open_page(browser, "/knowledge", 1440, 900, lang=lang)
        page.wait_for_selector("span[data-lane]", timeout=15000)
        bad = []
        for w in range(360, 1441, 30):
            page.set_viewport_size({"width": w, "height": 900})
            page.wait_for_timeout(250)
            labels = page.evaluate("""() => [...document.querySelectorAll('span[data-lane]')].map(e => { const r = e.getBoundingClientRect();
              const c = e.parentElement.getBoundingClientRect(); return {l: r.left, r: r.right, t: r.top, b: r.bottom, cl: c.left, cr: c.right}; })""")
            over = any(a["l"] < b["r"] and b["l"] < a["r"] and a["t"] < b["b"] and b["t"] < a["b"]
                       for i, a in enumerate(labels) for b in labels[i + 1:])
            out = any(q["l"] < q["cl"] - 0.5 or q["r"] > q["cr"] + 0.5 for q in labels)
            if len(labels) != 2 or over or out:
                bad.append((w, len(labels), over, out))
        check(not bad, f"Ядро знаний {lang}: подписи меток не накладываются и не выходят за график на 360–1440 {bad}")
        check(not errors, f"Ядро знаний {lang}: без ошибок {errors}")
        page.context.close()


def rail(browser):
    for dark in THEMES:
        page, errors = open_page(browser, "/lab", 1440, 900, dark=dark, collapsed=True)
        theme = "dark" if dark else "light"
        shot(page, f"rail-1440x900-{theme}")
        exp = page.get_by_test_id("rail-expand")
        if not exp.count():
            page.context.close()
            continue
        exp.hover()
        page.wait_for_timeout(350)
        shot(page, f"rail-hover-1440x900-{theme}")
        if dark or not CHECKS:
            page.context.close()
            continue
        b0 = exp.bounding_box()
        check(round(b0["width"]) == 44 and round(b0["height"]) == 44, f"меню: кнопка разворота 44×44 ({b0['width']}×{b0['height']})")
        check(exp.get_attribute("aria-label") == "Развернуть панель", "меню: aria-label «Развернуть панель»")
        rail_el = page.locator("aside").first
        check(rail_el.locator("a[href='/']").count() == 0, "меню: ссылки на главную в свёрнутом меню нет")
        icon_op = lambda: page.evaluate("getComputedStyle(document.querySelector('[data-rail-expand-icon]')).opacity")
        logo_op = lambda: page.evaluate("getComputedStyle(document.querySelector('[data-rail-logo]')).opacity")
        check(icon_op() == "1" and logo_op() == "0", "меню: при наведении — значок панели")
        page.mouse.move(700, 450)
        page.wait_for_timeout(350)
        check(icon_op() == "0" and logo_op() == "1", "меню: в покое — логотип")
        b1 = exp.bounding_box()
        check(b0 == b1, "меню: кнопка не сдвигается")
        plus = rail_el.get_by_role("button", name="Новый объект")
        st = plus.evaluate("e => [getComputedStyle(e).borderTopWidth, getComputedStyle(e).backgroundColor]")
        check(st[0] == "0px" and st[1] in ("rgba(0, 0, 0, 0)", "transparent"), f"меню: «+» без рамки и фона {st}")
        # Клавиатура: Tab до кнопки — значок виден; Enter — панель раскрыта, фокус на «Свернуть»
        page.evaluate("document.activeElement && document.activeElement.blur()")
        for _ in range(15):
            page.keyboard.press("Tab")
            if page.evaluate("document.activeElement?.dataset?.testid === 'rail-expand'"):
                break
        check(page.evaluate("document.activeElement?.dataset?.testid") == "rail-expand", "меню: кнопка разворота достижима с клавиатуры")
        page.wait_for_timeout(350)
        check(icon_op() == "1", "меню: при фокусе с клавиатуры — значок панели")
        page.keyboard.press("Enter")
        page.wait_for_timeout(500)
        check(page.evaluate("document.activeElement?.hasAttribute('data-sidebar-collapse')") is True, "меню: после разворота фокус на кнопке сворачивания")
        page.keyboard.press("Enter")
        page.wait_for_timeout(500)
        check(page.evaluate("document.activeElement?.dataset?.testid") == "rail-expand", "меню: после сворачивания фокус на кнопке разворота")
        check(not errors, f"меню: без ошибок {errors}")
        page.context.close()
        # Планшет от 1024 без hover (сенсорный экран) — значок панели виден всегда
        ctx = browser.new_context(viewport={"width": 1024, "height": 768}, is_mobile=True, has_touch=True, locale="ru-RU",
                                  service_workers="block")
        ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.sidebarCollapsed','1');")
        tp = ctx.new_page()
        Mock().install(tp)
        tp.goto(BASE + "/lab")
        tp.get_by_test_id("rail-expand").wait_for(timeout=15000)
        tp.wait_for_timeout(400)
        hover_none = tp.evaluate("matchMedia('(hover: none)').matches")
        op = tp.evaluate("getComputedStyle(document.querySelector('[data-rail-expand-icon]')).opacity")
        check(hover_none and op == "1", f"меню: без hover значок панели виден всегда (hover:none={hover_none}, opacity {op})")
        shot(tp, "rail-touch-1024x768-light")
        tp.get_by_test_id("rail-expand").tap()
        tp.wait_for_timeout(400)
        check(tp.locator("[data-sidebar-collapse]").locator("visible=true").count() == 1, "меню: на планшете касание разворачивает панель")
        ctx.close()
        continue


def lab(browser):
    for w, h in ((1440, 900), (390, 844)):
        for dark in THEMES:
            page, errors = open_page(browser, "/lab", w, h, dark=dark, guest=True)
            page.get_by_text("Приложить файл").first.wait_for(timeout=10000)
            shot(page, f"lab-{w}x{h}-{'dark' if dark else 'light'}")
            if not dark and CHECKS:
                a = page.locator("[data-testid=lab-start-actions] > *").locator("visible=true").all()
                check(len(a) == 2, f"Лаборатория {w}: две кнопки в ряду действий")
                if len(a) == 2:
                    r0, r1 = a[0].bounding_box(), a[1].bounding_box()
                    if w >= 640:
                        check(abs(r0["y"] + r0["height"] / 2 - r1["y"] - r1["height"] / 2) <= 1, f"Лаборатория {w}: в одну строку")
                    else:
                        check(r1["y"] >= r0["y"] + r0["height"], f"Лаборатория {w}: друг под другом")
                check(not errors, f"Лаборатория {w}: без ошибок {errors}")
            page.context.close()


def knowledge(browser):
    for w, h in ((1440, 900), (390, 844)):
        for dark in THEMES:
            page, errors = open_page(browser, "/knowledge", w, h, dark=dark)
            sec = page.locator("#core-growth")
            # телефон — к графику качества с метками, иначе — к заголовку «Развитие ядра»
            target = page.locator("span[data-lane], [aria-labelledby=core-growth] svg[role=img]").nth(1 if w < 640 else 0) if w < 640 else sec
            if target.count():
                target.scroll_into_view_if_needed()
                page.evaluate("document.querySelector('[aria-labelledby=core-growth]').closest('.overflow-y-auto')?.scrollBy(0, %d)" % (-200 if w < 640 else -40))
            page.wait_for_timeout(500)
            shot(page, f"knowledge-charts-{w}x{h}-{'dark' if dark else 'light'}")
            if not dark and CHECKS:
                labels = page.evaluate("""() => [...document.querySelectorAll('span[data-lane]')].map(e => { const r = e.getBoundingClientRect();
                  return {l: r.left, r: r.right, t: r.top, b: r.bottom}; })""")
                check(len(labels) == 2, f"Ядро знаний {w}: две метки ({len(labels)})")
                over = any(a["l"] < b["r"] and b["l"] < a["r"] and a["t"] < b["b"] and b["t"] < a["b"]
                           for i, a in enumerate(labels) for b in labels[i + 1:])
                check(not over, f"Ядро знаний {w}: подписи меток не накладываются")
                gap = page.evaluate("""() => { const s = document.querySelector('[aria-labelledby=core-growth]');
                  return [...s.querySelectorAll('svg[role=img]')].map(svg => { let card = svg.parentElement;
                    while (card && !card.classList.contains('rounded-2xl')) card = card.parentElement;
                    return Math.round(card.getBoundingClientRect().bottom - card.lastElementChild.getBoundingClientRect().bottom); }); }""")
                check(gap and max(gap) <= 17, f"Ядро знаний {w}: под содержимым карточек графиков нет пустоты {gap}")
                check(not errors, f"Ядро знаний {w}: без ошибок {errors}")
            page.context.close()


def projects(browser):
    for w, h in ((1440, 900), (390, 844)):
        for dark in THEMES:
            theme = "dark" if dark else "light"
            page, errors = open_page(browser, "/projects", w, h, dark=dark)
            shot(page, f"projects-{w}x{h}-{theme}")
            if not dark and CHECKS:
                card = page.locator("a[href='/projects/p-rd1']").first
                check(card.count() == 1 and card.get_by_test_id("project-card-owner").count() == 0, f"Проекты {w}: в «Мои проекты» своего @владельца нет")
            page.goto(BASE + "/projects?tab=member")
            page.wait_for_timeout(800)
            if not dark and CHECKS:
                check(page.get_by_test_id("project-card-owner").locator("visible=true").count() >= 1, f"Проекты {w}: в «Участвую» владелец виден")
            page.goto(BASE + "/projects/p-rd1?tab=journal")
            page.wait_for_timeout(1000)
            if w < 640:  # на телефоне журнал ниже карточки проекта
                page.locator("[data-testid=project-journal]").scroll_into_view_if_needed()
                page.wait_for_timeout(300)
            shot(page, f"project-journal-{w}x{h}-{theme}")
            if not dark and CHECKS:
                rows = page.evaluate("""() => [...document.querySelectorAll('main li')].slice(0, 6).map(li => {
                  const av = li.querySelector('img, [data-avatar], span.rounded-full'); const p = li.querySelector('p'); const t = li.querySelector('time');
                  if (!av || !p || !t) return null;
                  const c = (e) => { const r = e.getBoundingClientRect(); return r.top + Math.min(r.height, 28) / 2; };
                  const line = (e) => { const r = e.getClientRects()[0]; return r.top + r.height / 2; };
                  return [c(av), line(p.querySelector('span') || p), line(t)]; }).filter(Boolean)""")
                ok = rows and all(abs(a - b) <= 2 and abs(b - c) <= 2 for a, b, c in rows)
                check(bool(ok), f"Журнал {w}: аватар, текст и время на одной оси {rows[:2] if rows else rows}")
                check(not errors, f"Проекты {w}: без ошибок {errors}")
            page.context.close()


ACCOUNT = [("/account/plan", "Тарифный план"), ("/account/activity", "История активности"), ("/account/ideas", "Мои идеи"),
           ("/account/notifications", "Уведомления"), ("/account/purchases", "Запросы на покупку"), ("/profile", "Мои объекты"),
           ("/account/settings", None)]


def account(browser):
    for path, title in ACCOUNT[:3] + [ACCOUNT[5]]:
        name = path.strip("/").replace("/", "-")
        for w, h in ((1440, 900), (390, 844)):
            for dark in THEMES:
                page, errors = open_page(browser, path, w, h, dark=dark)
                shot(page, f"{name}-{w}x{h}-{'dark' if dark else 'light'}")
                page.context.close()
    if not CHECKS:
        return
    page, errors = open_page(browser, "/account/plan", 1440, 900)
    check(page.get_by_test_id("plan-bonus").evaluate("e => !!e.closest('[data-testid=plan-meter-generations]')"), "тариф: бонус в карточке генераций")
    split = page.get_by_test_id("plan-tokens-split")
    check(split.count() == 1 and split.evaluate("e => !!e.closest('[data-testid=plan-meter-tokens]')"), "тариф: разбивка токенов в карточке токенов")
    page.context.close()
    for w, h in ((1440, 900), (1280, 800), (1024, 768), (390, 844)) if FULL else ((1440, 900), (1024, 768), (390, 844)):
        for path, title in ACCOUNT:
            page, errors = open_page(browser, path, w, h)
            info = page.evaluate("""() => { const hs = [...document.querySelectorAll('h1')].filter(e => e.getBoundingClientRect().width > 0 && !e.closest('.sr-only'));
              const h = hs.find(e => e.closest('main')) || hs[0]; if (!h) return null; const r = h.getBoundingClientRect();
              const next = h.nextElementSibling; const nr = next ? next.getBoundingClientRect() : null;
              const hdr = document.querySelector('[data-header-title]');
              const acts = [...document.querySelectorAll('header button, header a, [data-testid=header-actions] *')].filter(e => e.getBoundingClientRect().width > 0)
                .map(e => e.getBoundingClientRect()).filter(a => a.top < 80);
              return {n: document.querySelectorAll('h1').length, text: h.textContent.trim(), fs: parseFloat(getComputedStyle(h).fontSize),
                l: r.left, t: r.top, b: r.bottom, nl: nr && next.tagName === 'P' ? nr.left : null, hdr: hdr ? hdr.textContent.trim() : '',
                hit: acts.some(a => a.left < r.right && r.left < a.right && a.top < r.bottom && r.top < a.bottom)}; }""")
            where = f"{path} {w}"
            if info is None:
                check(False, f"{where}: h1 не найден")
                page.context.close()
                continue
            check(info["n"] == 1, f"{where}: один h1 ({info['n']})")
            if title:
                check(info["text"] == title, f"{where}: h1 «{info['text']}»")
            check(info["fs"] == (36 if w >= 640 else 28), f"{where}: h1 {info['fs']}px")
            check(info["hdr"] == "", f"{where}: заголовка в шапке нет («{info['hdr']}»)")
            check(info["nl"] is None or abs(info["nl"] - info["l"]) <= 1, f"{where}: вводный текст на одной линии с h1")
            check(not info["hit"], f"{where}: h1 не под кнопками шапки")
            check(not errors, f"{where}: без ошибок {errors}")
            page.context.close()


SECTIONS = ["/lab", "/knowledge", "/projects", "/modelplace", "/factory"]


def sections(browser):
    if not CHECKS:
        return
    for w, h in ((1440, 900), (1280, 800), (1024, 768)) if FULL else ((1280, 800), (1024, 768)):
        for path in SECTIONS:
            page, errors = open_page(browser, path, w, h)
            info = page.evaluate("""() => { const h = [...document.querySelectorAll('main h1')].find(e => e.getBoundingClientRect().width > 0 && !e.closest('.sr-only'));
              if (!h) return null; const b = h.getBoundingClientRect(); const pt = parseFloat(getComputedStyle(h).paddingTop);
              const r = {left: b.left, right: b.right, top: b.top + pt, bottom: b.bottom};  // текст h1 — ниже своего pt
              const acts = [...document.querySelectorAll('header button, header a')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.getBoundingClientRect());
              return {t: r.top, hit: acts.some(a => a.left < r.right && r.left < a.right && a.top < r.bottom && r.top < a.bottom)}; }""")
            if info is not None:
                check(not info["hit"], f"{path} {w}: h1 не под кнопками шапки (верх {info['t']:.0f})")
            page.context.close()


def main():
    only = os.environ.get("ONLY", "").split(",") if os.environ.get("ONLY") else None
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for fn in (landing, landing_hscroll, rail, lab, knowledge, knowledge_labels_sweep, projects, account, sections):
            if only is None or fn.__name__ in only:
                fn(browser)
        browser.close()
    if failures:
        print(f"\n{len(failures)} FAIL")
        sys.exit(1)
    print("\nвсё ок")


if __name__ == "__main__":
    main()
