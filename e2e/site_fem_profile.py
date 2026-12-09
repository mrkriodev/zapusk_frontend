"""T151-2: запуск FEM при 409 material_profile_required — выбор профиля материала вместо «Не удалось подтвердить запуск FEM».

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_fem_profile.py [OUT_DIR]

Контракт — zapusk #96 (lab_framework_dev): POST /conversations/{id}/cad/{v}/fem без профиля → 409, detail
{code, message, material, default_profile_id, field, catalog_url, profiles:[{profile_id, condition, …, σ0,2, [σ], is_default}]};
повтор с {"material_profile_id": …} → 202. До #96 в 409 только profile_id и condition — без предвыбора и бейджа.
Сценарии:
  new    — окно выбора: 5 профилей, предвыбран default_profile_id (CU-05) с бейджем «как в тепловом расчёте», текст сервера,
           E, σ0,2 и [σ]; выбор CU-03 →
           POST с material_profile_id=CU-03 → 202, окно закрыто, карточка FEM «В очереди» (1440/390, светлая/тёмная);
  old    — 409 старого формата: подписи «CU-0x — состояние», без свойств, ничего не предвыбрано, бейджа нет, свой текст
           (без «material_profile_id» из текста бэкенда); кнопка «Выберите профиль» неактивна; выбор CU-02 → POST с CU-02;
  nodef  — контракт #96, default_profile_id = null (сплав без теплового профиля): ничего не предвыбрано, бейджа нет,
           «Отмена» закрывает окно;
  text   — 409 с detail-строкой («Профиль IN-01 не относится…») → этот текст, а не общий «Не удалось…»;
  en, zh — заголовок и пояснение переведены (текст сервера — только в ru).
Свойства профилей в моке условные (проверка вёрстки), настоящие — в каталоге бэкенда.
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, ago  # noqa: E402
from site_trial_free import BASE, CONV, TrialMock, context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/fem_profile")
OUT.mkdir(parents=True, exist_ok=True)
PRO = {**USER, "plan": "PRO"}
CONDITIONS = {"CU-01": "Прокат Aurubis PNA 372, R480", "CU-02": "Прокат Aurubis PNA 372, R540", "CU-03": "Прокат Aurubis PNA 372, R540S",
              "CU-04": "EOS M 400, 80 мкм, старение на проводимость", "CU-05": "EOS M 400, 80 мкм, старение на прочность"}
SIGMA = {"CU-01": 350, "CU-02": 400, "CU-03": 450, "CU-04": 220, "CU-05": 320}
MESSAGE = ("Для CuCrZr в каталоге несколько состояний: CU-01, CU-02, CU-03, CU-04, CU-05. От выбора зависят модуль упругости и "
           "допустимое напряжение, поэтому выберите профиль. Предлагаем CU-05 — EOS M 400, 80 мкм, старение на прочность: "
           "это состояние использует тепловой расчёт Лаборатории.")


def detail_new():
    return {"code": "material_profile_required", "message": MESSAGE, "material": "CuCrZr", "default_profile_id": "CU-05",
            "field": "material_profile_id", "catalog_url": "/v1/fem/materials?material=CuCrZr",
            "profiles": [{"profile_id": k, "condition": v, "label": "CuCrZr", "manufacturing_process": "slm" if k > "CU-03" else "wrought",
                          "heat_treatment": None, "youngs_modulus_mpa": 120000 if k > "CU-03" else 128000, "strength_0_2_mpa": SIGMA[k],
                          "allowable_stress_mpa": round(SIGMA[k] / 1.5, 1), "is_default": k == "CU-05"} for k, v in CONDITIONS.items()]}


def detail_old():
    return {"code": "material_profile_required", "message": "Выберите material_profile_id для CuCrZr: CU-01, CU-02, CU-03, CU-04, CU-05",
            "material": "CuCrZr", "profiles": [{"profile_id": k, "condition": v} for k, v in CONDITIONS.items()],
            "catalog_url": "/v1/fem/materials"}


class FemMock(TrialMock):
    def __init__(self, first):
        super().__init__("pro")
        self.first = first  # ответ на POST без профиля: detail 409
        self.posts = []
        self.runs = []

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        m = re.fullmatch(r"/conversations/([^/]+)/cad/(\d+)/fem", path)
        if m and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.posts.append(body)
            if not body.get("material_profile_id"):
                return route.fulfill(status=409, content_type="application/json", body=json.dumps({"detail": self.first}, ensure_ascii=False))
            run = {"id": "fem-1", "conversation_id": m.group(1), "version": int(m.group(2)), "run_id": "r-1", "status": "queued", "created_at": ago(seconds=1)}
            self.runs = [run]
            return route.fulfill(status=202, content_type="application/json",
                                 body=json.dumps({"job_id": "job-fem-1", "conversation_id": m.group(1), "fem_run_id": "fem-1", "version": int(m.group(2)), "status": "queued"}))
        if re.fullmatch(r"/conversations/[^/]+/fem", path):
            return self.ok(route, {"items": self.runs})
        if path == "/fem/runs/fem-1":
            return self.ok(route, self.runs[0])
        return super().handle(route)


def open_lab(p, first, theme="light", width=1440, lang="ru"):
    browser, page, mobile, errors = context(p, theme, width, user=PRO, lang=lang)
    mock = FemMock(first)
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    fem = page.locator("button").filter(has_text=re.compile(r"Запустить FEM|Run FEM|运行 FEM")).first
    expect(fem).to_be_enabled(timeout=20000)
    return browser, page, mock, fem, errors, mobile


def picker(page):
    return page.locator("[data-fem-profile-picker]")


def shot(page, name):
    page.mouse.move(1, 1)
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / name))


def no_overflow(page):
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1], w


def run_new(p, theme, width):
    browser, page, mock, fem, errors, _ = open_lab(p, detail_new(), theme, width)
    fem.click()
    box = picker(page)
    expect(box).to_be_visible(timeout=10000)
    expect(page.get_by_text("Не удалось подтвердить запуск FEM")).to_have_count(0)
    expect(box).to_contain_text("Профиль материала для FEM · CAD v")
    expect(box).to_contain_text("CuCrZr")
    expect(box).to_contain_text("Предлагаем CU-05")
    expect(box.get_by_role("radio")).to_have_count(5)
    expect(box.get_by_role("radio", name=re.compile("CU-05 — EOS M 400, 80 мкм, старение на прочность"))).to_be_checked()
    expect(box.get_by_text(re.compile(r"E 120 ГПа · σ0,2 320 МПа · \[σ\] 213,3 МПа"))).to_be_visible()
    expect(box.get_by_text(re.compile(r"E 128 ГПа · σ0,2 450 МПа"))).to_be_visible()
    badge = box.get_by_text("как в тепловом расчёте")
    expect(badge).to_have_count(1)
    expect(box.locator("label").filter(has_text="CU-05")).to_contain_text("как в тепловом расчёте")
    expect(box.get_by_role("button", name="Запустить FEM с профилем CU-05")).to_be_enabled()
    box.get_by_role("radio", name=re.compile("CU-03")).scroll_into_view_if_needed()
    no_overflow(page)
    shot(page, f"T151-2-fem_profile_{width}_{theme}.png")
    box.get_by_role("radio", name=re.compile("CU-03")).check()
    box.get_by_role("button", name="Запустить FEM с профилем CU-03").click()
    expect(box).to_have_count(0, timeout=10000)
    assert mock.posts == [{}, {"material_profile_id": "CU-03"}], mock.posts
    expect(page.locator('li[aria-label^="FEM CAD v"]').first).to_be_visible(timeout=10000)
    if width == 1440 and theme == "light":
        shot(page, "T151-2-fem_profile_started_1440_light.png")
    assert not errors, errors
    browser.close()


def run_old(p):
    browser, page, mock, fem, errors, _ = open_lab(p, detail_old(), "light", 1440)
    fem.click()
    box = picker(page)
    expect(box).to_be_visible(timeout=10000)
    expect(box.get_by_role("radio")).to_have_count(5)
    for r in box.get_by_role("radio").all():
        expect(r).not_to_be_checked()
    expect(box.get_by_text("как в тепловом расчёте")).to_have_count(0)
    expect(box).not_to_contain_text("material_profile_id")
    expect(box).to_contain_text("У материала несколько состояний")
    expect(box.get_by_text("σ0,2", exact=False)).to_have_count(0)
    expect(box.get_by_role("button", name="Выберите профиль")).to_be_disabled()
    shot(page, "T151-2-fem_profile_old_1440_light.png")
    box.get_by_role("radio", name=re.compile("CU-02")).check()
    box.get_by_role("button", name="Запустить FEM с профилем CU-02").click()
    expect(box).to_have_count(0, timeout=10000)
    assert mock.posts == [{}, {"material_profile_id": "CU-02"}], mock.posts
    assert not errors, errors
    browser.close()


def run_nodef(p):
    detail = detail_new()
    detail["default_profile_id"] = None
    detail["message"] = "Для расчёта прочности выберите, как изготовлена деталь из CuCrZr и в каком она состоянии. Расчёт не запущен."
    for row in detail["profiles"]:
        row["is_default"] = False
    browser, page, mock, fem, errors, _ = open_lab(p, detail, "dark", 390)
    fem.click()
    box = picker(page)
    expect(box).to_be_visible(timeout=10000)
    for r in box.get_by_role("radio").all():
        expect(r).not_to_be_checked()
    expect(box.get_by_text("как в тепловом расчёте")).to_have_count(0)
    expect(box).to_contain_text("Расчёт не запущен")
    expect(box.get_by_role("button", name="Выберите профиль")).to_be_disabled()
    no_overflow(page)
    shot(page, "T151-2-fem_profile_nodefault_390_dark.png")
    box.get_by_role("button", name="Отмена").click()
    expect(box).to_have_count(0)
    assert mock.posts == [{}], mock.posts
    assert not errors, errors
    browser.close()


def run_text(p):
    text = "Профиль IN-01 не относится к материалу CAD CuCrZr"
    browser, page, mock, fem, errors, _ = open_lab(p, None, "light", 1440)
    mock.first = text
    fem.click()
    expect(page.get_by_text(text)).to_be_visible(timeout=10000)
    expect(page.get_by_text("Не удалось подтвердить запуск FEM")).to_have_count(0)
    expect(picker(page)).to_have_count(0)
    shot(page, "T151-2-fem_409_text_1440_light.png")
    assert not errors, errors
    browser.close()


def run_lang(p, lang, theme):
    browser, page, mock, fem, errors, _ = open_lab(p, detail_new(), theme, 1440, lang)
    fem.click()
    box = picker(page)
    expect(box).to_be_visible(timeout=10000)
    title, hint, run = {"en": ("Material profile for FEM", "This material has several conditions", "Run FEM with profile CU-05"),
                        "zh": ("FEM 材料配置", "该材料有多种状态", "使用配置 CU-05 运行 FEM")}[lang]
    expect(box).to_contain_text(title)
    expect(box).to_contain_text(hint)
    expect(box.get_by_role("button", name=run)).to_be_visible()
    shot(page, f"T151-2-fem_profile_{lang}_1440_{theme}.png")
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run_new(p, theme, width)
        run_old(p)
        run_nodef(p)
        run_text(p)
        run_lang(p, "en", "light")
        run_lang(p, "zh", "dark")
    print("ok", OUT)
