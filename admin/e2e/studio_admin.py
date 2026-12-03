"""Студия в admin.zapusk.io: общий компонент просмотра (src/studio/StudioPreview) вместо своего StlPreview.

    npm run build:admin
    npx vite preview -c admin/vite.config.ts --port 4174 &
    python3 admin/e2e/studio_admin.py [OUT_DIR]          # BASE=http://localhost:4174

1. Карточка объекта: встроенный просмотр (габариты, «Исходный вид», «Каркас»), файл — с purpose=preview.
   «Открыть в Студии» — общее окно Студии: вкладки инструментов, измерение по двум точкам, без кнопок скачивания,
   Escape закрывает. Скриншоты 1440 и 390, светлая и тёмная тема.
2. Карточка заявки-копии модерации: три просмотра (основной и два в сравнении) — тот же компонент.
3. Ошибка загрузки файла — «Не удалось загрузить STL-файл.» и «Повторить».
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_moderation  # noqa: E402
from mock_api import ME, MODERATOR, install_mocks  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4174")
STL = "/tmp/test_chamber.stl"
AUTH = "sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "admin/e2e/out_studio")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]


def new_page(browser, width=1440, height=900, dark=False, me=ME):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script(AUTH % json.dumps(me, ensure_ascii=False))
    if dark:
        ctx.add_init_script("localStorage.setItem('zapusk.theme','dark')")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    install_mocks(page, STL, me=me)
    return page, errors


OBJECT = "Камера сгорания ЖРД 2 кН, регенеративное охлаждение"


def open_object(page):
    page.goto(BASE + "/objects")
    page.get_by_role("link", name=OBJECT).click()
    preview = page.locator("[data-studio-preview]").first
    expect(preview.get_by_text("Габариты:")).to_be_visible(timeout=20000)
    return preview


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Карточка объекта и окно Студии
    for width, height in ((1440, 900), (390, 844)):
        for dark in (False, True):
            page, errors = new_page(browser, width=width, height=height, dark=dark)
            stl = []
            page.on("request", lambda r: "/stl" in r.url and stl.append(r.url))
            preview = open_object(page)
            assert stl and all(u.endswith("?purpose=preview") for u in stl), stl
            expect(preview.get_by_role("button", name="Исходный вид")).to_be_visible()
            wire = preview.get_by_role("button", name="Каркас")
            wire.click()
            expect(wire).to_have_attribute("aria-pressed", "true")
            wire.click()
            theme = "dark" if dark else "light"
            preview.scroll_into_view_if_needed()
            page.wait_for_timeout(800)
            page.screenshot(path=str(OUT / f"admin_{width}_{theme}_card.png"))

            preview.get_by_role("button", name="Открыть в Студии").click()
            dlg = page.get_by_role("dialog")
            expect(dlg.get_by_text("Габариты")).to_be_visible(timeout=20000)
            tabs = dlg.locator("[data-studio-tool]")
            ids = [tabs.nth(i).get_attribute("data-studio-tool") for i in range(tabs.count())]
            assert "measure" in ids, ids
            assert "dimensions" not in ids, ids  # нужен разговор пользователя — в админке скрыт
            expect(dlg.get_by_role("button", name=re.compile("^Скачать"))).to_have_count(0)
            assert all(u.endswith("?purpose=preview") for u in stl), stl
            dlg.locator("[data-studio-tool='measure']").click()
            expect(dlg.locator("[data-measure-panel]")).to_be_visible()
            page.wait_for_timeout(700)
            dlg.get_by_role("button", name="Исходный вид").click()
            page.wait_for_timeout(300)
            box = dlg.locator("canvas").bounding_box()
            for fy in (0.08, 0.28):
                x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] * (0.5 + fy)
                page.mouse.move(x, y)
                page.wait_for_timeout(120)
                page.mouse.click(x, y)
                page.wait_for_timeout(150)

            expect(dlg.locator("[data-measure-result='distance']")).to_have_count(1, timeout=5000)
            page.wait_for_timeout(600)
            page.screenshot(path=str(OUT / f"admin_{width}_{theme}_studio.png"))
            page.keyboard.press("Escape")  # закрыть инструмент
            page.keyboard.press("Escape")  # закрыть окно
            expect(page.get_by_role("dialog")).to_have_count(0)
            expect(preview.get_by_text("Габариты:")).to_be_visible()
            assert not errors, errors
            page.context.close()
    print("OK 1: карточка объекта и окно Студии")

    # 2. Модерация: три просмотра в карточке заявки-копии
    mock_moderation.reset()
    page, errors = new_page(browser, me=MODERATOR)
    page.goto(BASE + "/moderation")
    rows = page.locator("tbody tr")
    expect(rows.nth(1)).to_contain_text("Камера сгорания 2 кН, регенеративное охлаждение")
    page.get_by_label("Автопроверка", exact=True).select_option("stop")
    expect(rows).to_have_count(1)
    rows.first.get_by_role("link").first.click()
    expect(page.locator("[data-studio-preview]")).to_have_count(3, timeout=30000)
    expect(page.get_by_text("Габариты:")).to_have_count(3, timeout=30000)
    expect(page.get_by_role("button", name="Открыть в Студии")).to_have_count(3)
    page.wait_for_timeout(1000)
    page.screenshot(path=str(OUT / "admin_1440_light_moderation.png"), full_page=True)
    assert not errors, errors
    page.context.close()
    print("OK 2: модерация — три просмотра")

    # 3. Ошибка загрузки
    page, errors = new_page(browser)
    page.route(re.compile(r".*/versions/\d+/stl\?purpose=preview$"), lambda r: r.fulfill(status=500, body="{}"))
    page.goto(BASE + "/objects")
    page.get_by_role("link", name=OBJECT).click()
    alert = page.locator("[data-studio-preview]").get_by_role("alert")
    expect(alert).to_contain_text("Не удалось загрузить STL-файл.", timeout=20000)
    expect(alert.get_by_role("button", name="Повторить")).to_be_visible()
    page.context.close()
    print("OK 3: ошибка загрузки")
    browser.close()
print("OK: studio_admin")
