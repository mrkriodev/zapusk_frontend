"""GEN-01…03: «Спецификация» детали — путь, обязательные поля и причина блокировки из ответа сервера.

    npx vite build && npx vite preview --port 4173 &
    BASE=http://localhost:4173 python3 e2e/site_spec_modes.py [OUT_DIR]

Только моки. dims — размеры и материал заданы: всё заполнено, запуск открыт, условия двигателя «не требуется».
question — заполнено всё, но открыт вопрос: причина у кнопки — вопрос, а не «заполните поля».
missing — названы незаполненные поля. conditions — размеры «рассчитает система», «Задать размерами» уходит в диалог.
"""
import copy
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_trial_free as tf  # noqa: E402
from site_trial_free import BASE, TrialMock, context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/spec_modes")
OUT.mkdir(parents=True, exist_ok=True)
BASE_DRAFT = copy.deepcopy(tf.DRAFT)
ENGINE = ["thrust_N", "Pc_MPa", "fuel", "oxidizer", "expansion_ratio", "OF_ratio", "safety_factor", "Pe_MPa"]
REQUIRED = ["thrust_N", "fuel", "oxidizer", "Pc_MPa", "material", "expansion_ratio"]


def draft_for(mode, dims):
    d = copy.deepcopy(BASE_DRAFT)
    sizes = {k: 40 + i for i, k in enumerate(dims)}
    d.update(params={"product_id": "injector_head", "component_params": sizes, "engine_conditions": {"material": "Inconel718"}}, summary=[], confirmed_fields=[*dims, "material"],
             input_mode="dimensions", required_inputs=list(dims), missing_inputs=[], not_applicable=ENGINE, derived_inputs=[], blockers=[],
             ready_to_generate=True, baseline_version=None)
    if mode == "question":
        d.update(ready_to_generate=False, blockers=[{"code": "question", "fields": ["material"], "text": "Какой сплав взять?"}])
    if mode == "missing":
        del d["params"]["component_params"][dims[0]]
        d.update(ready_to_generate=False, missing_inputs=[dims[0]], blockers=[{"code": "missing_inputs", "fields": [dims[0]]}])
    if mode == "conditions":
        d["params"] = {"product_id": "injector_head", "component_params": {}, "engine_conditions": {"thrust_N": 5000, "material": "Inconel718"}}
        absent = [k for k in REQUIRED if k not in ("thrust_N", "material")]
        d.update(input_mode="conditions", required_inputs=REQUIRED, missing_inputs=absent, not_applicable=[], derived_inputs=list(dims),
                 ready_to_generate=False, blockers=[{"code": "missing_inputs", "fields": absent}])
    return d


def run(p, mode, dims, theme="light", width=1440):
    tf.DRAFT.clear()
    tf.DRAFT.update(draft_for(mode, dims))
    browser, page, mobile, errors = context(p, theme, width, user={**tf.USER, "plan": "PRO"})
    sent = []
    page.on("request", lambda r: sent.append(r.post_data or "") if re.search(r"/chat$", r.url) and r.method == "POST" else None)
    TrialMock("pro").install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    if mobile:
        page.get_by_role("tab", name="Спецификация").tap()
    spec = page.get_by_role("complementary", name="Спецификация")
    launch = spec.get_by_role("button", name="Подтвердить и запустить")
    bar = spec.get_by_role("progressbar")
    expect(bar).to_be_visible(timeout=15000)
    n = len(dims)
    if mode == "conditions":
        expect(bar).to_have_attribute("aria-valuemax", "6")
        expect(bar).to_have_attribute("aria-valuenow", "2")
        expect(spec.get_by_text("рассчитает система", exact=True)).to_have_count(n)
        expect(launch).to_be_disabled()
        spec.get_by_role("button", name="Задать размерами").click()
        page.wait_for_timeout(400)
        assert any("Сбрось условия работы двигателя" in body for body in sent), sent
    else:
        expect(spec.locator("[data-spec-mode=dimensions]")).to_be_visible()
        expect(bar).to_have_attribute("aria-valuemax", str(n))
        expect(bar).to_have_attribute("aria-valuenow", str(n - (mode == "missing")))
        expect(spec.get_by_text("не задано", exact=True)).to_have_count(1 if mode == "missing" else 0)
        assert spec.get_by_text("не требуется: деталь задана размерами", exact=True).count() >= 5
        if mode == "dims":
            expect(launch).to_be_enabled()
        else:
            expect(launch).to_be_disabled()
            expect(spec).to_contain_text("Ответьте на вопрос в диалоге: Какой сплав взять?" if mode == "question" else "Не задано: ")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=str(OUT / f"spec_{mode}_{width}_{theme}.png"))
    assert not errors, errors
    browser.close()
    print("ok", mode, width, theme, flush=True)


if __name__ == "__main__":
    dims = list(tf.DIMENSIONS)
    with sync_playwright() as p:
        for name in ("dims", "question", "missing", "conditions"):
            run(p, name, dims)
        run(p, "question", dims, "dark", 390)
    print("OK")
