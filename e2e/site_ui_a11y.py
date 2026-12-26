"""Короткие проверки доступности по дефектам Д3–Д7 из docs/spec_notes/ui_tests_tz_note.md (мок API, без сервера).

    npm run build && npx vite preview --port 4173 &
    BASE=http://localhost:4173 [SITE_E2E_URL_PROJECTS=http://localhost:4177] python3 e2e/site_ui_a11y.py [OUT_DIR] [before|after]

  dialog   — Д3, Д4: «Удалить объект?» в профиле: фокус в окне на «Отмена», Tab и Shift+Tab не выходят из окна,
             Escape закрывает, фокус возвращается на кнопку удаления; то же для «Удалить чат?»;
  cancel   — Д5: «Отменить запрос» при ответе 500 — сообщение и «Повторить», повтор отменяет запрос; en и zh;
  headings — Д6: h1 у гостя на /profile и /studio, у вошедшего на /factory/join; гость на /projects/:id, задаче
             и сборке — если задан SITE_E2E_URL_PROJECTS (сборка с VITE_PROJECTS_ENABLED=1);
  plus     — Д7: кнопка с плюсом в шапке /knowledge, /statistics и /modelplace на 390 называется;
  windows  — Д3, Д4, Д8, Д9, Д12 и остальные окна, которые открываются на моке: фокус переходит в окно, Tab и Shift+Tab
             не уходят из окна, Escape закрывает, фокус возвращается на кнопку, открывшую окно. Таблица —
             в OUT/windows_{MODE}.md; в режиме after все четыре пункта обязательны.
Режим before — снимки окна удаления и ошибки отмены (1440 светлая, 390 тёмная) и таблица окон без проверок — для сравнения до/после.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import NOW, USER, iso  # noqa: E402
from site_modelplace_mock import ModelplaceMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
PROJECTS = os.environ.get("SITE_E2E_URL_PROJECTS", "")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/ui_a11y")
MODE = sys.argv[2] if len(sys.argv) > 2 else "after"
OUT.mkdir(parents=True, exist_ok=True)
TITLE = "Камера сгорания ЖРД 2 кН"
expect.set_options(timeout=10_000)


class Mock(ModelplaceMock):
    """Превью проверке не нужны; отмену запроса можно сломать ответом 500 (fail_cancel раз)."""

    def __init__(self):
        super().__init__(stl_path="/tmp/test_chamber.stl")
        self.fail_cancel = 0
        self.cancels = 0
        self.requests = [{"id": "pr-1", "listing_id": "mp-housing", "listing_title": "Корпус фильтра топлива высокого давления", "license": "personal",
                          "units": 2, "comment": None, "status": "new", "created_at": iso(NOW), "updated_at": iso(NOW)}]

    def route_any(self, route):
        url = route.request.url
        if re.search(r"/modelplace/listings/[^/]+/preview\.(png|stl)", url):
            return self.err(route, 404, "no_preview")
        if re.search(r"/modelplace/purchase-requests/[^/]+/cancel", url) and route.request.method == "POST":
            self.cancels += 1
            if self.fail_cancel > 0:
                self.fail_cancel -= 1
                return route.fulfill(status=500, content_type="application/json", body=json.dumps({"detail": "Internal Server Error"}))
        m = re.search(r"/api/conversations/([^/?]+)/cad(?:\?|$)", url)
        if m and route.request.method == "GET":  # Д12: одна версия модели — для «Отчёт CAD» из списка «Сгенерированные модели»
            cid = m.group(1)
            item = {"id": f"cad-{cid}-1", "conversation_id": cid, "message_id": f"m-{cid}-1", "version": 1, "base_version": None,
                    "params": {"thrust_N": 2000}, "physics": None, "generation_report": {"requested_params": {}, "applied_params": {}},
                    "files": {}, "formats": ["stl"], "source": "kernel", "created_at": iso(NOW), "compare": None}
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"items": [item], "current_version": 1}))
        return super().route_any(route)


def new_page(browser, mock, width=1440, theme="light", user=True, lang="ru", base=BASE):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU", timezone_id="Europe/Moscow",
                              device_scale_factor=2 if mobile else 1)
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');localStorage.setItem('zapusk.cookieConsent','necessary');"
    if user:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    page.errors = []
    page.on("pageerror", lambda e: page.errors.append(str(e)))
    mock.install(page)
    page.base = base
    return page


def close(page):
    assert not page.errors, page.errors
    page.context.close()


def inside(page, dialog):
    return dialog.evaluate("(d) => d.contains(document.activeElement)")


def check_trap(page, dialog, first):
    """Фокус в окне на first; по кругу Tab и Shift+Tab не уходит из окна."""
    expect(first).to_be_focused()
    for _ in range(4):
        page.keyboard.press("Tab")
        assert inside(page, dialog), "Tab вывел фокус из окна"
    for _ in range(5):
        page.keyboard.press("Shift+Tab")
        assert inside(page, dialog), "Shift+Tab вывел фокус из окна"


def dialog(browser):
    """Д3, Д4: окна подтверждения в профиле и в Лаборатории."""
    page = new_page(browser, Mock())
    page.goto(BASE + "/profile")
    trigger = page.get_by_role("button", name=f"Удалить объект «{TITLE}»")
    trigger.focus()
    page.keyboard.press("Enter")
    win = page.get_by_role("alertdialog", name="Удалить объект?")
    expect(win).to_be_visible()
    expect(win).to_have_attribute("aria-modal", "true")
    expect(win).to_contain_text(TITLE)
    check_trap(page, win, win.get_by_role("button", name="Отмена"))
    page.keyboard.press("Escape")
    expect(win).to_have_count(0)
    expect(trigger).to_be_focused()
    # «Отмена» мышью — тоже возврат на кнопку
    trigger.click()
    win.get_by_role("button", name="Отмена").click()
    expect(win).to_have_count(0)
    expect(trigger).to_be_focused()
    close(page)

    page = new_page(browser, Mock())
    page.goto(BASE + "/lab")
    row = page.locator("li[title^='Кронштейн маховика']").first
    row.hover()
    item = row.get_by_label("Удалить чат")
    item.focus()
    page.keyboard.press("Enter")
    win = page.get_by_role("alertdialog", name="Удалить чат?")
    expect(win).to_be_visible()
    check_trap(page, win, win.get_by_role("button", name="Отмена"))
    page.keyboard.press("Escape")
    expect(win).to_have_count(0)
    close(page)


def open_purchases(browser, width=1440, theme="light", lang="ru"):
    mock = Mock()
    page = new_page(browser, mock, width=width, theme=theme, lang=lang)
    page.goto(BASE + "/account/purchases")
    return mock, page


def cancel(browser):
    """Д5: ошибка отмены видна, повтор отменяет; кнопка блокируется на время запроса."""
    mock, page = open_purchases(browser)
    mock.fail_cancel = 1
    page.get_by_role("button", name="Отменить запрос").click()
    alert = page.get_by_role("alert").filter(has_text="Не удалось отменить запрос. Попробуйте ещё раз.")
    expect(alert).to_be_visible()
    retry = page.get_by_role("button", name="Повторить")
    expect(retry).to_be_enabled()
    expect(page.get_by_text("Отправлен автору")).to_be_visible()
    retry.click()
    expect(page.get_by_text("Отменён").first).to_be_visible()
    expect(alert).to_have_count(0)
    assert mock.cancels == 2, mock.cancels
    close(page)
    for lang, button, text in (("en", "Cancel request", "Couldn't cancel the request. Please try again."), ("zh", "取消请求", "无法取消请求，请重试。")):
        mock, page = open_purchases(browser, lang=lang)
        mock.fail_cancel = 1
        page.get_by_role("button", name=button).click()
        expect(page.get_by_role("alert").filter(has_text=text)).to_be_visible()
        close(page)


def h1(page, where):
    expect(page.locator("h1").first).to_be_attached()
    n = page.locator("h1").count()
    assert n == 1, (where, f"h1: {n}")


def headings(browser):
    """Д6: у каждой страницы ровно один h1."""
    for path in ("/profile", "/studio"):
        page = new_page(browser, Mock(), user=False)
        page.goto(BASE + path)
        expect(page.get_by_test_id("profile-guest")).to_be_visible()
        h1(page, ("guest", path))
        expect(page.get_by_role("heading", level=1, name="Зарегистрируйтесь или войдите")).to_be_visible()
        close(page)
    page = new_page(browser, Mock())
    page.goto(BASE + "/factory/join")
    expect(page.get_by_role("heading", level=1, name="Стать фабрикантом")).to_be_attached()
    h1(page, "/factory/join")
    close(page)
    if not PROJECTS:
        print("     /projects/:id — пропуск: нет SITE_E2E_URL_PROJECTS")
        return
    for path in ("/projects/p-1", "/projects/p-1/tasks/t-1", "/projects/p-1/assemblies/a-1"):
        page = new_page(browser, Mock(), user=False, base=PROJECTS)
        page.goto(PROJECTS + path)
        expect(page.get_by_test_id("projects-guest")).to_be_visible()
        h1(page, ("guest", path))
        close(page)


def plus(browser):
    """Д7: на телефоне кнопка с плюсом в шапке называется, на компьютере подпись видна."""
    for path, name in (("/knowledge", "Создать своё ядро"), ("/statistics", "Создать своё ядро"), ("/modelplace", "Разместить модель")):
        for width in (390, 1440):
            page = new_page(browser, Mock(), width=width, theme="dark" if width == 390 else "light")
            page.goto(BASE + path)
            link = page.locator("header").get_by_role("link", name=name, exact=True)
            expect(link).to_be_visible()
            if width == 1440:
                expect(link).to_have_text(name)
            close(page)


def no_listing(mock):
    mock.listings = [x for x in mock.listings if x["conversation_id"] != "c-chamber"]
    return mock


def no_requests(mock):
    mock.requests = []
    return mock


# (окно, страница, ширина, гость?, подготовка мока, кнопка-открывашка, имя окна)
WINDOWS = [
    ("Удалить объект? (Д3, Д4)", "/profile", 1440, False, None, lambda p: p.get_by_role("button", name=f"Удалить объект «{TITLE}»"), "Удалить объект?"),
    ("Удалить чат?", "/lab", 1440, False, None, lambda p: p.locator("li[title^='Кронштейн маховика']").first.get_by_label("Удалить чат"), "Удалить чат?"),
    ("Отчёт CAD (Д12)", "/lab", 1440, False, None, lambda p: p.locator("li[title^='Кронштейн маховика']").first.get_by_label("Показать сгенерированные модели"), None),
    ("Новый объект", "/lab", 1440, False, None, lambda p: p.get_by_role("button", name="Новый объект").first, "Новый объект"),
    ("Разместить модель в Моделплейсе", "/profile", 1440, False, no_listing, lambda p: p.get_by_role("button", name=f"Разместить «{TITLE}» в Моделплейсе"), None),
    ("Просмотр 3D", "/profile", 1440, False, None, lambda p: p.get_by_role("button", name="Просмотр 3D").first, None),
    ("Фильтры Моделплейса (Д8)", "/modelplace", 390, False, None, lambda p: p.get_by_role("button", name="Фильтры"), "Фильтры"),
    ("Фильтры Моделплейса, 1024 (Д8)", "/modelplace", 1024, False, None, lambda p: p.get_by_role("button", name="Фильтры"), "Фильтры"),
    ("Запрос на покупку (Д9)", "/modelplace/mp-housing", 1440, False, no_requests, lambda p: p.get_by_role("button", name="Купить").first, None),
    ("Вход в аккаунт", "/modelplace", 1440, True, None, lambda p: p.locator("header").get_by_role("button", name="Войти"), None),
    ("Идеи и предложения", "/modelplace", 1440, False, None, lambda p: p.locator("header").get_by_role("button", name=re.compile("^Идеи и предложения")), None),
]

INSIDE = """() => { const d = [...document.querySelectorAll('[role=dialog][aria-modal=true],[role=alertdialog],dialog[open]')].filter(x => x.getClientRects().length).pop();
  return { open: !!d, inside: !!d && d.contains(document.activeElement) }; }"""


def measure(browser, row):
    """Четыре пункта окна: фокус внутрь, ловушка Tab, Escape, возврат фокуса на кнопку."""
    title, path, width, guest, prep, opener, _ = row
    mock = Mock()
    if prep:
        prep(mock)
    page = new_page(browser, mock, width=width, user=not guest)
    page.goto(BASE + path)
    btn = opener(page)
    expect(btn).to_be_attached(timeout=20_000)
    page.wait_for_timeout(300)
    if title.startswith("Удалить чат") or title.startswith("Отчёт CAD"):
        page.locator("li[title^='Кронштейн маховика']").first.hover()  # кнопка видна при наведении
    btn.focus()
    page.keyboard.press("Enter")
    if title.startswith("Отчёт CAD"):
        # Окно открывается из списка моделей: список закрывается, фокус после отчёта — на кнопке списка в строке чата
        report = page.get_by_role("button", name="Отчёт", exact=True)
        expect(report).to_be_visible(timeout=10_000)
        report.focus()
        page.keyboard.press("Enter")
        expect(page.locator("dialog[open]")).to_be_visible(timeout=10_000)
    page.wait_for_function("() => [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].some(x => x.getClientRects().length)", timeout=10_000)
    page.wait_for_timeout(400)
    r = {"focus": page.evaluate(INSIDE)["inside"]}
    trapped = True
    for key in ["Tab"] * 25 + ["Shift+Tab"] * 25:
        page.keyboard.press(key)
        if not page.evaluate(INSIDE)["inside"]:
            trapped = False
            break
    r["trap"] = trapped
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    r["escape"] = not page.evaluate(INSIDE)["open"]
    r["back"] = r["escape"] and btn.evaluate("(b) => b === document.activeElement")
    page.context.close()
    return r


def windows(browser):
    mark = {True: "да", False: "нет"}
    rows = ["| Окно | Страница | Фокус внутрь | Ловушка Tab | Escape | Возврат фокуса |", "|---|---|---|---|---|---|"]
    bad = []
    for row in WINDOWS:
        try:
            r = measure(browser, row)
        except Exception as e:  # noqa: BLE001 — строка таблицы с ошибкой, остальные окна проверяем дальше
            r = None
            bad.append((row[0], str(e)[:300]))
        cells = [mark[r[k]] for k in ("focus", "trap", "escape", "back")] if r else ["ошибка"] * 4
        rows.append(f"| {row[0]} | {row[1]}{' (' + str(row[2]) + ')' if row[2] != 1440 else ''} | " + " | ".join(cells) + " |")
        if r and not all(r.values()):
            bad.append((row[0], r))
    (OUT / f"windows_{MODE}.md").write_text("\n".join(rows) + "\n", encoding="utf-8")
    print("\n".join(rows))
    if MODE != "before":
        assert not bad, bad


def shots(browser):
    """Снимки для сравнения до/после: окно удаления с фокусом и ошибка отмены."""
    for width, theme in ((1440, "light"), (390, "dark")):
        page = new_page(browser, Mock(), width=width, theme=theme)
        page.goto(BASE + "/profile")
        trigger = page.get_by_role("button", name=f"Удалить объект «{TITLE}»")
        expect(trigger).to_be_attached()
        trigger.focus()
        page.keyboard.press("Enter")
        expect(page.get_by_role("alertdialog")).to_be_visible()
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"delete_dialog_{width}_{theme}_{MODE}.png"))
        close(page)
        mock, page = open_purchases(browser, width=width, theme=theme)
        mock.fail_cancel = 1
        page.get_by_role("button", name="Отменить запрос").click()
        page.wait_for_timeout(800)
        page.mouse.move(1, 1)
        page.screenshot(path=str(OUT / f"purchase_cancel_500_{width}_{theme}_{MODE}.png"))
        close(page)


def main():
    tests = [shots, windows] if MODE == "before" else [dialog, cancel, headings, plus, windows, shots]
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


if __name__ == "__main__":
    main()
