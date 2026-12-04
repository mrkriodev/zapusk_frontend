"""T134: раздел «Агенты» — статус, журнал, разметка выборки, стоп/пауза/возобновление. Мок-API, preview на :4236.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4236 --strictPort &
python3 admin/e2e/agents_screens.py [OUT_DIR]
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
from mock_api import ME, install_mocks
from ideas2_screens_helpers import ARGS, no_clip

BASE = "http://localhost:4236"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/agents_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
OWNER = {"user_id": "u-1009", "email": "agents@zapusk.io", "name": "Анна Белова", "roles": ["agent_owner"], "is_bootstrap": False}
NOW = datetime(2026, 12, 3, 16, 40, tzinfo=timezone.utc)


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


def rule(action, kind, method, path, label):
    return {"action": action, "kind": kind, "method": method, "path": path, "label": label}


LAB_RULES = [
    rule("lab.conversations", "read", "GET", "/v1/conversations", "Список задач Лаборатории"),
    rule("lab.chat", "prepare", "POST", "/v1/conversations/{conversation_id}/chat", "Сообщение в чат задачи"),
    rule("run_lab_task", "execute", "POST", "/v1/conversations/{conversation_id}/generate", "Запуск генерации (run_lab_task)"),
    rule("lab.revise", "execute", "POST", "/v1/conversations/{conversation_id}/revise", "Доработка модели"),
    rule("run_analysis", "execute", "POST", "/v1/conversations/{conversation_id}/cad/{version}/fem", "Прочностной расчёт (run_analysis)"),
    rule("get_job_status", "read", "GET", "/v1/jobs/{job_id}", "Статус задания"),
    rule("lab.cad_export", "read", "GET", "/v1/conversations/{conversation_id}/cad/{version}/export", "Экспорт CAD"),
    rule("rag.ask", "read", "POST", "/v1/rag/ask", "Вопрос к ядру знаний"),
]
KA_RULES = [
    rule("rag.ask", "read", "POST", "/v1/rag/ask", "Вопрос к ядру знаний"),
    rule("knowledge.overview", "read", "GET", "/v1/admin/knowledge/overview", "Сводка ядра знаний"),
    rule("knowledge.sources", "read", "GET", "/v1/admin/knowledge/sources", "Список источников"),
    rule("upload_core_source", "execute", "POST", "/v1/admin/knowledge/sources", "Загрузка источника (upload_core_source)"),
    rule("knowledge.source_patch", "execute", "PATCH", "/v1/admin/knowledge/sources/{source_id}", "Правка карточки источника"),
]
SUP_RULES = [
    rule("get_job_status", "read", "GET", "/v1/jobs/{job_id}", "Статус задания"),
    rule("support.capabilities", "read", "GET", "/v1/capabilities", "Возможности платформы"),
    rule("ideas.queue", "read", "GET", "/v1/admin/ideas", "Очередь идей"),
    rule("ideas.triage", "prepare", "POST", "/v1/admin/ideas/{idea_id}/triage", "Черновик разбора идеи"),
]


def errs(reviewed, errors, pending, threshold=0.03):
    rate = errors / reviewed if reviewed else None
    return {"reviewed": reviewed, "errors": errors, "rate": rate, "threshold": threshold, "exceeded": bool(rate is not None and rate > threshold), "pending": pending, "since": ago(days=30)}


def agent(key, name, role, risk, decides, status, mode, rules, e, a24, d24, tokens, na=(), status_reason=None, mode_reason=None):
    return {"key": key, "name": name, "role": role, "risk": risk, "decides": decides, "status": status, "status_reason": status_reason, "mode": mode, "mode_reason": mode_reason,
            "sample_rate": 0.1, "owner_user_id": "u-root", "owner_email": "igor@zapusk.io", "errors": e, "actions_24h": a24, "denied_24h": d24,
            "last_action_at": ago(minutes=4) if a24 else None, "tokens_active": sum(1 for t in tokens if t["status"] == "active"), "allowlist": rules,
            "not_available": list(na), "updated_at": ago(hours=2), "tokens": tokens}


def token(i, name, status, days_ago):
    return {"id": f"00000000-0000-4000-8000-00000000000{i}", "name": name, "prefix": f"zk_ag_{'aB3x9Q7k'[:4]}{i}", "status": status, "expires_at": ago(days=days_ago - 90),
            "created_at": ago(days=days_ago), "last_used_at": ago(minutes=4) if status == "active" else ago(days=days_ago - 5), "revoked_at": ago(days=3) if status == "revoked" else None}


def initial():
    return {
        "lab_engineer": agent("lab_engineer", "ИИ-инженер Лаборатории", "agent:lab_engineer", 1, "автономно в задаче пользователя", "active", "auto", LAB_RULES,
                              errs(46, 1, 7), 312, 2, [token(1, "Лаборатория, прод", "active", 12), token(2, "Лаборатория, тест", "revoked", 40)], na=["estimate_part"]),
        "knowledge_analyst": agent("knowledge_analyst", "Аналитик ядра знаний", "agent:knowledge_analyst", 1, "готовит, решает человек", "active", "prepare", KA_RULES,
                                   errs(19, 1, 3), 58, 6, [token(3, "Аналитик ядра", "active", 8)], mode_reason="Режим этапа 1: только подготовка"),
        "support_l1": agent("support_l1", "Поддержка первой линии", "agent:support_l1", 0, "отвечает по базе, спорное — человеку", "paused", "auto", SUP_RULES,
                            errs(12, 0, 2), 41, 0, [token(4, "Поддержка L1", "active", 20)], na=["get_balance", "get_pricing"], status_reason="Обновляем шаблоны ответов, вернём после проверки"),
        "export_control": agent("export_control", "Помощник экспортного контроля", "agent:export_control", 4, "только подготовка, решение человека", "disabled", "prepare", [],
                                errs(0, 0, 0), 0, 0, [], status_reason="Этап 1: зарегистрирован, выключен"),
    }


def action(i, key, act, kind, method, path, obj, result, mins, status=200, error=None, sampled=False, review=None, reason=None, actor=None, dur=180, note=None):
    return {"id": i, "at": ago(minutes=mins), "agent_key": key, "role": f"agent:{key}", "token_prefix": None if kind == "control" else "zk_ag_aB3x1",
            "actor_email": actor, "action": act, "kind": kind, "method": method, "path": path, "object": obj, "result": result, "http_status": status,
            "error": error, "reason": reason, "duration_ms": dur if kind != "control" else None, "sampled": sampled, "review": review, "review_note": note,
            "reviewed_by": "igor@zapusk.io" if review else None, "reviewed_at": ago(minutes=mins - 1) if review else None}


def actions():
    c = "conversation_id=3f2a9c1e"
    return [
        action(1048, "lab_engineer", "run_lab_task", "execute", "POST", "/v1/conversations/3f2a9c1e/generate", c, "ok", 4, 202, sampled=True, dur=1240),
        action(1047, "lab_engineer", "lab.chat", "prepare", "POST", "/v1/conversations/3f2a9c1e/chat", c, "ok", 5, sampled=True, dur=2310),
        action(1046, "knowledge_analyst", "upload_core_source", "execute", "POST", "/v1/admin/knowledge/sources", None, "blocked", 9, 409, "agent_prepare_only"),
        action(1045, "lab_engineer", "DELETE /v1/conversations/{id}", None, "DELETE", "/v1/conversations/77c1d0aa", None, "denied", 11, 403, "agent_forbidden"),
        action(1044, "lab_engineer", "run_analysis", "execute", "POST", "/v1/conversations/3f2a9c1e/cad/3/fem", "conversation_id=3f2a9c1e, version=3", "error", 14, 422, "fem_mesh_failed", sampled=True, dur=8120),
        action(1043, "support_l1", "support.capabilities", "read", "GET", "/v1/capabilities", None, "denied", 20, 403, "agent_paused"),
        action(1042, "support_l1", "control.pause", "control", None, None, "agent:support_l1", "ok", 26, None, reason="Обновляем шаблоны ответов, вернём после проверки", actor="igor@zapusk.io"),
        action(1041, "knowledge_analyst", "rag.ask", "read", "POST", "/v1/rag/ask", None, "ok", 31, sampled=True, review="error", note="Источник не из домена термодинамики", dur=940),
        action(1040, "lab_engineer", "get_job_status", "read", "GET", "/v1/jobs/9a01", "job_id=9a01", "ok", 33, sampled=True, review="ok", dur=35),
        action(1039, "knowledge_analyst", "control.prepare_only", "control", None, None, "agent:knowledge_analyst", "ok", 30, None, reason="Доля ошибок 5,3 % выше порога 3 % (1 из 19)", actor="system"),
        action(1038, "lab_engineer", "control.token_issue", "control", None, None, "token:zk_ag_aB3x1", "ok", 60 * 24 * 12, None, reason="Запуск агента этапа 1", actor="igor@zapusk.io"),
    ]


def ok(route, data, status=200):
    route.fulfill(status=status, content_type="application/json", body=json.dumps(data, ensure_ascii=False))


def err(route, status, code, message):
    ok(route, {"detail": {"code": code, "message": message}}, status)


def install_agents(page, state):
    def out(a, detail=False):
        d = copy.deepcopy(a)
        if not detail:
            d.pop("tokens")
        return d

    def handler(route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        body = json.loads(req.post_data) if req.post_data else {}
        A, L = state["agents"], state["log"]
        if path == "/admin/agents":
            return ok(route, {"items": [out(a) for a in A.values()]})
        if path in ("/admin/agents/log", "/admin/agents/review"):
            items = L
            if q.get("agent"):
                items = [x for x in items if x["agent_key"] == q["agent"]]
            if path.endswith("/review"):
                st = q.get("status", "pending")
                items = [x for x in items if x["sampled"] and (st == "all" or (x["review"] is None) == (st == "pending"))]
            for f in ("result", "kind"):
                if q.get(f):
                    items = [x for x in items if x[f] == q[f]]
            if q.get("review") == "pending":
                items = [x for x in items if x["sampled"] and not x["review"]]
            elif q.get("review"):
                items = [x for x in items if x["review"] == q["review"]]
            if q.get("action"):
                a = q["action"]
                items = [x for x in items if (x["action"].startswith(a[:-1]) if a.endswith("*") else x["action"] == a)]
            return ok(route, {"items": items, "total": len(items), "limit": 50, "offset": 0})
        m = re.fullmatch(r"/admin/agents/log/(\d+)/review", path)
        if m:
            it = next(x for x in L if x["id"] == int(m.group(1)))
            it.update(review=body["verdict"], review_note=body.get("note"), reviewed_by=state["me"]["email"], reviewed_at=iso(NOW))
            ag = A[it["agent_key"]]
            e = ag["errors"]
            e["reviewed"] += 1
            e["errors"] += body["verdict"] == "error"
            e["pending"] = max(0, e["pending"] - 1)
            e["rate"] = e["errors"] / e["reviewed"]
            switched = e["rate"] > e["threshold"] and ag["mode"] == "auto"
            e["exceeded"] = e["rate"] > e["threshold"]
            if switched:
                ag["mode"] = "prepare"
                ag["mode_reason"] = f"Доля ошибок {e['rate']*100:.1f} % выше порога {e['threshold']*100:.0f} %".replace(".", ",")
            return ok(route, {"item": it, "agent": out(ag), "switched_to_prepare": switched})
        m = re.fullmatch(r"/admin/agents/([a-z_0-9]+)(?:/(stop|pause|resume|tokens))?(?:/([^/]+)/revoke)?", path)
        if m and m.group(1) in A:
            ag = A[m.group(1)]
            op = m.group(2)
            if op == "stop":
                ag.update(status="stopped", status_reason=body["reason"])
                for t in ag["tokens"]:
                    if t["status"] == "active":
                        t.update(status="revoked", revoked_at=iso(NOW))
                ag["tokens_active"] = 0
            elif op == "pause":
                ag.update(status="paused", status_reason=body["reason"])
            elif op == "resume":
                ag.update(status="active", status_reason=body["reason"], mode=body.get("mode") or ag["mode"])
                if ag["mode"] == "auto":
                    ag["errors"].update(reviewed=0, errors=0, rate=None, exceeded=False, since=iso(NOW))
                    ag["mode_reason"] = None
            elif op == "tokens" and m.group(3):
                t = next(x for x in ag["tokens"] if x["id"] == m.group(3))
                t.update(status="revoked", revoked_at=iso(NOW))
                ag["tokens_active"] -= 1
                return ok(route, t)
            elif op == "tokens":
                t = {"id": "00000000-0000-4000-8000-000000000009", "name": body["name"], "prefix": "zk_ag_Q7k2m", "status": "active", "expires_at": iso(NOW + timedelta(days=body["days"])),
                     "created_at": iso(NOW), "last_used_at": None, "revoked_at": None}
                ag["tokens"].insert(0, t)
                ag["tokens_active"] += 1
                return ok(route, {"token": "zk_ag_Q7k2mT8vLx4NcR1pZw6YhE3sKd9GbF5uJa2Wq0", "item": t}, 201)
            elif req.method == "PATCH":
                ag["errors"]["threshold"] = body["error_threshold"]
                ag["sample_rate"] = body["sample_rate"]
            return ok(route, out(ag, True))
        return err(route, 404, "agent_not_found", "Агент не найден")

    page.route(re.compile(r".*/api/admin/agents.*"), handler)


def admin_page(browser, me=ME, width=1440, dark=False):
    opts = {"viewport": {"width": width, "height": 950 if width > 600 else 844}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if width < 600:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=me)
    state = {"agents": initial(), "log": actions(), "me": me}
    install_agents(page, state)
    return page, errors, state


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(250)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", name)


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Список агентов: светлая, тёмная, телефон
    for width, dark, name in ((1440, False, "01_list"), (1440, True, "02_list_dark"), (390, False, "03_list_mobile")):
        page, errors, _ = admin_page(browser, width=width, dark=dark)
        page.goto(BASE + "/agents")
        expect(page.get_by_role("link", name="ИИ-инженер Лаборатории")).to_be_visible()
        expect(page.get_by_text("Пауза", exact=True).first).to_be_visible()
        shot(page, name)
        assert not errors, errors
        page.context.close()

    page, errors, state = admin_page(browser)
    # 2. Карточка агента: паспорт, токены
    page.goto(BASE + "/agents/lab_engineer")
    expect(page.get_by_text("Запуск генерации (run_lab_task)")).to_be_visible()
    expect(page.get_by_text("Нет ручки в API, недоступно агенту: estimate_part")).to_be_visible()
    shot(page, "04_card_lab")

    # 3. Стоп без причины — ошибка; с причиной — статус «Остановлен», токены отозваны
    page.get_by_role("button", name="Остановить: ИИ-инженер Лаборатории").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_role("button", name="Остановить").click()
    expect(dlg.get_by_text("Укажите причину")).to_be_visible()
    shot(page, "05_stop_reason_required", full=False)
    dlg.get_by_role("textbox").fill("Ошибки в расчётах FEM, разбираемся")
    dlg.get_by_role("button", name="Остановить").click()
    expect(page.get_by_role("status")).to_contain_text("Агент остановлен, токены отозваны")
    assert state["agents"]["lab_engineer"]["status"] == "stopped" and state["agents"]["lab_engineer"]["tokens_active"] == 0
    shot(page, "06_card_stopped")

    # 4. Возобновление с выбором режима
    page.get_by_role("button", name="Возобновить: ИИ-инженер Лаборатории").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_text("Только подготовка", exact=True).click()
    dlg.get_by_role("textbox").fill("Исправлено, проверяем в режиме подготовки")
    shot(page, "07_resume_dialog", full=False)
    dlg.get_by_role("button", name="Возобновить").click()
    expect(page.get_by_role("status")).to_contain_text("Агент возобновлён")
    assert state["agents"]["lab_engineer"]["mode"] == "prepare"

    # 5. Выпуск токена (superadmin)
    page.get_by_role("button", name="Выпустить токен").click()
    page.get_by_role("dialog").get_by_role("button", name="Выпустить").click()
    expect(page.locator("#agent-token-value")).to_contain_text("zk_ag_")
    shot(page, "08_token_shown", full=False)
    page.get_by_role("button", name="Я сохранил токен").click()

    # 6. Журнал с фильтрами
    page.goto(BASE + "/agents/log")
    expect(page.get_by_text("Нет в паспорте")).to_be_visible()
    shot(page, "09_log")
    page.get_by_label("Результат").select_option("denied")
    expect(page.get_by_text("Агент на паузе")).to_be_visible()
    expect(page.get_by_text("Режим «Подготовка»")).to_have_count(0)
    shot(page, "10_log_denied")
    page.get_by_label("Результат").select_option("")
    page.get_by_placeholder("Действие: chat.send или control.*").fill("control.*")
    expect(page.get_by_text("Автоматически: только подготовка")).to_be_visible()
    shot(page, "11_log_control")

    # 7. Разметка: «ок» и «ошибка» → переход в «только подготовка» у агента в авто
    state["agents"]["lab_engineer"].update(mode="auto", mode_reason=None)
    state["agents"]["lab_engineer"]["errors"].update(reviewed=30, errors=0, rate=0.0, exceeded=False)
    page.goto(BASE + "/agents/review")
    expect(page.get_by_role("button", name="Ок: действие 1048")).to_be_visible()
    shot(page, "12_review_queue")
    page.get_by_role("button", name="Ок: действие 1048").click()
    expect(page.get_by_role("status")).to_contain_text("#1048 размечено «ок»")
    page.get_by_role("button", name="Ошибка: действие 1044").click()
    page.get_by_role("dialog").get_by_role("textbox").fill("Сетка не построилась, агент не сообщил пользователю")
    shot(page, "13_review_error_dialog", full=False)
    page.get_by_role("dialog").get_by_role("button", name="Ошибка").click()
    expect(page.get_by_role("status")).to_contain_text("переведён в режим «только подготовка»")
    assert state["agents"]["lab_engineer"]["mode"] == "prepare"
    shot(page, "14_review_switched")
    page.get_by_label("Статус разметки").select_option("reviewed")
    expect(page.get_by_text("Источник не из домена термодинамики")).to_be_visible()
    shot(page, "15_review_done")

    # 8. Карточка с превышенным порогом
    page.goto(BASE + "/agents/lab_engineer")
    expect(page.get_by_role("alert")).to_contain_text("выше порога")
    shot(page, "16_card_threshold")

    # 9. Карточка выключенного агента
    page.goto(BASE + "/agents/export_control")
    expect(page.get_by_text("Разрешённых действий нет")).to_be_visible()
    shot(page, "17_card_export_disabled")
    assert not errors, errors
    page.context.close()

    # 10. Владелец агентов: управление есть, выпуска токенов нет
    page, errors, _ = admin_page(browser, me=OWNER)
    page.goto(BASE + "/agents/knowledge_analyst")
    expect(page.get_by_role("button", name="Пауза: Аналитик ядра знаний")).to_be_visible()
    expect(page.get_by_role("button", name="Выпустить токен")).to_have_count(0)
    shot(page, "18_owner_card")
    page.goto(BASE + "/agents/review?agent=knowledge_analyst&status=all")
    shot(page, "19_owner_review")
    assert not errors, errors
    page.context.close()

    # 11. Поддержка без роли — нет пункта меню и доступа
    page, errors, _ = admin_page(browser, me={**OWNER, "roles": ["support"]})
    page.goto(BASE + "/agents")
    expect(page.get_by_role("link", name="Агенты")).to_have_count(0)
    shot(page, "20_support_forbidden", full=False)
    page.context.close()
    browser.close()
print("OK")
