"""Файлы в задачах проекта на моках по контракту zapusk docs/contracts/project_files.md (v2): GET/POST/DELETE
/projects/{pid}/tasks/{tid}/files, task_id в загрузке, files_count у задач, tasks у файлов проекта, скачивание и просмотр.

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 &
    SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_task_files.py [OUT_DIR]

Сценарии:
1. Сервер без файлов задач (нет files_count, features выключены): карточка задачи, список задач и вкладка «Файлы» прежние.
2. Владелец: скрепка с числом файлов в списке задач; в карточке — файлы задачи, кто и когда прикрепил, миниатюра картинки,
   отметка «Вложение»; «Прикрепить из проекта» (только ещё не прикреплённые), «Убрать из задачи» и «Вернуть»,
   «Удалить файл из проекта» — отдельное окно с подтверждением; Esc закрывает окно, а не карточку.
3. Загрузка в задачу: task_id в форме, файл появляется и в задаче, и в файлах проекта; отказ сервера — понятный текст.
4. Скачивание (оригинал под своим именем) и ошибка скачивания; просмотр картинки, Esc закрывает только просмотр.
5. Вкладка «Файлы»: «В задачах:» со ссылкой на карточку задачи, кнопка «Скачать», формат без чтения.
6. Права только из флагов ответа: наблюдатель, архив (все флаги false), инженер с can_detach без can_delete.
7. Пустой список, ошибка списка с «Повторить», отказы 409 task_files_limit и 403 при откреплении.
8. Клавиатура и подписи кнопок с именем файла.
9. Снимки 1440 и 390, светлая и тёмная, en и zh — без обрезанного текста и горизонтальной прокрутки, почта скрыта.
10. Закрытие карточки во время загрузки: загрузка идёт дальше, видна на вкладке «Файлы» и в карточке; beforeunload.
11. Отказы проверки: signature_mismatch, prepare_timeout, memory_limit, prepare_failed, files_busy; 403 при загрузке в задачу.
12. Фокус в выборе файла, просмотре и окне удаления (и после удаления); 404 при откреплении обновляет список; /view не картинкой.
13. Выход из аккаунта и 401: загрузка в задачу отменяется, beforeunload снят, картинки прежнего пользователя освобождаются.
14. Несколько файлов: до трёх сразу, остальные «В очереди», после передачи — «Проверка…»; отмена из очереди.
15. «Удалить из проекта» в карточке: строка и счётчик сразу после ответа, при ошибке файл остаётся.
16. Файлы выбраны до ответа GET /user-files/formats (карточка задачи и вкладка «Файлы»): ждут списка «В очереди», а не
    отклоняются по запасному списку; список не пришёл (500) — проверка по запасному списку, как раньше; карточку закрыли,
    пока список грузится, — файлы всё равно проверяются по списку сервера; фокус на «Отменить загрузку» не теряется.
Без SITE_E2E_URL_PROJECTS сценарий пропускается.
"""
import json
import re
import struct
import sys
import zlib
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_projects as sp  # noqa: E402
import site_project_files as spf  # noqa: E402
import site_project_tasks as spt  # noqa: E402
from site_mock_api import ago  # noqa: E402

BASE_ON = sp.BASE_ON
U, ME = sp.U, sp.ME
MB = spf.MB
WRITE = ("owner", "architect", "engineer")


def png(w=96, h=64):
    """Маленькая настоящая PNG-картинка: градиент, чтобы миниатюру было видно на снимке"""
    raw = b"".join(b"\x00" + b"".join(bytes((40 + x * 2, 90 + y * 2, 200)) for x in range(w)) for y in range(h))
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


PNG = png()
TXT = "Протокол: давление 2,1 МПа, расход 0,4 кг/с\n".encode()


class TaskFilesMock(spf.FilesMock, spt.TasksMock):
    """feature=False — старый сервер. Иначе в p-rd1 ещё картинка и TXT (вложения без чтения); f-note в задачах #3 и #4,
    картинка — в #4, TXT — в #3. Права: загружают и прикрепляют owner, architect, engineer; открепляет прикрепивший или
    владелец; удаляет из проекта владелец или загрузивший; в архиве всё false. rights — флаги поверх роли."""

    def __init__(self, my_role="owner", feature=True, archived=False, rights=None, task_list_fail=0, attach_status=None, detach_status=None):
        super().__init__(my_role)
        if archived:
            self.projects["p-rd1"]["status"] = "archived"
        self.feature = feature
        self.rights = rights
        self.task_list_fail = task_list_fail
        self.attach_status = attach_status
        self.detach_status = detach_status
        self.task_uploads = []
        self.downloads = []
        self.hold_uploads = False
        self.held_uploads = []  # (route, pid, tid, name) — ответ на загрузку придержан до release_uploads()
        self.view_html = set()  # /view этих файлов отвечает HTML вместо картинки
        self.up_seq = 0  # номера загруженных файлов: f-up1, f-up2… по порядку ответов
        self.hold_names = set()  # придержать только загрузки, в имени которых есть эта строка
        self.hold_task_lists = False  # GET списка файлов задачи придержан до release_task_lists() — медленный сервер
        self.held_lists = []
        self.hold_formats = False  # GET /user-files/formats придержан до release_formats() — медленный ответ
        self.held_formats = []
        self.formats_fail = False  # GET /user-files/formats — 500
        self.formats_gets = 0
        self.expired = False  # сессия истекла: запросы с токеном к проектам — 401
        if feature:
            self.ufiles["p-rd1"] += [
                spf.ufile("f-img", "p-rd1", "Стенд — общий вид.png", 640 * 1024, "ready", U["dv"]["id"], 5),
                spf.ufile("f-txt", "p-rd1", "Протокол замеров.txt", 2 * 1024, "ready", ME["id"], 8),
            ]
        # (fid, кто прикрепил, часов назад)
        self.links = {"t-4": [["f-note", "kp", 20], ["f-img", "dv", 4]], "t-3": [["f-note", "me", 26], ["f-txt", "me", 7]]} if feature else {}

    # ---- модель
    def live(self):
        return self.projects["p-rd1"]["status"] == "active"

    def file_by_id(self, fid):
        return next((f for items in self.ufiles.values() for f in items if f["id"] == fid), None)

    def file_view(self, f):
        if not self.feature:
            return f
        stored = f["ext"] in (".png", ".jpg", ".jpeg", ".txt")
        role = self.my(f["project_id"])
        can_delete = self.live() and (role == "owner" or (role in WRITE and f["uploaded_by"] == ME["id"]))
        tasks = [{"id": t["id"], "number": t["number"], "title": t["title"]} for t in self.tasks.get(f["project_id"], [])
                 if any(link[0] == f["id"] for link in self.links.get(t["id"], []))]
        v = {**f, "stored_only": stored, "can_delete": can_delete, "tasks": sorted(tasks, key=lambda t: t["number"]),
             "download_url": f"/v1/user-files/{f['id']}/download", "view_url": f"/v1/user-files/{f['id']}/view" if f["ext"] in (".png", ".jpg") else None}
        if stored:
            v.update(status="ready", kind="image" if f["ext"] != ".txt" else "text", chunks=None, values_total=0)
        return v

    def task_file_view(self, tid, link):
        f = self.file_view(self.file_by_id(link[0]))
        role = self.my("p-rd1")
        can_detach = self.live() and role in WRITE and (role == "owner" or link[1] == "me")
        v = {**f, "attached_by": {"id": U[link[1]]["id"], "handle": U[link[1]]["handle"]} if link[1] else None,
             "attached_at": ago(hours=link[2]), "can_detach": can_detach}
        v.pop("tasks", None)  # как бэкенд: tasks[] есть только в списке файлов проекта, в файлах задачи — нет
        if self.rights:
            v.update(can_detach=self.rights.get("can_detach", v["can_detach"]), can_delete=self.rights.get("can_delete", v["can_delete"]))
        return v

    def task_view(self, pid, t):
        v = super().task_view(pid, t)
        if self.feature:
            v["files_count"] = len(self.links.get(t["id"], []))
        return v

    def list_flags(self):
        up = self.live() and self.my("p-rd1") in WRITE
        flags = {"can_upload": up, "can_attach": up}
        if self.rights:
            flags.update({k: v for k, v in self.rights.items() if k in flags})
        return flags

    # ---- ручки
    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        if self.expired and path.startswith("/projects") and req.headers.get("authorization", "").startswith("Bearer "):
            return self.err(route, 401, "auth_required")
        if self.feature and req.method == "GET" and path == "/user-files/formats":
            self.formats_gets += 1
            if self.formats_fail:
                return self.err(route, 500, "internal")
            if self.hold_formats:
                self.held_formats.append(route)
                return None
        if self.feature and req.method == "POST" and path == "/user-files":
            raw = (req.post_data_buffer or b"").decode("utf-8", "replace")
            field = lambda n: (re.search(rf'name="{n}"\r\n\r\n([^\r]*)', raw) or [None, ""])[1]  # noqa: E731
            pid, tid = field("project_id"), field("task_id")
            name = (re.search(r'filename="([^"]*)"', raw) or [None, "file"])[1]
            self.task_uploads.append((pid, tid, name))
            if self.hold_uploads or any(n in name for n in self.hold_names):
                self.held_uploads.append((route, pid, tid, name))
                return None
            return self.finish_upload(route, pid, tid, name)
        m = re.fullmatch(r"/user-files/([^/]+)/(download|view)", path)
        if m:
            return self.serve_file(route, req, *m.groups())
        if self.hold_task_lists and req.method == "GET" and re.fullmatch(r"/projects/[^/]+/tasks/[^/]+/files", path):
            self.held_lists.append(route)
            return None
        return super().handle(route)

    def release_formats(self):
        self.hold_formats = False
        held, self.held_formats = self.held_formats, []
        for route in held:
            super().handle(route)

    def release_task_lists(self):
        held, self.held_lists = self.held_lists, []
        for route in held:
            super().handle(route)

    def release_uploads(self):
        held, self.held_uploads = self.held_uploads, []
        for args in held:
            self.finish_upload(*args)  # запрос отменён — fulfill бросит исключение, и тест это заметит

    # отказы проверки файла на сервере (project_files.md, §5 и §9) — по имени файла
    REFUSALS = {"signature": (422, "signature_mismatch"), "timeout": (422, "prepare_timeout"), "memory": (422, "memory_limit"),
                "prepfail": (422, "prepare_failed"), "busy": (503, "files_busy")}

    def finish_upload(self, route, pid, tid, name):
        for key, (status, code) in self.REFUSALS.items():
            if key in name:
                return self.err(route, status, code)
        if "forbidden-task" in name:
            return route.fulfill(status=403, content_type="application/json",
                                 body=json.dumps({"detail": {"code": "forbidden", "message": "Прикреплять файлы к этой задаче нельзя", "action": "attach"}}, ensure_ascii=False))
        if "limit" in name:
            return self.err(route, 409, "task_files_limit")
        if not self.list_flags()["can_upload"]:
            return self.err(route, 403, "forbidden")
        self.up_seq += 1
        f = spf.ufile(f"f-up{self.up_seq}", pid, name, 3000, "ready", ME["id"], 0)
        self.ufiles.setdefault(pid, []).append(f)
        if tid:
            self.links.setdefault(tid, []).append([f["id"], "me", 0])
        return self.ok(route, self.file_view(f), 202)

    def serve_file(self, route, req, fid, mode):
        if not req.headers.get("authorization", "").startswith("Bearer "):
            return self.err(route, 401, "auth_required")
        self.downloads.append((mode, fid))
        f = self.file_by_id(fid)
        if not f or fid == "f-old":
            return self.err(route, 404, "file_not_found", "Файл не найден")
        if mode == "view" and f["ext"] not in (".png", ".jpg"):
            return self.err(route, 409, "view_not_supported")
        body = PNG if f["ext"] == ".png" else TXT if f["ext"] == ".txt" else b"PK\x03\x04 test"
        ctype = "image/png" if f["ext"] == ".png" else "text/plain; charset=utf-8" if f["ext"] == ".txt" else "application/octet-stream"
        if mode == "view" and fid in self.view_html:
            body, ctype = b"<html><body><script>window.__pwned = 1</script></body></html>", "text/html"
        return route.fulfill(status=200, body=body, headers={"Content-Type": ctype, "Content-Disposition": f"{'inline' if mode == 'view' else 'attachment'}; filename=\"file\""})

    def projects_api(self, route, method, path, q, body):
        if self.feature and path == "/user-files" and method == "GET":
            pid = (q.get("project_id") or [""])[0]
            items = sorted(self.ufiles.get(pid, []), key=lambda f: f["created_at"], reverse=True)
            return self.ok(route, {"items": [self.file_view(f) for f in items], "can_upload": self.list_flags()["can_upload"],
                                   "features": {"task_files": True, "download": True, "stored_formats": True}})
        if self.feature and path == "/user-files/formats":
            exts = [".pdf", ".docx", ".xlsx", ".step", ".stl", ".jpg", ".png", ".txt"]
            items = [{"ext": e, "enabled": True, "kind": "note", "max_bytes": 100 * MB, "stored_only": e in (".jpg", ".png", ".txt")} for e in exts]
            return self.ok(route, {"items": items, "enabled": exts, "max_bytes": 100 * MB})
        m = re.fullmatch(r"/projects/([^/]+)/tasks/([^/]+)/files(?:/([^/]+))?", path)
        if m:
            pid, tid, fid = m.groups()
            if not self.feature:
                return self.err(route, 404, "not_found")
            if self.task_list_fail > 0 and method == "GET":
                self.task_list_fail -= 1
                return self.err(route, 500, "internal")
            links = self.links.setdefault(tid, [])
            if method == "GET":
                return self.ok(route, {"items": [self.task_file_view(tid, link) for link in links], **self.list_flags()})
            if not self.live():
                return self.err(route, 409, "project_archived")
            if method == "POST":
                if self.attach_status:
                    return self.err(route, self.attach_status, "task_files_limit" if self.attach_status == 409 else "forbidden")
                fid = body.get("file_id")
                if not any(link[0] == fid for link in links):
                    links.append([fid, "me", 0])
                self.log_audit(pid, "task.file_attached", {"file_id": fid}, "task", tid)
                return self.ok(route, self.task_file_view(tid, next(link for link in links if link[0] == fid)), 201)
            if method == "DELETE":
                if self.detach_status == 404:  # файл уже убрали в другой вкладке
                    self.links[tid] = [link for link in links if link[0] != fid]
                    return self.err(route, 404, "task_file_not_found")
                if self.detach_status:
                    return self.err(route, self.detach_status, "forbidden")
                self.links[tid] = [link for link in links if link[0] != fid]
                return self.ok(route, None)
        if self.feature and method == "DELETE" and re.fullmatch(r"/user-files/[^/]+", path) and not self.delete_status:
            fid = path.rsplit("/", 1)[1]
            for tid in self.links:
                self.links[tid] = [link for link in self.links[tid] if link[0] != fid]
        return super().projects_api(route, method, path, q, body)


def open_card(page, tid="t-4"):
    page.goto(BASE_ON + f"/projects/p-rd1/tasks/{tid}")
    expect(page.get_by_test_id("task-card")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("task-card").get_by_role("heading", level=2)).not_to_be_empty(timeout=15000)


def section(page):
    return page.get_by_test_id("task-files")


def trow(page, fid):
    return section(page).locator(f'[data-task-file="{fid}"]')


def calls(mock, method, part):
    return [r for r in mock.reqs if r[0] == method and part in r[1]]


def shot_card(page, name):
    """Снимок карточки задачи поверх вкладки: окно фиксированное, поэтому без растягивания по высоте <main>"""
    page.wait_for_timeout(400)
    sp.no_clip(page)
    page.evaluate(spf.HIDE_EMAILS)
    page.screenshot(path=str(sp.OUT / f"{name}.png"))
    if spf.SHOTS:
        Path(spf.SHOTS).mkdir(parents=True, exist_ok=True)
        (Path(spf.SHOTS) / f"{name}.png").write_bytes((sp.OUT / f"{name}.png").read_bytes())
    print("saved", sp.OUT / f"{name}.png")


def main():
    if not BASE_ON:
        print("skip: SITE_E2E_URL_PROJECTS не задан")
        print("OK site_task_files")
        return
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Старый сервер: ни раздела файлов в карточке, ни скрепки, ни скачивания
        mock = TaskFilesMock("owner", feature=False)
        page, errors = sp.new_page(browser, mock)
        spt.open_tasks(page)
        expect(spt.rows(page).first).to_be_visible()
        expect(page.locator("[data-task-files]")).to_have_count(0)
        open_card(page)
        expect(page.get_by_test_id("task-card")).to_contain_text("Спецификация на камеру сгорания")
        page.wait_for_timeout(500)
        expect(section(page)).to_have_count(0)
        assert not calls(mock, "GET", "/tasks/t-4/files"), mock.reqs
        page.keyboard.press("Escape")
        spf.open_files(page)
        expect(page.locator("[data-file]")).to_have_count(3)
        expect(page.locator("[data-download]")).to_have_count(0)
        expect(page.locator("[data-file-tasks]")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 1: без поддержки на сервере интерфейс прежний")

        # 2. Владелец: скрепка, файлы в карточке, прикрепить, убрать и вернуть, удалить из проекта
        mock = TaskFilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        spt.open_tasks(page)
        clip4 = page.locator('[data-task-row="t-4"] [data-task-files]')
        expect(clip4).to_have_text(re.compile(r"^2"))
        expect(clip4).to_have_attribute("title", "Файлы")
        expect(page.locator('[data-task-row="t-5"] [data-task-files]')).to_have_count(0)  # 0 — без скрепки
        page.locator('[data-task-row="t-4"]').click()
        expect(page.get_by_test_id("task-card")).to_be_visible()
        expect(section(page).locator("[data-task-files-count]")).to_have_text("2")
        expect(section(page).locator("[data-task-file]")).to_have_count(2)
        expect(trow(page, "f-note").locator("[data-task-file-meta]")).to_contain_text("прикрепил(а) @kpetrova")
        trow(page, "f-img").scroll_into_view_if_needed()  # миниатюра грузится, когда строка у экрана
        expect(trow(page, "f-img").locator("[data-thumb] img")).to_have_count(1, timeout=10000)
        expect(trow(page, "f-note").locator("[data-thumb]")).to_have_count(0)
        expect(trow(page, "f-note").locator("[data-download]")).to_have_attribute("aria-label", "Скачать «Расчётная записка РД-1.docx»")
        expect(trow(page, "f-note").locator("[data-detach]")).to_have_attribute("aria-label", "Убрать «Расчётная записка РД-1.docx» из задачи — файл останется в проекте")
        expect(trow(page, "f-note").locator("[data-delete-from-project]")).to_have_attribute("aria-label", "Удалить «Расчётная записка РД-1.docx» из проекта")
        expect(trow(page, "f-note").locator("[data-detach]")).to_contain_text("Убрать из задачи")
        # прикрепить уже загруженный: в списке только файлы, которых нет в задаче
        section(page).locator("[data-action=attach-file]").click()
        picker = section(page).locator("[data-attach-picker]")
        expect(picker).to_be_visible()
        expect(picker.locator("[data-attach]")).to_have_count(3)  # f-head, f-old, f-txt
        expect(picker.locator('[data-attach="f-note"]')).to_have_count(0)
        picker.locator('[data-attach="f-head"]').click()
        expect(section(page).locator("[data-task-file]")).to_have_count(3)
        assert calls(mock, "POST", "/tasks/t-4/files")[-1][2] == {"file_id": "f-head"}, mock.reqs
        expect(picker.locator('[data-attach="f-head"]')).to_have_count(0)
        picker.locator("[data-attach]").first.focus()
        page.keyboard.press("Escape")  # Esc в выборе закрывает выбор, а не карточку
        expect(picker).to_have_count(0)
        expect(page.get_by_test_id("task-card")).to_be_visible()
        expect(section(page).locator("[data-task-files-count]")).to_have_text("3")
        # «Убрать из задачи» — файл остаётся в проекте; «Вернуть»
        trow(page, "f-img").locator("[data-detach]").click()
        expect(trow(page, "f-img")).to_have_count(0)
        notice = section(page).locator("[data-detached]")
        expect(notice).to_contain_text("«Стенд — общий вид.png» убран из задачи и остался в файлах проекта.")
        assert calls(mock, "DELETE", "/tasks/t-4/files/f-img"), mock.reqs
        assert not calls(mock, "DELETE", "/user-files/f-img"), mock.reqs
        assert mock.file_by_id("f-img") is not None
        notice.locator("[data-action=undo-detach]").click()
        expect(trow(page, "f-img")).to_have_count(1)
        expect(notice).to_have_count(0)
        # «Удалить файл из проекта» — отдельное окно; Esc закрывает окно, карточка остаётся
        trow(page, "f-note").locator("[data-delete-from-project]").click()
        dialog = page.get_by_role("alertdialog")
        expect(dialog).to_contain_text("Удалить файл из проекта?")
        expect(dialog).to_contain_text("Расчётная записка РД-1.docx")
        expect(dialog).to_contain_text("Он пропадёт и из этой задачи, и из всех других, где прикреплён.")  # номеров задач в карточке нет
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(page.get_by_test_id("task-card")).to_be_visible()
        assert not calls(mock, "DELETE", "/user-files/f-note")
        trow(page, "f-note").locator("[data-delete-from-project]").click()
        dialog.locator("[data-confirm-delete]").click()
        expect(trow(page, "f-note")).to_have_count(0)
        assert calls(mock, "DELETE", "/user-files/f-note"), mock.reqs
        expect(section(page).locator("[data-task-files-count]")).to_have_text("2")
        # счётчик в списке задач обновился; из задачи #3 файл тоже пропал
        page.keyboard.press("Escape")
        expect(page.get_by_test_id("task-card")).to_have_count(0)
        expect(clip4).to_have_text(re.compile(r"^2"))
        expect(page.locator('[data-task-row="t-3"] [data-task-files]')).to_have_text(re.compile(r"^1"))
        assert not errors, errors
        page.context.close()
        print("OK 2: скрепка, файлы задачи, прикрепить, убрать и вернуть, удалить из проекта")

        # 3. Загрузка в задачу: task_id в форме; отказ сервера
        mock = TaskFilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        open_card(page, "t-5")
        expect(section(page).locator("[data-task-files-empty]")).to_have_text("Файлов нет. Загрузите новый или прикрепите файл проекта.")
        with page.expect_file_chooser() as fc:
            section(page).locator("[data-action=upload-task-file]").click()
        fc.value.set_files([{"name": "Датчик ДД-10.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"},
                            {"name": "Ещё limit.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"}])
        expect(section(page).locator("[data-task-file]")).to_have_count(1, timeout=15000)
        expect(section(page).locator("[data-task-file]")).to_contain_text("Датчик ДД-10.pdf")
        expect(section(page).locator("[data-upload=error]")).to_contain_text("В задаче уже 50 файлов")
        assert ("p-rd1", "t-5", "Датчик ДД-10.pdf") in mock.task_uploads, mock.task_uploads
        page.keyboard.press("Escape")
        spf.open_files(page)
        expect(page.locator("[data-file]").filter(has_text="Датчик ДД-10.pdf").locator("[data-file-task]")).to_have_attribute("data-file-task", "t-5")
        assert not errors, errors
        page.context.close()
        print("OK 3: загрузка в задачу с task_id, отказ")

        # 4. Скачивание и просмотр
        mock = TaskFilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        open_card(page, "t-3")
        with page.expect_download() as dl:
            trow(page, "f-txt").locator("[data-download]").click()
        assert dl.value.suggested_filename == "Протокол замеров.txt", dl.value.suggested_filename
        assert Path(dl.value.path()).read_bytes() == TXT
        assert ("download", "f-txt") in mock.downloads
        page.keyboard.press("Escape")
        open_card(page, "t-4")
        thumb = trow(page, "f-img").locator("[data-open-preview]")
        expect(thumb).to_have_attribute("aria-label", "Посмотреть «Стенд — общий вид.png»")
        thumb.click()
        preview = page.locator('[data-image-preview="f-img"]')
        expect(preview).to_be_visible()
        expect(preview.locator("[data-preview-img]")).to_have_attribute("alt", "Стенд — общий вид.png")
        assert preview.locator("[data-preview-img]").evaluate("img => img.complete && img.naturalWidth") == 96
        page.keyboard.press("Escape")
        expect(preview).to_have_count(0)
        expect(page.get_by_test_id("task-card")).to_be_visible()  # Esc закрыл только просмотр
        expect(thumb).to_be_focused()
        # файл пропал на сервере — ошибка у строки
        mock.links["t-4"].append(["f-old", "me", 1])
        page.keyboard.press("Escape")
        open_card(page, "t-4")
        trow(page, "f-old").locator("[data-download]").click()
        expect(trow(page, "f-old").get_by_role("alert")).to_be_visible()
        assert not errors, errors
        page.context.close()
        print("OK 4: скачивание под своим именем, ошибка скачивания, просмотр картинки и Esc")

        # 5. Вкладка «Файлы»: в каких задачах, скачивание, формат без чтения
        mock = TaskFilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        spf.open_files(page)
        note = spf.row(page, "f-note")
        expect(note.locator("[data-file-tasks]")).to_contain_text("В задачах:")
        expect(note.locator("[data-file-task]")).to_have_count(2)
        expect(note.locator('[data-file-task="t-3"]')).to_contain_text("#3")
        expect(spf.row(page, "f-head").locator("[data-file-tasks]")).to_have_count(0)
        expect(spf.row(page, "f-img").locator("[data-stored-only]")).to_have_text("Вложение")
        expect(spf.row(page, "f-img").locator("[data-open-card]")).to_have_count(0)
        spf.row(page, "f-img").scroll_into_view_if_needed()
        expect(spf.row(page, "f-img").locator("[data-thumb] img")).to_have_count(1, timeout=10000)
        expect(page.locator("[data-file] [data-download]")).to_have_count(5)
        expect(page.locator("[data-files-toolbar]")).to_contain_text("хранятся без чтения")
        with page.expect_download() as dl:
            spf.row(page, "f-txt").locator("[data-download]").click()
        assert dl.value.suggested_filename == "Протокол замеров.txt"
        spf.row(page, "f-old").locator("[data-download]").click()
        expect(spf.row(page, "f-old").locator("[data-download-error]")).to_be_visible()
        spf.row(page, "f-note").locator("[data-delete]").click()
        expect(page.get_by_role("alertdialog")).to_contain_text("Он пропадёт и из задач: #3, #4.")
        page.keyboard.press("Escape")
        note.locator('[data-file-task="t-4"]').click()
        expect(page).to_have_url(re.compile(r"/projects/p-rd1/tasks/t-4"))
        expect(page.get_by_test_id("task-card")).to_be_visible()
        expect(section(page)).to_be_visible()
        assert not errors, errors
        page.context.close()
        print("OK 5: «В задачах:», скачивание, вложение без чтения")

        # 6. Права только из флагов ответа
        mock = TaskFilesMock("viewer")
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        expect(section(page).locator("[data-task-file]")).to_have_count(2)
        expect(section(page).locator("[data-action=attach-file], [data-action=upload-task-file], [data-detach], [data-delete-from-project]")).to_have_count(0)
        expect(section(page).locator("[data-download]")).to_have_count(2)
        page.keyboard.press("Escape")
        open_card(page, "t-5")
        expect(section(page).locator("[data-task-files-empty]")).to_have_text("Файлов нет.")
        page.context.close()
        mock = TaskFilesMock("owner", archived=True)
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        expect(section(page).locator("[data-task-file]")).to_have_count(2)
        expect(section(page).locator("[data-action=attach-file], [data-action=upload-task-file], [data-detach], [data-delete-from-project]")).to_have_count(0)
        expect(section(page).locator("[data-download]")).to_have_count(2)
        page.context.close()
        # инженер: флаги сервера — открепить можно, удалить нельзя, прикреплять нельзя (не по роли)
        mock = TaskFilesMock("engineer", rights={"can_attach": False, "can_detach": True, "can_delete": False})
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        expect(section(page).locator("[data-detach]")).to_have_count(2)
        expect(section(page).locator("[data-delete-from-project]")).to_have_count(0)
        expect(section(page).locator("[data-action=attach-file]")).to_have_count(0)
        expect(section(page).locator("[data-action=upload-task-file]")).to_have_count(1)
        trow(page, "f-img").locator("[data-detach]").click()
        expect(section(page).locator("[data-detached]")).to_be_visible()
        expect(section(page).locator("[data-action=undo-detach]")).to_have_count(0)  # вернуть — это прикрепить, а его нет
        assert not errors, errors
        page.context.close()
        print("OK 6: наблюдатель, архив, флаги инженера")

        # 7. Ошибка списка, отказы
        mock = TaskFilesMock("owner", task_list_fail=1)
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        expect(section(page)).to_contain_text("Не удалось загрузить файлы задачи.")
        section(page).get_by_role("button", name="Повторить").click()
        expect(section(page).locator("[data-task-file]")).to_have_count(2)
        page.context.close()
        mock = TaskFilesMock("owner", attach_status=409, detach_status=403)
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        section(page).locator("[data-action=attach-file]").click()
        section(page).locator('[data-attach="f-head"]').click()
        expect(section(page).locator("[data-task-files-error]")).to_have_text("В задаче уже 50 файлов — это предел.")
        trow(page, "f-img").locator("[data-detach]").click()
        expect(section(page).locator("[data-task-files-error]")).to_be_visible()
        expect(section(page).locator("[data-task-files-error]")).not_to_have_text("В задаче уже 50 файлов — это предел.")
        expect(trow(page, "f-img")).to_have_count(1)
        expect(section(page).locator("[data-detached]")).to_have_count(0)
        page.context.close()
        # в проекте нет других файлов — выбор пуст
        mock = TaskFilesMock("owner")
        mock.links["t-4"] = [[f["id"], "me", 1] for f in mock.ufiles["p-rd1"]]
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        section(page).locator("[data-action=attach-file]").click()
        expect(section(page).locator("[data-attach-empty]")).to_have_text("Все файлы проекта уже в задаче.")
        assert not errors, errors
        page.context.close()
        print("OK 7: ошибка списка, отказы 409 и 403, пустой выбор")

        # 8. Клавиатура
        mock = TaskFilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        expect(section(page).locator("[data-task-file]")).to_have_count(2)
        btn = section(page).locator("[data-action=attach-file]")
        btn.focus()
        page.keyboard.press("Enter")
        expect(section(page).locator("[data-attach-picker]")).to_be_visible()
        expect(btn).to_have_attribute("aria-expanded", "true")
        section(page).locator('[data-attach="f-txt"]').focus()
        page.keyboard.press("Enter")
        expect(trow(page, "f-txt")).to_have_count(1)
        section(page).locator("[data-attach-picker]").get_by_role("button", name="Готово").click()
        expect(section(page).locator("[data-attach-picker]")).to_have_count(0)
        trow(page, "f-txt").locator("[data-detach]").focus()
        page.keyboard.press("Tab")
        expect(trow(page, "f-txt").locator("[data-delete-from-project]")).to_be_focused()
        page.keyboard.press("Enter")
        expect(page.get_by_role("alertdialog")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("alertdialog")).to_have_count(0)
        expect(page.get_by_test_id("task-card")).to_be_visible()
        assert not errors, errors
        page.context.close()
        print("OK 8: клавиатура и подписи")

        # 9. Снимки
        for width, height in ((1440, 900), (390, 844)):
            for dark in (False, True):
                tag = f"{width}_{'dark' if dark else 'light'}"
                mock = TaskFilesMock("owner")
                page, errors = sp.new_page(browser, mock, width, height, dark)
                open_card(page)
                trow(page, "f-img").scroll_into_view_if_needed()  # миниатюра грузится, когда строка у экрана
                expect(trow(page, "f-img").locator("[data-thumb] img")).to_have_count(1, timeout=10000)
                section(page).locator("[data-action=attach-file]").click()
                section(page).scroll_into_view_if_needed()
                shot_card(page, f"task_files_{tag}")
                section(page).locator("[data-action=attach-file]").click()
                trow(page, "f-img").locator("[data-detach]").click()
                expect(section(page).locator("[data-detached]")).to_be_visible()
                section(page).scroll_into_view_if_needed()
                shot_card(page, f"task_files_detached_{tag}")
                trow(page, "f-note").locator("[data-delete-from-project]").click()
                expect(page.get_by_role("alertdialog")).to_be_visible()
                shot_card(page, f"task_files_delete_{tag}")
                page.keyboard.press("Escape")
                section(page).locator("[data-action=undo-detach]").click()
                trow(page, "f-img").locator("[data-open-preview]").click()
                expect(page.locator("[data-preview-img]")).to_be_visible()
                shot_card(page, f"task_files_preview_{tag}")
                page.keyboard.press("Escape")
                page.keyboard.press("Escape")
                spf.open_files(page)
                spf.row(page, "f-img").scroll_into_view_if_needed()
                expect(spf.row(page, "f-img").locator("[data-thumb] img")).to_have_count(1, timeout=10000)
                spf.shot(page, f"task_files_project_tab_{tag}")
                spt.open_tasks(page)
                spf.shot(page, f"task_files_list_{tag}")
                assert not errors, errors
                page.context.close()
                mock = TaskFilesMock("viewer")
                page, errors = sp.new_page(browser, mock, width, height, dark)
                open_card(page, "t-5")
                expect(section(page).locator("[data-task-files-empty]")).to_be_visible()
                section(page).scroll_into_view_if_needed()
                shot_card(page, f"task_files_empty_viewer_{tag}")
                page.context.close()
        for lang, title, attach in (("en", "Files", "Attach from project"), ("zh", "文件", "从项目附加")):
            for width, height, dark in ((1440, 900, False), (390, 844, True)):
                mock = TaskFilesMock("owner")
                page, errors = sp.new_page(browser, mock, width, height, dark, lang)
                open_card(page)
                expect(section(page).locator("h3")).to_contain_text(title)
                expect(section(page).locator("[data-action=attach-file]")).to_have_text(attach)
                trow(page, "f-img").scroll_into_view_if_needed()  # миниатюра грузится, когда строка у экрана
                expect(trow(page, "f-img").locator("[data-thumb] img")).to_have_count(1, timeout=10000)
                section(page).scroll_into_view_if_needed()
                shot_card(page, f"task_files_{width}_{'dark' if dark else 'light'}_{lang}")
                assert not errors, errors
                page.context.close()
        print("OK 9: снимки 1440/390, светлая и тёмная, en и zh")

        # 10. Закрытие карточки во время загрузки: загрузка не прерывается, ход виден на вкладке «Файлы» и в карточке;
        #     beforeunload, пока идёт загрузка (и на вкладке «Файлы»)
        unload = "() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; }"
        mock = TaskFilesMock("owner")
        mock.hold_uploads = True
        page, errors = sp.new_page(browser, mock)
        open_card(page, "t-5")
        assert page.evaluate(unload) is False
        with page.expect_file_chooser() as fc:
            section(page).locator("[data-action=upload-task-file]").click()
        fc.value.set_files([{"name": "Длинный отчёт.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"}])
        expect(section(page).locator("[data-upload=uploading]")).to_have_count(1, timeout=10000)
        for _ in range(100):
            if mock.held_uploads:
                break
            page.wait_for_timeout(50)
        assert [h[3] for h in mock.held_uploads] == ["Длинный отчёт.pdf"], mock.task_uploads
        assert page.evaluate(unload) is True
        page.keyboard.press("Escape")
        expect(page.get_by_test_id("task-card")).to_have_count(0)
        # карточку открыли снова — загрузка ещё идёт и видна
        page.locator('[data-task-row="t-5"]').click()
        expect(section(page).locator("[data-upload=uploading]")).to_have_count(1, timeout=10000)
        expect(section(page).locator("[data-upload-note]")).to_have_count(0)
        page.get_by_test_id("task-card").get_by_role("button", name="Закрыть").first.click()
        expect(page.get_by_test_id("task-card")).to_have_count(0)
        # вкладка «Файлы»: та же загрузка с пометкой задачи
        page.locator("[data-tab=files]").click()
        expect(page.get_by_test_id("project-files")).to_be_visible()
        bg = page.get_by_test_id("project-files").locator("[data-upload=uploading]")
        expect(bg).to_have_count(1)
        expect(bg.locator("[data-upload-note]")).to_have_text("В задачу #5")
        assert page.evaluate(unload) is True
        mock.release_uploads()  # запрос не отменён: fulfill прошёл бы с ошибкой
        expect(bg).to_have_count(0, timeout=10000)
        expect(page.locator("[data-file]").filter(has_text="Длинный отчёт.pdf")).to_have_count(1)
        expect(page.locator("[data-file]").filter(has_text="Длинный отчёт.pdf").locator("[data-file-task]")).to_have_attribute("data-file-task", "t-5")
        assert page.evaluate(unload) is False
        # своя загрузка на вкладке «Файлы» тоже держит предупреждение
        mock.hold_uploads = True
        page.locator("[data-file-input]").set_input_files([{"name": "Ещё отчёт.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"}])
        expect(page.locator("[data-upload=uploading]")).to_have_count(1, timeout=10000)
        for _ in range(100):
            if mock.held_uploads:
                break
            page.wait_for_timeout(50)
        assert page.evaluate(unload) is True
        mock.hold_uploads = False
        mock.release_uploads()
        expect(page.locator("[data-upload=uploading]")).to_have_count(0, timeout=10000)
        assert page.evaluate(unload) is False
        open_card(page, "t-5")
        expect(trow(page, "f-up1")).to_contain_text("Длинный отчёт.pdf")
        assert not errors, errors
        page.context.close()
        print("OK 10: закрытие карточки не прерывает загрузку; ход на вкладке «Файлы» и в карточке; beforeunload")

        # 11. Отказы проверки файла (signature_mismatch, prepare_*, files_busy) и 403 при загрузке в задачу
        mock = TaskFilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        open_card(page, "t-5")
        names = {"Битая signature.png": "Содержимое файла не совпадает с его расширением",
                 "Долгий timeout.pdf": "Сервер не успел проверить файл. Попробуйте ещё раз",
                 "Сложный memory.pdf": "Файл слишком сложный для проверки",
                 "Сломанный prepfail.pdf": "Сервер не смог проверить файл",
                 "Очередь busy.pdf": "Сервер занят проверкой других файлов. Попробуйте через минуту",
                 "Чужая forbidden-task.pdf": "Загружать файлы в эту задачу может тот, кто может её править."}
        with page.expect_file_chooser() as fc:
            section(page).locator("[data-action=upload-task-file]").click()
        fc.value.set_files([{"name": n, "mimeType": "image/png" if n.endswith(".png") else "application/pdf", "buffer": PNG if n.endswith(".png") else b"%PDF-1.4 test"} for n in names])
        errs_up = section(page).locator("[data-upload=error]")
        expect(errs_up).to_have_count(len(names), timeout=15000)
        for n, text in names.items():
            expect(errs_up.filter(has_text=n)).to_contain_text(text)
        expect(errs_up.filter(has_text="Чужая forbidden-task.pdf")).not_to_contain_text("Нет прав на загрузку в этот проект")
        expect(section(page).locator("[data-task-file]")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 11: signature_mismatch, prepare_timeout, memory_limit, prepare_failed, files_busy, 403 attach")

        # 12. Фокус: выбор «Прикрепить из проекта», просмотр картинки, окно удаления; 404 при откреплении; не картинка в /view
        inside = "(sel) => !!document.activeElement?.closest(sel)"
        mock = TaskFilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        expect(section(page).locator("[data-task-file]")).to_have_count(2)
        btn = section(page).locator("[data-action=attach-file]")
        btn.click()
        picker = section(page).locator("[data-attach-picker]")
        expect(picker.locator("[data-attach]").first).to_be_focused()  # фокус внутри выбора
        for _ in range(6):
            page.keyboard.press("Tab")
            assert page.evaluate(inside, "[data-attach-picker]"), "Tab ушёл из выбора"
        page.keyboard.press("Shift+Tab")
        assert page.evaluate(inside, "[data-attach-picker]")
        page.keyboard.press("Escape")
        expect(picker).to_have_count(0)
        expect(btn).to_be_focused()
        expect(page.get_by_test_id("task-card")).to_be_visible()
        btn.press("Enter")
        expect(picker.locator("[data-attach]").first).to_be_focused()
        picker.locator("[data-attach-done]").click()
        expect(btn).to_be_focused()
        # просмотр картинки: Tab по кругу внутри окна
        thumb = trow(page, "f-img").locator("[data-open-preview]")
        thumb.click()
        preview = page.locator('[data-image-preview="f-img"]')
        expect(preview).to_be_visible()
        for _ in range(5):
            page.keyboard.press("Tab")
            assert page.evaluate(inside, "[data-image-preview]"), "Tab ушёл из просмотра"
        page.keyboard.press("Shift+Tab")
        assert page.evaluate(inside, "[data-image-preview]")
        page.keyboard.press("Escape")
        expect(preview).to_have_count(0)
        expect(thumb).to_be_focused()
        # окно удаления: фокус на «Отмена», Tab внутри, Esc — обратно на корзину
        trash = trow(page, "f-note").locator("[data-delete-from-project]")
        trash.click()
        dialog = page.get_by_role("alertdialog")
        expect(dialog.locator("[data-cancel-delete]")).to_be_focused()
        for _ in range(3):
            page.keyboard.press("Tab")
            assert page.evaluate(inside, "[role=alertdialog]"), "Tab ушёл из окна удаления"
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(trash).to_be_focused()
        expect(page.get_by_test_id("task-card")).to_be_visible()
        # после удаления фокус — на соседний файл, после последнего — на первую кнопку раздела, а не на <body>
        trash.click()
        dialog.locator("[data-confirm-delete]").click()
        expect(trow(page, "f-note")).to_have_count(0, timeout=10000)
        expect(trow(page, "f-img").locator("[data-delete-from-project]")).to_be_focused()
        trow(page, "f-img").locator("[data-delete-from-project]").press("Enter")
        dialog.locator("[data-confirm-delete]").click()
        expect(section(page).locator("[data-task-file]")).to_have_count(0, timeout=10000)
        expect(btn).to_be_focused()
        page.keyboard.press("Escape")  # фокус не потерян: Esc закрывает карточку как обычно
        expect(page.get_by_test_id("task-card")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        # 404 task_file_not_found при откреплении: текст и строка пропадает (список обновлён)
        mock = TaskFilesMock("owner", detach_status=404)
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        trow(page, "f-img").locator("[data-detach]").click()
        expect(section(page).locator("[data-task-files-error]")).to_have_text("Этого файла уже нет в задаче.")
        expect(trow(page, "f-img")).to_have_count(0, timeout=10000)
        expect(section(page).locator("[data-task-files-count]")).to_have_text("1")
        expect(section(page).locator("[data-detached]")).to_have_count(0)
        page.context.close()
        # /view ответил не картинкой (HTML) — не показываем, ничего не исполняется
        mock = TaskFilesMock("owner")
        mock.view_html.add("f-img")
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        expect(trow(page, "f-img").locator("[data-open-preview]")).to_be_visible()
        trow(page, "f-img").locator("[data-open-preview]").click()
        preview = page.locator('[data-image-preview="f-img"]')
        expect(preview.get_by_role("alert")).to_contain_text("Не удалось показать картинку")
        expect(preview.locator("[data-preview-img]")).to_have_count(0)
        expect(trow(page, "f-img").locator("[data-thumb] img")).to_have_count(0)
        assert page.evaluate("() => window.__pwned") is None
        assert not errors, errors
        page.context.close()
        print("OK 12: фокус в выборе, просмотре и окне удаления; 404 при откреплении; /view не картинкой")

        # 13. Выход из аккаунта и истёкшая сессия (401): загрузка в задачу отменяется, картинки прежнего пользователя освобождаются
        blobs = """(() => { const make = URL.createObjectURL.bind(URL), drop = URL.revokeObjectURL.bind(URL);
          window.__blobs = { made: [], gone: [] };
          URL.createObjectURL = (o) => { const u = make(o); if (o && String(o.type).startsWith('image/')) window.__blobs.made.push(u); return u; };
          URL.revokeObjectURL = (u) => { window.__blobs.gone.push(u); drop(u); }; })()"""
        for how in ("logout", "401"):
            mock = TaskFilesMock("owner")
            mock.hold_uploads = True
            page, errors = sp.new_page(browser, mock)
            page.add_init_script(blobs)
            failed = []
            page.on("requestfailed", lambda r: failed.append(r.url) if r.method == "POST" and r.url.endswith("/user-files") else None)
            open_card(page)
            trow(page, "f-img").scroll_into_view_if_needed()
            expect(trow(page, "f-img").locator("[data-thumb] img")).to_be_visible(timeout=10000)
            with page.expect_file_chooser() as fc:
                section(page).locator("[data-action=upload-task-file]").click()
            fc.value.set_files([{"name": "Отчёт.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"}])
            for _ in range(100):
                if mock.held_uploads:
                    break
                page.wait_for_timeout(50)
            assert mock.held_uploads, mock.task_uploads
            assert page.evaluate(unload) is True
            made = page.evaluate("() => window.__blobs.made.slice()")
            assert made, "миниатюра не создана"
            if how == "logout":
                page.keyboard.press("Escape")
                expect(page.get_by_test_id("task-card")).to_have_count(0)
                page.evaluate("p => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }", "/profile")
                out = page.get_by_role("button", name="Выйти", exact=True)
                expect(out).to_be_visible(timeout=15000)
                out.click()
            else:
                mock.expired = True
                trow(page, "f-note").locator("[data-detach]").click()
                expect(page.locator("[aria-labelledby=auth-title]")).to_be_visible(timeout=10000)
            page.wait_for_function("() => !localStorage.getItem('zapusk.authToken')", timeout=10000)
            for _ in range(100):
                if failed:
                    break
                page.wait_for_timeout(50)
            assert failed, f"{how}: загрузка не отменена"
            assert page.evaluate(unload) is False, f"{how}: beforeunload после выхода"
            gone = page.evaluate("() => window.__blobs.gone.slice()")
            assert set(made) <= set(gone), f"{how}: картинки не освобождены {made} {gone}"
            mock.held_uploads = []  # запросы уже отменены браузером
            assert not errors, errors
            page.context.close()
        print("OK 13: выход и 401 — загрузка отменена, beforeunload снят, кэш картинок очищен")

        # 14. Несколько файлов сразу: мелкие не ждут большой; одновременно не больше трёх, остальные «В очереди»;
        #     все байты ушли — «Проверка…», а не «0 %»
        def wait_held(mock, n):
            for _ in range(200):
                if len(mock.held_uploads) >= n:
                    break
                page.wait_for_timeout(50)
            return len(mock.held_uploads)
        # Перехваченный запрос браузер не передаёт по сети, и событий хода отправки нет. Эмулируем то, что браузер
        # присылает, когда все байты ушли: progress (loaded = total) и load у xhr.upload
        sent_all = """(() => { const send = XMLHttpRequest.prototype.send;
          XMLHttpRequest.prototype.send = function (body) {
            send.call(this, body);
            if (!(body instanceof FormData)) return;
            const size = [...body.values()].reduce((n, v) => n + (v instanceof Blob ? v.size : 0), 0);
            const up = this.upload;
            setTimeout(() => {
              up.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded: size, total: size }));
              up.dispatchEvent(new ProgressEvent('load', { lengthComputable: true, loaded: size, total: size }));
            }, 100);
          }; })()"""
        pdf = {"name": "Отчёт испытаний big.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 " + b"0" * 200_000}
        small = [{"name": "Стенд сбоку.png", "mimeType": "image/png", "buffer": PNG},
                 {"name": "Замеры.txt", "mimeType": "text/plain", "buffer": TXT}]
        mock = TaskFilesMock("owner")
        mock.hold_names = {"big"}
        page, errors = sp.new_page(browser, mock)
        page.add_init_script(sent_all)
        open_card(page, "t-5")
        with page.expect_file_chooser() as fc:
            section(page).locator("[data-action=upload-task-file]").click()
        fc.value.set_files([pdf, *small])
        assert wait_held(mock, 1) == 1
        # PNG и TXT ушли параллельно с PDF и уже в задаче, PDF ещё идёт
        expect(section(page).locator("[data-task-file]")).to_have_count(2, timeout=10000)
        big = section(page).locator("[data-upload=uploading]").filter(has_text="Отчёт испытаний big.pdf")
        expect(big).to_have_count(1)
        expect(big.locator("[data-upload-label]")).not_to_have_text("В очереди")
        expect(big).to_have_attribute("data-upload-phase", "checking", timeout=10000)
        expect(big.locator("[data-upload-label]")).to_have_text("Проверка…")
        assert sorted(n for _, _, n in mock.task_uploads) == sorted(["Отчёт испытаний big.pdf", "Стенд сбоку.png", "Замеры.txt"]), mock.task_uploads
        mock.release_uploads()
        expect(section(page).locator("[data-upload]")).to_have_count(0, timeout=10000)
        expect(section(page).locator("[data-task-file]")).to_have_count(3)
        assert not errors, errors
        page.context.close()
        # пять файлов, сервер отвечает медленно: три уходят, два ждут; отмена из очереди — файл не отправляется
        names = [f"Лист {i} big.pdf" for i in range(1, 6)]
        mock = TaskFilesMock("owner")
        mock.hold_uploads = True
        page, errors = sp.new_page(browser, mock)
        page.add_init_script(sent_all)
        open_card(page, "t-5")
        with page.expect_file_chooser() as fc:
            section(page).locator("[data-action=upload-task-file]").click()
        fc.value.set_files([{**pdf, "name": n} for n in names])
        assert wait_held(mock, 3) == 3
        page.wait_for_timeout(500)
        assert len(mock.task_uploads) == 3, mock.task_uploads  # не больше трёх запросов сразу
        queued = section(page).locator("[data-upload-phase=queued]")
        expect(queued).to_have_count(2)
        expect(queued.first.locator("[data-upload-label]")).to_have_text("В очереди")
        expect(section(page).locator("[data-upload-phase=checking]")).to_have_count(3, timeout=10000)
        last = section(page).locator("[data-upload]").filter(has_text="Лист 5 big.pdf")
        expect(last).to_have_attribute("data-upload-phase", "queued")
        last.get_by_role("button", name="Отменить загрузку").click()
        expect(last).to_have_count(0)
        mock.hold_uploads = False
        mock.release_uploads()
        expect(section(page).locator("[data-upload]")).to_have_count(0, timeout=15000)
        assert sorted(n for _, _, n in mock.task_uploads) == sorted(names[:4]), mock.task_uploads
        expect(section(page).locator("[data-task-file]")).to_have_count(4)
        assert not errors, errors
        page.context.close()
        # снимки очереди: 1440 и 390, светлая и тёмная
        for width, height in ((1440, 900), (390, 844)):
            for dark in (False, True):
                mock = TaskFilesMock("owner")
                mock.hold_uploads = True
                page, errors = sp.new_page(browser, mock, width, height, dark)
                page.add_init_script(sent_all)
                open_card(page, "t-5")
                with page.expect_file_chooser() as fc:
                    section(page).locator("[data-action=upload-task-file]").click()
                fc.value.set_files([{**pdf, "name": n} for n in names[:4]])
                assert wait_held(mock, 3) == 3
                expect(section(page).locator("[data-upload-phase=checking]")).to_have_count(3, timeout=10000)
                expect(section(page).locator("[data-upload-phase=queued]")).to_have_count(1)
                section(page).scroll_into_view_if_needed()
                shot_card(page, f"task_files_queue_{width}_{'dark' if dark else 'light'}")
                mock.held_uploads = []
                assert not errors, errors
                page.context.close()
        print("OK 14: до трёх загрузок сразу, «В очереди», «Проверка…», отмена из очереди")

        # 15. «Удалить из проекта» в карточке: строка и счётчик меняются сразу после ответа, не дожидаясь нового списка;
        #     при ошибке файл остаётся
        for width, height in ((1440, 900), (390, 844)):
            for dark in (False, True):
                tag = f"{width}_{'dark' if dark else 'light'}"
                mock = TaskFilesMock("owner")
                page, errors = sp.new_page(browser, mock, width, height, dark)
                open_card(page)
                expect(section(page).locator("[data-task-file]")).to_have_count(2)
                mock.hold_task_lists = True  # новый список файлов задачи сервер отдаёт медленно
                trow(page, "f-note").locator("[data-delete-from-project]").click()
                page.get_by_role("alertdialog").locator("[data-confirm-delete]").click()
                expect(page.get_by_role("alertdialog")).to_have_count(0)
                expect(trow(page, "f-note")).to_have_count(0, timeout=1500)
                expect(section(page).locator("[data-task-files-count]")).to_have_text("1")
                assert mock.held_lists, "список файлов задачи не перезапрошен"
                section(page).scroll_into_view_if_needed()
                shot_card(page, f"task_files_deleted_{tag}")
                mock.hold_task_lists = False
                mock.release_task_lists()
                page.wait_for_timeout(300)
                expect(trow(page, "f-note")).to_have_count(0)
                expect(section(page).locator("[data-task-files-count]")).to_have_text("1")
                assert not errors, errors
                page.context.close()
        mock = TaskFilesMock("owner")
        mock.delete_status = 403
        page, errors = sp.new_page(browser, mock)
        open_card(page)
        trow(page, "f-note").locator("[data-delete-from-project]").click()
        page.get_by_role("alertdialog").locator("[data-confirm-delete]").click()
        expect(page.locator("[data-delete-error]")).to_be_visible()
        page.keyboard.press("Escape")
        expect(trow(page, "f-note")).to_have_count(1)
        expect(section(page).locator("[data-task-files-count]")).to_have_text("2")
        assert not errors, errors
        page.context.close()
        print("OK 15: удаление из проекта в карточке — строка и счётчик сразу, при ошибке файл остаётся")

        # 16. Файлы выбраны раньше, чем пришёл список форматов: ждут его «В очереди», затем уходят (TXT и PNG сервер принимает,
        #     в запасном списке их нет). Карточка задачи и вкладка «Файлы» проекта.
        def wait_formats(mock):
            for _ in range(200):
                if mock.formats_gets:
                    break
                page.wait_for_timeout(50)
            assert mock.formats_gets, "фронт не спросил GET /user-files/formats"
        mock = TaskFilesMock("owner")
        mock.hold_formats = True
        page, errors = sp.new_page(browser, mock)
        open_card(page, "t-5")
        wait_formats(mock)
        with page.expect_file_chooser() as fc:
            section(page).locator("[data-action=upload-task-file]").click()
        fc.value.set_files(small)
        expect(section(page).locator("[data-upload-phase=queued]")).to_have_count(2)
        expect(section(page).locator("[data-upload=error]")).to_have_count(0)
        page.wait_for_timeout(500)
        assert not mock.task_uploads, ("ушло до списка форматов", mock.task_uploads)
        mock.release_formats()
        expect(section(page).locator("[data-task-file]")).to_have_count(2, timeout=10000)
        expect(section(page).locator("[data-upload]")).to_have_count(0)
        assert sorted(n for _, _, n in mock.task_uploads) == sorted(f["name"] for f in small), mock.task_uploads
        assert not errors, errors
        page.context.close()
        # фокус на «Отменить загрузку» ждущей строки остаётся после ответа списка (строка меняется на месте)
        mock = TaskFilesMock("owner")
        mock.hold_formats = True
        mock.hold_uploads = True
        page, errors = sp.new_page(browser, mock)
        open_card(page, "t-5")
        wait_formats(mock)
        with page.expect_file_chooser() as fc:
            section(page).locator("[data-action=upload-task-file]").click()
        fc.value.set_files(small)
        first = section(page).locator("[data-upload-phase=queued]").filter(has_text=small[0]["name"])
        first.get_by_role("button", name="Отменить загрузку").focus()
        mock.release_formats()
        assert wait_held(mock, 2) == 2
        page.wait_for_timeout(300)
        focused = page.evaluate("() => { const a = document.activeElement; return [a?.tagName, a?.getAttribute('aria-label') || a?.textContent || '', a?.closest('[data-upload]')?.textContent || ''] }")
        assert focused[0] == "BUTTON" and small[0]["name"] in focused[2], ("фокус потерян после ответа списка", focused)
        mock.hold_uploads = False
        mock.release_uploads()
        expect(section(page).locator("[data-task-file]")).to_have_count(2, timeout=10000)
        assert not errors, errors
        page.context.close()
        # карточку закрыли, пока список грузится: загрузка в задачу идёт дальше и проверяется по списку сервера
        mock = TaskFilesMock("owner")
        mock.hold_formats = True
        page, errors = sp.new_page(browser, mock)
        open_card(page, "t-5")
        wait_formats(mock)
        with page.expect_file_chooser() as fc:
            section(page).locator("[data-action=upload-task-file]").click()
        fc.value.set_files(small)
        expect(section(page).locator("[data-upload-phase=queued]")).to_have_count(2)
        page.locator("body").focus()
        page.keyboard.press("Escape")
        expect(page.get_by_test_id("task-card")).to_have_count(0)
        page.wait_for_timeout(300)
        mock.release_formats()
        for _ in range(100):
            if len(mock.task_uploads) == 2:
                break
            page.wait_for_timeout(50)
        assert sorted(n for _, _, n in mock.task_uploads) == sorted(f["name"] for f in small), ("после закрытия карточки", mock.task_uploads)
        assert all(tid == "t-5" for _, tid, _ in mock.task_uploads), mock.task_uploads
        assert not errors, errors
        page.context.close()
        # вкладка «Файлы»: то же; отмена файла, ждущего список, — он не отправляется
        mock = TaskFilesMock("owner")
        mock.hold_formats = True
        page, errors = sp.new_page(browser, mock)
        spf.open_files(page)
        wait_formats(mock)
        before = page.locator("[data-file]").count()
        page.locator("[data-file-input]").set_input_files([*small, {**small[0], "name": "Лишний снимок.png"}])
        waiting = page.locator("[data-upload-phase=queued]")
        expect(waiting).to_have_count(3)
        expect(page.locator("[data-upload=error]")).to_have_count(0)
        waiting.filter(has_text="Лишний снимок.png").get_by_role("button", name="Отменить загрузку").click()
        expect(waiting).to_have_count(2)
        mock.release_formats()
        expect(page.locator("[data-file]")).to_have_count(before + 2, timeout=10000)
        expect(page.locator("[data-upload]")).to_have_count(0)
        assert sorted(n for _, _, n in mock.task_uploads) == sorted(f["name"] for f in small), mock.task_uploads
        assert not errors, errors
        page.context.close()
        # список не пришёл (500): прежняя проверка по запасному списку — TXT отклонён, на сервер не ушёл
        mock = TaskFilesMock("owner")
        mock.formats_fail = True
        page, errors = sp.new_page(browser, mock)
        open_card(page, "t-5")
        wait_formats(mock)
        page.wait_for_timeout(300)
        with page.expect_file_chooser() as fc:
            section(page).locator("[data-action=upload-task-file]").click()
        fc.value.set_files(small[1:])
        expect(section(page).locator("[data-upload=error]")).to_contain_text("Формат .txt не читается", timeout=10000)
        page.wait_for_timeout(300)
        assert not mock.task_uploads, mock.task_uploads
        assert not errors, errors
        page.context.close()
        print("OK 16: файлы, выбранные до списка форматов, ждут его; без списка — запасной")

        browser.close()
        print("OK site_task_files")


if __name__ == "__main__":
    main()
