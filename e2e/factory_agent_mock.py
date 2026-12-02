"""Агент фабриканта 1г-1 (T47): сайт и админка на моках API агента поверх настоящего стенда :8092.

Организация, пользователи и паспорт — со стенда (feature/factory-1a), ответы /factory/orgs/{org}/agent/** и
/admin/factory/agents/** подменяются через page.route, пока нет бэкенда 1г-1.

Сайт: VITE_API_URL=http://localhost:8092/v1 npx vite build --outDir /tmp/fa_site; npx vite preview --outDir /tmp/fa_site --port 4188
Админка: VITE_API_URL=/api npx vite build -c admin/vite.config.ts --outDir /tmp/fa_admin;
         ADMIN_API_PROXY=http://localhost:8092 npx vite preview -c admin/vite.config.ts --outDir /tmp/fa_admin --port 4189
python3 e2e/factory_agent_mock.py [OUT_DIR]
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "admin" / "e2e"))
from ideas2_screens_helpers import ARGS, no_clip  # noqa: E402

API = os.environ.get("FACTORY_API", "http://localhost:8092/v1")
SITE = os.environ.get("FACTORY_SITE", "http://localhost:4188")
ADMIN = os.environ.get("FACTORY_ADMIN", "http://localhost:4189")
STAND = json.load(open(os.environ.get("FACTORY_STAND", "/tmp/zk_fab_stand_out/stand.json")))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/factory-agent/mock")
OUT.mkdir(parents=True, exist_ok=True)
ORG = STAND["orgs"]["approved"]["id"]
DESK = {"viewport": {"width": 1440, "height": 950}}
PHONE = {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
ERRORS = []

NOW = datetime.now(timezone.utc)
iso = lambda d=0, h=0: (NOW + timedelta(days=d, hours=h)).isoformat()


def get(path, token):
    r = requests.get(API + path, headers={"Authorization": f"Bearer {token}"}, timeout=30)
    r.raise_for_status()
    return r.json()


def shot(page, name, full=True, max_h=5200):
    page.mouse.move(2, 2)
    page.wait_for_timeout(600)
    size = page.viewport_size
    if full:
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 32, size["height"]), max_h)})
        page.wait_for_timeout(500)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


# ---------- Моки сайта ----------
AGENT = {
    "org_id": ORG, "id": "ag-1", "status": "learning", "enabled": True, "mode": "assist", "kb_version": 7,
    "metrics": {"completeness": 0.68, "coverage": 0.54, "coverage_basis": "synthetic", "hit_at_k": 0.82, "mrr": 0.71},
    "freshness": {"expired_certificates": 1, "expired_rates": 0, "expiring_14d": 2, "last_change_at": iso(-0, -3)},
    "completeness_by_capability": [
        {"capability_id": "cap-1", "process_code": "slm", "tech_class": "metal_additive", "completeness": 0.74},
        {"capability_id": "cap-2", "process_code": "cnc_milling", "tech_class": "subtractive", "completeness": 0.41},
    ],
    "missing": [
        {"code": "no_machine_rate", "severity": "required", "target": "template", "template": "rates", "machine": "EP-M250"},
        {"code": "no_min_wall", "severity": "required", "target": "template", "template": "constraints", "machine": "EP-M250"},
        {"code": "facts_pending", "severity": "required", "target": "facts", "count": 4},
        {"code": "passport_conflict", "severity": "required", "target": "facts", "field": "machines.as_built_tolerance_mm"},
        {"code": "cert_expired", "severity": "recommended", "target": "sources", "material": "Ti-6Al-4V"},
        {"code": "no_inspection", "severity": "recommended", "target": "passport", "capability_id": "cap-1"},
    ],
    "counts": {"sources": {"active": 3, "processing": 1, "failed": 1, "needs_ocr": 1}, "facts": {"passport": 18, "confirmed": 26, "proposed": 4, "expired": 1, "rejected": 2}, "chunks": 1240, "facts_pending": 4, "conflicts": 1},
    "storage_bytes": 192_937_984, "quota_bytes": 1_073_741_824, "enabled_at": iso(-12), "updated_at": iso(0, -1),
}
JOB_LIVE = {
    "id": "job-live-1", "kind": "fab_ingest", "source_id": "src-2", "stage": "embed", "status": "running", "progress": 58,
    "stage_progress": {"parse": {"done": 42, "total": 42}, "chunk": {"done": 186, "total": 186}, "embed": {"done": 7, "total": 12}},
    "created_at": iso(0, -0.1), "started_at": iso(0, -0.1),
}
SOURCES = [
    {"id": "src-1", "kind": "template_machines", "title": "Машины — шаблон", "file_name": "machines.xlsx", "file_size": 48_200, "version": 2, "rights_basis": "own", "status": "active", "chunks_total": 0, "facts_total": 14, "share_consent": "none", "uploaded_by": {"user_id": "u1", "name": "Ольга Белова"}, "created_at": iso(-2)},
    {"id": "src-2", "kind": "machine_passport", "title": "Паспорт EP-M250 (Eplus3D)", "file_name": "EP-M250_passport_ru.pdf", "file_size": 7_340_032, "version": 1, "rights_basis": "vendor_internal", "status": "processing", "chunks_total": 0, "facts_total": 0, "pages": 42, "share_consent": "none", "uploaded_by": {"user_id": "u2", "name": "Сергей Литвинов"}, "created_at": iso(0, -0.1), "job": JOB_LIVE},
    {"id": "src-3", "kind": "certificate", "title": "Сертификат Ti-6Al-4V, партия 2311", "file_name": "cert_ti64_2311.pdf", "file_size": 1_210_000, "version": 1, "rights_basis": "vendor_internal", "status": "active", "chunks_total": 38, "facts_total": 5, "facts_pending": 3, "pages": 4, "share_consent": "aggregates", "uploaded_by": {"user_id": "u2", "name": "Сергей Литвинов"}, "created_at": iso(-5)},
    {"id": "src-4", "kind": "prices", "title": "Прайс на услуги 2026", "file_name": "price_2026.docx", "file_size": 96_000, "version": 1, "rights_basis": "own", "status": "failed", "chunks_total": 0, "facts_total": 0, "share_consent": "none", "uploaded_by": {"user_id": "u1", "name": "Ольга Белова"}, "created_at": iso(-1), "job": {"id": "job-f1", "kind": "fab_ingest", "stage": "facts", "status": "failed", "progress": 80, "error_code": "ollama_timeout", "created_at": iso(-1)}},
    {"id": "src-5", "kind": "tech_card", "title": "Техкарта: режимы печати, скан", "file_name": "techcard_scan.pdf", "file_size": 22_400_000, "version": 1, "rights_basis": "own", "status": "needs_ocr", "chunks_total": 0, "facts_total": 0, "pages": 12, "share_consent": "none", "uploaded_by": {"user_id": "u2", "name": "Сергей Литвинов"}, "created_at": iso(-3)},
    {"id": "src-6", "kind": "constraints", "title": "Ограничения по конструкции для SLM", "file_name": "slm_design_rules.pdf", "file_size": 2_050_000, "version": 3, "rights_basis": "own", "status": "active", "chunks_total": 212, "facts_total": 11, "pages": 18, "share_consent": "none", "uploaded_by": {"user_id": "u1", "name": "Ольга Белова"}, "created_at": iso(-9)},
]
FACTS = [
    {"id": "f-1", "fact_type": "material", "key": "material:ti64", "status": "proposed", "value": {"grade": "Ti-6Al-4V ELI", "supplier": "ВИЛС", "material_code": "ti64", "cert_no": "2311-07", "valid_until": iso(170)}, "source": {"id": "src-3", "title": "Сертификат Ti-6Al-4V, партия 2311", "page": 1}, "extracted_by": "llm", "valid_until": iso(170), "created_at": iso(-5)},
    {"id": "f-2", "fact_type": "constraint", "key": "constraint:min_wall", "status": "proposed", "value": {"param": "min_wall_mm", "op": "≥", "value": 0.4, "unit": "mm", "scope": {"machine_id": "m1", "machine_label": "EP-M250", "material_code": "ti64"}}, "source": {"id": "src-6", "title": "Ограничения по конструкции для SLM", "page": 6}, "extracted_by": "llm", "valid_until": None, "created_at": iso(-9)},
    {"id": "f-3", "fact_type": "machine", "key": "machine:m1", "status": "proposed", "value": {"model": "EP-M250", "as_built_tolerance_mm": 0.05, "layer_um": [20, 60], "build_rate_cm3_h": 18}, "source": {"id": "src-6", "title": "Ограничения по конструкции для SLM", "page": 2}, "extracted_by": "llm", "valid_until": None, "conflict": {"with": "passport", "field": "machines.as_built_tolerance_mm", "passport": 0.1, "fact": 0.05}, "created_at": iso(-9)},
    {"id": "f-4", "fact_type": "rate", "key": "rate:machine_hour", "status": "proposed", "value": {"kind": "machine_hour", "amount_kop": 450000, "unit": "ч", "currency": "RUB"}, "source": {"id": "src-6", "title": "Прайс на услуги 2026", "page": 1}, "extracted_by": "llm", "valid_until": iso(90), "created_at": iso(-1)},
    {"id": "f-5", "fact_type": "machine", "key": "machine:m1:passport", "status": "passport", "value": {"model": "EP-M250", "envelope_mm": {"x": 262, "y": 262, "z": 350}, "lasers": 1, "layer_um": [20, 60], "as_built_tolerance_mm": 0.1}, "source": None, "extracted_by": "passport", "valid_until": None, "created_at": iso(-30)},
    {"id": "f-6", "fact_type": "rate", "key": "rate:per_cm3", "status": "confirmed", "value": {"kind": "per_cm3", "amount_kop": 9500, "unit": "см³", "currency": "RUB"}, "source": {"id": "src-1", "title": "Ставки — шаблон", "page": None}, "extracted_by": "template", "valid_until": iso(120), "confirmed_by": {"user_id": "u1", "name": "Ольга Белова"}, "confirmed_at": iso(-2), "created_at": iso(-2)},
    {"id": "f-7", "fact_type": "post_processing", "key": "post:heat", "status": "confirmed", "value": {"code": "heat_treatment", "own": True, "lead_days": 2}, "source": {"id": "src-1", "title": "Машины — шаблон"}, "extracted_by": "template", "valid_until": None, "confirmed_by": {"user_id": "u1", "name": "Ольга Белова"}, "created_at": iso(-2)},
    {"id": "f-8", "fact_type": "material", "key": "material:in718", "status": "expired", "value": {"grade": "Inconel 718", "supplier": "Полема", "material_code": "in718"}, "source": {"id": "src-3", "title": "Сертификат IN718, партия 0921", "page": 1}, "extracted_by": "llm", "valid_until": iso(-14), "created_at": iso(-200)},
    {"id": "f-9", "fact_type": "inspection", "key": "insp:ct", "status": "rejected", "value": {"code": "ct", "own": False, "partner": "ЦКП «Томография»"}, "source": {"id": "src-6", "title": "Ограничения по конструкции для SLM", "page": 17}, "extracted_by": "llm", "valid_until": None, "created_at": iso(-9)},
]


def site_routes(page, role):
    def handle(route):
        req = route.request
        path = re.sub(r"^.*/agent", "", req.url.split("?")[0])
        if req.method == "GET" and path == "":
            a = dict(AGENT)
            if role == "technologist":
                a["counts"] = {**AGENT["counts"], "facts": {**AGENT["counts"]["facts"], "proposed": 3}}
            return route.fulfill(json=a)
        if req.method == "GET" and path == "/sources":
            return route.fulfill(json=SOURCES)
        if req.method == "GET" and path.startswith("/jobs/"):
            return route.fulfill(json=JOB_LIVE)
        if req.method == "GET" and path == "/facts":
            facts = FACTS if role in ("owner", "manager") else [f for f in FACTS if f["fact_type"] != "rate"]
            if role == "manager":
                facts = [f for f in facts if f["fact_type"] == "rate" or f["status"] != "proposed"]
            return route.fulfill(json=facts)
        if req.method == "PUT" and path == "/settings":
            body = req.post_data_json or {}
            if not body.get("password"):
                return route.fulfill(status=403, json={"detail": {"code": "password_required", "message": "password required"}})
            return route.fulfill(json={**AGENT, "enabled": body.get("enabled", True)})
        return route.fulfill(json={"ok": True})

    page.route("**/v1/factory/orgs/*/agent**", handle)


def site_ctx(browser, who="owner", theme="light", lang="ru", opts=DESK):
    u = STAND["users"][who]
    me = get("/users/me", u["token"])
    ctx = browser.new_context(locale="ru-RU", timezone_id="Europe/Moscow", **opts)
    ctx.add_init_script(
        "localStorage.setItem('zapusk.theme',%s);localStorage.setItem('zapusk.lang',%s);"
        "localStorage.setItem('zapusk.authToken',%s);localStorage.setItem('zapusk.authUser',JSON.stringify(%s));"
        % (json.dumps(theme), json.dumps(lang), json.dumps(u["token"]), json.dumps(me, ensure_ascii=False))
    )
    page = ctx.new_page()
    page.on("pageerror", lambda e: ERRORS.append(f"site {who}: {e}"))
    site_routes(page, who)
    return ctx, page


def agent_url(sec=None, **extra):
    q = f"?org={ORG}" + (f"&sec={sec}" if sec else "") + "".join(f"&{k}={v}" for k, v in extra.items())
    return SITE + "/factory/vendor/agent" + q


# ---------- Моки админки ----------
def list_item(i, name, inn, status, **kw):
    base = {
        "org_id": f"org-{i}", "org_name": name, "org_inn": inn, "org_status": "approved", "agent_id": f"ag-{i}", "status": status, "mode": "assist", "kb_version": 1,
        "sources": {"active": 0}, "facts": {}, "chunks": 0, "completeness": None, "coverage": None, "hit_at_k": None, "mrr": None,
        "jobs_queued": 0, "jobs_failed_24h": 0, "storage_bytes": 0, "quota_bytes": 1_073_741_824, "updated_at": iso(-1),
    }
    base.update(kw)
    return base


AGENTS = [
    list_item(1, "ООО «Аддитив-Урал»", "6671234567", "learning", org_id=ORG, kb_version=7, sources={"active": 3, "processing": 1, "failed": 1, "needs_ocr": 1}, facts={"passport": 18, "confirmed": 26, "proposed": 4, "expired": 1}, chunks=1240, completeness=0.68, coverage=0.54, hit_at_k=0.82, mrr=0.71, jobs_queued=1, jobs_failed_24h=1, last_error_code="ollama_timeout", storage_bytes=192_937_984, updated_at=iso(0, -1)),
    list_item(2, "АО «Северный литейный завод»", "2901004455", "ready", kb_version=12, sources={"active": 14}, facts={"passport": 31, "confirmed": 77, "proposed": 0}, chunks=5120, completeness=0.91, coverage=0.86, hit_at_k=0.9, mrr=0.8, storage_bytes=612_000_000),
    list_item(3, "ООО «ТехноПрототип»", "7701987654", "off", sources={}, facts={"passport": 9}, completeness=0.32, coverage=0.18),
    list_item(4, "ИП Корнеев Алексей Викторович", "526301234567", "stopped", org_status="closing", kb_version=3, sources={"active": 2, "disabled": 1}, facts={"passport": 6, "confirmed": 4}, chunks=180, completeness=0.44, coverage=0.3, hit_at_k=0.6, mrr=0.52, storage_bytes=24_000_000),
]
HEALTH = {
    "ollama": {"ok": True, "latency_ms": 38, "models": ["qwen2.5:14b-instruct", "bge-m3"], "model_loaded": True, "checked_at": iso()},
    "qdrant": {"ok": True, "latency_ms": 6, "collections": 4, "checked_at": iso()},
    "worker": {"ok": False, "error_code": "worker_lost", "heartbeat_at": iso(0, -0.2), "queued": 3, "running": 0, "checked_at": iso()},
    "totals": {"agents_active": 3, "jobs_failed_24h": 1, "storage_bytes": 828_937_984, "total_quota_bytes": 4_294_967_296},
    "checked_at": iso(),
}
CARD = {
    "org": {"id": ORG, "legal_name": "Общество с ограниченной ответственностью «Аддитив-Урал»", "short_name": "ООО «Аддитив-Урал»", "inn": "6671234567", "status": "approved"},
    "agent": {**AGENTS[0], "enabled": True, "enabled_at": iso(-12), "freshness": {"expired_certificates": 1, "expired_rates": 0, "last_change_at": iso(0, -3)}, "missing_count": 6, "llm_24h": {"calls": 214, "seconds": 1630.4, "errors": 3}, "assessments_7d": 0, "assessments_30d": 0},
    "jobs": [
        {"id": "a7c1e2d4-1111", "kind": "fab_ingest", "stage": "embed", "status": "running", "progress": 58, "attempts": 1, "created_at": iso(0, -0.1)},
        {"id": "b3f9a0c2-2222", "kind": "fab_extract", "stage": "facts", "status": "failed", "progress": 80, "error_code": "ollama_timeout", "attempts": 2, "created_at": iso(-1)},
        {"id": "c5d2e8f1-3333", "kind": "fab_ingest", "stage": "parse", "status": "failed", "progress": 10, "error_code": "no_text", "attempts": 1, "created_at": iso(-3)},
        {"id": "d1a4b6c9-4444", "kind": "fab_eval", "stage": "done", "status": "done", "progress": 100, "attempts": 1, "created_at": iso(-2)},
        {"id": "e8b7c3a2-5555", "kind": "fab_ingest", "stage": "done", "status": "done", "progress": 100, "attempts": 1, "created_at": iso(-2)},
        {"id": "f2c6d9e4-6666", "kind": "fab_ingest", "stage": "queued", "status": "queued", "progress": 0, "attempts": 1, "created_at": iso(0, -0.05)},
    ],
}


def admin_routes(page, roles_override=None, me=None):
    def handle(route):
        req = route.request
        path = req.url.split("?")[0].split("/admin/factory/agents", 1)[1]
        if path == "":
            return route.fulfill(json={"items": AGENTS, "total": len(AGENTS), "page": 1, "per_page": 50})
        if path == "/health":
            return route.fulfill(json=HEALTH)
        if req.method == "POST" and path.endswith("/retry"):
            return route.fulfill(json={"ok": True})
        return route.fulfill(json=CARD)

    page.route("**/api/admin/factory/agents**", handle)
    if roles_override:
        page.route("**/api/admin/me", lambda r: r.fulfill(json={**me, "roles": roles_override}))


def admin_ctx(browser, who="factory_manager", theme="light", opts=DESK, roles=None):
    a = STAND["admins"][who]
    me = get("/admin/me", a["token"])
    if roles:
        me = {**me, "roles": roles}
    ctx = browser.new_context(locale="ru-RU", timezone_id="Europe/Moscow", **opts)
    ctx.add_init_script(
        "localStorage.setItem('zapusk.theme',%s);sessionStorage.setItem('zapusk.admin.token',%s);sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
        % (json.dumps(theme), json.dumps(a["token"]), json.dumps(me, ensure_ascii=False))
    )
    page = ctx.new_page()
    page.on("pageerror", lambda e: ERRORS.append(f"admin {who}: {e}"))
    admin_routes(page, roles, me)
    return ctx, page


def site_set(browser, who, theme, lang, opts, prefix):
    ctx, page = site_ctx(browser, who, theme, lang, opts)
    page.goto(agent_url())
    page.wait_for_load_state("networkidle")
    shot(page, f"{prefix}_overview")
    page.goto(agent_url("sources"))
    page.wait_for_load_state("networkidle")
    shot(page, f"{prefix}_sources")
    page.goto(agent_url("facts", filter="pending"))
    page.wait_for_load_state("networkidle")
    shot(page, f"{prefix}_facts")
    page.goto(agent_url("settings"))
    page.wait_for_load_state("networkidle")
    shot(page, f"{prefix}_settings")
    ctx.close()


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # ---------- Сайт, владелец ----------
    ctx, page = site_ctx(browser)
    page.goto(agent_url())
    expect(page.get_by_text("Полнота паспорта").first).to_be_visible()
    shot(page, "s01_overview")
    page.goto(agent_url("sources"))
    expect(page.get_by_text("Паспорт EP-M250 (Eplus3D)")).to_be_visible()
    page.wait_for_timeout(2500)  # опрос задания каждые 2 с
    shot(page, "s02_sources_live_stage")
    with page.expect_file_chooser() as fc:
        page.get_by_role("button", name="выберите на компьютере").click()
    fc.value.set_files({"name": "Паспорт_EP-M300.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 mock"})
    expect(page.get_by_role("dialog")).to_be_visible()
    shot(page, "s03_upload_dialog", full=False)
    page.keyboard.press("Escape")
    page.get_by_role("button", name=re.compile("Удалить")).first.click()
    expect(page.get_by_role("dialog")).to_be_visible()
    shot(page, "s04_delete_confirm", full=False)
    page.keyboard.press("Escape")
    page.goto(agent_url("facts", filter="pending"))
    expect(page.get_by_text("Ti-6Al-4V ELI · ВИЛС")).to_be_visible()
    shot(page, "s05_facts_pending_conflict")
    page.get_by_role("button", name="Исправить").first.click()
    expect(page.get_by_role("dialog")).to_be_visible()
    shot(page, "s06_fact_edit", full=False)
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Отклонить").first.click()
    expect(page.get_by_role("dialog")).to_be_visible()
    shot(page, "s07_fact_reject", full=False)
    page.keyboard.press("Escape")
    page.goto(agent_url("facts"))
    page.wait_for_load_state("networkidle")
    shot(page, "s08_facts_active")
    page.goto(agent_url("settings"))
    expect(page.get_by_text("Режим работы")).to_be_visible()
    shot(page, "s09_settings")
    page.get_by_role("switch").first.click()
    expect(page.get_by_role("dialog")).to_be_visible()
    page.wait_for_timeout(300)
    shot(page, "s10_settings_off_confirm", full=False)
    ctx.close()

    # ---------- Сайт: роли, тема, телефон, языки ----------
    for who in ("technologist", "manager"):
        ctx, page = site_ctx(browser, who)
        page.goto(agent_url("facts", filter="pending"))
        page.wait_for_load_state("networkidle")
        shot(page, f"s11_{who}_facts")
        page.goto(agent_url("sources"))
        page.wait_for_load_state("networkidle")
        shot(page, f"s12_{who}_sources")
        page.goto(agent_url("settings"))
        page.wait_for_load_state("networkidle")
        shot(page, f"s13_{who}_settings")
        ctx.close()

    site_set(browser, "owner", "dark", "ru", DESK, "s20_dark")
    site_set(browser, "owner", "light", "ru", PHONE, "s30_phone")
    ctx, page = site_ctx(browser, "owner", "dark", "ru", PHONE)
    page.goto(agent_url("facts", filter="pending"))
    page.wait_for_load_state("networkidle")
    shot(page, "s35_phone_dark_facts")
    ctx.close()
    site_set(browser, "owner", "light", "en", DESK, "s40_en")
    site_set(browser, "owner", "light", "zh", DESK, "s50_zh")
    ctx, page = site_ctx(browser, "owner", "light", "en", PHONE)
    page.goto(agent_url("sources"))
    page.wait_for_load_state("networkidle")
    shot(page, "s45_en_phone_sources")
    ctx.close()

    # ---------- Админка ----------
    ctx, page = admin_ctx(browser)
    page.goto(ADMIN + "/factory/agents")
    expect(page.get_by_text("ООО «Аддитив-Урал»").first).to_be_visible()
    shot(page, "a01_agents_list")
    page.get_by_text("ООО «Аддитив-Урал»").first.click()
    expect(page.get_by_text("Задания обработчика")).to_be_visible()
    shot(page, "a02_agent_card")
    page.get_by_role("button", name="Повторить").first.click()
    expect(page.get_by_role("status")).to_be_visible()
    shot(page, "a03_agent_retry", full=False)
    ctx.close()

    ctx, page = admin_ctx(browser, theme="dark")
    page.goto(ADMIN + "/factory/agents")
    expect(page.get_by_text("ООО «Аддитив-Урал»").first).to_be_visible()
    shot(page, "a04_agents_dark")
    page.goto(ADMIN + f"/factory/agents/{ORG}")
    expect(page.get_by_text("Задания обработчика")).to_be_visible()
    shot(page, "a05_card_dark")
    ctx.close()

    ctx, page = admin_ctx(browser, opts=PHONE)
    page.goto(ADMIN + "/factory/agents")
    expect(page.get_by_text("ООО «Аддитив-Урал»").first).to_be_visible()
    shot(page, "a06_agents_phone")
    page.goto(ADMIN + f"/factory/agents/{ORG}")
    expect(page.get_by_text("Задания обработчика")).to_be_visible()
    shot(page, "a07_card_phone")
    ctx.close()

    ctx, page = admin_ctx(browser, who="technologist", roles=["core_engineer"])
    page.goto(ADMIN + "/factory/agents")
    expect(page.get_by_text("Ollama").first).to_be_visible()
    shot(page, "a08_core_engineer_health")
    ctx.close()

    ctx, page = admin_ctx(browser)
    page.goto(ADMIN + "/factory")
    page.wait_for_load_state("networkidle")
    shot(page, "a09_factory_tabs", full=False)
    ctx.close()

    browser.close()

print("errors:", ERRORS or "нет")
