"""P2 «Проект» (ТЗ 9.6.2–9.6.4): раздел «Проекты» на моках по контракту P1 v2 (docs/contracts/projects_p1.md, zapusk#201 b7aac48).
Формы details в журнале — как пишет api/projects.py: handle только в member.added по @id, в остальных — target_id.

    npm run build && npx vite preview --port 4173 &
    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 &
    SITE_E2E_URL=http://localhost:4173 SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_projects.py [OUT_DIR]

Сценарии:
1. Сборка без флага: пункта «Проекты» нет, /projects — 404, кнопки «В проект» нет, ни одного запроса к /projects.
2. Меню: «Проекты» → подпункты «Мои проекты», «Где я участник», «Создать проект»; списки scope=mine и scope=member.
3. Мастер: пустое название, окончание раньше начала, POST /projects {title, description, starts_on, ends_on} → карточка.
4. Роли owner / architect / engineer / viewer / auditor: что видно и что недоступно (матрица 9.6.2, §4 контракта).
5. Владелец: приглашение по @id (ошибки формата и user_not_found, добавлен сразу), по почте (ссылка один раз,
   «Скопировать ссылку»), смена роли (PATCH), удаление с подтверждением (DELETE), отзыв приглашения, передача владения.
6. «В проект» в «Моих объектах»: проекты только с ролью owner/architect/engineer, POST objects, 409 повторно.
7. Страница приглашения /invite/project/{token}: принять → карточка; истёкшее (410) — понятный текст.
8. @id в профиле: показан, смена один раз с подтверждением (PATCH /users/me/handle), handle_taken.
9. T146 «Мои файлы» на общем проекте: auditor — только чтение, engineer — загрузка доступна.
10. en и zh, светлая и тёмная, 1440 и 390 — скриншоты без обрезанного текста и горизонтальной прокрутки.
11. «Мои объекты в проектах» в профиле: отзыв без членства и в архиве, 409 project_archived.
12. Курсор бэкенда (next_cursor) в списках проектов и журнале — «Показать ещё»; предел участников — число из ответа.
Без SITE_E2E_URL_PROJECTS выполняется только п. 1.
"""
import copy
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from selectbox_pick import pick as sb_pick  # noqa: E402
from site_mock_api import USER, SiteMock, ago  # noqa: E402

STL = os.environ.get("STL", str(Path(__file__).parent / "fixtures" / "test_chamber.stl"))
BASE = os.environ.get("SITE_E2E_URL", os.environ.get("BASE", "http://localhost:4173")).rstrip("/")
BASE_ON = os.environ.get("SITE_E2E_URL_PROJECTS", "").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/projects")
OUT.mkdir(parents=True, exist_ok=True)

ME = {**USER, "handle": "asmirnov", "handle_change_available": True}
U = {
    "me": {"id": ME["id"], "handle": "asmirnov", "name": ME["name"]},
    "kp": {"id": "u-kp", "handle": "kpetrova", "name": "Ксения Петрова"},
    "dv": {"id": "u-dv", "handle": "dvolkov", "name": "Дмитрий Волков"},
    "oi": {"id": "u-oi", "handle": "oivanova", "name": "Ольга Иванова"},
    "ml": {"id": "u-ml", "handle": "mlebedev", "name": None},
}
KNOWN = {"igor_test": {"id": "u-ig", "handle": "igor_test", "name": "Игорь Тестов"}}
ASSIGNABLE = ("architect", "engineer", "viewer", "auditor")
MANAGE = ("owner", "architect")


def member(u, role, days):
    return {"user": copy.deepcopy(U[u]), "role": role, "added_by": U["kp"] if u != "kp" else None, "created_at": ago(days=days)}


class ProjectsMock(SiteMock):
    """my_role — роль текущего пользователя в главном проекте p-rd1. owner — проект мой; иначе владелец — @kpetrova."""

    def __init__(self, my_role="owner", empty=False):
        super().__init__(STL, listings=[], notifications=[])
        self.my_role = my_role
        self.reqs = []
        self.pages = []
        self.max_members = 20
        self.me = copy.deepcopy(ME)
        owner = "me" if my_role == "owner" else "kp"
        roles = {"me": my_role, "kp": "owner" if owner == "kp" else "architect", "dv": "engineer", "oi": "viewer", "ml": "auditor"}
        self.projects = {} if empty else {
            "p-rd1": {"id": "p-rd1", "title": "Двигатель РД-1 для студенческой ракеты",
                      "description": "Камера сгорания, сопло и форсуночная головка для двигателя тягой 2 кН. Цель — огневые испытания в марте.",
                      "starts_on": "2026-11-02", "ends_on": "2027-03-31", "status": "active", "owner": U[owner], "created_at": ago(days=39), "updated_at": ago(days=1)},
            "p-stand": {"id": "p-stand", "title": "Стенд огневых испытаний", "description": "Рама, система подачи и датчики тяги.",
                        "starts_on": "2026-12-01", "ends_on": "2027-02-15", "status": "active", "owner": U["kp"], "created_at": ago(days=10), "updated_at": ago(days=2)},
            "p-cube": {"id": "p-cube", "title": "Калибровка принтера SLM", "description": None, "starts_on": None, "ends_on": None,
                       "status": "active", "owner": U["dv"], "created_at": ago(days=3), "updated_at": ago(days=3)},
            # служебный «Файлы из чатов»: только в scope=all (v2), участников и объектов нет
            "p-chat": {"id": "p-chat", "title": "Файлы из чатов", "kind": "chat", "description": None, "starts_on": None, "ends_on": None,
                       "status": "active", "owner": U["me"], "created_at": ago(days=40), "updated_at": ago(days=40)},
        }
        if not empty:
            # архивный проект, где я инженер и где лежит мой объект; проект, из которого меня убрали, а объект остался
            self.projects["p-arch"] = {"id": "p-arch", "title": "Сопло v1 (закрыт)", "description": "Первая итерация сопла.", "starts_on": "2026-09-01",
                                       "ends_on": "2026-10-31", "status": "archived", "owner": U["kp"], "created_at": ago(days=100), "updated_at": ago(days=40)}
            self.projects["p-gone"] = {"id": "p-gone", "title": "Летняя школа ракетостроения", "description": None, "starts_on": None, "ends_on": None,
                                       "status": "active", "owner": U["oi"], "created_at": ago(days=150), "updated_at": ago(days=90)}
        self.files = {"p-rd1": 2}
        self.members = {} if empty else {
            "p-rd1": [member(k, roles[k], d) for k, d in (("me", 39), ("kp", 38), ("dv", 30), ("oi", 12), ("ml", 5))],
            "p-stand": [member("kp", "owner", 10), member("me", "engineer", 9)],
            "p-cube": [member("dv", "owner", 3), member("me", "viewer", 2)],
            "p-chat": [member("me", "owner", 40)],
            "p-arch": [member("kp", "owner", 100), member("me", "engineer", 99), member("dv", "engineer", 98)],
            "p-gone": [member("oi", "owner", 150)],
        }
        self.invites = {"p-rd1": [{"id": "inv-1", "email_masked": "s***@mai.ru", "role": "viewer", "invited_by": U[owner], "expires_at": ago(days=-5), "created_at": ago(days=2)}]} if not empty else {}
        self.objects = {} if empty else {
            "p-rd1": [
                {"object_id": "c-chamber", "kind": "conversation", "title": "Камера сгорания ЖРД 2 кН", "author": U["me"], "added_by": U["me"], "added_at": ago(days=20)},
                {"object_id": "c-head", "kind": "conversation", "title": "Форсуночная головка, 19 форсунок", "author": U["dv"], "added_by": U["dv"], "added_at": ago(days=6)},
            ],
            "p-stand": [], "p-cube": [], "p-chat": [],
            "p-arch": [{"object_id": "c-chamber", "kind": "conversation", "title": "Камера сгорания ЖРД 2 кН", "author": U["me"], "added_by": U["me"], "added_at": ago(days=95)},
                       {"object_id": "c-dv", "kind": "conversation", "title": "Расчёт охлаждения", "author": U["dv"], "added_by": U["dv"], "added_at": ago(days=90)}],
            "p-gone": [{"object_id": "c-nozzle", "kind": "conversation", "title": "Сопло Лаваля", "author": U["me"], "added_by": U["me"], "added_at": ago(days=140)}],
        }
        self.audit = {"p-rd1": [
            {"id": 6, "at": ago(hours=5), "actor": U["dv"], "action": "object.added", "target_type": "object", "target_id": "c-head", "details": {"title": "Форсуночная головка, 19 форсунок"}},
            {"id": 5, "at": ago(days=2), "actor": U[owner], "action": "invite.created", "target_type": "invite", "target_id": "inv-1", "details": {"email_masked": "s***@mai.ru", "role": "viewer"}},
            {"id": 4, "at": ago(days=5), "actor": U[owner], "action": "member.role_changed", "target_type": "member", "target_id": "u-oi", "details": {"role": {"from": "engineer", "to": "viewer"}}},
            {"id": 3, "at": ago(days=12), "actor": U[owner], "action": "member.added", "target_type": "member", "target_id": "u-oi", "details": {"handle": "oivanova", "role": "engineer"}},
            {"id": 2, "at": ago(days=20), "actor": U["me"], "action": "object.added", "target_type": "object", "target_id": "c-chamber", "details": {"title": "Камера сгорания ЖРД 2 кН"}},
            {"id": 1, "at": ago(days=39), "actor": U[owner], "action": "project.created", "target_type": "project", "target_id": "p-rd1", "details": {}},
        ]}
        self.invite_tokens = {"tok-ok": {"project": "p-stand", "role": "engineer", "expires_at": ago(days=-6)}, "tok-old": None}

    # ---- helpers
    def page_of(self, route, items, q):
        """Курсор как в API: next_cursor, пока есть ещё записи; в моке курсор — смещение"""
        self.pages.append((route.request.url.split("?")[0].split("/api")[-1], (q.get("cursor") or [None])[0]))
        limit = int((q.get("limit") or ["50"])[0])
        off = int((q.get("cursor") or ["0"])[0])
        rest = items[off:off + limit]
        return self.ok(route, {"items": rest, "next_cursor": str(off + limit) if off + limit < len(items) else None})

    def my(self, pid):
        return next((m["role"] for m in self.members.get(pid, []) if m["user"]["id"] == ME["id"]), None)

    def view(self, pid):
        p = self.projects[pid]
        role = self.my(pid)
        return {**p, "my_role": role, "role": role, "members_count": len(self.members[pid]), "objects_count": len(self.objects[pid]), "files_count": self.files.get(pid, 0)}

    def forbid(self, route, action):
        return route.fulfill(status=403, content_type="application/json", body=json.dumps({"detail": {"code": "project_forbidden", "message": "Недостаточно прав", "action": action}}))

    def log_audit(self, pid, action, details, target_type="project", target_id=None):
        items = self.audit.setdefault(pid, [])
        items.insert(0, {"id": (items[0]["id"] + 1) if items else 1, "at": ago(seconds=1), "actor": U["me"], "action": action, "target_type": target_type,
                         "target_id": target_id or pid, "details": details})

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = parse_qs(url.query)
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        body = json.loads(req.post_data) if req.post_data else None
        if path == "/users/me" and authed and req.method == "GET":
            return self.ok(route, self.me)
        if path == "/users/me/handle" and req.method == "PATCH":
            self.reqs.append((req.method, path, body))
            h = (body or {}).get("handle", "")
            if not re.fullmatch(r"[a-z0-9_]{3,20}", h):
                return self.err(route, 422, "handle_invalid")
            if h in ("kpetrova", "dvolkov"):
                return self.err(route, 409, "handle_taken")
            prev = self.me["handle"]
            self.me.update(handle=h, handle_change_available=False)
            return self.ok(route, {"handle": h, "previous": prev, "redirect_until": ago(days=-90), "handle_change_available": False})
        if path == "/users/me/project-objects" and req.method == "GET":
            self.reqs.append((req.method, path, None))
            items = [{"object_id": o["object_id"], "title": o["title"], "added_at": o["added_at"],
                      "project": {"id": pid, "title": self.projects[pid]["title"], "status": self.projects[pid]["status"]}, "member": bool(self.my(pid))}
                     for pid, objs in self.objects.items() if pid in self.projects for o in objs if o["author"] and o["author"]["id"] == ME["id"]]
            return self.ok(route, {"items": sorted(items, key=lambda x: x["added_at"], reverse=True)})
        if path.startswith("/projects") or path.startswith("/project-invites") or path.startswith("/user-files"):
            self.reqs.append((req.method, path + ("?" + url.query if url.query else ""), body))
            if not authed:
                return self.err(route, 401, "auth_required")
            return self.projects_api(route, req.method, path, q, body or {})
        return super().handle(route)

    def projects_api(self, route, method, path, q, body):
        # T146 «Мои файлы» поверх того же проекта
        if path == "/user-files/formats":
            return self.ok(route, {"items": [], "max_bytes": 104857600})
        if path == "/user-files":
            return self.ok(route, {"items": []})
        if path == "/projects" and method == "GET":
            scope = (q.get("scope") or ["all"])[0]
            status = (q.get("status") or ["active"])[0]  # как в API: по умолчанию только активные
            ids = [pid for pid in self.projects if self.my(pid) and status in ("all", self.projects[pid]["status"])]
            if scope == "mine":
                ids = [pid for pid in ids if self.my(pid) == "owner" and self.projects[pid].get("kind") != "chat"]
            elif scope == "member":
                ids = [pid for pid in ids if self.my(pid) != "owner"]
            return self.page_of(route, [self.view(pid) for pid in ids], q)
        if path == "/projects" and method == "POST":
            title = (body.get("title") or "").strip()
            if not title or (body.get("starts_on") and body.get("ends_on") and body["ends_on"] < body["starts_on"]):
                return self.err(route, 422, "validation")
            pid = f"p-new{len(self.projects)}"
            self.projects[pid] = {"id": pid, "title": title, "description": body.get("description"), "starts_on": body.get("starts_on"), "ends_on": body.get("ends_on"),
                                  "status": "active", "owner": U["me"], "created_at": ago(seconds=1), "updated_at": ago(seconds=1)}
            self.members[pid] = [member("me", "owner", 0)]
            self.objects[pid] = []
            self.audit[pid] = []
            self.log_audit(pid, "project.created", {"title": title})
            return self.ok(route, self.view(pid), status=201)
        m = re.fullmatch(r"/project-invites/([^/]+)(/accept)?", path)
        if m:
            tok = m.group(1)
            if tok not in self.invite_tokens:
                return self.err(route, 404, "invite_not_found")
            inv = self.invite_tokens[tok]
            if inv is None:
                return self.err(route, 410, "invite_expired")
            if m.group(2):
                self.members[inv["project"]].append(member("me", inv["role"], 0))
                self.log_audit(inv["project"], "member.added", {"role": inv["role"], "via": "invite"}, "member", ME["id"])
                return self.ok(route, self.view(inv["project"]))
            p = self.projects[inv["project"]]
            return self.ok(route, {"project": {"id": p["id"], "title": p["title"]}, "role": inv["role"], "invited_by": p["owner"], "expires_at": inv["expires_at"]})

        m = re.fullmatch(r"/projects/([^/]+)(?:/([a-z]+))?(?:/([^/]+))?", path)
        # автор отзывает свой объект всегда: без членства и в архиве (f33efe3)
        if m and method == "DELETE" and m.group(2) == "objects" and m.group(1) in self.projects:
            pid0 = m.group(1)
            own = next((o for o in self.objects.get(pid0, []) if o["object_id"] == m.group(3) and o["author"] and o["author"]["id"] == ME["id"]), None)
            if own:
                self.objects[pid0].remove(own)
                self.log_audit(pid0, "object.removed", {"by": "author" if self.my(pid0) else "author_outside"}, "object", own["object_id"])
                return self.ok(route, None)
        if not m or m.group(1) not in self.projects or not self.my(m.group(1)):
            return self.err(route, 404, "project_not_found")
        pid, part, sub = m.group(1), m.group(2), m.group(3)
        role = self.my(pid)
        leaving = part == "members" and method == "DELETE" and sub == ME["id"]
        if self.projects[pid]["status"] == "archived" and method != "GET" and part in ("members", "invites", "objects", "transfer") and not leaving:
            return self.err(route, 409, "project_archived")
        if part is None:
            if method == "GET":
                return self.ok(route, self.view(pid))
            if method == "PATCH":
                if "title" in body and role != "owner":
                    return self.forbid(route, "project_admin")
                if role not in MANAGE:
                    return self.forbid(route, "milestones")
                changes = {k: {"from": self.projects[pid].get(k), "to": v} for k, v in body.items()
                           if k in ("title", "description", "starts_on", "ends_on") and self.projects[pid].get(k) != v}
                self.projects[pid].update({k: v for k, v in body.items() if k in ("title", "description", "starts_on", "ends_on", "status")})
                if changes:
                    self.log_audit(pid, "project.updated", changes)
                return self.ok(route, self.view(pid))
            if method == "DELETE":
                if role != "owner":
                    return self.forbid(route, "project_admin")
                if self.files.get(pid) and (q.get("cascade") or [""])[0] != "files":
                    return route.fulfill(status=409, content_type="application/json",
                                         body=json.dumps({"detail": {"code": "project_not_empty", "message": "В проекте есть файлы", "files": self.files[pid]}}))
                del self.projects[pid]
                return self.ok(route, None)
        if part == "transfer" and method == "POST":
            if role != "owner":
                return self.forbid(route, "project_admin")
            target = next(x for x in self.members[pid] if x["user"]["id"] == body.get("user_id"))
            for x in self.members[pid]:
                if x["user"]["id"] == ME["id"]:
                    x["role"] = "architect"
            target["role"] = "owner"
            self.projects[pid]["owner"] = target["user"]
            self.log_audit(pid, "project.ownership_transferred", {"from": ME["id"], "to": target["user"]["id"]})
            return self.ok(route, self.view(pid))
        if part == "members":
            if method == "GET" and sub is None:
                return self.ok(route, {"items": self.members[pid], "invites": self.invites.get(pid, []) if role in MANAGE else []})
            if role not in MANAGE:
                return self.forbid(route, "members_manage")
            if method == "POST":
                r = body.get("role")
                if r not in ASSIGNABLE or bool(body.get("handle")) == bool(body.get("email")):
                    return self.err(route, 422, "validation")
                if len(self.members[pid]) >= self.max_members:  # как в API: число — в message, поля limit нет
                    return self.err(route, 409, "members_limit", f"В проекте уже {self.max_members} участников — это максимум")
                if body.get("handle"):
                    h = body["handle"]
                    if any(x["user"]["handle"] == h for x in self.members[pid]):
                        return self.err(route, 409, "already_member")
                    if h not in KNOWN:
                        return self.err(route, 404, "user_not_found")
                    new = {"user": KNOWN[h], "role": r, "added_by": U["me"], "created_at": ago(seconds=1)}
                    self.members[pid].append(new)
                    self.log_audit(pid, "member.added", {"role": r, "handle": h}, "member", KNOWN[h]["id"])
                    return self.ok(route, {"member": new}, status=201)
                email = body["email"]
                inv = {"id": f"inv-{len(self.invites.get(pid, [])) + 2}", "email_masked": email[0] + "***@" + email.split("@")[1], "role": r,
                       "invited_by": U["me"], "expires_at": ago(days=-7), "created_at": ago(seconds=1)}
                self.invites.setdefault(pid, []).append(inv)
                self.log_audit(pid, "invite.created", {"role": r, "email_masked": inv["email_masked"]}, "invite", inv["id"])
                return self.ok(route, {"invite": inv, "invite_url": "https://zapusk.io/invite/project/Qm9ZbGVzLXRva2VuLTMyLWJ5dGVz"}, status=201)
            target = next((x for x in self.members[pid] if x["user"]["id"] == sub), None)
            if not target:
                return self.err(route, 404, "member_not_found")
            if target["role"] == "owner":
                return self.err(route, 409, "owner_required")
            if method == "PATCH":
                if body.get("role") not in ASSIGNABLE:
                    return self.err(route, 422, "validation")
                old, target["role"] = target["role"], body["role"]
                self.log_audit(pid, "member.role_changed", {"role": {"from": old, "to": body["role"]}}, "member", sub)
                return self.ok(route, target)
            if method == "DELETE":
                self.members[pid].remove(target)
                self.log_audit(pid, "member.removed", {"role": target["role"]}, "member", sub)
                return self.ok(route, None)
        if part == "invites" and method == "DELETE":
            if role not in MANAGE:
                return self.forbid(route, "members_manage")
            self.invites[pid] = [i for i in self.invites.get(pid, []) if i["id"] != sub]
            return self.ok(route, None)
        if part == "objects":
            if method == "GET":
                return self.page_of(route, self.objects[pid], q)
            if method == "POST":
                if role not in ("owner", "architect", "engineer"):
                    return self.forbid(route, "objects_include")
                oid = body.get("object_id")
                if any(o["object_id"] == oid for o in self.objects[pid]):
                    return self.err(route, 409, "object_already_in_project")
                conv = next((c for c in self.convs() if c["id"] == oid), None)
                if not conv:
                    return self.err(route, 404, "object_not_found")
                obj = {"object_id": oid, "kind": "conversation", "title": conv["title"], "author": U["me"], "added_by": U["me"], "added_at": ago(seconds=1)}
                self.objects[pid].append(obj)
                self.log_audit(pid, "object.added", {"title": conv["title"]}, "object", oid)
                return self.ok(route, obj, status=201)
            if method == "DELETE":
                obj = next((o for o in self.objects[pid] if o["object_id"] == sub), None)
                if not obj:
                    return self.err(route, 404, "object_not_found")
                mine = obj["author"]["id"] == ME["id"] or obj["added_by"]["id"] == ME["id"]
                author = obj["author"] and obj["author"]["id"] == ME["id"]  # автор исключает свой объект при любой роли (v2)
                if not (author or role in MANAGE or (role == "engineer" and mine)):
                    return self.forbid(route, "objects_include")
                self.objects[pid].remove(obj)
                self.log_audit(pid, "object.removed", {}, "object", sub)
                return self.ok(route, None)
        if part == "audit" and method == "GET":
            if role not in ("owner", "architect", "auditor"):
                return self.forbid(route, "audit_view")
            return self.page_of(route, self.audit.get(pid, []), q)
        return self.err(route, 404, "not_found")


def new_page(browser, mock, width=1440, height=900, dark=False, lang="ru"):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block",
                              device_scale_factor=2 if width < 500 else 1)
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(ME, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return page, errors


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p, span, h1, h2, h3, a, button, label, li, dt, dd')].filter(e => {
        const s = getComputedStyle(e);
        if (!e.offsetParent || !e.textContent.trim() || e.closest('[aria-hidden=true], .sr-only, nav, aside')) return false;
        if (s.position === 'absolute' && e.offsetWidth <= 1 && e.offsetHeight <= 1) return false;  // max-sm:sr-only и т. п.
        const clip = s.overflow !== 'visible' || s.textOverflow === 'ellipsis';
        return clip && !s.textOverflow.includes('ellipsis') && !s.webkitLineClamp?.match(/\\d/) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && e.clientWidth > 0;
      }).map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, f"обрезанный текст: {bad}"
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"


def shot(page, name):
    page.wait_for_timeout(500)
    no_clip(page)
    # Прокрутка внутри <main>: на время снимка растягиваем окно по высоте содержимого
    h = page.evaluate("Math.max(...[...document.querySelectorAll('main')].map(m => m.scrollHeight)) + 120")
    vp = page.viewport_size
    page.set_viewport_size({"width": vp["width"], "height": max(vp["height"], min(h, 4000))})
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
    page.set_viewport_size(vp)
    print("saved", OUT / f"{name}.png")


def open_project(page, pid="p-rd1", tab=None):
    page.goto(BASE_ON + f"/projects/{pid}" + (f"?tab={tab}" if tab else ""))
    expect(page.get_by_test_id("project-header")).to_be_visible(timeout=15000)


def check_role(browser, role):
    mock = ProjectsMock(role)
    page, errors = new_page(browser, mock)
    open_project(page)
    header = page.get_by_test_id("project-header")
    expect(header.locator(f"[data-role-badge={role}]")).to_be_visible()
    expect(page.get_by_test_id("project-owner")).to_contain_text("@asmirnov" if role == "owner" else "@kpetrova")
    expect(header.locator("[data-action=edit]")).to_have_count(1 if role in MANAGE else 0)
    expect(header.locator("[data-action=delete-project]")).to_have_count(1 if role == "owner" else 0)
    tabs = page.get_by_role("tab")
    expect(page.locator("[data-tab=journal]")).to_have_count(1 if role in ("owner", "architect", "auditor") else 0)
    expect(page.locator("[data-tab=links]")).to_have_count(1 if role in MANAGE else 0)  # P5: links_manage
    expect(page.locator("[data-tab=files]")).to_have_count(1)  # сборка проектов идёт с VITE_USER_FILES_ENABLED: «Файлы» видят все роли
    expect(tabs).to_have_count((5 if role in ("owner", "architect", "auditor") else 4) + (1 if role in MANAGE else 0))
    expect(page.locator("[data-tab=tasks]")).to_have_count(1)  # P4: «Задачи» видят все роли
    for hidden in ("Этапы", "Ядро", "Чат", "Ассистент"):
        expect(page.get_by_role("tab", name=hidden)).to_have_count(0)

    # Объекты
    expect(page.get_by_test_id("project-object")).to_have_count(2)
    expect(page.locator("[data-action=add-object]")).to_have_count(1 if role in ("owner", "architect", "engineer") else 0)
    own = page.locator("[data-testid=project-object][data-object=c-chamber]")
    other = page.locator("[data-testid=project-object][data-object=c-head]")
    expect(own.locator("[data-action=remove-object]")).to_have_count(1)  # автор исключает свой объект при любой роли (v2)
    expect(other.locator("[data-action=remove-object]")).to_have_count(1 if role in MANAGE else 0)
    expect(other.locator("[data-readonly]")).to_be_visible()  # чужой объект — только чтение
    expect(own.locator("[data-action=open]")).to_be_visible()  # свой — открыть в Лаборатории

    # Участники
    page.locator("[data-tab=members]").click()
    expect(page.get_by_test_id("project-member")).to_have_count(5)
    expect(page.get_by_test_id("invite-form")).to_have_count(1 if role in MANAGE else 0)
    expect(page.get_by_test_id("members-readonly")).to_have_count(0 if role in MANAGE else 1)
    owner_row = page.locator("[data-testid=project-member][data-role=owner]")
    expect(owner_row.locator("select")).to_have_count(0)
    expect(owner_row.locator("[data-action=remove-member]")).to_have_count(0)
    dv = page.locator("[data-testid=project-member][data-handle=dvolkov]")
    expect(dv.locator("select")).to_have_count(1 if role in MANAGE else 0)
    expect(dv.locator("[data-action=remove-member]")).to_have_count(1 if role in MANAGE else 0)
    expect(dv.locator("[data-action=transfer]")).to_have_count(1 if role == "owner" else 0)
    expect(page.get_by_test_id("project-invite")).to_have_count(1 if role in MANAGE else 0)
    me_row = page.locator("[data-testid=project-member][data-handle=asmirnov]")
    expect(me_row.locator("select")).to_have_count(0)  # свою роль не меняют
    expect(me_row.locator("[data-action=leave]")).to_have_count(0 if role == "owner" else 1)
    if role == "architect":
        options = dv.locator("select option")
        expect(options).to_have_count(4)  # owner не назначается
    if role in ("owner", "architect", "auditor"):
        page.locator("[data-tab=journal]").click()
        expect(page.get_by_test_id("project-journal").locator("li")).to_have_count(6)
        expect(page.get_by_test_id("project-journal")).to_contain_text("сменил(а) роль @oivanova: инженер → наблюдатель")
    else:
        page.goto(BASE_ON + "/projects/p-rd1?tab=journal")  # прямой адрес — вкладки нет, открываются объекты
        expect(page.get_by_test_id("project-object")).to_have_count(2)
        assert not any("/audit" in r[1] for r in mock.reqs), mock.reqs
    assert not errors, errors
    page.context.close()
    print(f"OK 4: роль {role}")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Без флага
        mock = ProjectsMock()
        page, errors = new_page(browser, mock)
        page.goto(BASE + "/profile")
        page.wait_for_load_state("networkidle")
        expect(page.get_by_role("link", name="Проекты")).to_have_count(0)
        expect(page.get_by_test_id("to-project")).to_have_count(0)
        expect(page.get_by_test_id("my-handle")).to_have_count(0)
        page.goto(BASE + "/projects")
        page.wait_for_load_state("networkidle")
        expect(page.get_by_test_id("project-card")).to_have_count(0)
        assert not [r for r in mock.reqs if r[1].startswith(("/projects", "/users/me/project-objects"))], mock.reqs
        assert not errors, errors
        page.context.close()
        print("OK 1: без флага — ни меню, ни страниц, ни запросов")

        if not BASE_ON:
            print("skip: SITE_E2E_URL_PROJECTS не задан")
            browser.close()
            print("OK site_projects")
            return

        # 2. Меню и списки
        mock = ProjectsMock()
        page, errors = new_page(browser, mock)
        page.goto(BASE_ON + "/lab")
        side = page.locator("aside").first
        link = side.get_by_role("link", name="Проекты", exact=True)
        expect(link.first).to_be_visible(timeout=15000)
        expect(page.get_by_test_id("projects-subnav")).to_have_count(0)
        expect(side).to_contain_text("Недавние объекты")
        link.first.click()
        sub = page.get_by_test_id("projects-subnav")
        expect(sub.get_by_role("link")).to_have_text(["Мои проекты", "Где я участник", "Создать проект"])
        expect(sub.get_by_role("link", name="Мои проекты")).to_have_attribute("aria-current", "page")
        expect(page.get_by_test_id("project-card")).to_have_count(1)
        expect(page.get_by_test_id("project-card").first).to_contain_text("Двигатель РД-1")
        expect(page.get_by_test_id("project-card").locator("[data-role-badge]")).to_have_count(0)  # свой проект — роль не пишем
        shot(page, "p2-list-ru-1440-light")
        sub.get_by_role("link", name="Где я участник").click()
        expect(page).to_have_url(re.compile(r"/projects\?tab=member$"))
        expect(page.get_by_test_id("project-card")).to_have_count(3)
        expect(page.get_by_test_id("project-card").last).to_have_attribute("data-project", "p-arch")  # архивный — в конце
        expect(page.get_by_test_id("project-card").last).to_contain_text("В архиве")
        expect(page.locator("[data-project=p-stand] [data-role-badge=engineer]")).to_be_visible()
        expect(page.locator("[data-project=p-cube] [data-role-badge=viewer]")).to_be_visible()
        assert any(r[1].startswith("/projects?scope=mine") for r in mock.reqs) and any(r[1].startswith("/projects?scope=member") for r in mock.reqs), mock.reqs
        assert not errors, errors
        page.context.close()
        print("OK 2: меню и списки")

        # 3. Мастер создания
        mock = ProjectsMock(empty=True)
        page, errors = new_page(browser, mock)
        page.goto(BASE_ON + "/projects")
        expect(page.get_by_test_id("projects-empty")).to_be_visible(timeout=15000)
        page.get_by_test_id("project-create").click()
        expect(page).to_have_url(re.compile(r"/projects/new$"))
        page.get_by_role("button", name="Далее").click()
        expect(page.get_by_role("alert")).to_have_text("Укажите название проекта.")
        page.get_by_label("Название").fill("Турбонасосный агрегат ТНА-2")
        page.get_by_label("Описание").fill("Крыльчатка, корпус и вал. Расчёт на 12 000 об/мин.")
        shot(page, "p2-wizard-1-ru-1440-light")
        page.get_by_role("button", name="Далее").click()
        page.get_by_label("Начало").fill("2026-12-15")
        page.get_by_label("Окончание").fill("2026-12-01")
        page.get_by_test_id("wizard-submit").click()
        expect(page.get_by_role("alert")).to_have_text("Окончание не может быть раньше начала.")
        page.get_by_label("Окончание").fill("2027-04-30")
        expect(page.get_by_test_id("wizard-summary")).to_contain_text("Турбонасосный агрегат ТНА-2")
        shot(page, "p2-wizard-2-ru-1440-light")
        page.get_by_test_id("wizard-submit").click()
        expect(page.get_by_test_id("project-header")).to_contain_text("Турбонасосный агрегат ТНА-2", timeout=10000)
        post = [r for r in mock.reqs if r[0] == "POST" and r[1] == "/projects"]
        assert post and post[0][2] == {"title": "Турбонасосный агрегат ТНА-2", "description": "Крыльчатка, корпус и вал. Расчёт на 12 000 об/мин.",
                                       "starts_on": "2026-12-15", "ends_on": "2027-04-30"}, post
        expect(page.get_by_test_id("objects-empty")).to_be_visible()
        assert not errors, errors
        page.context.close()
        print("OK 3: мастер создания")

        # 4. Роли
        for role in ("owner", "architect", "engineer", "viewer", "auditor"):
            check_role(browser, role)

        # 5. Владелец: участники
        mock = ProjectsMock("owner")
        page, errors = new_page(browser, mock)
        page.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE_ON)
        open_project(page, tab="members")
        shot(page, "p2-members-ru-1440-light")
        form = page.get_by_test_id("invite-form")
        who = form.get_by_label("@id или почта")
        who.fill("@a")
        form.get_by_role("button", name="Пригласить").click()
        expect(page.get_by_role("alert").first).to_have_text("От 3 до 20 символов: латинские буквы, цифры и «_».")
        who.fill("@nobody_here")
        form.get_by_role("button", name="Пригласить").click()
        expect(page.get_by_role("alert").first).to_have_text("Пользователь с таким @id не найден.")
        who.fill("@Igor_Test")
        sb_pick(page, form.get_by_label("Роль"), "architect")  # свой список мышью
        form.get_by_role("button", name="Пригласить").click()
        expect(page.get_by_test_id("invite-added")).to_have_text("@igor_test добавлен в проект как архитектор.")
        expect(page.get_by_test_id("project-member")).to_have_count(6)
        assert ("POST", "/projects/p-rd1/members", {"handle": "igor_test", "role": "architect"}) in mock.reqs, mock.reqs
        who.fill("s.orlova@mai.ru")
        form.get_by_label("Роль").select_option("engineer")
        expect(form.get_by_role("button", name="Создать ссылку")).to_be_visible()
        form.get_by_role("button", name="Создать ссылку").click()
        link = page.get_by_test_id("invite-link")
        expect(link).to_contain_text("Она показывается один раз")
        expect(link.get_by_label("Ссылка-приглашение")).to_have_value("https://zapusk.io/invite/project/Qm9ZbGVzLXRva2VuLTMyLWJ5dGVz")
        link.get_by_role("button", name="Скопировать ссылку").click()
        expect(link.get_by_role("button", name="Скопировано")).to_be_visible()
        assert page.evaluate("navigator.clipboard.readText()") == "https://zapusk.io/invite/project/Qm9ZbGVzLXRva2VuLTMyLWJ5dGVz"
        assert ("POST", "/projects/p-rd1/members", {"email": "s.orlova@mai.ru", "role": "engineer"}) in mock.reqs, mock.reqs
        expect(page.get_by_test_id("project-invite")).to_have_count(2)
        shot(page, "p2-invite-link-ru-1440-light")
        # смена роли
        dv = page.locator("[data-testid=project-member][data-handle=dvolkov]")
        sb_pick(page, dv.locator("select"), "viewer", focus=False)
        expect(page.locator("[data-testid=project-member][data-handle=dvolkov]")).to_have_attribute("data-role", "viewer")
        assert ("PATCH", "/projects/p-rd1/members/u-dv", {"role": "viewer"}) in mock.reqs, mock.reqs
        # удаление с подтверждением
        oi = page.locator("[data-testid=project-member][data-handle=oivanova]")
        oi.locator("[data-action=remove-member]").click()
        expect(oi.get_by_test_id("member-confirm")).to_contain_text("Убрать @oivanova из проекта?")
        oi.get_by_role("button", name="Отмена").click()
        expect(oi.get_by_test_id("member-confirm")).to_have_count(0)
        oi.locator("[data-action=remove-member]").click()
        oi.get_by_test_id("member-confirm").get_by_role("button", name="Убрать", exact=True).click()
        expect(page.locator("[data-testid=project-member][data-handle=oivanova]")).to_have_count(0)
        assert ("DELETE", "/projects/p-rd1/members/u-oi", None) in mock.reqs, mock.reqs
        # отзыв приглашения
        page.get_by_test_id("project-invite").first.get_by_role("button", name="Отозвать приглашение").click()
        expect(page.get_by_test_id("project-invite")).to_have_count(1)
        # передача владения
        kp = page.locator("[data-testid=project-member][data-handle=kpetrova]")
        kp.locator("[data-action=transfer]").click()
        expect(kp.get_by_test_id("member-confirm")).to_contain_text("Вы станете архитектором")
        kp.get_by_test_id("member-confirm").get_by_role("button", name="Передать").click()
        expect(page.locator("[data-testid=project-member][data-handle=kpetrova]")).to_have_attribute("data-role", "owner")
        expect(page.get_by_test_id("project-header").locator("[data-role-badge=architect]")).to_be_visible()
        expect(page.locator("[data-action=transfer]")).to_have_count(0)
        expect(page.get_by_test_id("project-header").locator("[data-action=delete-project]")).to_have_count(0)
        # журнал отражает действия
        page.locator("[data-tab=journal]").click()
        expect(page.get_by_test_id("project-journal")).to_contain_text("передал(а) владение @kpetrova")
        journal = page.get_by_test_id("project-journal")
        expect(journal).to_contain_text("добавил(а) @igor_test как архитектор")
        # в role_changed / removed нет handle — @id берётся по target_id из участников и прежних записей
        expect(journal).to_contain_text("сменил(а) роль @dvolkov: инженер → наблюдатель")
        expect(journal).to_contain_text("убрал(а) @oivanova (наблюдатель) из проекта")
        expect(journal).to_contain_text("сменил(а) роль @oivanova: инженер → наблюдатель")
        shot(page, "p2-journal-ru-1440-light")
        assert not errors, errors
        page.context.close()
        print("OK 5: участники — @id, почта, роль, удаление, отзыв, передача")

        # 5б. Объекты: убрать с подтверждением, добавить свой с вкладки
        mock = ProjectsMock("owner")
        page, errors = new_page(browser, mock)
        open_project(page)
        head = page.locator("[data-testid=project-object][data-object=c-head]")
        head.locator("[data-action=remove-object]").click()
        expect(head.get_by_test_id("remove-object-confirm")).to_contain_text("Сам объект останется у автора")
        head.get_by_test_id("remove-object-confirm").get_by_role("button", name="Убрать", exact=True).click()
        expect(page.get_by_test_id("project-object")).to_have_count(1)
        page.locator("[data-action=add-object]").click()
        pick = page.get_by_test_id("pick-object")
        expect(pick.locator("[data-pick=c-chamber]")).to_have_count(0)  # уже в проекте
        pick.locator("[data-pick=c-nozzle]").click()
        expect(page.get_by_test_id("project-object")).to_have_count(2)
        assert ("POST", "/projects/p-rd1/objects", {"object_id": "c-nozzle"}) in mock.reqs, mock.reqs
        # object.removed приходит без title — название из более ранней записи object.added
        page.locator("[data-tab=journal]").click()
        expect(page.get_by_test_id("project-journal")).to_contain_text("убрал(а) объект «Форсуночная головка, 19 форсунок»")
        # удаление проекта с файлами T146: сразу, ?cascade=files (v2)
        header = page.get_by_test_id("project-header")
        header.locator("[data-action=delete-project]").click()
        expect(header.get_by_test_id("delete-project-confirm")).to_contain_text("вместе с файлами (2)")
        header.get_by_test_id("delete-project-confirm").get_by_role("button", name="Удалить", exact=True).click()
        expect(page).to_have_url(re.compile(r"/projects$"))
        assert ("DELETE", "/projects/p-rd1?cascade=files", None) in mock.reqs, mock.reqs
        assert not errors, errors
        page.context.close()
        print("OK 5б: объекты — убрать и добавить; удаление проекта с файлами")

        # 6. «В проект» в «Моих объектах»
        mock = ProjectsMock("owner")
        page, errors = new_page(browser, mock)
        page.goto(BASE_ON + "/profile")
        btn = page.get_by_role("button", name="Добавить «Сопло Лаваля 1:8» в проект")
        expect(btn).to_be_visible(timeout=15000)
        btn.click()
        modal = page.get_by_test_id("to-project-modal")
        # p-cube — роль viewer, добавлять нельзя; p-rd1 — owner, p-stand — engineer
        expect(modal.get_by_test_id("to-project-option")).to_have_count(2)
        expect(modal.locator("[data-project=p-chat]")).to_have_count(0)  # «Файлы из чатов» из scope=all не предлагается
        expect(modal.locator("[data-project=p-cube]")).to_have_count(0)
        expect(modal.get_by_role("button", name="Добавить", exact=True)).to_be_disabled()
        modal.locator("[data-project=p-stand]").click()
        shot(page, "p2-to-project-ru-1440-light")
        modal.get_by_role("button", name="Добавить", exact=True).click()
        expect(modal).to_contain_text("Объект добавлен в проект «Стенд огневых испытаний».")
        assert ("POST", "/projects/p-stand/objects", {"object_id": "c-nozzle"}) in mock.reqs, mock.reqs
        modal.get_by_role("button", name="Закрыть").click()
        page.get_by_role("button", name="Добавить «Камера сгорания ЖРД 2 кН» в проект").click()
        page.get_by_test_id("to-project-modal").locator("[data-project=p-rd1]").click()
        page.get_by_test_id("to-project-modal").get_by_role("button", name="Добавить", exact=True).click()
        expect(page.get_by_test_id("to-project-modal").get_by_role("alert")).to_have_text("Этот объект уже есть в проекте.")
        page.keyboard.press("Escape")
        expect(page.get_by_test_id("to-project-modal")).to_have_count(0)
        # 8. @id в профиле
        expect(page.get_by_test_id("my-handle")).to_have_text("@asmirnov")
        page.locator("[data-edit=handle]").click()
        f = page.get_by_test_id("handle-form")
        f.get_by_label("Новый @id").fill("kpetrova")
        f.get_by_role("button", name="Сохранить").click()
        expect(f).to_contain_text("@id меняется только один раз")
        f.get_by_role("button", name="Да, сменить").click()
        expect(f).to_contain_text("Этот @id уже занят.")
        f.get_by_label("Новый @id").fill("a_smirnov")
        f.get_by_role("button", name="Сохранить").click()
        f.get_by_role("button", name="Да, сменить").click()
        expect(page.get_by_test_id("my-handle")).to_have_text("@a_smirnov")
        expect(page.locator("[data-edit=handle]")).to_have_count(0)  # второй раз нельзя
        expect(page.get_by_role("status").filter(has_text="старый @asmirnov")).to_be_visible()
        assert ("PATCH", "/users/me/handle", {"handle": "a_smirnov"}) in mock.reqs, mock.reqs
        assert not errors, errors
        page.context.close()
        print("OK 6, 8: «В проект» и @id в профиле")

        # 7. Приглашение по ссылке
        mock = ProjectsMock("owner")
        mock.members["p-stand"] = [member("kp", "owner", 10)]
        page, errors = new_page(browser, mock)
        page.goto(BASE_ON + "/invite/project/tok-ok")
        card = page.get_by_test_id("project-invite-page")
        expect(card).to_contain_text("@kpetrova приглашает вас в проект", timeout=15000)
        expect(card).to_contain_text("Стенд огневых испытаний")
        expect(card).to_contain_text("Роль: Инженер")
        shot(page, "p2-invite-page-ru-1440-light")
        card.get_by_role("button", name="Принять приглашение").click()
        expect(page).to_have_url(re.compile(r"/projects/p-stand$"))
        expect(page.get_by_test_id("project-header").locator("[data-role-badge=engineer]")).to_be_visible()
        page.goto(BASE_ON + "/project-invites/tok-old")
        expect(page.get_by_test_id("project-invite-page")).to_contain_text("Срок приглашения истёк", timeout=15000)
        assert not errors, errors
        page.context.close()
        print("OK 7: приглашение по ссылке")

        # 9. T146 «Мои файлы» на общем проекте: auditor — чтение, engineer — загрузка
        for role, can_upload in (("auditor", False), ("engineer", True)):
            mock = ProjectsMock(role)
            mock.members = {"p-rd1": mock.members["p-rd1"]}
            mock.projects = {"p-rd1": mock.projects["p-rd1"]}
            page, errors = new_page(browser, mock)
            page.goto(BASE_ON + "/account/knowledge")
            expect(page.locator("[data-project-bar]")).to_be_visible(timeout=15000)
            # один h1 «Мои файлы» (sr-only: видимый заголовок — в шапке)
            expect(page.locator("h1")).to_have_count(1)
            expect(page.locator("h1")).to_have_text("Мои файлы")
            page.locator("[data-project-bar] select").select_option("p-rd1")  # чужой проект не выбирается по умолчанию
            expect(page.locator("[data-dropzone]")).to_have_count(1 if can_upload else 0)
            if not can_upload:
                expect(page.get_by_text("У вас доступ только для чтения")).to_be_visible()
            assert not errors, errors
            page.context.close()
        print("OK 9: «Мои файлы» — роли P1")

        # 11. «Мои объекты в проектах»: отзыв без членства и в архиве; архив — участники только на чтение
        mock = ProjectsMock("owner")
        page, errors = new_page(browser, mock)
        page.goto(BASE_ON + "/profile")
        block = page.get_by_test_id("my-project-objects")
        expect(block).to_be_visible(timeout=15000)
        rows = block.get_by_test_id("my-project-object")
        expect(rows).to_have_count(3)
        gone = block.locator("[data-testid=my-project-object][data-project=p-gone]")
        expect(gone).to_contain_text("Вы больше не участник")
        expect(gone.get_by_role("link")).to_have_count(0)  # в чужой проект не перейти
        expect(block.locator("[data-testid=my-project-object][data-project=p-arch]")).to_contain_text("В архиве")
        expect(block.locator("[data-testid=my-project-object][data-project=p-rd1]").get_by_role("link", name="Двигатель РД-1 для студенческой ракеты")).to_be_visible()
        block.scroll_into_view_if_needed()
        page.wait_for_timeout(500)
        block.screenshot(path=str(OUT / "p2-my-objects-ru-1440-light.png"))
        vp0 = page.viewport_size
        page.set_viewport_size({"width": 390, "height": 844})
        block.scroll_into_view_if_needed()
        page.wait_for_timeout(500)
        no_clip(page)
        block.screenshot(path=str(OUT / "p2-my-objects-ru-390-light.png"))
        page.set_viewport_size(vp0)
        gone.locator("[data-action=withdraw]").click()
        expect(gone.get_by_test_id("withdraw-confirm")).to_contain_text("Участники перестанут его видеть")
        gone.get_by_test_id("withdraw-confirm").get_by_role("button", name="Отмена").click()
        gone.locator("[data-action=withdraw]").click()
        gone.get_by_test_id("withdraw-confirm").get_by_role("button", name="Убрать", exact=True).click()
        expect(rows).to_have_count(2)
        assert ("DELETE", "/projects/p-gone/objects/c-nozzle", None) in mock.reqs, mock.reqs
        assert mock.audit["p-gone"][0]["details"] == {"by": "author_outside"}, mock.audit["p-gone"]
        # архив: свой объект убрать можно, чужой — нет; участников не менять, но выйти можно
        block.locator("[data-testid=my-project-object][data-project=p-arch]").get_by_role("link").click()
        expect(page.get_by_test_id("project-header")).to_be_visible(timeout=15000)
        own = page.locator("[data-testid=project-object][data-object=c-chamber]")
        other = page.locator("[data-testid=project-object][data-object=c-dv]")
        expect(own.locator("[data-action=remove-object]")).to_have_count(1)
        expect(other.locator("[data-action=remove-object]")).to_have_count(0)
        expect(page.locator("[data-action=add-object]")).to_have_count(0)
        page.locator("[data-tab=members]").click()
        expect(page.get_by_test_id("invite-form")).to_have_count(0)
        expect(page.locator("[data-testid=project-member] select")).to_have_count(0)
        expect(page.locator("[data-testid=project-member][data-handle=asmirnov] [data-action=leave]")).to_have_count(1)
        page.locator("[data-tab=objects]").click()
        own.locator("[data-action=remove-object]").click()
        own.get_by_test_id("remove-object-confirm").get_by_role("button", name="Убрать", exact=True).click()
        expect(page.get_by_test_id("project-object")).to_have_count(1)
        assert mock.audit["p-arch"][0]["details"] == {"by": "author"}, mock.audit["p-arch"]
        # 409 project_archived от сервера показывается текстом (гонка: проект ушёл в архив, пока страница открыта)
        page.goto(BASE_ON + "/projects/p-rd1?tab=members")
        expect(page.get_by_test_id("invite-form")).to_be_visible(timeout=15000)
        mock.projects["p-rd1"]["status"] = "archived"
        form = page.get_by_test_id("invite-form")
        form.get_by_label("@id или почта").fill("@igor_test")
        form.get_by_role("button", name="Пригласить").click()
        # 409 → карточка перечитывается: форма приглашения пропадает, в шапке — пояснение про архив
        expect(page.get_by_test_id("project-archived-note")).to_contain_text("Проект в архиве: менять участников и объекты нельзя.", timeout=15000)
        expect(page.get_by_test_id("invite-form")).to_have_count(0)
        assert ("POST", "/projects/p-rd1/members", {"handle": "igor_test", "role": "engineer"}) in mock.reqs, mock.reqs[-5:]
        assert not errors, errors
        page.context.close()
        print("OK 11: «Мои объекты в проектах», отзыв без членства и в архиве, 409 project_archived")

        # 12. Курсор бэкенда: списки проектов, журнал, объекты; предел участников — число из ответа
        mock = ProjectsMock("owner")
        base = mock.projects["p-rd1"]
        for i in range(55):
            pid = f"p-x{i:02d}"
            mock.projects[pid] = {**base, "id": pid, "title": f"Стенд {i:02d}", "status": "archived" if i == 3 else "active", "created_at": ago(days=30 + i)}
            mock.members[pid] = [member("me", "owner", 0)]
            mock.objects[pid] = []
            mock.audit[pid] = []
        for i in range(70):
            mock.audit["p-rd1"].append({"id": -i, "at": ago(days=40 + i), "actor": U["me"], "action": "project.updated", "target_type": "project",
                                        "target_id": "p-rd1", "details": {"description": {"from": None, "to": f"v{i}"}}})
        page, errors = new_page(browser, mock)
        page.goto(BASE_ON + "/projects")
        cards = page.get_by_test_id("project-card")
        expect(cards).to_have_count(50, timeout=15000)
        n_mine = len([pid for pid in mock.projects if mock.my(pid) == "owner" and mock.projects[pid].get("kind") != "chat"])
        n_active = len([pid for pid in mock.projects if mock.my(pid) == "owner" and mock.projects[pid].get("kind") != "chat" and mock.projects[pid]["status"] == "active"])
        assert not [x for x in mock.pages if x[0] == "/projects" and "archived" in str(x)], mock.pages
        page.locator("[data-action=more]").click()
        expect(cards).to_have_count(n_mine)
        expect(page.locator("[data-action=more]")).to_have_count(0)
        # архивные — после всех активных
        arch = [i for i, st in enumerate(cards.evaluate_all("els => els.map(e => e.innerText.includes('В архиве'))")) if st]
        assert arch and min(arch) >= n_active, (arch, n_active)
        assert ("/projects", "50") in mock.pages, mock.pages
        page.goto(BASE_ON + "/projects/p-rd1?tab=journal")
        rows_j = page.get_by_test_id("project-journal").locator("li")
        expect(rows_j).to_have_count(50, timeout=15000)
        page.locator("[data-action=more]").click()
        expect(rows_j).to_have_count(len(mock.audit["p-rd1"]))
        expect(page.locator("[data-action=more]")).to_have_count(0)
        assert ("/projects/p-rd1/audit", "50") in mock.pages, mock.pages
        page.locator("[data-tab=members]").click()
        mock.max_members = len(mock.members["p-rd1"])
        form = page.get_by_test_id("invite-form")
        form.get_by_label("@id или почта").fill("@igor_test")
        form.get_by_role("button", name="Пригласить").click()
        expect(page.get_by_role("alert").first).to_have_text(f"В проекте уже {mock.max_members} участников — это предел.")
        assert not errors, errors
        page.context.close()
        print("OK 12: курсор в списках и журнале, предел участников из ответа")

        # 10. Языки, темы, 390
        texts = {"en": ("Projects", "My role: Owner", "Invite a member", "Objects"), "zh": ("项目", "我的角色：所有者", "邀请成员", "对象")}
        for lang, dark, width in (("ru", True, 1440), ("ru", False, 390), ("ru", True, 390), ("en", False, 1440), ("en", True, 390), ("zh", True, 1440), ("zh", False, 390)):
            mode = "dark" if dark else "light"
            mock = ProjectsMock("owner")
            page, errors = new_page(browser, mock, width=width, height=900 if width > 400 else 844, dark=dark, lang=lang)
            page.goto(BASE_ON + "/projects?tab=member")
            expect(page.get_by_test_id("project-card").first).to_be_visible(timeout=15000)
            shot(page, f"p2-list-{lang}-{width}-{mode}")
            open_project(page)
            if lang in texts:
                section, badge, invite, objects = texts[lang]
                expect(page.get_by_test_id("project-header")).to_contain_text(badge)
                expect(page.locator("[data-tab=objects]")).to_contain_text(objects)
            shot(page, f"p2-card-{lang}-{width}-{mode}")
            page.locator("[data-tab=members]").click()
            expect(page.get_by_test_id("project-member")).to_have_count(5)
            if lang in texts:
                expect(page.get_by_test_id("invite-form").locator("..")).to_contain_text(texts[lang][2])
                text = page.locator("main").inner_text()
                # кириллица допустима только в именах и названиях из данных
                data = "|".join(re.escape(s) for s in ("Двигатель РД-1 для студенческой ракеты", "Камера сгорания, сопло и форсуночная головка для двигателя тягой 2 кН. Цель — огневые испытания в марте.",
                                                        "Алексей Смирнов", "Ксения Петрова", "Дмитрий Волков", "Ольга Иванова"))
                rest = re.sub(r"(?m)^[А-ЯЁ]$", "", re.sub(data, "", text))  # инициалы в аватарах — тоже данные
                assert not re.search("[А-Яа-яЁё]", rest), rest
            shot(page, f"p2-members-{lang}-{width}-{mode}")
            if width < 500 and lang == "ru":
                page.goto(BASE_ON + "/profile")
                page.get_by_test_id("to-project").first.click()
                expect(page.get_by_test_id("to-project-option").first).to_be_visible()
                shot(page, f"p2-to-project-{lang}-{width}-{mode}")
            assert not errors, errors
            page.context.close()
        print("OK 10: en/zh, темы, 390")

        # 13. Заголовок вкладки карточки проекта: «<имя> — Проекты | ЗАПУСК», пока грузится и при 404 — «Проекты | ЗАПУСК»; noindex
        mock = ProjectsMock("owner")
        page, errors = new_page(browser, mock)
        held = []
        page.route("**/projects/p-rd1", lambda route: route.fallback() if route.request.resource_type == "document" else held.append(route))
        page.goto(BASE_ON + "/projects/p-rd1")
        page.wait_for_function("() => document.title !== ''")
        for _ in range(100):
            if held:
                break
            page.wait_for_timeout(100)
        assert held, "GET /projects/p-rd1 не перехвачен"
        page.wait_for_timeout(300)
        assert page.title() == "Проекты | ЗАПУСК", page.title()
        expect(page.get_by_text("Загрузка…")).to_be_visible()
        print("  title (загрузка):", page.title())
        page.unroute("**/projects/p-rd1")
        for r in held:
            r.fallback()
        expect(page.get_by_test_id("project-header")).to_be_visible(timeout=15000)
        expect(page).to_have_title("Двигатель РД-1 для студенческой ракеты — Проекты | ЗАПУСК")
        print("  title (проект):", page.title())
        robots = lambda: page.evaluate("() => document.querySelector('meta[name=robots]')?.content")  # noqa: E731
        assert robots() == "noindex", robots()
        page.locator("[data-tab=members]").click()
        expect(page.get_by_test_id("project-member").first).to_be_visible()
        expect(page).to_have_title("Двигатель РД-1 для студенческой ракеты — Проекты | ЗАПУСК")
        page.goto(BASE_ON + "/projects/p-none")
        expect(page.get_by_test_id("project-missing")).to_be_visible(timeout=15000)
        expect(page).to_have_title("Проекты | ЗАПУСК")
        assert robots() == "noindex", robots()
        page.get_by_role("link", name="Проекты").first.click()
        expect(page.get_by_test_id("project-card").first).to_be_visible(timeout=15000)
        expect(page).to_have_title("Проекты | ЗАПУСК")
        assert not errors, errors
        page.context.close()
        page, errors = new_page(browser, ProjectsMock("owner"), lang="en")
        open_project(page)
        expect(page).to_have_title("Двигатель РД-1 для студенческой ракеты — Projects | ZAPUSK")
        print("  title (en):", page.title())
        page.context.close()
        print("OK 13: заголовок вкладки карточки проекта")

        browser.close()
    print("OK site_projects")


if __name__ == "__main__":
    main()
