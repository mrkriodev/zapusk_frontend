"""T161: на телефоне в шапке Лаборатории нет кнопок Фабрика, Моделплейс и Студия; на десктопе они на месте.

    npm run build && python3 spa.py dist 4199 &
    BASE=http://localhost:4199 python3 e2e/site_lab_mobile_header.py OUT_DIR [before|after]

Чат с готовой моделью (моки site_trial_free.TrialMock, без запросов к модели), тарифы PRO и FREE, 390 и 1440, светлая и тёмная тема.
В режиме after проверяет:
  390  — в шапке нет ссылок /factory, /modelplace, /account/plan и кнопки Студии; Лампочка и язык видны;
         название проекта занимает освободившееся место (шире, чем было с кнопками); Фабрика и Моделплейс есть в боковом меню;
  1440 — три кнопки в шапке видны, как раньше.
Скриншоты: OUT_DIR/<режим>-<тариф>-<ширина>-<тема>.png.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_trial_free as tf  # noqa: E402
from site_mock_api import USER  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/t161")
MODE = sys.argv[2] if len(sys.argv) > 2 else "after"
OUT.mkdir(parents=True, exist_ok=True)
tf.OUT = OUT

STUDIO = "Открыть в студии — скоро"
# Замер до правки на 390: название 74 px (PRO) и 34 px (FREE) — кнопки забирали место
GAP = """(t) => { let n = t.nextElementSibling; while (n && !n.getClientRects().length) n = n.nextElementSibling;
  return n ? n.getBoundingClientRect().left - t.getBoundingClientRect().right : null; }"""


def header_links(header):
    return header.locator("a[href^='/factory'], a[href='/modelplace'], a[data-plan-locked], [aria-label='%s']" % STUDIO)


def run(p, plan, theme, width):
    browser, page, mobile, errors = tf.context(p, theme, width, user={**USER, "plan": plan})
    tf.TrialMock(plan.lower()).install(page)
    page.goto(tf.BASE + "/lab?conversation=c-chamber")
    header = page.locator("header").first
    # Кнопки рисуются только в чате с готовой моделью: ждём ленту и шапку с названием проекта
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    title = header.locator("[data-header-title]")
    expect(title).not_to_have_text("Лаборатория", timeout=15000)
    page.wait_for_timeout(800)
    tag = f"{plan.lower()}-{width}-{theme}"
    tf.shot(page, f"{MODE}-{tag}.png")
    links = header_links(header)
    visible = [links.nth(i).is_visible() for i in range(links.count())]
    tw = title.bounding_box()["width"]
    print(MODE, tag, "кнопок в DOM", len(visible), "видно", sum(visible), "ширина названия", round(tw))
    if MODE == "after":
        if mobile:
            assert sum(visible) == 0, ("на телефоне кнопки видны", visible)
            # Название тянется до ближайшей кнопки (Колокольчик): между ними только gap шапки
            gap = title.evaluate(GAP)
            assert tw > 120 and gap is not None and gap <= 16, ("название не получило место", tw, gap)
            expect(header.get_by_role("button", name="Идеи и предложения")).to_be_visible()
            expect(header.get_by_role("button", name="Язык интерфейса", exact=False)).to_be_visible()
            tf.no_overflow(page)
            # Функции кнопок на телефоне — пункты бокового меню
            page.get_by_role("button", name="Открыть панель").click()
            menu = page.locator("aside:visible")
            expect(menu.locator("a[href='/factory']").first).to_be_visible()
            expect(menu.locator("a[href='/modelplace']").first).to_be_visible()
            page.keyboard.press("Escape")
        else:
            assert len(visible) == 3 and all(visible), ("на десктопе нужны три кнопки", visible)
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (390, 1440):
                for plan in ("PRO", "FREE"):
                    run(p, plan, theme, width)
    print("OK site_lab_mobile_header", MODE)
