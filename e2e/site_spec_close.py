"""T169: «Спецификацию» в Лаборатории можно закрыть крестиком в правом верхнем углу.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_spec_close.py [OUT_DIR]

Сценарии (моки site_trial_free):
  1440 светлая — крестик «Закрыть» виден; начатая правка параметра; клик по крестику прячет панель,
                 в шапке появляется «Спецификация» (фокус на ней); по ней панель возвращается,
                 и правка с введённым значением на месте. Esc в правке отменяет только правку,
                 Esc на панели закрывает её;
  1440 тёмная  — крестик виден, переполнения нет;
  390 тёмная   — крестик на вкладке «Спецификация», зона касания ≥ 40 px; закрытие → вкладка «Диалог»,
                 вкладка «Спецификация» открывает панель снова;
  en / zh      — aria-label «Close» / «关闭».
Скриншоты: spec-close-1-open-1440-light.png, spec-close-2-closed-1440-light.png,
           spec-close-3-open-390-dark.png (+ spec-close-1440-dark.png, spec-close-4-closed-390-dark.png).
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_trial_free as tf  # noqa: E402
from site_trial_free import BASE, TrialMock, context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/spec_close")
OUT.mkdir(parents=True, exist_ok=True)
CLOSE = {"ru": "Закрыть", "en": "Close", "zh": "关闭"}
SPEC = {"ru": "Спецификация", "en": "Specification", "zh": "规格"}


def reopen_btn(page, lang="ru"):
    return page.get_by_role("button", name=SPEC[lang], exact=True)


def shot(page, name):
    page.mouse.move(1, 1)
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / name))


def no_overflow(page):
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1], w


def open_lab(p, theme, width, lang="ru"):
    browser, page, mobile, errors = context(p, theme, width, user={**tf.USER, "plan": "PRO"}, lang=lang)
    TrialMock("pro").install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    if mobile:
        page.get_by_role("tab", name=SPEC[lang]).tap()
    spec = page.get_by_role("complementary", name=SPEC[lang])
    expect(spec.locator("li").first).to_be_visible(timeout=15000)
    return browser, page, spec, mobile, errors


def desktop_light(p):
    browser, page, spec, _, errors = open_lab(p, "light", 1440)
    close = spec.get_by_role("button", name="Закрыть")
    expect(close).to_be_visible()
    # Крестик — в правом верхнем углу панели
    sb, cb = spec.bounding_box(), close.bounding_box()
    assert cb["x"] + cb["width"] >= sb["x"] + sb["width"] - 16 and cb["y"] <= sb["y"] + 16, (sb, cb)
    expect(reopen_btn(page)).to_have_count(0)
    no_overflow(page)
    shot(page, "spec-close-1-open-1440-light.png")

    # Начатая правка: значение введено, но не отправлено
    first = spec.locator("li").first
    first.get_by_role("button", name="Изменить", exact=False).click()
    editor = first.locator("input, select").first
    expect(editor).to_be_visible()
    is_input = editor.evaluate("e => e.tagName") == "INPUT"
    if is_input:
        editor.fill("123")

    close.click()
    expect(spec).to_be_hidden()
    reopen = reopen_btn(page)
    expect(reopen).to_be_visible()
    expect(reopen).to_have_text("Спецификация")
    expect(reopen).to_be_focused()
    no_overflow(page)
    shot(page, "spec-close-2-closed-1440-light.png")

    reopen.click()
    expect(spec).to_be_visible()
    expect(reopen_btn(page)).to_have_count(0)
    editor = first.locator("input, select").first
    expect(editor).to_be_visible()
    if is_input:
        expect(editor).to_have_value("123")

    # Esc в правке отменяет только правку
    editor.focus()
    page.keyboard.press("Escape")
    expect(first.locator("input, select")).to_have_count(0)
    expect(spec).to_be_visible()
    # Esc на панели закрывает её
    spec.get_by_role("button", name="Закрыть").focus()
    page.keyboard.press("Escape")
    expect(spec).to_be_hidden()
    expect(reopen_btn(page)).to_be_focused()
    assert not errors, errors
    browser.close()
    print("ok 1440 light", flush=True)


def desktop_dark(p):
    browser, page, spec, _, errors = open_lab(p, "dark", 1440)
    expect(spec.get_by_role("button", name="Закрыть")).to_be_visible()
    no_overflow(page)
    shot(page, "spec-close-1440-dark.png")
    assert not errors, errors
    browser.close()
    print("ok 1440 dark", flush=True)


def phone_dark(p):
    browser, page, spec, _, errors = open_lab(p, "dark", 390)
    close = spec.get_by_role("button", name="Закрыть")
    expect(close).to_be_visible()
    box = close.bounding_box()
    assert box["width"] >= 40 and box["height"] >= 40, box
    sb = spec.bounding_box()
    assert box["x"] + box["width"] <= sb["x"] + sb["width"] + 0.5 and box["x"] + box["width"] >= sb["x"] + sb["width"] - 16, (sb, box)
    no_overflow(page)
    shot(page, "spec-close-3-open-390-dark.png")
    close.tap()
    expect(spec).to_be_hidden()
    expect(page.get_by_role("tab", name="Диалог")).to_have_attribute("aria-selected", "true")
    expect(page.get_by_role("tab", name="Спецификация")).to_be_focused()
    expect(reopen_btn(page)).to_be_hidden()
    shot(page, "spec-close-4-closed-390-dark.png")
    page.get_by_role("tab", name="Спецификация").tap()
    expect(spec).to_be_visible()
    assert not errors, errors
    browser.close()
    print("ok 390 dark", flush=True)


def lang_labels(p, lang, width):
    browser, page, spec, _, errors = open_lab(p, "light", width, lang)
    expect(spec.get_by_role("button", name=CLOSE[lang], exact=True)).to_be_visible()
    spec.get_by_role("button", name=CLOSE[lang], exact=True).click()
    expect(spec).to_be_hidden()
    if width >= 1024:
        expect(reopen_btn(page, lang)).to_be_visible()
    no_overflow(page)
    assert not errors, errors
    browser.close()
    print("ok", lang, width, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        desktop_light(p)
        desktop_dark(p)
        phone_dark(p)
        lang_labels(p, "en", 1440)
        lang_labels(p, "zh", 390)
    print("OK")
