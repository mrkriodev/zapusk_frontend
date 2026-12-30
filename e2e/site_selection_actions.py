"""Действия над выделенным текстом ответа (SelectionActions): Лаборатория и Ядро знаний, на мок-API без LLM.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_selection_actions.py [OUT_DIR]

Выделение мышью в ответе показывает «Цитировать в вопросе», «Спросить Ядро знаний», «Проверить источники»; панель не
выходит за окно; снятие выделения, прокрутка и Escape её прячут; в сообщении пользователя её нет.
Цитата встаёт в поле ввода и сама не отправляется; вопрос в ядро открывается новой вкладкой, а на странице ядра задаётся там же.
"""
import json
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_lab_scroll_rail import ARGS, BASE, CardMock  # noqa: E402
from site_mock_api import USER  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/selection_actions")
OUT.mkdir(parents=True, exist_ok=True)
RECT = """([text, word]) => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.data.includes(text)) continue;
    n.parentElement.scrollIntoView({ block: 'center' }); const i = n.data.indexOf(word), r = document.createRange();
    r.setStart(n, i); r.setEnd(n, i + word.length); const b = r.getBoundingClientRect(); return [b.left, b.right, b.top + b.height / 2]; } }"""


def drag(page, text, word):
    # Нажатие на уже выделенный текст начинает перетаскивание, а не новое выделение
    page.evaluate("getSelection().removeAllRanges()")
    page.evaluate(RECT, [text, word])
    page.wait_for_timeout(300)
    left, right, y = page.evaluate(RECT, [text, word])
    page.mouse.move(left + 1, y)
    page.mouse.down()
    page.mouse.move(right - 1, y, steps=8)
    page.mouse.up()


def run(p, theme, width):
    mock = CardMock()
    first = mock.messages[0]
    mock.messages = [
        {**first, "id": "u-1", "role": "user", "content": "Почему сталь держит нагрев?"},
        {**first, "id": "a-1", "role": "assistant", "content": "Предел текучести падает с температурой, поэтому стенку охлаждают."},
    ] + [{**first, "id": f"x-{i}", "role": "assistant" if i % 2 else "user", "content": f"Реплика {i}. " + "Текст. " * 60} for i in range(8)]
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 860}, locale="ru-RU")
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));"
                        "window.open = (url) => { window.__opened = url; return null; };" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    asked = []

    def rag(route):
        if route.request.method == "OPTIONS":
            return route.fallback()
        asked.append(json.loads(route.request.post_data)["query"])
        return route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"},
                             body=json.dumps({"answer": "Модуль упругости стали около 200 ГПа [1].", "knowledge_status": "answered", "sources": []}))
    page.route("**/rag/**", rag)

    page.goto(BASE + "/lab?conversation=c-chamber")
    bar = page.locator("[data-selection-actions]")
    field = page.locator("#lab-chat-input")
    expect(page.get_by_text("Предел текучести")).to_be_attached(timeout=15000)
    page.wait_for_timeout(400)
    expect(bar).to_have_count(0)

    drag(page, "Предел текучести", "Предел текучести")
    expect(bar.get_by_role("button")).to_have_text(["Цитировать в вопросе", "Спросить Ядро знаний", "Проверить источники"])
    box = bar.bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= width and box["y"] >= 0, box
    if width > 1000:  # не заходит на левое меню
        assert box["x"] >= page.locator("#lab-chat-list").bounding_box()["x"], box
    page.screenshot(path=str(OUT / f"lab_{width}_{theme}.png"))
    page.keyboard.press("Escape")
    expect(bar).to_have_count(0)

    drag(page, "Предел текучести", "Предел текучести")
    bar.get_by_role("button", name="Проверить источники").click()
    expect(bar).to_have_count(0)
    url = urlparse(page.evaluate("window.__opened"))
    assert url.path == "/knowledge" and "«Предел текучести»" in parse_qs(url.query)["ask"][0], url

    drag(page, "Предел текучести", "Предел текучести")
    bar.get_by_role("button", name="Цитировать в вопросе").click()
    expect(field).to_have_value("«Предел текучести» — ")
    expect(field).to_be_focused()
    page.keyboard.type("почему?")
    expect(field).to_have_value("«Предел текучести» — почему?")

    drag(page, "Предел текучести", "Предел текучести")
    expect(bar).to_be_visible()
    page.locator("#lab-chat-list").evaluate("e => e.scrollBy(0, 60)")
    expect(bar).to_have_count(0)
    drag(page, "Почему сталь", "Почему сталь")  # сообщение пользователя
    page.wait_for_timeout(200)
    expect(bar).to_have_count(0)

    # Ядро знаний: вопрос задаётся в этом же чате
    page.goto(BASE + "/knowledge?ask=" + "Модуль упругости")
    expect(page.get_by_text("около 200 ГПа")).to_be_visible(timeout=15000)
    page.wait_for_timeout(800)
    drag(page, "около 200 ГПа", "около 200 ГПа")
    expect(bar).to_be_visible()
    page.screenshot(path=str(OUT / f"knowledge_{width}_{theme}.png"))
    bar.get_by_role("button", name="Цитировать в вопросе").click()
    expect(page.get_by_label("Поиск по ядру знаний")).to_have_value("«около 200 ГПа» — ")
    drag(page, "около 200 ГПа", "около 200 ГПа")
    bar.get_by_role("button", name="Спросить Ядро знаний").click()
    page.wait_for_timeout(500)
    assert asked == ["Модуль упругости", "Объясни подробнее: «около 200 ГПа»"], asked
    assert not errors, errors
    browser.close()
    print("ok", width, theme)


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run(p, theme, width)
    print("OK")
