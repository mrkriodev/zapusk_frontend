"""Шапка Лаборатории без кнопок модели (Игорь, 15.12: «убери кнопки при нахождении пользователя в Лаборатории»).
Раньше (T161) кнопки «Изготовить деталь», «Опубликовать в Моделплейсе» и «Открыть в студии (скоро)» были в шапке
чата с готовой моделью на компьютере; теперь их нет на всех ширинах и тарифах. Фабрика и публикация — из «Моих объектов».

    npm run build && python3 spa.py dist 4199 &
    BASE=http://localhost:4199 python3 e2e/site_lab_mobile_header.py OUT_DIR [before|after]

Чат с готовой моделью (моки site_trial_free.TrialMock, без запросов к модели), тарифы PRO и FREE, 1440, 1024 и 390,
светлая и тёмная тема. Гость объект в Лаборатории не открывает (T180) — шапки с моделью у него нет.
В режиме after проверяет:
  — в шапке нет ссылок /factory, /modelplace, ссылок на тариф (data-plan-locked) и кнопки Студии, ни в DOM, ни на экране;
  — название объекта занимает освободившееся место: до ближайшей видимой кнопки справа — только gap шапки;
  — шапка не «прыгает»: высота шапки и положение названия те же через 1,5 с после загрузки, горизонтальной прокрутки нет;
  — Лампочка и язык видны; на телефоне Фабрика и Моделплейс — в боковом меню.
Режим before только снимает скриншоты и печатает замеры (для сравнения до/после).
Скриншоты: OUT_DIR/<режим>-<тариф>-<ширина>-<тема>.png.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_trial_free as tf  # noqa: E402
from site_mock_api import USER  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/lab_header")
MODE = sys.argv[2] if len(sys.argv) > 2 else "after"
OUT.mkdir(parents=True, exist_ok=True)
tf.OUT = OUT

STUDIO = "Открыть в студии — скоро"
GAP = """(t) => { let n = t.nextElementSibling; while (n && !n.getClientRects().length) n = n.nextElementSibling;
  return n ? n.getBoundingClientRect().left - t.getBoundingClientRect().right : null; }"""
BOX = """(t) => { const r = t.getBoundingClientRect(), h = t.closest('header').getBoundingClientRect();
  return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(h.height)]; }"""


def header_links(header):
    return header.locator("a[href^='/factory'], a[href='/modelplace'], a[data-plan-locked], [aria-label='%s']" % STUDIO)


def run(p, plan, theme, width):
    browser, page, mobile, errors = tf.context(p, theme, width, user={**USER, "plan": plan})
    tf.TrialMock(plan.lower()).install(page)
    page.goto(tf.BASE + "/lab?conversation=c-chamber")
    header = page.locator("header").first
    # Шапка чата с готовой моделью: ждём ленту и название объекта
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    title = header.locator("[data-header-title]")
    expect(title).not_to_have_text("Лаборатория", timeout=15000)
    first = title.evaluate(BOX)
    page.wait_for_timeout(1500)
    last = title.evaluate(BOX)
    tag = f"{plan.lower()}-{width}-{theme}"
    tf.shot(page, f"{MODE}-{tag}.png")
    links = header_links(header)
    visible = [links.nth(i).is_visible() for i in range(links.count())]
    tw = title.bounding_box()["width"]
    gap = title.evaluate(GAP)
    print(MODE, tag, "кнопок в DOM", len(visible), "видно", sum(visible), "ширина названия", round(tw), "до кнопки справа", gap)
    if MODE == "after":
        assert len(visible) == 0, ("в шапке остались кнопки модели", visible)
        for name in ("Изготовить деталь", "Опубликовать в Моделплейсе", "Открыть в студии"):
            expect(header.get_by_text(name, exact=False)).to_have_count(0)
        # Название тянется до ближайшей кнопки справа: между ними только gap шапки
        assert tw > 120 and gap is not None and gap <= 16, ("название не получило место", tw, gap)
        # не «прыгает»: ни высота шапки, ни положение и ширина названия не меняются после загрузки
        assert all(abs(a - b) <= 1 for a, b in zip(first, last)), ("шапка сдвинулась", first, last)
        expect(header.get_by_role("button", name="Идеи и предложения")).to_be_visible()
        expect(header.get_by_role("button", name="Язык интерфейса", exact=False)).to_be_visible()
        tf.no_overflow(page)
        if mobile:
            # Фабрика и Моделплейс на телефоне — пункты бокового меню
            page.get_by_role("button", name="Открыть панель").click()
            menu = page.locator("aside:visible")
            expect(menu.locator("a[href='/factory']").first).to_be_visible()
            expect(menu.locator("a[href='/modelplace']").first).to_be_visible()
            page.keyboard.press("Escape")
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        for width in (1440, 1024, 390):
            for plan in ("PRO", "FREE"):
                run(p, plan, "light", width)
        for width in (1440, 1024, 390):
            run(p, "PRO", "dark", width)
    print("OK site_lab_mobile_header", MODE)
