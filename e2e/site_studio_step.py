"""Студия, T123: STEP этапа 1 по облегчённой сетке.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_studio_step.py [OUT_DIR]          # BASE=http://localhost:4173

1. Элемент ядра (formats ["stl","step","3mf"], source kernel): вкладка STEP показывает …/preview-mesh той же версии,
   подпись «STEP · облегчённая сетка», «Скачать STEP» сохраняет .step. Скриншоты 1440 и 390, светлая и тёмная тема.
2. Загруженный STEP (source upload, formats ["step"]): окно сразу открывает STEP по сетке конвертера приёма, к download
   за STL не ходит; пока 409 mesh_not_ready — «Сетка для просмотра ещё строится», окно спрашивает снова и само показывает модель.
3. 409 mesh_failed — понятная ошибка и «Повторить».
4. Старый сервер без formats — вкладки STEP нет.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_studio_mock import PlanMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
TITLE = "Камера сгорания ЖРД 2 кН"
PRO = {**USER, "plan": "PRO", "studio": {"lightweight_only": False, "can_download": True, "enforce": False}}


def new_page(browser, mock, width=1440, height=900, dark=False):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", accept_downloads=True)
    init = "localStorage.setItem('zapusk.lang','ru');"
    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(PRO, ensure_ascii=False)
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/profile")
    return page, errors


def open_viewer(page, ready=True):
    page.get_by_role("button", name=f"Просмотр 3D модели «{TITLE}»").click()
    dlg = page.get_by_role("dialog")
    if ready:
        expect(dlg.get_by_text("Габариты")).to_be_visible(timeout=20000)
    return dlg


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. STEP элемента ядра
    for width, height in ((1440, 900), (390, 844)):
        for dark in (False, True):
            mock = PlanMock(PRO)
            page, errors = new_page(browser, mock, width, height, dark)
            # Миниатюра в «Моих объектах» берётся по preview-mesh (ревью #146) — это не просмотрщик
            expect(page.get_by_role("button", name=f"Просмотр 3D модели «{TITLE}»")).to_be_visible(timeout=15000)
            own = "/c-chamber/cad/3/preview-mesh"
            for _ in range(50):
                if mock.paths(own):
                    break
                page.wait_for_timeout(200)
            thumbs = len(mock.paths(own))
            assert thumbs == 1, mock.paths(own)
            assert not mock.paths("/download"), "миниатюры без полного STL"
            dlg = open_viewer(page)
            fmt = dlg.get_by_role("group", name="Формат модели")
            expect(fmt.get_by_role("button")).to_have_text(["STL", "3MF", "STEP"])
            expect(dlg.get_by_role("button", name="Скачать STEP")).to_be_visible()
            assert len(mock.paths(own)) == thumbs, "STL по умолчанию — исходник"
            fmt.get_by_role("button", name="STEP").click()
            expect(dlg.get_by_text("STEP · облегчённая сетка · версия модели v3")).to_be_visible()
            expect(dlg.get_by_text("STEP показан по облегчённой сетке")).to_be_visible()
            expect(dlg.get_by_text("Габариты")).to_be_visible(timeout=20000)
            assert len(mock.paths(own)) > thumbs, "STEP показывается по preview-mesh"
            page.wait_for_timeout(900)
            page.screenshot(path=str(OUT / f"t123_{width}_{'dark' if dark else 'light'}.png"))
            if width == 1440 and not dark:
                with page.expect_download() as d:
                    dlg.get_by_role("button", name="Скачать STEP").click()
                assert d.value.suggested_filename.endswith(".step"), d.value.suggested_filename
            assert not errors, errors
            page.context.close()
    print("OK 1: STEP элемента ядра")

    # 2. Загруженный STEP: сетка ещё строится, потом готова
    mock = PlanMock(PRO, formats=("step",), source="upload", mesh_state="not_ready")
    page, errors = new_page(browser, mock)
    dlg = open_viewer(page, ready=False)
    expect(dlg.get_by_role("status")).to_contain_text("Сетка для просмотра ещё строится", timeout=15000)
    expect(dlg.get_by_role("group", name="Формат модели")).to_have_count(0)
    page.wait_for_timeout(600)
    page.screenshot(path=str(OUT / "t123_upload_not_ready.png"))
    mock.mesh_state = "ready"
    expect(dlg.get_by_text("Габариты")).to_be_visible(timeout=15000)
    expect(dlg.get_by_text("Загруженный STEP · облегчённая сетка · версия v3")).to_be_visible()
    expect(dlg.get_by_text("Исходный STEP хранится как есть; показана сетка конвертера приёма")).to_be_visible()
    expect(dlg.get_by_role("button", name="Скачать STEP")).to_be_visible()
    assert len(mock.paths("/preview-mesh")) >= 2, mock.paths("/preview-mesh")
    assert not mock.paths("format=stl"), mock.paths("format=stl")
    page.wait_for_timeout(900)
    page.screenshot(path=str(OUT / "t123_upload_ready.png"))
    assert not errors, errors
    page.context.close()
    print("OK 2: загруженный STEP — сетка конвертера приёма, mesh_not_ready")

    # 3. Сетку построить не удалось
    mock = PlanMock(PRO, formats=("step",), source="upload", mesh_state="failed")
    page, errors = new_page(browser, mock)
    dlg = open_viewer(page, ready=False)
    expect(dlg.get_by_role("status")).to_contain_text("Не удалось построить сетку для просмотра", timeout=15000)
    mock.mesh_state = "ready"
    dlg.get_by_role("status").get_by_role("button", name="Повторить").click()
    expect(dlg.get_by_text("Габариты")).to_be_visible(timeout=15000)
    assert not errors, errors
    page.context.close()
    print("OK 3: mesh_failed — ошибка и повтор")

    # 4. Старый сервер
    mock = PlanMock(PRO, formats=None)
    page, errors = new_page(browser, mock)
    dlg = open_viewer(page)
    expect(dlg.get_by_role("button", name="STEP")).to_have_count(0)
    expect(dlg.get_by_role("button", name=re.compile("Скачать STEP"))).to_have_count(0)
    assert not errors, errors
    page.context.close()
    print("OK 4: старый сервер — без STEP")
    browser.close()
print("OK: site_studio_step")
