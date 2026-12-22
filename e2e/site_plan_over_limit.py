"""«Тарифный план»: расход в пределах лимита, ровно лимит, сверх лимита, без лимита и токены сверх лимита — на мок-API.

    npm run build && npx vite preview --port 4173 &
    SITE_E2E_URL=http://localhost:4173 python3 e2e/site_plan_over_limit.py [OUT_DIR]

Сверх лимита тарифа (например, приветственные генерации, пока ограничения не действуют):
- рядом с числом — «всего, лимит тарифа N», а не «5 из 1»;
- полоса не шире 100 %, процентов больше 100 нигде нет;
- под полосой — «по тарифу N» и «сверх тарифа M»;
- «Ограничения пока не действуют» на месте; остаток приветственных и пакетных — «Доступно сверх тарифа: …».
В пределах лимита и ровно лимит — прежний вид («из N», «использовано P%», «осталось K»); без лимита — «без лимита», без полосы.
ru/en/zh, светлая и тёмная, 1440×900 и 390×844, без обрезки текста и горизонтальной прокрутки.
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_plan_screens import BASE, PlanMock, new_page, no_clip, open_plan  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/plan_over_limit")
OUT.mkdir(parents=True, exist_ok=True)

# генерации: (использовано, лимит), токены: (использовано, лимит), остаток приветственных и пакетных
CASES = {
    "within": {"gens": (3, 10), "tokens": (97200, 200000), "bonus": (0, 0)},
    "exact": {"gens": (10, 10), "tokens": (200000, 200000), "bonus": (0, 0)},
    "over": {"gens": (5, 1), "tokens": (97200, 200000), "bonus": (3, 0)},
    "unlimited": {"gens": (42, None), "tokens": (1250000, None), "bonus": (0, 0)},
    "tokens_over": {"gens": (1, 1), "tokens": (260000, 200000), "bonus": (0, 0)},
}

TEXT = {
    "ru": {"total": "всего, лимит тарифа 1", "within": "по тарифу 1", "over": "сверх тарифа 4", "of": "из 10", "used": "использовано 30%",
           "left": "осталось 7", "full": "использовано 100%", "none": "осталось 0", "free": "без лимита",
           "tok_total": "всего, лимит тарифа 200 тыс.", "tok_over": "сверх тарифа 60 тыс.", "tok_within": "по тарифу 200 тыс.",
           "bonus": "Доступно сверх тарифа: приветственных генераций 3, из пакетов 0", "not": "Ограничения пока не действуют"},
    "en": {"total": "in total, plan limit 1", "within": "1 within the plan", "over": "4 over the plan", "of": "of 10", "used": "30% used",
           "left": "7 left", "full": "100% used", "none": "0 left", "free": "unlimited",
           "tok_total": "in total, plan limit 200K", "tok_over": "60K over the plan", "tok_within": "200K within the plan",
           "bonus": "Available on top of the plan: 3 welcome generations, 0 from packs", "not": None},
    "zh": {"total": "共计，套餐限额 1", "within": "套餐内 1", "over": "超出套餐 4", "of": "/ 10", "used": "已用 30%",
           "left": "剩余 7", "full": "已用 100%", "none": "剩余 0", "free": "不限",
           "tok_total": "共计，套餐限额", "tok_over": "超出套餐", "tok_within": "套餐内",
           "bonus": "套餐之外可用：欢迎生成 3 次，生成包 0 次", "not": None},
}


class CaseMock(PlanMock):
    def __init__(self, case):
        super().__init__()
        self.case = CASES[case]

    def usage(self):
        out = super().usage()
        (gu, gl), (tu, tl), (w, e) = self.case["gens"], self.case["tokens"], self.case["bonus"]
        tin = int(tu * 0.9)
        out["limits"] = {**out["limits"], "generations": gl, "llm_tokens": tl}
        out["usage"] = {**out["usage"], "generations": gu, "llm_tokens": tu, "llm_tokens_in": tin, "llm_tokens_out": tu - tin}
        # Как на сервере: процент без ограничения сверху, остаток не меньше нуля, null — без лимита
        out["percent"] = {"generations": round(100 * gu / gl, 1) if gl else None, "llm_tokens": round(100 * tu / tl, 1) if tl else None}
        out["remaining"] = {"generations": max(0, gl - gu) if gl else None, "llm_tokens": max(0, tl - tu) if tl else None}
        out["state"] = {k: ("stop" if (v or 0) >= 100 else "ok") for k, v in out["percent"].items()}
        out["bonus"] = {"welcome_generations": w, "extra_generations": e}
        return out


def bar_ok(meter):
    """Полоса не шире дорожки, aria-valuenow не больше 100"""
    bar = meter.get_by_role("progressbar")
    now = int(bar.get_attribute("aria-valuenow"))
    widths = bar.evaluate("b => [b.getBoundingClientRect().width, b.firstElementChild.getBoundingClientRect().width]")
    assert 0 <= now <= 100 and widths[1] <= widths[0] + 0.5, (now, widths)
    return now


def no_big_percent(meter):
    text = meter.inner_text()
    big = [m for m in re.findall(r"(\d[\d  ,.]*?) ?%", text) if float(m.replace(" ", "").replace(" ", "").replace(",", ".")) > 100]
    assert not big, (big, text)


def check(page, case, lang):
    tx = TEXT[lang]
    gen, tok = page.get_by_test_id("plan-meter-generations"), page.get_by_test_id("plan-meter-tokens")
    for m in (gen, tok):
        no_big_percent(m)
    if tx["not"]:
        expect(page.get_by_test_id("plan-not-enforced")).to_have_text(tx["not"])
    else:
        expect(page.get_by_test_id("plan-not-enforced")).to_be_visible()
    if case == "within":
        expect(gen).to_contain_text(tx["of"])
        expect(gen.get_by_test_id("plan-meter-generations-used")).to_have_text(tx["used"])
        expect(gen.get_by_test_id("plan-meter-generations-left")).to_have_text(tx["left"])
        assert bar_ok(gen) == 30
        expect(gen).not_to_have_attribute("data-over", "")
    elif case == "exact":
        expect(gen).to_contain_text(tx["of"])
        expect(gen.get_by_test_id("plan-meter-generations-used")).to_have_text(tx["full"])
        expect(gen.get_by_test_id("plan-meter-generations-left")).to_have_text(tx["none"])
        expect(gen.get_by_test_id("plan-meter-generations-over")).to_have_count(0)
        assert bar_ok(gen) == 100
    elif case == "over":
        expect(gen).to_have_attribute("data-over", "")
        expect(gen.get_by_test_id("plan-meter-generations-total")).to_have_text(tx["total"])
        expect(gen.get_by_test_id("plan-meter-generations-used")).to_have_text(tx["within"])
        expect(gen.get_by_test_id("plan-meter-generations-over")).to_have_text(tx["over"])
        expect(gen.get_by_test_id("plan-meter-generations-left")).to_have_count(0)
        expect(gen).not_to_contain_text(tx["of"].replace("10", "1"))
        expect(gen.get_by_test_id("plan-bonus")).to_have_text(tx["bonus"])
        assert bar_ok(gen) == 100
        assert tx["over"] in gen.get_by_role("progressbar").get_attribute("aria-valuetext")
        expect(tok).not_to_have_attribute("data-over", "")
    elif case == "unlimited":
        for m in (gen, tok):
            expect(m).to_contain_text(tx["free"])
            expect(m.get_by_role("progressbar")).to_have_count(0)
    elif case == "tokens_over":
        expect(tok).to_have_attribute("data-over", "")
        expect(tok.get_by_test_id("plan-meter-tokens-total")).to_contain_text(tx["tok_total"])
        expect(tok.get_by_test_id("plan-meter-tokens-over")).to_contain_text(tx["tok_over"])
        expect(tok.get_by_test_id("plan-meter-tokens-used")).to_contain_text(tx["tok_within"])
        assert bar_ok(tok) == 100
        expect(gen).not_to_have_attribute("data-over", "")
        expect(gen.get_by_test_id("plan-meter-generations-used")).to_have_text(tx["full"])


def run(browser, case, lang, dark, width):
    name = f"{case}_{lang}_{width}_{'dark' if dark else 'light'}"
    page, errors = new_page(browser, CaseMock(case), BASE, width=width, height=900 if width > 400 else 844, dark=dark, lang=lang)
    open_plan(page, BASE)
    check(page, case, lang)
    section = page.get_by_test_id("plan-current")
    section.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    no_clip(page)
    section.screenshot(path=str(OUT / f"{name}.png"))
    assert not errors, errors
    page.context.close()
    print("ok", name, flush=True)


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--disable-gpu"])
    for lang in ("ru", "en", "zh"):
        for dark in (False, True):
            for width in (1440, 390):
                run(browser, "over", lang, dark, width)
    for case in ("within", "exact", "unlimited", "tokens_over"):
        run(browser, case, "ru", False, 1440)
        run(browser, case, "ru", True, 390)
    run(browser, "tokens_over", "en", False, 1440)
    run(browser, "tokens_over", "zh", True, 390)
    browser.close()
print("ALL OK")
