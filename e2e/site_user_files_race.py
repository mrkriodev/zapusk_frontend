"""«Мои файлы»: гонка с загрузкой списка проектов (живая проверка на test.zapusk.io, 04.12.2026).

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    python3 e2e/site_user_files_race.py [OUT_DIR]

Было: файл, выбранный до ответа GET /projects, создавал второй проект «Мои файлы», а по умолчанию открывался
самый новый (пустой) проект — после перезагрузки пользователь видел «Пока нет файлов».
Сценарии (ru; 1440 светлая и 390 тёмная):
  A. GET /projects задержан: кнопка «Выбрать файлы» и зона загрузки заблокированы, перетаскивание ничего не шлёт;
     после ответа выбран старый проект с файлами (а не первый в списке пустой), загрузка идёт в него, POST /projects нет.
  B. Проектов нет: первая загрузка создаёт ровно один «Мои файлы», вторая идёт в него же.
  C. Первый GET /projects устарел (пусто), а при загрузке «Мои файлы» уже есть (создан в другой вкладке) —
     берётся он, второй не создаётся.
  D. Есть чужой «Мои файлы» (role editor, старше и с файлами) и свой пустой: по умолчанию открыт свой,
     загрузка идёт в свой; чужой в списке подписан «— общий доступ».
  E. Только чужой editor-проект «Мои файлы»: он не выбран по умолчанию, загрузка создаёт свой «Мои файлы».
  F. Ручной выбор чужого editor-проекта → предупреждение, что файлы принадлежат его владельцу; у своего — нет
     (ru: 1440 и 390, светлая и тёмная; en и zh — без кириллицы).
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock, ago  # noqa: E402
from site_user_files import BASE, context, drop, ufile  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/user_files_race")
OUT.mkdir(parents=True, exist_ok=True)

OLD = {"id": "p-old", "title": "Мои файлы", "role": "owner", "owner_id": USER["id"], "files_count": 1, "created_at": ago(days=2)}
EMPTY = {"id": "p-empty", "title": "Мои файлы", "role": "owner", "owner_id": USER["id"], "files_count": 0, "created_at": ago(hours=1)}
FOREIGN = {"id": "p-foreign", "title": "Мои файлы", "role": "editor", "owner_id": "u-2002", "files_count": 5, "created_at": ago(days=5)}
OWN_EMPTY = {**EMPTY, "id": "p-own"}
NAME = "QA-расчётная-записка.docx"


class RaceMock(SiteMock):
    def __init__(self, projects, later=None):
        super().__init__("/tmp/test_chamber.stl")  # ci_mock_e2e.sh копирует e2e/fixtures/test_chamber.stl
        self.projects = [dict(p) for p in projects]
        self.later = later  # ответ на второй и следующие GET /projects (другая вкладка уже создала проект)
        self.project_gets = 0
        self.hold = False
        self.held = []
        self.created = []
        self.uploads = []
        self.files = {"p-old": [ufile("f-old", NAME, ".docx", 3_145_728, "ready", "note", total=10, confirm=3, chunks=17)],
                      "p-foreign": [ufile("f-foreign", "Чужая записка.docx", ".docx", 1_048_576, "ready", "note", total=4, chunks=6)]}

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        if path == "/projects" and req.method == "GET":
            self.project_gets += 1
            if self.later is not None and self.project_gets > 1:
                self.projects = [dict(p) for p in self.later]
            if self.hold:
                self.held.append(route)
                return None
            return self.ok(route, {"items": self.projects})
        if path == "/projects" and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            p = {"id": f"p-new-{len(self.created) + 1}", "title": body["title"], "role": "owner", "owner_id": USER["id"], "files_count": 0, "created_at": ago(minutes=0)}
            self.created.append(p)
            self.projects.insert(0, p)
            return self.ok(route, p, 201)
        if path == "/user-files" and req.method == "GET":
            pid = parse_qs(url.query).get("project_id", [""])[0]
            return self.ok(route, {"items": self.files.get(pid, [])})
        if path == "/user-files" and req.method == "POST":
            raw = (req.post_data_buffer or b"").decode("utf-8", "replace")
            pid = re.search(r'name="project_id"\r\n\r\n([^\r]*)\r\n', raw).group(1)
            name = re.search(r'filename="([^"]*)"', raw).group(1)
            self.uploads.append(pid)
            f = ufile(f"f-new-{len(self.uploads)}", name, ".docx", 4096, "ready", "note", total=0, chunks=1)
            f["project_id"] = pid
            self.files.setdefault(pid, []).insert(0, f)
            for p in self.projects:
                if p["id"] == pid:
                    p["files_count"] = p.get("files_count", 0) + 1
            return self.ok(route, f, 202)
        return super().handle(route)

    def release(self):
        while self.held:
            self.ok(self.held.pop(0), {"items": self.projects})


def page_for(p, mock, theme, width, lang="ru"):
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return browser, page, errors


def scenario_a(p, theme, width, tag):
    mock = RaceMock([EMPTY, OLD])  # сервер отдаёт новые первыми
    mock.hold = True
    browser, page, errors = page_for(p, mock, theme, width)
    page.goto(BASE + "/account/knowledge")
    zone = page.locator("[data-dropzone]")
    expect(zone).to_have_attribute("data-disabled", "true", timeout=15000)
    expect(page.get_by_role("button", name="Выбрать файлы")).to_be_disabled()
    expect(page.locator("[data-file-input]")).to_be_disabled()
    drop(page, ["ранний.docx"])
    page.wait_for_timeout(500)
    assert not mock.created and not mock.uploads, (mock.created, mock.uploads)
    assert not page.locator("[data-upload]").count(), "до ответа /projects загрузка не начинается"
    page.screenshot(path=str(OUT / f"race_{tag}_blocked.png"), full_page=True)

    mock.release()
    expect(zone).not_to_have_attribute("data-disabled", "true")
    expect(page.get_by_role("button", name="Выбрать файлы")).to_be_enabled()
    expect(page.locator("[data-user-files] select")).to_have_value("p-old")
    expect(page.locator("li[data-file]").filter(has_text=NAME)).to_be_visible()
    page.locator("[data-file-input]").set_input_files(files=[{"name": "вторая.docx", "mimeType": "application/octet-stream", "buffer": b"P" * 4096}])
    expect(page.locator("li[data-file]").filter(has_text="вторая.docx")).to_be_visible(timeout=15000)
    assert mock.uploads == ["p-old"], mock.uploads
    assert not mock.created, f"второй проект не создаётся: {mock.created}"
    page.screenshot(path=str(OUT / f"race_{tag}_default_with_files.png"), full_page=True)
    assert not errors, errors
    browser.close()


def scenario_b(p):
    mock = RaceMock([])
    browser, page, errors = page_for(p, mock, "light", 1440)
    page.goto(BASE + "/account/knowledge")
    expect(page.get_by_role("button", name="Выбрать файлы")).to_be_enabled(timeout=15000)
    drop(page, ["первая.docx"])
    expect(page.locator("li[data-file]").filter(has_text="первая.docx")).to_be_visible(timeout=15000)
    expect(page.get_by_role("button", name="Выбрать файлы")).to_be_enabled()
    drop(page, ["вторая.docx"])
    expect(page.locator("li[data-file]").filter(has_text="вторая.docx")).to_be_visible(timeout=15000)
    assert len(mock.created) == 1 and mock.created[0]["title"] == "Мои файлы", mock.created
    assert mock.uploads == ["p-new-1", "p-new-1"], mock.uploads
    assert not errors, errors
    browser.close()


def scenario_c(p):
    mine = {**OLD, "id": "p-tab", "files_count": 0}
    mock = RaceMock([], later=[mine])
    browser, page, errors = page_for(p, mock, "light", 1440)
    page.goto(BASE + "/account/knowledge")
    expect(page.get_by_text("Пока нет файлов")).to_be_visible(timeout=15000)
    drop(page, ["из-вкладки.docx"])
    expect(page.locator("li[data-file]").filter(has_text="из-вкладки.docx")).to_be_visible(timeout=15000)
    assert not mock.created, f"существующий «Мои файлы» берётся, а не создаётся второй: {mock.created}"
    assert mock.uploads == ["p-tab"], mock.uploads
    assert not errors, errors
    browser.close()


def scenario_d(p, theme, width, tag):
    mock = RaceMock([OWN_EMPTY, FOREIGN])
    browser, page, errors = page_for(p, mock, theme, width)
    page.goto(BASE + "/account/knowledge")
    sel = page.locator("[data-user-files] select")
    expect(sel).to_have_value("p-own", timeout=15000)
    expect(sel.locator("option[value='p-foreign']")).to_have_text("Мои файлы — общий доступ")
    expect(page.locator("li[data-file]").filter(has_text="Чужая записка.docx")).to_have_count(0)
    drop(page, ["своя.docx"])
    expect(page.locator("li[data-file]").filter(has_text="своя.docx")).to_be_visible(timeout=15000)
    assert mock.uploads == ["p-own"], f"загрузка не уходит в чужой проект: {mock.uploads}"
    assert not mock.created, mock.created
    page.screenshot(path=str(OUT / f"race_{tag}_foreign_editor.png"), full_page=True)
    assert not errors, errors
    browser.close()


def scenario_e(p):
    mock = RaceMock([FOREIGN])
    browser, page, errors = page_for(p, mock, "light", 1440)
    page.goto(BASE + "/account/knowledge")
    sel = page.locator("[data-user-files] select")
    expect(sel).to_have_value("", timeout=15000)
    expect(page.locator("li[data-file]")).to_have_count(0)
    drop(page, ["своя.docx"])
    expect(page.locator("li[data-file]").filter(has_text="своя.docx")).to_be_visible(timeout=15000)
    assert len(mock.created) == 1 and mock.uploads == ["p-new-1"], (mock.created, mock.uploads)
    expect(sel).to_have_value("p-new-1")
    assert not errors, errors
    browser.close()


def scenario_f(p, theme, width, lang="ru"):
    mock = RaceMock([OWN_EMPTY, FOREIGN])
    browser, page, errors = page_for(p, mock, theme, width, lang)
    page.goto(BASE + "/account/knowledge")
    sel = page.locator("[data-user-files] select")
    warn = page.locator("[data-foreign-project]")
    expect(sel).to_have_value("p-own", timeout=15000)
    expect(warn).to_have_count(0)
    sel.select_option("p-foreign")
    expect(warn).to_be_visible()
    expect(page.locator("li[data-file]").filter(has_text="Чужая записка.docx")).to_be_visible()
    text = warn.inner_text()
    if lang == "ru":
        assert "принадлежат его владельцу" in text and "видят все участники" in text and "тот, кто его загрузил" in text, text
    else:
        assert not re.search("[а-яё]", text, re.I), text
    page.screenshot(path=str(OUT / f"foreign_warning_{lang}_{width}_{theme}.png"), full_page=True)
    sel.select_option("p-own")
    expect(warn).to_have_count(0)
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        scenario_a(p, "light", 1440, "1440_light")
        scenario_a(p, "dark", 390, "390_dark")
        scenario_b(p)
        scenario_c(p)
        scenario_d(p, "light", 1440, "1440_light")
        scenario_d(p, "dark", 390, "390_dark")
        scenario_e(p)
        for theme in ("light", "dark"):
            for width in (1440, 390):
                scenario_f(p, theme, width)
        scenario_f(p, "light", 1440, "en")
        scenario_f(p, "dark", 390, "zh")
    print("ok", OUT)
