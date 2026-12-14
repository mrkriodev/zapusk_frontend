"""P3 «Сборки» (ТЗ 9.6.4): сборки в проекте на моках по контракту P3 (docs/contracts/projects_p1.md, zapusk#205).
Мок повторяет api/project_assemblies.py: состав с part_id, revision и 409 assembly_revision_conflict, missing-детали
(объект исключён — removed, диалог удалён — deleted), манифест превью с mesh_url, права ключа assemble (P3.3), журнал assembly.*.

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 &
    SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_project_assemblies.py [OUT_DIR]

Сценарии:
1. «Объекты»: сборки (kind = assembly) в общем списке — «Сборка», число деталей, «недоступно: N»; диалоги — как раньше.
2. Карточка сборки: 3D-превью из манифеста и облегчённых сеток деталей (по сетке на объект, без /download), состав с цветами,
   «×N», версия, смещение и поворот; missing без названия, no_cad — «Нет 3D-модели».
3. Новая сборка: название обязательно, детали из объектов проекта (не сборки), смещение XYZ и углы → матрица 4×4 по строкам.
4. Правка: PATCH с revision; нетронутые детали — с прежним part_id и той же матрицей; копия детали — новая (без part_id); удаление детали.
5. Конфликт: другой участник изменил сборку — 409 assembly_revision_conflict, «Перечитать» → свежие данные, повторное сохранение.
6. Ошибки: количество вне 1–1000 (до запроса); 422 assembly_transform_invalid с index — подсвечена деталь.
7. Права: инженер создаёт и меняет только свою; наблюдатель и аудитор — только смотрят; архив — только просмотр.
8. Исключение объекта делает детали missing (и снова ok после возврата); удаление сборки с подтверждением.
9. Журнал: assembly.created / updated / renamed / deleted / part_missing.
10. Задачи: к задаче и в фильтр по объекту сборки не попадают.
11. Снимки 1440 и 390, светлая и тёмная тема (и en, zh) — без обрезанного текста и горизонтальной прокрутки.
Без SITE_E2E_URL_PROJECTS сценарий пропускается.
"""
import copy
import json
import math
import re
import struct
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_projects as sp  # noqa: E402
import site_project_tasks as st  # noqa: E402
from site_mock_api import ago  # noqa: E402

BASE_ON = sp.BASE_ON
U, ME, MANAGE = sp.U, sp.ME, sp.MANAGE
I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]


def at(x=0, y=0, z=0):
    return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1]


FLIP_X = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]  # поворот 180° вокруг X


# ---------- простые сетки деталей: тела вращения вокруг Z, двоичный STL ----------
def lathe(profile, n=40):
    """profile — [(r, z), …] снизу вверх; торцы закрыты"""
    tris = []
    ring = lambda r, z: [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for i in range(n)]
    rings = [ring(r, z) for r, z in profile]
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            tris += [(a[i], a[j], b[j]), (a[i], b[j], b[i])]
    for k, (r, z) in ((0, profile[0]), (-1, profile[-1])):
        c = (0, 0, z)
        for i in range(n):
            j = (i + 1) % n
            tris.append((c, rings[k][j], rings[k][i]) if k == 0 else (c, rings[k][i], rings[k][j]))
    out = bytearray(b"\0" * 80) + struct.pack("<I", len(tris))
    for t in tris:
        out += struct.pack("<3f", 0, 0, 0) + b"".join(struct.pack("<3f", *v) for v in t) + b"\0\0"
    return bytes(out)


MESHES = {
    "c-chamber": lathe([(40, 0), (40, 120)]),
    "c-head": lathe([(44, 0), (44, 14), (30, 22)]),
    "c-nozzle": lathe([(40, 0), (14, 40), (14, 46), (36, 130)]),
}


class AsmMock(st.TasksMock):
    def __init__(self, my_role="owner", archived=False):
        super().__init__(my_role, archived=archived)
        self.mesh_hits = []
        objs = self.objects["p-rd1"]
        objs.append({"object_id": "c-nozzle", "kind": "conversation", "title": "Сопло Лаваля 2 кН", "author": U["me"], "added_by": U["me"], "added_at": ago(days=4)})
        objs.append({"object_id": "c-bolt", "kind": "conversation", "title": "Крепёж фланца", "author": U["kp"], "added_by": U["kp"], "added_at": ago(days=3)})
        self.no_cad = {"c-bolt"}
        self.titles = {o["object_id"]: o["title"] for o in objs}
        self.titles["c-old"] = "Старый вариант головки"
        mine = "me" if my_role == "owner" else "kp"
        self.assemblies = {"p-rd1": [
            {"id": "a-1", "title": "Камера ЖРД в сборе", "description": "Головка, камера сгорания и сопло — для проверки посадок перед огневыми испытаниями.",
             "revision": 3, "created_by": U[mine], "created_at": ago(days=2), "updated_at": ago(hours=6),
             "parts": [
                 {"part_id": "pt-1", "object_id": "c-head", "version": None, "transform": at(z=120), "quantity": 1},
                 {"part_id": "pt-2", "object_id": "c-chamber", "version": 2, "transform": I4, "quantity": 1},
                 {"part_id": "pt-3", "object_id": "c-nozzle", "version": None, "transform": FLIP_X, "quantity": 1},
                 {"part_id": "pt-4", "object_id": "c-bolt", "version": None, "transform": at(x=50, z=118), "quantity": 12},
                 {"part_id": "pt-5", "object_id": "c-old", "version": 1, "transform": at(z=140), "quantity": 1},
             ]},
            {"id": "a-2", "title": "Стенд: камера на раме", "description": None, "revision": 1, "created_by": U["dv"], "created_at": ago(days=1), "updated_at": ago(days=1),
             "parts": [{"part_id": "pt-21", "object_id": "c-chamber", "version": None, "transform": I4, "quantity": 1},
                       {"part_id": "pt-22", "object_id": None, "version": 1, "transform": at(z=-30), "quantity": 1}]},
        ]}
        self.seq_a = 0
        self.fail_transform = None  # index детали для 422 assembly_transform_invalid
        self.audit["p-rd1"].insert(0, {"id": 49, "at": ago(days=4), "actor": U["me"], "action": "object.added", "target_type": "object", "target_id": "c-nozzle",
                                        "details": {"title": "Сопло Лаваля 2 кН"}})
        self.audit["p-rd1"].insert(0, {"id": 50, "at": ago(days=2), "actor": U[mine], "action": "assembly.created", "target_type": "assembly", "target_id": "a-1",
                                        "details": {"title": "Камера ЖРД", "parts": 4}})
        self.audit["p-rd1"].insert(0, {"id": 51, "at": ago(hours=6), "actor": U[mine], "action": "assembly.updated", "target_type": "assembly", "target_id": "a-1",
                                        "details": {"title": {"from": "Камера ЖРД", "to": "Камера ЖРД в сборе"}}})
        self.audit["p-rd1"].insert(0, {"id": 52, "at": ago(hours=5), "actor": U[mine], "action": "assembly.updated", "target_type": "assembly", "target_id": "a-1",
                                        "details": {"description": {"from": None, "to": "…"}, "parts": {"from": 4, "to": 5}}})

    # ---- вычисления как в api/project_assemblies.py
    def present(self, pid):
        return {o["object_id"] for o in self.objects.get(pid, []) if o.get("kind") == "conversation"}

    def can_edit(self, pid, a):
        role = self.my(pid)
        return role in MANAGE or (role == "engineer" and a["created_by"] and a["created_by"]["id"] == ME["id"])

    def asm_view(self, pid, a, parts=True):
        present = self.present(pid)
        reason = lambda p: "deleted" if p["object_id"] is None else None if p["object_id"] in present else "removed"
        v = {k: a[k] for k in ("id", "title", "description", "revision", "created_by", "created_at", "updated_at")}
        v.update(parts_count=len(a["parts"]), missing_count=sum(1 for p in a["parts"] if reason(p)), can_edit=bool(self.can_edit(pid, a)))
        if parts:
            v["parts"] = [{**copy.deepcopy(p), "title": None if reason(p) else self.titles.get(p["object_id"]), "status": "missing" if reason(p) else "ok",
                           "missing_reason": reason(p)} for p in a["parts"]]
        return v

    def preview(self, pid, a):
        present = self.present(pid)
        items = []
        for p in a["parts"]:
            if p["object_id"] not in present:
                st_, ver = "missing", None
            elif p["object_id"] in self.no_cad:
                st_, ver = "no_cad", None
            else:
                st_, ver = "ok", p["version"] or 3
            items.append({"part_id": p["part_id"], "status": st_, "version": ver, "transform": p["transform"], "quantity": p["quantity"],
                          "mesh_url": f"/v1/conversations/{p['object_id']}/cad/{ver}/preview-mesh" if st_ == "ok" else None})
        return {"assembly_id": a["id"], "revision": a["revision"], "parts": items, "triangles": None}

    def view(self, pid):
        v = super().view(pid)
        v["objects_count"] = len(self.objects.get(pid, [])) + len(self.assemblies.get(pid, []))
        return v

    def bump(self, aid, title):
        """другой участник изменил сборку"""
        a = next(x for x in self.assemblies["p-rd1"] if x["id"] == aid)
        a.update(title=title, revision=a["revision"] + 1, updated_at=ago(seconds=1))

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        m = re.fullmatch(r"/conversations/([^/]+)/cad/(\d+)/preview-mesh", path)
        if m and m.group(1) in MESHES:
            self.mesh_hits.append(path)
            return route.fulfill(status=200, body=MESHES[m.group(1)], headers={"Content-Type": "model/stl"})
        return super().handle(route)

    def parts_in(self, pid, parts, old):
        present = self.present(pid)
        rows = []
        for i, p in enumerate(parts):
            t = p.get("transform", I4)
            if len(t) != 16 or self.fail_transform == i:
                return None, (422, "assembly_transform_invalid", i)
            prev = old.get(p.get("part_id"))
            keep = prev is not None and prev["object_id"] == p["object_id"]
            if p["object_id"] not in present and not keep:
                return None, (422, "assembly_part_not_in_project", i)
            rows.append({"part_id": p.get("part_id") or f"pt-n{len(rows)}-{self.seq_a}", "object_id": p["object_id"], "version": p.get("version"),
                         "transform": t, "quantity": p.get("quantity", 1)})
        return rows, None

    def fail(self, route, err):
        status, code, index = err
        return route.fulfill(status=status, content_type="application/json",
                             body=json.dumps({"detail": {"code": code, "message": "", "index": index}}))

    def projects_api(self, route, method, path, q, body):
        m = re.fullmatch(r"/projects/([^/]+)/objects", path)
        if m and method == "GET" and m.group(1) in self.assemblies and self.my(m.group(1)):
            pid = m.group(1)
            rows = [{"object_id": a["id"], "kind": "assembly", "title": a["title"], "author": a["created_by"], "added_by": a["created_by"], "added_at": a["created_at"],
                     "parts_count": len(a["parts"]), "missing_count": self.asm_view(pid, a, False)["missing_count"]} for a in self.assemblies[pid]]
            items = sorted(self.objects[pid] + rows, key=lambda o: o["added_at"], reverse=True)
            return self.page_of(route, items, q)
        m = re.fullmatch(r"/projects/([^/]+)/objects/([^/]+)", path)
        if m and method == "DELETE" and m.group(1) in self.assemblies:
            pid, oid = m.groups()
            for a in self.assemblies[pid]:
                n = sum(1 for p in a["parts"] if p["object_id"] == oid)
                if n and any(o["object_id"] == oid for o in self.objects[pid]):
                    self.log_audit(pid, "assembly.part_missing", {"object_id": oid, "parts": n, "reason": "removed"}, "assembly", a["id"])
            return super().projects_api(route, method, path, q, body)
        m = re.fullmatch(r"/projects/([^/]+)/assemblies(?:/([^/]+))?(?:/(preview))?", path)
        if not m or m.group(1) not in self.projects or not self.my(m.group(1)):
            return super().projects_api(route, method, path, q, body)
        pid, aid, sub = m.groups()
        role = self.my(pid)
        items = self.assemblies.setdefault(pid, [])
        if method != "GET" and self.projects[pid]["status"] == "archived":
            return self.err(route, 409, "project_archived")
        if aid is None and method == "GET":
            return self.page_of(route, [self.asm_view(pid, a, False) for a in items], q)
        if aid is None and method == "POST":
            if role not in ("owner", "architect", "engineer"):
                return self.forbid(route, "assemble")
            if not (body.get("title") or "").strip():
                return self.err(route, 422, "validation")
            self.seq_a += 1
            rows, err = self.parts_in(pid, body.get("parts") or [], {})
            if err:
                return self.fail(route, err)
            a = {"id": f"a-new{self.seq_a}", "title": body["title"], "description": body.get("description"), "revision": 1, "created_by": U["me"],
                 "created_at": ago(seconds=1), "updated_at": ago(seconds=1), "parts": rows}
            items.insert(0, a)
            self.log_audit(pid, "assembly.created", {"title": a["title"], "parts": len(rows)}, "assembly", a["id"])
            return self.ok(route, self.asm_view(pid, a), 201)
        a = next((x for x in items if x["id"] == aid), None)
        if a is None:
            return self.err(route, 404, "assembly_not_found")
        if method == "GET" and sub == "preview":
            return self.ok(route, self.preview(pid, a))
        if method == "GET":
            return self.ok(route, self.asm_view(pid, a))
        if not self.can_edit(pid, a):
            return self.forbid(route, "assemble")
        if method == "DELETE":
            items.remove(a)
            self.log_audit(pid, "assembly.deleted", {"title": a["title"]}, "assembly", aid)
            return self.ok(route, None)
        if method == "PATCH":
            if body.get("revision") != a["revision"]:
                return route.fulfill(status=409, content_type="application/json",
                                     body=json.dumps({"detail": {"code": "assembly_revision_conflict", "message": "", "revision": a["revision"]}}))
            changes = {}
            if "title" in body and body["title"] != a["title"]:
                changes["title"] = {"from": a["title"], "to": body["title"]}
                a["title"] = body["title"]
            if "description" in body and body["description"] != a["description"]:
                changes["description"] = {"from": a["description"], "to": body["description"]}
                a["description"] = body["description"]
            if body.get("parts") is not None:
                self.seq_a += 1
                rows, err = self.parts_in(pid, body["parts"], {p["part_id"]: p for p in a["parts"]})
                if err:
                    return self.fail(route, err)
                changes["parts"] = {"from": len(a["parts"]), "to": len(rows)}
                a["parts"] = rows
            if changes:
                a["revision"] += 1
                a["updated_at"] = ago(seconds=1)
                self.log_audit(pid, "assembly.updated", changes, "assembly", aid)
            return self.ok(route, self.asm_view(pid, a))
        return self.err(route, 405, "method_not_allowed")


def reqs(mock, method, part):
    return [r for r in mock.reqs if r[0] == method and part in r[1]]


def open_asm(page, aid="a-1"):
    page.goto(BASE_ON + f"/projects/p-rd1/assemblies/{aid}")
    card = page.get_by_test_id("assembly-card")
    expect(card).to_be_visible(timeout=15000)
    return card


def viewer_ready(card):
    expect(card.get_by_test_id("assembly-viewer")).to_have_attribute("data-status", "ready", timeout=20000)


def part_rows(card):
    return card.get_by_test_id("assembly-parts").locator("li[data-part]")


def main():
    if not BASE_ON:
        print("skip: SITE_E2E_URL_PROJECTS не задан")
        print("OK site_project_assemblies")
        return
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])

        # 1. Список объектов со сборками
        mock = AsmMock("owner")
        page, errors = sp.new_page(browser, mock)
        sp.open_project(page)
        rows = page.get_by_test_id("project-object")
        expect(rows).to_have_count(6)
        asm = page.locator("[data-testid=project-object][data-kind=assembly]")
        expect(asm).to_have_count(2)
        a1 = page.locator("[data-object=a-1]")
        expect(a1).to_contain_text("Сборка")
        expect(a1.locator("[data-parts]")).to_have_text("деталей: 5")
        expect(a1.locator("[data-missing]")).to_have_text("недоступно: 1")
        expect(page.locator("[data-object=a-2] [data-missing]")).to_have_text("недоступно: 1")
        expect(a1.locator("[data-action=remove-object]")).to_have_count(0)
        expect(page.locator("[data-object=c-chamber] [data-action=open]")).to_be_visible()
        expect(page.locator("[data-tab=objects]")).to_contain_text("6")
        print("OK 1: сборки в общем списке объектов — «Сборка», деталей, недоступно; диалоги как раньше")

        # 2. Карточка сборки: превью и состав
        a1.locator("[data-action=open-assembly]").click()
        card = page.get_by_test_id("assembly-card")
        expect(card).to_be_visible()
        assert page.url.endswith("/projects/p-rd1/assemblies/a-1"), page.url
        viewer_ready(card)
        expect(card.get_by_role("img", name="3D-превью сборки «Камера ЖРД в сборе»")).to_be_visible()
        expect(card.locator("canvas")).to_have_count(1)
        assert sorted(set(mock.mesh_hits)) == ["/conversations/c-chamber/cad/2/preview-mesh", "/conversations/c-head/cad/3/preview-mesh",
                                               "/conversations/c-nozzle/cad/3/preview-mesh"], mock.mesh_hits
        assert not [r for r in mock.log if "/download" in r[1]], "превью без скачивания исходников"
        pr = part_rows(card)
        expect(pr).to_have_count(5)
        expect(pr.nth(0)).to_contain_text("Форсуночная головка, 19 форсунок")
        expect(pr.nth(0)).to_contain_text("смещение 0, 0, 120 мм")
        expect(pr.nth(1)).to_contain_text("версия 2")
        expect(pr.nth(2)).to_contain_text("поворот 180°, 0°, 0°")
        expect(pr.nth(3)).to_have_attribute("data-status", "no_cad")
        expect(pr.nth(3).locator("[data-qty]")).to_have_text("×12")
        expect(pr.nth(3)).to_contain_text("Нет 3D-модели")
        expect(pr.nth(4)).to_have_attribute("data-status", "missing")
        expect(pr.nth(4)).to_contain_text("Деталь недоступна")
        expect(pr.nth(4)).not_to_contain_text("Старый вариант")
        expect(card.get_by_test_id("assembly-missing-count")).to_have_text("недоступно: 1")
        colors = pr.evaluate_all("els => els.map(e => e.querySelector('[aria-hidden]').style.background)")
        assert len(set(colors[:3])) == 3, colors
        expect(card.locator("[data-action=download]")).to_have_count(0)
        print("OK 2: превью из манифеста и сеток деталей (по одной на объект), цвета, ×N, версия, положение; missing и no_cad помечены")

        # 3. Новая сборка
        page.keyboard.press("Escape")
        expect(card).to_have_count(0)
        page.locator("[data-action=new-assembly]").click()
        form = page.get_by_test_id("assembly-form")
        expect(form).to_be_visible()
        assert page.url.endswith("/assemblies/new"), page.url
        opts = form.locator("[data-action=add-part]")
        form.locator("[data-action=save-assembly]").click()
        expect(form.get_by_test_id("assembly-error")).to_have_text("Укажите название сборки.")
        form.get_by_label("Название сборки").fill("Сопло на камере")
        opts.click()
        opts.click()
        r0, r1 = form.locator("[data-part-row='0']"), form.locator("[data-part-row='1']")
        values = r0.locator("[data-field=object] option").evaluate_all("o => o.map(x => x.value)")
        assert "a-1" not in values and "a-2" not in values and "c-nozzle" in values, values
        r0.locator("[data-field=object]").select_option("c-chamber")
        r1.locator("[data-field=object]").select_option("c-nozzle")
        r1.locator("[data-field=z]").fill("-5")
        r1.locator("[data-field=rx]").fill("180")
        r1.locator("[data-field=rz]").fill("90")
        r1.locator("[data-field=quantity]").fill("2")
        r1.locator("[data-field=version]").fill("3")
        form.locator("[data-action=save-assembly]").click()
        card = page.get_by_test_id("assembly-card")
        expect(card).to_have_attribute("data-mode", "view")
        expect(card.locator("#assembly-card-title")).to_have_text("Сопло на камере")
        post = reqs(mock, "POST", "/projects/p-rd1/assemblies")[-1][2]
        assert post["title"] == "Сопло на камере" and post["description"] is None, post
        assert post["parts"][0] == {"object_id": "c-chamber", "version": None, "transform": I4, "quantity": 1}, post["parts"][0]
        assert post["parts"][1] == {"object_id": "c-nozzle", "version": 3, "quantity": 2,
                                    "transform": [0, 1, 0, 0, 1, 0, 0, 0, 0, 0, -1, -5, 0, 0, 0, 1]}, post["parts"][1]
        assert page.url.endswith("/projects/p-rd1/assemblies/a-new1"), page.url
        viewer_ready(card)
        print("OK 3: новая сборка — детали только из объектов Лаборатории, смещение и углы → матрица 4×4 по строкам")

        # 4. Правка: название, положение детали, копия, удаление детали
        page.goto(BASE_ON + "/projects/p-rd1/assemblies/a-1")
        card = page.get_by_test_id("assembly-card")
        card.locator("[data-action=edit-assembly]").click()
        form = card.get_by_test_id("assembly-form")
        expect(form.locator("[data-part-row]")).to_have_count(5)
        expect(form.locator("[data-part-row='4']")).to_have_attribute("data-status", "missing")
        expect(form.locator("[data-part-row='4']")).to_contain_text("Объект исключён из проекта")
        expect(form.locator("[data-part-row='2'] [data-field=rx]")).to_have_value("180")
        form.get_by_label("Название сборки").fill("Камера ЖРД, вариант 2")
        form.locator("[data-part-row='0'] [data-field=z]").fill("121.5")
        form.locator("[data-part-row='3'] [data-action=remove-part]").click()
        form.locator("[data-part-row='1'] [data-action=copy-part]").click()
        form.locator("[data-part-row='2'] [data-field=x]").fill("90")
        form.locator("[data-action=save-assembly]").click()
        expect(card).to_have_attribute("data-mode", "view")
        expect(card.locator("#assembly-card-title")).to_have_text("Камера ЖРД, вариант 2")
        patch = reqs(mock, "PATCH", "/assemblies/a-1")[-1][2]
        assert patch["revision"] == 3 and patch["title"] == "Камера ЖРД, вариант 2" and "description" not in patch, patch
        ps = patch["parts"]
        assert [x.get("part_id") for x in ps] == ["pt-1", "pt-2", None, "pt-3", "pt-5"], ps
        assert ps[0]["transform"] == at(z=121.5) and ps[1]["transform"] == I4 and ps[3]["transform"] == FLIP_X, ps
        assert ps[2] == {"object_id": "c-chamber", "version": 2, "transform": at(x=90), "quantity": 1}, ps[2]
        assert ps[4] == {"part_id": "pt-5", "object_id": "c-old", "version": 1, "transform": at(z=140), "quantity": 1}, ps[4]
        expect(part_rows(card)).to_have_count(5)
        # только название — без parts
        card.locator("[data-action=edit-assembly]").click()
        card.get_by_label("Название сборки").fill("Камера ЖРД в сборе")
        card.locator("[data-action=save-assembly]").click()
        expect(card).to_have_attribute("data-mode", "view")
        assert reqs(mock, "PATCH", "/assemblies/a-1")[-1][2] == {"revision": 4, "title": "Камера ЖРД в сборе"}
        print("OK 4: PATCH с revision — прежние part_id и матрицы, копия без part_id, удаление детали; только название — без состава")

        # 5. Конфликт revision
        card.locator("[data-action=edit-assembly]").click()
        card.get_by_label("Описание").fill("Моя правка")
        mock.bump("a-1", "Камера ЖРД (правка Ксении)")
        card.locator("[data-action=save-assembly]").click()
        conflict = card.get_by_test_id("assembly-conflict")
        expect(conflict).to_contain_text("Сборку изменил другой участник")
        expect(card.locator("[data-action=save-assembly]")).to_be_disabled()
        conflict.locator("[data-action=reread]").click()
        expect(conflict).to_have_count(0)
        expect(card.get_by_label("Название сборки")).to_have_value("Камера ЖРД (правка Ксении)")
        expect(card.get_by_label("Описание")).not_to_have_value("Моя правка")
        card.get_by_label("Описание").fill("Моя правка")
        card.locator("[data-action=save-assembly]").click()
        expect(card).to_have_attribute("data-mode", "view")
        assert reqs(mock, "PATCH", "/assemblies/a-1")[-1][2] == {"revision": 6, "description": "Моя правка"}, reqs(mock, "PATCH", "/assemblies/a-1")[-1]
        print("OK 5: 409 assembly_revision_conflict — «Сборку изменил другой участник», «Перечитать», повторное сохранение")

        # 6. Ошибки
        card.locator("[data-action=edit-assembly]").click()
        form = card.get_by_test_id("assembly-form")
        n_patch = len(reqs(mock, "PATCH", "/assemblies/a-1"))
        form.locator("[data-part-row='1'] [data-field=quantity]").fill("0")
        form.locator("[data-action=save-assembly]").click()
        expect(form.get_by_test_id("assembly-error")).to_have_text("Деталь 2: количество — целое число от 1 до 1000.")
        expect(form.locator("[data-part-row='1']")).to_have_attribute("aria-invalid", "true")
        assert len(reqs(mock, "PATCH", "/assemblies/a-1")) == n_patch
        form.locator("[data-part-row='1'] [data-field=quantity]").fill("1")
        mock.fail_transform = 2
        form.locator("[data-part-row='2'] [data-field=ry]").fill("45")
        form.locator("[data-action=save-assembly]").click()
        expect(form.get_by_test_id("assembly-error")).to_contain_text("Деталь 3: Положение задано неверно")
        expect(form.locator("[data-part-row='2']")).to_have_attribute("aria-invalid", "true")
        mock.fail_transform = None
        assert not errors, errors
        page.context.close()
        print("OK 6: количество вне 1–1000 — до запроса; 422 assembly_transform_invalid с index — подсвечена деталь")

        # 7. Права
        mock = AsmMock("engineer")
        mock.assemblies["p-rd1"][1]["created_by"] = U["me"]
        page, errors = sp.new_page(browser, mock)
        sp.open_project(page)
        expect(page.locator("[data-action=new-assembly]")).to_be_visible()
        card = open_asm(page, "a-1")
        expect(card.get_by_test_id("assembly-readonly")).to_have_text("Менять сборку может её автор, владелец или архитектор.")
        expect(card.locator("[data-action=edit-assembly], [data-action=delete-assembly]")).to_have_count(0)
        card = open_asm(page, "a-2")
        expect(card.locator("[data-action=edit-assembly]")).to_be_visible()
        expect(part_rows(card).nth(1)).to_contain_text("Диалог удалён автором.")
        card.locator("[data-action=edit-assembly]").click()
        expect(card.locator("[data-part-row='1']")).to_contain_text("Диалог удалён — деталь уберётся из сборки при сохранении.")
        card.get_by_label("Название сборки").fill("Стенд: камера на раме, v2")
        card.locator("[data-action=save-assembly]").click()
        expect(card).to_have_attribute("data-mode", "view")
        body = reqs(mock, "PATCH", "/assemblies/a-2")[-1][2]
        assert [x["part_id"] for x in body["parts"]] == ["pt-21"], body  # деталь без объекта уходит из состава
        page.context.close()
        for role in ("viewer", "auditor"):
            mock = AsmMock(role)
            page, errors = sp.new_page(browser, mock)
            sp.open_project(page)
            expect(page.locator("[data-action=new-assembly]")).to_have_count(0)
            card = open_asm(page, "a-1")
            viewer_ready(card)
            expect(card.locator("[data-action=edit-assembly]")).to_have_count(0)
            expect(card.get_by_test_id("assembly-readonly")).to_be_visible()
            page.goto(BASE_ON + "/projects/p-rd1/assemblies/new")
            expect(page.get_by_test_id("assembly-forbidden")).to_be_visible()
            assert not errors, errors
            page.context.close()
        mock = AsmMock("owner", archived=True)
        page, errors = sp.new_page(browser, mock)
        sp.open_project(page)
        expect(page.locator("[data-action=new-assembly]")).to_have_count(0)
        card = open_asm(page, "a-1")
        expect(card.get_by_test_id("assembly-readonly")).to_have_text("Проект в архиве: сборки только для просмотра.")
        expect(card.locator("[data-action=edit-assembly]")).to_have_count(0)
        page.context.close()
        print("OK 7: инженер — создаёт и меняет свою, чужая только для просмотра; наблюдатель и аудитор смотрят; архив — только просмотр")

        # 8. Исключение объекта → missing; удаление сборки
        mock = AsmMock("owner")
        page, errors = sp.new_page(browser, mock)
        sp.open_project(page)
        page.locator("[data-object=c-nozzle] [data-action=remove-object]").click()
        page.get_by_test_id("remove-object-confirm").get_by_role("button", name="Убрать").click()
        expect(page.locator("[data-object=c-nozzle]")).to_have_count(0)
        expect(page.locator("[data-object=a-1] [data-missing]")).to_have_text("недоступно: 2")
        card = open_asm(page, "a-1")
        expect(part_rows(card).nth(2)).to_have_attribute("data-status", "missing")
        viewer_ready(card)
        page.keyboard.press("Escape")
        # автор снова включил объект в проект — деталь возвращается на прежнее место
        mock.objects["p-rd1"].append({"object_id": "c-nozzle", "kind": "conversation", "title": "Сопло Лаваля 2 кН", "author": U["me"], "added_by": U["me"], "added_at": ago(seconds=1)})
        card = open_asm(page, "a-1")
        expect(part_rows(card).nth(2)).to_have_attribute("data-status", "ok")
        expect(part_rows(card).nth(2)).to_contain_text("Сопло Лаваля 2 кН")
        card.locator("[data-action=delete-assembly]").click()
        confirm = card.get_by_test_id("assembly-delete-confirm")
        expect(confirm).to_contain_text("Удалить сборку «Камера ЖРД в сборе»? Объекты-детали останутся в проекте.")
        confirm.get_by_role("button", name="Удалить").click()
        expect(page.get_by_test_id("assembly-card")).to_have_count(0)
        expect(page.locator("[data-object=a-1]")).to_have_count(0)
        assert reqs(mock, "DELETE", "/assemblies/a-1")
        print("OK 8: исключение объекта — деталь missing, возврат — снова ok; удаление сборки с подтверждением")

        # 9. Журнал
        page.locator("[data-tab=journal]").click()
        j = page.get_by_test_id("project-journal")
        expect(j.locator("[data-action='assembly.deleted']").first).to_contain_text("удалил(а) сборку «Камера ЖРД в сборе»")
        expect(j.locator("[data-action='assembly.part_missing']").first).to_contain_text(
            "убрал(а) из проекта объект «Сопло Лаваля 2 кН» — в сборке «Камера ЖРД в сборе» недоступно деталей: 1")
        upd = j.locator("[data-action='assembly.updated']")
        expect(upd.nth(0)).to_contain_text("изменил(а) сборку «Камера ЖРД в сборе»: описание, состав (деталей 4 → 5)")
        expect(upd.nth(1)).to_contain_text("переименовал(а) сборку «Камера ЖРД» в «Камера ЖРД в сборе»")
        expect(j.locator("[data-action='assembly.created']")).to_contain_text("создал(а) сборку «Камера ЖРД» — деталей: 4")
        print("OK 9: журнал assembly.created / updated / renamed / deleted / part_missing")

        # 10. Задачи: сборки не привязываются
        page.locator("[data-tab=tasks]").click()
        expect(page.get_by_test_id("project-tasks")).to_be_visible()
        values = page.locator("[data-filter=object] option").evaluate_all("o => o.map(x => x.value)")
        assert "a-2" not in values and "c-chamber" in values, values
        page.locator("[data-action=add-task]").click()
        picker = page.get_by_test_id("task-form").get_by_test_id("task-objects-picker")
        expect(picker.locator("[data-pick-object=a-2]")).to_have_count(0)
        expect(picker.locator("[data-pick-object=c-chamber]")).to_have_count(1)
        assert not errors, errors
        page.context.close()
        print("OK 10: в задачах (фильтр и привязка) — только объекты Лаборатории, без сборок")

        # 11. Снимки
        for width, height in ((1440, 900), (390, 844)):
            for dark in (False, True):
                tag = f"{width}_{'dark' if dark else 'light'}"
                mock = AsmMock("owner")
                page, errors = sp.new_page(browser, mock, width, height, dark)
                sp.open_project(page)
                sp.shot(page, f"p3_objects_{tag}")
                card = open_asm(page, "a-1")
                viewer_ready(card)
                page.wait_for_timeout(600)
                sp.no_clip(page)
                page.screenshot(path=str(sp.OUT / f"p3_assembly_{tag}.png"))
                card.locator("[data-action=edit-assembly]").click()
                expect(card.get_by_test_id("assembly-form")).to_be_visible()
                sp.no_clip(page)
                page.screenshot(path=str(sp.OUT / f"p3_assembly_edit_{tag}.png"))
                card.get_by_label("Описание").fill("Моя правка")
                mock.bump("a-1", "Камера ЖРД (правка Ксении)")
                card.locator("[data-action=save-assembly]").click()
                expect(card.get_by_test_id("assembly-conflict")).to_be_visible()
                page.screenshot(path=str(sp.OUT / f"p3_assembly_conflict_{tag}.png"))
                assert not errors, errors
                page.context.close()
                print("saved", tag)
        for lang in ("en", "zh"):
            mock = AsmMock("owner")
            page, errors = sp.new_page(browser, mock, 1440, 900, False, lang)
            sp.open_project(page)
            expect(page.locator("[data-action=new-assembly]")).to_have_text({"en": "New assembly", "zh": "新建装配体"}[lang])
            card = open_asm(page, "a-1")
            viewer_ready(card)
            sp.no_clip(page)
            page.screenshot(path=str(sp.OUT / f"p3_assembly_1440_{lang}.png"))
            assert not errors, errors
            page.context.close()
        print("OK 11: снимки 1440/390, светлая и тёмная, en и zh")

        browser.close()
        print("OK site_project_assemblies")


if __name__ == "__main__":
    main()
