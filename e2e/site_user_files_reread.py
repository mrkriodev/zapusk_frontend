"""«Мои файлы»: перечитывание файла (zapusk #103, POST /user-files/{id}/reread).

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    python3 e2e/site_user_files_reread.py [OUT_DIR]

Сценарии (ru: 1440 светлая и тёмная, 390 тёмная; en и zh — без кириллицы):
  A. Владелец: «Перечитать» у записки с подтверждёнными значениями → 409 confirmed_values (confirmed=2) →
     окно «У файла 2 подтверждённых значения, после перечитывания их нужно будет подтвердить заново. Перечитать?»;
     «Отмена» ничего не шлёт; «Перечитать» → повтор с force=true → 202 queued → строка «В очереди», кнопки нет.
  B. Файл без подтверждённых значений → сразу 202, окна нет; 1 и 5 значений — формы «значение» и «значений».
  C. 429 rate_limited и 409 read_in_progress — текст ошибки в строке файла.
  D. Чужой проект (editor) — кнопки «Перечитать» нет.
"""
import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import ago  # noqa: E402
from site_user_files import BASE, F_NOTE, F_PDF, F_STL, F_XLSX, FILE_TEXT, PROJECT, FilesMock, context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/user_files_reread")
OUT.mkdir(parents=True, exist_ok=True)
CONFIRMED = {F_NOTE: 2, F_STL: 0, F_PDF: 0}


class RereadMock(FilesMock):
    def __init__(self, confirmed=None, fail=None, projects=None):
        super().__init__()
        self.rereads = []
        self.confirmed_n = dict(CONFIRMED if confirmed is None else confirmed)
        self.fail = fail or {}  # fid -> (status, code)
        if projects:
            self.projects = projects

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = parse_qs(url.query)
        if path == "/user-files" and req.method == "GET" and q.get("project_id") != [PROJECT["id"]]:
            return self.ok(route, {"items": []})
        m = re.fullmatch(r"/user-files/([^/]+)/reread", path)
        if not m:
            return super().handle(route)
        assert req.method == "POST", req.method
        fid, force = m.group(1), q.get("force") == ["true"]
        self.rereads.append((fid, force))
        if fid in self.fail:
            status, code = self.fail[fid]
            return self.err(route, status, code, "server text")
        n = self.confirmed_n.get(fid, 0)
        if n and not force:
            return route.fulfill(status=409, content_type="application/json",
                                 body='{"detail": {"code": "confirmed_values", "message": "У файла есть подтверждённые значения", "confirmed": %d}}' % n)
        f = next(x for x in self.files if x["id"] == fid)
        f.update(status="queued", error_code=None, values_confirmed=0, read_at=None)
        self.confirmed.pop(fid, None)
        return self.ok(route, {**f, "confirmed_reset": n if force else 0}, 202)


def shot(page, name):
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"{name}.png"))


def btn(page, fid):
    return page.locator(f"li[data-file='{fid}'] [data-reread]")


def open_page(p, mock, lang, theme, width):
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
    return browser, page


def run_owner(p, theme, width):
    mock = RereadMock()
    browser, page = open_page(p, mock, "ru", theme, width)
    expect(btn(page, F_XLSX)).to_have_count(0)  # читается — перечитывать нельзя
    expect(btn(page, F_PDF)).to_be_visible()  # ошибка чтения — можно
    btn(page, F_NOTE).click()
    dialog = page.get_by_role("alertdialog", name="Перечитать файл?")
    expect(dialog).to_contain_text("У файла 2 подтверждённых значения, после перечитывания их нужно будет подтвердить заново. Перечитать?")
    assert mock.rereads == [(F_NOTE, False)], mock.rereads
    shot(page, f"T151-reread-confirm_{width}_{theme}")
    dialog.get_by_role("button", name="Отмена").click()
    expect(dialog).to_have_count(0)
    assert mock.rereads == [(F_NOTE, False)], mock.rereads
    btn(page, F_NOTE).click()
    dialog.locator("[data-confirm-reread]").click()
    expect(dialog).to_have_count(0)
    assert mock.rereads[-1] == (F_NOTE, True), mock.rereads
    note = page.locator(f"li[data-file='{F_NOTE}']")
    expect(note).to_contain_text("В очереди")
    expect(btn(page, F_NOTE)).to_have_count(0)
    # без подтверждённых значений — сразу 202, без окна
    btn(page, F_PDF).click()
    expect(page.locator(f"li[data-file='{F_PDF}']")).to_contain_text("В очереди")
    expect(page.get_by_role("alertdialog")).to_have_count(0)
    assert mock.rereads[-1] == (F_PDF, False), mock.rereads
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, overflow
    shot(page, f"T151-reread-queued_{width}_{theme}")
    browser.close()
    print("ok owner", width, theme, flush=True)


def run_forms(p):
    for n, text in ((1, "У файла 1 подтверждённое значение, после перечитывания его нужно будет подтвердить заново."),
                    (5, "У файла 5 подтверждённых значений, после перечитывания их нужно будет подтвердить заново."),
                    (21, "У файла 21 подтверждённое значение"), (12, "У файла 12 подтверждённых значений")):
        mock = RereadMock(confirmed={F_NOTE: n})
        browser, page = open_page(p, mock, "ru", "light", 1440)
        btn(page, F_NOTE).click()
        expect(page.get_by_role("alertdialog")).to_contain_text(text)
        browser.close()
    print("ok forms", flush=True)


def run_errors(p, theme, width):
    mock = RereadMock(fail={F_PDF: (429, "rate_limited"), F_STL: (409, "read_in_progress")})
    browser, page = open_page(p, mock, "ru", theme, width)
    btn(page, F_PDF).click()
    expect(page.locator(f"li[data-file='{F_PDF}'] [data-reread-row-error]")).to_have_text("Слишком много перечитываний за час. Попробуйте позже")
    btn(page, F_STL).click()
    expect(page.locator(f"li[data-file='{F_STL}'] [data-reread-row-error]")).to_have_text("Файл уже читается — дождитесь окончания")
    page.locator(f"li[data-file='{F_PDF}']").scroll_into_view_if_needed()
    shot(page, f"T151-reread-errors_{width}_{theme}")
    browser.close()
    print("ok errors", width, theme, flush=True)


def run_foreign(p, role):
    own = {**PROJECT, "id": "p-own", "title": "Мои файлы", "role": "owner", "files_count": 0, "created_at": ago(days=1)}
    mock = RereadMock(projects=[own, {**PROJECT, "role": role}])
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    page.locator("select").first.select_option(PROJECT["id"])
    expect(page.locator(f"li[data-file='{F_NOTE}']")).to_be_visible()
    expect(page.locator("[data-reread]")).to_have_count(0)
    browser.close()
    print("ok foreign", role, flush=True)


def run_lang(p, lang, theme, width):
    mock = RereadMock()
    browser, page = open_page(p, mock, lang, theme, width)
    btn(page, F_NOTE).click()
    dialog = page.get_by_role("alertdialog")
    expect(dialog).to_contain_text({"en": "The file has 2 confirmed values", "zh": "该文件有 2 个已确认的数值"}[lang])
    text = dialog.inner_text()
    for s in sorted(FILE_TEXT, key=len, reverse=True):
        text = text.replace(s, "")
    left = re.findall(r"[А-Яа-яЁё]+", text)
    assert not left, left
    shot(page, f"T151-reread-confirm_{lang}_{width}_{theme}")
    browser.close()
    print("ok lang", lang, flush=True)


if __name__ == "__main__":
    only = os.environ.get("ONLY", "")
    with sync_playwright() as p:
        if only in ("", "owner"):
            run_owner(p, "light", 1440)
            run_owner(p, "dark", 1440)
            run_owner(p, "dark", 390)
            run_owner(p, "light", 390)
        if only in ("", "forms"):
            run_forms(p)
        if only in ("", "errors"):
            run_errors(p, "light", 390)
        if only in ("", "foreign"):
            run_foreign(p, "editor")
            run_foreign(p, "viewer")
        if only in ("", "lang"):
            run_lang(p, "en", "light", 1440)
            run_lang(p, "zh", "dark", 390)
    print("OK")
