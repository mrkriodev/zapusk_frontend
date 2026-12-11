"""T220: булев параметр extra_features («дополнительные детали») в «Спецификации» (бэкенд — zapusk #203).

    BASE=http://localhost:4173 python3 -u e2e/site_spec_extra_features.py [OUT_DIR]

Поле приходит из /capabilities (бэкенд строит список из PARAMETERS), фронт свой список не держит. Проверяем показ:
  default — в черновике поля нет: «включены», «предложено системой», без подсветки «требует внимания»;
  off     — extra_features=false в params и подтверждён: «выключены», «подтверждено»;
  edit    — правка: в списке «включены / выключены», «выключены» → в диалог уходит «дополнительные детали: нет»;
  en, zh  — подпись и значения на языке сайта.
Скриншоты строки и панели: 1440 светлая и тёмная, 390 тёмная (ru), 1440 en и zh.
"""
import copy
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_trial_free as tf  # noqa: E402
from site_trial_free import BASE, TrialMock, context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/spec_extra_features")
OUT.mkdir(parents=True, exist_ok=True)

FIELD = {"key": "extra_features", "label": "дополнительные детали", "type": "boolean", "required": False, "unit": None, "options": None}
engine = next(p for p in tf.CAPS["products"] if p["id"] == "engine_assembly")
if not any(f["key"] == "extra_features" for f in engine["fields"]):
    at = next(i for i, f in enumerate(engine["fields"]) if f["key"] == "features_prompt")
    engine["fields"].insert(at, FIELD)
CONDITIONS = {"thrust_N": 5000.0, "Pc_MPa": 3.0, "fuel": "Kerosene", "oxidizer": "LOX", "material": "CuCrZr"}
BASE_DRAFT = {"params": {"product_id": "engine_assembly", "engine_conditions": CONDITIONS}, "revision": 4, "confirmed_fields": list(CONDITIONS),
              "missing_inputs": [], "product_id": "engine_assembly", "ready_to_generate": True, "confirm_card": None, "pair_check": None,
              "summary": [{"key": k, "label": k, "value": v, "unit": None} for k, v in CONDITIONS.items()]}
LABEL = {"ru": "дополнительные детали", "en": "extra features", "zh": "附加结构"}
ON = {"ru": "включены", "en": "on", "zh": "开启"}
OFF = {"ru": "выключены", "en": "off", "zh": "关闭"}
SPEC = {"ru": "Спецификация", "en": "Specification", "zh": "规格"}


def set_draft(mode):
    draft = copy.deepcopy(BASE_DRAFT)
    if mode == "off":
        draft["params"]["extra_features"] = False
        draft["confirmed_fields"].append("extra_features")
    tf.DRAFT.clear()
    tf.DRAFT.update(draft)


def open_row(p, mode, theme, width, lang="ru"):
    set_draft(mode)
    browser, page, mobile, errors = context(p, theme, width, user={**tf.USER, "plan": "PRO"}, lang=lang)
    mock = TrialMock("pro")
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    if mobile:
        page.get_by_role("tab", name=SPEC[lang]).tap()
    spec = page.get_by_role("complementary", name=SPEC[lang])
    row = spec.locator("li").filter(has_text=LABEL[lang])
    expect(row).to_have_count(1, timeout=15000)
    row.scroll_into_view_if_needed()
    return browser, page, row, errors, mock


def no_overflow(page):
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1], w


def shots(page, row, name):
    page.mouse.move(1, 1)
    page.wait_for_timeout(300)
    row.screenshot(path=str(OUT / f"t220-row-{name}.png"))
    page.screenshot(path=str(OUT / f"t220-panel-{name}.png"))
    print("saved", OUT / f"t220-row-{name}.png", flush=True)


def run_default(p, theme, width, lang="ru"):
    browser, page, row, errors, _ = open_row(p, "default", theme, width, lang)
    expect(row).to_contain_text(ON[lang])
    if lang == "ru":
        expect(row).to_contain_text("предложено системой")
        expect(row).not_to_contain_text("не задано")
        expect(row).not_to_contain_text("Да")
    assert "bg-warning-soft" not in (row.get_attribute("class") or ""), row.get_attribute("class")
    no_overflow(page)
    shots(page, row, f"default-{lang}-{width}-{theme}")
    assert not errors, errors
    browser.close()
    print("ok default", lang, width, theme, flush=True)


def run_off(p):
    browser, page, row, errors, _ = open_row(p, "off", "light", 1440)
    expect(row).to_contain_text("выключены")
    expect(row).to_contain_text("подтверждено")
    shots(page, row, "off-ru-1440-light")
    assert not errors, errors
    browser.close()
    print("ok off", flush=True)


def run_edit(p, theme, width):
    browser, page, row, errors, mock = open_row(p, "default", theme, width)
    row.get_by_role("button", name="Изменить «дополнительные детали»").click()
    select = row.get_by_label("дополнительные детали", exact=True)
    expect(select).to_be_visible()
    labels = [o.strip() for o in select.locator("option").all_inner_texts()]
    assert labels[1:] == ["включены", "выключены"], labels
    select.select_option("false")
    shots(page, row, f"edit-ru-{width}-{theme}")
    row.get_by_role("button", name="Отправить в диалог").click()
    page.wait_for_timeout(1500)
    texts = [c.get("text") for c in mock.chats]
    assert "дополнительные детали: нет" in texts, texts
    assert not errors, errors
    browser.close()
    print("ok edit", width, theme, texts, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_default(p, "light", 1440)
        run_default(p, "dark", 1440)
        run_default(p, "dark", 390)
        run_default(p, "light", 1440, "en")
        run_default(p, "dark", 1440, "zh")
        run_off(p)
        run_edit(p, "light", 1440)
        run_edit(p, "dark", 390)
    print("OK")
