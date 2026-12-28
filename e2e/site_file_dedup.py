"""Дубль файла и удаление общего файла (project_files.md, §3, USER_FILES_DEDUP) на вкладке «Файлы» проекта, на моках.

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 &
    SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_file_dedup.py [OUT_DIR]

Сценарии:
1. 409 duplicate_file: окно «Такой файл уже есть» с именем найденного файла; фокус на «Открыть», Tab не уходит из окна.
   «Открыть» раскрывает найденный файл на месте, новый файл не появляется. «Сохранить копию» повторяет загрузку
   с allow_duplicate=1 (202), файл появляется в списке. «Отмена» и Esc — ничего не сохраняется.
2. Два дубля сразу — окна по одному.
3. material_differs — строка «У найденного файла другой материал».
4. Удаление: 409 file_in_use у владельца (can_force) — число задач и диалогов, задачи по номерам, «Удалить с привязками»
   повторяет DELETE с ?force=true. У загрузившего без прав владельца (can_force=false) кнопки удаления нет.
5. Без дублей (флаг сервера 0) — загрузка как раньше, allow_duplicate не отправляется.
6. Снимки 1440 светлый и 390 тёмный (ru), окно на en и zh — без обрезанного текста.
Без SITE_E2E_URL_PROJECTS сценарий пропускается.
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_projects as sp  # noqa: E402
import site_project_files as pf  # noqa: E402

PDF = {"mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"}


class DedupMock(pf.FilesMock):
    """Загрузка с «дубль» в имени — 409 duplicate_file (найден f-note), с «материал» — ещё и material_differs.
    Удаление f-head — 409 file_in_use (can_force у владельца), с ?force=true — 204."""

    def __init__(self, my_role="owner", dedup=True):
        super().__init__(my_role)
        self.dedup = dedup
        self.posts = []  # (имя, allow_duplicate)
        self.deletes = []  # (fid, force)
        # тот же PDF уже лежит в проекте: дубль — то же содержимое и то же расширение
        self.ufiles["p-rd1"].append(pf.ufile("f-pdf", "p-rd1", "Расчёт камеры сгорания.pdf", 13, "ready", sp.ME["id"], 26, kind="note", total=1))
        if my_role != "owner":
            # инженер удаляет только свои файлы — общий файл загрузил он сам
            self.ufiles["p-rd1"][1]["uploaded_by"] = sp.ME["id"]

    def projects_api(self, route, method, path, q, body):
        req = route.request
        if path == "/user-files" and method == "POST":
            raw = (req.post_data_buffer or b"").decode("utf-8", "replace")
            name = (re.search(r'filename="([^"]*)"', raw) or [None, "file"])[1]
            allow = 'name="allow_duplicate"\r\n\r\n1' in raw
            self.posts.append((name, allow))
            if self.dedup and "дубль" in name and not allow:
                note = next(f for f in self.ufiles["p-rd1"] if f["id"] == "f-pdf")
                ref = {"id": note["id"], "name": note["name"], "created_at": note["created_at"], "project_id": "p-rd1",
                       "material": "12Х18Н10Т", "material_differs": "материал" in name}
                if "материал" in name:
                    ref["material_requested"] = "ВТ6"
                return route.fulfill(status=409, content_type="application/json", body=json.dumps(ensure_ascii=False, obj={"detail": {
                    "code": "duplicate_file", "message": f"Этот файл уже есть в проекте под именем «{note['name']}»", "file": ref}}))
        m = re.fullmatch(r"/user-files/([^/]+)", path)
        if m and method == "DELETE":
            fid = m.group(1)
            force = (q.get("force") or [""])[0] == "true"
            self.deletes.append((fid, force))
            if self.dedup and fid == "f-head" and not force:
                owner = self.my("p-rd1") == "owner"
                return route.fulfill(status=409, content_type="application/json", body=json.dumps(ensure_ascii=False, obj={"detail": {
                    "code": "file_in_use", "message": "Файл прикреплён другими участниками (задач: 2, диалогов: 1). Удаление снимет и их привязки",
                    "links": {"tasks": 2, "dialogs": 1},
                    "tasks": [{"id": "t-1", "number": 3, "title": "Проверить форсунки"}, {"id": "t-2", "number": 7, "title": "Отчёт по стенду"}],
                    "can_force": owner}}))
        return super().projects_api(route, method, path, q, body)


def upload(page, *names):
    page.locator("[data-file-input]").set_input_files([{"name": n, **PDF} for n in names])


def run_duplicate(browser, width=1440, dark=False, lang="ru", shots=True):
    tag = f"{width}_{'dark' if dark else 'light'}"
    mock = DedupMock()
    page, errors = sp.new_page(browser, mock, width=width, dark=dark, lang=lang)
    pf.open_files(page)
    expect(page.locator("[data-file]")).to_have_count(4)
    upload(page, "Расчёт дубль.pdf")
    dialog = page.locator("[data-duplicate-dialog]")
    expect(dialog).to_be_visible(timeout=15000)
    if lang != "ru":
        expect(dialog.locator("h2")).to_have_text({"en": "This file already exists", "zh": "该文件已存在"}[lang])
        sp.no_clip(page)
        page.screenshot(path=str(sp.OUT / f"dedup_dialog_{lang}_{tag}.png"))
        page.keyboard.press("Escape")
        page.context.close()
        return
    expect(dialog.locator("h2")).to_have_text("Такой файл уже есть")
    expect(dialog).to_contain_text("«Расчёт дубль.pdf» совпадает с файлом «Расчёт камеры сгорания.pdf»")
    expect(dialog).to_contain_text("Новый файл не сохранён")
    expect(dialog.locator("[data-duplicate-material]")).to_have_count(0)
    expect(dialog.locator("[data-duplicate-open]")).to_be_focused()
    for _ in range(4):
        page.keyboard.press("Tab")
        assert page.evaluate("() => !!document.activeElement?.closest('[data-duplicate-dialog]')")
    expect(page.locator("[data-upload=duplicate]")).to_contain_text("Такой файл уже есть — «Расчёт камеры сгорания.pdf»")
    if shots:
        sp.no_clip(page)
        page.screenshot(path=str(sp.OUT / f"dedup_dialog_{tag}.png"))
    # «Открыть» — найденный файл раскрыт на месте, нового нет
    dialog.locator("[data-duplicate-open]").click()
    expect(dialog).to_have_count(0)
    expect(page.locator('[data-file-card="f-pdf"]')).to_be_visible()
    expect(page.locator("[data-file]")).to_have_count(4)
    expect(page.locator("[data-upload]")).to_have_count(0)
    # «Сохранить копию» — та же загрузка с allow_duplicate=1
    upload(page, "Расчёт дубль.pdf")
    expect(dialog).to_be_visible(timeout=15000)
    dialog.locator("[data-duplicate-copy]").click()
    expect(page.locator("[data-file]").filter(has_text="Расчёт дубль.pdf")).to_have_count(1, timeout=15000)
    assert mock.posts[-2:] == [("Расчёт дубль.pdf", False), ("Расчёт дубль.pdf", True)], mock.posts
    expect(dialog).to_have_count(0)
    # «Отмена» и Esc — ничего не сохраняется; два дубля — окна по одному
    n = len(mock.posts)
    upload(page, "Первый дубль.pdf", "Второй дубль.pdf")
    expect(dialog).to_be_visible(timeout=15000)
    expect(page.locator("[data-upload=duplicate]")).to_have_count(2, timeout=15000)
    expect(page.locator("[data-duplicate-dialog]")).to_have_count(1)
    page.keyboard.press("Escape")
    expect(dialog).to_be_visible()
    expect(page.locator("[data-upload=duplicate]")).to_have_count(1)
    dialog.locator("[data-duplicate-cancel]").click()
    expect(dialog).to_have_count(0)
    expect(page.locator("[data-upload]")).to_have_count(0)
    assert all(not allow for _, allow in mock.posts[n:]), mock.posts
    expect(page.locator("[data-file]")).to_have_count(5)
    # Другой материал
    upload(page, "Расчёт дубль материал.pdf")
    expect(dialog.locator("[data-duplicate-material]")).to_contain_text("У найденного файла другой материал: 12Х18Н10Т")
    expect(dialog.locator("[data-duplicate-material]")).to_contain_text("ВТ6")
    if shots:
        sp.no_clip(page)
        page.screenshot(path=str(sp.OUT / f"dedup_material_{tag}.png"))
    page.keyboard.press("Escape")
    assert not errors, errors
    page.context.close()


def run_in_use(browser, role, width=1440, dark=False, shots=True):
    tag = f"{role}_{width}_{'dark' if dark else 'light'}"
    mock = DedupMock(role)
    page, errors = sp.new_page(browser, mock, width=width, dark=dark)
    pf.open_files(page)
    pf.row(page, "f-head").locator("[data-delete]").click()
    dialog = page.get_by_role("alertdialog")
    dialog.locator("[data-confirm-delete]").click()
    note = dialog.locator("[data-file-in-use]")
    expect(note).to_contain_text("задач — 2, диалогов — 1")
    expect(note).to_contain_text("#3 Проверить форсунки, #7 Отчёт по стенду")
    if role == "owner":
        expect(note).to_contain_text("Удаление снимет привязки других участников")
        expect(dialog.locator("[data-confirm-delete]")).to_have_text("Удалить с привязками")
        if shots:
            sp.no_clip(page)
            page.screenshot(path=str(sp.OUT / f"dedup_in_use_{tag}.png"))
        dialog.locator("[data-confirm-delete]").click()
        expect(dialog).to_have_count(0)
        assert mock.deletes == [("f-head", False), ("f-head", True)], mock.deletes
        expect(pf.row(page, "f-head")).to_have_count(0)
    else:
        expect(note).to_contain_text("Удалить его может только владелец проекта")
        expect(dialog.locator("[data-confirm-delete]")).to_have_count(0)
        expect(dialog.locator("[data-cancel-delete]")).to_be_visible()
        if shots:
            sp.no_clip(page)
            page.screenshot(path=str(sp.OUT / f"dedup_in_use_{tag}.png"))
        page.keyboard.press("Escape")
        assert mock.deletes == [("f-head", False)], mock.deletes
    assert not errors, errors
    page.context.close()


def run_flag_off(browser):
    mock = DedupMock(dedup=False)
    page, errors = sp.new_page(browser, mock)
    pf.open_files(page)
    upload(page, "Расчёт дубль.pdf")
    expect(page.locator("[data-file]").filter(has_text="Расчёт дубль.pdf")).to_have_count(1, timeout=15000)
    expect(page.locator("[data-duplicate-dialog]")).to_have_count(0)
    assert mock.posts == [("Расчёт дубль.pdf", False)], mock.posts
    assert not errors, errors
    page.context.close()


def main():
    if not sp.BASE_ON:
        print("skip: SITE_E2E_URL_PROJECTS не задан")
        print("OK site_file_dedup")
        return
    with sync_playwright() as p:
        browser = p.chromium.launch()
        run_duplicate(browser, 1440, False)
        print("OK 1-3: дубль — открыть, сохранить копию, отмена, по одному, другой материал (1440 светлая)")
        run_duplicate(browser, 390, True)
        print("OK 1-3: то же на 390 тёмной")
        for lang in ("en", "zh"):
            run_duplicate(browser, 390, False, lang)
        print("OK 6: окно на en и zh")
        run_in_use(browser, "owner", 1440, False)
        run_in_use(browser, "owner", 390, True)
        run_in_use(browser, "engineer", 1440, False)
        print("OK 4: удаление общего файла — владелец с force, инженер без")
        run_flag_off(browser)
        print("OK 5: флаг 0 — как раньше")
        browser.close()
    print("OK site_file_dedup")


if __name__ == "__main__":
    main()
