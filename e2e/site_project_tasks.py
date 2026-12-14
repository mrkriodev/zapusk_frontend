"""P4 «Задачи и этапы» (ТЗ 9.6.5): вкладка «Задачи» на моках по контракту P4 (docs/contracts/projects_p1.md, zapusk#204 62aba9a).
Мок повторяет api/project_tasks.py: порядок списка, фильтры, права P4.3 (can_edit, can_delete), журнал task.* и milestone.*.

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 &
    SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_project_tasks.py [OUT_DIR]

Сценарии:
1. Владелец: этапы с прогрессом и просрочкой, сводка задач в шапке, порядок списка (незавершённые, срок, номер).
2. Фильтры в адресе: статусы (несколько), ответственный me / none / @id, этап (и нажатием на этап), объект, просроченные, «Сбросить».
3. Новая задача владельцем: ответственный, срок в поясе пользователя (уходит в UTC с «Z»), этап, объекты → карточка /projects/:id/tasks/:tid.
4. Карточка: статусы new → in_progress → review → done, переназначение, смена этапа, правка названия и объектов, удаление с подтверждением.
5. Этапы: создать, завершить и открыть снова, удалить с подтверждением; 409 milestones_limit — понятный текст.
6. Инженер: создаёт только себе (нет полей ответственного, срока, этапа), «Взять себе» неназначенную, done недоступен — «На проверку»,
   чужая задача — только просмотр.
7. Наблюдатель и аудитор: ни создания, ни правки; архивный проект — только просмотр.
8. Журнал: строки task.* и milestone.*.
9. Колокольчик: collab.task.* в категории «Совместная работа», переход в карточку задачи; удалённая задача — «Объект недоступен».
10. Курсор: больше 50 задач — «Показать ещё».
11. Снимки 1440 и 390, светлая и тёмная тема (и en) — без обрезанного текста и горизонтальной прокрутки.
Без SITE_E2E_URL_PROJECTS сценарий пропускается.
"""
import copy
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_projects as sp  # noqa: E402
from site_mock_api import ago  # noqa: E402

BASE_ON = sp.BASE_ON
U, ME, MANAGE = sp.U, sp.ME, sp.MANAGE
MSK = timezone(timedelta(hours=3))


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def in_days(days, hour=18):
    """Момент через days суток в hour:00 по Москве, в UTC"""
    d = (datetime.now(MSK) + timedelta(days=days)).replace(hour=hour, minute=0, second=0, microsecond=0)
    return iso(d)


def day(days):
    return (datetime.now(MSK) + timedelta(days=days)).strftime("%Y-%m-%d")


def who(u):
    return {"id": U[u]["id"], "handle": U[u]["handle"]}


class TasksMock(sp.ProjectsMock):
    def __init__(self, my_role="owner", n_tasks=None, archived=False, max_milestones=200):
        super().__init__(my_role)
        self.max_milestones = max_milestones
        if archived:
            self.projects["p-rd1"]["status"] = "archived"
        self.milestones = {"p-rd1": [
            {"id": "ms-1", "title": "Эскизный проект", "description": "Геометрия камеры и сопла, тепловой расчёт.", "due_on": day(-20), "position": 1,
             "status": "done", "created_by": U["kp"], "created_at": ago(days=35), "updated_at": ago(days=19)},
            {"id": "ms-2", "title": "Рабочая документация", "description": None, "due_on": day(-2), "position": 2,
             "status": "open", "created_by": U["kp"], "created_at": ago(days=30), "updated_at": ago(days=3)},
            {"id": "ms-3", "title": "Огневые испытания", "description": "Стенд, датчики, протокол.", "due_on": day(80), "position": 3,
             "status": "open", "created_by": U["kp"], "created_at": ago(days=30), "updated_at": ago(days=3)},
        ]}
        self.tasks = {"p-rd1": []}
        self.seq = {"p-rd1": 0}
        seed = [
            ("Тепловой расчёт камеры", "done", "dv", -25, "ms-1", ["c-chamber"], "kp"),
            ("Профиль сопла Лаваля", "done", "me", -21, "ms-1", [], "kp"),
            ("Чертёж форсуночной головки", "review", "dv", -1, "ms-2", ["c-head"], "kp"),
            ("Спецификация на камеру сгорания", "in_progress", "me", 3, "ms-2", ["c-chamber"], "kp"),
            ("Подобрать датчики давления", "new", None, 10, "ms-3", [], "kp"),
            ("Протокол огневых испытаний", "new", "oi", None, "ms-3", [], "me" if my_role == "owner" else "kp"),
            ("Проверить допуски на резьбу", "in_progress", "dv", -3, None, ["c-head"], "dv"),
        ]
        if n_tasks:
            seed = [(f"Задача из длинного списка {i + 1}", "new", None, None, None, [], "kp") for i in range(n_tasks)]
        for title, status, a, due, ms, objs, by in seed:
            self.add_task("p-rd1", title=title, status=status, assignee=a, due_at=in_days(due) if due is not None else None,
                          milestone_id=ms, object_ids=objs, created_by=by)
        self.audit["p-rd1"][:0] = [
            {"id": 107, "at": ago(minutes=20), "actor": U["dv"], "action": "task.status_changed", "target_type": "task", "target_id": "t-3",
             "details": {"number": 3, "title": "Чертёж форсуночной головки", "from": "in_progress", "to": "review"}},
            {"id": 106, "at": ago(hours=2), "actor": U["kp"], "action": "task.assigned", "target_type": "task", "target_id": "t-4",
             "details": {"number": 4, "title": "Спецификация на камеру сгорания", "from": who("dv"), "to": who("me")}},
            {"id": 105, "at": ago(hours=3), "actor": U["kp"], "action": "task.unassigned", "target_type": "task", "target_id": "t-5",
             "details": {"number": 5, "title": "Подобрать датчики давления", "user": {"id": "u-x", "handle": "pnikolaev"}, "reason": "removed"}},
            {"id": 104, "at": ago(hours=4), "actor": U["kp"], "action": "task.updated", "target_type": "task", "target_id": "t-4",
             "details": {"number": 4, "title": "Спецификация на камеру сгорания", "changes": ["due_at", "object_ids"]}},
            {"id": 103, "at": ago(days=1), "actor": U["kp"], "action": "task.created", "target_type": "task", "target_id": "t-6",
             "details": {"number": 6, "title": "Протокол огневых испытаний", "assignee": who("oi"), "due_at": None}},
            {"id": 102, "at": ago(days=19), "actor": U["kp"], "action": "milestone.updated", "target_type": "milestone", "target_id": "ms-1",
             "details": {"title": "Эскизный проект", "changes": {"status": {"from": "open", "to": "done"}}}},
            {"id": 101, "at": ago(days=30), "actor": U["kp"], "action": "milestone.created", "target_type": "milestone", "target_id": "ms-3",
             "details": {"title": "Огневые испытания", "due_on": day(80)}},
            {"id": 100, "at": ago(days=31), "actor": U["kp"], "action": "task.deleted", "target_type": "task", "target_id": "t-0",
             "details": {"number": 8, "title": "Дубликат задачи"}},
        ]

    # ---- модель
    def add_task(self, pid, title, status="new", assignee=None, due_at=None, milestone_id=None, object_ids=(), created_by="me", description=None):
        self.seq[pid] += 1
        n = self.seq[pid]
        t = {"id": f"t-{n}", "number": n, "title": title, "description": description, "status": status, "assignee": assignee, "due_at": due_at,
             "milestone_id": milestone_id, "object_ids": list(object_ids), "created_by": created_by, "created_at": ago(days=30 - n),
             "updated_at": ago(days=30 - n), "done_at": ago(days=20) if status == "done" else None}
        self.tasks[pid].append(t)
        return t

    def uid(self, key):
        return U[key]["id"]

    def key_of(self, handle):
        h = (handle or "").lstrip("@").lower()
        return next((k for k, u in U.items() if u["handle"] == h), None)

    def overdue(self, t):
        return bool(t["due_at"]) and t["status"] != "done" and t["due_at"] < iso(datetime.now(timezone.utc))

    def can(self, pid, t):
        role = self.my(pid)
        live = self.projects[pid]["status"] == "active"
        if not live:
            return False, False
        if role in MANAGE:
            return True, True
        if role == "engineer":
            # fbf9937: принятую задачу (done) инженер не меняет, не переоткрывает и не удаляет — даже свою
            mine = t["assignee"] == "me" and t["status"] != "done"
            return mine, mine and t["created_by"] == "me"
        return False, False

    def task_view(self, pid, t):
        objs = {o["object_id"]: o["title"] for o in self.objects.get(pid, [])}
        ms = next((m for m in self.milestones.get(pid, []) if m["id"] == t["milestone_id"]), None)
        ce, cd = self.can(pid, t)
        return {"id": t["id"], "number": t["number"], "title": t["title"], "description": t["description"], "status": t["status"],
                "assignee": {"type": "user", "user": copy.deepcopy(U[t["assignee"]])} if t["assignee"] else None,
                "due_at": t["due_at"], "overdue": self.overdue(t), "milestone": {"id": ms["id"], "title": ms["title"]} if ms else None,
                "objects": [{"object_id": o, "title": objs.get(o)} for o in t["object_ids"] if o in objs],
                "created_by": copy.deepcopy(U[t["created_by"]]) if t["created_by"] else None, "created_at": t["created_at"],
                "updated_at": t["updated_at"], "done_at": t["done_at"], "can_edit": ce, "can_delete": cd}

    def ms_view(self, pid, m):
        ts = [t for t in self.tasks.get(pid, []) if t["milestone_id"] == m["id"]]
        overdue = m["status"] == "open" and bool(m["due_on"]) and m["due_on"] < datetime.now(MSK).strftime("%Y-%m-%d")
        return {**m, "tasks_total": len(ts), "tasks_done": sum(1 for t in ts if t["status"] == "done"), "overdue": overdue}

    def view(self, pid):
        v = super().view(pid)
        ts = self.tasks.get(pid, [])
        if pid in self.tasks:
            v["tasks"] = {"total": len(ts), "done": sum(1 for t in ts if t["status"] == "done"), "overdue": sum(1 for t in ts if self.overdue(t))}
        return v

    def audit_task(self, pid, action, t, **details):
        self.log_audit(pid, action, {"number": t["number"], "title": t["title"], **details}, "task", t["id"])

    # ---- ручки
    def projects_api(self, route, method, path, q, body):
        m = re.fullmatch(r"/projects/([^/]+)/(tasks|milestones)(?:/([^/]+))?", path)
        if not m or m.group(1) not in self.projects or not self.my(m.group(1)):
            return super().projects_api(route, method, path, q, body)
        pid, part, sub = m.groups()
        role = self.my(pid)
        manage = role in MANAGE
        if self.projects[pid]["status"] == "archived" and method != "GET":
            return self.err(route, 409, "project_archived")
        self.tasks.setdefault(pid, [])
        self.seq.setdefault(pid, 0)
        self.milestones.setdefault(pid, [])
        if part == "milestones":
            return self.milestones_api(route, method, pid, sub, body, manage)
        if sub is None and method == "GET":
            items = list(self.tasks[pid])
            if q.get("status"):
                st = q["status"][0].split(",")
                items = [t for t in items if t["status"] in st]
            if q.get("assignee"):
                a = q["assignee"][0]
                key = "me" if a == "me" else None if a == "none" else self.key_of(a)
                if a not in ("me", "none") and key is None:
                    items = []
                else:
                    items = [t for t in items if t["assignee"] == key]
            if q.get("milestone_id"):
                items = [t for t in items if t["milestone_id"] == q["milestone_id"][0]]
            if q.get("object_id"):
                items = [t for t in items if q["object_id"][0] in t["object_ids"]]
            if (q.get("overdue") or [""])[0] == "true":
                items = [t for t in items if self.overdue(t)]
            items.sort(key=lambda t: (t["status"] == "done", t["due_at"] is None, t["due_at"] or "", t["number"]))
            return self.page_of(route, [self.task_view(pid, t) for t in items], q)
        if sub is None and method == "POST":
            if role not in MANAGE + ("engineer",):
                return self.forbid(route, "tasks")
            if not (body.get("title") or "").strip():
                return self.err(route, 422, "validation")
            assignee = None
            if body.get("assignee"):
                assignee = self.key_of(body["assignee"].get("handle"))
                if assignee is None or not any(x["user"]["id"] == U[assignee]["id"] for x in self.members[pid]):
                    return self.err(route, 422, "assignee_not_member")
            if role == "engineer":
                if (assignee not in (None, "me")) or body.get("due_at") or body.get("milestone_id"):
                    return self.forbid(route, "tasks")
                assignee = "me"
            if body.get("due_at") and not re.search(r"(Z|[+-]\d\d:\d\d)$", body["due_at"]):
                return self.err(route, 422, "validation")
            objs = {o["object_id"] for o in self.objects[pid]}
            if any(o not in objs for o in body.get("object_ids") or []):
                return self.err(route, 422, "object_not_in_project")
            t = self.add_task(pid, body["title"].strip(), assignee=assignee, due_at=body.get("due_at"), milestone_id=body.get("milestone_id"),
                              object_ids=body.get("object_ids") or [], description=body.get("description"))
            t["created_at"] = t["updated_at"] = ago(seconds=1)
            self.audit_task(pid, "task.created", t, assignee=who(assignee) if assignee else None, due_at=t["due_at"])
            return self.ok(route, self.task_view(pid, t), status=201)
        t = next((x for x in self.tasks[pid] if x["id"] == sub), None)
        if not t:
            return self.err(route, 404, "task_not_found")
        if method == "GET":
            return self.ok(route, self.task_view(pid, t))
        if method == "DELETE":
            if not self.can(pid, t)[1]:
                return self.forbid(route, "tasks")
            self.tasks[pid].remove(t)
            self.audit_task(pid, "task.deleted", t)
            return self.ok(route, None)
        if method == "PATCH":
            take = role == "engineer" and t["assignee"] is None and set(body) == {"assignee"} and self.key_of((body["assignee"] or {}).get("handle")) == "me"
            if not (self.can(pid, t)[0] or take):
                return self.forbid(route, "tasks")
            if not manage and (("assignee" in body and not take) or "due_at" in body or "milestone_id" in body or body.get("status") == "done"):
                return self.forbid(route, "tasks")
            changes = []
            if "assignee" in body:
                new = self.key_of(body["assignee"]["handle"]) if body["assignee"] else None
                if body["assignee"] and new is None:
                    return self.err(route, 422, "assignee_not_member")
                if new != t["assignee"]:
                    self.audit_task(pid, "task.assigned", t, **{"from": who(t["assignee"]) if t["assignee"] else None, "to": who(new) if new else None})
                    t["assignee"] = new
            if "status" in body and body["status"] != t["status"]:
                self.audit_task(pid, "task.status_changed", t, **{"from": t["status"], "to": body["status"]})
                t["status"] = body["status"]
                t["done_at"] = ago(seconds=1) if t["status"] == "done" else None
            for f in ("title", "description", "due_at", "milestone_id", "object_ids"):
                if f in body and body[f] != t[f]:
                    t[f] = body[f]
                    changes.append(f)  # как api/project_tasks.py: имена полей запроса
            if changes:
                self.audit_task(pid, "task.updated", t, changes=changes)
            t["updated_at"] = ago(seconds=0)
            return self.ok(route, self.task_view(pid, t))
        return self.err(route, 405, "method_not_allowed")

    def milestones_api(self, route, method, pid, sub, body, manage):
        items = self.milestones[pid]
        if sub is None and method == "GET":
            return self.ok(route, {"items": [self.ms_view(pid, m) for m in sorted(items, key=lambda m: (m["position"], m["due_on"] or ""))]})
        if not manage:
            return self.forbid(route, "milestones")
        if sub is None and method == "POST":
            if len(items) >= self.max_milestones:
                return self.err(route, 409, "milestones_limit")
            if not (body.get("title") or "").strip():
                return self.err(route, 422, "validation")
            m = {"id": f"ms-new{len(items) + 1}", "title": body["title"].strip(), "description": body.get("description"), "due_on": body.get("due_on"),
                 "position": len(items) + 1, "status": "open", "created_by": U["me"], "created_at": ago(seconds=1), "updated_at": ago(seconds=1)}
            items.append(m)
            self.log_audit(pid, "milestone.created", {"title": m["title"], "due_on": m["due_on"]}, "milestone", m["id"])
            return self.ok(route, self.ms_view(pid, m), status=201)
        m = next((x for x in items if x["id"] == sub), None)
        if not m:
            return self.err(route, 404, "milestone_not_found")
        if method == "DELETE":
            items.remove(m)
            for t in self.tasks[pid]:
                if t["milestone_id"] == m["id"]:
                    t["milestone_id"] = None
            self.log_audit(pid, "milestone.deleted", {"title": m["title"]}, "milestone", m["id"])
            return self.ok(route, None)
        if method == "PATCH":
            changes = {f: {"from": m[f], "to": body[f]} for f in ("title", "description", "due_on", "position", "status") if f in body and body[f] != m[f]}
            m.update({f: body[f] for f in changes})
            if changes:
                self.log_audit(pid, "milestone.updated", {"title": m["title"], "changes": changes}, "milestone", m["id"])
            return self.ok(route, self.ms_view(pid, m))
        return self.err(route, 405, "method_not_allowed")


def task_notifications():
    def n(nid, kind, sev, title, body, tid, hours, read=False):
        return {"id": nid, "kind": kind, "category": "collab", "severity": sev, "title": title, "body": body, "created_at": ago(hours=hours),
                "read_at": ago(hours=hours) if read else None, "link": f"/projects/p-rd1/tasks/{tid}",
                "payload": {"project_id": "p-rd1", "project_title": "Двигатель РД-1 для студенческой ракеты", "task_id": tid, "number": int(tid[2:]) if tid[2:].isdigit() else 0}}
    return [
        n("n-t1", "collab.task.overdue", "danger", "Срок задачи прошёл", "#7 «Проверить допуски на резьбу» в проекте «Двигатель РД-1 для студенческой ракеты»: срок прошёл.", "t-7", 1),
        n("n-t2", "collab.task.assigned", "info", "Вам назначена задача", "#4 «Спецификация на камеру сгорания» в проекте «Двигатель РД-1 для студенческой ракеты».", "t-4", 2),
        n("n-t3", "collab.task.due_soon", "warning", "Срок задачи — меньше суток", "#99 «Удалённая задача»: срок завтра.", "t-99", 5),
    ]


def reqs(mock, method, part):
    return [r for r in mock.reqs if r[0] == method and part in r[1]]


def open_tasks(page, query=""):
    page.goto(BASE_ON + "/projects/p-rd1?tab=tasks" + (f"&{query}" if query else ""))
    expect(page.get_by_test_id("project-tasks")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("milestone").first.or_(page.get_by_test_id("tasks-empty"))).to_be_visible(timeout=15000)


def rows(page):
    return page.get_by_test_id("task-list").locator("[data-task-row]")


def last_list_query(mock):
    url = [r[1] for r in mock.reqs if r[0] == "GET" and re.search(r"/projects/p-rd1/tasks(\?|$)", r[1])][-1]
    return {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}


def wait_q(page, mock, **want):
    """Ждём запрос списка с нужными фильтрами (по журналу запросов мока, не по таймеру)"""
    for _ in range(100):
        urls = [r[1] for r in mock.reqs if r[0] == "GET" and re.search(r"/projects/p-rd1/tasks(\?|$)", r[1])]
        if urls and all(last_list_query(mock).get(k) == v for k, v in want.items()):
            return
        page.wait_for_timeout(100)
    raise AssertionError(f"нет запроса {want}: {urls[-3:]}")


def main():
    if not BASE_ON:
        print("skip: SITE_E2E_URL_PROJECTS не задан")
        print("OK site_project_tasks")
        return
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Владелец: этапы, сводка, порядок
        mock = TasksMock("owner")
        page, errors = sp.new_page(browser, mock)
        open_tasks(page)
        expect(page.get_by_test_id("project-tasks-summary")).to_contain_text("Задачи: 2 из 7 готово")
        expect(page.get_by_test_id("project-tasks-summary").locator("[data-overdue]")).to_have_text("Просрочено: 2")
        expect(page.locator("[data-tab=tasks]")).to_contain_text("5")
        ms = page.get_by_test_id("milestone")
        expect(ms).to_have_count(3)
        expect(ms.nth(0)).to_have_attribute("data-status", "done")
        expect(ms.nth(0)).to_contain_text("Завершён")
        expect(ms.nth(0).get_by_role("progressbar")).to_have_attribute("aria-valuenow", "100")
        expect(ms.nth(1)).to_have_attribute("data-overdue", "1")
        expect(ms.nth(1)).to_contain_text("Просрочен")
        expect(ms.nth(1)).to_contain_text("Задач: 0 из 2")
        expect(ms.nth(2)).not_to_have_attribute("data-overdue", "1")
        nums = rows(page).evaluate_all("els => els.map(e => e.querySelector('span').textContent)")
        assert nums == ["#7", "#3", "#4", "#5", "#6", "#1", "#2"], nums  # незавершённые по сроку (пустой — в конце), затем готовые
        expect(rows(page).nth(0)).to_have_attribute("data-overdue", "1")
        expect(rows(page).nth(0).locator("[data-overdue]")).to_be_visible()
        expect(rows(page).nth(4).locator("[data-assignee]")).to_contain_text("@oivanova")
        expect(rows(page).nth(3).locator("[data-assignee]")).to_contain_text("Не назначена")
        assert not errors, errors
        print("OK 1: этапы с прогрессом и просрочкой, сводка, порядок задач")

        # 2. Фильтры
        page.locator("[data-filter-status=new]").click()
        page.locator("[data-filter-status=in_progress]").click()
        expect(rows(page)).to_have_count(4)
        wait_q(page, mock, status="new,in_progress")
        assert "status=new%2Cin_progress" in page.url or "status=new,in_progress" in page.url, page.url
        page.locator("[data-filter=assignee]").select_option("me")
        expect(rows(page)).to_have_count(1)
        wait_q(page, mock, assignee="me")
        page.locator("[data-filter=assignee]").select_option("none")
        expect(rows(page)).to_have_count(1)
        expect(rows(page).first).to_contain_text("Подобрать датчики давления")
        page.locator("[data-filter=assignee]").select_option("dvolkov")
        wait_q(page, mock, assignee="dvolkov")
        expect(rows(page).first).to_contain_text("Проверить допуски на резьбу")
        page.locator("[data-filter=overdue]").click()  # контролируемый чекбокс: состояние из адреса после перехода
        wait_q(page, mock, overdue="true", assignee="dvolkov")
        expect(rows(page)).to_have_count(1)
        page.locator("[data-filter-status=in_progress]").click()
        expect(page.get_by_test_id("tasks-empty")).to_contain_text("Под фильтр не попала ни одна задача.")
        page.reload()  # фильтры живут в адресе
        expect(page.locator("[data-filter=overdue]")).to_be_checked(timeout=15000)
        expect(page.locator("[data-filter-status=new]")).to_have_attribute("aria-pressed", "true")
        page.locator("[data-action=reset-filters]").click()
        expect(rows(page)).to_have_count(7)
        assert "status" not in page.url and "tab=tasks" in page.url, page.url
        ms.nth(1).locator("[data-action=filter-milestone]").click()
        expect(ms.nth(1).locator("[data-action=filter-milestone]")).to_have_attribute("aria-pressed", "true")
        expect(rows(page)).to_have_count(2)
        wait_q(page, mock, milestone_id="ms-2")
        expect(page.locator("[data-filter=milestone]")).to_have_value("ms-2")
        ms.nth(1).locator("[data-action=filter-milestone]").click()
        expect(rows(page)).to_have_count(7)
        page.locator("[data-filter=object]").select_option("c-head")
        expect(rows(page)).to_have_count(2)
        wait_q(page, mock, object_id="c-head")
        page.locator("[data-action=reset-filters]").click()
        expect(rows(page)).to_have_count(7)
        print("OK 2: фильтры status / assignee me|none|@id / этап / объект / просроченные — в адресе и в запросе")

        # 3. Новая задача
        page.locator("[data-action=add-task]").click()
        form = page.get_by_test_id("task-form")
        form.get_by_role("button", name="Создать задачу").click()
        expect(form.get_by_role("alert")).to_have_text("Укажите название задачи.")
        form.get_by_label("Название").fill("Расчёт на прочность фланца")
        form.get_by_label("Описание").fill("Давление 4 МПа, коэффициент запаса 2.")
        form.get_by_label("Ответственный").select_option("dvolkov")
        form.get_by_label("Срок выполнения").fill("2027-01-15T18:30")
        form.get_by_label("Этап").select_option("ms-2")
        form.locator("[data-pick-object=c-chamber]").check()
        form.get_by_role("button", name="Создать задачу").click()
        card = page.get_by_test_id("task-card")
        expect(card).to_be_visible()
        expect(card.get_by_role("heading")).to_contain_text("#8 Расчёт на прочность фланца")
        post = reqs(mock, "POST", "/projects/p-rd1/tasks")[-1][2]
        assert post == {"title": "Расчёт на прочность фланца", "description": "Давление 4 МПа, коэффициент запаса 2.", "object_ids": ["c-chamber"],
                        "assignee": {"handle": "dvolkov"}, "due_at": "2027-01-15T15:30:00.000Z", "milestone_id": "ms-2"}, post
        assert page.url.endswith("/projects/p-rd1/tasks/t-8"), page.url
        expect(card.get_by_label("Срок выполнения")).to_have_value("2027-01-15T18:30")
        expect(card.locator("time").first).to_have_attribute("datetime", "2027-01-15T15:30:00.000Z")
        expect(card.locator("time").first).to_contain_text("18:30")  # показ — в поясе пользователя (Москва)
        print("OK 3: новая задача — ответственный, срок в поясе пользователя → UTC, этап, объекты; карточка по адресу")

        # 4. Карточка: статусы, переназначение, правка, удаление
        status = card.get_by_test_id("task-status")
        expect(status.locator("[data-set-status=done]")).to_be_enabled()
        card.locator("[data-action=next-step]").click()  # Взять в работу
        expect(card.locator("[data-status-badge]")).to_have_text("В работе")
        status.locator("[data-set-status=review]").click()
        expect(card.locator("[data-status-badge]")).to_have_text("На проверке")
        expect(card.locator("[data-action=next-step]")).to_have_text("Принять")
        card.locator("[data-action=next-step]").click()
        expect(card.locator("[data-status-badge]")).to_have_text("Готова")
        expect(card).to_contain_text("Готова:")
        card.get_by_label("Ответственный").select_option("asmirnov")
        expect(card.locator("[data-assignee]").first).to_contain_text("@asmirnov")
        card.get_by_label("Этап").select_option("")
        expect(card.locator("[data-task-milestone]")).to_have_count(0)
        card.get_by_label("Название").fill("Расчёт фланца на прочность")
        card.locator("[data-pick-object=c-head]").check()
        card.locator("[data-action=save-task]").click()
        expect(card.get_by_role("status")).to_have_text("Сохранено.")
        expect(card.get_by_role("heading")).to_contain_text("Расчёт фланца на прочность")
        patches = [r[2] for r in reqs(mock, "PATCH", "/tasks/t-8")]
        assert patches == [{"status": "in_progress"}, {"status": "review"}, {"status": "done"}, {"assignee": {"handle": "asmirnov"}}, {"milestone_id": None},
                           {"title": "Расчёт фланца на прочность", "object_ids": ["c-chamber", "c-head"]}], patches
        card.locator("[data-action=delete-task]").click()
        confirm = card.get_by_test_id("task-delete-confirm")
        expect(confirm).to_contain_text("Удалить задачу #8?")
        confirm.get_by_role("button", name="Отмена").click()
        assert not reqs(mock, "DELETE", "/tasks/t-8")
        card.locator("[data-action=delete-task]").click()
        card.get_by_test_id("task-delete-confirm").get_by_role("button", name="Удалить").click()
        expect(card).to_have_count(0)
        assert re.search(r"/projects/p-rd1\?.*tab=tasks", page.url), page.url
        expect(rows(page)).to_have_count(7)
        page.goto(BASE_ON + "/projects/p-rd1/tasks/t-8")
        expect(page.get_by_test_id("task-missing")).to_contain_text("Задача не найдена")
        page.keyboard.press("Escape")
        expect(page.get_by_test_id("task-card")).to_have_count(0)
        print("OK 4: карточка — статусы, принять, переназначить, этап, правка, удаление с подтверждением, 404")

        # 5. Этапы
        page.locator("[data-action=add-milestone]").click()
        mf = page.get_by_test_id("milestone-form")
        mf.get_by_role("button", name="Создать этап").click()
        expect(mf.get_by_role("alert")).to_have_text("Укажите название этапа.")
        mf.get_by_label("Название этапа").fill("Сертификация")
        mf.get_by_label("Срок этапа").fill("2027-04-30")
        mf.get_by_role("button", name="Создать этап").click()
        expect(ms).to_have_count(4)
        new = ms.filter(has_text="Сертификация")
        expect(new).to_contain_text("Задач: 0 из 0")
        new.locator("[data-action=milestone-status]").click()
        expect(new).to_have_attribute("data-status", "done")
        new.locator("[data-action=milestone-status]").click()
        expect(new).to_have_attribute("data-status", "open")
        new.locator("[data-action=milestone-delete]").click()
        new.get_by_test_id("milestone-delete-confirm").get_by_role("button", name="Удалить").click()
        expect(ms).to_have_count(3)
        assert [r[2] for r in reqs(mock, "PATCH", "/milestones/")] == [{"status": "done"}, {"status": "open"}]
        assert reqs(mock, "POST", "/milestones")[-1][2] == {"title": "Сертификация", "description": None, "due_on": "2027-04-30"}
        assert not errors, errors
        page.context.close()
        mock = TasksMock("owner", max_milestones=3)
        page, errors = sp.new_page(browser, mock)
        open_tasks(page)
        page.locator("[data-action=add-milestone]").click()
        page.get_by_test_id("milestone-form").get_by_label("Название этапа").fill("Лишний этап")
        page.get_by_test_id("milestone-form").get_by_role("button", name="Создать этап").click()
        expect(page.get_by_test_id("milestone-form").get_by_role("alert")).to_have_text("В проекте уже 200 этапов — это предел.")
        page.context.close()
        print("OK 5: этапы — создать, завершить, открыть снова, удалить; milestones_limit")

        # 6. Инженер
        mock = TasksMock("engineer")
        page, errors = sp.new_page(browser, mock)
        open_tasks(page)
        expect(page.locator("[data-action=add-milestone]")).to_have_count(0)
        expect(page.locator("[data-action=milestone-status]")).to_have_count(0)
        page.locator("[data-action=add-task]").click()
        form = page.get_by_test_id("task-form")
        expect(form).to_contain_text("Задача будет назначена вам.")
        expect(form.get_by_label("Ответственный")).to_have_count(0)
        expect(form.get_by_label("Срок выполнения")).to_have_count(0)
        expect(form.get_by_label("Этап")).to_have_count(0)
        form.get_by_label("Название").fill("Проверить шероховатость канала")
        form.get_by_role("button", name="Создать задачу").click()
        card = page.get_by_test_id("task-card")
        expect(card.locator("[data-assignee]").first).to_contain_text("@asmirnov")
        assert reqs(mock, "POST", "/projects/p-rd1/tasks")[-1][2] == {"title": "Проверить шероховатость канала", "description": None}
        expect(card.get_by_test_id("task-status").locator("[data-set-status=done]")).to_be_disabled()
        expect(card).to_contain_text("Принимает задачу владелец или архитектор")
        card.locator("[data-action=next-step]").click()
        expect(card.locator("[data-action=next-step]")).to_have_text("На проверку")
        card.locator("[data-action=next-step]").click()
        expect(card.locator("[data-status-badge]")).to_have_text("На проверке")
        expect(card.locator("[data-action=next-step]")).to_have_count(0)
        expect(card.locator("[data-action=delete-task]")).to_have_count(1)  # создал себе — может удалить
        card.get_by_role("button", name="Закрыть").first.click()
        # неназначенная — «Взять себе»
        rows(page).filter(has_text="Подобрать датчики давления").click()
        card = page.get_by_test_id("task-card")
        expect(card.locator("[data-action=take-task]")).to_be_visible()
        expect(card.get_by_label("Название")).to_have_attribute("readonly", "")
        card.locator("[data-action=take-task]").click()
        expect(card.locator("[data-action=take-task]")).to_have_count(0)
        expect(card.locator("[data-assignee]").first).to_contain_text("@asmirnov")
        expect(card.get_by_test_id("task-status")).to_be_visible()
        expect(card.get_by_label("Срок выполнения")).to_have_count(0)
        expect(card.locator("[data-action=delete-task]")).to_have_count(0)  # создал не он
        assert reqs(mock, "PATCH", "/tasks/t-5")[-1][2] == {"assignee": {"handle": "asmirnov"}}
        page.keyboard.press("Escape")
        # чужая задача — только просмотр
        rows(page).filter(has_text="Проверить допуски на резьбу").click()
        card = page.get_by_test_id("task-card")
        expect(card.get_by_test_id("task-readonly")).to_contain_text("Менять эту задачу может её ответственный")
        expect(card.get_by_test_id("task-status")).to_have_count(0)
        expect(card.locator("[data-action=save-task], [data-action=delete-task], [data-action=take-task]")).to_have_count(0)
        expect(card.get_by_test_id("task-objects")).to_contain_text("Форсуночная головка")
        page.keyboard.press("Escape")
        # своя принятая задача (done) — только просмотр: can_edit=false с сервера (fbf9937)
        page.locator("[data-filter-status=done]").click()
        rows(page).filter(has_text="Профиль сопла Лаваля").click()
        card = page.get_by_test_id("task-card")
        expect(card.locator("[data-assignee]").first).to_contain_text("@asmirnov")
        expect(card.locator("[data-status-badge]")).to_have_text("Готова")
        expect(card.get_by_test_id("task-readonly")).to_have_text("Задача закрыта. Изменить её может владелец или архитектор.")
        expect(card.get_by_test_id("task-readonly")).not_to_contain_text("ответственный")
        expect(card.get_by_test_id("task-status")).to_have_count(0)
        expect(card.get_by_label("Название")).to_have_attribute("readonly", "")
        expect(card.locator("[data-action=save-task], [data-action=delete-task], [data-action=take-task], [data-action=next-step]")).to_have_count(0)
        page.wait_for_timeout(300)
        page.screenshot(path=str(sp.OUT / "p4_task_done_engineer_1440_light.png"))
        n_patch = len(reqs(mock, "PATCH", "/tasks/t-2"))
        assert n_patch == 0, reqs(mock, "PATCH", "/tasks/t-2")
        assert not errors, errors
        page.context.close()
        print("OK 6: инженер — только себе, взять себе, на проверку вместо done, чужая — просмотр, своя принятая — только просмотр")

        # 7. Наблюдатель, аудитор, архив
        for role in ("viewer", "auditor"):
            mock = TasksMock(role)
            page, errors = sp.new_page(browser, mock)
            open_tasks(page)
            expect(rows(page)).to_have_count(7)
            expect(page.locator("[data-action=add-task], [data-action=add-milestone], [data-action=milestone-status]")).to_have_count(0)
            rows(page).first.click()
            card = page.get_by_test_id("task-card")
            expect(card.get_by_test_id("task-readonly")).to_be_visible()
            expect(card.locator("[data-action=take-task], [data-action=save-task], [data-action=delete-task]")).to_have_count(0)
            assert not [r for r in mock.reqs if r[0] != "GET" and "/tasks" in r[1]], mock.reqs
            assert not errors, errors
            page.context.close()
        mock = TasksMock("owner", archived=True)
        page, errors = sp.new_page(browser, mock)
        open_tasks(page)
        expect(page.locator("[data-action=add-task], [data-action=add-milestone]")).to_have_count(0)
        rows(page).first.click()
        expect(page.get_by_test_id("task-readonly")).to_have_text("Проект в архиве: задачи только для просмотра.")
        page.context.close()
        print("OK 7: наблюдатель, аудитор и архив — только просмотр")

        # 8. Журнал
        mock = TasksMock("owner")
        page, errors = sp.new_page(browser, mock)
        page.goto(BASE_ON + "/projects/p-rd1?tab=journal")
        journal = page.get_by_test_id("project-journal")
        expect(journal).to_contain_text("@dvolkov перевёл(а) задачу #3 «Чертёж форсуночной головки»: в работе → на проверке", timeout=15000)
        expect(journal).to_contain_text("назначил(а) задачу #4 «Спецификация на камеру сгорания» на @asmirnov")
        expect(journal).to_contain_text("@kpetrova убрал(а) @pnikolaev из проекта — задача #5 «Подобрать датчики давления» осталась без ответственного")
        expect(journal).to_contain_text("изменил(а) задачу #4 «Спецификация на камеру сгорания»: срок, объекты")
        expect(journal).to_contain_text("создал(а) задачу #6 «Протокол огневых испытаний» для @oivanova")
        expect(journal).to_contain_text("завершил(а) этап «Эскизный проект»")
        expect(journal).to_contain_text("создал(а) этап «Огневые испытания» со сроком")
        expect(journal).to_contain_text("удалил(а) задачу #8 «Дубликат задачи»")
        print("OK 8: журнал task.* и milestone.*")

        # 9. Колокольчик
        mock.notifications[:0] = task_notifications()
        page.goto(BASE_ON + "/projects")
        page.wait_for_load_state("networkidle")
        with page.expect_response(lambda r: urlparse(r.url).path.endswith("/notifications")):
            page.get_by_test_id("notif-bell").click()
        panel = page.get_by_test_id("notif-panel")
        item = panel.get_by_test_id("notif-item").filter(has_text="Срок задачи прошёл")
        expect(item).to_have_attribute("data-category", "collab")
        item.click()
        expect(page.get_by_test_id("task-card")).to_be_visible(timeout=15000)
        expect(page.get_by_test_id("task-card").get_by_role("heading")).to_contain_text("#7 Проверить допуски на резьбу")
        expect(page.locator("[data-tab=tasks]")).to_have_attribute("aria-selected", "true")
        page.keyboard.press("Escape")
        expect(page.get_by_test_id("task-card")).to_have_count(0)
        page.wait_for_load_state("networkidle")
        page.get_by_test_id("notif-bell").click()
        expect(page.get_by_test_id("notif-panel")).to_be_visible()
        gone = page.get_by_test_id("notif-panel").get_by_test_id("notif-item").filter(has_text="Срок задачи — меньше суток")
        gone.click()
        expect(page.get_by_test_id("notif-panel").get_by_test_id("notif-unavailable")).to_have_text("Объект недоступен")
        assert "/tasks/t-99" not in page.url
        assert not errors, errors
        page.context.close()
        print("OK 9: collab.task.* в Колокольчике — переход в карточку, удалённая задача — «Объект недоступен»")

        # 10. Курсор
        mock = TasksMock("owner", n_tasks=60)
        page, errors = sp.new_page(browser, mock)
        open_tasks(page)
        expect(rows(page)).to_have_count(50)
        page.locator("[data-action=more]").click()
        expect(rows(page)).to_have_count(60)
        expect(page.locator("[data-action=more]")).to_have_count(0)
        assert [c for path, c in mock.pages if path.endswith("/tasks")][-2:] == [None, "50"], mock.pages
        page.context.close()
        print("OK 10: «Показать ещё» по next_cursor")

        # 11. Снимки
        for width, height in ((1440, 900), (390, 844)):
            for dark in (False, True):
                tag = f"{width}_{'dark' if dark else 'light'}"
                mock = TasksMock("owner")
                page, errors = sp.new_page(browser, mock, width, height, dark)
                open_tasks(page)
                sp.shot(page, f"p4_tasks_{tag}")
                page.locator("[data-filter-status=in_progress]").click()
                page.locator("[data-filter-status=review]").click()
                page.locator("[data-filter=overdue]").click()  # контролируемый чекбокс: состояние из адреса после перехода
                expect(page.locator("[data-filter=overdue]")).to_be_checked()
                expect(rows(page)).to_have_count(2)
                sp.shot(page, f"p4_tasks_filtered_{tag}")
                page.goto(BASE_ON + "/projects/p-rd1/tasks/t-4")
                expect(page.get_by_test_id("task-card").get_by_test_id("task-status")).to_be_visible(timeout=15000)
                sp.no_clip(page)
                page.screenshot(path=str(sp.OUT / f"p4_task_card_{tag}.png"))
                page.keyboard.press("Escape")
                page.locator("[data-action=add-task]").click()
                expect(page.get_by_test_id("task-form")).to_be_visible()
                sp.no_clip(page)
                page.screenshot(path=str(sp.OUT / f"p4_task_new_{tag}.png"))
                assert not errors, errors
                page.context.close()
                mock = TasksMock("engineer")
                page, errors = sp.new_page(browser, mock, width, height, dark)
                page.goto(BASE_ON + "/projects/p-rd1/tasks/t-5")
                expect(page.locator("[data-action=take-task]")).to_be_visible(timeout=15000)
                sp.no_clip(page)
                page.screenshot(path=str(sp.OUT / f"p4_task_engineer_{tag}.png"))
                page.context.close()
                print("saved", tag)
        for lang in ("en", "zh"):
            mock = TasksMock("owner")
            page, errors = sp.new_page(browser, mock, 1440, 900, False, lang)
            open_tasks(page)
            expect(page.locator("[data-action=add-task]")).to_have_text({"en": "New task", "zh": "新任务"}[lang])
            sp.shot(page, f"p4_tasks_1440_{lang}")
            page.goto(BASE_ON + "/projects/p-rd1/tasks/t-3")
            expect(page.get_by_test_id("task-status")).to_be_visible(timeout=15000)
            sp.no_clip(page)
            page.screenshot(path=str(sp.OUT / f"p4_task_card_1440_{lang}.png"))
            assert not errors, errors
            page.context.close()
        print("OK 11: снимки 1440/390, светлая и тёмная, en и zh")

        browser.close()
        print("OK site_project_tasks")


if __name__ == "__main__":
    main()
