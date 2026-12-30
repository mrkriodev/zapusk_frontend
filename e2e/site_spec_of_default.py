"""T151-9: O/F по умолчанию пары в «Спецификации» — статус «предложено системой», а не «не задано».

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_spec_of_default.py [OUT_DIR]

Контракт — zapusk #111: если OF_ratio не задан, а пара известна, draft.summary содержит пункт
{key: "OF_ratio", value: 2.4, origin: "default"}; в params O/F нет.
Сценарии (ru; 1440 светлая и тёмная, 390 тёмная):
  default  — строка «соотношение компонентов»: 2.4, «предложено системой», без подсветки «требует внимания»;
  explicit — O/F задан в params (origin null) и подтверждён → «подтверждено»;
  none     — пункта в summary нет → «необязательно» (GEN-03: пустое необязательное поле — не «не задано»).
"""
import copy
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_trial_free as tf  # noqa: E402
from site_trial_free import BASE, TrialMock, context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/spec_of_default")
OUT.mkdir(parents=True, exist_ok=True)
BASE_DRAFT = copy.deepcopy(tf.DRAFT)
LABEL = "соотношение компонентов"


def set_draft(mode):
    draft = copy.deepcopy(BASE_DRAFT)
    if mode == "default":
        draft["summary"].append({"key": "OF_ratio", "label": "O/F", "value": 2.4, "unit": None, "origin": "default"})
    elif mode == "explicit":
        draft["params"]["engine_conditions"]["OF_ratio"] = 2.6
        draft["confirmed_fields"].append("OF_ratio")
        draft["summary"].append({"key": "OF_ratio", "label": "O/F", "value": 2.6, "unit": None, "origin": None})
    tf.DRAFT.clear()
    tf.DRAFT.update(draft)


def of_row(p, mode, theme, width):
    set_draft(mode)
    browser, page, mobile, errors = context(p, theme, width, user={**tf.USER, "plan": "PRO"})
    TrialMock("pro").install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    if mobile:
        page.get_by_role("tab", name="Спецификация").tap()
    spec = page.get_by_role("complementary", name="Спецификация")
    row = spec.locator("li").filter(has_text=LABEL)
    expect(row).to_have_count(1, timeout=15000)
    row.scroll_into_view_if_needed()
    return browser, page, row, errors


def run_default(p, theme, width):
    browser, page, row, errors = of_row(p, "default", theme, width)
    expect(row).to_contain_text("2,4")  # T189: число в формате языка сайта
    expect(row).to_contain_text("предложено системой")
    expect(row).not_to_contain_text("не задано")
    assert "bg-warning-soft" not in (row.get_attribute("class") or ""), row.get_attribute("class")
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1], w
    page.mouse.move(1, 1)
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"T151-9-of_default_{width}_{theme}.png"))
    row.screenshot(path=str(OUT / f"T151-9-of_default_row_{width}_{theme}.png"))
    assert not errors, errors
    browser.close()
    print("ok default", width, theme, flush=True)


def run_other(p, mode, expected):
    browser, page, row, errors = of_row(p, mode, "light", 1440)
    expect(row).to_contain_text(expected)
    assert not errors, errors
    browser.close()
    print("ok", mode, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_default(p, "light", 1440)
        run_default(p, "dark", 1440)
        run_default(p, "dark", 390)
        run_other(p, "explicit", "подтверждено")
        run_other(p, "none", "необязательно")
    print("OK")
