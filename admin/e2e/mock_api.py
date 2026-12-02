"""Моки API панели администратора для Playwright (контракт admin-api-contract.md).

Использование:
    from mock_api import install_mocks
    install_mocks(page, stl_path="/tmp/test_chamber.stl")
"""
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import mock_moderation
import mock_modelplace
import mock_ideas
import mock_knowledge
import mock_infra

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


MODERATOR = {"user_id": "u-3001", "email": "moderator@zapusk.io", "name": "Павел Никитин", "roles": ["moderator"], "is_bootstrap": False}
SUPPORT = {"user_id": "u-1004", "email": "support@zapusk.io", "name": "Ольга Кузнецова", "roles": ["support"], "is_bootstrap": False}
EXPORT = {"user_id": "u-2002", "email": "finance@zapusk.io", "name": "Анна Морозова", "roles": ["finance", "export_control"], "is_bootstrap": False}
TRAINER = {"user_id": "u-2101", "email": "trainer@zapusk.io", "name": "Анна Соколова", "roles": ["knowledge_trainer"], "is_bootstrap": False}
ENGINEER = {"user_id": "u-1003", "email": "core@zapusk.io", "name": "Павел Орлов", "roles": ["core_engineer"], "is_bootstrap": False}
ME = {"user_id": "u-root", "email": "igor@zapusk.io", "name": "Игорь Лоскутов", "roles": ["superadmin"], "is_bootstrap": True}

USERS = [
    {"id": "u-1001", "email": "a.smirnov@rocketlab.ru", "name": "Алексей Смирнов", "status": "active", "created_at": ago(days=41), "last_login_at": ago(hours=2), "conversation_count": 14, "device_count": 2, "session_count": 2, "admin_roles": []},
    {"id": "u-1002", "email": "m.petrova@bmstu.ru", "name": "Мария Петрова", "status": "active", "created_at": ago(days=30), "last_login_at": ago(days=1), "conversation_count": 6, "device_count": 1, "session_count": 1, "admin_roles": []},
    {"id": "u-1003", "email": "spam-bot-77@mail.ru", "name": None, "status": "blocked", "created_at": ago(days=12), "last_login_at": ago(days=11), "conversation_count": 48, "device_count": 5, "session_count": 0, "admin_roles": []},
    {"id": "u-1004", "email": "support@zapusk.io", "name": "Ольга Кузнецова", "status": "active", "created_at": ago(days=90), "last_login_at": ago(minutes=20), "conversation_count": 2, "device_count": 1, "session_count": 1, "admin_roles": ["support"]},
    {"id": "u-1005", "email": "d.volkov@npo-energomash.ru", "name": "Дмитрий Волков", "status": "active", "created_at": ago(days=8), "last_login_at": ago(hours=5), "conversation_count": 9, "device_count": 3, "session_count": 3, "admin_roles": []},
    {"id": "u-1006", "email": "e.orlova@spbstu.ru", "name": "Екатерина Орлова", "status": "active", "created_at": ago(days=3), "last_login_at": None, "conversation_count": 0, "device_count": 1, "session_count": 0, "admin_roles": []},
    {"id": "u-1007", "email": "ivan.k@3dprint-lab.ru", "name": "Иван Козлов", "status": "active", "created_at": ago(days=1), "last_login_at": ago(hours=1), "conversation_count": 3, "device_count": 1, "session_count": 1, "admin_roles": []},
]

CONVS = [
    {"id": "c-7f3a9e21-chamber", "title": "Камера сгорания ЖРД 2 кН, регенеративное охлаждение", "owner": "u-1001", "owner_email": "a.smirnov@rocketlab.ru", "created_at": ago(days=5), "updated_at": ago(hours=3), "message_count": 6, "version_count": 3, "last_job_status": "done"},
    {"id": "c-21bd44aa-nozzle", "title": "Сопло Лаваля для стенда", "owner": "u-1002", "owner_email": "m.petrova@bmstu.ru", "created_at": ago(days=9), "updated_at": ago(days=2), "message_count": 12, "version_count": 4, "last_job_status": "error"},
    {"id": "c-90ee12f0-bracket", "title": "Кронштейн крепления насоса", "owner": "anon-5c1e9b77d2", "owner_email": None, "created_at": ago(days=1), "updated_at": ago(hours=20), "message_count": 2, "version_count": 1, "last_job_status": "running"},
    {"id": "c-4410cc8b-injector", "title": "Форсуночная головка, 18 центробежных форсунок", "owner": "u-1005", "owner_email": "d.volkov@npo-energomash.ru", "created_at": ago(days=4), "updated_at": ago(days=4), "message_count": 4, "version_count": 2, "last_job_status": "queued"},
    {"id": "c-b2c0d7aa-empty", "title": None, "owner": "u-1007", "owner_email": "ivan.k@3dprint-lab.ru", "created_at": ago(hours=6), "updated_at": ago(hours=6), "message_count": 1, "version_count": 0, "last_job_status": None},
]

JOBS = [
    {"id": "j-0f1e2d3c4b5a", "conversation_id": "c-4410cc8b-injector", "kind": "cad", "status": "queued", "created_at": ago(minutes=1), "started_at": None, "finished_at": None, "wait_s": 41.0, "run_s": None, "error": None},
    {"id": "j-1a2b3c4d5e6f", "conversation_id": "c-90ee12f0-bracket", "kind": "cad", "status": "running", "created_at": ago(minutes=3), "started_at": ago(minutes=2), "finished_at": None, "wait_s": 8.2, "run_s": 95.0, "error": None},
    {"id": "j-2b3c4d5e6f7a", "conversation_id": "c-7f3a9e21-chamber", "kind": "fem", "status": "done", "created_at": ago(minutes=50), "started_at": ago(minutes=49), "finished_at": ago(minutes=41), "wait_s": 12.0, "run_s": 486.0, "error": None},
    {"id": "j-3c4d5e6f7a8b", "conversation_id": "c-21bd44aa-nozzle", "kind": "cad", "status": "error", "created_at": ago(hours=2), "started_at": ago(hours=2), "finished_at": ago(hours=2), "wait_s": 3.1, "run_s": 27.4, "error": "CadQuery: StdFail_NotDone — не удалось построить оболочку (толщина стенки 0,2 мм меньше минимальной)"},
    {"id": "j-4d5e6f7a8b9c", "conversation_id": "c-7f3a9e21-chamber", "kind": "cad", "status": "done", "created_at": ago(hours=3), "started_at": ago(hours=3), "finished_at": ago(hours=3), "wait_s": 2.4, "run_s": 38.9, "error": None},
    {"id": "j-5e6f7a8b9c0d", "conversation_id": "c-7f3a9e21-chamber", "kind": "fem", "status": "done", "created_at": ago(hours=3), "started_at": ago(hours=3), "finished_at": ago(hours=3), "wait_s": 0.6, "run_s": 4.2, "error": None},
]

MEMBERS = [
    {"user_id": "u-root", "email": "igor@zapusk.io", "name": "Игорь Лоскутов", "roles": ["superadmin"], "is_bootstrap": True, "totp_enabled": True, "added_by_email": None, "created_at": ago(days=120)},
    {"user_id": "u-1004", "email": "support@zapusk.io", "name": "Ольга Кузнецова", "roles": ["support"], "is_bootstrap": False, "totp_enabled": True, "added_by_email": "igor@zapusk.io", "created_at": ago(days=20)},
    {"user_id": "u-root2", "email": "cto@zapusk.io", "name": None, "roles": ["superadmin"], "is_bootstrap": True, "totp_enabled": False, "added_by_email": None, "created_at": None},
    {"user_id": "u-2001", "email": "techno@zapusk.io", "name": "Сергей Белов", "roles": ["technologist", "core_engineer"], "is_bootstrap": False, "totp_enabled": False, "added_by_email": "igor@zapusk.io", "created_at": ago(days=2)},
    {"user_id": "u-2101", "email": "trainer@zapusk.io", "name": "Анна Соколова", "roles": ["knowledge_trainer"], "is_bootstrap": False, "totp_enabled": True, "added_by_email": "igor@zapusk.io", "created_at": ago(days=1)},
    {"user_id": "u-3001", "email": "moderator@zapusk.io", "name": "Павел Никитин", "roles": ["moderator"], "is_bootstrap": False, "totp_enabled": True, "added_by_email": "igor@zapusk.io", "created_at": ago(days=5)},
    {"user_id": "u-2002", "email": "finance@zapusk.io", "name": "Анна Морозова", "roles": ["finance", "export_control"], "is_bootstrap": False, "totp_enabled": True, "added_by_email": "igor@zapusk.io", "created_at": ago(days=7)},
]

TOKENS = []


def reset_tokens():
    TOKENS.clear()
    TOKENS.extend([
        {"id": "tk-1", "name": "Агент-Исследователь", "prefix": "zk_kt_Q7fA2mXc", "member": {"user_id": "u-2101", "email": "trainer@zapusk.io", "name": "Анна Соколова"}, "roles": ["knowledge_trainer"], "scopes": ["knowledge"], "expires_at": iso(NOW + timedelta(days=52)), "created_at": ago(days=8), "created_by": {"id": "u-root", "email": "igor@zapusk.io"}, "last_used_at": ago(minutes=14), "last_used_ip": "10.8.0.12", "revoked_at": None, "revoked_by": None},
        {"id": "tk-2", "name": "Ночная загрузка ГОСТов", "prefix": "zk_kt_b3Kd9PqW", "member": {"user_id": "u-2101", "email": "trainer@zapusk.io", "name": "Анна Соколова"}, "roles": ["knowledge_trainer"], "scopes": ["knowledge"], "expires_at": iso(NOW + timedelta(days=4)), "created_at": ago(days=26), "created_by": {"id": "u-root", "email": "igor@zapusk.io"}, "last_used_at": ago(days=1, hours=3), "last_used_ip": "10.8.0.12", "revoked_at": None, "revoked_by": None},
        {"id": "tk-3", "name": "Тест интеграции", "prefix": "zk_kt_Lm4sTz8R", "member": {"user_id": "u-2101", "email": "trainer@zapusk.io", "name": "Анна Соколова"}, "roles": ["knowledge_trainer"], "scopes": ["knowledge"], "expires_at": iso(NOW + timedelta(days=20)), "created_at": ago(days=10), "created_by": {"id": "u-root", "email": "igor@zapusk.io"}, "last_used_at": None, "last_used_ip": None, "revoked_at": ago(days=9), "revoked_by": {"id": "u-root", "email": "igor@zapusk.io"}},
        {"id": "tk-4", "name": "Пилот Исследователя", "prefix": "zk_kt_x0Vn1GhE", "member": {"user_id": "u-2101", "email": "trainer@zapusk.io", "name": "Анна Соколова"}, "roles": ["knowledge_trainer"], "scopes": ["knowledge"], "expires_at": ago(days=2), "created_at": ago(days=32), "created_by": {"id": "u-root", "email": "igor@zapusk.io"}, "last_used_at": ago(days=3), "last_used_ip": "10.8.0.9", "revoked_at": None, "revoked_by": None},
    ])


reset_tokens()

AUDIT = [
    {"id": 1292, "at": ago(minutes=14), "actor_email": "trainer@zapusk.io", "action": "knowledge.upload", "target_type": "knowledge_source", "target_id": "ks-0161", "reason": None, "details": {"via": "api_token", "token_prefix": "zk_kt_Q7fA2mXc", "file_name": "gost_r_57558.pdf"}, "ip": "10.8.0.12", "via": "api_token"},
    {"id": 1291, "at": ago(minutes=15), "actor_email": "igor@zapusk.io", "action": "admin_token.create", "target_type": "admin_api_token", "target_id": "tk-1", "reason": None, "details": {"token_prefix": "zk_kt_Q7fA2mXc", "member_email": "trainer@zapusk.io", "name": "Агент-Исследователь", "days": 60}, "ip": "185.12.44.7", "via": "session"},
    {"id": 1290, "at": ago(minutes=2), "actor_email": "igor@zapusk.io", "action": "conversation.view", "target_type": "conversation", "target_id": "c-7f3a9e21-chamber", "reason": None, "details": None, "ip": "185.12.44.7"},
    {"id": 1289, "at": ago(minutes=9), "actor_email": "support@zapusk.io", "action": "user.block", "target_type": "user", "target_id": "u-1003", "reason": "Массовая генерация спам-объектов, обращение №4512", "details": {"sessions_deleted": 3}, "ip": "91.204.11.2"},
    {"id": 1289, "at": ago(minutes=32), "actor_email": "igor@zapusk.io", "action": "model.view", "target_type": "conversation", "target_id": "c-7f3a9e21-chamber", "reason": None, "details": {"format": "stl", "version": 3}, "ip": "185.12.44.7"},
    {"id": 1288, "at": ago(minutes=31), "actor_email": "igor@zapusk.io", "action": "model.download", "target_type": "cad_version", "target_id": "c-7f3a9e21-chamber/v3", "reason": None, "details": {"format": "stl", "bytes": 102484}, "ip": "185.12.44.7"},
    {"id": 1287, "at": ago(hours=1), "actor_email": "igor@zapusk.io", "action": "member.add", "target_type": "user", "target_id": "u-2001", "reason": None, "details": {"roles": ["technologist", "core_engineer"]}, "ip": "185.12.44.7"},
    {"id": 1286, "at": ago(hours=2), "actor_email": "unknown@evil.example", "action": "auth.login_failed", "target_type": None, "target_id": None, "reason": None, "details": {"reason": "not_admin"}, "ip": "45.155.205.99"},
    {"id": 1285, "at": ago(hours=2, minutes=5), "actor_email": "igor@zapusk.io", "action": "auth.login", "target_type": None, "target_id": None, "reason": None, "details": {"totp": "ok"}, "ip": "185.12.44.7"},
]


def stats():
    days = []
    counts = [3, 5, 2, 4, 6, 8, 5, 7, 9, 4, 3, 6, 11, 14, 9, 7, 5, 8, 12, 10, 6, 4, 9, 13, 17, 12, 8, 10, 15, 11]
    for i, c in enumerate(counts):
        d = (NOW - timedelta(days=29 - i)).date().isoformat()
        days.append({"date": d, "count": c})
    return {
        "users": {"total": 1284, "new_1d": 11, "new_7d": 78, "new_30d": 253, "active_7d": 412, "blocked": 7},
        "anonymous_owners": 3391,
        "conversations": {"total": 9127, "new_7d": 604},
        "cad_versions": {"total": 21458, "new_7d": 1733},
        "jobs": {"queued": 4, "running": 2, "failed_24h": 9, "done_24h": 512, "avg_wait_s_24h": 6.8, "avg_run_s_24h": 47.3},
        "fem_runs": {"total": 1876, "failed_24h": 1},
        "registrations_by_day": days,
    }


def user_detail(uid):
    u = next((x for x in USERS if x["id"] == uid), None)
    if not u:
        return None
    convs = [{k: c[k] for k in ("id", "title", "created_at", "updated_at", "message_count", "version_count")} for c in CONVS if c["owner"] == uid]
    return {
        **u,
        "devices": [{"device_id_masked": "fp_3a9c…e71b", "created_at": ago(days=40)}, {"device_id_masked": "fp_b04d…19aa", "created_at": ago(days=6)}][: u["device_count"] or 0],
        "sessions": [{"id_prefix": "s_8f2c41", "created_at": ago(hours=2), "expires_at": iso(NOW + timedelta(days=29))}, {"id_prefix": "s_1b7e09", "created_at": ago(days=6), "expires_at": iso(NOW + timedelta(days=24))}][: u["session_count"] or 0],
        "conversations": convs,
        "blocked_reason": "Массовая генерация спам-объектов, обращение №4512" if u["status"] == "blocked" else None,
        "blocked_at": ago(minutes=9) if u["status"] == "blocked" else None,
        "blocked_by": "u-1004" if u["status"] == "blocked" else None,
        "blocked_by_email": "support@zapusk.io" if u["status"] == "blocked" else None,
    }


def conv_detail(cid):
    c = next((x for x in CONVS if x["id"] == cid), None)
    if not c:
        return None
    base = f"/v1/admin/conversations/{cid}/versions"
    versions = []
    for v in range(1, (c["version_count"] or 0) + 1):
        versions.append({
            "version": v,
            "created_at": ago(hours=3 * (c["version_count"] - v + 1)),
            "params": {"thrust_n": 2000, "chamber_pressure_bar": 20 + v * 5, "throat_diameter_mm": 14.2, "contraction_ratio": 4.5, "expansion_ratio": 6.0, "wall_thickness_mm": 1.2, "cooling_channels": 36 + v * 6, "material": "Inconel 718 (SLM)"},
            "generation_report": {"status": "ok", "engine": "CadQuery 2.4 / OCCT 7.7", "duration_s": 38.9, "triangles": 2048, "watertight": True, "min_wall_mm": 1.2, "volume_cm3": 182.4, "mass_g": 1497.5, "warnings": ["Угол нависания 52° в зоне коллектора — нужны поддержки"]},
            "stl_url": f"{base}/{v}/stl",
            "step_url": f"{base}/{v}/step",
        })
    messages = [
        {"id": "m1", "role": "user", "content": "Нужна камера сгорания ЖРД на 2 кН, керосин + кислород, давление 25 бар. Печать SLM из Inconel 718.", "created_at": ago(days=5), "cad_version": None},
        {"id": "m2", "role": "assistant", "content": "Рассчитал основные размеры: диаметр критики 14,2 мм, степень расширения 6. Построил первую версию с 42 каналами охлаждения.", "created_at": ago(days=5), "cad_version": 1},
        {"id": "m3", "role": "user", "content": "Увеличь давление до 30 бар и добавь каналов.", "created_at": ago(days=4), "cad_version": None},
        {"id": "m4", "role": "assistant", "content": "Готово: 30 бар, 48 каналов, стенка 1,2 мм. Отчёт проверки печатаемости — во вкладке версии.", "created_at": ago(days=4), "cad_version": 2},
        {"id": "m5", "role": "user", "content": "Сделай фланец под стандартную форсуночную головку М8×6.", "created_at": ago(hours=4), "cad_version": None},
        {"id": "m6", "role": "assistant", "content": "Добавил фланец с 6 отверстиями М8 на диаметре 96 мм. Это версия v3.", "created_at": ago(hours=3), "cad_version": 3},
    ][: max(c["message_count"], 1)]
    return {
        "id": cid, "title": c["title"], "owner": c["owner"], "owner_email": c["owner_email"],
        "messages": messages, "versions": versions,
        "jobs": [j for j in JOBS if j["conversation_id"] == cid],
        "fem_runs": [{"id": "fem-91ab22c0d1", "version": 2, "status": "done", "created_at": ago(days=4), "error": None}, {"id": "fem-77cd01ee3f", "version": 3, "status": "failed", "created_at": ago(hours=2), "error": "Сетка не построена: самопересечение в зоне фланца"}] if c["version_count"] >= 3 else [],
    }


def err(route, status, code, message):
    route.fulfill(status=status, content_type="application/json", body=json.dumps({"detail": {"code": code, "message": message}}, ensure_ascii=False))


def ok(route, data, status=200):
    if data is None:
        route.fulfill(status=204, body="")
    else:
        route.fulfill(status=status, content_type="application/json", body=json.dumps(data, ensure_ascii=False))


def page_of(items, q):
    limit = int(q.get("limit", ["50"])[0])
    offset = int(q.get("offset", ["0"])[0])
    return {"total": len(items), "items": items[offset: offset + limit]}


def install_mocks(page, stl_path, me=ME, log=None, total_users=None):
    stl_bytes = open(stl_path, "rb").read()
    state = {"me": me}

    def handler(route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = parse_qs(url.query)
        method = req.method
        body = {}
        if req.post_data_buffer and "multipart" not in (req.headers.get("content-type") or ""):
            try:
                body = json.loads(req.post_data)
            except Exception:
                body = {}
        if log is not None:
            log.append((method, path, url.query, body))

        if path == "/admin/auth/login" and method == "POST":
            if body.get("password") != "secret":
                return err(route, 401, "invalid_credentials", "Неверная почта или пароль")
            if body.get("email", "").startswith("new"):
                secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"
                return ok(route, {"status": "totp_setup", "challenge": "ch-setup", "secret": secret, "otpauth_uri": f"otpauth://totp/ZAPUSK%20Admin:{body['email']}?secret={secret}&issuer=ZAPUSK%20Admin"})
            return ok(route, {"status": "totp_required", "challenge": "ch-req"})
        if path == "/admin/auth/totp" and method == "POST":
            if body.get("code") != "123456":
                return err(route, 401, "invalid_totp", "Неверный код. Осталось попыток: 4")
            return ok(route, {"token": "adm-token", "expires_at": iso(NOW + timedelta(hours=12)), "me": state["me"]})

        auth = req.headers.get("authorization", "")
        if not auth.startswith("Bearer "):
            return err(route, 401, "admin_auth_required", "Требуется вход в панель администратора")
        if auth == "Bearer expired":
            return err(route, 401, "admin_auth_required", "Сессия истекла")

        if path == "/admin/auth/logout":
            return ok(route, None)
        if path == "/admin/me":
            return ok(route, state["me"])
        if path == "/admin/stats":
            return ok(route, {**stats(), **mock_moderation.stats_extra(state["me"]), **mock_ideas.stats_extra(state["me"])})
        def raw(data, ctype, name):
            return route.fulfill(status=200, body=data, headers={"Content-Type": ctype, "Content-Disposition": f'attachment; filename="{name}"', "Access-Control-Allow-Origin": "*"})
        res = mock_infra.handle(path, method, q, state["me"], lambda d, s=200: ok(route, d, s), lambda s, c, msg: err(route, s, c, msg))
        if res is not None or path.startswith("/admin/infra"):
            return res
        res = mock_knowledge.handle(path, method, q, body, state["me"], lambda d, s=200: ok(route, d, s), lambda s, c, msg: err(route, s, c, msg), req.post_data_buffer if method == "POST" else None)
        if res is not None or path.startswith("/admin/knowledge"):
            return res
        res = mock_ideas.handle(path, method, q, body, state["me"], lambda d, s=200: ok(route, d, s), lambda s, c, msg: err(route, s, c, msg), raw)
        if res is not None or path.startswith("/admin/ideas"):
            return res
        res = mock_modelplace.handle(path, method, q, body, state["me"], lambda d, s=200: ok(route, d, s), lambda s, c, msg: err(route, s, c, msg), raw)
        if res is not None or path.startswith("/admin/modelplace"):
            return res
        res = mock_moderation.handle(path, method, q, body, state["me"], lambda d, s=200: ok(route, d, s), lambda s, c, msg: err(route, s, c, msg))
        if res is not None or path.startswith("/admin/moderation"):
            return res
        if path == "/admin/users":
            items = USERS
            if q.get("status"):
                items = [u for u in items if u["status"] == q["status"][0]]
            if q.get("q"):
                s = q["q"][0].lower()
                items = [u for u in items if s in u["email"].lower() or s in (u["name"] or "").lower()]
            res = page_of(items, q)
            if total_users and not q.get("q") and not q.get("status"):
                res["total"] = total_users
            return ok(route, {**res, "anonymous_owners": 3391})
        m = re.fullmatch(r"/admin/users/([^/]+)", path)
        if m:
            d = user_detail(m.group(1))
            return ok(route, d) if d else err(route, 404, "not_found", "Пользователь не найден")
        m = re.fullmatch(r"/admin/users/([^/]+)/(block|unblock|sessions)", path)
        if m:
            u = next(x for x in USERS if x["id"] == m.group(1))
            if m.group(2) == "block":
                u["status"] = "blocked"; u["session_count"] = 0
            elif m.group(2) == "unblock":
                u["status"] = "active"
            else:
                u["session_count"] = 0
                return ok(route, None)
            if not body.get("reason"):
                return err(route, 422, "reason_required", "Укажите причину")
            return ok(route, u)
        if path == "/admin/conversations":
            items = CONVS
            if q.get("q"):
                s = q["q"][0].lower()
                items = [c for c in items if s in (c["title"] or "").lower() or s in c["id"]]
            return ok(route, page_of(items, q))
        m = re.fullmatch(r"/admin/conversations/([^/]+)/versions/(\d+)/(stl|step)", path)
        if m:
            if m.group(3) == "stl":
                return route.fulfill(status=200, body=stl_bytes, headers={"Content-Type": "model/stl", "Content-Disposition": f'attachment; filename="chamber_v{m.group(2)}.stl"'})
            return route.fulfill(status=200, body=b"ISO-10303-21;\nEND-ISO-10303-21;\n", headers={"Content-Type": "application/step"})
        m = re.fullmatch(r"/admin/conversations/([^/]+)", path)
        if m:
            d = conv_detail(m.group(1))
            return ok(route, d) if d else err(route, 404, "not_found", "Объект не найден")
        if path == "/admin/jobs":
            items = JOBS
            if q.get("status"):
                items = [j for j in items if j["status"] == q["status"][0]]
            if q.get("kind"):
                items = [j for j in items if j["kind"] == q["kind"][0]]
            return ok(route, page_of(items, q))
        if "superadmin" not in state["me"]["roles"] and (path.startswith("/admin/members") or path.startswith("/admin/audit") or path.startswith("/admin/api-tokens")):
            return err(route, 403, "forbidden", "Недостаточно прав")
        if path == "/admin/api-tokens" and method == "GET":
            def st(t):
                return "revoked" if t["revoked_at"] else ("expired" if t["expires_at"] <= iso(NOW) else "active")
            items = [{**t, "status": st(t)} for t in TOKENS]
            if q.get("status"):
                items = [t for t in items if t["status"] == q["status"][0]]
            return ok(route, {"items": items, "total": len(items)})
        if path == "/admin/api-tokens" and method == "POST":
            mem = next((x for x in MEMBERS if x["user_id"] == body.get("member_user_id")), None)
            if not mem:
                return err(route, 404, "member_not_found", "Сотрудник не найден")
            if "knowledge_trainer" not in mem["roles"]:
                return err(route, 422, "member_not_trainer", "Токен выдаётся только сотруднику с ролью «Обучение ядра знаний»")
            if not 1 <= int(body.get("days") or 0) <= 90:
                return err(route, 422, "invalid_field", "Срок: от 1 до 90 дней")
            now_ = NOW
            active = [t for t in TOKENS if t["member"]["user_id"] == mem["user_id"] and not t["revoked_at"] and t["expires_at"] > iso(now_)]
            if len(active) >= 3:
                return err(route, 409, "token_limit", "У сотрудника уже 3 действующих токена. Отзовите один из них")
            tok = "zk_kt_" + "R8mX2vQ9pL4tN7wK1cZ5bH3jF6sD0aYeUiOgTqWr"
            item = {"id": f"tk-{len(TOKENS) + 1}", "name": body["name"], "prefix": tok[:14], "member": {"user_id": mem["user_id"], "email": mem["email"], "name": mem["name"]}, "roles": ["knowledge_trainer"], "scopes": ["knowledge"], "expires_at": iso(NOW + timedelta(days=int(body["days"]))), "created_at": iso(NOW), "created_by": {"id": state["me"]["user_id"], "email": state["me"]["email"]}, "last_used_at": None, "last_used_ip": None, "revoked_at": None, "revoked_by": None, "status": "active"}
            TOKENS.insert(0, item)
            AUDIT.insert(0, {"id": 1300 + len(TOKENS), "at": iso(NOW), "actor_email": state["me"]["email"], "action": "admin_token.create", "target_type": "admin_api_token", "target_id": item["id"], "reason": None, "details": {"token_prefix": item["prefix"], "member_email": mem["email"], "name": item["name"], "days": body["days"]}, "ip": "185.12.44.7", "via": "session"})
            return ok(route, {"token": tok, "item": item}, 201)
        m = re.fullmatch(r"/admin/api-tokens/([^/]+)/revoke", path)
        if m and method == "POST":
            t = next((x for x in TOKENS if x["id"] == m.group(1)), None)
            if not t:
                return err(route, 404, "not_found", "Токен не найден")
            if t["revoked_at"]:
                return err(route, 409, "already_revoked", "Токен уже отозван")
            t["revoked_at"] = iso(NOW)
            t["revoked_by"] = {"id": state["me"]["user_id"], "email": state["me"]["email"]}
            AUDIT.insert(0, {"id": 1400 + len(AUDIT), "at": iso(NOW), "actor_email": state["me"]["email"], "action": "admin_token.revoke", "target_type": "admin_api_token", "target_id": t["id"], "reason": None, "details": {"token_prefix": t["prefix"], "member_email": t["member"]["email"], "name": t["name"]}, "ip": "185.12.44.7", "via": "session"})
            return ok(route, {**t, "status": "revoked"})
        if path == "/admin/members" and method == "GET":
            return ok(route, MEMBERS)
        if path == "/admin/members" and method == "POST":
            email = body.get("email", "")
            if any(x["email"] == email for x in MEMBERS):
                return err(route, 409, "already_member", "Пользователь уже администратор")
            u = next((x for x in USERS if x["email"] == email), None)
            if not u:
                return err(route, 404, "user_not_found", "User not found")
            MEMBERS.append({"user_id": u["id"], "email": email, "name": u["name"], "roles": body.get("roles", []), "is_bootstrap": False, "totp_enabled": False, "added_by_email": state["me"]["email"], "created_at": iso(NOW)})
            return ok(route, MEMBERS[-1], 201)
        m = re.fullmatch(r"/admin/members/([^/]+)", path)
        if m and method == "PATCH" and m.group(1) == state["me"]["user_id"]:
            return err(route, 400, "cannot_modify_self", "Нельзя менять собственные роли")
        m = re.fullmatch(r"/admin/members/([^/]+)(/reset-totp)?", path)
        if m:
            mem = next(x for x in MEMBERS if x["user_id"] == m.group(1))
            if m.group(2):
                mem["totp_enabled"] = False
            elif method == "PATCH":
                mem["roles"] = body.get("roles", [])
            elif method == "DELETE":
                MEMBERS.remove(mem)
            return ok(route, None)
        if path == "/admin/audit":
            items = AUDIT
            if q.get("action"):
                a = q["action"][0]
                items = [x for x in items if (x["action"].startswith(a[:-1]) if a.endswith("*") else x["action"] == a)]
            return ok(route, page_of(items, q))
        return err(route, 404, "not_found", "Не найдено")

    page.route(re.compile(r".*/api/.*"), handler)
