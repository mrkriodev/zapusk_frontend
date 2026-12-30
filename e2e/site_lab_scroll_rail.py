"""Лаборатория: прокрутка рисками слева вместо полосы справа (ScrollRail).

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_lab_scroll_rail.py [OUT_DIR]

От 1024 px: риски у левого края списка, полосы справа нет, риски не заходят на содержимое; тёмная риска следует
за прокруткой; клик, перетаскивание и клавиши прокручивают список; короткое содержимое — рисок нет.
390 px: рисок нет, список прокручивается как раньше.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import ARGS, BASE, OUT, CardMock  # noqa: E402
from site_mock_api import USER  # noqa: E402

ACTIVE = "e => [...e.children].findIndex((c) => c.hasAttribute('data-active'))"
SHARE = "e => e.scrollTop / (e.scrollHeight - e.clientHeight)"


def run(p, theme, width, height):
    mobile = width < 600
    mock = CardMock()
    first = mock.messages[0]
    mock.messages = [{**first, "id": f"m-{i}", "role": "user" if i % 2 == 0 else "assistant", "content": f"Сообщение {i}. " + "Текст ответа по двигателю. " * 12}
                     for i in range(24)] + mock.messages
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", has_touch=mobile, is_mobile=mobile)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    chat = page.locator("#lab-chat-list")
    rail = page.locator("[data-scroll-rail]")
    expect(chat.get_by_text("Сообщение 23.")).to_be_attached(timeout=15000)
    page.wait_for_timeout(400)
    tag = f"{width}_{theme}"
    page.screenshot(path=str(OUT / f"rail_{tag}.png"))
    if mobile:
        expect(rail).to_be_hidden()
        assert chat.evaluate("e => getComputedStyle(e).scrollbarWidth") == "thin"
    else:
        expect(rail).to_be_visible()
        assert chat.evaluate("e => getComputedStyle(e).scrollbarWidth") == "none"
        assert chat.evaluate("e => e.offsetWidth - e.clientWidth") == 0
        count = rail.locator(":scope > span").count()
        box, area = rail.bounding_box(), chat.bounding_box()
        assert abs(box["x"] - area["x"]) < 1, (box, area)
        pad = chat.evaluate("e => parseFloat(getComputedStyle(e).paddingLeft)")
        assert box["x"] + box["width"] <= area["x"] + pad - 4, (box, pad)  # риски не касаются текста
        chat.evaluate("e => e.scrollTo({ top: e.scrollHeight })")
        page.wait_for_timeout(150)
        assert 8 <= count <= 40 and rail.evaluate(ACTIVE) == count - 1, (count, rail.evaluate(ACTIVE))

        rail.click(position={"x": 12, "y": 3})
        page.wait_for_function("document.querySelector('#lab-chat-list').scrollTop < 2")
        page.wait_for_timeout(100)
        assert rail.evaluate(ACTIVE) == 0
        page.mouse.move(box["x"] + 12, box["y"] + 4)
        page.mouse.down()
        page.mouse.move(box["x"] + 12, box["y"] + box["height"] / 2, steps=6)
        page.wait_for_timeout(100)
        assert 0.45 < chat.evaluate(SHARE) < 0.55, chat.evaluate(SHARE)
        assert abs(rail.evaluate(ACTIVE) - (count - 1) / 2) <= 1
        page.screenshot(path=str(OUT / f"rail_mid_{tag}.png"))
        page.mouse.up()
        rail.focus()
        page.keyboard.press("End")
        page.wait_for_timeout(100)
        assert chat.evaluate(SHARE) > 0.99 and rail.get_attribute("aria-valuenow") == "100"
        page.keyboard.press("Home")
        page.wait_for_timeout(100)
        assert chat.evaluate("e => e.scrollTop") == 0
        # Всё помещается — рисок нет
        chat.evaluate("e => [...e.children].slice(1).forEach((c) => { c.style.display = 'none'; })")
        expect(rail).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    browser.close()
    print("ok", tag)


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for size in ((1440, 900), (1024, 700), (390, 844)):
                run(p, theme, *size)
    print("OK")
