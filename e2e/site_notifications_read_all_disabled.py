"""«Прочитать все» без непрочитанных: на странице «Уведомления» выглядит так же, как в панели Колокольчика (серая, не синяя).

    npm run build && python3 spa.py dist 4199 &
    SITE_E2E_URL=http://localhost:4199 python3 e2e/site_notifications_read_all_disabled.py OUT_DIR [before|after]

Все уведомления прочитаны (моки site_notifications_bell.BellMock). 1440 светлая и 390 тёмная:
кнопка на странице неактивна; в режиме after — её цвет текста и прозрачность совпадают с неактивной кнопкой в панели.
Скриншоты: OUT_DIR/<режим>-read-all-<ширина>-<тема>.png.
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_notifications_bell as nb  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
MODE = sys.argv[2] if len(sys.argv) > 2 else "after"
OUT.mkdir(parents=True, exist_ok=True)
STYLE = "(e) => { const s = getComputedStyle(e); return { color: s.color, opacity: s.opacity }; }"


def run(p, width, dark):
    browser = p.chromium.launch()
    ctx = nb.new_context(browser, dark=dark, width=width, height=844 if width < 600 else 900)
    mock = nb.BellMock(light=True)
    for n in mock.notifications:
        n["read_at"] = n["read_at"] or n["created_at"]
    errors = []
    page = nb.new_page(ctx, mock, errors)
    page.goto(nb.BASE + "/account/notifications")
    btn = page.get_by_test_id("notif-page-read-all")
    expect(btn).to_be_disabled(timeout=15000)
    page.mouse.move(1, 1)
    page.wait_for_timeout(500)
    tag = f"{width}-{'dark' if dark else 'light'}"
    page.screenshot(path=str(OUT / f"{MODE}-read-all-{tag}.png"))
    own = btn.evaluate(STYLE)
    page.get_by_test_id("notif-bell").click()
    panel_btn = page.get_by_test_id("notif-read-all")
    expect(panel_btn).to_be_disabled()
    ref = panel_btn.evaluate(STYLE)
    print(MODE, tag, "страница", own, "панель", ref)
    if MODE == "after":
        assert own == ref, (own, ref)
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        run(p, 1440, False)
        run(p, 390, True)
    print("OK site_notifications_read_all_disabled", MODE)
