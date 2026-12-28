"""Общее для сценариев покрытия интерфейса (site_ui_*.py): страница с моком API, вход, сбор ошибок, проверка раскладки.

    with ui_page(browser, MyMock(STL), user=True, width=390, theme="dark", lang="en") as page:
        page.goto(BASE + "/factory/join")

На выходе проверяется: нет исключений JavaScript, нет запросов к API, которых мок не знает, и нет обращений наружу.
"""
import contextlib
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from playwright.sync_api import Error as PlaywrightError  # noqa: E402
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
PROJECTS = os.environ.get("SITE_E2E_URL_PROJECTS", BASE)
BILLING = os.environ.get("SITE_E2E_URL_SBP", BASE)
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
OVERFLOW = """() => { const w = document.documentElement.clientWidth;
  return Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('main')].map((m) => m.scrollWidth - m.clientWidth + w)) - w; }"""
# Кнопки, ссылки и поля без доступного имени: ни текста, ни aria-label, ни title, ни <label>
NAMELESS = """() => [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea')]
  .filter((e) => e.checkVisibility?.({ checkVisibilityCSS: true }) && !e.closest('[aria-hidden=true]'))
  .filter((e) => !(e.innerText || '').trim() && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.title
    && !e.placeholder && !e.labels?.length && !e.querySelector('img[alt]:not([alt=""]), svg[aria-label], svg title'))
  .map((e) => e.outerHTML.slice(0, 160))"""


@contextlib.contextmanager
def ui_page(browser, mock, user=True, width=1440, theme="light", lang="ru", allow_unmatched=(), init=""):
    ctx = browser.new_context(viewport={"width": width, "height": 900 if width > 500 else 844}, locale="ru-RU", timezone_id="Europe/Moscow",
                              permissions=["clipboard-read", "clipboard-write"], accept_downloads=True)
    ctx.set_default_timeout(15000)
    script = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');localStorage.setItem('zapusk.cookieConsent','necessary');"
    if user:
        u = USER if user is True else user
        script += "if(!sessionStorage.getItem('e2e.out')){localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',%s);}" % json.dumps(json.dumps(u, ensure_ascii=False))
    ctx.add_init_script(script + init)
    page = ctx.new_page()
    errors, external = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(re.compile(r"^https?://(?!localhost)"), lambda r: (external.append(r.request.url), r.abort()))
    mock.install(page)
    page.errors = errors
    try:
        yield page
        assert not errors, ("исключения JavaScript", errors)
        assert not external, ("запросы наружу", external[:5])
        left = [x for x in mock.unmatched if not any(re.search(a, x[1]) for a in allow_unmatched)]
        assert not left, ("мок не знает запросы", sorted(set(left)))
    finally:
        ctx.close()


@contextlib.contextmanager
def known_defect(code, text, error):
    """Ожидаемое падение: дефект из docs/spec_notes/ui_tests_tz_note.md. Исправили — тест попросит убрать пометку.
    error — регулярное выражение для текста ошибки: другая ошибка внутри блока остаётся падением теста."""
    try:
        yield
    except (AssertionError, PlaywrightError) as e:
        if not re.search(error, str(e)):
            raise AssertionError(f"вместо дефекта {code} ({text}) другая ошибка: {e}") from e
        print(f"     известный дефект {code}: {text} — {str(e)[:120]!r}")
    else:
        raise AssertionError(f"дефект {code} исправлен: уберите known_defect, его skip в check_layout, если он есть, и строку из списка ({text})")


def focus_inside(page, dialog, timeout=1500):
    """Фокус клавиатуры внутри окна dialog."""
    for _ in range(timeout // 100):
        if dialog.evaluate("(d) => d.contains(document.activeElement)"):
            return
        page.wait_for_timeout(100)
    raise AssertionError("фокус вне окна: " + page.evaluate("() => document.activeElement?.outerHTML.slice(0, 120) || ''"))


def check_layout(page, where, skip=""):
    """Страница не шире экрана, у всех видимых элементов управления есть имя. skip — часть HTML известного дефекта."""
    over = page.evaluate(OVERFLOW)
    assert over <= 1, (where, f"горизонтальная прокрутка {over} px")
    nameless = [h for h in page.evaluate(NAMELESS) if not (skip and re.search(skip, h))]
    assert not nameless, (where, "элементы без имени", nameless)


def calls(mock, method, pattern):
    """Тела запросов method к путям по регулярному выражению."""
    return [b for m, p, b, _ in mock.log if m == method and re.fullmatch(pattern, p)]


def run(*tests):
    """Запуск сценариев по очереди с названиями; падение одного не прячет остальные."""
    from playwright.sync_api import sync_playwright
    only = os.environ.get("ONLY", "")
    failed = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for fn in tests:
            if only and only not in fn.__name__:
                continue
            try:
                fn(browser)
                print("ok  ", fn.__name__)
            except Exception as e:  # noqa: BLE001 — печатаем и продолжаем
                failed.append(fn.__name__)
                print("FAIL", fn.__name__, "—", str(e)[:1500])
        browser.close()
    if failed:
        sys.exit(f"не прошли: {', '.join(failed)}")
