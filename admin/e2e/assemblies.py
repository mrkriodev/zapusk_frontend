"""Сборки в разделе «Объекты» админки, мок-API.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/assemblies.py [OUT_DIR]

Проверяется: вкладки, список, поиск и автор в запросе, недоступные детали, миниатюры, карточка с 3D и составом, ссылка на объект,
отсутствие кнопок скачивания, пустая сборка, старый сервер без ручки (404), 1440 и 390 в обеих темах, нет pageerror.
"""
import base64
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import CONVS, ME, err, install_mocks, ok
from ideas2_screens_helpers import ARGS, no_clip

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/admin_assemblies")
OUT.mkdir(parents=True, exist_ok=True)
STL = os.environ.get("STL", "/tmp/test_chamber.stl")
OBJ = CONVS[0]["id"]


def asm(i, title, project, email, parts, missing):
    return {"id": f"0a55e000-0000-4000-8000-00000000000{i}", "title": title, "project_id": f"b0{i}", "project_title": project,
            "author_id": f"u{i}" if email else None, "author_email": email, "parts_count": parts, "missing_count": missing,
            "revision": 2, "created_at": "2026-12-20T09:00:00Z", "updated_at": f"2026-12-2{9 - i}T12:30:00Z"}


ITEMS = [asm(1, "Камера с форсуночной головкой", "Стендовый двигатель 25 кН", "engineer@example.com", 3, 2),
         asm(2, "Насосный узел", "Турбонасосный агрегат", None, 5, 0),
         asm(3, "Пустая сборка", "Черновик", "engineer@example.com", 0, 0)]
for a in ITEMS:
    a["preview"] = {"status": "pending", "version": None, "url": f"/v1/admin/assemblies/{a['id']}/thumbnail?r=2"} if a["parts_count"] else \
        {"status": "none", "version": None, "url": None}
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==")
PARTS = [{"part_id": "p1", "object_id": OBJ, "version": 2, "title": CONVS[0]["title"], "quantity": 4, "status": "ok", "missing_reason": None},
         {"part_id": "p2", "object_id": "c-removed-1", "version": None, "title": None, "quantity": 1, "status": "missing", "missing_reason": "removed"},
         {"part_id": "p3", "object_id": None, "version": None, "title": None, "quantity": 1, "status": "missing", "missing_reason": "deleted"}]


def new_page(browser, width=1440, theme="light", old=False):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU", timezone_id="Europe/Moscow",
                              **({"is_mobile": True, "has_touch": True, "device_scale_factor": 2} if mobile else {}))
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
                        "localStorage.setItem('zapusk.theme','%s')" % (json.dumps(ME, ensure_ascii=False), theme))
    page = ctx.new_page()
    errors, calls = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=ME)

    def handler(route):
        url = urlparse(route.request.url)
        path = url.path.split("/admin/assemblies", 1)[1]
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        calls.append((path, q))
        if old:
            return err(route, 404, "not_found", "Not Found")
        if path == "":
            rows = [a for a in ITEMS if q.get("q", "").lower() in (a["title"] + a["project_title"]).lower()
                    and (not q.get("owner") or a["author_email"] == q["owner"])]
            return ok(route, {"total": len(rows), "items": rows})
        if path.endswith("/thumbnail"):
            return route.fulfill(status=200, content_type="image/png", body=PNG)
        if path.endswith("/preview-mesh"):
            return route.fulfill(status=200, content_type="model/stl", body=Path(STL).read_bytes())
        found = next((a for a in ITEMS if a["id"] == path[1:]), None)
        if not found:
            return err(route, 404, "assembly_not_found", "Сборка не найдена")
        ok(route, {**found, "description": "Стык по фланцу", "parts": PARTS if found is ITEMS[0] else []})

    page.route(re.compile(r".*/admin/assemblies(/.*|\?.*)?$"), handler)
    return page, errors, calls


def shot(page, name):
    page.mouse.move(2, 2)
    page.wait_for_timeout(400)
    no_clip(page)
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert w[0] <= w[1], (name, w)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
    print("saved", name)


failures = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    page, errs, calls = new_page(browser)
    page.goto(BASE + "/objects")
    expect(page.get_by_role("tab", name="Объекты")).to_have_attribute("aria-selected", "true", timeout=15000)
    assert not calls, calls
    page.get_by_role("tab", name="Сборки").click()
    expect(page).to_have_url(re.compile(r"tab=assemblies"))
    expect(page.locator("tbody tr")).to_have_count(3)
    expect(page.locator("tbody tr").first).to_contain_text("недоступно: 2")
    for i, state in enumerate(("ready", "ready", "none")):
        expect(page.get_by_test_id("obj-thumb").nth(i)).to_have_attribute("data-state", state)
    expect(page.locator("tbody tr").first.locator("img")).to_be_visible()
    expect(page.locator("tbody tr").nth(1)).to_contain_text("Аккаунт удалён")
    page.get_by_placeholder("Поиск по сборке или проекту").fill("турбо")
    expect(page.locator("tbody tr")).to_have_count(1)
    assert calls[-1][1]["q"] == "турбо", calls[-1]
    page.get_by_placeholder("Поиск по сборке или проекту").fill("")
    page.get_by_placeholder("Автор (почта или ID)").fill("engineer@example.com")
    expect(page.locator("tbody tr")).to_have_count(2)
    assert calls[-1][1]["owner"] == "engineer@example.com", calls[-1]
    # возврат на «Объекты» не переносит поиск
    page.get_by_role("tab", name="Объекты").click()
    expect(page).to_have_url(re.compile(r"/objects$"))

    page.get_by_role("tab", name="Сборки").click()
    page.locator("tbody tr").first.click()
    expect(page.get_by_role("heading", name="Камера с форсуночной головкой")).to_be_visible()
    expect(page.locator("tbody tr")).to_have_count(3)
    expect(page.locator("tbody tr").nth(1)).to_contain_text("Исключён из проекта")
    expect(page.locator("tbody tr").nth(2)).to_contain_text("Объект удалён")
    expect(page.locator("canvas").first).to_be_visible(timeout=20000)
    assert any(c[0].endswith("/preview-mesh") for c in calls)
    expect(page.get_by_role("button", name=re.compile("Скачать"))).to_have_count(0)
    page.locator("tbody tr").first.get_by_role("link").click()
    expect(page).to_have_url(re.compile(r"/objects/" + re.escape(OBJ) + "$"))

    page.goto(f"{BASE}/objects/assemblies/{ITEMS[2]['id']}")
    expect(page.get_by_text("В сборке нет доступных деталей")).to_be_visible(timeout=15000)
    page.goto(f"{BASE}/objects/assemblies/nope")
    expect(page.get_by_text("Сборка не найдена")).to_be_visible(timeout=15000)
    failures += errs
    page.context.close()

    page, errs, calls = new_page(browser, old=True)
    page.goto(BASE + "/objects?tab=assemblies")
    expect(page.get_by_text("Список сборок появится после обновления сервера")).to_be_visible(timeout=15000)
    page.get_by_role("tab", name="Объекты").click()
    expect(page.locator("tbody tr").first).to_be_visible()
    failures += errs
    page.context.close()

    for width, theme in ((1440, "light"), (390, "light"), (1440, "dark"), (390, "dark")):
        page, errs, calls = new_page(browser, width, theme)
        page.goto(BASE + "/objects?tab=assemblies")
        expect(page.locator("tbody tr")).to_have_count(3, timeout=15000)
        shot(page, f"list_{width}_{theme}")
        page.goto(f"{BASE}/objects/assemblies/{ITEMS[0]['id']}")
        expect(page.locator("canvas").first).to_be_visible(timeout=20000)
        page.wait_for_timeout(1500)
        shot(page, f"card_{width}_{theme}")
        failures += errs
        page.context.close()
    browser.close()
assert not failures, failures
print("PASS assemblies")
