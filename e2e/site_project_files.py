"""Вкладка «Файлы» проекта на моках: те же ручки, что у «Моих файлов» (POST, GET ?project_id, DELETE /user-files)
и права api/user_files.py: загружают owner, architect, engineer; удаляет владелец проекта или загрузивший.

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 &
    SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_project_files.py [OUT_DIR]

Сценарии:
1. Владелец: вкладка между «Задачи» и «Участники», счётчик из files_count; имя, размер, кто и когда загрузил
   (вы, @id, бывший участник), состояние чтения; «Как я понял» открывает карточку из «Моих файлов».
2. Загрузка: несколько файлов сразу, форматы и лимит из GET /user-files/formats (JPG от сервера принимается, лимит
   формата — до отправки); отказы сервера — квота, нет прав, формат; файл появляется в списке, счётчик растёт.
3. Удаление: окно с именем файла и последствиями, Esc закрывает, DELETE, счётчик уменьшается; 403 — понятный текст.
4. Инженер: удаление только своих файлов. Наблюдатель и аудитор, архивный проект — только чтение.
   Новый сервер (can_upload, can_delete в ответе) — права из флагов, не по роли.
5. Пустой список: одно действие «Загрузить файл»; у наблюдателя — без кнопки. Ошибка списка — «Повторить».
5a. Уход на другую вкладку или страницу во время очереди: текущая загрузка отменена, следующие файлы не отправляются.
6. Клавиатура: вкладка и кнопки доступны с Tab, у кнопок удаления — подпись с именем файла.
7. Снимки 1440 и 390, светлая и тёмная; en и zh — без обрезанного текста и горизонтальной прокрутки.
Без SITE_E2E_URL_PROJECTS сценарий пропускается.
"""
import copy
import os
import re
import shutil
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_projects as sp  # noqa: E402
from site_mock_api import ago  # noqa: E402

BASE_ON = sp.BASE_ON
U, ME = sp.U, sp.ME
SHOTS = os.environ.get("SHOTS_DIR")  # куда ещё скопировать снимки (dev-manager/shots/project-files)
MB = 1024 * 1024
WRITE = ("owner", "architect", "engineer")
DOC = {
    "schema": "zapusk.doc/1", "file_id": "f-note", "kind": "note", "reader": {"name": "docx", "version": "1"}, "status": "ok", "errors": [],
    "geometry": None, "title_block": None, "dimensions": [], "tables": [], "formulas": [], "text_chunks": [],
    "params": [{"key": "thrust_N", "label_raw": "Тяга номинальная", "value": 2000, "unit": "Н", "si_value": 2000, "ref": {"paragraph": 12},
                "confidence": 0.95, "value_id": "params/0", "needs_confirm": False, "card": "main"}],
}


def ufile(fid, pid, name, size, status, by, hours, kind=None, error=None, total=0):
    ext = name[name.rfind("."):].lower()
    return {"id": fid, "project_id": pid, "name": name, "ext": ext, "size": size, "sha256": "ab" * 32, "status": status, "error_code": error,
            "kind": kind, "reader": None, "values_total": total, "values_confirm": 0, "values_confirmed": 0, "chunks": 4 if status == "ready" else None,
            "uploaded_by": by, "created_at": ago(hours=hours), "read_at": None}


class FilesMock(sp.ProjectsMock):
    """my_role — роль в p-rd1 (как в site_projects). В p-rd1 три файла: мой, @dvolkov и бывшего участника."""

    def __init__(self, my_role="owner", list_fail=0, delete_status=None, flags=None):
        super().__init__(my_role)
        self.flags = flags  # новый сервер (project_files.md v1): {"can_upload": bool, "can_delete": {fid: bool}}
        self.ufiles = {
            "p-rd1": [
                ufile("f-note", "p-rd1", "Расчётная записка РД-1.docx", int(1.4 * MB), "ready", ME["id"], 30, kind="note", total=1),
                ufile("f-head", "p-rd1", "Форсуночная головка — сборка.step", 18 * MB, "reading", U["dv"]["id"], 2, kind="model3d"),
                ufile("f-old", "p-rd1", "Испытания 2025.xlsx", 380 * 1024, "error", "u-left", 300, error="reader_failed"),
            ],
            "p-arch": [ufile("f-arch", "p-arch", "Сопло v1.pdf", 2 * MB, "ready", ME["id"], 2000, kind="drawing")],
        }
        self.list_fail = list_fail  # столько первых GET списка отвечают 500
        self.delete_status = delete_status
        self.uploads = []
        self.hold = False  # True — ответ на загрузку не отправляется (очередь «висит» на первом файле)
        self.held = []
        self.deleted = []
        self.reads = 0

    def view(self, pid):
        return {**super().view(pid), "files_count": len(self.ufiles.get(pid, []))}

    def handle(self, route):
        # multipart с бинарными байтами: родитель читает post_data как UTF-8 JSON — загрузку разбираем сами
        req = route.request
        if req.method == "POST" and re.sub(r"^/api", "", urlparse(req.url).path) == "/user-files":
            return self.projects_api(route, "POST", "/user-files", {}, None)
        return super().handle(route)

    def projects_api(self, route, method, path, q, body):
        req = route.request
        if path == "/user-files/formats":
            exts = [".pdf", ".docx", ".xlsx", ".csv", ".step", ".stp", ".stl", ".3mf", ".obj", ".jpg"]
            items = [{"ext": e, "enabled": True, "kind": "note", "max_bytes": 2 * MB if e == ".jpg" else 100 * MB} for e in exts]
            items.append({"ext": ".dwg", "enabled": False, "kind": "drawing", "max_bytes": 100 * MB, "reason": "DWG пока не читается"})
            return self.ok(route, {"items": items, "enabled": exts, "max_bytes": 100 * MB})
        if path == "/user-files" and method == "GET":
            pid = (q.get("project_id") or [""])[0]
            self.reads += 1
            if self.list_fail > 0:
                self.list_fail -= 1
                return self.err(route, 500, "internal")
            # как сервер: чтение идёт — через пару опросов файл прочитан
            for f in self.ufiles.get(pid, []):
                if f["status"] == "reading" and self.reads > 3:
                    f.update(status="ready", chunks=12, values_total=3)
            items = sorted(self.ufiles.get(pid, []), key=lambda f: f["created_at"], reverse=True)
            if self.flags is None:
                return self.ok(route, {"items": items})
            items = [{**f, "stored_only": False, "can_delete": self.flags["can_delete"].get(f["id"], False)} for f in items]
            return self.ok(route, {"items": items, "can_upload": self.flags["can_upload"], "features": {"task_files": False, "download": False, "stored_formats": False}})
        if path == "/user-files" and method == "POST":
            raw = (req.post_data_buffer or b"").decode("utf-8", "replace")
            pid = (re.search(r'name="project_id"\r\n\r\n([^\r]*)', raw) or [None, ""])[1]
            name = (re.search(r'filename="([^"]*)"', raw) or [None, "file"])[1]
            self.uploads.append((pid, name))
            if self.hold:
                self.held.append(route)
                return None
            role = self.my(pid)
            if role not in WRITE or "forbidden" in name:
                return self.err(route, 403, "forbidden", "Недостаточно прав в проекте")
            if "quota" in name:
                return self.err(route, 413, "quota_exceeded", "Превышена квота файлов 1024 МБ")
            if name.endswith(".txt"):
                return self.err(route, 422, "invalid_extension", "Поддерживаются: .pdf")
            f = ufile(f"f-new{len(self.uploads)}", pid, name, 5000, "queued", ME["id"], 0)
            self.ufiles.setdefault(pid, []).append(f)
            return self.ok(route, f, 202)
        m = re.fullmatch(r"/user-files/([^/]+)(/document|/values)?", path)
        if m:
            fid, sub = m.groups()
            if sub == "/document":
                return self.ok(route, {**DOC, "file_id": fid})
            if sub == "/values":
                return self.ok(route, {"items": []})
            if method == "DELETE":
                self.deleted.append(fid)
                if self.delete_status:
                    return self.err(route, self.delete_status, "forbidden", "Удалить файл может владелец проекта или загрузивший")
                for pid, items in self.ufiles.items():
                    self.ufiles[pid] = [f for f in items if f["id"] != fid]
                return self.ok(route, None)
        return super().projects_api(route, method, path, q, body)


def open_files(page, pid="p-rd1"):
    sp.open_project(page, pid, "files")
    expect(page.get_by_test_id("project-files")).to_be_visible(timeout=15000)


def row(page, fid):
    return page.locator(f'[data-file="{fid}"]')


HIDE_EMAILS = """() => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) n.nodeValue = n.nodeValue.replace(/[\\w.+-]+@[\\w-]+\\.[\\w.]+/g, "•••");
}"""


def shot(page, name):
    page.evaluate(HIDE_EMAILS)  # почта в подвале меню не попадает на снимки
    sp.shot(page, name)
    if SHOTS:
        Path(SHOTS).mkdir(parents=True, exist_ok=True)
        shutil.copy(sp.OUT / f"{name}.png", Path(SHOTS) / f"{name}.png")


def main():
    if not BASE_ON:
        print("skip: SITE_E2E_URL_PROJECTS не задан")
        print("OK site_project_files")
        return
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Владелец: вкладка, счётчик, список, карточка «Как я понял»
        mock = FilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        sp.open_project(page)
        tabs = page.get_by_role("tab")
        expect(tabs).to_have_count(6)
        names = [tabs.nth(i).get_attribute("data-tab") for i in range(6)]
        assert names[1:4] == ["tasks", "files", "members"], names
        expect(page.locator("[data-tab=files] [data-files-count]")).to_have_text("3")
        page.locator("[data-tab=files]").click()
        expect(page).to_have_url(re.compile(r"\?tab=files$"))
        expect(page.get_by_test_id("project-files")).to_be_visible()
        expect(page.locator("[data-file]")).to_have_count(3)
        expect(row(page, "f-note").locator("[data-file-meta]")).to_contain_text("загрузили вы")
        expect(row(page, "f-head").locator("[data-file-meta]")).to_contain_text("загрузил(а) @dvolkov")
        expect(row(page, "f-old").locator("[data-file-meta]")).to_contain_text("бывший участник")
        expect(row(page, "f-note").locator("[data-file-meta]")).to_contain_text("1,4 МБ")
        expect(row(page, "f-note").locator("[data-status-badge]")).to_have_text("Прочитан")
        expect(row(page, "f-old").locator("[data-status-badge]")).to_have_text("Ошибка чтения")
        expect(row(page, "f-old").locator("[data-file-error]")).to_be_visible()
        # чтение идёт — список опрашивается, пока файл не прочитан
        expect(row(page, "f-head").locator("[data-status-badge]")).to_have_text("Прочитан", timeout=15000)
        row(page, "f-note").locator("[data-open-card]").click()
        expect(page.locator('[data-file-card="f-note"]')).to_be_visible()
        expect(page.locator('[data-file-card="f-note"]')).to_contain_text("Тяга номинальная")
        assert page.locator("[data-file-card]").count() == 1
        # владелец удаляет любой файл
        expect(page.locator("[data-file] [data-delete]")).to_have_count(3)
        expect(row(page, "f-head").locator("[data-delete]")).to_have_attribute("aria-label", "Удалить «Форсуночная головка — сборка.step»")
        print("OK 1: вкладка, счётчик, кто и когда, состояние чтения, карточка")

        # 2. Загрузка: несколько файлов, форматы и лимиты с сервера, отказы
        toolbar = page.locator("[data-files-toolbar]")
        expect(toolbar).to_contain_text("JPG")
        accept = page.locator("[data-file-input]").get_attribute("accept")
        assert ".jpg" in accept and ".dwg" not in accept.split(","), accept
        page.locator("[data-file-input]").set_input_files([
            {"name": "Стенд — фото.jpg", "mimeType": "image/jpeg", "buffer": b"\xff\xd8\xff" + b"0" * 100},
            {"name": "Большой снимок.jpg", "mimeType": "image/jpeg", "buffer": b"\xff\xd8\xff" + b"0" * (2 * MB + 10)},
            {"name": "Заметка.exe", "mimeType": "application/octet-stream", "buffer": b"MZ00"},
            {"name": "Отчёт quota.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"},
            {"name": "Отчёт forbidden.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"},
        ])
        up = page.locator("[data-upload=error]")
        expect(up).to_have_count(4, timeout=15000)
        expect(up.filter(has_text="Большой снимок.jpg")).to_contain_text("Файл больше 2 МБ")
        expect(up.filter(has_text="Заметка.exe")).to_contain_text("Формат .exe не читается")
        expect(up.filter(has_text="Отчёт quota.pdf")).to_contain_text("В проекте закончилось место для файлов")
        expect(up.filter(has_text="Отчёт forbidden.pdf")).to_contain_text("Нет прав на загрузку в этот проект")
        # до трёх загрузок сразу — порядок прихода на сервер не фиксирован
        assert sorted(n for _, n in mock.uploads) == sorted(["Стенд — фото.jpg", "Отчёт quota.pdf", "Отчёт forbidden.pdf"]), mock.uploads
        assert all(pid == "p-rd1" for pid, _ in mock.uploads), mock.uploads
        expect(page.locator("[data-file]")).to_have_count(4)
        expect(page.locator("[data-file]").filter(has_text="Стенд — фото.jpg").locator("[data-status-badge]")).to_have_text("В очереди")
        expect(page.locator("[data-tab=files] [data-files-count]")).to_have_text("4")
        up.filter(has_text="Заметка.exe").get_by_role("button", name="Скрыть").click()
        expect(up).to_have_count(3)
        # перетаскивание: тот же путь, что и выбор
        dt = page.evaluate_handle("""() => { const dt = new DataTransfer();
            dt.items.add(new File(['%PDF-1.4'], 'Перетащенный.pdf', { type: 'application/pdf' })); return dt; }""")
        zone = page.get_by_test_id("project-files")
        zone.dispatch_event("dragover", {"dataTransfer": dt})
        expect(zone).to_have_attribute("data-drag", "true")
        zone.dispatch_event("drop", {"dataTransfer": dt})
        expect(page.locator("[data-file]").filter(has_text="Перетащенный.pdf")).to_have_count(1, timeout=15000)
        expect(page.locator("[data-tab=files] [data-files-count]")).to_have_text("5")
        shot(page, "project_files_owner_1440_light")
        print("OK 2: загрузка нескольких, форматы с сервера, отказы, перетаскивание")

        # 3. Удаление с подтверждением, Esc, счётчик
        row(page, "f-old").locator("[data-delete]").click()
        dialog = page.get_by_role("alertdialog")
        expect(dialog).to_contain_text("Испытания 2025.xlsx")
        expect(dialog).to_contain_text("у всех участников")
        # фокус по умолчанию — на «Отмена»: Enter сразу не удаляет; Tab не уходит из окна; после Esc — снова на корзине
        expect(dialog.locator("[data-cancel-delete]")).to_be_focused()
        for _ in range(3):
            page.keyboard.press("Tab")
            assert page.evaluate("() => !!document.activeElement?.closest('[role=alertdialog]')")
        page.keyboard.press("Shift+Tab")
        assert page.evaluate("() => !!document.activeElement?.closest('[role=alertdialog]')")
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(row(page, "f-old").locator("[data-delete]")).to_be_focused()
        assert mock.deleted == []
        row(page, "f-old").locator("[data-delete]").click()
        dialog.locator("[data-confirm-delete]").click()
        expect(row(page, "f-old")).to_have_count(0)
        assert mock.deleted == ["f-old"], mock.deleted
        expect(page.locator("[data-tab=files] [data-files-count]")).to_have_text("4")
        # фокус после удаления — на корзине соседнего файла, а не на <body>
        page.wait_for_function("() => document.activeElement?.matches('[data-file] [data-delete]')", timeout=5000)
        assert not errors, errors
        page.context.close()
        mock = FilesMock("owner", delete_status=403)
        page, errors = sp.new_page(browser, mock)
        open_files(page)
        row(page, "f-head").locator("[data-delete]").click()
        page.get_by_role("alertdialog").locator("[data-confirm-delete]").click()
        expect(page.locator("[data-delete-error]")).to_have_text("Удалить файл может владелец проекта или тот, кто его загрузил")
        expect(row(page, "f-head")).to_have_count(1)
        assert not errors, errors
        page.context.close()
        print("OK 3: удаление — окно, Esc, DELETE, счётчик, 403")

        # 4. Роли: инженер — удаляет только своё; наблюдатель, аудитор, архив — только чтение
        mock = FilesMock("engineer")
        page, errors = sp.new_page(browser, mock)
        open_files(page)
        expect(page.locator("[data-files-toolbar] [data-action=upload-file]")).to_be_visible()
        expect(row(page, "f-note").locator("[data-delete]")).to_have_count(1)
        expect(row(page, "f-head").locator("[data-delete]")).to_have_count(0)
        expect(row(page, "f-old").locator("[data-delete]")).to_have_count(0)
        expect(page.get_by_text("Удалить можно только файлы, которые загрузили вы.")).to_be_visible()
        assert not errors, errors
        page.context.close()
        for role in ("viewer", "auditor"):
            mock = FilesMock(role)
            page, errors = sp.new_page(browser, mock)
            open_files(page)
            expect(page.locator("[data-files-readonly]")).to_contain_text("только для чтения")
            expect(page.locator("[data-action=upload-file]")).to_have_count(0)
            expect(page.locator("[data-file] [data-delete]")).to_have_count(0)
            expect(page.locator("[data-file]")).to_have_count(3)
            # перетаскивание у читателя ничего не загружает
            dt = page.evaluate_handle("() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.pdf')); return dt; }")
            page.get_by_test_id("project-files").dispatch_event("drop", {"dataTransfer": dt})
            page.wait_for_timeout(300)
            assert mock.uploads == [], mock.uploads
            assert not errors, errors
            page.context.close()
        mock = FilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        open_files(page, "p-arch")
        expect(page.locator("[data-files-readonly]")).to_have_text("Проект в архиве: файлы можно только открыть.")
        expect(page.locator("[data-action=upload-file]")).to_have_count(0)
        expect(page.locator("[data-file] [data-delete]")).to_have_count(0)
        expect(row(page, "f-arch").locator("[data-open-card]")).to_be_visible()
        assert not errors, errors
        page.context.close()
        # новый сервер: права берутся из флагов ответа, а не из роли
        mock = FilesMock("engineer", flags={"can_upload": False, "can_delete": {"f-head": True}})
        page, errors = sp.new_page(browser, mock)
        open_files(page)
        expect(page.locator("[data-file]")).to_have_count(3)
        expect(page.locator("[data-action=upload-file]")).to_have_count(0)
        expect(page.locator("[data-files-readonly]")).to_be_visible()
        expect(row(page, "f-note").locator("[data-delete]")).to_have_count(0)
        expect(row(page, "f-head").locator("[data-delete]")).to_have_count(1)
        assert not errors, errors
        page.context.close()
        print("OK 4: инженер, наблюдатель, аудитор, архив, флаги can_upload и can_delete")

        # 5. Пустой список и ошибка списка
        mock = FilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        open_files(page, "p-stand")  # я инженер, файлов нет
        empty = page.locator("[data-files-empty]")
        expect(empty).to_be_visible()
        expect(empty.get_by_role("button")).to_have_count(1)
        expect(page.locator("[data-action=upload-file]")).to_have_count(1)
        expect(page.locator("[data-files-toolbar]")).to_have_count(0)
        expect(page.locator("[data-tab=files] [data-files-count]")).to_have_text("0")
        shot(page, "project_files_empty_1440_light")
        with page.expect_file_chooser() as fc:
            empty.get_by_role("button", name="Загрузить файл").click()
        fc.value.set_files([{"name": "Рама стенда.stl", "mimeType": "model/stl", "buffer": b"solid x\nendsolid x\n"}])
        expect(page.locator("[data-file]")).to_have_count(1, timeout=15000)
        expect(page.locator("[data-files-empty]")).to_have_count(0)
        expect(page.locator("[data-tab=files] [data-files-count]")).to_have_text("1")
        page.context.close()
        page, errors = sp.new_page(browser, mock)
        open_files(page, "p-cube")  # наблюдатель, файлов нет
        expect(page.locator("[data-files-empty]")).to_contain_text("Когда участники загрузят файлы")
        expect(page.locator("[data-files-empty] button")).to_have_count(0)
        page.context.close()
        mock = FilesMock("owner", list_fail=1)
        page, errors = sp.new_page(browser, mock)
        open_files(page)
        err = page.locator("[data-files-error]")
        expect(err).to_contain_text("Не удалось загрузить список файлов.")
        err.get_by_role("button", name="Повторить").click()
        expect(page.locator("[data-file]")).to_have_count(3)
        page.context.close()
        print("OK 5: пустой список, ошибка списка")

        # 5a. Уход на другую вкладку или страницу во время очереди: следующие файлы не отправляются
        for leave in ("tab", "page"):
            mock = FilesMock("owner")
            mock.hold = True
            page, errors = sp.new_page(browser, mock)
            open_files(page)
            page.locator("[data-file-input]").set_input_files([
                {"name": f"Очередь {i}.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"} for i in range(1, 6)])
            expect(page.locator("[data-upload=uploading]").first).to_be_visible(timeout=10000)
            for _ in range(100):
                if len(mock.uploads) >= 3:
                    break
                page.wait_for_timeout(50)
            page.wait_for_timeout(300)
            # до трёх файлов сразу, остальные ждут
            assert sorted(n for _, n in mock.uploads) == [f"Очередь {i}.pdf" for i in (1, 2, 3)], mock.uploads
            expect(page.locator("[data-upload-phase=queued]")).to_have_count(2)
            if leave == "tab":
                page.locator("[data-tab=members]").click()
            else:
                page.evaluate("() => { history.pushState({}, '', '/projects'); dispatchEvent(new PopStateEvent('popstate')); }")
            expect(page.get_by_test_id("project-files")).to_have_count(0, timeout=10000)
            for route in mock.held:
                try:
                    route.fulfill(status=202, content_type="application/json", body="{}")  # запрос уже отменён
                except Exception:  # noqa: BLE001
                    pass
            page.wait_for_timeout(1500)
            assert len(mock.uploads) == 3, (leave, mock.uploads)
            assert not errors, errors
            page.context.close()
        print("OK 5a: уход со вкладки и со страницы останавливает очередь")

        # 6. Клавиатура
        mock = FilesMock("owner")
        page, errors = sp.new_page(browser, mock)
        open_files(page)
        # опрос чтения перерисовывает список — ждём, пока он закончится, чтобы фокус не терялся
        expect(row(page, "f-head").locator("[data-status-badge]")).to_have_text("Прочитан", timeout=15000)
        page.locator("[data-tab=tasks]").focus()
        page.keyboard.press("Tab")
        expect(page.locator("[data-tab=files]")).to_be_focused()
        expect(page.locator("[data-tab=files]")).to_have_attribute("aria-selected", "true")
        btn = page.locator("[data-files-toolbar] [data-action=upload-file]")
        btn.focus()
        expect(btn).to_be_focused()
        with page.expect_file_chooser(timeout=10000):
            btn.press("Enter")
        row(page, "f-note").locator("[data-delete]").focus()
        page.keyboard.press("Enter")
        expect(page.get_by_role("alertdialog")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("alertdialog")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 6: клавиатура и подписи")

        # 7. Снимки
        for width, height in ((1440, 900), (390, 844)):
            for dark in (False, True):
                tag = f"{width}_{'dark' if dark else 'light'}"
                mock = FilesMock("owner")
                page, errors = sp.new_page(browser, mock, width, height, dark)
                open_files(page)
                page.locator("[data-file-input]").set_input_files([{"name": "Без формата.exe", "mimeType": "application/octet-stream", "buffer": b"MZ"}])
                expect(page.locator("[data-upload=error]")).to_have_count(1)
                expect(row(page, "f-head").locator("[data-status-badge]")).to_have_text("Прочитан", timeout=15000)
                shot(page, f"project_files_{tag}")
                row(page, "f-note").locator("[data-delete]").click()
                expect(page.get_by_role("alertdialog")).to_be_visible()
                sp.no_clip(page)
                page.evaluate(HIDE_EMAILS)
                page.screenshot(path=str(sp.OUT / f"project_files_delete_{tag}.png"))
                if SHOTS:
                    shutil.copy(sp.OUT / f"project_files_delete_{tag}.png", Path(SHOTS) / f"project_files_delete_{tag}.png")
                assert not errors, errors
                page.context.close()
                mock = FilesMock("viewer")
                page, errors = sp.new_page(browser, mock, width, height, dark)
                open_files(page, "p-cube")
                expect(page.locator("[data-files-empty]")).to_be_visible()
                shot(page, f"project_files_empty_viewer_{tag}")
                page.context.close()
        for lang, upload, tab in (("en", "Upload file", "Files"), ("zh", "上传文件", "文件")):
            mock = FilesMock("owner")
            page, errors = sp.new_page(browser, mock, 1440, 900, False, lang)
            open_files(page)
            expect(page.locator("[data-tab=files]")).to_contain_text(tab)
            expect(page.locator("[data-files-toolbar] [data-action=upload-file]")).to_have_text(upload)
            expect(row(page, "f-head").locator("[data-status-badge]")).not_to_have_text("Читается…", timeout=15000)
            shot(page, f"project_files_1440_{lang}")
            page.context.close()
            mock = FilesMock("engineer")
            page, errors = sp.new_page(browser, mock, 390, 844, True, lang)
            open_files(page, "p-stand")
            shot(page, f"project_files_empty_390_dark_{lang}")
            assert not errors, errors
            page.context.close()
        print("OK 7: снимки 1440/390, светлая и тёмная, en и zh")

        browser.close()
        print("OK site_project_files")


if __name__ == "__main__":
    main()
