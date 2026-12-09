"""Главная (Лаборатория) у гостя: без фразы «У вас пока нет объектов…» и без значка папки в шапке (T183, smoke prod после #175).

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_guest_lab_empty.py [OUT_DIR]

Сценарии (1440 и 390, светлая и тёмная тема):
  guest — заголовок «Генеративное проектирование сложных систем» и кнопка «Новый объект» есть; фразы про чаты нет;
          значка папки «Локальный файл» в шапке нет; GET /conversations не уходит;
  user  — после входа без перезагрузки, список проектов пуст: фраза про чаты появляется, «Новый объект» на месте;
          значок «Локальный файл» появляется, если сборка с VITE_ENABLE_KOMPAS_LAB=1 (KOMPAS=1 в окружении теста).
Скриншоты: lab_empty_{guest|user}_{1440|390}_{light|dark}.png.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_auth_guard import GuardMock, context, no_overflow, shot, BASE  # noqa: E402
from site_guest_recent import login, watch_conversations  # noqa: E402

EMPTY = "У вас пока нет объектов"
FOLDER = "Локальный файл"
KOMPAS = os.environ.get("KOMPAS") == "1"


def no_chats(route):
    if route.request.method != "GET":
        return route.fallback()
    return route.fulfill(status=200, content_type="application/json", body=json.dumps({"items": [], "total": 0}))


def run(p, theme, width):
    tag = f"{width}_{theme}"
    browser, page, _, errors = context(p, theme, width)
    GuardMock().install(page)
    page.route(re.compile(r"/api/conversations(\?.*)?$"), no_chats)
    seen = watch_conversations(page)
    page.goto(BASE + "/lab")
    expect(page.get_by_role("heading", name="Генеративное проектирование сложных систем")).to_be_visible(timeout=15000)
    expect(page.get_by_role("button", name="Войти").first).to_be_visible()
    page.wait_for_load_state("networkidle")
    new_obj = page.get_by_role("button", name="Новый объект").locator("visible=true").first
    expect(new_obj).to_be_visible()
    expect(page.get_by_text(EMPTY)).to_have_count(0)
    expect(page.get_by_role("button", name=FOLDER)).to_have_count(0)
    assert seen == [], f"гость запросил список проектов: {seen}"
    no_overflow(page)
    shot(page, f"lab_empty_guest_{tag}.png")

    page.evaluate("() => { window.__noReload = true; }")
    login(page)
    expect(page.get_by_text(EMPTY).locator("visible=true")).to_be_visible(timeout=10000)
    expect(new_obj).to_be_visible()
    if KOMPAS:
        expect(page.get_by_role("button", name=FOLDER).locator("visible=true")).to_be_visible()
    assert seen and all(seen), seen
    assert page.evaluate("() => window.__noReload === true"), "страница перезагрузилась"
    no_overflow(page)
    shot(page, f"lab_empty_user_{tag}.png")
    assert not errors, errors
    browser.close()
    print("ok", tag)


if __name__ == "__main__":
    with sync_playwright() as p:
        for width in (1440, 390):
            for theme in ("light", "dark"):
                run(p, theme, width)
    print("OK")
