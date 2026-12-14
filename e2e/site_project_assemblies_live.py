"""P3 «Сборки» против настоящего API (zapusk#205, ab71e3b), без моков. В CI не входит: нужен поднятый бэкенд, чистая БД
и сид CAD — LLM не вызывается, версии CAD кладутся напрямую в cad_states (как в tests/test_p3_assemblies.py).

Запуск (бэкенд на :8099, фронт собран с VITE_PROJECTS_ENABLED=1 VITE_API_URL=http://localhost:8099/v1):
    P1_API=http://localhost:8099/v1 SITE_E2E_URL_PROJECTS=http://localhost:4178 \\
    P3_SEED="python /path/seed.py" python3 e2e/site_project_assemblies_live.py [OUT]
P3_SEED <conversation_id> <version> <size_mm> — добавляет версию CAD (кубик size мм) диалогу.

Сценарий: владелец A, инженер B, наблюдатель C.
1. A: сборка через интерфейс — две детали, смещение и поворот; сервер принял матрицу 4×4 (по строкам), превью из манифеста.
2. Другой участник (A через API) меняет сборку — 409 assembly_revision_conflict, «Перечитать», повторное сохранение.
3. B добавляет свою деталь через API, затем отзывает свой объект — деталь missing, в списке «недоступно: 1».
4. C (viewer): только просмотр; PATCH от C — 403.
5. Журнал: assembly.created / updated / part_missing с реальными details.
"""
from __future__ import annotations

import math
import os
import shlex
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_projects_live import BASE, call, new_page, register  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/project_assemblies_live")
OUT.mkdir(parents=True, exist_ok=True)
SEED = shlex.split(os.environ.get("P3_SEED", "python3 seed_cad.py"))


def shot(page, name):
    page.wait_for_timeout(400)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=False)
    print("saved", OUT / f"{name}.png")


def seed(cid, version, size):
    subprocess.run([*SEED, cid, str(version), str(size)], check=True)


def close(a, b):
    return all(math.isclose(x, y, abs_tol=1e-9) for x, y in zip(a, b))


def main():
    a, b, c = register("a.smirnov"), register("k.petrova"), register("o.ivanova")
    _, chamber = call("POST", "/conversations", a["token"], {"title": "Камера сгорания P3"})
    _, nozzle = call("POST", "/conversations", a["token"], {"title": "Сопло P3"})
    _, bolt = call("POST", "/conversations", b["token"], {"title": "Крепёж B"})
    seed(chamber["id"], 1, 10)
    seed(chamber["id"], 2, 20)
    seed(nozzle["id"], 1, 8)
    seed(bolt["id"], 1, 4)
    _, project = call("POST", "/projects", a["token"], {"title": "Двигатель РД-1, сборки"})
    pid = project["id"]
    call("POST", f"/projects/{pid}/members", a["token"], {"handle": b["handle"], "role": "engineer"})
    call("POST", f"/projects/{pid}/members", a["token"], {"handle": c["handle"], "role": "viewer"})
    for conv in (chamber, nozzle):
        call("POST", f"/projects/{pid}/objects", a["token"], {"object_id": conv["id"]})
    call("POST", f"/projects/{pid}/objects", b["token"], {"object_id": bolt["id"]})

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])

        # 1. A: сборка через интерфейс
        page, errors = new_page(browser, a)
        page.goto(BASE + f"/projects/{pid}?tab=objects")
        expect(page.locator("[data-action=new-assembly]")).to_be_visible(timeout=15000)
        page.locator("[data-action=new-assembly]").click()
        form = page.get_by_test_id("assembly-form")
        form.get_by_label("Название сборки").fill("Камера с соплом")
        form.locator("[data-action=add-part]").click()
        form.locator("[data-action=add-part]").click()
        r0, r1 = form.locator("[data-part-row='0']"), form.locator("[data-part-row='1']")
        r0.locator("[data-field=object]").select_option(chamber["id"])
        r1.locator("[data-field=object]").select_option(nozzle["id"])
        r1.locator("[data-field=version]").fill("1")
        r1.locator("[data-field=z]").fill("-8")
        r1.locator("[data-field=rx]").fill("180")
        r1.locator("[data-field=rz]").fill("90")
        r1.locator("[data-field=quantity]").fill("2")
        form.locator("[data-action=save-assembly]").click()
        card = page.get_by_test_id("assembly-card")
        expect(card).to_have_attribute("data-mode", "view", timeout=15000)
        expect(card.locator("#assembly-card-title")).to_have_text("Камера с соплом")
        aid = page.url.rstrip("/").split("/")[-1]
        _, asm = call("GET", f"/projects/{pid}/assemblies/{aid}", a["token"])
        assert asm["revision"] == 1 and len(asm["parts"]) == 2, asm
        p0, p1 = asm["parts"]
        assert p0["object_id"] == chamber["id"] and p0["version"] is None and p0["quantity"] == 1, p0
        assert close(p0["transform"], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), p0
        # R = Rz(90)·Rx(180), строки матрицы: сначала поворот вокруг X, затем Z
        assert close(p1["transform"], [0, 1, 0, 0, 1, 0, 0, 0, 0, 0, -1, -8, 0, 0, 0, 1]), p1
        assert p1["version"] == 1 and p1["quantity"] == 2, p1
        _, pre = call("GET", f"/projects/{pid}/assemblies/{aid}/preview", a["token"])
        assert [x["status"] for x in pre["parts"]] == ["ok", "ok"], pre
        assert [x["version"] for x in pre["parts"]] == [2, 1], pre
        expect(card.get_by_test_id("assembly-viewer")).to_have_attribute("data-status", "ready", timeout=30000)
        rows = card.get_by_test_id("assembly-parts").locator("li[data-part]")
        expect(rows).to_have_count(2)
        expect(rows.nth(0)).to_contain_text("версия 2")
        expect(rows.nth(1)).to_contain_text("×2")
        shot(page, "p3_live_assembly")
        print("OK 1: сборка через интерфейс — матрица 4×4 принята сервером, превью из манифеста и preview-mesh деталей")

        # 2. Конфликт revision
        card.locator("[data-action=edit-assembly]").click()
        card.get_by_label("Описание").fill("Правка A в браузере")
        call("PATCH", f"/projects/{pid}/assemblies/{aid}", a["token"], {"revision": 1, "title": "Камера с соплом (из другой вкладки)"})
        card.locator("[data-action=save-assembly]").click()
        conflict = card.get_by_test_id("assembly-conflict")
        expect(conflict).to_contain_text("Сборку изменил другой участник", timeout=15000)
        shot(page, "p3_live_conflict")
        conflict.locator("[data-action=reread]").click()
        expect(conflict).to_have_count(0)
        expect(card.get_by_label("Название сборки")).to_have_value("Камера с соплом (из другой вкладки)")
        card.get_by_label("Описание").fill("Правка A в браузере")
        card.locator("[data-action=save-assembly]").click()
        expect(card).to_have_attribute("data-mode", "view", timeout=15000)
        _, asm = call("GET", f"/projects/{pid}/assemblies/{aid}", a["token"])
        assert asm["revision"] == 3 and asm["description"] == "Правка A в браузере", asm
        assert [x["part_id"] for x in asm["parts"]] == [p0["part_id"], p1["part_id"]], asm
        print("OK 2: 409 assembly_revision_conflict — «Перечитать», повторное сохранение, part_id сохранились")

        # 3. Деталь B, затем B отзывает свой объект
        parts = [{k: x[k] for k in ("part_id", "object_id", "version", "transform", "quantity")} for x in asm["parts"]]
        parts.append({"object_id": bolt["id"], "version": None, "transform": [1, 0, 0, 30, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], "quantity": 4})
        _, asm = call("PATCH", f"/projects/{pid}/assemblies/{aid}", a["token"], {"revision": 3, "parts": parts})
        call("DELETE", f"/projects/{pid}/objects/{bolt['id']}", b["token"])
        page.goto(BASE + f"/projects/{pid}?tab=objects")
        row = page.locator(f"[data-kind=assembly]").first
        expect(row).to_be_visible(timeout=15000)
        expect(row.locator("[data-missing]")).to_contain_text("недоступно: 1")
        page.goto(BASE + f"/projects/{pid}/assemblies/{aid}")
        card = page.get_by_test_id("assembly-card")
        rows = card.get_by_test_id("assembly-parts").locator("li[data-part]")
        expect(rows).to_have_count(3, timeout=15000)
        expect(rows.nth(2)).to_have_attribute("data-status", "missing")
        expect(card.get_by_test_id("assembly-viewer")).to_have_attribute("data-status", "ready", timeout=30000)
        shot(page, "p3_live_missing")
        print("OK 3: объект отозван — деталь missing в списке и в карточке")

        # 4. Наблюдатель
        pc, errors_c = new_page(browser, c)
        pc.goto(BASE + f"/projects/{pid}/assemblies/{aid}")
        cc = pc.get_by_test_id("assembly-card")
        expect(cc.get_by_test_id("assembly-readonly")).to_be_visible(timeout=15000)
        expect(cc.locator("[data-action=edit-assembly]")).to_have_count(0)
        expect(pc.locator("[data-action=new-assembly]")).to_have_count(0)
        st, body = call("PATCH", f"/projects/{pid}/assemblies/{aid}", c["token"], {"revision": asm["revision"], "title": "x"}, ok=(403,))
        assert st == 403, (st, body)
        assert not errors_c, errors_c
        pc.context.close()
        print("OK 4: наблюдатель — только просмотр; PATCH — 403")

        # 5. Журнал
        page.keyboard.press("Escape")
        page.locator("[data-tab=journal]").click()
        j = page.get_by_test_id("project-journal")
        expect(j.locator("[data-action='assembly.part_missing']").first).to_contain_text("Крепёж B", timeout=15000)
        expect(j.locator("[data-action='assembly.part_missing']").first).to_contain_text("недоступно деталей: 1")
        expect(j.locator("[data-action='assembly.created']")).to_contain_text("создал(а) сборку «Камера с соплом» — деталей: 2")
        upd = j.locator("[data-action='assembly.updated']")
        expect(upd).to_have_count(3)
        expect(upd.nth(0)).to_contain_text("состав (деталей 2 → 3)")
        expect(upd.nth(1)).to_contain_text("описание")
        expect(upd.nth(2)).to_contain_text("переименовал(а) сборку «Камера с соплом» в «Камера с соплом (из другой вкладки)»")
        shot(page, "p3_live_journal")
        assert not errors, errors
        print("OK 5: журнал assembly.created / updated / part_missing с details сервера")
        browser.close()
    print("OK site_project_assemblies_live")


if __name__ == "__main__":
    main()
