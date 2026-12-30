"""Лаборатория: риски слева — по одной на ответ системы, с карточкой при наведении (ScrollRail).

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_lab_scroll_rail.py [OUT_DIR]

От 1024 px: рисок столько же, сколько содержательных ответов («Читаю файл…», «Запускаю проверку…» и пустые не считаются);
полосы справа нет, риски не заходят на текст; наведение показывает вопрос, начало ответа без разметки и время;
клик, перетаскивание и клавиши ведут к ответу; короткое содержимое — рисок нет.
390 px: рисок нет, список прокручивается как раньше.
"""
import json
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import ARGS, BASE, OUT, CardMock  # noqa: E402
from site_mock_api import USER  # noqa: E402

ACTIVE = "e => [...e.children].findIndex((c) => c.hasAttribute('data-active'))"
# Насколько строка ответа ниже верха списка, px
OFFSET = """id => document.querySelector(`[data-message-id="${id}"]`).getBoundingClientRect().top
  - document.querySelector('#lab-chat-list').getBoundingClientRect().top"""
SHARE = "e => e.scrollTop / (e.scrollHeight - e.clientHeight)"


def until(check, what):
    """Ждать состояния, а не времени: на занятой машине кадр приходит поздно."""
    for _ in range(100):
        if check():
            return
        time.sleep(0.05)
    raise AssertionError(what)


def run(p, theme, width, height):
    mobile = width < 600
    mock = CardMock()
    first = mock.messages[0]
    mock.messages = [{**first, "id": f"m-{i}", "role": "user" if i % 2 == 0 else "assistant", "content": f"Сообщение {i}. " + ("**Текст** ответа по двигателю. " * 12)}
                     for i in range(24)]
    # Служебные реплики и пустой ответ рисок не добавляют
    mock.messages += [{**first, "id": f"s-{i}", "role": "assistant", "content": text}
                      for i, text in enumerate(("Запускаю проверку черновика перед генерацией.", "Читаю файл…", "  "))]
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
        assert count == 12 and rail.evaluate(ACTIVE) == 11, (count, rail.evaluate(ACTIVE))
        card = page.locator("[data-rail-card]")
        expect(card).to_have_count(0)

        step = box["height"] / count
        page.mouse.move(box["x"] + 12, box["y"] + step * 2.5)  # третий ответ: m-5 на вопрос m-4
        expect(card).to_be_visible()
        text = card.inner_text()
        assert "Сообщение 4." in text and "Сообщение 5. Текст ответа" in text and "**" not in text, text
        assert re.search(r"\d{2}:\d{2}", text), text
        page.wait_for_timeout(200)
        page.screenshot(path=str(OUT / f"rail_card_{tag}.png"))
        for index in (0, count - 1):  # крайние карточки не выходят за список
            page.mouse.move(box["x"] + 12, box["y"] + step * (index + 0.5))
            until(lambda: "Сообщение %d." % (index * 2 + 1) in card.inner_text(), index)
            c = card.bounding_box()
            assert area["y"] <= c["y"] and c["y"] + c["height"] <= area["y"] + area["height"], (c, area)
        page.mouse.move(box["x"] + 500, box["y"])
        expect(card).to_have_count(0)

        page.mouse.click(box["x"] + 12, box["y"] + step * 2.5)
        until(lambda: 0 <= page.evaluate(OFFSET, "m-5") < 40 and rail.evaluate(ACTIVE) == 2, "клик ведёт к ответу")
        page.mouse.down()
        page.mouse.move(box["x"] + 12, box["y"] + step * 6.5, steps=6)
        until(lambda: 0 <= page.evaluate(OFFSET, "m-13") < 40 and rail.evaluate(ACTIVE) == 6, "перетаскивание")
        page.mouse.up()
        page.mouse.move(box["x"] + 500, box["y"])
        rail.focus()
        page.keyboard.press("ArrowUp")
        until(lambda: rail.evaluate(ACTIVE) == 5 and "Сообщение 11." in card.inner_text(), "стрелка вверх")
        page.keyboard.press("End")
        until(lambda: chat.evaluate(SHARE) > 0.99 and rail.get_attribute("aria-valuenow") == str(count), "End")
        page.keyboard.press("Home")
        until(lambda: chat.evaluate("e => e.scrollTop") == 0 and rail.evaluate(ACTIVE) == 0, "Home")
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
