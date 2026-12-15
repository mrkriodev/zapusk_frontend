"""P5 «Внешняя ссылка» (ТЗ 9.6.10) на моках по контракту P1 §P5 (zapusk feature/p5-links, baff25d).

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 &
    SITE_E2E_URL=http://localhost:4173 SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_project_links.py [OUT_DIR]

Сценарии:
1. Сборка без флага: /p/{token} — «Страница не найдена», запросов к /public/projects нет.
2. Вкладка «Ссылки» есть у owner и architect, нет у engineer, viewer, auditor (и по ?tab=links), запросов к /links у них нет.
3. Owner: список (действует / истекла / отозвана, счётчик открытий), создание — подпись, срок 90 дней, объекты только
   после галочки экспортной проверки (кнопка неактивна), POST с export_check_confirmed: true; полный адрес один раз
   с «Скопировать ссылку» (буфер обмена), после «Готово» и перезагрузки адреса нигде нет; PATCH show_tasks; включение
   объектов у созданной ссылки — с подтверждением; отзыв с подтверждением (DELETE); 409 links_limit — понятный текст.
4. Architect: «Объекты с 3D-превью» выключен и недоступен, POST без show_objects и без подтверждения; объекты в
   существующей ссылке не включить; отозвать можно.
5. Архив: создать и менять нельзя, отозвать можно.
6. Журнал: link.created, link.objects_enabled, link.revoked человеческим текстом.
7. Страница /p/{token} без входа: noindex, без canonical, referrer=no-referrer; владелец только @id, без участников,
   почты и описаний задач; этапы, задачи, прогресс; объекты — миниатюры по публичной preview-mesh без Authorization,
   3D по кнопке; show_tasks = false — без задач; show_objects = false — без объектов и без запросов к превью.
8. Ошибки: 404 link_not_found, 410 link_expired, 410 link_revoked, 429 rate_limited — обратный отсчёт и «Обновить».
9. ru / en / zh, светлая и тёмная, 1440 и 390 — без обрезанного текста и горизонтальной прокрутки.
"""
import copy
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import ago  # noqa: E402
import site_projects as sp  # noqa: E402

BASE = sp.BASE
BASE_ON = sp.BASE_ON
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/project_links")
OUT.mkdir(parents=True, exist_ok=True)
sp.OUT = OUT
STL_BYTES = Path(sp.STL).read_bytes()
U = sp.U
TOKEN = "Zk3pQx9_Lm2Vb7Ty4Rc8Nd1Hs6Wf0Ga5Ej"
FULL_URL = f"https://zapusk.io/p/{TOKEN}"


def link(i, title, status, days_left, views, show_tasks=True, show_objects=False, by="me"):
    return {"id": f"l-{i}", "token_prefix": f"Ab{i}cD{i}", "url": None, "title": title, "show_tasks": show_tasks, "show_objects": show_objects,
            "expires_at": ago(days=-days_left), "status": status, "views_count": views, "last_viewed_at": ago(hours=3) if views else None,
            "created_by": U[by], "created_at": ago(days=12 + i), "revoked_at": ago(days=2) if status == "revoked" else None,
            "revoked_by": U[by] if status == "revoked" else None}


PUBLIC = {
    "title": "Двигатель РД-1 для студенческой ракеты",
    "description": "Камера сгорания, сопло и форсуночная головка для двигателя тягой 2 кН. Цель — огневые испытания в марте.",
    "starts_on": "2026-11-02", "ends_on": "2027-03-31", "status": "active", "owner": {"handle": "asmirnov"},
    "progress": {"total": 7, "done": 3, "overdue": 1},
    "milestones": [
        {"title": "Эскизный проект", "due_on": "2026-11-30", "status": "done", "tasks_total": 3, "tasks_done": 3, "overdue": False},
        {"title": "Рабочая документация", "due_on": "2026-12-08", "status": "open", "tasks_total": 2, "tasks_done": 0, "overdue": True},
        {"title": "Огневые испытания", "due_on": "2027-03-15", "status": "open", "tasks_total": 2, "tasks_done": 0, "overdue": False},
    ],
    "tasks": [
        {"number": 1, "title": "Расчёт камеры сгорания", "status": "done", "due_at": "2026-11-20T15:00:00Z", "overdue": False, "milestone_title": "Эскизный проект"},
        {"number": 2, "title": "Профиль сопла Лаваля", "status": "done", "due_at": "2026-11-25T15:00:00Z", "overdue": False, "milestone_title": "Эскизный проект"},
        {"number": 3, "title": "Форсуночная головка, 19 форсунок", "status": "done", "due_at": None, "overdue": False, "milestone_title": "Эскизный проект"},
        {"number": 4, "title": "Чертёж рубашки охлаждения", "status": "in_progress", "due_at": "2026-12-05T15:00:00Z", "overdue": True, "milestone_title": "Рабочая документация"},
        {"number": 5, "title": "Проверка печати SLM на образцах", "status": "review", "due_at": "2026-12-20T15:00:00Z", "overdue": False, "milestone_title": "Рабочая документация"},
        {"number": 6, "title": "Сборка стенда", "status": "new", "due_at": None, "overdue": False, "milestone_title": "Огневые испытания"},
        {"number": 7, "title": "Протокол огневых испытаний", "status": "new", "due_at": "2027-03-15T12:00:00Z", "overdue": False, "milestone_title": None},
    ],
    "objects": [
        {"object_id": "c-chamber", "title": "Камера сгорания ЖРД 2 кН", "version": 4, "preview": {"main": True, "tna": False}},
        {"object_id": "c-head", "title": "Форсуночная головка, 19 форсунок", "version": 2, "preview": {"main": True, "tna": False}},
        {"object_id": "c-old", "title": None, "version": None, "preview": {"main": False, "tna": False}},
    ],
    "link_expires_at": ago(days=-28),
}


class LinksMock(sp.ProjectsMock):
    def __init__(self, my_role="owner", archived=False):
        super().__init__(my_role)
        if archived:
            self.projects["p-rd1"]["status"] = "archived"
        by = "me" if my_role == "owner" else "kp"
        self.links = {"p-rd1": [
            link(1, "для заказчика", "active", 20, 14, show_objects=True, by=by),
            link(2, None, "active", 5, 0, show_tasks=False, by=by),
            link(3, "партнёр по SLM", "expired", -3, 4, by=by),
            link(4, "конференция", "revoked", 40, 31, by=by),
        ]}
        self.public = {TOKEN: copy.deepcopy(PUBLIC),
                       "tok-notasks": {**copy.deepcopy(PUBLIC), "milestones": None, "tasks": None},
                       "tok-noobj": {**copy.deepcopy(PUBLIC), "objects": None}}
        self.limit = False
        self.busy = 0  # сколько ответов 429 отдать подряд
        self.public_reqs = []

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        body = json.loads(req.post_data) if req.post_data else {}
        m = re.fullmatch(r"/public/projects/([^/]+)(/objects/([^/]+)/preview-mesh)?", path)
        if m:
            self.public_reqs.append((path, url.query, req.headers.get("authorization")))
            tok = m.group(1)
            if self.busy:
                self.busy -= 1
                return route.fulfill(status=429, content_type="application/json", headers={"Retry-After": "3"},
                                     body=json.dumps({"detail": {"code": "rate_limited", "message": "Слишком много запросов", "retry_after_s": 3}}))
            if tok == "tok-expired":
                return self.err(route, 410, "link_expired")
            if tok == "tok-revoked":
                return self.err(route, 410, "link_revoked")
            if tok not in self.public:
                return self.err(route, 404, "link_not_found")
            data = self.public[tok]
            if m.group(2):
                if not data["objects"] or not any(o["object_id"] == m.group(3) for o in data["objects"]):
                    return self.err(route, 404, "object_not_found")
                return route.fulfill(status=200, content_type="model/stl", body=STL_BYTES)
            return route.fulfill(status=200, content_type="application/json", headers={"Cache-Control": "no-store", "X-Robots-Tag": "noindex"},
                                 body=json.dumps(data, ensure_ascii=False))
        m = re.fullmatch(r"/projects/([^/]+)/links(?:/([^/]+))?", path)
        if m and m.group(1) in self.projects:
            self.reqs.append((req.method, path, body or None))
            pid, lid = m.group(1), m.group(2)
            role = self.my(pid)
            if not role:
                return self.err(route, 404, "project_not_found")
            if role not in sp.MANAGE:
                return self.forbid(route, "links_manage")
            items = self.links.setdefault(pid, [])
            archived = self.projects[pid]["status"] == "archived"
            if req.method == "GET":
                return self.ok(route, {"items": items})
            if req.method == "POST":
                if archived:
                    return self.err(route, 409, "project_archived")
                if self.limit:
                    return self.err(route, 409, "links_limit")
                if body.get("show_objects") and role != "owner":
                    return self.forbid(route, "links_objects")
                if body.get("show_objects") and body.get("export_check_confirmed") is not True:
                    return self.err(route, 422, "export_check_required")
                new = {**link(len(items) + 1, body.get("title"), "active", body.get("expires_in_days", 30), 0,
                              body.get("show_tasks", True), body.get("show_objects", False)), "created_at": ago(seconds=1)}
                items.insert(0, new)
                self.log_audit(pid, "link.created", {"token_prefix": new["token_prefix"], "title": new["title"], "expires_at": new["expires_at"],
                                                     "show_tasks": new["show_tasks"], "show_objects": new["show_objects"]}, "link", new["id"])
                if new["show_objects"]:
                    self.log_audit(pid, "link.objects_enabled", {"token_prefix": new["token_prefix"]}, "link", new["id"])
                return self.ok(route, {**new, "url": FULL_URL}, status=201)
            target = next((x for x in items if x["id"] == lid), None)
            if not target:
                return self.err(route, 404, "link_not_found")
            if req.method == "PATCH":
                if archived:
                    return self.err(route, 409, "project_archived")
                if body.get("show_objects") and not target["show_objects"]:
                    if role != "owner":
                        return self.forbid(route, "links_objects")
                    if body.get("export_check_confirmed") is not True:
                        return self.err(route, 422, "export_check_required")
                    self.log_audit(pid, "link.objects_enabled", {"token_prefix": target["token_prefix"]}, "link", lid)
                target.update({k: v for k, v in body.items() if k in ("title", "show_tasks", "show_objects")})
                return self.ok(route, target)
            if req.method == "DELETE":
                target.update(status="revoked", revoked_at=ago(seconds=1), revoked_by=U["me"])
                self.log_audit(pid, "link.revoked", {"token_prefix": target["token_prefix"], "title": target["title"]}, "link", lid)
                return self.ok(route, None)
        return super().handle(route)


def anon_page(browser, mock, width=1440, height=900, dark=False, lang="ru"):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block",
                              device_scale_factor=2 if width < 500 else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    mock.install(page)
    return page, errors


def link_reqs(mock, method=None):
    return [r for r in mock.reqs if "/links" in r[1] and (method is None or r[0] == method)]


def check_flag_off(browser):
    mock = LinksMock()
    page, _ = anon_page(browser, mock)
    page.goto(BASE + f"/p/{TOKEN}")
    expect(page.get_by_text("Страница не найдена").first).to_be_visible(timeout=15000)
    assert not mock.public_reqs, mock.public_reqs
    page.context.close()
    print("OK 1: без флага /p/{token} — 404, запросов нет")


def check_roles(browser):
    for role in ("engineer", "viewer", "auditor"):
        mock = LinksMock(role)
        page, errors = sp.new_page(browser, mock)
        sp.open_project(page)
        expect(page.locator("[data-tab=links]")).to_have_count(0)
        page.goto(BASE_ON + "/projects/p-rd1?tab=links")
        expect(page.get_by_test_id("project-object")).to_have_count(2)
        assert not link_reqs(mock), link_reqs(mock)
        assert not errors, errors
        page.context.close()
    print("OK 2: engineer, viewer, auditor — вкладки «Ссылки» нет, запросов нет")


def check_owner(browser):
    mock = LinksMock("owner")
    page, errors = sp.new_page(browser, mock)
    page.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE_ON)
    sp.open_project(page, tab="links")
    rows = page.get_by_test_id("project-links").locator("li[data-link]")
    expect(rows).to_have_count(4)
    expect(rows.nth(0)).to_contain_text("для заказчика")
    expect(rows.nth(0)).to_contain_text("Открытий: 14")
    expect(rows.nth(0).locator("[data-link-status]")).to_have_text("Действует")
    expect(rows.nth(1)).to_contain_text("Без подписи")
    expect(rows.nth(2).locator("[data-link-status]")).to_have_text("Срок истёк")
    expect(rows.nth(3).locator("[data-link-status]")).to_have_text("Отозвана")
    expect(rows.nth(2).locator("[data-action=revoke-link]")).to_have_count(0)
    expect(rows.nth(2).locator("[role=switch]")).to_have_count(0)
    assert "zapusk.io/p/" in rows.nth(0).inner_text() and TOKEN not in page.content()
    sp.shot(page, "links-owner-list-ru-1440-light")

    # Создание: объекты — только после галочки экспортной проверки
    page.locator("[data-action=new-link]").click()
    form = page.get_by_test_id("link-create")
    form.locator("#pl-title").fill("для заказчика — НИИ")
    form.locator("#pl-days").select_option("90")
    expect(form.locator("[data-switch=show_tasks] input")).to_be_checked()
    # Что увидит получатель: название и описание — всегда, этапы и задачи — по show_tasks
    visible = form.get_by_test_id("link-visible")
    expect(visible).to_have_text("По ссылке будут видны название и описание проекта, этапы и задачи без описаний.")
    form.locator("[data-switch=show_tasks]").click()
    expect(visible).to_have_text("По ссылке будут видны название и описание проекта.")
    form.locator("[data-switch=show_tasks]").click()
    expect(visible).to_contain_text("этапы и задачи")
    obj = form.locator("[data-switch=show_objects] input")
    expect(obj).not_to_be_checked()
    expect(obj).to_be_enabled()
    expect(page.get_by_test_id("export-check")).to_have_count(0)
    form.locator("[data-switch=show_objects]").click()
    check = page.get_by_test_id("export-check")
    expect(check).to_contain_text("проверил(а) объекты на экспортный контроль")
    submit = form.get_by_role("button", name="Создать ссылку")
    expect(submit).to_be_disabled()
    sp.shot(page, "links-owner-create-ru-1440-light")
    check.locator("input[type=checkbox]").check()
    expect(submit).to_be_enabled()
    submit.click()
    created = page.get_by_test_id("link-created")
    expect(created).to_be_visible()
    expect(created.locator("input")).to_have_value(FULL_URL)
    post = link_reqs(mock, "POST")[-1][2]
    assert post == {"title": "для заказчика — НИИ", "expires_in_days": 90, "show_tasks": True, "show_objects": True, "export_check_confirmed": True}, post
    created.locator("[data-action=copy-link]").click()
    expect(created.locator("[data-action=copy-link]")).to_contain_text("Скопировано")
    assert page.evaluate("navigator.clipboard.readText()") == FULL_URL
    sp.shot(page, "links-owner-created-ru-1440-light")
    created.get_by_role("button", name="Готово").click()
    expect(page.get_by_test_id("link-created")).to_have_count(0)
    expect(rows).to_have_count(5)
    assert TOKEN not in page.content()
    page.reload()
    expect(rows).to_have_count(5)
    assert TOKEN not in page.content(), "полный адрес виден после перезагрузки"

    # PATCH show_tasks у второй ссылки
    second = page.locator("li[data-link=l-2]")
    second.locator("[data-switch=show_tasks]").click()
    expect(second.locator("[data-switch=show_tasks] input")).to_be_checked()
    assert link_reqs(mock, "PATCH")[-1][2] == {"show_tasks": True}, link_reqs(mock, "PATCH")
    # Включить объекты у существующей ссылки — только после подтверждения
    second.locator("[data-switch=show_objects]").click()
    enable = second.locator("[data-action=enable-objects]")
    expect(enable).to_be_disabled()
    n_patch = len(link_reqs(mock, "PATCH"))
    assert n_patch == 1
    second.get_by_test_id("export-check").locator("input").check()
    enable.click()
    expect(second.get_by_test_id("export-check")).to_have_count(0)
    expect(second.locator("[data-switch=show_objects] input")).to_be_checked()
    assert link_reqs(mock, "PATCH")[-1][2] == {"show_objects": True, "export_check_confirmed": True}, link_reqs(mock, "PATCH")
    # Выключить объекты — без подтверждения
    second.locator("[data-switch=show_objects]").click()
    expect(second.locator("[data-switch=show_objects] input")).not_to_be_checked()
    assert link_reqs(mock, "PATCH")[-1][2] == {"show_objects": False}

    # Отзыв
    first = page.locator("li[data-link=l-1]")
    first.locator("[data-action=revoke-link]").click()
    confirm = first.get_by_test_id("revoke-confirm")
    expect(confirm).to_contain_text("Доступ по ней пропадёт сразу")
    confirm.get_by_role("button", name="Отозвать").click()
    expect(first.locator("[data-link-status]")).to_have_text("Отозвана")
    assert link_reqs(mock, "DELETE")[-1][1] == "/projects/p-rd1/links/l-1"
    expect(first.locator("[role=switch]")).to_have_count(0)

    # 409 links_limit
    mock.limit = True
    page.locator("[data-action=new-link]").click()
    page.get_by_test_id("link-create").get_by_role("button", name="Создать ссылку").click()
    expect(page.get_by_test_id("link-create").get_by_role("alert")).to_have_text("Активных ссылок уже 20 — отзовите ненужные.")

    # Журнал
    page.locator("[data-tab=journal]").click()
    journal = page.get_by_test_id("project-journal")
    expect(journal.locator("li[data-action='link.created']")).to_contain_text("создал(а) внешнюю ссылку «для заказчика — НИИ»")
    expect(journal.locator("li[data-action='link.objects_enabled']").first).to_contain_text("подтвердив экспортный контроль")
    expect(journal.locator("li[data-action='link.revoked']")).to_contain_text("отозвал(а) внешнюю ссылку «для заказчика»")
    assert not errors, errors
    page.context.close()
    print("OK 3, 6: владелец — список, создание с проверкой экспорта, адрес один раз, PATCH, отзыв, links_limit, журнал")


def check_architect(browser):
    mock = LinksMock("architect")
    page, errors = sp.new_page(browser, mock)
    sp.open_project(page, tab="links")
    expect(page.get_by_test_id("project-links").locator("li[data-link]")).to_have_count(4)
    second = page.locator("li[data-link=l-2]")
    expect(second.locator("[data-switch=show_objects] input")).to_be_disabled()
    expect(second).to_contain_text("Включить объекты может только владелец проекта.")
    # у первой объекты уже включены владельцем — архитектор может их выключить
    expect(page.locator("li[data-link=l-1] [data-switch=show_objects] input")).to_be_enabled()
    page.locator("[data-action=new-link]").click()
    form = page.get_by_test_id("link-create")
    expect(form.locator("[data-switch=show_objects] input")).to_be_disabled()
    expect(form).to_contain_text("Включить объекты может только владелец проекта.")
    form.get_by_role("button", name="Создать ссылку").click()
    expect(page.get_by_test_id("link-created")).to_be_visible()
    post = link_reqs(mock, "POST")[-1][2]
    assert post == {"title": None, "expires_in_days": 30, "show_tasks": True, "show_objects": False}, post
    assert not errors, errors
    page.context.close()
    print("OK 4: архитектор — объекты не включить, POST без show_objects")


def check_archived(browser):
    mock = LinksMock("owner", archived=True)
    page, errors = sp.new_page(browser, mock)
    sp.open_project(page, tab="links")
    expect(page.get_by_text("Проект в архиве: ссылки работают, новые создать нельзя. Отозвать ссылку можно.")).to_be_visible()
    expect(page.locator("[data-action=new-link]")).to_have_count(0)
    first = page.locator("li[data-link=l-1]")
    expect(first.locator("[data-switch=show_tasks] input")).to_be_disabled()
    first.locator("[data-action=revoke-link]").click()
    first.get_by_test_id("revoke-confirm").get_by_role("button", name="Отозвать").click()
    expect(first.locator("[data-link-status]")).to_have_text("Отозвана")
    assert not errors, errors
    page.context.close()
    print("OK 5: архив — без создания и правки, отзыв работает")


def check_public(browser):
    mock = LinksMock()
    page, errors = anon_page(browser, mock)
    page.goto(BASE_ON + f"/p/{TOKEN}")
    header = page.get_by_test_id("public-header")
    expect(header).to_contain_text("Двигатель РД-1 для студенческой ракеты", timeout=15000)
    expect(page.get_by_test_id("public-owner")).to_have_text("@asmirnov")
    expect(page.get_by_test_id("public-readonly")).to_contain_text("Только просмотр")
    expect(page.get_by_test_id("public-progress")).to_contain_text("Готово 3 из 7")
    expect(page.get_by_test_id("public-progress")).to_contain_text("просрочено: 1")
    expect(page.get_by_test_id("public-milestones").locator("li")).to_have_count(3)
    tasks = page.get_by_test_id("public-tasks").locator("li")
    expect(tasks).to_have_count(7)
    expect(page.locator("li[data-task='4']")).to_contain_text("В работе")
    expect(page.locator("li[data-task='4']")).to_contain_text("просрочена")
    objects = page.get_by_test_id("public-objects").locator("li")
    expect(objects).to_have_count(3)
    expect(page.locator("li[data-object=c-chamber] img")).to_be_visible(timeout=15000)
    expect(page.locator("li[data-object=c-head] img")).to_be_visible(timeout=15000)
    expect(page.locator("li[data-object=c-old]")).to_contain_text("Превью недоступно")
    expect(page.locator("li[data-object=c-old] [data-action=open-3d]")).to_have_count(0)
    # SEO и приватность
    assert page.evaluate("document.querySelector('meta[name=robots]')?.content") == "noindex"
    assert page.evaluate("document.querySelector('link[rel=canonical]')?.getAttribute('href') ?? null") is None
    assert page.evaluate("document.querySelector('meta[name=referrer]')?.content") == "no-referrer"
    assert page.evaluate("document.querySelectorAll('meta[name=referrer]').length") == 1, "meta referrer задвоен"
    text = page.locator("main").inner_text()
    for leak in ("@kpetrova", "@dvolkov", "Участники", "Журнал", "@mai.ru", "Скачать STL"):
        assert leak not in text, f"на публичной странице лишнее: {leak}"
    meshes = [r for r in mock.public_reqs if r[0].endswith("/preview-mesh")]
    assert {r[0] for r in meshes} == {f"/public/projects/{TOKEN}/objects/c-chamber/preview-mesh", f"/public/projects/{TOKEN}/objects/c-head/preview-mesh"}, meshes
    assert all(r[1] == "part=main" and r[2] is None for r in meshes), meshes
    assert not any("/conversations/" in r[1] or r[1].startswith("/projects") for r in mock.reqs), mock.reqs
    sp.shot(page, "public-ru-1440-light")
    page.locator("li[data-object=c-chamber] [data-action=open-3d]").click()
    viewer = page.get_by_test_id("public-viewer")
    expect(viewer).to_contain_text("Камера сгорания ЖРД 2 кН")
    expect(viewer.get_by_text("Габариты")).to_be_visible(timeout=20000)
    viewer.locator("[data-action=close-viewer]").click()
    expect(page.get_by_test_id("public-viewer")).to_have_count(0)
    # show_tasks = false и show_objects = false
    page.goto(BASE_ON + "/p/tok-notasks")
    expect(page.get_by_test_id("public-header")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("public-tasks")).to_have_count(0)
    expect(page.get_by_test_id("public-milestones")).to_have_count(0)
    expect(page.get_by_test_id("public-progress")).to_have_count(0)
    n = len([r for r in mock.public_reqs if r[0].endswith("/preview-mesh")])
    page.goto(BASE_ON + "/p/tok-noobj")
    expect(page.get_by_test_id("public-tasks").locator("li")).to_have_count(7, timeout=15000)
    expect(page.get_by_test_id("public-objects")).to_have_count(0)
    page.wait_for_timeout(500)
    assert len([r for r in mock.public_reqs if r[0].endswith("/preview-mesh")]) == n
    assert not errors, errors
    page.context.close()
    print("OK 7: публичная страница — noindex, без участников, превью без входа, флаги показа")


def check_errors(browser):
    mock = LinksMock()
    page, errors = anon_page(browser, mock)
    for tok, status, code, title in (("tok-nope", "404", "link_not_found", "Ссылка не найдена"),
                                     ("tok-expired", "410", "link_expired", "Срок ссылки истёк"),
                                     ("tok-revoked", "410", "link_revoked", "Ссылка отозвана")):
        page.goto(BASE_ON + f"/p/{tok}")
        box = page.get_by_test_id("public-error")
        expect(box).to_have_attribute("data-status", status, timeout=15000)
        expect(box).to_have_attribute("data-code", code)
        expect(box.get_by_role("heading")).to_have_text(title)
        expect(box.locator("[data-action=retry]")).to_have_count(0)
        assert page.evaluate("document.querySelector('meta[name=robots]')?.content") == "noindex"
        if tok == "tok-expired":
            sp.shot(page, "public-410-expired-ru-1440-light")
    mock.busy = 1
    page.goto(BASE_ON + f"/p/{TOKEN}")
    box = page.get_by_test_id("public-error")
    expect(box).to_have_attribute("data-status", "429", timeout=15000)
    retry = box.locator("[data-action=retry]")
    expect(retry).to_be_disabled()
    expect(retry).to_contain_text("Обновить через")
    sp.shot(page, "public-429-ru-1440-light")
    expect(retry).to_be_enabled(timeout=6000)
    retry.click()
    expect(page.get_by_test_id("public-header")).to_be_visible(timeout=15000)
    assert not errors, errors
    page.context.close()
    print("OK 8: 404, 410 expired, 410 revoked, 429 с отсчётом")


def check_matrix(browser):
    for lang, dark, width in (("ru", True, 1440), ("ru", False, 390), ("ru", True, 390), ("en", False, 1440), ("en", True, 390), ("zh", False, 1440), ("zh", True, 390)):
        tag = f"{lang}-{width}-{'dark' if dark else 'light'}"
        mock = LinksMock("owner")
        page, errors = sp.new_page(browser, mock, width=width, height=900 if width > 500 else 800, dark=dark, lang=lang)
        sp.open_project(page, tab="links")
        expect(page.get_by_test_id("project-links").locator("li[data-link]")).to_have_count(4)
        page.locator("[data-action=new-link]").click()
        form = page.get_by_test_id("link-create")
        form.locator("[data-switch=show_objects]").click()
        expect(page.get_by_test_id("export-check")).to_be_visible()
        expect(form.get_by_test_id("link-visible")).to_have_text({"ru": "По ссылке будут видны название и описание проекта, этапы и задачи без описаний.",
            "en": "The link will show the project title and description, plus milestones and tasks without their descriptions.",
            "zh": "通过链接可以看到项目名称和描述，以及阶段和任务（不含描述）。"}[lang])
        sp.shot(page, f"links-create-{tag}")
        page.get_by_test_id("export-check").locator("input").check()
        form.locator("button[type=submit]").click()
        expect(page.get_by_test_id("link-created")).to_be_visible()
        sp.shot(page, f"links-created-{tag}")
        page.context.close()
        page, errors2 = anon_page(browser, mock, width=width, height=900 if width > 500 else 800, dark=dark, lang=lang)
        page.goto(BASE_ON + f"/p/{TOKEN}")
        expect(page.locator("li[data-object=c-chamber] img")).to_be_visible(timeout=15000)
        sp.shot(page, f"public-{tag}")
        page.goto(BASE_ON + "/p/tok-revoked")
        expect(page.get_by_test_id("public-error")).to_be_visible(timeout=15000)
        sp.shot(page, f"public-410-{tag}")
        assert not errors and not errors2, (errors, errors2)
        page.context.close()
    print("OK 9: ru/en/zh, темы, 1440/390")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        if BASE and BASE != BASE_ON:
            check_flag_off(browser)
        if not BASE_ON:
            print("SITE_E2E_URL_PROJECTS не задан — только п. 1")
            browser.close()
            return
        check_roles(browser)
        check_owner(browser)
        check_architect(browser)
        check_archived(browser)
        check_public(browser)
        check_errors(browser)
        check_matrix(browser)
        browser.close()
    print("OK site_project_links")


if __name__ == "__main__":
    main()
