"""T157: уведомления «Колокольчик» (ТЗ 12.12, этап 1, фронт) — значок в шапке, панель, Кабинет → «Уведомления».

    npm run build && npx vite preview --port 4173 &
    SITE_E2E_URL=http://localhost:4173 python3 e2e/site_notifications_bell.py [OUT_DIR]

Сценарии:
1. Гость: значка нет.
2. Сервер без GET /notifications/unread-count (404): счётчик из GET /notifications?unread=1&limit=1, «9+»,
   aria-label «Уведомления: 12 непрочитанных», второй раз лёгкую ручку не спрашиваем.
3. Панель: Enter открывает, 20 последних, фильтр «Непрочитанные», Esc закрывает и возвращает фокус на значок.
4. Клик по строке: POST …/read и переход по link; счётчик — по ответу сервера.
5. Ошибка загрузки: текст и «Повторить», счётчик не обнуляется.
6. «Прочитать все» на одной вкладке гасит значок на второй (BroadcastChannel); пустое состояние.
7. Новое уведомление: однократное покачивание и aria-live; с prefers-reduced-motion анимации нет.
8. Лёгкая ручка есть: счётчик из неё, без запроса ленты.
9. Страница: подгрузка (offset 20), фильтры категории и статуса (без серверного category — догрузка страниц), пакетные «Прочитать» и «Удалить» (405 → ошибка, 204 → удалено).
   Кнопки «Удалить» нет на старом сервере (без unread-count) и после 405 от DELETE.
10. Профиль: вместо блока — ссылка на страницу.
11. en и zh, тёмная тема, телефон 390 (панель снизу на весь экран) — скриншоты.
12. Ссылки контракта T157: /?conversation=&version= открывает диалог, /account/knowledge?project=&file= — файл;
    удалённый объект — «Объект недоступен» без перехода; строка с link=null не кликабельна.
    Сервер этапа 1: курсор next_cursor, by_category в счётчике, read-all ?category=, 422 на «other».
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

STL = os.environ.get("STL", str(Path(__file__).parent / "fixtures" / "test_chamber.stl"))
BASE = os.environ.get("SITE_E2E_URL", os.environ.get("BASE", "http://localhost:4173")).rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
NOW = datetime.now(timezone.utc).replace(microsecond=0)


def ago(**kw):
    return (NOW - timedelta(**kw)).isoformat().replace("+00:00", "Z")


# 25 уведомлений всех категорий; 12 непрочитанных
SEED = [
    ("lab.generation.done", "lab", "success", "Модель готова", "Камера сгорания ЖРД 2 кН — версия 4 построена.", "/", dict(minutes=3)),
    ("files.values_confirm", "files", "warning", "Подтвердите значения", "В отчёте «Испытания 12.11» найдено 14 значений.", "/account/knowledge", dict(minutes=25)),
    ("listing.changes", None, None, "Заявка на доработке", "Модель «Кронштейн маховика» нужно доработать перед публикацией.", "/profile#listing-lst-1", dict(hours=2)),
    ("idea_reply", None, None, "Ответ по идее №38", "Добавили ещё и сравнение по массе.", None, dict(hours=5)),
    ("factory.quote.received", "factory", None, "Новое предложение по заказу", "Фабрика «Аддитив-Урал» прислала цену и срок.", "/factory/vendor?org=org-1", dict(hours=9)),
    ("comment.mention", "collab", None, "Вас упомянули в комментарии", "Анна: «посмотри толщину стенки в зоне форсунок»", "/", dict(days=1, hours=1)),
    ("plan.renewed", "billing", "success", "Тариф продлён", "«Профи» действует до 5 января 2027.", "/account/plan", dict(days=1, hours=6)),
    ("security.login_new", "security", "danger", "Новый вход в аккаунт", "Chrome, Москва. Если это не вы — смените пароль.", "/account/settings", dict(days=2)),
    ("platform.update", "platform", None, "Обновление платформы", "В Лаборатории появился расчёт теплового потока.", "https://zapusk.io/changelog", dict(days=3)),
    ("lab.check.failed", "lab", "danger", "Проверка не пройдена", "Толщина стенки 0,6 мм меньше допустимой.", "/", dict(days=4)),
    ("files.processed", "files", "success", "Файл обработан", "«Справочник материалов.pdf» добавлен в «Мои файлы».", "/account/knowledge", dict(days=5)),
    ("purchase_request", None, None, "Запрос на покупку", "Новый запрос на модель «Сопло Лаваля 1:8».", "/account/purchases", dict(days=6)),
] + [
    (k, c, None, f"{title} №{i}", body, link, dict(days=7 + i))
    for i, (k, c, title, body, link) in enumerate([
        ("lab.calc.done", "lab", "Расчёт завершён", "Тепловой расчёт сопла выполнен.", "/"),
        ("listing.published", None, "Модель опубликована", "Модель «Калибровочный куб» опубликована.", "/profile#listing-lst-3"),
        ("factory.order.status", "factory", "Статус заказа", "Заказ передан в производство.", "/factory/vendor?org=org-1"),
        ("version.new", "collab", "Новая версия", "Антон сохранил версию 5.", "/"),
        ("billing.payment", "billing", "Платёж получен", "Оплата 990 ₽ прошла.", "/account/plan"),
        ("api.key_created", "security", "Создан ключ API", "Ключ «CI» создан.", "/account/settings"),
        ("platform.notice", "platform", "Плановые работы", "8 декабря с 02:00 до 03:00 МСК.", None),
        ("lab.generation.failed", "lab", "Генерация не удалась", "Попробуйте уточнить задачу.", "/"),
        ("files.failed", "files", "Файл не обработан", "Не удалось прочитать «scan.tif».", "/account/knowledge"),
        ("idea_status", None, "Идея №41: Принята в план", "Ориентировочно — этап 2.", None),
        ("share.invited", "collab", "Вас пригласили в проект", "«Двигатель 2 кН».", "/"),
        ("something.unknown", None, "Сообщение", "Без категории.", None),
        ("lab.calc.done", "lab", "Расчёт завершён", "Прочностной расчёт кронштейна.", "/"),
    ], start=1)
]


def seed():
    out = []
    for i, (kind, cat, sev, title, body, link, age) in enumerate(SEED):
        n = {"id": f"nt-{i + 1:02d}", "kind": kind, "title": title, "body": body, "link": link, "payload": {}, "created_at": ago(**age),
             "read_at": None if i < 12 else ago(days=1)}
        if cat:
            n["category"] = cat
        if sev:
            n["severity"] = sev
        out.append(n)
    return out


CAT_BY_PREFIX = [("lab.", "lab"), ("files.", "files"), ("listing.", "modelplace"), ("purchase", "modelplace"), ("idea", "ideas"), ("factory.", "factory"),
                 ("share.", "collab"), ("comment.", "collab"), ("version.", "collab"), ("plan.", "billing"), ("promo.", "billing"), ("billing.", "billing"),
                 ("security.", "security"), ("api.key", "security"), ("platform.", "platform")]


SERVER_CATS = {"lab", "files", "modelplace", "ideas", "factory", "collab", "billing", "security", "platform"}


def cat_of(n):
    return n.get("category") or next((c for p, c in CAT_BY_PREFIX if n["kind"].startswith(p)), "other")


class BellMock(SiteMock):
    def __init__(self, light=False, delete_ok=True):
        super().__init__(STL, listings=[], notifications=seed())
        self.light = light          # есть GET /notifications/unread-count
        self.delete_ok = delete_ok  # есть DELETE /notifications/{id}
        self.fail_list = False      # GET /notifications (кроме счётчика) отвечает 500
        self.server_filters = True  # сервер этапа 1 понимает category; dev — нет
        self.calls = []
        self.missing = set()        # id диалогов, которых нет (404 на GET /conversations/{id})
        self.user_files = {"p-1": ["uf-1"]}  # проект → файлы для ссылок /account/knowledge?project&file

    def unread(self):
        return sum(1 for n in self.notifications if not n["read_at"])

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        m = re.fullmatch(r"/conversations/([^/]+)", path)
        if m and req.method == "GET":
            self.calls.append(("GET", path, {}))
            cid = m.group(1)
            if cid in self.missing or not any(c["id"] == cid for c in self.convs()):
                return self.err(route, 404, "conversation_not_found")
            conv = next(c for c in self.convs() if c["id"] == cid)
            return self.ok(route, {**conv, "messages": [], "current_cad": None})
        m = re.fullmatch(r"/conversations/([^/]+)/cad", path)
        if m and req.method == "GET":
            return self.ok(route, {"items": [], "current_version": None})
        if path == "/user-files" and req.method == "GET":
            pid = parse_qs(url.query).get("project_id", [""])[0]
            self.calls.append(("GET", path, {"project_id": pid}))
            if pid not in self.user_files:
                return self.err(route, 404, "project_not_found")
            return self.ok(route, {"items": [{"id": f, "project_id": pid, "name": f"{f}.pdf", "ext": ".pdf", "size": 1000, "status": "ready", "kind": "note",
                                              "values_total": 0, "values_confirm": 0, "values_confirmed": 0, "chunks": 1, "created_at": ago(days=1),
                                              "read_at": ago(days=1), "error_code": None}
                                             for f in self.user_files[pid]]})
        m = re.fullmatch(r"/user-files/([^/]+)", path)
        if m and req.method == "GET":
            self.calls.append(("GET", path, {}))
            pid = next((p for p, fs in self.user_files.items() if m.group(1) in fs), None)
            if not pid:
                return self.err(route, 404, "file_not_found")
            return self.ok(route, {"id": m.group(1), "project_id": pid, "name": f"{m.group(1)}.pdf", "ext": ".pdf", "size": 1000, "status": "ready", "kind": "note",
                                   "values_total": 0, "values_confirm": 0, "values_confirmed": 0, "chunks": 1, "created_at": ago(days=1), "read_at": ago(days=1), "error_code": None})
        if path == "/projects" and req.method == "GET":
            return self.ok(route, {"items": [{"id": pid, "title": "Мои файлы", "role": "owner", "files_count": len(fs), "created_at": ago(days=5)}
                                             for pid, fs in self.user_files.items()]})
        if not path.startswith("/notifications"):
            return super().handle(route)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        self.calls.append((req.method, path, q))
        if not req.headers.get("authorization", "").startswith("Bearer "):
            return self.err(route, 401, "auth_required")
        if path == "/notifications/unread-count":
            if not self.light:
                return self.err(route, 404, "not_found")
            by = {}
            for n in self.notifications:
                if not n["read_at"]:
                    by[cat_of(n)] = by.get(cat_of(n), 0) + 1
            return self.ok(route, {"unread": self.unread(), "by_category": {k: v for k, v in by.items() if k in SERVER_CATS}})
        if path == "/notifications" and req.method == "GET":
            is_count = q.get("limit") == "1"
            if self.fail_list and not is_count:
                return self.err(route, 500, "internal")
            items = self.notifications
            if q.get("unread") == "1":
                items = [n for n in items if not n["read_at"]]
            if q.get("category") and self.server_filters:
                cats = set(q["category"].split(","))
                if self.light and not cats <= SERVER_CATS:
                    return self.err(route, 422, "invalid_category")
                items = [n for n in items if cat_of(n) in cats]
            off, lim = int(q.get("cursor", q.get("offset", 0))), int(q.get("limit", 50))
            data = {"items": items[off:off + lim], "unread": self.unread()}
            if self.light:  # сервер этапа 1: курсор; null — конец ленты
                data["next_cursor"] = str(off + lim) if off + lim < len(items) else None
            return self.ok(route, data)
        if path == "/notifications/read-all" and req.method == "POST":
            cat = q.get("category")
            if cat and cat not in SERVER_CATS:
                return self.err(route, 422, "invalid_category")
            for n in self.notifications:
                if not cat or cat_of(n) == cat:
                    n["read_at"] = n["read_at"] or ago()
            return self.ok(route, None)
        m = re.fullmatch(r"/notifications/([^/]+)/read", path)
        if m and req.method == "POST":
            n = next((x for x in self.notifications if x["id"] == m.group(1)), None)
            if not n:
                return self.err(route, 404, "notification_not_found")
            n["read_at"] = n["read_at"] or ago()
            return self.ok(route, None)
        m = re.fullmatch(r"/notifications/([^/]+)", path)
        if m and req.method == "DELETE":
            if not self.delete_ok:
                return self.err(route, 405, "method_not_allowed")
            if not any(x["id"] == m.group(1) for x in self.notifications):
                return self.err(route, 404, "notification_not_found")
            self.notifications = [x for x in self.notifications if x["id"] != m.group(1)]
            return self.ok(route, None)
        return self.err(route, 404, "not_found")

    def count(self, method, path):
        return sum(1 for c in self.calls if c[0] == method and c[1] == path)


def new_context(browser, lang="ru", dark=False, width=1440, height=900, guest=False, reduced=False):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale={"ru": "ru-RU", "en": "en-US", "zh": "zh-CN"}[lang],
                              timezone_id="Europe/Moscow", reduced_motion="reduce" if reduced else "no-preference")
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
    if not guest:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    ctx.add_init_script(init)
    return ctx


def new_page(ctx, mock, errors):
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return page


def shot(page, name, full=False, clip=None):
    page.wait_for_timeout(400)
    path = OUT / f"{name}.png"
    page.screenshot(path=str(path), full_page=full, clip=clip)
    print("saved", path)


def header_clip(page):
    return {"x": 0, "y": 0, "width": page.viewport_size["width"], "height": 64}


def bell(page):
    return page.get_by_test_id("notif-bell")


def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "горизонтальная прокрутка"


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
    errors = []

    # 1. Гость
    mock = BellMock()
    ctx = new_context(browser, guest=True)
    page = new_page(ctx, mock, errors)
    page.goto(BASE + "/")
    expect(page.get_by_role("button", name="Идеи и предложения")).to_be_visible(timeout=15000)
    expect(bell(page)).to_have_count(0)
    assert not mock.calls, mock.calls
    ctx.close()

    # 2. Без лёгкой ручки: счётчик из ленты, «9+»
    mock = BellMock(light=False, delete_ok=False)
    ctx = new_context(browser)
    page = new_page(ctx, mock, errors)
    page.goto(BASE + "/")
    expect(page.get_by_test_id("notif-badge")).to_have_text("9+", timeout=15000)
    expect(bell(page)).to_have_attribute("aria-label", "Уведомления: 12 непрочитанных")
    assert mock.count("GET", "/notifications/unread-count") == 1, mock.calls
    assert any(c[1] == "/notifications" and c[2].get("unread") == "1" and c[2].get("limit") == "1" for c in mock.calls), mock.calls
    # Колокольчик слева от «Лампочки»
    bx, lx = bell(page).bounding_box(), page.get_by_role("button", name=re.compile("Идеи и предложения")).bounding_box()
    assert bx["x"] < lx["x"] and abs(bx["y"] - lx["y"]) < 2 and bx["width"] == lx["width"], (bx, lx)
    fill = page.evaluate("getComputedStyle(document.querySelector('[data-testid=notif-bell] svg')).fill")
    assert fill not in ("none", ""), fill
    shot(page, "bell_header_light", clip=header_clip(page))

    # Старый сервер (нет unread-count): на странице кнопки «Удалить» нет
    page.goto(BASE + "/account/notifications")
    expect(page.get_by_test_id("notif-page-list").get_by_test_id("notif-item")).to_have_count(20, timeout=15000)
    expect(page.get_by_test_id("notif-batch-read")).to_be_visible()
    expect(page.get_by_test_id("notif-batch-delete")).to_have_count(0)
    page.goto(BASE + "/")
    expect(page.get_by_test_id("notif-badge")).to_have_text("9+", timeout=15000)

    # 3. Панель с клавиатуры
    bell(page).focus()
    page.keyboard.press("Enter")
    panel = page.get_by_test_id("notif-panel")
    expect(panel).to_be_visible()
    expect(panel.get_by_test_id("notif-item")).to_have_count(20)
    box = panel.bounding_box()
    assert 370 <= box["width"] <= 390, box
    first = panel.get_by_test_id("notif-item").first
    expect(first).to_contain_text("Модель готова")
    expect(first.locator("time")).to_have_attribute("title", re.compile(r"\d{4}"))
    expect(first.locator("time")).to_have_text(re.compile("мин"))
    expect(panel.get_by_test_id("notif-item").nth(3)).to_have_attribute("data-category", "ideas")
    expect(panel.get_by_test_id("notif-item").nth(2)).to_have_attribute("data-category", "modelplace")
    shot(page, "bell_panel_light")
    panel.get_by_test_id("notif-filter-unread").click()
    expect(panel.get_by_test_id("notif-item")).to_have_count(12)
    assert any(c[1] == "/notifications" and c[2].get("unread") == "1" and c[2].get("limit") == "20" for c in mock.calls), mock.calls
    page.keyboard.press("Escape")
    expect(panel).to_have_count(0)
    assert page.evaluate("document.activeElement?.dataset.testid") == "notif-bell"
    # Три загрузки страницы (/, /account/notifications, /) — лёгкую ручку спросили по разу на загрузку, дальше — лента
    assert mock.count("GET", "/notifications/unread-count") == 3, mock.calls

    # 4. Клик по строке: прочитать и перейти
    bell(page).click()
    row = panel.get_by_test_id("notif-item").filter(has_text="Заявка на доработке")
    row.click()
    expect(page).to_have_url(BASE + "/profile#listing-lst-1")
    expect(panel).to_have_count(0)
    expect(bell(page)).to_have_attribute("aria-label", "Уведомления: 11 непрочитанных")
    assert mock.count("POST", "/notifications/nt-03/read") == 1, mock.calls
    # Ответ по идее ведёт в «Мои идеи»
    bell(page).click()
    panel.get_by_test_id("notif-item").filter(has_text="Ответ по идее №38").click()
    expect(page).to_have_url(BASE + "/account/ideas")
    expect(page.get_by_test_id("notif-badge")).to_have_text("9+")

    # 5. Ошибка загрузки — «Повторить», счётчик остаётся
    mock.fail_list = True
    bell(page).click()
    expect(panel.get_by_test_id("notif-error")).to_be_visible()
    expect(panel.get_by_test_id("notif-error")).to_contain_text("Не удалось загрузить уведомления.")
    expect(page.get_by_test_id("notif-badge")).to_have_text("9+")
    mock.fail_list = False
    panel.get_by_test_id("notif-retry").click()
    expect(panel.get_by_test_id("notif-item").first).to_be_visible()
    page.keyboard.press("Escape")

    # 6. «Прочитать все» синхронно на двух вкладках
    page2 = new_page(ctx, mock, errors)
    page2.goto(BASE + "/modelplace")
    expect(page2.get_by_test_id("notif-badge")).to_have_text("9+", timeout=15000)
    bell(page).click()
    panel.get_by_test_id("notif-read-all").click()
    expect(page.get_by_test_id("notif-badge")).to_have_count(0)
    expect(page2.get_by_test_id("notif-badge")).to_have_count(0, timeout=5000)
    expect(bell(page2)).to_have_attribute("aria-label", "Уведомления")
    panel.get_by_test_id("notif-filter-unread").click()
    expect(panel.get_by_test_id("notif-empty")).to_have_text("Новых уведомлений нет")
    shot(page, "bell_panel_empty")
    page.keyboard.press("Escape")
    page2.close()

    # 7. Новое уведомление: покачивание и aria-live (опрос — по событию другой вкладки)
    mock.notifications.insert(0, {"id": "nt-new", "kind": "lab.calc.done", "category": "lab", "title": "Расчёт завершён", "body": "Прочность кронштейна: запас 2,4.",
                                  "link": "/", "payload": {}, "created_at": ago(seconds=5), "read_at": None})
    page.evaluate("new BroadcastChannel('zapusk.notifications').postMessage({reason:'test'})")
    expect(page.get_by_test_id("notif-badge")).to_have_text("1")
    expect(page.locator("[data-testid=notif-bell] svg.bell-swing")).to_have_count(1)
    anim = page.evaluate("getComputedStyle(document.querySelector('[data-testid=notif-bell] svg')).animationName")
    assert anim == "bellSwing", anim
    expect(page.get_by_test_id("notif-live")).to_have_text("Новое уведомление. Непрочитанных: 1")
    expect(page.get_by_test_id("notif-live")).to_have_attribute("aria-live", "polite")
    assert not errors, errors
    ctx.close()

    ctx = new_context(browser, reduced=True)
    page = new_page(ctx, mock, errors)
    page.goto(BASE + "/")
    expect(page.get_by_test_id("notif-badge")).to_have_text("1", timeout=15000)
    mock.notifications[1]["read_at"] = None
    page.evaluate("new BroadcastChannel('zapusk.notifications').postMessage({reason:'test'})")
    expect(page.get_by_test_id("notif-badge")).to_have_text("2")
    anim = page.evaluate("getComputedStyle(document.querySelector('[data-testid=notif-bell] svg')).animationName")
    assert anim == "none", anim
    ctx.close()

    # 8. Лёгкая ручка есть
    mock = BellMock(light=True, delete_ok=False)
    ctx = new_context(browser)
    page = new_page(ctx, mock, errors)
    page.goto(BASE + "/factory")
    expect(page.get_by_test_id("notif-badge")).to_have_text("9+", timeout=15000)
    page.wait_for_timeout(500)
    assert mock.count("GET", "/notifications/unread-count") >= 1 and mock.count("GET", "/notifications") == 0, mock.calls
    # Возврат на вкладку — сразу запрос
    before = mock.count("GET", "/notifications/unread-count")
    page.evaluate("""() => {
        Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'hidden'});
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    page.wait_for_timeout(300)
    page.evaluate("""() => {
        Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'visible'});
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    page.wait_for_timeout(600)
    assert mock.count("GET", "/notifications/unread-count") > before, mock.calls

    # 9. Страница уведомлений
    page.goto(BASE + "/account/notifications")
    lst = page.get_by_test_id("notif-page-list")
    expect(lst.get_by_test_id("notif-item")).to_have_count(20, timeout=15000)
    expect(page.get_by_role("link", name="Уведомления").first).to_be_visible()
    page.get_by_test_id("notif-more").scroll_into_view_if_needed()
    expect(lst.get_by_test_id("notif-item")).to_have_count(25)
    assert any(c[1] == "/notifications" and c[2].get("cursor") == "20" for c in mock.calls), mock.calls
    expect(page.get_by_test_id("notif-more")).to_have_count(0)
    page.evaluate("document.querySelector('main').scrollTo(0, 0)")
    shot(page, "bell_page_light")
    # Категория
    page.get_by_test_id("notif-category").select_option("lab")
    expect(lst.get_by_test_id("notif-item")).to_have_count(5)
    assert any(c[2].get("category") == "lab" for c in mock.calls), mock.calls
    for cat in lst.get_by_test_id("notif-item").evaluate_all("els => els.map(e => e.dataset.category)"):
        assert cat == "lab", cat
    # Сервер без фильтра category: страницы догружаются, пока не наберётся 20 подходящих строк или лента не кончится
    mock.server_filters = False
    page.get_by_test_id("notif-category").select_option("other")
    expect(lst.get_by_test_id("notif-item")).to_have_count(1)
    expect(lst.get_by_test_id("notif-item")).to_contain_text("Сообщение №12")
    expect(page.get_by_test_id("notif-page-empty")).to_have_count(0)
    expect(page.get_by_test_id("notif-more")).to_have_count(0)
    mock.server_filters = True
    page.get_by_test_id("notif-category").select_option("")
    # Статус
    page.get_by_test_id("notif-status-read").click()
    expect(lst.get_by_test_id("notif-item")).to_have_count(13)
    page.get_by_test_id("notif-status-unread").click()
    expect(lst.get_by_test_id("notif-item")).to_have_count(12)
    # Пакетно «Прочитать»
    lst.get_by_test_id("notif-select").nth(0).check()
    lst.get_by_test_id("notif-select").nth(1).check()
    expect(page.get_by_text("Выбрано: 2")).to_be_visible()
    page.get_by_test_id("notif-batch-read").click()
    expect(lst.get_by_test_id("notif-item")).to_have_count(10)
    assert mock.count("POST", "/notifications/nt-01/read") == 1 and mock.count("POST", "/notifications/nt-02/read") == 1, mock.calls
    expect(page.get_by_test_id("notif-badge")).to_have_text("9+")
    # Пакетно «Удалить»: сервер без DELETE — понятная ошибка, ничего не пропало
    page.get_by_test_id("notif-status-all").click()
    expect(lst.get_by_test_id("notif-item").first).to_contain_text("Модель готова")
    total = lst.get_by_test_id("notif-item").count()
    assert total in (20, 25), total
    page.get_by_test_id("notif-select-all").check()
    expect(page.get_by_text(f"Выбрано: {total}")).to_be_visible()
    page.get_by_test_id("notif-select-all").uncheck()
    lst.get_by_test_id("notif-select").nth(0).check()
    page.get_by_test_id("notif-batch-delete").click()
    expect(page.get_by_test_id("notif-delete-confirm")).to_be_visible()
    shot(page, "bell_page_delete_confirm")
    page.get_by_test_id("notif-delete-yes").click()
    expect(page.get_by_test_id("notif-page-action-error")).to_have_text("Не удалось удалить уведомления. Попробуйте позже.")
    assert len(mock.notifications) == 25
    # После 405 кнопка «Удалить» скрыта до перезагрузки
    expect(page.get_by_test_id("notif-batch-delete")).to_have_count(0)
    mock.delete_ok = True
    page.reload()
    expect(lst.get_by_test_id("notif-item").first).to_contain_text("Модель готова", timeout=15000)
    lst.get_by_test_id("notif-select").nth(0).check()
    page.get_by_test_id("notif-batch-delete").click()
    page.get_by_test_id("notif-delete-yes").click()
    expect(page.get_by_test_id("notif-page-action-error")).to_have_count(0)
    assert len(mock.notifications) == 24 and mock.count("DELETE", "/notifications/nt-01") == 2, mock.calls
    expect(lst.get_by_test_id("notif-item").first).not_to_contain_text("Модель готова")
    # Клик по строке на странице — переход
    lst.get_by_test_id("notif-item").filter(has_text="Тариф продлён").click()
    expect(page).to_have_url(BASE + "/account/plan")
    # «Прочитать все» при выбранной категории — POST /read-all?category=lab, остальные категории не трогаем
    page.goto(BASE + "/account/notifications")
    expect(lst.get_by_test_id("notif-item").first).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("notif-category").locator("option[value=lab]")).to_have_text(re.compile(r"· \d+$"))
    before_unread = mock.unread()
    lab_unread = sum(1 for n in mock.notifications if not n["read_at"] and cat_of(n) == "lab")
    assert lab_unread > 0, lab_unread
    page.get_by_test_id("notif-category").select_option("lab")
    expect(lst.get_by_test_id("notif-item").first).to_have_attribute("data-category", "lab")
    page.get_by_test_id("notif-page-read-all").click()
    expect(page.get_by_test_id("notif-page-read-all")).to_be_disabled()
    assert any(c[0] == "POST" and c[1] == "/notifications/read-all" and c[2].get("category") == "lab" for c in mock.calls), mock.calls
    assert mock.unread() == before_unread - lab_unread, (mock.unread(), before_unread, lab_unread)
    # Для «Другое» серверного category нет: в запросах ленты его не шлём (иначе 422)
    page.get_by_test_id("notif-category").select_option("other")
    expect(lst.get_by_test_id("notif-item")).to_have_count(1)
    assert not any(c[2].get("category") == "other" for c in mock.calls), mock.calls
    # Для «Другое» read-all по категории нет — кнопка честно говорит, что отметит только показанные
    expect(page.get_by_test_id("notif-page-read-all")).to_have_text("Прочитать показанные")
    page.get_by_test_id("notif-category").select_option("lab")
    expect(page.get_by_test_id("notif-page-read-all")).to_have_text("Прочитать все")

    # 10. Профиль: ссылка вместо блока
    page.goto(BASE + "/profile")
    link = page.get_by_test_id("profile-notifications-link")
    expect(link).to_be_visible(timeout=15000)
    expect(link).to_contain_text("Все уведомления")
    expect(page.get_by_test_id("notif-item")).to_have_count(0)
    link.click()
    expect(page).to_have_url(BASE + "/account/notifications")
    assert not errors, errors
    ctx.close()

    # 12. Ссылки контракта T157: диалог и версия, файл, недоступный объект, строка без ссылки
    mock = BellMock(light=True)
    mock.notifications = [
        {"id": "nl-1", "kind": "lab.generation.done", "category": "lab", "severity": "success", "title": "Модель готова", "body": "Сопло Лаваля — версия 1.",
         "link": "/?conversation=c-nozzle&version=1", "payload": {}, "created_at": ago(minutes=1), "read_at": None},
        {"id": "nl-2", "kind": "lab.generation.done", "category": "lab", "severity": "success", "title": "Модель удалена", "body": "Диалог удалён.",
         "link": "/?conversation=c-gone&version=2", "payload": {}, "created_at": ago(minutes=2), "read_at": None},
        {"id": "nl-3", "kind": "platform.notice", "category": "platform", "severity": "info", "title": "Плановые работы", "body": "8 декабря.",
         "link": None, "payload": {}, "created_at": ago(minutes=3), "read_at": None},
        {"id": "nl-4", "kind": "files.processed", "category": "files", "severity": "success", "title": "Файл обработан", "body": "uf-1.pdf",
         "link": "/account/knowledge?project=p-1&file=uf-1", "payload": {}, "created_at": ago(minutes=4), "read_at": None},
        {"id": "nl-5", "kind": "files.processed", "category": "files", "severity": "success", "title": "Файл удалён", "body": "uf-9.pdf",
         "link": "/account/knowledge?project=p-1&file=uf-9", "payload": {}, "created_at": ago(minutes=5), "read_at": None},
        # lab.calc.done с severity=warning — расчёт не прошёл по прочности (payload.passes=false)
        {"id": "nl-6", "kind": "lab.calc.done", "category": "lab", "severity": "warning", "title": "Расчёт: запас ниже нормы", "body": "Кронштейн: запас 0,8.",
         "link": "/?conversation=c-bracket&version=4", "payload": {"passes": False}, "created_at": ago(minutes=6), "read_at": None},
    ]
    ctx = new_context(browser)
    page = new_page(ctx, mock, errors)
    page.goto(BASE + "/account/notifications")
    lst = page.get_by_test_id("notif-page-list")
    expect(lst.get_by_test_id("notif-item")).to_have_count(6, timeout=15000)
    warn_icon = lst.get_by_test_id("notif-item").filter(has_text="запас ниже нормы").locator("span").first
    expect(warn_icon).to_have_class(re.compile(r"\btext-warning\b"))
    # Недоступный диалог: «Объект недоступен», без перехода
    lst.get_by_test_id("notif-item").filter(has_text="Модель удалена").click()
    expect(lst.get_by_test_id("notif-unavailable")).to_have_text("Объект недоступен")
    expect(page).to_have_url(BASE + "/account/notifications")
    assert ("GET", "/conversations/c-gone", {}) in mock.calls, mock.calls
    shot(page, "bell_page_unavailable")
    # Недоступный файл
    lst.get_by_test_id("notif-item").filter(has_text="Файл удалён").click()
    expect(lst.get_by_test_id("notif-unavailable")).to_have_count(1)
    expect(lst.get_by_test_id("notif-item").filter(has_text="Файл удалён").get_by_test_id("notif-unavailable")).to_be_visible()
    expect(page).to_have_url(BASE + "/account/notifications")
    # Файл проверяем по GET /user-files/{id}, а не всем списком проекта
    assert ("GET", "/user-files/uf-9", {}) in mock.calls and not any(c[1] == "/user-files" for c in mock.calls), mock.calls
    # Строка без ссылки — не кликабельна
    static = lst.get_by_test_id("notif-item").filter(has_text="Плановые работы")
    expect(static).to_have_attribute("data-static", "yes")
    assert static.evaluate("e => e.tagName") == "DIV"
    static.click()
    page.wait_for_timeout(300)
    expect(page).to_have_url(BASE + "/account/notifications")
    assert mock.count("POST", "/notifications/nl-3/read") == 0, mock.calls
    # Доступный файл — переход в «Мои файлы» с project и file
    lst.get_by_test_id("notif-item").filter(has_text="Файл обработан").click()
    expect(page).to_have_url(re.compile(r"/account/knowledge"))
    assert mock.count("POST", "/notifications/nl-4/read") == 1, mock.calls
    # Доступный диалог — открывается в Лаборатории, параметры из адреса убраны
    page.goto(BASE + "/account/notifications")
    expect(lst.get_by_test_id("notif-item").first).to_be_visible(timeout=15000)
    lst.get_by_test_id("notif-item").filter(has_text="Модель готова").click()
    expect(page).to_have_url(BASE + "/", timeout=15000)
    page.wait_for_timeout(800)
    conv_gets = [c[1] for c in mock.calls if c[0] == "GET" and c[1].startswith("/conversations/")]
    assert conv_gets and conv_gets[-1] == "/conversations/c-nozzle", conv_gets
    assert mock.count("POST", "/notifications/nl-1/read") == 1, mock.calls
    assert not errors, errors
    ctx.close()

    # 12б. Сборка с VITE_USER_FILES_ENABLED=1: «Мои файлы» по ссылке выбирают проект и раскрывают файл; удалённый — «Объект недоступен»
    files_base = os.environ.get("SITE_E2E_URL_FILES", "").rstrip("/")
    if files_base:
        ctx = new_context(browser)
        page = new_page(ctx, mock, errors)
        page.goto(files_base + "/account/knowledge?project=p-1&file=uf-1")
        expect(page.locator("[data-file=uf-1]")).to_be_visible(timeout=15000)
        expect(page).to_have_url(files_base + "/account/knowledge")
        expect(page.locator("[data-file=uf-1] [data-open-card][aria-expanded=true]")).to_have_count(1)
        page.goto(files_base + "/account/knowledge?project=p-1&file=uf-9")
        expect(page.get_by_test_id("files-unavailable")).to_have_text("Объект недоступен", timeout=15000)
        # Файл появился после того, как список попал в кэш: страница перезапрашивает список и раскрывает файл без «Объект недоступен»
        mock.user_files["p-1"].append("uf-2")
        page.evaluate("history.pushState({}, '', '/account/knowledge?project=p-1&file=uf-2'); dispatchEvent(new PopStateEvent('popstate'))")
        expect(page.locator("[data-file=uf-2] [data-open-card][aria-expanded=true]")).to_have_count(1, timeout=15000)
        expect(page.get_by_test_id("files-unavailable")).to_have_count(0)
        assert not errors, errors
        ctx.close()

    # 11. Тёмная тема, en, zh, телефон
    mock = BellMock(light=True)
    ctx = new_context(browser, dark=True)
    page = new_page(ctx, mock, errors)
    page.goto(BASE + "/")
    expect(page.get_by_test_id("notif-badge")).to_have_text("9+", timeout=15000)
    shot(page, "bell_header_dark", clip=header_clip(page))
    bell(page).click()
    expect(page.get_by_test_id("notif-item").first).to_be_visible()
    shot(page, "bell_panel_dark")
    page.goto(BASE + "/account/notifications")
    expect(page.get_by_test_id("notif-page-list")).to_be_visible(timeout=15000)
    shot(page, "bell_page_dark")
    ctx.close()

    ctx = new_context(browser, lang="en")
    page = new_page(ctx, mock, errors)
    page.goto(BASE + "/")
    expect(bell(page)).to_have_attribute("aria-label", "Notifications: 12 unread", timeout=15000)
    bell(page).click()
    panel = page.get_by_test_id("notif-panel")
    expect(panel).to_contain_text("Mark all as read")
    expect(panel).to_contain_text("All notifications")
    expect(panel.get_by_test_id("notif-filter-unread")).to_have_text("Unread")
    expect(panel.get_by_test_id("notif-item").first.locator("time")).to_have_text(re.compile("min"))
    shot(page, "bell_panel_en")
    page.goto(BASE + "/account/notifications")
    expect(page.get_by_test_id("notif-page-list")).to_be_visible(timeout=15000)
    assert ("/notifications", "en") in [(c[1], c[2].get("lang")) for c in mock.calls]
    body = page.locator("main").inner_text()
    assert not re.search(r"(Категория|Прочитать|Выбрать|Показать|Удалить)", body), body[:400]
    shot(page, "bell_page_en")
    ctx.close()

    ctx = new_context(browser, lang="zh")
    page = new_page(ctx, mock, errors)
    page.goto(BASE + "/")
    expect(bell(page)).to_have_attribute("aria-label", "通知：12 条未读", timeout=15000)
    bell(page).click()
    expect(page.get_by_test_id("notif-panel")).to_contain_text("全部通知")
    shot(page, "bell_panel_zh")
    ctx.close()

    ctx = new_context(browser, width=390, height=844)
    page = new_page(ctx, mock, errors)
    page.goto(BASE + "/")
    expect(page.get_by_test_id("notif-badge")).to_have_text("9+", timeout=15000)
    no_overflow(page)
    shot(page, "bell_phone_header", clip=header_clip(page))
    bell(page).click()
    panel = page.get_by_test_id("notif-panel")
    expect(panel).to_be_visible()
    page.wait_for_timeout(400)
    box = panel.bounding_box()
    assert box["x"] == 0 and box["y"] == 0 and box["width"] == 390 and box["height"] == 844, box
    shot(page, "bell_phone_panel")
    page.get_by_test_id("notif-close").click()
    expect(panel).to_have_count(0)
    assert page.evaluate("document.activeElement?.dataset.testid") == "notif-bell"
    page.goto(BASE + "/account/notifications")
    expect(page.get_by_test_id("notif-page-list")).to_be_visible(timeout=15000)
    no_overflow(page)
    shot(page, "bell_phone_page")
    ctx.close()

    assert not errors, errors
    browser.close()
print("OK")
