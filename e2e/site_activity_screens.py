"""Кабинет, «История активности» (T54): показатели, лента, фильтр, переходы, частичная ошибка, пустое состояние, гость — на мок-API.

    npm run build
    npx vite preview --port 4173 &
    python3 e2e/site_activity_screens.py [OUT_DIR]

    SITE_E2E_URL can override the local preview URL.
"""
import json
import os
import re
import sys
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import NOW, USER, SiteMock, ago, iso  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL", "http://localhost:4173").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/t54_shots")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
DEMO_USER = {**USER, "name": "Демо-профиль", "email": "demo@example.test"}


def idea(n, title, status="submitted", hours=48, **kw):
    d = {"id": f"idea-{n}", "number": n, "title": title, "description": "", "section": "lab", "type": "feature", "status": status,
         "contact_allowed": True, "reply": None, "reply_at": None, "planned_stage": None, "done_link": None, "merged_into_number": None,
         "has_attachment": False, "submitted_by_agent": False, "lang": "ru", "created_at": iso(NOW - timedelta(hours=hours)), "updated_at": iso(NOW)}
    d.update(kw)
    return d


IDEAS = [
    idea(41, "Расчёт теплового потока в сопле по сечениям", "planned", hours=30, reply="Спасибо! Сделаем выгрузку по сечениям.", reply_at=ago(hours=1)),
    idea(38, "Сравнение двух версий модели", "done", hours=40 * 24, submitted_by_agent=True, agent_name="Агент-конструктор"),
]

PURCHASES = [
    {"id": "pr-1", "listing_id": "mp-pump", "listing_title": "Крыльчатка центробежного насоса", "license": "personal", "units": 2, "comment": None,
     "status": "new", "created_at": ago(minutes=30), "updated_at": None},
]

ORGS = [
    {"id": "org-1", "short_name": "ООО «Литейный цех»", "legal_name": "Общество с ограниченной ответственностью «Литейный цех»", "status": "submitted",
     "my_role": "owner", "created_at": ago(days=3), "updated_at": ago(days=2), "submitted_at": ago(days=2), "verified_at": None,
     "suspended_at": None, "exit_requested_at": None},
]


class ActivityMock(SiteMock):
    """SiteMock + ручки, из которых собирается история: версии CAD, запросы на покупку, заявки фабриканта."""

    def __init__(self, *a, purchases=None, orgs=None, fail=(), convs=True, **kw):
        super().__init__(os.devnull, *a, **kw)
        self.purchases = PURCHASES if purchases is None else purchases
        self.orgs = ORGS if orgs is None else orgs
        self.fail = set(fail)
        self.with_convs = convs
        self.calls = []

    def convs(self):
        return super().convs() if self.with_convs else []

    def cad_items(self, cid):
        conv = next((c for c in self.convs() if c["id"] == cid), None)
        if not conv:
            return []
        i = [c["id"] for c in self.convs()].index(cid)
        return [{"id": f"{cid}-v{v}", "conversation_id": cid, "message_id": None, "version": v, "params": {}, "files": {},
                 "created_at": ago(hours=2 + i * 7 + (conv["current_version"] - v) * 5)} for v in range(1, conv["current_version"] + 1)]

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        self.calls.append(path)
        for key in self.fail:
            if path.startswith(key):
                return self.err(route, 500, "internal_error")
        m = re.fullmatch(r"/conversations/([^/]+)/cad", path)
        if m and req.method == "GET":
            return self.ok(route, {"items": self.cad_items(m.group(1)), "current_version": None})
        if path == "/modelplace/purchase-requests":
            return self.ok(route, {"items": self.purchases}) if authed else self.err(route, 401, "auth_required")
        if path == "/factory/my/orgs":
            return self.ok(route, {"items": [{k: o[k] for k in ("id", "short_name", "legal_name", "status", "my_role")} for o in self.orgs]}) if authed else self.err(route, 401, "auth_required")
        m = re.fullmatch(r"/factory/orgs/([^/]+)", path)
        if m:
            o = next((x for x in self.orgs if x["id"] == m.group(1)), None)
            return self.ok(route, o) if o else self.err(route, 404, "org_not_found")
        if path == "/notifications":
            return self.ok(route, {"items": [], "unread": 0})
        return super().handle(route)


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p, span, h1, h2, h3, a, button, label, li')].filter(e => {
        const s = getComputedStyle(e);
        if (!e.offsetParent || !e.textContent.trim() || e.closest('[aria-hidden=true], .sr-only')) return false;
        const clip = s.overflow !== 'visible' || s.textOverflow === 'ellipsis';
        return clip && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && e.clientWidth > 0;
      }).map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, f"обрезанный текст: {bad}"
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"


def shot(page, name, full=True, max_h=4200):
    page.wait_for_timeout(500)
    size = page.viewport_size
    if full:
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 48, size["height"]), max_h)})
        page.wait_for_timeout(600)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def new_page(browser, mock, width=1440, height=900, dark=False, lang="ru", authenticated=True):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block")
    ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
    if authenticated:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(DEMO_USER, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    if authenticated:
        page.route("https://zapusk.io/api/users/me", lambda route: mock.ok(route, DEMO_USER))
    return page, errors


def events(page):
    return page.get_by_test_id("activity-event")


def open_activity(page):
    page.goto(BASE + "/account/activity")
    expect(page.get_by_test_id("stat-objects")).to_be_visible(timeout=15000)


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Полная история, светлая тема 1440×900: показатели, порядок по убыванию даты, источники
    mock = ActivityMock(ideas=IDEAS)
    page, errors = new_page(browser, mock)
    open_activity(page)
    expect(page.get_by_test_id("stat-objects")).to_contain_text("7")
    expect(page.get_by_test_id("stat-objects")).to_contain_text("с моделью: 7")
    expect(page.get_by_test_id("stat-listings")).to_contain_text("5")
    expect(page.get_by_test_id("stat-purchases")).to_contain_text("1")
    expect(page.get_by_test_id("stat-ideas")).to_contain_text("2")
    expect(page.get_by_test_id("stat-factory")).to_contain_text("1")
    expect(events(page).first).to_be_visible(timeout=15000)
    times = page.eval_on_selector_all("[data-testid=activity-event] time", "els => els.map(e => Date.parse(e.dateTime))")
    assert times == sorted(times, reverse=True), "лента не по убыванию даты"
    kinds = set(page.eval_on_selector_all("[data-testid=activity-event]", "els => els.map(e => e.dataset.kind)"))
    assert kinds == {"objects", "listings", "purchases", "ideas", "factory"}, kinds
    # Первым идёт самое свежее событие — запрос на покупку 30 минут назад
    expect(events(page).first).to_contain_text("Отправлен запрос на покупку")
    expect(events(page).first).to_contain_text("Крыльчатка центробежного насоса")
    # Версии CAD запрошены для объектов с моделью
    assert any(c.endswith("/cad") for c in mock.calls), mock.calls
    expect(page.get_by_test_id("activity-partial")).to_have_count(0)
    shot(page, "t54_01_light_1440", full=False)
    shot(page, "t54_01b_light_1440_full")

    # Фильтр по типу: только идеи, затем переход к «Моим идеям»
    page.get_by_role("button", name=re.compile(r"^Идеи")).click()
    expect(events(page)).to_have_count(3)  # 2 идеи + 1 ответ платформы
    assert set(page.eval_on_selector_all("[data-testid=activity-event]", "els => els.map(e => e.dataset.kind)")) == {"ideas"}
    expect(events(page).first).to_contain_text("Ответ платформы на идею")
    shot(page, "t54_02_filter_ideas", full=False)
    events(page).first.click()
    expect(page).to_have_url(BASE + "/account/ideas")
    page.go_back()

    # Объект ведёт в Лабораторию
    expect(page.get_by_test_id("stat-objects")).to_be_visible()
    page.get_by_role("button", name=re.compile(r"^Объекты и модели")).click()
    events(page).first.click()
    # T189: открытый объект держит свой адрес /?conversation=<id>
    expect(page).to_have_url(re.compile(re.escape(BASE) + r"/lab\?conversation=[^&]+$"))
    assert not errors, errors

    # 2. Тёмная тема 1440×900
    page, errors = new_page(browser, ActivityMock(ideas=IDEAS), dark=True)
    open_activity(page)
    expect(events(page).first).to_be_visible(timeout=15000)
    assert page.evaluate("document.documentElement.classList.contains('dark') || document.documentElement.dataset.theme === 'dark'"), "тёмная тема не включилась"
    shot(page, "t54_03_dark_1440", full=False)
    assert not errors, errors

    # 3. Мобильная ширина 390
    page, errors = new_page(browser, ActivityMock(ideas=IDEAS), width=390, height=844)
    open_activity(page)
    expect(events(page).first).to_be_visible(timeout=15000)
    shot(page, "t54_04_mobile_390", full=False)
    shot(page, "t54_04b_mobile_390_full")
    assert not errors, errors

    # 4. Одна ручка упала: идеи — 500; остальные источники показаны, на показателе «—»
    page, errors = new_page(browser, ActivityMock(ideas=IDEAS, fail=("/ideas",)))
    open_activity(page)
    expect(page.get_by_test_id("activity-partial")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("activity-partial")).to_contain_text("Не удалось получить: Идеи")
    expect(page.get_by_test_id("stat-ideas")).to_contain_text("—")
    expect(events(page).first).to_be_visible(timeout=15000)
    assert "ideas" not in set(page.eval_on_selector_all("[data-testid=activity-event]", "els => els.map(e => e.dataset.kind)"))
    shot(page, "t54_05_partial_error", full=False)
    assert not errors, errors

    # 5. Пустая история
    page, errors = new_page(browser, ActivityMock(ideas=[], listings=[], purchases=[], orgs=[], convs=False))
    open_activity(page)
    expect(page.get_by_test_id("activity-empty")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("activity-empty")).to_contain_text("Событий пока нет")
    expect(page.get_by_test_id("stat-objects")).to_contain_text("0")
    shot(page, "t54_06_empty", full=False)
    assert not errors, errors

    # 6. Гость: «Войти»/«Зарегистрироваться», личные ручки не запрашиваются
    mock = ActivityMock(ideas=IDEAS)
    page, errors = new_page(browser, mock, authenticated=False)
    page.goto(BASE + "/account/activity")
    guest = page.get_by_test_id("activity-guest")
    expect(guest).to_be_visible(timeout=15000)
    expect(guest.get_by_role("button", name="Войти")).to_be_visible()
    expect(guest.get_by_role("button", name="Зарегистрироваться")).to_be_visible()
    expect(page.get_by_test_id("stat-objects")).to_have_count(0)
    page.wait_for_timeout(800)
    private = [c for c in mock.calls if c.startswith(("/modelplace/purchase-requests", "/factory/", "/listings")) or c.endswith("/cad")]
    assert not private, private
    shot(page, "t54_07_guest", full=False)
    guest.get_by_role("button", name="Войти").click()
    expect(page.get_by_role("dialog")).to_be_visible()
    assert not errors, errors

    # 7. Перевод: английский и китайский
    for lang, title, stat in (("en", "Activity history", "Objects"), ("zh", None, "对象")):
        page, errors = new_page(browser, ActivityMock(ideas=IDEAS), lang=lang)
        open_activity(page)
        expect(page.get_by_test_id("stat-objects")).to_contain_text(stat)
        expect(events(page).first).to_be_visible(timeout=15000)
        body = page.locator("main").inner_text()
        assert not re.search(r"Создан объект|Отправлен запрос|Предложена идея|Объекты и модели", body), f"непереведённые строки ({lang})"
        shot(page, f"t54_08_{lang}", full=False)
        assert not errors, errors

    browser.close()
    print("OK: activity history")
