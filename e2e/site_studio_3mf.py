"""Студия, T122: 3MF — просмотр (three.js 3MFLoader, отдельный чанк) и «Скачать 3MF».

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_studio_3mf.py [OUT_DIR]          # BASE=http://localhost:4173

1. Версия с 3MF (files.three_mf, formats): в окне 3D переключатель STL / 3MF; 3MF качается download?format=3mf,
   разбирается 3MFLoader (чанк threeMf-*.js грузится только при выборе 3MF), габариты совпадают со STL;
   «Скачать 3MF» сохраняет файл .3mf. Скриншоты 1440 и 390, светлая и тёмная тема.
2. Старый сервер (нет three_mf и formats): переключателя нет, только «Скачать STL» — как раньше.
3. FREE при ограничении: переключателя и кнопок нет, облегчённая сетка.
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
FREE = {**USER, "plan": "FREE", "studio": {"lightweight_only": True, "can_download": False, "enforce": True}}


def new_page(browser, mock, user, width=1440, height=900, dark=False):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", accept_downloads=True)
    init = "localStorage.setItem('zapusk.lang','ru');"
    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(user, ensure_ascii=False)
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors, scripts = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: scripts.append(r.url) if r.resource_type == "script" else None)
    mock.install(page)
    page.goto(BASE + "/profile")
    return page, errors, scripts


def open_viewer(page):
    page.get_by_role("button", name=f"Просмотр 3D модели «{TITLE}»").click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_text("Габариты")).to_be_visible(timeout=20000)
    return dlg


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Версия с 3MF
    for width, height in ((1440, 900), (390, 844)):
        for dark in (False, True):
            mock = PlanMock(PRO)
            page, errors, scripts = new_page(browser, mock, PRO, width, height, dark)
            dlg = open_viewer(page)
            fmt = dlg.get_by_role("group", name="Формат модели")
            expect(fmt.get_by_role("button", name="STL")).to_have_attribute("aria-pressed", "true")
            expect(dlg.get_by_role("button", name="Скачать STL")).to_be_visible()
            expect(dlg.get_by_role("button", name="Скачать 3MF")).to_be_visible()
            size_stl = dlg.get_by_text(re.compile(r"\d+ × \d+ × \d+ мм")).inner_text()
            assert not any("threeMf" in u for u in scripts), "чанк 3MF не должен грузиться до выбора 3MF"
            fmt.get_by_role("button", name="3MF").click()
            expect(dlg.get_by_text("3MF · версия модели v3")).to_be_visible()
            expect(dlg.get_by_text("Треугольников:")).to_be_visible(timeout=20000)
            expect(dlg.get_by_text("2 048")).to_be_visible(timeout=20000)
            size_3mf = dlg.get_by_text(re.compile(r"\d+ × \d+ × \d+ мм")).inner_text()
            assert size_3mf == size_stl, (size_stl, size_3mf)
            assert mock.paths("format=3mf"), "3MF должен качаться через download?format=3mf"
            assert any("threeMf" in u for u in scripts), "разбор 3MF — отдельный чанк"
            page.wait_for_timeout(900)
            page.screenshot(path=str(OUT / f"t122_{width}_{'dark' if dark else 'light'}.png"))
            if width == 1440 and not dark:
                with page.expect_download() as d:
                    dlg.get_by_role("button", name="Скачать 3MF").click()
                assert d.value.suggested_filename.endswith(".3mf"), d.value.suggested_filename
            assert not errors, errors
            page.context.close()
    print("OK 1: просмотр и скачивание 3MF")

    # 2. Старый сервер: без 3MF
    mock = PlanMock(PRO, formats=None)
    page, errors, _ = new_page(browser, mock, PRO)
    dlg = open_viewer(page)
    expect(dlg.get_by_role("group", name="Формат модели")).to_have_count(0)
    expect(dlg.get_by_role("button", name="Скачать STL")).to_be_visible()
    expect(dlg.get_by_role("button", name="Скачать 3MF")).to_have_count(0)
    assert not errors, errors
    page.context.close()
    print("OK 2: старый сервер — как раньше")

    # 3. FREE при ограничении
    mock = PlanMock(FREE)
    page, errors, _ = new_page(browser, mock, FREE)
    dlg = open_viewer(page)
    expect(dlg.get_by_role("group", name="Формат модели")).to_have_count(0)
    expect(dlg.get_by_role("button", name=re.compile("Скачать"))).to_have_count(0)
    expect(dlg.get_by_text("Облегчённая сетка · версия модели v3")).to_be_visible()
    assert not mock.paths("/download"), mock.paths("/download")
    assert not errors, errors
    page.context.close()
    print("OK 3: FREE — без 3MF и скачивания")
    browser.close()
print("OK: site_studio_3mf")
