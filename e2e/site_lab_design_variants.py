"""B2 / T84 (zapusk #249, docs/spec_notes/B2_tz_note.md): «Показать варианты» под карточкой «Как я понял».

    BASE=http://localhost:4173 python3 -u e2e/site_lab_design_variants.py [OUT_DIR]

Мок по контракту #249 (GET …/design-variants, POST …/design-variants/{key}/apply, features.design_variants).
Карточка «Как я понял» — мок site_confirm_card.py (T80). Сценарии:
  legacy   — в /capabilities нет design_variants: кнопки нет, расчёт не запрашивается;
  off      — флаг в /capabilities есть, а ручка отвечает 404 (флаг сняли, диалог чужой): кнопка пропадает, ошибок нет;
  ready    — по клику GET ?draft_revision=3: сначала pending (повтор через 1,5 с), затем база и три варианта.
             Подписи по kind, «лучшие», изменения подписями полей без сырых ключей, масса «≈ X кг (оценка ±30 %)»,
             масса null — «не оценена», uncertainty_pct null — «погрешность не оценена», коксование null — «—»;
             material_T_pct null (= Twg_pct, #271) — строки нет; состояние материала — из change_display (#273).
             «Выбрать» → POST {draft_revision: 3}: ревизия 4, у поля «из варианта», в чате «Выбран вариант…»;
  stale    — POST 409 draft_revision_stale: сообщение, диалог перечитан;
             GET 409 — спиннер не остаётся: сообщение и «Повторить», диалог перечитан;
  empty    — ready и variants [] — причина сервера (ru) и перевод по смыслу (en), выбирать нечего;
  unavail  — unavailable — причина, без карточек;
  i18n     — en/zh без кириллицы в блоке; тёмная тема и 390 px без горизонтальной прокрутки.
Скриншоты: 1440 светлая/тёмная, 390 тёмная; en и zh.
"""
import copy
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_confirm_card as cc  # noqa: E402
from site_mock_api import USER, iso  # noqa: E402

BASE = cc.BASE
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/lab_design_variants")
OUT.mkdir(parents=True, exist_ok=True)
CONV = cc.CONV
CYR = re.compile("[А-Яа-яЁё]")


def mass(kg, pct=30, note=None):
    out = {"mass_kg": kg, "uncertainty_pct": pct, "method": "shell_v1", "basis": "оценка ±30 %: оболочка по контуру"}
    if note:
        out["uncertainty_note"] = note
    return out


def margins(twg, dp=72.3, sep=42.9, mat=None):
    # Как реальный бэкенд (zapusk #271): material_T_pct = null, когда это то же число, что Twg_pct
    return {"Twg_pct": twg, "Twc_coking_pct": None, "dp_pct": dp, "separation_pct": sep, "material_T_pct": mat}


# zapusk #273: change_display на языке запроса — как profile_display в спецификации
CU04 = {"ru": "CU-04 — EOS M 400, 80 мкм, старение на проводимость", "en": "CU-04 — EOS M 400, 80 µm, aged for conductivity",
        "zh": "CU-04 — EOS M 400，80 µm，导电性时效"}


BASE_ROW = {"key": "base", "kind": "base", "label": "Как задано", "change": {}, "status": "ok", "reason": "проходит",
            "isp_vac_s": 314.7, "mass": mass(3.47), "margins": margins(21.5), "metrics": {}, "fails": [], "flags": []}
VARIANTS = [
    {"key": "v1", "kind": "isp", "label": "Больше Isp", "change": {"expansion_ratio": 16.6}, "status": "ok",
     "why": "Isp 328 с (+13); масса ≈ 5.34 кг (+54 %); тепловой запас 8 %", "reason": "проходит",
     "isp_vac_s": 327.9, "mass": mass(5.34), "margins": margins(8.0, sep=5.2, mat=12.0), "metrics": {}},
    {"key": "v2", "kind": "light", "label": "Легче", "change": {"Pc_MPa": 9.6}, "status": "warn",
     "why": "Isp 316 с (+1); масса ≈ 2.6 кг (−25 %)", "reason": "тепловой запас мал",
     # zapusk #272: «Легче» всегда с оценённой массой меньше базы
     "isp_vac_s": 316.1, "mass": mass(2.6), "margins": margins(4.1, dp=40.0), "metrics": {}},
    {"key": "v3", "kind": "margin", "label": "С запасом", "change": {"Pc_MPa": 4.5, "material_profile_id": "CU-04", "film_cooling_pct": 30},
     "status": "ok", "why": "тепловой запас 38 %", "reason": "проходит",
     "isp_vac_s": 309.0, "mass": mass(3.9, None, "не оценена"), "margins": margins(38.0), "metrics": {}},
]


def body(revision, status="ready", variants=None, reason=None, base=True, lang="ru", display=True):
    rows = copy.deepcopy(VARIANTS if variants is None else variants)
    for row in rows:
        code = row["change"].get("material_profile_id")
        row["change_display"] = {"material_profile_id": CU04[lang]} if display and code == "CU-04" else {}
        if not display:
            row.pop("change_display")
    return {"schema": "zapusk.design_variants/1", "status": status, "reason": reason, "draft_revision": revision, "estimate": True,
            "base": copy.deepcopy(BASE_ROW) if base and status == "ready" else None,
            "variants": rows,
            "best": {"isp": "v1", "mass": "v2", "margin": "v3"} if (variants is None and status == "ready") else {},
            "free_fields": ["OF_ratio", "Pc_MPa", "expansion_ratio", "material_profile_id", "film_cooling_pct"],
            "candidates_checked": 8, "elapsed_s": 2.8}


class Mock(cc.CardMock):
    def __init__(self, features=None, mode="ready", pending=1, apply_mode="ok", get_stale=0, advance=False):
        super().__init__()
        self.advance = advance
        self.get_stale = get_stale
        self.features = features
        self.mode = mode
        self.pending = pending
        self.apply_mode = apply_mode
        self.calls = []
        self.conv_gets = 0

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        if path == "/capabilities":
            return self.ok(route, {**cc.CAPS, **({"features": self.features} if self.features is not None else {})})
        if path == f"/conversations/{CONV}" and req.method == "GET":
            self.conv_gets += 1
        if path == f"/conversations/{CONV}/design-variants":
            self.calls.append(("get", q))
            if self.mode == "off":
                return route.fulfill(status=404, content_type="application/json", body=json.dumps({"detail": "Not Found"}))
            rev = int(q.get("draft_revision", self.state["revision"]))
            if rev != self.state["revision"]:
                return self.err(route, 409, "draft_revision_stale", "draft_revision is stale")
            if self.get_stale > 0:  # ревизия успела смениться и вернулась (гонка) — 409 на GET
                self.get_stale -= 1
                return self.err(route, 409, "draft_revision_stale", "draft_revision is stale")
            if self.advance:  # черновик ушёл вперёд (правка в другой вкладке): 409 с состоянием диалога, как в #249
                self.advance = False
                fresh_card = {**copy.deepcopy(self.state["confirm_card"]), "revision": rev + 1}
                self.state = cc.draft(rev + 1, fresh_card)
                return route.fulfill(status=409, content_type="application/json", body=json.dumps(
                    {"detail": {"code": "draft_revision_stale", "message": "draft_revision is stale", "draft": self.state, "generation": {}}}, ensure_ascii=False))
            if self.pending > 0:
                self.pending -= 1
                return self.ok(route, {**body(rev, "pending", [], "варианты считаются"), "base": None})
            if self.mode == "empty":
                return self.ok(route, body(rev, variants=[], reason="все параметры, которые можно менять, заданы вами — других вариантов нет"))
            if self.mode == "unavailable":
                return self.ok(route, body(rev, "unavailable", [], "варианты появятся, когда в черновике будут топливо, материал и Pc"))
            if self.mode == "legacy_nomass":   # бэкенд до #273 (нет change_display) и вариант без массы
                rows = copy.deepcopy(VARIANTS)
                rows[0]["mass"] = mass(None, None)
                return self.ok(route, {**body(rev, variants=rows, display=False), "best": {"isp": "v1", "margin": "v3"}})
            return self.ok(route, body(rev, lang=q.get("lang", "ru")))
        m = re.fullmatch(rf"/conversations/{CONV}/design-variants/([^/]+)/apply", path)
        if m and req.method == "POST":
            data = json.loads(req.post_data or "{}")
            self.calls.append(("apply", m.group(1), data))
            if self.apply_mode == "stale":
                self.apply_mode = "ok"
                return self.err(route, 409, "draft_revision_stale", "draft_revision is stale")
            if data.get("draft_revision") != self.state["revision"]:
                return self.err(route, 409, "draft_revision_stale", "draft_revision is stale")
            row = next(v for v in VARIANTS if v["key"] == m.group(1))
            new_card = copy.deepcopy(self.state["confirm_card"])
            rev = self.state["revision"] + 1
            new_card["revision"] = rev
            for f in new_card["fields"]:
                if f["key"] in row["change"]:
                    f.update(value=row["change"][f["key"]], si_value=row["change"][f["key"]], display=f"{row['change'][f['key']]:g}".replace(".", ","),
                             source_text=None, origin="variant", level="ok", message=None)
            state = cc.draft(rev, new_card)
            state["confirmed_fields"] = self.state["confirmed_fields"]
            self.state = state
            now = datetime.now(timezone.utc) + timedelta(seconds=1)
            self.messages.append({"id": f"m-{len(self.messages) + 1}", "conversation_id": CONV, "role": "assistant",
                                  "content": f"Выбран вариант «{row['label']}»: степень расширения 16,6.", "cad_state_id": None,
                                  "has_model_params": False, "created_at": iso(now)})
            return self.ok(route, {"draft": state, "generation": {}, "applied": {"key": row["key"], "kind": row["kind"], "label": row["label"], "change": row["change"],
                                                                                  "change_display": {}}})
        return super().handle(route)


def open_page(browser, mock, lang="ru", theme="light", width=1440):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale={"ru": "ru-RU", "en": "en-US", "zh": "zh-CN"}[lang],
                              timezone_id="Europe/Moscow", device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=" + CONV)
    expect(cc.cc(page)).to_be_visible(timeout=15000)
    return page, errors


def block(page):
    return page.locator("[data-design-variants]")


def toggle(page, name="Показать варианты"):
    return block(page).get_by_role("button", name=name, exact=True)


def ok_unmatched(mock):
    return [u for u in mock.unmatched if not u[1].startswith(("/ideas", "/listings", "/notifications", "/knowledge", "/trial", "/conversations/c-chamber/launch"))]


def no_hscroll(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "горизонтальная прокрутка"


def shot(page, name):
    block(page).evaluate("e => e.scrollIntoView({block: 'start'})")
    page.mouse.move(1, 1)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / name))


def card(page, key):
    return block(page).locator(f"[data-variant-key='{key}']")


def run_ru(browser):
    # legacy: сервер без поля design_variants — кнопки нет, расчёт не запрашивается
    mock = Mock(features={"chat_attach": False})
    page, errors = open_page(browser, mock)
    page.wait_for_timeout(1200)
    expect(block(page)).to_have_count(0)
    assert not mock.calls, mock.calls
    assert not errors and not ok_unmatched(mock), (errors, mock.unmatched)
    page.context.close()
    print("OK legacy")

    # off: флаг в /capabilities, ручка 404 — кнопка исчезает без ошибки
    mock = Mock(features={"design_variants": True}, mode="off")
    page, errors = open_page(browser, mock)
    toggle(page).click()
    expect(block(page)).to_have_count(0, timeout=5000)
    expect(page.get_by_role("alert")).to_have_count(0)
    assert [c[0] for c in mock.calls] == ["get"], mock.calls
    assert not errors, errors
    page.context.close()
    print("OK off: 404 прячет кнопку")

    # ready: pending → ready; сравнение и выбор
    mock = Mock(features={"design_variants": True}, pending=1)
    page, errors = open_page(browser, mock)
    expect(toggle(page)).to_be_visible()
    assert not mock.calls, "расчёт не должен стартовать без клика"
    toggle(page).click()
    expect(block(page).get_by_role("status")).to_contain_text("Считаю варианты…")
    expect(card(page, "v1")).to_be_visible(timeout=8000)
    gets = [c for c in mock.calls if c[0] == "get"]
    assert len(gets) == 2 and all(c[1] == {"draft_revision": "3", "lang": "ru"} for c in gets), mock.calls
    expect(card(page, "base")).to_contain_text("Как задано")
    expect(card(page, "base")).to_contain_text("текущий черновик")
    expect(card(page, "base").get_by_role("button")).to_have_count(0)
    expect(card(page, "v1").locator("h4")).to_have_text("Больше Isp")
    expect(card(page, "v1")).to_contain_text("наибольший Isp")
    expect(card(page, "v1").locator("[data-variant-change]")).to_have_text("Степень расширения сопла: 16,6")
    expect(card(page, "v1").locator("[data-metric='isp']")).to_have_text("327,9 с(+13,2)")
    expect(card(page, "v1").locator("[data-metric='mass']")).to_contain_text("≈ 5,34 кг")
    expect(card(page, "v1").locator("[data-metric='mass']")).to_contain_text("(+54 %)")
    expect(card(page, "v1").locator("[data-metric='mass']")).to_contain_text("оценка ±30 %")
    expect(card(page, "v1").locator("[data-metric='coking']")).to_have_text("—")
    expect(card(page, "v1").locator("[data-metric='separation']")).to_have_text("5,2 %")
    expect(card(page, "v2")).to_contain_text("легче всех")
    expect(card(page, "v2")).to_contain_text("с оговорками")
    expect(card(page, "v2").locator("[data-metric='mass']")).to_contain_text("≈ 2,6 кг")
    expect(card(page, "v2").locator("[data-metric='mass']")).to_contain_text("25 %")
    expect(card(page, "v2").locator("[data-variant-change]")).to_have_text("Давление в камере: 9,6 МПа")
    expect(card(page, "v3").locator("[data-variant-change]")).to_have_text(
        "Давление в камере: 4,5 МПа; состояние материала: CU\u201104 — EOS M 400, 80 мкм, старение на проводимость; завеса 30 % горючего")
    # «Запас по T материала»: null (то же, что «по стенке») — строки нет; своё число — есть
    expect(card(page, "v1").locator("[data-metric='material_T']")).to_have_text("12 %")
    for key in ("base", "v2", "v3"):
        expect(card(page, key).locator("[data-metric='material_T']")).to_have_count(0)
        assert "Запас по T материала" not in card(page, key).inner_text(), key
    assert all(c[1].get("lang") == "ru" for c in mock.calls if c[0] == "get"), mock.calls
    expect(card(page, "v3").locator("[data-metric='mass']")).to_contain_text("погрешность не оценена")
    assert "±0" not in card(page, "v3").inner_text() and "±30" not in card(page, "v3").inner_text()
    for raw in ("expansion_ratio", "Pc_MPa", "material_profile_id", "film_cooling_pct", "undefined", "NaN"):
        assert raw not in block(page).inner_text(), raw
    shot(page, "b2-ready-ru-1440-light.png")
    card(page, "v1").get_by_role("button", name="Выбрать этот вариант").click()
    expect(cc.cc(page)).to_contain_text("Ревизия 4", timeout=8000)
    applies = [c for c in mock.calls if c[0] == "apply"]
    assert applies == [("apply", "v1", {"draft_revision": 3})], mock.calls
    row = cc.cc(page).locator("[data-field-key='expansion_ratio']")
    expect(row).to_contain_text("из варианта")
    expect(page.get_by_text("Выбран вариант «Больше Isp»")).to_be_visible(timeout=8000)
    expect(toggle(page)).to_be_visible()  # новая ревизия — блок свёрнут
    page.wait_for_timeout(300)
    shot(page, "b2-applied-ru-1440-light.png")
    assert not errors and not ok_unmatched(mock), (errors, mock.unmatched)
    page.context.close()
    print("OK ready: pending → ready, сравнение, выбор v1 → ревизия 4")

    # stale: POST 409 — сообщение и перечитанный диалог
    mock = Mock(features={"design_variants": True}, pending=0, apply_mode="stale")
    page, errors = open_page(browser, mock)
    toggle(page).click()
    expect(card(page, "v2")).to_be_visible(timeout=8000)
    before = mock.conv_gets
    card(page, "v2").get_by_role("button", name="Выбрать этот вариант").click()
    expect(block(page).get_by_role("status")).to_contain_text("Черновик изменился. Варианты посчитаем для новой ревизии.")
    page.wait_for_timeout(800)
    assert mock.conv_gets > before, (before, mock.conv_gets)
    assert not errors, errors
    page.context.close()
    print("OK stale: 409 при выборе")

    # stale на GET (ревью #289): спиннер не остаётся — сообщение и «Повторить», диалог перечитан
    mock = Mock(features={"design_variants": True}, pending=0, get_stale=1)
    page, errors = open_page(browser, mock)
    before = mock.conv_gets
    toggle(page).click()
    alert = block(page).locator("[data-variants-error='stale']")
    expect(alert).to_contain_text("Черновик изменился. Варианты посчитаем для новой ревизии.", timeout=8000)
    expect(block(page).get_by_text("Считаю варианты…")).to_have_count(0)
    page.wait_for_timeout(800)
    assert mock.conv_gets > before, (before, mock.conv_gets)
    alert.get_by_role("button", name="Повторить").click()
    expect(card(page, "v1")).to_be_visible(timeout=8000)
    expect(block(page).locator("[data-variants-error]")).to_have_count(0)
    assert [c[0] for c in mock.calls] == ["get", "get"], mock.calls
    assert not errors, errors
    page.context.close()
    print("OK stale GET: сообщение и «Повторить»")

    # stale GET со свежим черновиком в теле 409 (ревью #289): карточка сразу на новой ревизии, повтор без второго 409
    mock = Mock(features={"design_variants": True}, pending=0, advance=True)
    page, errors = open_page(browser, mock)
    toggle(page).click()
    expect(cc.cc(page)).to_contain_text("Ревизия 4", timeout=8000)
    toggle(page).click()
    expect(card(page, "v1")).to_be_visible(timeout=8000)
    gets = [c[1].get("draft_revision") for c in mock.calls if c[0] == "get"]
    assert gets == ["3", "4"], mock.calls
    assert not errors, errors
    page.context.close()
    print("OK stale GET: свежий черновик из 409, повтор с ревизией 4")

    # empty: честное «других вариантов нет»
    mock = Mock(features={"design_variants": True}, mode="empty", pending=0)
    page, errors = open_page(browser, mock)
    toggle(page).click()
    expect(block(page).locator("[data-variants-reason]")).to_have_text("все параметры, которые можно менять, заданы вами — других вариантов нет")
    expect(card(page, "base")).to_be_visible()
    expect(block(page).get_by_role("button", name="Выбрать этот вариант")).to_have_count(0)
    page.context.close()
    print("OK empty")

    # unavailable
    mock = Mock(features={"design_variants": True}, mode="unavailable", pending=0)
    page, errors = open_page(browser, mock)
    toggle(page).click()
    expect(block(page).locator("[data-variants-reason]")).to_contain_text("варианты появятся")
    expect(block(page).locator("[data-variant-key]")).to_have_count(0)
    page.context.close()
    print("OK unavailable")

    # бэкенд до #273 / вариант без массы: код состояния вместо названия, «не оценена», без «легче всех»
    mock = Mock(features={"design_variants": True}, mode="legacy_nomass", pending=0)
    page, errors = open_page(browser, mock)
    toggle(page).click()
    expect(card(page, "v1")).to_be_visible(timeout=8000)
    expect(card(page, "v1").locator("[data-metric='mass']")).to_have_text("не оценена")
    expect(card(page, "v1")).not_to_contain_text("легче всех")
    expect(card(page, "v3").locator("[data-variant-change]")).to_have_text(
        "Давление в камере: 4,5 МПа; состояние материала: CU\u201104; завеса 30 % горючего")
    assert not errors, errors
    page.context.close()
    print("OK legacy без change_display, масса не оценена")


def run_i18n(browser):
    for lang, show, empty in (("en", "Show variants", "All parameters that variants may change were set by you."),
                              ("zh", "显示方案", "方案可更改的参数均由您设定。")):
        mock = Mock(features={"design_variants": True}, pending=0)
        page, errors = open_page(browser, mock, lang=lang)
        toggle(page, show).click()
        expect(card(page, "v3")).to_be_visible(timeout=8000)
        text = block(page).inner_text()
        assert not CYR.search(text), (lang, CYR.findall(text), text)
        assert CU04[lang].replace("CU-04", "CU\u201104") in card(page, "v3").locator("[data-variant-change]").inner_text(), lang
        assert all(c[1].get("lang") == lang for c in mock.calls if c[0] == "get"), mock.calls
        shot(page, f"b2-ready-{lang}-1440-light.png")
        page.context.close()
        mock = Mock(features={"design_variants": True}, mode="empty", pending=0)
        page, errors = open_page(browser, mock, lang=lang)
        toggle(page, show).click()
        expect(block(page).locator("[data-variants-reason]")).to_contain_text(empty)
        assert not CYR.search(block(page).inner_text()), lang
        assert not errors, errors
        page.context.close()
        print(f"OK i18n {lang}")
    for theme, width in (("dark", 1440), ("dark", 390)):
        mock = Mock(features={"design_variants": True}, pending=0)
        page, errors = open_page(browser, mock, theme=theme, width=width)
        toggle(page).click()
        expect(card(page, "v3")).to_be_visible(timeout=8000)
        no_hscroll(page)
        shot(page, f"b2-ready-ru-{width}-{theme}.png")
        if width < 600:
            card(page, "v3").evaluate("e => e.scrollIntoView({block: 'start'})")
            page.wait_for_timeout(200)
            page.screenshot(path=str(OUT / f"b2-ready-ru-{width}-{theme}-v3.png"))
        assert not errors, errors
        page.context.close()
        print(f"OK {theme} {width}")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(args=cc.ARGS)
        try:
            run_ru(browser)
            run_i18n(browser)
        finally:
            browser.close()
    print("ALL OK")
