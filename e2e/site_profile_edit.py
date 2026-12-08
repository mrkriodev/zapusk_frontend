"""Профиль: правка реквизитов значками у самих реквизитов (08.12, Игорь).

    npm run build && npx vite preview --port 4173 --strictPort &
    BASE=http://localhost:4173 python3 e2e/site_profile_edit.py OUT_DIR

Отдельных кнопок с текстом «Загрузить фото», «Изменить имя» / «Указать имя», «Сменить почту» в карточке нет.
— карандаш у имени: правка → «Сохранить» → PATCH /users/me {name}, «Имя сохранено.»; Escape отменяет;
— карандаш у почты: неверный формат — ошибка, без запроса; верная почта — PATCH {email}, «Почта сохранена.»;
— аватар (значок камеры): выбор картинки → «Фото профиля обновлено.», появляется «Удалить фото»;
  не картинка — ошибка формата;
— после Escape, «Отмена», «Сохранить» фокус возвращается на карандаш, после выбора и удаления фото — на аватар;
— на телефоне зона нажатия карандашей и аватара не меньше 44×44; у обрезанного длинного имени полное имя в title;
— aria-label и подсказки (title) у значков на ru/en/zh; значки доступны с клавиатуры (Tab).
"""
import base64
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/profile-edit")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures/test_chamber.stl")
# 2×2 PNG
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==")
OLD_BUTTONS = ["Загрузить фото", "Сменить фото", "Изменить имя", "Указать имя", "Сменить почту"]
LABELS = {
    "ru": {"name": "Изменить имя", "email": "Изменить почту", "photo": "Загрузить фото профиля"},
    "en": {"name": "Change name", "email": "Edit email", "photo": "Upload profile photo"},
    "zh": {"name": "修改姓名", "email": "修改邮箱", "photo": "上传头像"},
}


ZONE = """(key) => {
  // зона нажатия карандаша: квадрат 44×44 вокруг кнопки, каждая точка попадает в эту кнопку
  const b = document.querySelector(`[data-edit=${key}]`), r = b.getBoundingClientRect(), z = getComputedStyle(b, '::before');
  const w = parseFloat(z.width) || r.width, h = parseFloat(z.height) || r.height;
  const top = key === 'email' ? r.top : r.bottom - h, cx = r.left + r.width / 2;
  let miss = 0;
  for (let x = cx - w / 2 + 1; x <= cx + w / 2 - 1; x += 3) for (let y = top + 1; y <= top + h - 1; y += 3)
    if (!document.elementFromPoint(x, y)?.closest(`[data-edit=${key}]`)) miss++;
  return { w, h, miss };
}"""
LONG_NAME = "Константин Александрович Преображенский-Воскресенский"


def open_profile(browser, lang, width=1440, user=USER):
    ctx = browser.new_context(viewport={"width": width, "height": 900})
    ctx.add_init_script(
        f"localStorage.setItem('zapusk.cookieConsent','all');localStorage.setItem('zapusk.lang','{lang}');"
        "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',%s);" % json.dumps(json.dumps(user, ensure_ascii=False)))
    page = ctx.new_page()
    mock = SiteMock(STL)
    mock.install(page)
    patches = []
    me = dict(user)

    def users_me(route):
        if route.request.method == "GET":
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(me, ensure_ascii=False))
        if route.request.method != "PATCH":
            return route.fallback()
        body = json.loads(route.request.post_data or "{}")
        patches.append(body)
        me.update(body)
        return route.fulfill(status=200, content_type="application/json", body=json.dumps(me, ensure_ascii=False))

    page.route(re.compile(r"/api/users/me$"), users_me)
    page.goto(BASE + "/profile")
    card = page.locator("section").first
    expect(card.get_by_role("heading", level=1)).to_have_text(user["name"], timeout=15000)
    return ctx, page, card, patches


with sync_playwright() as p:
    browser = p.chromium.launch()

    # подписи значков на всех языках, старых кнопок нет
    for lang, lab in LABELS.items():
        ctx, page, card, _ = open_profile(browser, lang)
        for key in ("name", "email", "photo"):
            btn = card.get_by_role("button", name=lab[key], exact=True)
            expect(btn).to_be_visible()
            expect(btn).to_have_attribute("title", lab[key])
        if lang == "ru":
            for text in OLD_BUTTONS:
                expect(card.locator("button", has_text=text)).to_have_count(0)  # у значков текста нет, только aria-label
            expect(card.get_by_role("button", name="Выйти")).to_be_visible()
        page.screenshot(path=str(OUT / f"profile-{lang}.png"))
        ctx.close()

    ctx, page, card, patches = open_profile(browser, "ru")
    # клавиатура: с аватара Tab ведёт к карандашу имени, затем почты
    card.get_by_role("button", name="Загрузить фото профиля").focus()
    page.keyboard.press("Tab")
    expect(card.get_by_role("button", name="Изменить имя")).to_be_focused()
    page.keyboard.press("Tab")
    expect(card.get_by_role("button", name="Изменить почту")).to_be_focused()

    # имя: Escape отменяет, «Сохранить» — PATCH
    card.get_by_role("button", name="Изменить имя").click()
    field = card.get_by_role("textbox", name="Имя")
    expect(field).to_have_value(USER["name"])
    field.press("Escape")
    expect(card.get_by_role("heading", level=1)).to_have_text(USER["name"])
    expect(card.get_by_role("button", name="Изменить имя")).to_be_focused()  # фокус вернулся на карандаш
    card.get_by_role("button", name="Изменить имя").click()
    card.get_by_role("textbox", name="Имя").fill("Алексей С.")
    card.get_by_role("button", name="Сохранить").click()
    expect(card.get_by_text("Имя сохранено.")).to_be_visible()
    expect(card.get_by_role("heading", level=1)).to_have_text("Алексей С.")
    expect(card.get_by_role("button", name="Изменить имя")).to_be_focused()
    assert patches[-1] == {"name": "Алексей С."}, patches

    # почта: проверка формата без запроса, затем сохранение
    card.get_by_role("button", name="Изменить почту").click()
    mail = card.get_by_role("textbox", name="Новая почта")
    mail.fill("not-an-email")
    card.get_by_role("button", name="Сохранить").click()
    expect(card.get_by_role("alert")).to_have_text("Введите почту в формате name@example.com.")
    expect(mail).to_have_attribute("aria-invalid", "true")
    assert len(patches) == 1, patches
    mail.fill("new@rocketlab.ru")
    card.get_by_role("button", name="Сохранить").click()
    expect(card.get_by_text("Почта сохранена.")).to_be_visible()
    expect(card.get_by_text("new@rocketlab.ru")).to_be_visible()
    expect(card.get_by_role("button", name="Изменить почту")).to_be_focused()
    card.get_by_role("button", name="Изменить почту").click()
    card.get_by_role("button", name="Отмена").click()
    expect(card.get_by_role("button", name="Изменить почту")).to_be_focused()
    assert patches[-1] == {"email": "new@rocketlab.ru"}, patches

    # фото: не картинка — ошибка; картинка — сохранена, подпись значка меняется, есть «Удалить фото»
    with page.expect_file_chooser() as fc:
        card.get_by_role("button", name="Загрузить фото профиля").click()
    fc.value.set_files(files=[{"name": "notes.txt", "mimeType": "text/plain", "buffer": b"hello"}])
    expect(card.get_by_role("alert")).to_have_text("Выберите картинку PNG, JPG, WEBP или GIF.")
    with page.expect_file_chooser() as fc:
        card.get_by_role("button", name="Загрузить фото профиля").click()
    fc.value.set_files(files=[{"name": "me.png", "mimeType": "image/png", "buffer": PNG}])
    expect(card.get_by_text("Фото профиля обновлено.")).to_be_visible(timeout=10000)
    expect(card.get_by_role("button", name="Сменить фото профиля")).to_be_visible()
    expect(card.get_by_role("button", name="Сменить фото профиля")).to_be_focused()  # после выбора фото — на аватаре
    card.get_by_role("button", name="Удалить фото").click()
    expect(card.get_by_text("Фото профиля удалено.")).to_be_visible()
    expect(card.get_by_role("button", name="Загрузить фото профиля")).to_be_focused()
    page.screenshot(path=str(OUT / "profile-after-edit.png"))
    ctx.close()

    # телефон: значки на месте, старых кнопок нет
    ctx, page, card, _ = open_profile(browser, "ru", 390)
    for key in ("name", "email", "photo"):
        expect(card.get_by_role("button", name=LABELS["ru"][key], exact=True)).to_be_visible()
    for text in OLD_BUTTONS:
        expect(card.locator("button", has_text=text)).to_have_count(0)  # у значков текста нет, только aria-label
    # зона нажатия карандашей на телефоне — не меньше 44×44, аватар — тоже
    for key in ("name", "email"):
        z = page.evaluate(ZONE, key)
        assert z["w"] >= 44 and z["h"] >= 44 and z["miss"] == 0, (key, z)
    avatar = card.get_by_role("button", name="Загрузить фото профиля").bounding_box()
    assert avatar["width"] >= 44 and avatar["height"] >= 44, avatar
    expect(card.get_by_role("heading", level=1)).not_to_have_attribute("title", re.compile("."))  # имя целиком — подсказка не нужна
    page.screenshot(path=str(OUT / "profile-390.png"))
    ctx.close()

    # длинное имя обрезается — полное имя в title; карандаш по-прежнему виден и нажимается
    for width in (390, 1440):
        ctx, page, card, _ = open_profile(browser, "ru", width, dict(USER, name=LONG_NAME))
        h1 = card.get_by_role("heading", level=1)
        cut = page.evaluate("() => { const h = document.querySelector('section h1'); return h.scrollWidth > h.clientWidth; }")
        if cut:
            expect(h1).to_have_attribute("title", LONG_NAME)
        else:
            expect(h1).not_to_have_attribute("title", re.compile("."))
        assert width == 1440 or cut, "на 390 длинное имя должно обрезаться"
        expect(card.get_by_role("button", name="Изменить имя")).to_be_in_viewport()
        page.screenshot(path=str(OUT / f"profile-long-{width}.png"))
        ctx.close()
    browser.close()

print("OK")
