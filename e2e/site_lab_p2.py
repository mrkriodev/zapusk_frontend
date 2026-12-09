"""T189: пакет P2 Лаборатории (тест prod 06.12).

    BASE=http://localhost:4199 python3 e2e/site_lab_p2.py [OUT_DIR]

Диалог c-chamber (головка форсуночная), CAD v1 с generation_report.checks_summary.verdict = "fail"
(формат бэкенда: checks[] с check/title/value/limit/unit, fails[] — id проверок). Проверки:
  1. статус карточки — красный «Создана, не проходит проверку», а не зелёный «Модель создана»; под ним главная причина
     «Температура огневой стенки Twg: 1 591 К при пределе 1 033 К» и счётчик «Не пройдено проверок: 2»;
  2. «Спецификация»: значения по-русски (керосин, ЖК, «0,8 мм»), без Kerosene/LOX/«0.8»;
  3. ревизия, выросшая после сборки, подписана «Дополнена значениями модели v1»;
  4. адрес объекта /?conversation=<id> переживает перезагрузку, меняется при выборе другого объекта,
     одноразовый version из ссылки уведомления убирается;
  5. гостю в окне «Новый объект» заранее сказано, что создание — после бесплатного входа;
  6. T191 (zapusk #169): /capabilities, /conversations/{id}, /conversations/{id}/cad и /jobs/{id} — с ?lang=; подписи сервера
     (checks[].title, unit_label, option_labels) показываются и после смены языка перезапрашиваются; без них (старый
     prod-бэкенд) — словарь фронта (сценарии 1–3 выше идут именно без этих полей).
Скриншоты: 1440 светлая/тёмная, 390 светлая/тёмная, 1440 en.
"""
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock, ago  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/lab_p2")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
FIX = Path(__file__).parent / "fixtures"
CAPS = json.loads((FIX / "capabilities.t128.json").read_text(encoding="utf-8"))
GLOSSARY = {lang: json.loads((FIX / f"param_glossary.{lang}.json").read_text(encoding="utf-8")) for lang in ("ru", "en", "zh")}
CONV = "c-chamber"
CONDITIONS = {"thrust_N": 5000.0, "fuel": "Kerosene", "oxidizer": "LOX", "Pc_MPa": 3.0, "material": "Inconel718", "expansion_ratio": 12.0}
DIMENSIONS = {"outer_diameter": 60.0, "igniter_diameter": 8.0, "bottom_thickness": 6.0, "n_elements": 12, "pitch_radius": 20.0, "hole_radius": 0.8}
PARAMS = {"product_id": "injector_head", "component_params": DIMENSIONS, "engine_conditions": CONDITIONS}
# Ревизия 3: запущена ревизия 2, воркер после сборки подтянул черновик к модели (T151-8) → 3 = built_draft_revision
DRAFT = {"params": PARAMS, "revision": 3, "base_version": 1, "confirmed_fields": list(CONDITIONS) + list(DIMENSIONS), "missing_inputs": [],
         "product_id": "injector_head", "ready_to_generate": True, "confirm_card": None, "pair_check": None,
         "summary": [{"key": k, "label": k, "value": v, "unit": None} for k, v in CONDITIONS.items()]}
CHECKS = [
    {"check": "lre.material_temperature", "level": "L1", "title": "Рабочая температура материала", "value": 1591.32, "limit": 1255.0, "unit": "K",
     "margin": -0.27, "verdict": "fail", "limit_kind": "max", "message": "", "sources": []},
    {"check": "lre.twg", "level": "L1", "title": "Температура огневой стенки Twg", "value": 1591.32, "limit": 1033.15, "unit": "K",
     "margin": -0.54, "verdict": "fail", "limit_kind": "max", "message": "", "sources": []},
    {"check": "lre.wall_thickness", "level": "L0", "title": "Толщина стенки", "value": 1.2, "limit": 0.8, "unit": "mm",
     "margin": 0.5, "verdict": "pass", "limit_kind": "min", "message": "", "sources": []},
]
SUMMARY = {"verdict": "fail", "counts": {"fail": 2, "info": 0, "pass": 1, "warn": 0, "error": 0, "not_run": 0},
           "fails": ["lre.twg", "lre.material_temperature"]}
CAD = {"id": "cad-1", "conversation_id": CONV, "message_id": None, "version": 1, "base_version": None, "params": PARAMS, "physics": None,
       "generation_report": {"warnings": [], "requested_params": PARAMS, "applied_params": PARAMS, "checks": CHECKS, "checks_summary": SUMMARY},
       "files": {"stl": "v1.stl", "step": None, "model_params": None}, "created_at": ago(hours=3)}
# Харнесс упал целиком (api/generation_report.py): checks пустые, verdict error — зелёной «Модель создана» быть не должно
CAD_HARNESS_ERROR = {**CAD, "generation_report": {**CAD["generation_report"], "checks": [],
                                                  "checks_summary": {"verdict": "error", "error": "harness crashed: KeyError 'Twg'"}}}
STATE = {"cad": CAD}
RAW_EN = re.compile(r"\b(Kerosene|LOX|Ethanol|LH2|Methane)\b")  # марки материалов (Inconel718) — коды, их не переводим


# T191: подписи сервера на языке ?lang (zh сервер пока отдаёт по-английски). Заметные «серверные» варианты —
# чтобы отличить их от словаря фронта.
SERVER = {
    "ru": {"title": "Температура огневой стенки Twg", "K": "К", "mm": "мм", "Kerosene": "керосин РГ-1", "LOX": "кислород жидкий"},
    "en": {"title": "Hot-gas wall temperature Twg", "K": "K", "mm": "mm", "Kerosene": "RP-1 kerosene", "LOX": "liquid oxygen (LOX)"},
}


def with_labels(lang):
    words = SERVER.get(lang, SERVER["en"])
    caps = json.loads(json.dumps(CAPS))
    for product in caps["products"]:
        for field in product["fields"]:
            if field.get("unit"):
                field["unit_label"] = words.get(field["unit"], field["unit"])
            if field.get("options"):
                field["option_labels"] = {o: words[o] for o in field["options"] if o in words}
    cad = json.loads(json.dumps(CAD))
    for check in cad["generation_report"]["checks"]:
        check["unit_label"] = words.get(check["unit"], check["unit"])
        if check["check"] == "lre.twg":
            check["title"] = words["title"]
    return caps, cad


class Mock(SiteMock):
    def __init__(self, *a, labels=False, **kw):
        super().__init__(*a, **kw)
        self.labels = labels
        self.t191_langs = []  # (путь, ?lang) для ручек T191

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        lang = (re.search(r"lang=(\w+)", req.url) or [None, "ru"])[1]
        if path == "/capabilities" or re.fullmatch(r"/conversations/[^/]+(/cad)?|/jobs/[^/]+", path):
            self.t191_langs.append((path, (re.search(r"(?:^|&)lang=(\w+)", url.query) or [None, None])[1]))
        caps, cad = with_labels(lang) if self.labels else (CAPS, STATE["cad"])
        if path == "/capabilities":
            return self.ok(route, caps)
        if path == "/params/glossary":
            return route.fulfill(status=200, content_type="application/json", headers={"ETag": f'"glossary-{lang}"'},
                                 body=json.dumps(GLOSSARY.get(lang, GLOSSARY["ru"]), ensure_ascii=False))
        if path == "/settings":
            return self.ok(route, {"skip_confirm_card": False})
        if path == f"/conversations/{CONV}/cad":
            return self.ok(route, {"items": [cad], "current_version": 1})
        if re.fullmatch(r"/conversations/[^/]+/fem", path):
            return self.ok(route, {"items": []})
        m = re.fullmatch(r"/conversations/([^/]+)", path)
        if m and req.method == "GET":
            conv = next((c for c in self.convs() if c["id"] == m.group(1)), None)
            if conv is None:
                return self.err(route, 404, "conversation_not_found")
            if conv["id"] == CONV:
                return self.ok(route, {**conv, "current_version": 1, "messages": [], "current_cad": cad,
                                       "dialog_state": {"draft": DRAFT, "generation": {"launched_draft_revision": 3}}})
            return self.ok(route, {**conv, "messages": [], "current_cad": None, "dialog_state": None})
        if re.fullmatch(r"/conversations/[^/]+/cad", path):
            return self.ok(route, {"items": [], "current_version": 0})
        return super().handle(route)


def context(p, theme, width, lang="ru", authed=True, labels=False):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
    if authed:
        init += ("localStorage.setItem('zapusk.authToken','site-token');"
                 "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock = Mock(stl_path="/tmp/test_chamber.stl", labels=labels)
    mock.install(page)
    page.mock = mock
    return browser, page, mobile, errors


def shot(page, name):
    page.mouse.move(1, 1)
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / name))
    print("saved", OUT / name, flush=True)


def no_overflow(page):
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1], w


def conversation_param(page):
    return dict(re.findall(r"[?&]([^=&]+)=([^&]*)", page.url))


def run_lab(p, theme, width, lang="ru"):
    tag = f"{width}_{theme}_{lang}"
    browser, page, mobile, errors = context(p, theme, width, lang)
    page.goto(BASE + "/lab?conversation=" + CONV)
    # 1. Вердикт проверок: красный статус и главная причина
    badge = page.locator("[data-cad-status]").first
    expect(badge).to_be_visible(timeout=20000)
    expect(badge).to_have_attribute("data-cad-status", "fail")
    verdict = page.locator("[data-cad-verdict]").first
    expect(verdict).to_be_visible()
    expect(verdict).to_have_attribute("role", "alert")
    if lang == "ru":
        expect(badge).to_have_text("Создана, не проходит проверку")
        expect(verdict).to_contain_text("Температура огневой стенки Twg:")
        expect(verdict).to_contain_text("при пределе")
        expect(verdict).to_contain_text("Не пройдено проверок: 2")
        text = verdict.inner_text()
        assert re.search(r"1\s?591(,3)?\s*К", text) and re.search(r"1\s?033(,2)?\s*К", text), text
        assert "Модель создана" not in page.locator("section").filter(has=verdict).first.inner_text()
    else:
        expect(badge).to_have_text("Created, fails checks")
        expect(verdict).to_contain_text("with a limit of")
        expect(verdict).to_contain_text("Failed checks: 2")
    verdict.scroll_into_view_if_needed()
    no_overflow(page)
    shot(page, f"t189_verdict_{tag}.png")

    # 4. Адрес объекта
    expect(page).to_have_url(re.compile(rf"/lab\?conversation={CONV}$"))

    # 2–3. Спецификация: значения на языке сайта и подпись ревизии
    if mobile:
        page.get_by_role("tab", name=re.compile("Спецификация|Specification")).tap()
    spec = page.get_by_role("complementary", name=re.compile("Спецификация|Specification"))
    expect(spec.locator("[data-spec-revision]")).to_be_visible(timeout=15000)
    note = spec.locator("[data-spec-revision-note]")
    expect(note).to_be_visible()
    if lang == "ru":
        expect(note).to_have_text("Дополнена значениями модели v1")
        assert "номер ревизии вырос без ваших правок" in (note.get_attribute("title") or "")
        spec_text = spec.inner_text()
        assert not RAW_EN.search(spec_text), spec_text
        assert "керосин" in spec_text, spec_text
        row = spec.locator("li").filter(has_text="Радиус отверстия")
        expect(row).to_contain_text("0,8")
        expect(row).not_to_contain_text("0.8")
    else:
        expect(note).to_have_text("Filled in with model v1 values")
    note.scroll_into_view_if_needed()
    no_overflow(page)
    shot(page, f"t189_spec_{tag}.png")

    if lang == "ru" and width == 1440 and theme == "light":
        # Перезагрузка открывает тот же объект
        page.reload()
        expect(page.locator("[data-cad-status]").first).to_have_attribute("data-cad-status", "fail", timeout=20000)
        expect(page).to_have_url(re.compile(rf"/lab\?conversation={CONV}$"))
        # Ссылка из уведомления: version одноразовый, conversation остаётся
        page.goto(BASE + "/lab?conversation=c-nozzle&version=1")
        expect(page).to_have_url(re.compile(r"/lab\?conversation=c-nozzle$"), timeout=15000)
        # Выбор другого объекта в списке меняет адрес, без лишних записей в истории
        page.get_by_text("Кронштейн маховика", exact=True).first.click()
        expect(page).to_have_url(re.compile(r"/lab\?conversation=c-bracket$"), timeout=15000)
        page.reload()
        expect(page).to_have_url(re.compile(r"/lab\?conversation=c-bracket$"), timeout=15000)
        expect(page.get_by_text("Кронштейн маховика", exact=True).first).to_be_visible()
        print("ok url", flush=True)
    assert not errors, errors
    browser.close()
    print("ok lab", tag, flush=True)


def run_harness_error(p, theme, width, lang="ru"):
    STATE["cad"] = CAD_HARNESS_ERROR
    try:
        browser, page, mobile, errors = context(p, theme, width, lang)
        page.goto(BASE + "/lab?conversation=" + CONV)
        badge = page.locator("[data-cad-status]").first
        expect(badge).to_be_visible(timeout=20000)
        expect(badge).to_have_attribute("data-cad-status", "unchecked")
        note = page.locator('[data-cad-verdict="unchecked"]').first
        expect(note).to_be_visible()
        expect(note).to_have_attribute("role", "alert")
        note.locator("summary").click()
        expect(note).to_contain_text("harness crashed")
        if lang == "ru":
            expect(badge).to_have_text("Создана, проверки не выполнены")
            expect(note).to_contain_text("Инженерные проверки не выполнены из-за ошибки")
        else:
            expect(badge).to_have_text("Created, checks not run")
        assert page.get_by_text("Модель создана", exact=True).count() == 0
        no_overflow(page)
        shot(page, f"harness_error_{width}_{theme}_{lang}.png")
        assert not errors, errors
        browser.close()
        print("ok harness_error", width, theme, lang, flush=True)
    finally:
        STATE["cad"] = CAD


def run_guest(p, theme, width):
    tag = f"{width}_{theme}"
    browser, page, mobile, errors = context(p, theme, width, authed=False)
    page.goto(BASE + "/lab")
    if mobile:
        page.get_by_role("button", name="Открыть панель").first.click()
    page.get_by_role("button", name="Новый объект").first.click()
    note = page.locator("[data-guest-create-note]")
    expect(note).to_be_visible()
    expect(note).to_have_text("Создавать объекты можно после входа — это бесплатно. Название сохранится, и создание продолжится после входа.")
    expect(page.get_by_label("Название объекта")).to_have_attribute("aria-describedby", "create-chat-guest")
    # У гостя нет объекта — нет и параметра в адресе
    assert "conversation=" not in page.url, page.url
    no_overflow(page)
    shot(page, f"t189_guest_{tag}.png")
    assert not errors, errors
    browser.close()
    print("ok guest", tag, flush=True)


def run_t191(p):
    browser, page, mobile, errors = context(p, "light", 1440, labels=True)
    mock = page.mock
    page.goto(BASE + "/lab?conversation=" + CONV)
    verdict = page.locator("[data-cad-verdict]").first
    expect(verdict).to_contain_text("Температура огневой стенки Twg:", timeout=20000)
    spec = page.get_by_role("complementary", name="Спецификация")
    # option_labels сервера важнее словаря фронта («керосин»)
    expect(spec.locator("li").filter(has_text="топливо").first).to_contain_text("керосин РГ-1", timeout=15000)
    expect(spec.locator("li").filter(has_text="окислитель").first).to_contain_text("кислород жидкий")
    for want in ("/capabilities", f"/conversations/{CONV}", f"/conversations/{CONV}/cad"):
        got = [lang for path, lang in mock.t191_langs if path == want]
        assert got and all(lang == "ru" for lang in got), (want, mock.t191_langs)
    shot(page, "t191_labels_1440_light_ru.png")
    # Смена языка в шапке: те же ручки перезапрашиваются с ?lang=en, название проверки и варианты — с сервера по-английски
    before = len(mock.t191_langs)
    page.get_by_role("button", name=re.compile("^Язык интерфейса")).first.click()
    expect(page.locator("[data-cad-verdict]").first).to_contain_text("Hot-gas wall temperature Twg:", timeout=20000)
    expect(page.locator("[data-cad-verdict]").first).to_contain_text("with a limit of")
    spec = page.get_by_role("complementary", name="Specification")
    expect(spec.locator("li").filter(has_text="Fuel").first).to_contain_text("RP-1 kerosene", timeout=15000)
    fresh = mock.t191_langs[before:]
    for want in ("/capabilities", f"/conversations/{CONV}", f"/conversations/{CONV}/cad"):
        assert (want, "en") in fresh, (want, fresh)
    shot(page, "t191_labels_1440_light_en.png")
    assert not errors, errors
    browser.close()
    print("ok t191", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run_lab(p, "light", 1440)
        run_lab(p, "dark", 1440)
        run_lab(p, "light", 390)
        run_lab(p, "dark", 390)
        run_lab(p, "light", 1440, "en")
        run_harness_error(p, "light", 1440)
        run_harness_error(p, "dark", 390, "en")
        run_guest(p, "light", 1440)
        run_guest(p, "dark", 390)
        run_t191(p)
    print("OK site_lab_p2")
