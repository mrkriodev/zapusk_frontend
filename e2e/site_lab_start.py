"""E2E (мок API): /lab открывает стартовую страницу Лаборатории, а не последний объект (09.12, Игорь).

Запуск: BASE=http://localhost:4173 python3 e2e/site_lab_start.py [OUT_DIR]

Проверяет:
  1. Вошедший с объектами на /lab (1440 и 390) — стартовая страница, ни один объект не открыт и не загружается.
  2. /lab?conversation=X — открыт объект X.
  3. Пункт меню «Лаборатория» при открытом объекте — снова стартовая страница.
  4. Выбор объекта в меню открывает его и ставит ?conversation (T189).
  5. Удаление открытого объекта — стартовая страница.
  6. «Новый объект» на стартовой странице → «Создать» — новый объект открыт.
  7. Справочник → «Посчитать в Лаборатории»: текст в последнем объекте (как раньше), но только один раз — потом пункт меню
     «Лаборатория» и удаление открытого объекта снова дают стартовую страницу (ревью #221).
Скриншоты: OUT_DIR/lab-start-1440.png, lab-start-390.png.
"""
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_auth_guard import ARGS, GuardMock  # noqa: E402
from site_mock_api import ago  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/lab-start")
OUT.mkdir(parents=True, exist_ok=True)
NEW = "c-new"

failures: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        failures.append(msg)


class StartMock(GuardMock):
    """GuardMock + создание (c-new первым в списке) и удаление объектов"""

    def __init__(self):
        super().__init__()
        self.created = []
        self.deleted = set()

    def convs(self):
        base = [c for c in super().convs() if c["id"] not in self.deleted]
        made = [{**base[0], "id": NEW, "title": c.get("title") or "Новый объект", "current_version": 0, "message_count": 0,
                 "created_at": ago(seconds=5), "updated_at": ago(seconds=5)} for c in self.created[:1]]
        return made + base

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        if path == "/conversations" and req.method == "POST" and authed:
            body = json.loads(req.post_data or "{}")
            self.log.append((req.method, path, body, authed))
            self.created.append(body)
            return self.ok(route, {**self.convs()[0]})
        m = re.fullmatch(r"/conversations/([^/]+)", path)
        if m and req.method == "DELETE" and authed:
            self.log.append((req.method, path, {}, authed))
            self.deleted.add(m.group(1))
            return route.fulfill(status=204, body="")
        if path == f"/conversations/{NEW}" and req.method == "GET":
            return self.ok(route, {**self.convs()[0], "messages": [], "current_cad": None, "dialog_state": None})
        if path == f"/conversations/{NEW}/cad":
            return self.ok(route, {"items": [], "current_version": 0})
        return super().handle(route)


def context(browser, *, width=1440):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU", base_url=BASE,
                              has_touch=mobile, is_mobile=mobile)
    init = {"zapusk.lang": "ru", "zapusk.theme": "light", "zapusk.cookieConsent": "necessary",
            "zapusk.authToken": "site-token", "zapusk.authUser": json.dumps(GuardMock().user, ensure_ascii=False)}
    ctx.add_init_script(f"if (!sessionStorage.getItem('__e2e_init')) {{ sessionStorage.setItem('__e2e_init', '1'); "
                        f"for (const [k, v] of Object.entries({json.dumps(init)})) localStorage.setItem(k, v); }}")
    page = ctx.new_page()
    page.errors = []
    page.on("pageerror", lambda e: page.errors.append(str(e)))
    page.mock = StartMock()
    page.route(re.compile(r"^https://zapusk\.io/api/.*"), page.mock.handle)
    return ctx, page


def conversation(page):
    return (parse_qs(urlparse(page.url).query).get("conversation") or [None])[0]


def run(browser):
    for width in (1440, 390):
        ctx, page = context(browser, width=width)
        page.goto("/lab")
        expect(page.get_by_test_id("lab-start-new")).to_be_visible(timeout=20000)
        page.wait_for_timeout(1000)
        check(page.locator("#lab-chat-input").count() == 0 and conversation(page) is None,
              f"{width}: /lab у вошедшего с объектами — стартовая страница, объект не открыт ({page.url})")
        check(not any(e[1].startswith("/conversations/") and e[0] == "GET" for e in page.mock.log if len(e) > 1),
              f"{width}: на старте ни один объект не загружается")
        check(page.get_by_text("У вас пока нет объектов").count() == 0, f"{width}: фразы «нет объектов» при объектах нет")
        page.screenshot(path=str(OUT / f"lab-start-{width}.png"))
        check(not page.errors, f"{width}: без ошибок JS ({page.errors[:2]})")
        ctx.close()
    ctx, page = context(browser)
    # Адрес объекта — объект
    page.goto("/lab?conversation=c-nozzle")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=20000)
    check(conversation(page) == "c-nozzle", f"/lab?conversation=c-nozzle — открыт этот объект ({page.url})")
    # Пункт меню «Лаборатория» при открытом объекте — стартовая страница
    page.get_by_role("link", name="Лаборатория").first.click()
    expect(page.get_by_test_id("lab-start-new")).to_be_visible(timeout=10000)
    page.wait_for_timeout(500)
    check(conversation(page) is None and page.locator("#lab-chat-input").count() == 0, f"меню «Лаборатория» — снова старт ({page.url})")
    # Выбор объекта в меню — объект и ?conversation (T189)
    item = page.locator("li[title^='Кронштейн маховика']").first
    item.click()
    page.wait_for_url(re.compile(r"conversation=c-bracket"), timeout=10000)
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=10000)
    check(True, "выбор в меню: объект открыт, в адресе ?conversation=c-bracket")
    # Удаление открытого объекта — стартовая страница
    item.hover()
    item.get_by_label("Удалить чат").click()
    page.get_by_role("alertdialog").get_by_role("button", name="Удалить", exact=True).click()
    expect(page.get_by_test_id("lab-start-new")).to_be_visible(timeout=10000)
    page.wait_for_timeout(500)
    check(conversation(page) is None and "c-bracket" in page.mock.deleted, f"удалён открытый объект — старт ({page.url})")
    # «Новый объект» на стартовой странице — окно создания, «Создать» → новый объект открыт
    page.get_by_test_id("lab-start-new").click()
    dlg = page.get_by_role("dialog").filter(has=page.locator("#create-chat-title"))
    expect(dlg).to_be_visible(timeout=5000)
    dlg.get_by_role("button", name="Создать").click()
    page.wait_for_url(re.compile(rf"conversation={NEW}"), timeout=10000)
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=10000)
    check(True, "«Новый объект» на старте — новый объект открыт")
    check(not page.errors, f"старт /lab: без ошибок JS ({page.errors[:2]})")
    ctx.close()
    # Справочник: готовый запрос уходит в последний объект один раз, дальше /lab — как обычно
    ctx, page = context(browser)
    last = page.mock.convs()[0]["id"]

    def from_handbook():
        page.goto("/spravochnik/raschety/progib-balki")
        pr = page.get_by_test_id("sprav-lab-prompt")
        pr.scroll_into_view_if_needed()
        text = pr.input_value().strip()
        page.get_by_test_id("sprav-lab-go").click()
        expect(page.locator("#lab-chat-input")).to_have_value(text, timeout=20000)
        page.wait_for_url(re.compile(rf"conversation={last}"), timeout=10000)

    from_handbook()
    check(conversation(page) == last, f"справочник: текст в последнем объекте {last} ({page.url})")
    page.get_by_role("link", name="Лаборатория").first.click()
    expect(page.get_by_test_id("lab-start-new")).to_be_visible(timeout=10000)
    page.wait_for_timeout(800)
    check(conversation(page) is None and page.locator("#lab-chat-input").count() == 0,
          f"после справочника меню «Лаборатория» — старт, а не последний объект ({page.url})")
    from_handbook()
    item = page.locator(f"li[data-chat-id='{last}'], li[title^='{page.mock.convs()[0]['title']}']").first
    item.hover()
    item.get_by_label("Удалить чат").click()
    page.get_by_role("alertdialog").get_by_role("button", name="Удалить", exact=True).click()
    expect(page.get_by_test_id("lab-start-new")).to_be_visible(timeout=10000)
    page.wait_for_timeout(800)
    check(conversation(page) is None and last in page.mock.deleted and page.locator("#lab-chat-input").count() == 0,
          f"после справочника удаление открытого объекта — старт, а не следующий ({page.url})")
    check(not page.errors, f"справочник → /lab: без ошибок JS ({page.errors[:2]})")
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        try:
            run(browser)
        finally:
            browser.close()
    if failures:
        print(f"\n{len(failures)} FAIL")
        sys.exit(1)
    print("\nALL OK")
