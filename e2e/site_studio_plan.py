"""Студия, T118: тариф FREE — просмотр по облегчённой сетке, кнопок скачивания нет (за флагом).

    npm run build && npx vite preview --port 4173 &             # обычная сборка, флаг выключен
    VITE_STUDIO_FREE_LIMIT=1 npx vite build --outDir /tmp/ifd_dist_flag && npx vite preview --outDir /tmp/ifd_dist_flag --port 4174 &
    python3 e2e/site_studio_plan.py [OUT_DIR]                   # BASE=http://localhost:4173 FLAG_BASE=http://localhost:4174

Сценарии:
1. Флаг выключен, тариф FREE: всё как раньше — «Скачать STL», модель берётся из download?format=stl.
2. Сервер прислал studio.lightweight_only=true (решение сервера главнее флага сборки): кнопок скачивания нет,
   вместо них «На тарифе FREE — только просмотр», миниатюры и окно 3D — по /preview-mesh, к download ни одного запроса.
3. Сборка с VITE_STUDIO_FREE_LIMIT=1: FREE и гость — как в п. 2; PRO — как раньше.
4. Без флага, гость, сервер с STUDIO_FREE_ENFORCE: download → 403, окно 3D берёт облегчённую сетку, скачивание — понятная ошибка.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
FLAG_BASE = os.environ.get("FLAG_BASE", "")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
STL = os.environ.get("STL", "/tmp/test_chamber.stl")
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
TITLE = "Камера сгорания ЖРД 2 кН"


class PlanMock(SiteMock):
    """Тариф в /users/me и облегчённая сетка GET /conversations/{id}/cad/{v}/preview-mesh (бинарный STL)."""

    def __init__(self, user, deny_download=False):
        super().__init__(STL, listings=[], notifications=[])
        self.user = user
        self.deny_download = deny_download  # сервер с STUDIO_FREE_ENFORCE: download → 403 plan_download_forbidden

    def handle(self, route):
        path = re.sub(r"^/api", "", route.request.url.split("zapusk.io", 1)[1].split("?")[0])
        authed = route.request.headers.get("authorization", "").startswith("Bearer ")
        if path == "/users/me" and authed:
            self.log.append(("GET", path, {}, True))
            return self.ok(route, self.user)
        if re.fullmatch(r"/conversations/[^/]+/cad/\d+/preview-mesh", path):
            self.log.append(("GET", path, {}, authed))
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl", "X-Mesh-Triangles": "2048"})
        if self.deny_download and re.fullmatch(r"/conversations/[^/]+/cad/\d+/download", path):
            self.log.append(("GET", path, {}, authed))
            return self.err(route, 403, "plan_download_forbidden", "Скачивание недоступно на тарифе FREE")
        return super().handle(route)

    def paths(self, part):
        return [p for (_, p, _, _) in self.log if part in p]


def new_page(browser, base, mock, user, width=1440, height=900, dark=False):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = "localStorage.setItem('zapusk.lang','ru');"
    if user is not None:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(user, ensure_ascii=False)
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(base + "/profile")
    return page, errors


def card(page, title=TITLE):
    return page.locator("div.group").filter(has=page.get_by_role("button", name=f"Открыть объект «{title}» в Лаборатории").first)


def open_viewer(page):
    card(page).get_by_role("button", name=re.compile("Просмотр 3D|3D")).first.click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_text("Габариты")).to_be_visible(timeout=20000)
    return dlg


def check_full(page, mock):
    c = card(page)
    expect(c).to_be_visible(timeout=15000)
    expect(c.get_by_role("button", name="Скачать STL")).to_be_visible()
    expect(page.get_by_test_id("plan-download-note")).to_have_count(0)
    dlg = open_viewer(page)
    expect(dlg.get_by_role("button", name="Скачать STL")).to_be_visible()
    assert mock.paths("/download"), "окно 3D должно брать исходный STL"
    assert not mock.paths("/preview-mesh"), mock.paths("/preview-mesh")


def check_free(page, mock, shot_name=None):
    c = card(page)
    expect(c).to_be_visible(timeout=15000)
    expect(c.get_by_test_id("plan-download-note")).to_contain_text("На тарифе FREE — только просмотр.")
    expect(c.get_by_role("link", name="Скачивание — на MIN, PRO и MAX")).to_have_attribute("href", "/account/plan")
    expect(page.get_by_role("button", name="Скачать STL")).to_have_count(0)
    if shot_name:
        page.wait_for_timeout(1200)
        c.screenshot(path=str(OUT / f"{shot_name}_card.png"))
    dlg = open_viewer(page)
    expect(dlg.get_by_role("button", name=re.compile("Скачать"))).to_have_count(0)
    expect(dlg.get_by_text("Облегчённая сетка · версия модели v3")).to_be_visible()
    page.wait_for_timeout(600)
    if shot_name:
        page.screenshot(path=str(OUT / f"{shot_name}_viewer.png"))
    assert mock.paths("/preview-mesh"), "окно 3D должно брать облегчённую сетку"
    assert not mock.paths("/download"), mock.paths("/download")


FREE = {**USER, "plan": "FREE"}
SERVER_FREE = {**USER, "plan": "FREE", "studio": {"lightweight_only": True, "can_download": False}}
PRO = {**USER, "plan": "PRO"}

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Флаг выключен: FREE видит всё как раньше
    mock = PlanMock(FREE)
    page, errors = new_page(browser, BASE, mock, FREE)
    check_full(page, mock)
    assert not errors, errors
    page.context.close()
    print("OK 1: флаг выключен — без изменений")

    # 2. Сервер решил: только облегчённая сетка. Скриншоты 1440 и 390, светлая и тёмная
    for width, height in ((1440, 900), (390, 844)):
        for dark in (False, True):
            mock = PlanMock(SERVER_FREE)
            page, errors = new_page(browser, BASE, mock, SERVER_FREE, width, height, dark)
            check_free(page, mock, f"t118_{width}_{'dark' if dark else 'light'}")
            assert not errors, errors
            page.context.close()
    print("OK 2: studio.lightweight_only от сервера")

    # 3. Сборка с флагом: FREE и гость — облегчённая сетка; PRO — как раньше
    if FLAG_BASE:
        mock = PlanMock(FREE)
        page, errors = new_page(browser, FLAG_BASE, mock, FREE)
        check_free(page, mock)
        page.context.close()
        mock = PlanMock(PRO)
        page, errors = new_page(browser, FLAG_BASE, mock, PRO)
        check_full(page, mock)
        assert not errors, errors
        page.context.close()
        mock = PlanMock(FREE)
        page, errors = new_page(browser, FLAG_BASE, mock, None)
        check_free(page, mock)
        page.context.close()
        print("OK 3: флаг сборки VITE_STUDIO_FREE_LIMIT=1")
    # 4. Флаг сборки выключен, гость, на сервере ограничение включено: окно 3D берёт облегчённую сетку,
    #    скачивание отвечает 403 — пишем «недоступно на FREE»
    mock = PlanMock(FREE, deny_download=True)
    page, errors = new_page(browser, BASE, mock, None)
    dlg = open_viewer(page)
    assert mock.paths("/preview-mesh"), "после 403 окно 3D должно взять облегчённую сетку"
    dlg.get_by_role("button", name="Закрыть").click()
    card(page).get_by_role("button", name="Скачать STL").click()
    expect(page.get_by_role("alert")).to_contain_text("Скачивание недоступно на тарифе FREE")
    assert not errors, errors
    page.context.close()
    print("OK 4: 403 от сервера — облегчённая сетка и понятная ошибка")
    browser.close()
print("OK: site_studio_plan")
