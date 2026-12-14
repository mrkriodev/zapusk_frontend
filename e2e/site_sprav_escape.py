"""T221: markdown-экранирование в Справочнике (\\*, \\_, \\#…) показывается самим символом, без «\\».

    BASE=http://localhost:4173 python3 -u e2e/site_sprav_escape.py [OUT_DIR]

Все статьи из src/spravochnik/content*/ на ru/en/zh (где есть перевод): в видимом тексте <main> вне формул KaTeX и `кода`
нет «\\»; в JSON-LD (FAQPage, Article) тоже. stal-09g2s: примечание под таблицей химсостава начинается с «* ≤ 0,010 %»,
формулы не сломаны (нет .katex-error). Скриншот примечания: ru 1440 светлая, en 390 тёмная, zh 1440 тёмная.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/sprav_escape")
OUT.mkdir(parents=True, exist_ok=True)
ROOT = Path(__file__).resolve().parent.parent / "src/spravochnik"
STL = Path(__file__).parent / "fixtures" / "test_chamber.stl"
NOTE = {"ru": "* ≤ 0,010 %", "en": "* ≤ 0.010 %", "zh": "* 经炉外"}
LANG_DIR = {"ru": "content", "en": "content-en", "zh": "content-zh"}

# Текст <main> без формул и кода: в них «\» допустим
VISIBLE = """() => {
  const main = document.querySelector('main').cloneNode(true);
  main.querySelectorAll('.katex, .katex-display, .sp-math-display, code, pre, script, style').forEach((n) => n.remove());
  return main.innerText;
}"""


def articles():
    for lang, folder in LANG_DIR.items():
        for md in sorted((ROOT / folder).glob("*/*.md")):
            yield lang, f"/spravochnik/{md.parent.name}/{md.stem}"


def open_ctx(browser, lang, theme, width):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock(str(STL)).install(page)
    return ctx, page, errors


def check(page, lang, path):
    page.goto(f"{BASE}{path}?lang={lang}")
    expect(page.get_by_role("heading", level=1)).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("sprav-loading")).to_have_count(0, timeout=15000)
    assert page.locator(".katex-error").count() == 0, path
    text = page.evaluate(VISIBLE)
    bad = re.findall(r".{0,30}\\.{0,30}", text)
    assert not bad, (lang, path, bad)
    for raw in page.locator('script[type="application/ld+json"]').all_text_contents():
        for found in re.findall(r"\\\\[*_#`{}+.!|<>~-]", raw):  # «\\*» в JSON — экранирование markdown в тексте
            raise AssertionError((lang, path, "ld+json", found))
    return text


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
        ctx, page, errors = open_ctx(browser, "ru", "light", 1440)
        n = 0
        for lang, path in articles():
            text = check(page, lang, path)
            if path.endswith("stal-09g2s"):
                assert NOTE[lang] in text, (lang, text[:2000])
            n += 1
        assert not errors, errors
        ctx.close()
        print("OK: статей проверено", n, flush=True)
        for lang, theme, width in (("ru", "light", 1440), ("en", "dark", 390), ("zh", "dark", 1440)):
            ctx, page, errors = open_ctx(browser, lang, theme, width)
            check(page, lang, "/spravochnik/materialy/stal-09g2s")
            note = page.locator("main p").filter(has_text=NOTE[lang]).first
            expect(note).to_be_visible()
            table = page.locator("main table").first
            table.scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            box_t, box_n = table.bounding_box(), note.bounding_box()
            sy = page.evaluate("window.scrollY")
            clip = {"x": 0, "y": max(box_t["y"] + sy - 10, 0), "width": page.viewport_size["width"], "height": box_n["y"] + box_n["height"] - box_t["y"] + 20}
            page.screenshot(path=str(OUT / f"t221-stal-09g2s-{lang}-{width}-{theme}.png"), clip=clip, full_page=True)
            assert not errors, errors
            ctx.close()
            print("saved", lang, width, theme, flush=True)
        browser.close()
    print("ALL OK")


if __name__ == "__main__":
    main()
