"""Шаг 2: сайт передаёт язык интерфейса в GET /listings и /notifications и перезапрашивает их при смене языка.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_lang_screens.py [OUT_DIR]
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = "http://localhost:4173"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
LANG_BTN = re.compile(r"^(Язык интерфейса|Interface language|界面语言)")


def shot(page, name):
    page.mouse.move(700, 600)  # убрать подсказку кнопки языка
    page.wait_for_timeout(800)
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock = SiteMock("/tmp/test_chamber.stl")
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('zapusk.lang','ru');sessionStorage.setItem('seeded','1')}"
                        "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));"
                        % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)

    # Профиль: причины в карточке заявки на языке интерфейса; блок уведомлений — ссылка (T157)
    page.goto(BASE + "/profile")
    expect(page.get_by_role("heading", name="Уведомления")).to_be_visible(timeout=15000)
    expect(page.get_by_text("Карточка заполнена не полностью").first).to_be_visible()
    assert ("/listings", "ru") in mock.langs, mock.langs

    # T157: лента уведомлений переехала в Кабинет → «Уведомления»
    mock.langs.clear()
    page.goto(BASE + "/account/notifications")
    expect(page.get_by_text("Причина: Карточка заполнена не полностью").first).to_be_visible(timeout=15000)
    assert ("/notifications", "ru") in mock.langs, mock.langs

    # ru → en: новые запросы с lang=en, причины и уведомления на английском, комментарий как написан
    mock.langs.clear()
    page.get_by_role("button", name=LANG_BTN).first.click()
    expect(page.get_by_text("Reason: The listing is incomplete").first).to_be_visible()
    expect(page.get_by_text("Moderator's comment: Опишите материал и давление").first).to_be_visible()
    assert ("/notifications", "en") in mock.langs, mock.langs
    shot(page, "s01_site_en")

    # en → zh
    mock.langs.clear()
    page.get_by_role("button", name=LANG_BTN).first.click()
    expect(page.get_by_text("原因：".replace("：", ": ") + "商品信息不完整").first).to_be_visible()
    assert ("/notifications", "zh") in mock.langs, mock.langs
    shot(page, "s02_site_zh")

    # перезагрузка на zh — сразу с lang=zh
    mock.langs.clear()
    page.reload()
    expect(page.get_by_text("申请需要修改").first).to_be_visible(timeout=15000)
    page.wait_for_timeout(500)
    assert mock.langs and all(lang == "zh" for _, lang in mock.langs), mock.langs

    # Профиль на zh: заголовок ссылки и причины в карточке заявки, GET /listings?lang=zh
    mock.langs.clear()
    page.goto(BASE + "/profile")
    expect(page.get_by_role("heading", name="通知")).to_be_visible(timeout=15000)
    expect(page.get_by_text("商品信息不完整").first).to_be_visible()
    assert ("/listings", "zh") in mock.langs, mock.langs
    assert not errors, errors
    # идеи вне этой задачи; /trial (T132) старому моку не нужен; /capabilities — блок «Кредиты» в профиле (без ответа его нет)
    assert not [u for u in mock.unmatched if u[1] not in ("/ideas", "/trial", "/capabilities")], mock.unmatched
    browser.close()
print("OK")
