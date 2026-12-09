"""«Опишите деталь» на лендинге: без полосы прокрутки в пустом и коротком поле (09.12, Игорь, Яндекс Браузер ≈1420 px).

    BASE=http://localhost:4173 python3 e2e/site_landing_prompt_scrollbar.py [OUT_DIR]

Дефект: прозрачный placeholder textarea — полная подсказка; при узкой форме он переносится на 2–3 строки, поле
переполнялось и при классических полосах прокрутки (Windows, Яндекс Браузер) у кнопки была серая полоса.
Chromium здесь — с классическими полосами (--disable-features=OverlayScrollbar). 1024/1420/1440/390, обе темы, гость и вошедший:
  1. Пустое поле и короткий текст: overflow-y hidden, scrollbar-width none, ширина полосы 0, resize none;
     подсказка не обрезана (копия целиком помещается, без многоточия посреди слова).
  2. Длинный текст: поле растёт до ~7 строк (188 px), дальше прокрутка внутри (overflow-y auto, scrollHeight > clientHeight).
  3. Текст стёрт — снова без прокрутки.
Скриншоты: OUT_DIR/scroll-<state>-<width>-<theme>.png
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_auth_guard import ARGS, GuardMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/landing-prompt-scrollbar")
OUT.mkdir(parents=True, exist_ok=True)
SHORT = "Кронштейн из Д16Т"
LONG = "Кронштейн из Д16Т под нагрузку 2 кН, габарит 120 × 60 мм. " * 12
MAX_H = 7 * 24 + 20

failures: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        failures.append(msg)


STATE = """() => { const f = document.querySelector('[data-testid=landing-prompt]'); const cs = getComputedStyle(f);
  const c = document.querySelector('[data-testid=landing-prompt-hint]');
  return { sh: f.scrollHeight, ch: f.clientHeight, sbw: f.offsetWidth - f.clientWidth, oy: cs.overflowY, sw: cs.scrollbarWidth,
           resize: cs.resize, scroll: f.hasAttribute('data-scroll'), csh: c.scrollHeight, cch: c.clientHeight,
           hint: c.textContent.trim(), to: getComputedStyle(c).textOverflow }; }"""


def shot(page, name):
    box = page.get_by_test_id("landing-prompt-form").bounding_box()
    w = page.viewport_size["width"]
    page.screenshot(path=str(OUT / f"{name}.png"), clip={"x": max(0, box["x"] - 12), "y": max(0, box["y"] - 12),
                                                         "width": min(box["width"] + 24, w), "height": box["height"] + 24})


def calm(page, tag, s):
    check(s["oy"] == "hidden" and s["sw"] == "none" and not s["scroll"], f"{tag}: прокрутки нет ({s['oy']}, {s['sw']})")
    check(s["sbw"] == 0, f"{tag}: полоса прокрутки не занимает места ({s['sbw']} px)")
    check(s["resize"] == "none", f"{tag}: без ручки resize")


def run(browser, width, theme, authed):
    tag = f"{width} {theme} {'вошёл' if authed else 'гость'}"
    ctx = browser.new_context(viewport={"width": width, "height": 844 if width < 600 else 900}, locale="ru-RU", base_url=BASE,
                              device_scale_factor=1)
    init = {"zapusk.lang": "ru", "zapusk.theme": theme, "zapusk.cookieConsent": "necessary"}
    if authed:
        init["zapusk.authToken"] = "site-token"
        init["zapusk.authUser"] = json.dumps(GuardMock().user, ensure_ascii=False)
    ctx.add_init_script(f"for (const [k, v] of Object.entries({json.dumps(init)})) localStorage.setItem(k, v);")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(re.compile(r"^https://zapusk\.io/api/.*"), GuardMock().handle)
    page.goto("/")
    field = page.get_by_test_id("landing-prompt")
    expect(field).to_be_visible(timeout=20000)
    page.evaluate("() => document.fonts.ready")
    page.wait_for_timeout(300)

    s = page.evaluate(STATE)
    calm(page, f"{tag} пустое", s)
    check(s["csh"] <= s["cch"] + 1 and s["to"] != "ellipsis", f"{tag}: подсказка целиком, без обрезки ({s['hint']!r})")
    check(s["hint"].endswith(("Д16Т", "Д16Т»", ".")) or len(s["hint"]) > 20, f"{tag}: подсказка заканчивается словом ({s['hint']!r})")
    if authed:
        shot(page, f"scroll-empty-{width}-{theme}")

    field.fill(SHORT)
    page.wait_for_timeout(150)
    calm(page, f"{tag} короткий текст", page.evaluate(STATE))

    field.fill(LONG)
    page.wait_for_timeout(200)
    s = page.evaluate(STATE)
    check(abs(s["ch"] - MAX_H) <= 2, f"{tag}: длинный текст — поле выросло до ~7 строк ({s['ch']} px)")
    check(s["scroll"] and s["oy"] == "auto" and s["sh"] > s["ch"], f"{tag}: длинный текст — прокрутка внутри ({s['oy']}, {s['sh']}/{s['ch']})")
    if authed:
        shot(page, f"scroll-long-{width}-{theme}")

    field.fill("")
    page.wait_for_timeout(150)
    calm(page, f"{tag} стёрто", page.evaluate(STATE))
    check(not errors, f"{tag}: без ошибок JS ({errors[:1]})")
    ctx.close()


with sync_playwright() as p:
    # Playwright по умолчанию скрывает полосы (--hide-scrollbars) — возвращаем их, иначе дефект не виден
    browser = p.chromium.launch(args=ARGS + ["--disable-features=OverlayScrollbar"], ignore_default_args=["--hide-scrollbars"])
    for theme in ("light", "dark"):
        for width in (1024, 1420, 1440, 390):
            for authed in (True, False):
                run(browser, width, theme, authed)
    browser.close()

print(f"\n{len(failures)} failures" if failures else "\nALL OK")
sys.exit(1 if failures else 0)
