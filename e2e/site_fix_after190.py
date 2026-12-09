"""Мелочи после smoke prod #190.

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    SITE_E2E_URL_USER_FILES=http://localhost:4174 BASE=http://localhost:4174 python3 e2e/site_fix_after190.py [OUT_DIR]

Сценарии (1440 светлая, 390 тёмная):
  CSV   — в «Как я понял» для CSV нет служебной строки чтения «encoding=utf-8; delimiter=,; decimal=.» (csv_dialect),
          настоящее предупреждение (cols_limit) остаётся;
  retry — «Повторить» под ответом без Ядра знаний: в ленте нет пузыря пользователя «Повторить», вместо него —
          служебная отметка на языке сайта (ru, en); после перезагрузки (история с сервера) — так же. На сервер
          по-прежнему уходит текст «Повторить».

FIX190_BEFORE=1 — только снимки экрана (для сравнения «до»), без проверок исправления.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/fix_after190")
sys.argv = sys.argv[:1] + [str(OUT / "_progress")]  # site_chat_progress создаёт свой OUT из argv
import site_chat_attach as attach  # noqa: E402
from site_chat_progress import QUESTION, ProgressMock, send  # noqa: E402
from site_confirm_card import ARGS, BASE  # noqa: E402
from site_mock_api import USER  # noqa: E402

BEFORE = os.environ.get("FIX190_BEFORE") == "1"
CSV = "T03.csv"
DIALECT = "encoding=utf-8; delimiter=,; decimal=."
COLS = "В 2 строках CSV больше 200 столбцов: прочитаны первые 200, остальные отброшены."
NOTE = {"ru": "Повторный запрос в Ядро знаний", "en": "Knowledge Core request repeated"}
PLACEHOLDER = {"ru": "Опишите нужную вам деталь", "en": "Describe the part you need"}

csv_doc = attach.doc("f-t03", "table", [attach.param(0, "thrust_N", "Тяга", 5000, "Н", 5000, {"sheet": None, "cell": "B2"}, 0.97)])
csv_doc["status"] = "partial"
csv_doc["errors"] = [{"code": "csv_dialect", "message": DIALECT}, {"code": "cols_limit", "message": COLS}]
attach.DOCS[CSV] = csv_doc
attach.EXT_KIND[CSV] = "table"
attach.SCHEDULE[CSV] = [("reading", 50, False), ("ready", 100, False)]


def shot(page, name):
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"{name}.png"))


def run_csv(p, theme, width):
    mock = attach.AttachMock()
    browser, ctx = attach.context(p, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(attach.BASE + "/lab?conversation=c-chamber")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    attach.pick(page, [CSV])
    card = page.locator("[data-understood]").filter(has_text=CSV)
    expect(card).to_be_visible(timeout=30000)
    card.scroll_into_view_if_needed()
    shot(page, f"{'before' if BEFORE else 'after'}_csv_{width}_{theme}")
    if not BEFORE:
        expect(card).not_to_contain_text("encoding=")
        expect(card).not_to_contain_text("delimiter=")
        expect(card).to_contain_text(COLS)  # настоящее предупреждение остаётся
        if width < 600:
            attach.no_overflow(page)
    assert not errors, errors
    browser.close()


def page_for(p, mock, theme, width, lang):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    expect(page.locator("[data-confirm-card]")).to_be_visible(timeout=15000)
    return browser, page, errors


def check_note(page, lang):
    note = page.locator("[data-service-note='knowledge-retry']")
    expect(note).to_have_count(1)
    expect(note).to_have_text(NOTE[lang])
    # Пузыря пользователя «Повторить» в ленте нет (кнопка под ответом — не пузырь, после повтора её нет)
    expect(page.locator("li").filter(has_text=re.compile(r"^\s*Повторить\s*$"))).to_have_count(0)


def run_retry(p, theme, width, lang):
    mock = ProgressMock("knowledge")
    browser, page, errors = page_for(p, mock, theme, width, lang)
    if lang == "ru":
        send(page, QUESTION)
    else:
        box = page.get_by_placeholder(PLACEHOLDER[lang])
        box.fill(QUESTION)
        box.press("Enter")
    page.wait_for_timeout(500)
    mock.release_unavailable()
    retry = page.get_by_test_id("knowledge-retry")
    expect(retry).to_be_visible(timeout=10000)
    retry.click()
    expect(page.get_by_text("отношение площади среза к площади горла [1]", exact=False).last).to_be_visible(timeout=10000)
    assert [c.get("text") for c in mock.chats] == [QUESTION, "Повторить"], mock.chats  # протокол не меняется
    last = page.get_by_text("отношение площади среза к площади горла [1]", exact=False).last
    last.scroll_into_view_if_needed()
    tag = f"{width}_{theme}_{lang}"
    shot(page, f"{'before' if BEFORE else 'after'}_retry_{tag}")
    if not BEFORE:
        check_note(page, lang)
        # История с сервера: сообщение пользователя «Повторить» — та же служебная отметка
        page.reload()
        expect(page.locator("[data-confirm-card]")).to_be_visible(timeout=15000)
        expect(page.get_by_text("отношение площади среза к площади горла [1]", exact=False).last).to_be_visible(timeout=10000)
        check_note(page, lang)
        shot(page, f"after_retry_reload_{tag}")
        if width < 600:
            overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            assert overflow <= 1, overflow
    assert not errors, errors
    browser.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        for theme, width in (("light", 1440), ("dark", 390)):
            run_csv(p, theme, width)
            for lang in ("ru", "en"):
                run_retry(p, theme, width, lang)
            print(f"ok {width} {theme}")
    print("site_fix_after190: ok" + (" (before: только снимки)" if BEFORE else ""))


if __name__ == "__main__":
    main()
