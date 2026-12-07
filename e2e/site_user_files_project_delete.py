"""«Мои файлы»: удаление проекта владельцем (zapusk #174, DELETE /projects/{id}; флаг features.project_delete — zapusk #175).

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    python3 e2e/site_user_files_project_delete.py [OUT_DIR]

Сценарии (ru: 1440 светлая, 390 тёмная; en и zh — без кириллицы, кроме данных пользователя):
  A. Проект с файлами: «Удалить проект» → DELETE без cascade → 409 project_not_empty (files=4) →
     окно «В проекте 4 файла, удалить вместе с ними?»; «Отмена» ничего не шлёт; «Удалить» → DELETE ?cascade=files → 204 →
     «Проект «…» удалён», выбран оставшийся свой проект, удалённого в списке нет.
  B. Пустой проект: DELETE → 204 сразу, без окна; проектов не осталось → загрузка создаёт «Мои файлы» заново (POST /projects).
  C. 409 project_busy и 503 delete_failed — понятный текст у кнопки; 503 при cascade — текст в окне, окно остаётся.
  D. Кнопки нет: старый сервер (features без project_delete), project_delete=false, чужой проект (editor, viewer).
  E. Формы «файл / файла / файлов»: 1, 2, 5, 21, 12.
"""
import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import CAPS  # noqa: E402
from site_mock_api import USER, ago  # noqa: E402
from site_user_files import BASE, F_NOTE, FILE_TEXT, PROJECT, FilesMock, context, drop  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/user_files_project_delete")
OUT.mkdir(parents=True, exist_ok=True)
# Скриншоты для ревью (1440 светлая, 390 тёмная); в CI каталога нет — пишем только в OUT
DRAFTS = Path(os.environ.get("PROJECT_DELETE_SHOTS", "/home/user/workspace/drafts/project_delete"))
CHATS = {"id": "p-chats", "title": "Файлы из чатов", "role": "owner", "owner_id": USER["id"], "files_count": 0, "created_at": ago(days=1)}
FILE_TEXT_ALL = FILE_TEXT + [CHATS["title"]]


class ProjectDeleteMock(FilesMock):
    def __init__(self, features=None, projects=None, fail=None):
        super().__init__()
        self.features = {"chat_attach": True, "project_delete": True} if features is None else features
        if projects is not None:
            self.projects = projects
        self.fail = list(fail or [])  # [(status, code)] — ответы на очередные DELETE /projects/{id}
        self.project_deletes = []

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = parse_qs(url.query)
        if path == "/capabilities":
            return self.ok(route, CAPS if self.features == "old" else {**CAPS, "features": self.features})
        if path == "/user-files" and req.method == "GET" and q.get("project_id") != [PROJECT["id"]]:
            return self.ok(route, {"items": []})
        m = re.fullmatch(r"/projects/([^/]+)", path)
        if m and req.method == "DELETE":
            pid, cascade = m.group(1), q.get("cascade") == ["files"]
            self.project_deletes.append((pid, cascade))
            if self.fail:
                status, code = self.fail.pop(0)
                return self.err(route, status, code, "server text")
            p = next((x for x in self.projects if x["id"] == pid), None)
            if not p:
                return self.err(route, 404, "not_found")
            n = len(self.files) if pid == PROJECT["id"] else 0
            if n and not cascade:
                return route.fulfill(status=409, content_type="application/json",
                                     body='{"detail": {"code": "project_not_empty", "message": "В проекте есть файлы", "files": %d}}' % n)
            self.projects = [x for x in self.projects if x["id"] != pid]
            if pid == PROJECT["id"]:
                self.files = []
            return self.ok(route, None)
        return super().handle(route)


def shot(page, name, drafts=False):
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if drafts and DRAFTS.parent.exists():
        DRAFTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(DRAFTS / f"{name}.png"))


def open_page(p, mock, lang="ru", theme="light", width=1440):
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    expect(page.locator("[data-user-files]")).to_be_visible()
    return browser, page, errors


def button(page):
    return page.locator("[data-delete-project]")


def no_overflow(page):
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"


def run_cascade(p, theme, width):
    mock = ProjectDeleteMock(projects=[dict(PROJECT), dict(CHATS)])
    browser, page, errors = open_page(p, mock, "ru", theme, width)
    tag = f"{width}_{theme}"
    expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
    expect(button(page)).to_have_text("Удалить проект")
    no_overflow(page)
    shot(page, f"project-delete-button_{tag}", drafts=True)
    button(page).click()
    dialog = page.get_by_role("alertdialog", name="Удалить проект?")
    expect(dialog).to_contain_text("В проекте 4 файла, удалить вместе с ними?")
    expect(dialog).to_contain_text(PROJECT["title"])
    assert mock.project_deletes == [(PROJECT["id"], False)], mock.project_deletes
    shot(page, f"project-delete-confirm_{tag}", drafts=True)
    dialog.get_by_role("button", name="Отмена").click()
    expect(dialog).to_have_count(0)
    assert mock.project_deletes == [(PROJECT["id"], False)], mock.project_deletes
    expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
    button(page).click()
    dialog.locator("[data-confirm-delete-project]").click()
    expect(dialog).to_have_count(0)
    assert mock.project_deletes[-1] == (PROJECT["id"], True), mock.project_deletes
    expect(page.locator("[data-project-deleted]")).to_have_text(f"Проект «{PROJECT['title']}» удалён")
    expect(page.locator("li[data-file]")).to_have_count(0)
    expect(page.locator("[data-empty]")).to_be_visible()
    # остался свой «Файлы из чатов»: выбор не нужен, название — рядом с кнопкой
    expect(page.locator("[data-project-title]")).to_have_text(CHATS["title"])
    expect(page.locator("select")).to_have_count(0)
    no_overflow(page)
    shot(page, f"project-delete-done_{tag}", drafts=True)
    assert not errors, errors
    browser.close()
    print("ok cascade", tag, flush=True)


def run_empty_recreate(p):
    mock = ProjectDeleteMock(projects=[dict(CHATS)])
    browser, page, errors = open_page(p, mock)
    expect(page.locator("[data-project-title]")).to_have_text(CHATS["title"])
    button(page).click()
    expect(page.locator("[data-project-deleted]")).to_have_text(f"Проект «{CHATS['title']}» удалён")
    expect(page.get_by_role("alertdialog")).to_have_count(0)
    assert mock.project_deletes == [(CHATS["id"], False)], mock.project_deletes
    expect(button(page)).to_have_count(0)  # проектов не осталось
    # следующая загрузка создаёт проект заново
    drop(page, ["Отчёт по испытаниям.docx"])
    expect(page.locator("[data-upload='uploading']")).to_have_count(1)
    for _ in range(50):
        if mock.held:
            break
        page.wait_for_timeout(100)
    assert [x["title"] for x in mock.projects] == ["Мои файлы"], mock.projects
    assert mock.uploads[-1]["project_id"] == mock.projects[0]["id"], mock.uploads
    mock.release()
    assert not errors, errors
    browser.close()
    print("ok empty+recreate", flush=True)


def run_errors(p, theme, width):
    tag = f"{width}_{theme}"
    mock = ProjectDeleteMock(fail=[(409, "project_busy"), (503, "delete_failed")])
    browser, page, _ = open_page(p, mock, "ru", theme, width)
    expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
    button(page).click()
    err = page.locator("[data-delete-project-error]")
    expect(err).to_have_text("Файлы проекта ещё читаются или индексируются. Попробуйте удалить проект через несколько секунд.")
    shot(page, f"project-delete-busy_{tag}", drafts=True)
    button(page).click()
    expect(err).to_have_text("Сервер не смог удалить фрагменты файлов из поиска. Проект не удалён, попробуйте позже.")
    expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
    # 503 на cascade — в окне, окно остаётся, файлы на месте
    button(page).click()
    dialog = page.get_by_role("alertdialog")
    expect(dialog).to_contain_text("В проекте 4 файла")
    mock.fail = [(503, "delete_failed")]
    dialog.locator("[data-confirm-delete-project]").click()
    expect(dialog.locator("[data-delete-project-error]")).to_have_text("Сервер не смог удалить фрагменты файлов из поиска. Проект не удалён, попробуйте позже.")
    assert mock.project_deletes[-1] == (PROJECT["id"], True), mock.project_deletes
    shot(page, f"project-delete-503_{tag}", drafts=True)
    dialog.get_by_role("button", name="Отмена").click()
    expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
    browser.close()
    print("ok errors", tag, flush=True)


def run_hidden(p):
    for features in ("old", {"chat_attach": True}, {"chat_attach": True, "project_delete": False}):
        mock = ProjectDeleteMock(features=features)
        browser, page, _ = open_page(p, mock)
        expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
        page.wait_for_timeout(300)
        expect(button(page)).to_have_count(0)
        browser.close()
    for role in ("editor", "viewer"):
        own = {**CHATS, "id": "p-own", "title": "Мои файлы"}
        mock = ProjectDeleteMock(projects=[own, {**PROJECT, "role": role}])
        browser, page, _ = open_page(p, mock)
        expect(button(page)).to_be_visible()  # свой проект — можно
        page.locator("select").first.select_option(PROJECT["id"])
        expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
        expect(button(page)).to_have_count(0)
        browser.close()
    print("ok hidden", flush=True)


def run_forms(p):
    for n, text in ((1, "В проекте 1 файл, удалить вместе с ним?"), (2, "В проекте 2 файла, удалить вместе с ними?"),
                    (5, "В проекте 5 файлов, удалить вместе с ними?"), (21, "В проекте 21 файл, удалить вместе с ним?"),
                    (12, "В проекте 12 файлов, удалить вместе с ними?")):
        mock = ProjectDeleteMock()
        mock.files = mock.files[:min(n, len(mock.files))]
        browser, page, _ = open_page(p, mock)
        def not_empty(route, _request, n=n):
            if route.request.method != "DELETE":
                return route.fallback()
            return route.fulfill(status=409, content_type="application/json", body='{"detail": {"code": "project_not_empty", "files": %d}}' % n)
        page.route(re.compile(r"^https://zapusk\.io/api/projects/[^/?]+(\?.*)?$"), not_empty)
        button(page).click()
        expect(page.get_by_role("alertdialog")).to_contain_text(text)
        browser.close()
    print("ok forms", flush=True)


def run_lang(p, lang, theme, width):
    mock = ProjectDeleteMock()
    browser, page, _ = open_page(p, mock, lang, theme, width)
    expect(button(page)).to_have_text({"en": "Delete project", "zh": "删除项目"}[lang])
    button(page).click()
    dialog = page.get_by_role("alertdialog")
    expect(dialog).to_contain_text({"en": "The project has 4 files. Delete them too?", "zh": "项目中有 4 个文件，是否一并删除？"}[lang])
    text = dialog.inner_text() + "\n" + page.locator("[data-project-bar]").inner_text()
    for s in sorted(FILE_TEXT_ALL, key=len, reverse=True):
        text = text.replace(s, "")
    left = re.findall(r"[А-Яа-яЁё]+", text)
    assert not left, left
    shot(page, f"project-delete-confirm_{lang}_{width}_{theme}")
    dialog.locator("[data-confirm-delete-project]").click()
    expect(page.locator("[data-project-deleted]")).to_contain_text({"en": "deleted", "zh": "已删除"}[lang])
    browser.close()
    print("ok lang", lang, flush=True)


if __name__ == "__main__":
    only = os.environ.get("ONLY", "")
    with sync_playwright() as p:
        if only in ("", "cascade"):
            run_cascade(p, "light", 1440)
            run_cascade(p, "dark", 390)
        if only in ("", "empty"):
            run_empty_recreate(p)
        if only in ("", "errors"):
            run_errors(p, "light", 1440)
            run_errors(p, "dark", 390)
        if only in ("", "hidden"):
            run_hidden(p)
        if only in ("", "forms"):
            run_forms(p)
        if only in ("", "lang"):
            run_lang(p, "en", "light", 1440)
            run_lang(p, "zh", "dark", 390)
    print("OK")
