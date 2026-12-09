"""T151 P3: ряд «Уточнить | Параметры | Запустить FEM» над полем чата не обрезается на 390 px.

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_chat_actions_390.py [OUT_DIR]

Было: ряд прокручивался по горизонтали (scrollWidth > clientWidth), «Уточнить» обрезался слева.
Стало: кнопки переносятся, каждая целиком внутри ряда и экрана (1440/390, светлая/тёмная).
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_trial_free import BASE, TrialMock, context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/chat_actions_390")
OUT.mkdir(parents=True, exist_ok=True)
NAMES = ("Уточнить", "Параметры", "Запустить FEM")


def run(p, theme, width):
    browser, page, mobile, errors = context(p, theme, width, user={**USER, "plan": "PRO"})
    TrialMock("pro").install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    row = page.get_by_test_id("chat-actions")
    expect(row).to_be_visible(timeout=20000)
    # «Запустить FEM» появляется после загрузки диалога с CAD
    expect(row.get_by_role("button", name="Запустить FEM")).to_be_enabled(timeout=20000)
    for name in NAMES:
        expect(row.get_by_role("button", name=name)).to_be_visible()
    # Фокус на последней кнопке раньше прокручивал ряд и прятал первую
    row.get_by_role("button", name="Запустить FEM").focus()
    sw, cw = row.evaluate("e => [e.scrollWidth, e.clientWidth]")
    assert sw <= cw, f"ряд прокручивается: {sw} > {cw}"
    rb = row.bounding_box()
    for name in NAMES:
        b = row.get_by_role("button", name=name).bounding_box()
        assert b["x"] >= rb["x"] - 0.5 and b["x"] + b["width"] <= rb["x"] + rb["width"] + 0.5, (name, b, rb)
        assert b["x"] >= 0 and b["x"] + b["width"] <= width, (name, b)
    page.evaluate("document.activeElement && document.activeElement.blur()")
    page.wait_for_timeout(600)
    page.screenshot(path=str(OUT / f"T151-P3-chat_actions_{width}_{theme}.png"))
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run(p, theme, width)
    print("ok", OUT)
