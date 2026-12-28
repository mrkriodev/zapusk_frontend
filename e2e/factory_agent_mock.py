"""Агент фабриканта 1г-1 (T47): сайт и админка на мок-API в формах сервера (dev, factory_agent*.py).

Стенд не нужен: все запросы к API перехватываются через page.route. Формы ответов — как в
drafts/factory-agent-1g1-api-shapes.json: проценты в metrics, freshness внутри metrics, storage{}, {items,total}
для списков, job.stages и result.errors, ожидание хранилища поиска (queued + error_code).

Сайт (база API по умолчанию — https://zapusk.io/api, её и перехватываем):
    VITE_FACTORY_AGENT_ENABLED=1 npx vite build --outDir /tmp/fa/site && npx vite preview --outDir /tmp/fa/site --port 4188
Админка:
    VITE_FACTORY_AGENT_ENABLED=1 npx vite build -c admin/vite.config.ts --outDir /tmp/fa/admin && npx vite preview -c admin/vite.config.ts --outDir /tmp/fa/admin --port 4189
    python3 e2e/factory_agent_mock.py [OUT_DIR]
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "admin" / "e2e"))
from ideas2_screens_helpers import ARGS, no_clip  # noqa: E402
from mock_api import ME as ADMIN_ROOT, install_mocks  # noqa: E402

SITE = os.environ.get("FACTORY_SITE", "http://localhost:4188")
ADMIN = os.environ.get("FACTORY_ADMIN", "http://localhost:4189")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/factory-agent/mock")
OUT.mkdir(parents=True, exist_ok=True)
ORG = "1d282ad7-a682-48f7-bf80-ada029d7db72"
DESK = {"viewport": {"width": 1440, "height": 950}}
PHONE = {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
ERRORS = []

NOW = datetime.now(timezone.utc)
iso = lambda d=0, h=0: (NOW + timedelta(days=d, hours=h)).isoformat()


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
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"{name}: горизонтальная прокрутка {overflow}px"
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


# ---------- Пользователи и организация сайта ----------
USERS = {
    "owner": {"id": "u-own", "email": "owner@additiv-ural.test", "name": "Ольга Белова"},
    "technologist": {"id": "u-tech", "email": "tech@additiv-ural.test", "name": "Сергей Литвинов"},
    "manager": {"id": "u-man", "email": "sales@additiv-ural.test", "name": "Марина Котова"},
}
for u in USERS.values():
    u.update({"created_at": iso(-60), "last_login_at": iso(0, -2), "plan": "PRO"})


def org_for(role):
    return {
        "id": ORG, "kind": "manufacturer", "status": "approved", "status_label": "Проверена", "status_reason": None,
        "legal_name": "Общество с ограниченной ответственностью «Аддитив-Урал»", "short_name": "ООО «Аддитив-Урал»",
        "country": "RU", "region": "Свердловская область", "city": "Екатеринбург", "inn": "6671234567", "ogrn": "1196658001234", "kpp": "667101001",
        "legal_address": "г. Екатеринбург, ул. Монтажников, 4", "site": None, "phone": None, "email": None,
        "bank_details": None, "certificates": [], "rules": {"accepted_version": "2026-11", "accepted_at": iso(-40), "current_version": "2026-11", "current_accepted": True},
        "submitted_at": iso(-45), "due_at": None, "verified_at": iso(-40), "created_at": iso(-50), "updated_at": iso(-1),
        "agent": None, "my_role": role, "available_actions": [], "missing": [], "files": [], "members": [], "invites": [], "capabilities_count": 2,
    }


NAMED = lambda code, name, en: {"code": code, "name": name, "name_en": en}
CATALOG = {
    "processes": [{**NAMED("slm", "SLM — селективное лазерное сплавление", "SLM — selective laser melting"), "tech_class": "metal_additive", "wave": 1, "quote_mode": "auto", "enabled": True},
                  {**NAMED("cnc_milling", "Фрезерование с ЧПУ", "CNC milling"), "tech_class": "subtractive", "wave": 1, "quote_mode": "auto", "enabled": True}],
    "materials": [], "tech_classes": [], "inspection": [], "post_processing": [], "package_levels": [], "org_file_kinds": [],
}

# ---------- Агент: формы сервера ----------
PERMS = {
    "owner": ["upload", "upload_rates", "confirm_facts", "confirm_rates", "view_rates", "settings", "stop", "purge", "consent", "journal", "probes"],
    "technologist": ["upload", "confirm_facts", "probes"],
    "manager": ["upload_rates", "confirm_rates", "view_rates", "stop", "journal"],
}
TEMPLATES = [{"name": n, "title": f"Шаблон «{t}»", "url": f"/v1/factory/orgs/{ORG}/agent/templates/{n}.xlsx", "kind": f"template_{n}"}
             for n, t in (("machines", "Машины"), ("rates", "Ставки"), ("constraints", "Ограничения"))]


def agent_for(role):
    return {
        "org_id": ORG, "agent_id": "7a76f7d5-deb0-4bd6-8341-f5abb54598ba", "status": "learning", "status_label": "Обучается",
        "enabled": True, "mode": "assist", "mode_label": "Подсказка менеджеру", "auto_available": False, "kb_version": 7,
        "settings": {"enabled": True, "mode": "assist", "always_receive_rfq": False},
        "metrics": {
            "completeness": 68.0, "coverage": 54.0, "coverage_basis": "synthetic", "synthetic_orders": 12, "hit_at_k": 0.82, "mrr": 0.71, "eval_top_k": 5,
            "freshness": {"expired": 1, "expired_certificates": 1, "expired_rates": 0, "expiring_14d": 2, "last_change_at": iso(0, -3)},
            "assess_accept_rate": None, "price_edit_pct": None, "conflicts": 1, "computed_at": iso(0, -1),
        },
        "missing": [
            {"code": "passport_conflict", "capability_id": None, "process_code": None, "text": "Расхождение с паспортом: machines.as_built_tolerance_mm", "weight": 0, "where": "facts", "template": None, "fact_id": "f-3"},
            {"code": "tolerance", "capability_id": "cap-1", "process_code": "slm", "text": "Точность без мехобработки", "weight": 2, "where": "template", "template": "machines"},
            {"code": "rates", "capability_id": "cap-2", "process_code": "cnc_milling", "text": "Ставки: машино-час или ₽ за см³", "weight": 2, "where": "template", "template": "rates"},
            {"code": "expired", "capability_id": None, "process_code": None, "text": "Истёк срок: материал", "weight": 0, "where": "facts", "template": None, "fact_id": "f-8"},
            {"code": "build_rate", "capability_id": "cap-1", "process_code": "slm", "text": "Производительность, см³/ч", "weight": 1, "where": "template", "template": "machines"},
            {"code": "post_processing", "capability_id": "cap-1", "process_code": "slm", "text": "Постобработка", "weight": 1, "where": "passport", "template": None},
        ],
        "counts": {"sources": {"active": 4, "processing": 1, "queued": 1, "failed": 2, "needs_ocr": 1},
                   "facts": {"passport": 18, "confirmed": 26, "proposed": 5 if role != "technologist" else 4, "expired": 1, "rejected": 1},
                   "chunks": 1240, "facts_pending": 5 if role != "technologist" else 4},
        "storage": {"bytes": 192_937_984, "quota_bytes": 1_073_741_824},
        "jobs_active": 2, "note_source_id": "src-note", "data_purge_due_at": None, "purged_at": None,
        "my_role": role, "my_permissions": PERMS[role], "available_actions": [], "templates": TEMPLATES,
    }


STAGE_CODES = [("upload", "Загрузка"), ("parse", "Разбор"), ("chunk", "Нарезка"), ("embed", "Эмбеддинги"), ("index", "Индексация"), ("facts", "Факты"), ("evaluate", "Оценка")]


def stages(cur, state_cur="running"):
    i = [c for c, _ in STAGE_CODES].index(cur) if cur in [c for c, _ in STAGE_CODES] else len(STAGE_CODES)
    return [{"code": c, "label": l, "state": "done" if k < i else state_cur if k == i else "pending"} for k, (c, l) in enumerate(STAGE_CODES)]


def job(id, source_id, status, stage, progress, error_code=None, error=None, errors=None, attempts=1, kind="fab_ingest", can_retry=False, state_cur=None):
    return {
        "id": id, "kind": kind, "kind_label": "Обработка источника", "status": status, "status_label": status, "stage": stage, "stage_label": stage,
        "progress": progress, "stage_progress": {}, "stages": stages(stage, state_cur or ("failed" if status == "failed" else "running" if status == "running" else "pending")),
        "message": None, "error_code": error_code, "error": error, "source_id": source_id, "attempts": attempts,
        "result": {"errors": errors} if errors else {}, "created_at": iso(0, -0.2), "started_at": iso(0, -0.2), "finished_at": None if status in ("queued", "running") else iso(0, -0.1),
        "can_retry": can_retry,
    }


JOBS = {
    "job-live": job("job-live", "src-2", "running", "embed", 58),
    "job-f1": job("job-f1", "src-4", "failed", "parse", 5, "parse_error", "Не удалось разобрать DOCX", can_retry=True, attempts=3),
    "job-f7": job("job-f7", "src-7", "failed", "parse", 5, "template_empty", "В шаблоне нет строк без ошибок", errors=[
        {"row": 3, "message": "Параметр ограничения: min_wall_mm, min_hole_mm, max_overhang_deg, max_aspect, max_mass_kg"},
        {"row": 5, "message": "Укажите значение"}], can_retry=True),
    "job-w8": job("job-w8", "src-8", "queued", "index", 62, "qdrant_unavailable", "Хранилище поиска недоступно", attempts=2, state_cur="pending"),
    "job-ok1": {**job("job-ok1", "src-1", "done", "done", 100, errors=[{"row": 6, "message": "Укажите модель машины"}]), "stages": stages("done")},
}


def src(id, kind, title, file_name, size, status, consent="none", job_id=None, **kw):
    base = {
        "id": id, "kind": kind, "kind_label": kind, "title": title, "file_name": file_name, "file_ext": file_name.rsplit(".", 1)[-1], "file_size": size,
        "version": 1, "replaces_id": None, "org_file_id": None, "rights_basis": "own", "status": status, "status_message": None,
        "chunks_total": 0, "facts_total": 0, "pages": None, "share_consent": consent, "share_consent_version": None, "share_consent_at": None,
        "uploaded_by": {"user_id": "u-own", "name": "Ольга Белова"}, "created_at": iso(-2), "activated_at": None, "removed_at": None,
        "job": JOBS.get(job_id), "file_url": f"/v1/factory/orgs/{ORG}/agent/sources/{id}/file",
        "can_replace": status in ("active", "failed", "needs_ocr", "disabled"), "can_delete": status not in ("queued", "processing"), "can_retry": status == "failed",
    }
    base.update(kw)
    return base


SOURCES = [
    src("src-1", "template_machines", "Машины — шаблон", "machines.xlsx", 48_200, "active", job_id="job-ok1", version=2, facts_total=14),
    src("src-2", "machine_passport", "Паспорт EP-M250 (Eplus3D)", "EP-M250_passport_ru.pdf", 7_340_032, "processing", job_id="job-live", rights_basis="vendor_internal", pages=42, uploaded_by={"user_id": "u-tech", "name": "Сергей Литвинов"}),
    src("src-8", "tech_card", "Техкарта: режимы печати Ti-6Al-4V", "techcard_ti64.docx", 310_000, "queued", job_id="job-w8", uploaded_by={"user_id": "u-tech", "name": "Сергей Литвинов"}),
    src("src-3", "certificate", "Сертификат Ti-6Al-4V, партия 2311", "cert_ti64_2311.pdf", 1_210_000, "active", consent="aggregates", rights_basis="vendor_internal", chunks_total=38, facts_total=5, facts_pending=3, pages=4, created_at=iso(-5)),
    src("src-4", "prices", "Прайс на услуги 2026", "price_2026.docx", 96_000, "failed", job_id="job-f1", created_at=iso(-1)),
    src("src-7", "template_constraints", "Ограничения — шаблон", "constraints.xlsx", 21_000, "failed", job_id="job-f7"),
    src("src-5", "tech_card", "Техкарта: режимы печати, скан", "techcard_scan.pdf", 22_400_000, "needs_ocr", pages=12, created_at=iso(-3)),
    src("src-6", "constraints", "Ограничения по конструкции для SLM", "slm_design_rules.pdf", 2_050_000, "active", version=3, chunks_total=212, facts_total=11, pages=18, created_at=iso(-9)),
    src("src-note", "note", "О производстве", "note.txt", 180, "active", file_url=None, can_replace=False),
]
NOTE_TEXT = "Работаем с титаном и жаропрочными никелевыми сплавами. Срочные заказы принимаем с наценкой 30 %. Партии больше 50 штук — по согласованию загрузки машин."
RATE_KINDS = {"prices", "template_rates"}


def fact(id, fact_type, key, status, value, source=None, extracted_by="model", **kw):
    base = {"id": id, "fact_type": fact_type, "fact_type_label": fact_type, "key": key, "status": status, "status_label": status, "value": value, "unit": None,
            "source": source, "extracted_by": extracted_by, "capability_id": None, "passport_verified": None, "machine_id": None, "valid_until": None,
            "conflict": None, "confirmed_by": None, "confirmed_at": None, "rejected_reason": None, "supersedes_id": None, "kb_version": 7,
            "created_at": iso(-5), "updated_at": iso(-5), "editable": status in ("proposed", "confirmed", "expired")}
    base.update(kw)
    return base


S3 = {"id": "src-3", "title": "Сертификат Ti-6Al-4V, партия 2311", "page": 1, "row": None}
S6 = lambda page: {"id": "src-6", "title": "Ограничения по конструкции для SLM", "page": page, "row": None}
FACTS = [
    fact("f-1", "material", "material:ti64", "proposed", {"grade": "Ti-6Al-4V ELI", "supplier": "ВИЛС", "material_code": "ti64", "cert_no": "2311-07"}, S3, valid_until=iso(170)),
    fact("f-2", "constraint", "constraint:min_wall", "proposed", {"param": "min_wall_mm", "op": "≥", "value": 0.4, "unit": "mm", "scope": {"machine_id": "m1", "machine_label": "EP-M250", "material_code": "ti64"}}, S6(6)),
    fact("f-3", "machine", "machine:m1", "proposed", {"model": "EP-M250", "as_built_tolerance_mm": 0.05, "layer_um": [20, 60], "build_rate_cm3_h": 18}, S6(2),
         conflict={"with": "passport", "field": "machines.as_built_tolerance_mm", "passport": 0.1, "fact": 0.05, "used": 0.1}),
    fact("f-4", "rate", "rate:machine_hour", "proposed", {"kind": "machine_hour", "amount_kop": 450000, "unit": "ч", "currency": "RUB"}, {"id": "src-4", "title": "Прайс на услуги 2026", "page": 1, "row": None}, valid_until=iso(90)),
    fact("f-5", "machine", "machine:m1:passport", "passport", {"model": "EP-M250", "envelope_mm": {"x": 262, "y": 262, "z": 350}, "lasers": 1, "layer_um": [20, 60], "as_built_tolerance_mm": 0.1}, None, "passport", editable=False, created_at=iso(-30)),
    fact("f-6", "rate", "rate:per_cm3", "confirmed", {"kind": "per_cm3", "amount_kop": 9500, "unit": "см³", "currency": "RUB"}, {"id": "src-r", "title": "Ставки — шаблон", "page": None, "row": 4}, "template",
         valid_until=iso(120), confirmed_by={"user_id": "u-own", "name": "Ольга Белова"}, confirmed_at=iso(-2)),
    fact("f-7", "post_processing", "post:heat", "confirmed", {"code": "heat_treatment", "own": True, "lead_days": 2}, {"id": "src-1", "title": "Машины — шаблон", "page": None, "row": 9}, "template", confirmed_by={"user_id": "u-own", "name": "Ольга Белова"}),
    fact("f-8", "material", "material:in718", "expired", {"grade": "Inconel 718", "supplier": "Полема", "material_code": "in718"}, {"id": "src-3", "title": "Сертификат IN718, партия 0921", "page": 1, "row": None}, valid_until=iso(-14), created_at=iso(-200)),
    fact("f-9", "inspection", "insp:ct", "rejected", {"code": "ct", "own": False, "partner": "ЦКП «Томография»"}, S6(17), rejected_reason="Томографию больше не заказываем, договор с ЦКП закрыт."),
    fact("f-10", "lead_time", "lead_time:slm", "proposed", {"process": "slm", "base_days": 10, "queue_days": 3}, None, "model"),
]


def site_handler(role):
    deleted = set()

    def ok(route, data, status=200):
        return route.fulfill(status=status, content_type="application/json", body=json.dumps(data, ensure_ascii=False))

    def handle(route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = parse_qs(url.query)
        if path == "/users/me":
            return ok(route, USERS[role])
        if path == "/factory/catalog":
            return ok(route, CATALOG)
        if path == "/factory/my/orgs":
            return ok(route, {"items": [{"id": ORG, "short_name": "ООО «Аддитив-Урал»", "legal_name": org_for(role)["legal_name"], "status": "approved", "my_role": role}]})
        if path == f"/factory/orgs/{ORG}":
            return ok(route, org_for(role))
        m = re.fullmatch(rf"/factory/orgs/{ORG}/agent(.*)", path)
        if not m:
            if "notifications" in path:
                return ok(route, {"items": [], "unread": 0})
            return ok(route, {"items": [], "total": 0})
        sub = m.group(1)
        if req.method == "GET" and sub == "":
            return ok(route, agent_for(role))
        if req.method == "GET" and sub == "/sources":
            items = [s for s in SOURCES if s["id"] not in deleted and (role != "technologist" or s["kind"] not in RATE_KINDS)]
            return ok(route, {"items": items, "total": len(items)})
        if req.method == "GET" and sub == "/note":
            return ok(route, {"text": NOTE_TEXT, "source": next(s for s in SOURCES if s["kind"] == "note")})
        mj = re.fullmatch(r"/jobs/([^/]+)", sub)
        if req.method == "GET" and mj:
            jid = mj.group(1)
            if jid.startswith("job-del"):
                return ok(route, {**job(jid, None, "running", "index", 40, kind="fab_disable"), "kind_label": "Удаление источника"})
            return ok(route, JOBS.get(jid) or JOBS["job-live"]) if jid in JOBS else ok(route, {"detail": {"code": "job_not_found"}}, 404)
        if req.method == "GET" and sub == "/facts":
            facts = FACTS if PERMS[role].count("view_rates") else [f for f in FACTS if f["fact_type"] != "rate"]
            return ok(route, {"items": facts, "total": len(facts)})
        md = re.fullmatch(r"/sources/([^/]+)", sub)
        if req.method == "DELETE" and md:
            return ok(route, {"job": {**job("job-del-" + md.group(1), md.group(1), "queued", "index", 0, kind="fab_disable")}, "source": None}, 202)
        if req.method == "PUT" and sub == "/settings":
            body = req.post_data_json or {}
            if body.get("password") != "secret-123":
                return ok(route, {"detail": {"code": "password_invalid", "message": "Неверный пароль"}}, 403)
            return ok(route, {**agent_for(role), "enabled": body.get("enabled", True)})
        if req.method == "PUT" and sub == "/note":
            return ok(route, {"source": None, "job": None}, 202)
        if req.method == "POST" and sub == "/sources":
            return ok(route, {"detail": {"code": "duplicate", "message": "Этот файл уже загружен"}}, 409)
        return ok(route, {"ok": True})

    return handle


def site_ctx(browser, who="owner", theme="light", lang="ru", opts=DESK):
    ctx = browser.new_context(locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block", **opts)
    ctx.add_init_script(
        "localStorage.setItem('zapusk.theme',%s);localStorage.setItem('zapusk.lang',%s);"
        "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));"
        % (json.dumps(theme), json.dumps(lang), json.dumps(USERS[who], ensure_ascii=False))
    )
    page = ctx.new_page()
    page.on("pageerror", lambda e: ERRORS.append(f"site {who}: {e}"))
    page.route(re.compile(r"^https://zapusk\.io/api/.*"), site_handler(who))
    return ctx, page


def agent_url(sec=None, **extra):
    q = f"?org={ORG}" + (f"&sec={sec}" if sec else "") + "".join(f"&{k}={v}" for k, v in extra.items())
    return SITE + "/factory/vendor/agent" + q


# ---------- Админка: формы GET /admin/factory/agents и карточки ----------
def row(i, name, status, org_status="approved", agent=True, **kw):
    a = {"id": f"ag-{i}", "status": status, "enabled": status not in ("off", "purged"), "mode": "assist", "kb_version": kw.pop("kb", 1),
         "completeness": kw.pop("completeness", None), "coverage": kw.pop("coverage", None), "hit_at_k": kw.pop("hit", None), "mrr": kw.pop("mrr", None),
         "assess_accept_rate": None, "price_edit_pct": None, "storage_bytes": kw.pop("storage", 0), "metrics_at": iso(0, -1), "purged_at": kw.pop("purged_at", None), "updated_at": iso(-1)}
    return {"org": {"id": kw.pop("org_id", f"org-{i}"), "name": name, "status": org_status, "status_label": org_status, "data_purge_due_at": kw.pop("purge_due", None)},
            "agent": a if agent else None, "sources": kw.pop("sources", {}), "facts": kw.pop("facts", {}), "chunks": kw.pop("chunks", 0),
            "jobs": {"queued": kw.pop("queued", 0), "running": kw.pop("running", 0), "failed_24h": kw.pop("failed", 0)}}


AGENTS = [
    row(1, "ООО «Аддитив-Урал»", "learning", org_id=ORG, kb=7, sources={"active": 4, "processing": 1, "queued": 1, "failed": 2, "needs_ocr": 1}, facts={"passport": 18, "confirmed": 26, "proposed": 4, "expired": 1},
        chunks=1240, completeness=68.0, coverage=54.0, hit=0.82, mrr=0.71, queued=1, running=1, failed=2, storage=192_937_984),
    row(2, "АО «Северный литейный завод»", "ready", kb=12, sources={"active": 14}, facts={"passport": 31, "confirmed": 77}, chunks=5120, completeness=91.0, coverage=86.0, hit=0.9, mrr=0.8, storage=612_000_000),
    row(3, "ООО «ТехноПрототип»", "off", facts={"passport": 9}, completeness=32.0, coverage=18.0),
    row(4, "ИП Корнеев Алексей Викторович", "stopped", org_status="closing", purge_due=iso(21), kb=3, sources={"active": 2, "disabled": 1}, facts={"passport": 6, "confirmed": 4}, chunks=180,
        completeness=44.0, coverage=30.0, hit=0.6, mrr=0.52, storage=24_000_000),
    row(5, "ООО «Прецизионные системы»", "purged", org_status="closed", purged_at=iso(-3)),
]


def ajob(id, kind, label, status, stage, progress, error_code=None, attempts=1, can_retry=False, h=-0.1):
    return {"id": id, "kind": kind, "kind_label": label, "status": status, "stage": stage, "progress": progress, "error_code": error_code, "attempts": attempts,
            "created_at": iso(0, h), "finished_at": None if status in ("queued", "running") else iso(0, h + 0.05), "can_retry": can_retry}


CARD = {
    **AGENTS[0],
    "jobs_recent": [
        ajob("a7c1e2d4-1111", "fab_ingest", "Обработка источника", "running", "embed", 58),
        ajob("f2c6d9e4-6666", "fab_ingest", "Обработка источника", "queued", "index", 62, "qdrant_unavailable", attempts=2, h=-0.3),
        ajob("b3f9a0c2-2222", "fab_ingest", "Обработка источника", "failed", "parse", 5, "parse_error", attempts=3, can_retry=True, h=-20),
        ajob("c5d2e8f1-3333", "fab_ingest", "Обработка источника", "failed", "parse", 5, "template_empty", can_retry=True, h=-22),
        ajob("d1a4b6c9-4444", "fab_eval", "Проверка поиска", "done", "done", 100, h=-30),
        ajob("e8b7c3a2-5555", "fab_disable", "Удаление источника", "done", "done", 100, h=-31),
    ],
    "actions": [
        {"id": 12, "at": iso(0, -0.2), "action": "source_uploaded", "action_label": "Источник загружен", "mode": "assist", "result": None},
        {"id": 11, "at": iso(0, -5), "action": "fact_confirmed", "action_label": "Факт подтверждён", "mode": "assist", "result": None},
        {"id": 10, "at": iso(-1), "action": "note_saved", "action_label": "Текст «О производстве»", "mode": "assist", "result": None},
        {"id": 9, "at": iso(-2), "action": "consent_changed", "action_label": "Согласие на передачу", "mode": "assist", "result": None},
        {"id": 8, "at": iso(-12), "action": "enabled", "action_label": "Агент включён", "mode": "assist", "result": None},
    ],
    "health": {"worker": {"alive": True, "heartbeat_at": iso(0, -0.01)}, "ollama": None},
}
ADMIN_ROLES = {
    "superadmin": ADMIN_ROOT,
    "factory_manager": {"user_id": "u-fm", "email": "factory@zapusk.io", "name": "Дмитрий Карпов", "roles": ["factory_manager"], "is_bootstrap": False},
    "technologist": {"user_id": "u-2001", "email": "techno@zapusk.io", "name": "Сергей Белов", "roles": ["technologist"], "is_bootstrap": False},
}


def admin_handler(route):
    req = route.request
    path = urlparse(req.url).path.split("/admin/factory/agents", 1)[1]
    ok = lambda d, s=200: route.fulfill(status=s, content_type="application/json", body=json.dumps(d, ensure_ascii=False))
    if path == "":
        return ok({"items": AGENTS, "total": len(AGENTS)})
    if req.method == "POST" and path.endswith("/retry"):
        return ok({"job_id": "b3f9a0c2-2222", "kind": "fab_ingest", "status": "queued"}, 202)
    if req.method == "POST" and path.endswith("/purge"):
        return ok({"job_id": "p-1", "kind": "fab_purge", "status": "queued"}, 202)
    return ok(CARD)


def admin_ctx(browser, who="factory_manager", theme="light", opts=DESK):
    me = ADMIN_ROLES[who]
    ctx = browser.new_context(locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block", **opts)
    ctx.add_init_script(
        "localStorage.setItem('zapusk.theme',%s);sessionStorage.setItem('zapusk.admin.token','admin-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
        % (json.dumps(theme), json.dumps(me, ensure_ascii=False))
    )
    page = ctx.new_page()
    page.on("pageerror", lambda e: ERRORS.append(f"admin {who}: {e}"))
    install_mocks(page, os.devnull, me=me)
    page.route("**/api/admin/factory/agents**", admin_handler)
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
    expect(page.get_by_text("Ждёт хранилище поиска").first).to_be_visible()
    expect(page.get_by_text("Строка 3").first).to_be_visible()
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
    page.get_by_role("dialog").get_by_role("button", name="Удалить").click()
    expect(page.get_by_text("Удаляется из ядра…")).to_be_visible()
    shot(page, "s04b_deleting", full=False)
    page.goto(agent_url("facts", filter="pending"))
    expect(page.get_by_text("Ti-6Al-4V ELI · ВИЛС")).to_be_visible()
    expect(page.get_by_text("Источник не указан").first).to_be_visible()
    shot(page, "s05_facts_pending_conflict")
    page.get_by_role("button", name="Исправить").first.click()
    expect(page.get_by_role("dialog")).to_be_visible()
    material = page.get_by_role("dialog").get_by_label("Материал")
    assert material.evaluate("e => e.tagName") == "SELECT", "материал выбирают из справочника, код руками не вводят"
    shot(page, "s06_fact_edit", full=False)
    page.keyboard.press("Escape")
    # Ставка: в окне рубли, на сервер уходят копейки
    page.locator("li").filter(has_text="Машино-час").get_by_role("button", name="Исправить").click()
    dlg = page.get_by_role("dialog")
    amount = dlg.get_by_label("Сумма, ₽")
    expect(amount).to_have_value("4500")
    amount.fill("5000,50")
    shot(page, "s06b_rate_edit", full=False)
    with page.expect_request(lambda r: r.method == "POST" and r.url.endswith("/confirm")) as sent:
        dlg.get_by_role("button", name="Сохранить и подтвердить").click()
    value = sent.value.post_data_json["value"]
    assert value["amount_kop"] == 500050 and value["kind"] == "machine_hour", value
    expect(dlg).to_have_count(0)
    page.get_by_role("button", name="Отклонить").first.click()
    expect(page.get_by_role("dialog")).to_be_visible()
    shot(page, "s07_fact_reject", full=False)
    page.keyboard.press("Escape")
    page.goto(agent_url("facts"))
    page.wait_for_load_state("networkidle")
    shot(page, "s08_facts_active")
    page.goto(agent_url("facts", filter="rejected"))
    expect(page.get_by_text("договор с ЦКП закрыт", exact=False)).to_be_visible()
    shot(page, "s08b_facts_rejected")
    page.goto(agent_url("settings"))
    expect(page.get_by_text("Режим работы")).to_be_visible()
    shot(page, "s09_settings")
    page.get_by_role("switch").first.click()
    expect(page.get_by_role("dialog")).to_be_visible()
    page.wait_for_timeout(300)
    shot(page, "s10_settings_off_confirm", full=False)
    page.get_by_label("Пароль от аккаунта").fill("wrong")
    page.get_by_role("dialog").get_by_role("button", name="Выключить").click()
    expect(page.get_by_text("Пароль не подошёл.")).to_be_visible()
    shot(page, "s10b_settings_bad_password", full=False)
    page.keyboard.press("Escape")
    # ссылка из уведомления: ?tab=sources
    page.goto(SITE + f"/factory/vendor/agent?org={ORG}&tab=sources")
    expect(page.get_by_text("О производстве").first).to_be_visible()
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
    expect(page.get_by_role("heading", name="Задания обработчика")).to_be_visible()
    shot(page, "a02_agent_card")
    expect(page.get_by_text("Ждёт хранилище поиска").first).to_be_visible()
    expect(page.get_by_text("Журнал действий агента")).to_be_visible()
    page.get_by_role("button", name="Повторить").first.click()
    expect(page.get_by_role("status")).to_be_visible()
    shot(page, "a03_agent_retry", full=False)
    ctx.close()

    ctx, page = admin_ctx(browser, who="superadmin")
    page.goto(ADMIN + f"/factory/agents/{ORG}")
    page.get_by_role("button", name="Удалить данные").click()
    expect(page.get_by_role("dialog")).to_be_visible()
    shot(page, "a03b_purge_reason", full=False)
    ctx.close()

    ctx, page = admin_ctx(browser, theme="dark")
    page.goto(ADMIN + "/factory/agents")
    expect(page.get_by_text("ООО «Аддитив-Урал»").first).to_be_visible()
    shot(page, "a04_agents_dark")
    page.goto(ADMIN + f"/factory/agents/{ORG}")
    expect(page.get_by_role("heading", name="Задания обработчика")).to_be_visible()
    shot(page, "a05_card_dark")
    ctx.close()

    ctx, page = admin_ctx(browser, opts=PHONE)
    page.goto(ADMIN + "/factory/agents")
    expect(page.get_by_text("ООО «Аддитив-Урал»").first).to_be_visible()
    shot(page, "a06_agents_phone")
    page.goto(ADMIN + f"/factory/agents/{ORG}")
    expect(page.get_by_role("heading", name="Задания обработчика")).to_be_visible()
    shot(page, "a07_card_phone")
    ctx.close()

    ctx, page = admin_ctx(browser, who="technologist")
    page.goto(ADMIN + "/factory/agents")
    expect(page.get_by_text("ООО «Аддитив-Урал»").first).to_be_visible()
    shot(page, "a08_technologist_list")
    ctx.close()

    ctx, page = admin_ctx(browser)
    page.goto(ADMIN + "/factory")
    page.wait_for_load_state("networkidle")
    shot(page, "a09_factory_tabs", full=False)
    ctx.close()

    browser.close()

print("errors:", ERRORS or "нет")
