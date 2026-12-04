"""T147: мок исполнителей агентов (контракт v1 infra_backend_dev, feature/agents-runners).

GET  /admin/agents/runners
GET  /admin/agents/{key}/runner
POST /admin/agents/{key}/runner/run          (superadmin, agent_owner) → 202 RunOut
GET  /admin/agents/knowledge_analyst/reports/latest  (superadmin, agent_owner, core_engineer)
+ /admin/conversations/c-7f3a9e21-chamber с generation_report.agent_review у последней версии.
"""
import copy
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from mock_api import conv_detail

NOW = datetime.now(timezone.utc).replace(second=0, microsecond=0)


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


def run(i, mins, status, trigger="schedule", actions=0, errors=0, summary=None, error=None, skipped=None, dur=95):
    started = NOW - timedelta(minutes=mins)
    fin = None if status == "running" else iso(started + timedelta(seconds=dur))
    return {"id": f"run-{i}", "started_at": iso(started), "finished_at": fin, "status": status, "trigger": trigger, "actions": actions, "errors": errors,
            "summary": summary, "error": error, "skipped_reason": skipped}


def runners():
    sup_runs = [run(100 + k, 5 * k + 2, "ok", actions=3 - k % 3, summary=f"Ответил на {3 - k % 3} обращения, спорное передано человеку" if k % 3 != 2 else "Новых обращений нет", dur=40) for k in range(12)]
    sup_runs[3] = run(103, 17, "error", actions=1, errors=1, error={"code": "llm_timeout", "message": "Модель не ответила за 60 с"}, dur=61)
    lab_runs = [run(200 + k, 60 * k + 12, "skipped", skipped="flag_off", dur=0) for k in range(5)]
    ka_runs = [
        run(300, 9 * 60 + 30, "ok", actions=14, summary="Разобрано 412 вопросов за неделю, отчёт «что добавить»: 5 тем", dur=214),
        run(301, 33 * 60 + 30, "ok", trigger="manual", actions=9, summary="Проверка источников: 3 не находят себя", dur=180),
        run(302, 57 * 60 + 30, "error", actions=2, errors=1, error={"code": "rag_unavailable", "message": "Ядро знаний не ответило: 503"}, dur=31),
    ]
    return {
        "support_l1": {"agent_key": "support_l1", "name": "Поддержка первой линии", "flag": {"name": "AGENT_SUPPORT_L1_ENABLED", "enabled": True},
                       "agent_status": "active", "mode": "auto", "schedule": "по новым идеям, проверка каждую минуту", "last_run": sup_runs[0], "next_run_at": None,
                       "runs_24h": 288, "actions_24h": 41, "errors_24h": 2, "token_configured": True, "last_error": {"at": sup_runs[3]["started_at"], **sup_runs[3]["error"]}, "runs": sup_runs},
        "knowledge_analyst": {"agent_key": "knowledge_analyst", "name": "Аналитик ядра знаний", "flag": {"name": "AGENT_KNOWLEDGE_ANALYST_ENABLED", "enabled": True},
                              "agent_status": "active", "mode": "prepare", "schedule": "раз в сутки, 04:00 МСК", "last_run": ka_runs[0], "next_run_at": iso(NOW.replace(hour=1, minute=0) + timedelta(days=1)),
                              "runs_24h": 1, "actions_24h": 14, "errors_24h": 0, "token_configured": True, "last_error": {"at": ka_runs[2]["started_at"], **ka_runs[2]["error"]}, "runs": ka_runs},
        "lab_engineer": {"agent_key": "lab_engineer", "name": "ИИ-инженер Лаборатории", "flag": {"name": "AGENT_LAB_ENGINEER_ENABLED", "enabled": False},
                         "agent_status": "active", "mode": "auto", "schedule": "по готовым генерациям, проверка каждую минуту", "last_run": lab_runs[0], "next_run_at": None,
                         "runs_24h": 5, "actions_24h": 0, "errors_24h": 0, "last_error": None, "token_configured": False, "runs": lab_runs},
    }


REPORT = {
    "id": "rep-2026-12-04", "run_id": "run-300", "eval_run_id": "eval-77", "status": "draft", "created_at": ago(hours=9, minutes=26),
    "period_from": "2026-11-27", "period_to": "2026-12-03", "questions_total": 412, "unanswered": 37,
    "items": [
        {"topic": "Теплообмен в регенеративных каналах при сверхкритическом метане", "priority": "high", "reason": "11 вопросов без источников: в ядре только данные для керосина и водорода.",
         "count": 11, "examples": ["Какой коэффициент теплоотдачи брать для метана при 150 бар в канале 1×2 мм?", "Есть ли корреляция Нуссельта для сверхкритического CH4?"],
         "suggested_sources": [{"title": "NASA TM-2015-218749: Methane heat transfer in cooling channels", "url": "https://ntrs.nasa.gov/citations/20150018876"}, {"title": "Пелевин Ф. В. Теплообмен в ЖРД", "url": None},
                               {"title": "Подозрительная ссылка из ответа модели", "url": "javascript:alert(document.cookie)"}]},
        {"topic": "Допуски SLM для тонких стенок из Inconel 718", "priority": "high", "reason": "Пользователи спрашивают минимальную стенку и шероховатость каналов, ответы противоречат друг другу.",
         "count": 9, "examples": ["Минимальная толщина стенки для SLM Inconel 718?"], "suggested_sources": [{"title": "ГОСТ Р 59036-2020 Аддитивные технологии", "url": None}]},
        {"topic": "Расчёт прочности кронштейнов по ГОСТ 25.504", "priority": "medium", "reason": "Есть общие методики, но нет примеров для алюминиевых сплавов АМг6.", "count": 6,
         "examples": ["Как учесть концентрацию напряжений в отверстии кронштейна?"], "suggested_sources": []},
        {"topic": "Экспорт в 3MF с цветами", "priority": "low", "reason": "Вопрос по Студии, к ядру знаний относится косвенно.", "count": 3, "examples": [], "suggested_sources": []},
    ],
    "sources_missing": [
        {"source_id": "src-0142", "title": "Алемасов В. Е. Теория ракетных двигателей, гл. 7", "probes_total": 12, "probes_missed": 7},
        {"source_id": "src-0388", "title": "Справочник по SLM-материалам EOS, 2023", "probes_total": 10, "probes_missed": 4},
        {"source_id": "src-0911", "title": "ГОСТ 25.504-82 Методы расчёта характеристик сопротивления усталости", "probes_total": 8, "probes_missed": 3},
    ],
    "unanswered_by_domain": {"термо": {"total": 128, "empty": 17}, "аддитив": {"total": 96, "empty": 11}, "прочность": {"total": 84, "empty": 6}, "гидро": {"total": 61, "empty": 2}, "CAD": {"total": 43, "empty": 1}},
}

AGENT_REVIEW = {"agent": "lab_engineer", "at": ago(hours=2, minutes=50), "status": "warnings", "machine_generated": True, "run_id": "run-201", "comment": "Версия печатается, но перед заказом проверить массу и поддержки коллектора.", "notes": [
    {"code": "overhang_angle", "severity": "warning", "message": "Угол нависания больше 45° в зоне коллектора — нужны поддержки", "values": {"angle_deg": 52, "limit_deg": 45}},
    {"code": "min_wall", "severity": "info", "message": "Минимальная стенка на границе возможностей SLM", "values": {"min_wall_mm": 1.2, "limit_mm": 1.0}},
    {"code": "mass_check", "severity": "error", "message": "Масса по отчёту не совпадает с объёмом × плотность", "values": {"mass_g": 1497.5, "expected_g": 1500.8}},
]}


def initial_state(me):
    return {"me": me, "runners": runners(), "report": copy.deepcopy(REPORT), "log": []}


def install_runners(page, state):
    def ok(route, data, status=200):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(data, ensure_ascii=False))

    def err(route, status, code, message):
        route.fulfill(status=status, content_type="application/json", body=json.dumps({"detail": {"code": code, "message": message}}, ensure_ascii=False))

    def out(r, detail=False):
        d = copy.deepcopy(r)
        if not detail:
            d.pop("runs")
        return d

    def handler(route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        roles = set(state["me"].get("roles") or [])
        state["log"].append((req.method, path))
        R = state["runners"]
        if path == "/admin/agents/runners":
            return ok(route, {"items": [out(r) for r in R.values()]})
        if path == "/admin/agents/knowledge_analyst/reports/latest":
            if not roles & {"superadmin", "agent_owner", "core_engineer", "knowledge_trainer"}:
                return err(route, 403, "forbidden", "Нет доступа")
            if state["report"] is None:
                return err(route, 404, "report_not_found", "Отчёта нет")
            return ok(route, state["report"])
        m = re.fullmatch(r"/admin/agents/([^/]+)/runner(/run)?", path)
        if m:
            r = R.get(m.group(1))
            if not r:
                return err(route, 404, "runner_not_found", "У агента нет исполнителя")
            if m.group(2):
                if req.method != "POST":
                    return err(route, 405, "method_not_allowed", "Только POST")
                if not roles & {"superadmin", "agent_owner"}:
                    return err(route, 403, "forbidden", "Нет доступа")
                n = len(r["runs"]) + 900
                new = run(n, 0, "running", trigger="manual") if r["flag"]["enabled"] else run(n, 0, "skipped", trigger="manual", skipped="flag_off", dur=0)
                r["runs"].insert(0, new)
                r["last_run"] = new
                r["runs_24h"] += 1
                new["agent_key"] = m.group(1)
                return ok(route, new, 202)
            return ok(route, out(r, True))
        return route.fallback()

    page.route(re.compile(r".*/api/admin/agents/(runners|knowledge_analyst/reports|[^/]+/runner).*"), handler)

    def conv(route):
        d = conv_detail("c-7f3a9e21-chamber")
        d["versions"][-1]["generation_report"]["agent_review"] = AGENT_REVIEW
        ok(route, d)

    page.route(re.compile(r".*/api/admin/conversations/c-7f3a9e21-chamber$"), conv)
