"""T187: прогресс/ETA FEM, вердикт «прочность + тепло», выбор при 409 material_profile_mismatch.

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_fem_progress_thermal.py [OUT_DIR]

Контракт — zapusk T187 (бэкенд, PR в dev):
  POST /conversations/{id}/cad/{v}/fem с профилем не как у теплового расчёта → 409 detail
  {code: material_profile_mismatch, message, material, thermal_profile_id, requested_profile_id,
   thermal_profile_compatible, recompute_available: false, hint}; повтор с thermal_profile_id → 202.
  FemRun.progress: {step,total,label, elapsed_s, eta_s|null, eta_note, stalled, timeout_s};
  FemRun.summary: passes (итог), strength_passes, thermal {passes, T_wall_K, max_design_T_K, profile_id}.
Сценарии:
  mismatch — вместо ошибки окно: кнопка «Запустить с профилем теплового расчёта (IN-01)» и подсказка про спецификацию,
             второй кнопки (пересчёт тепла) нет; клик → POST с IN-01 → карточка: этап, «Идёт …»,
             «оценка появится после первых прогонов», предел 30 мин; затем итог: «Итог FEM: не проходит»,
             прочность σmax ≤ [σ], перегрев 1591 K > 1033 K (1440/390, светлая/тёмная);
  incompatible — тепловой профиль к сплаву не подходит: только подсказка и «Отмена»;
  eta      — с историей: «осталось ≈ 9 мин 35 с» и бейдж «нет новых записей в журнале расчёта» (390, тёмная);
  old      — прогон до T187 (нет strength_passes/thermal): прежняя строка «Прочностной критерий выполнен»;
  en       — подписи переведены.
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_fem_profile import PRO, no_overflow  # noqa: E402
from site_mock_api import ago  # noqa: E402
from site_trial_free import BASE, TrialMock, context  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/fem_progress_thermal")
OUT.mkdir(parents=True, exist_ok=True)
HINT = ("Чтобы считать с другим состоянием материала, смените его в спецификации: напишите в чате Лаборатории, например, "
        "«состояние материала стенки IN-02». Лаборатория пересоберёт версию вместе с тепловым расчётом, затем запустите FEM "
        "для новой версии.")


def mismatch(compatible=True):
    return {"code": "material_profile_mismatch", "material": "Inconel718", "thermal_profile_id": "IN-01" if compatible else "CU-02",
            "requested_profile_id": "IN-02" if compatible else None, "thermal_profile_compatible": compatible,
            "recompute_available": False, "field": "material_profile_id", "hint": HINT,
            "message": ("Тепловой расчёт этой версии сделан для профиля IN-01, а для FEM выбран IN-02. Вердикт по двум разным "
                        "состояниям материала был бы противоречивым, поэтому расчёт не запущен.") if compatible else
                       ("Тепловой расчёт этой версии сделан для CU-02, а CAD — из Inconel718: профиль теплового расчёта к сплаву "
                        "CAD не подходит. Расчёт не запущен. " + HINT)}


PROGRESS_NEW = {"step": 3, "total": 5, "label": "Решатель CalculiX", "elapsed_s": 312, "eta_s": None,
                "eta_note": "оценка появится после первых прогонов", "stalled": False, "timeout_s": 1800}
PROGRESS_ETA = {**PROGRESS_NEW, "eta_s": 575, "eta_note": None, "stalled": True,
                "eta_basis": "медиана 5 последних успешных прогонов: 887 с"}
SUMMARY_A2 = {"max_stress_mpa": 137, "limit_stress_mpa": 528, "duration_s": 852, "passes": False, "strength_passes": True,
              "thermal": {"passes": False, "fails": ["material_above_max_design_T"], "T_wall_K": 1591, "max_design_T_K": 1033,
                          "profile_id": "IN-01"},
              "text": ("НЕ проходит: перегрев стенки 1591 K > 1033 K (тепловой расчёт, IN-01). Прочность без учёта нагрева: "
                       "σmax 137 МПа ≤ [σ] 528 МПа при 20 °C. Правок: 0.")}


class Mock(TrialMock):
    def __init__(self, first, progress=PROGRESS_NEW, run=None):
        super().__init__("pro")
        self.first, self.progress, self.posts = first, progress, []
        self.runs = [run] if run else []

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        m = re.fullmatch(r"/conversations/([^/]+)/cad/(\d+)/fem", path)
        if m and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.posts.append(body)
            if self.first is not None and body.get("material_profile_id") != self.first.get("thermal_profile_id"):
                return route.fulfill(status=409, content_type="application/json",
                                     body=json.dumps({"detail": self.first}, ensure_ascii=False))
            self.runs = [{"id": "fem-1", "conversation_id": m.group(1), "version": int(m.group(2)), "run_id": "r-1",
                          "status": "running", "created_at": ago(seconds=312), "progress": self.progress}]
            return route.fulfill(status=202, content_type="application/json",
                                 body=json.dumps({"job_id": "job-fem-1", "conversation_id": m.group(1), "fem_run_id": "fem-1",
                                                  "version": int(m.group(2)), "status": "queued"}))
        if re.fullmatch(r"/conversations/[^/]+/fem", path):
            return self.ok(route, {"items": self.runs})
        if path == "/fem/runs/fem-1":
            return self.ok(route, self.runs[0])
        return super().handle(route)


def open_lab(p, mock, theme="light", width=1440, lang="ru"):
    browser, page, _mobile, errors = context(p, theme, width, user=PRO, lang=lang)
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    return browser, page, errors


def fem_button(page):
    button = page.locator("button").filter(has_text=re.compile(r"Запустить FEM|Run FEM|运行 FEM")).first
    expect(button).to_be_enabled(timeout=20000)
    return button


def shot(page, name):
    page.mouse.move(1, 1)
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / name))


def card(page):
    return page.locator('li[aria-label^="FEM CAD v"]').first


def run_mismatch(p, theme, width):
    mock = Mock(mismatch(True))
    browser, page, errors = open_lab(p, mock, theme, width)
    fem_button(page).click()
    box = page.locator("[data-fem-profile-mismatch]")
    expect(box).to_be_visible(timeout=10000)
    expect(page.get_by_text("Не удалось подтвердить запуск FEM")).to_have_count(0)
    expect(box).to_contain_text("Профиль материала FEM и теплового расчёта · CAD v")
    expect(box).to_contain_text("для FEM выбран IN-02")
    expect(box.locator("[data-fem-mismatch-hint]")).to_contain_text("смените его в спецификации")
    expect(box.get_by_role("button")).to_have_count(2)  # запуск с IN-01 и «Отмена»; пересчёта тепла в API нет
    run = box.get_by_role("button", name="Запустить с профилем теплового расчёта (IN-01)")
    expect(run).to_be_enabled()
    no_overflow(page)
    shot(page, f"T187-fem_mismatch_{width}_{theme}.png")
    run.click()
    expect(box).to_have_count(0, timeout=10000)
    assert mock.posts == [{}, {"material_profile_id": "IN-01"}], mock.posts
    progress = card(page).locator("[data-fem-progress]")
    expect(progress).to_be_visible(timeout=10000)
    expect(progress).to_contain_text("Этап 3 из 5: Решатель CalculiX")
    expect(progress).to_contain_text("Идёт 5 мин 12 с")
    expect(progress.locator("[data-fem-eta]")).to_have_text("оценка появится после первых прогонов")
    expect(progress).to_contain_text("предел 30 мин")
    expect(progress.locator("[data-fem-stalled]")).to_have_count(0)
    progress.scroll_into_view_if_needed()
    no_overflow(page)
    shot(page, f"T187-fem_progress_{width}_{theme}.png")
    mock.runs = [{**mock.runs[0], "status": "ok", "progress": None, "finished_at": ago(seconds=1), "summary": SUMMARY_A2}]
    verdict = card(page).locator("[data-fem-verdict]")
    expect(verdict).to_be_visible(timeout=15000)
    expect(verdict).to_contain_text("Итог FEM: не проходит")
    expect(verdict.locator("[data-fem-verdict-strength]")).to_have_text("Прочность при 20 °C: σmax ≤ [σ]")
    expect(verdict.locator("[data-fem-verdict-thermal]")).to_have_text("Тепловой расчёт (IN-01): перегрев стенки 1591 K > 1033 K")
    expect(card(page)).not_to_contain_text("Прочностной критерий выполнен")
    expect(card(page).locator("[data-fem-progress]")).to_have_count(0)
    verdict.scroll_into_view_if_needed()
    no_overflow(page)
    shot(page, f"T187-fem_verdict_{width}_{theme}.png")
    assert not errors, errors
    browser.close()


def run_incompatible(p):
    mock = Mock(mismatch(False))
    browser, page, errors = open_lab(p, mock)
    fem_button(page).click()
    box = page.locator("[data-fem-profile-mismatch]")
    expect(box).to_be_visible(timeout=10000)
    expect(box.get_by_role("button")).to_have_count(1)
    expect(box.get_by_role("button", name="Отмена")).to_be_visible()
    expect(box.locator("[data-fem-mismatch-hint]")).to_contain_text("спецификации")
    shot(page, "T187-fem_mismatch_incompatible_1440_light.png")
    box.get_by_role("button", name="Отмена").click()
    expect(box).to_have_count(0)
    assert mock.posts == [{}], mock.posts
    assert not errors, errors
    browser.close()


def run_eta(p):
    mock = Mock(None, PROGRESS_ETA)
    browser, page, errors = open_lab(p, mock, "dark", 390)
    fem_button(page).click()
    progress = card(page).locator("[data-fem-progress]")
    expect(progress).to_be_visible(timeout=10000)
    expect(progress.locator("[data-fem-eta]")).to_have_text("осталось ≈ 9 мин 35 с")
    expect(progress.locator("[data-fem-stalled]")).to_have_text("нет новых записей в журнале расчёта")
    progress.scroll_into_view_if_needed()
    no_overflow(page)
    shot(page, "T187-fem_eta_stalled_390_dark.png")
    assert not errors, errors
    browser.close()


def run_old(p):
    old = {"id": "fem-1", "conversation_id": "x", "version": 1, "run_id": "r-1", "status": "ok", "created_at": ago(seconds=900),
           "finished_at": ago(seconds=60), "summary": {"max_stress_mpa": 137, "limit_stress_mpa": 528, "passes": True,
                                                       "text": "σmax=137 МПа, [σ]=528, проходит, правок: 0"}}
    mock = Mock(None, run=old)
    browser, page, errors = open_lab(p, mock)
    expect(card(page)).to_be_visible(timeout=20000)
    expect(card(page)).to_contain_text("Прочностной критерий выполнен")
    expect(card(page).locator("[data-fem-verdict]")).to_have_count(0)
    assert not errors, errors
    browser.close()


def run_en(p):
    mock = Mock(mismatch(True))
    browser, page, errors = open_lab(p, mock, "light", 1440, "en")
    fem_button(page).click()
    box = page.locator("[data-fem-profile-mismatch]")
    expect(box).to_be_visible(timeout=10000)
    expect(box).to_contain_text("FEM and thermal analysis material profile")
    expect(box).to_contain_text("was selected for FEM")
    box.get_by_role("button", name="Run with the thermal analysis profile (IN-01)").click()
    expect(card(page).locator("[data-fem-eta]")).to_have_text("an estimate will appear after the first runs", timeout=10000)
    shot(page, "T187-fem_progress_en_1440_light.png")
    # просроченная ETA: свой перевод, а не «после первых прогонов»
    mock.runs = [{**mock.runs[0], "progress": {**PROGRESS_NEW, "eta_note": "расчёт идёт дольше обычного, оценка уточняется"}}]
    expect(card(page).locator("[data-fem-eta]")).to_have_text("taking longer than usual, refining the estimate", timeout=15000)
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run_mismatch(p, theme, width)
        run_incompatible(p)
        run_eta(p)
        run_old(p)
        run_en(p)
    print("ok", OUT)
