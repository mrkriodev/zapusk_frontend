"""Админка Моделплейса (T45) на моках: модерация с полями каталога и превью, опубликованные, снятие, запросы, лицензии.

    VITE_API_URL=/api npm run build:admin
    npx vite preview -c admin/vite.config.ts --port 4192 --strictPort &
    BASE=http://localhost:4192 python3 admin/e2e/modelplace_screens.py [OUT_DIR]
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_modelplace  # noqa: E402
import mock_moderation  # noqa: E402
from mock_api import ME, MODERATOR, SUPPORT, install_mocks  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4192")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "admin/e2e/out_mp")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
AUTH = "sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"


def shot(page, name, full=True):
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", OUT / f"{name}.png")


def new_page(browser, me=ME, width=1440, height=900, dark=False, log=None):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script(AUTH % json.dumps(me, ensure_ascii=False))
    if dark:
        ctx.add_init_script("localStorage.setItem('zapusk.theme','dark')")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    install_mocks(page, STL, me=me, log=log)
    return page, errors


def check(errors):
    assert not errors, errors


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    mock_moderation.reset()
    mock_modelplace.reset()

    # 1. Карточка модерации: категория, теги, характеристики, условия, облегчённое превью (не собрано → «Собрать превью»)
    log = []
    page, errors = new_page(browser, me=MODERATOR, log=log)
    page.goto(BASE + "/moderation/lst-1042")
    expect(page.get_by_text("Облегчённое превью для каталога")).to_be_visible()
    expect(page.get_by_text("Inconel 718").first).to_be_visible()
    expect(page.get_by_text("Pc_MPa").first).to_be_visible()  # подпись null → ключ
    # новая модель: превью строится при публикации, пересобирать нечего
    expect(page.get_by_text("Превью соберётся автоматически после публикации; до этого покупатель модель не видит.")).to_be_visible()
    expect(page.get_by_role("button", name="Собрать превью")).to_have_count(0)
    expect(page.get_by_text("SLM — селективное лазерное сплавление").first).to_be_visible()
    shot(page, "a01_moderation_card_fields")
    # опубликованная модель без превью → «Собрать превью» (пересборка опубликованной версии)
    page.goto(BASE + "/moderation/lst-1030")
    expect(page.get_by_text("Облегчённое превью для каталога")).to_be_visible()
    page.get_by_role("button", name="Собрать превью").click()
    expect(page.locator("canvas").last).to_be_visible(timeout=15000)
    assert any(m == "POST" and pth.endswith("/admin/modelplace/listings/lst-1030/preview") for (m, pth, q, b) in log)
    page.get_by_text("Облегчённое превью для каталога").evaluate("e => e.scrollIntoView({block: 'start'})")
    page.wait_for_timeout(1500)
    shot(page, "a02_moderation_preview_built", full=False)
    check(errors)

    # 2. Опубликованные: состояния, агент, превью, фильтр
    log = []
    page, errors = new_page(browser, me=ME, log=log)
    page.goto(BASE + "/modelplace")
    expect(page.get_by_role("columnheader", name="Состояние")).to_be_visible()
    expect(page.get_by_text("Снята с публикации").first).to_be_visible()
    expect(page.get_by_text("Поступила обоснованная претензия правообладателя.")).to_be_visible()
    expect(page.get_by_text("агент Конструктор-1")).to_be_visible()
    shot(page, "a03_published")
    page.get_by_label("Состояние").select_option("unpublished")
    expect(page.locator("tbody tr")).to_have_count(1)
    shot(page, "a03b_published_unpublished_filter", full=False)
    page.get_by_label("Состояние").select_option("")
    # пересборка превью
    row = page.locator("tbody tr", has_text="Коллектор форсунок")
    row.get_by_role("button", name="Превью").click()
    expect(page.get_by_text("Превью «Коллектор форсунок кольцевой, 8 отводов» собрано.")).to_be_visible()
    # снятие
    row = page.locator("tbody tr", has_text="Кронштейн крепления")
    row.get_by_role("button", name="Снять").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_role("button", name="Снять с публикации").click()
    expect(dlg.get_by_text("Выберите причину").last).to_be_visible()
    dlg.locator("select").select_option("listing_outdated")
    dlg.locator("textarea").fill("Габариты в карточке не совпадают с моделью v4. Обновите характеристики и отправьте снова.")
    shot(page, "a04_unpublish_modal", full=False)
    dlg.get_by_role("button", name="Снять с публикации").click()
    expect(page.get_by_text("«Кронштейн крепления агрегата, 50 кг» снята с публикации. Автор получит уведомление.")).to_be_visible()
    body = [b for (m, pth, q, b) in log if m == "POST" and pth.endswith("/unpublish")][-1]
    assert body["reason_code"] == "listing_outdated" and body["comment"].startswith("Габариты"), body
    check(errors)

    # 3. Запросы на покупку: автор, основание, фильтр по модели (на сервере)
    log = []
    page, errors = new_page(browser, me=MODERATOR, log=log)
    page.goto(BASE + "/modelplace/requests")
    expect(page.get_by_role("columnheader", name="Автор")).to_be_visible()
    expect(page.get_by_text("Автор ответил покупателю через платформу")).to_be_visible()
    shot(page, "a05_requests")
    page.goto(BASE + "/modelplace/requests?listing=mp-chamber")
    expect(page.locator("tbody tr")).to_have_count(2)
    assert any("listing_id=mp-chamber" in q for (m, pth, q, b) in log if pth.endswith("/purchase-requests")), log
    page.locator("tbody tr").first.get_by_role("button", name="Статус").click()
    dlg = page.get_by_role("dialog")
    dlg.locator("select").select_option("contacted")
    dlg.locator("textarea").fill("Автор связался с покупателем через платформу")
    shot(page, "a06_request_status_modal", full=False)
    dlg.get_by_role("button", name="Сохранить").click()
    expect(page.get_by_text("Статус запроса").first).to_be_visible()
    check(errors)

    # 4. Лицензии: проект/утверждена, кто менял; правка с отметкой «утверждён»
    log = []
    page, errors = new_page(browser, me=ME, log=log)
    page.goto(BASE + "/modelplace/licenses")
    expect(page.get_by_text("Проект").first).to_be_visible()
    expect(page.get_by_text("Утверждена")).to_be_visible()
    shot(page, "a07_licenses")
    page.get_by_role("button", name="Изменить").first.click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Текст утверждён юристом").check()
    dlg.locator("textarea").last.fill("Утверждено юристом 01.12.2026")
    shot(page, "a08_license_edit", full=False)
    dlg.get_by_role("button", name="Сохранить новую версию").click()
    expect(page.get_by_text("сохранена — новая версия, утверждена")).to_be_visible()
    put = [b for (m, pth, q, b) in log if m == "PUT" and "/licenses/" in pth][-1]
    assert put["is_draft"] is False and put["reason"], put
    check(errors)

    # 5. Поддержка видит, но не меняет; тёмная тема
    page, errors = new_page(browser, me=SUPPORT, dark=True)
    page.goto(BASE + "/modelplace")
    expect(page.get_by_role("columnheader", name="Состояние")).to_be_visible()
    assert page.get_by_role("button", name="Снять").count() == 0
    shot(page, "a09_published_support_dark")
    page.goto(BASE + "/modelplace/licenses")
    expect(page.get_by_text("Проект").first).to_be_visible()
    assert page.get_by_role("button", name="Изменить").count() == 0
    check(errors)

    # 6. Телефон
    page, errors = new_page(browser, me=MODERATOR, width=390, height=844)
    page.goto(BASE + "/modelplace/requests")
    expect(page.get_by_text("Камера сгорания ЖРД 2 кН, кислород-керосин").first).to_be_visible()
    shot(page, "a10_requests_phone", full=False)
    check(errors)

    browser.close()
print("OK")
