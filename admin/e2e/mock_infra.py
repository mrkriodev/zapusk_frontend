"""Мок раздела «Инфраструктура» (/admin/infra/*) для Playwright.

Формат — контракт бэкенда (api/openapi.yaml, тег infra; dev-manager/drafts/infra/backend-contract.md).
Данные похожи на настоящий сервер (хост backone, compose-проект rocket, 02.12.2026):
12 vCPU, 24 ГБ ОЗУ без swap, диск / 50 ГБ, свободно ~7,4 ГБ (≈15 %);
контейнеры rocket-api :8089, rocket-knowledge, rocket-knowledge-ingest, rocket-worker,
rocket-fem (лимит 12 ГБ), rocket-qdrant :6333, nginx; PostgreSQL 16 и Ollama — systemd на хосте.

STATE["scenario"]: "degraded" (по умолчанию: диск < 15 %, очередь), "ok", "down" (упал rocket-worker и /v1/health).
STATE["calls"] — счётчик GET overview (проверка автообновления).
"""
import math
import random
import re
from datetime import datetime, timedelta, timezone

STATE = {"scenario": "degraded", "calls": 0, "series_calls": 0, "gen": "normal", "gen_calls": []}
GB = 1024 ** 3
MB = 1024 ** 2
FULL = {"superadmin", "core_engineer"}


def reset(scenario="degraded"):
    STATE.update({"scenario": scenario, "calls": 0, "series_calls": 0, "gen": "normal", "gen_calls": []})


def now():
    return datetime.now(timezone.utc).replace(microsecond=0)


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(now() - timedelta(**kw))


THRESHOLDS = {"cpu_warn_pct": 85, "cpu_crit_pct": 95, "mem_warn_pct": 90, "disk_free_warn_pct": 15, "disk_free_crit_pct": 5, "disk_free_crit_gb": 1.5}


def hosts():
    sc = STATE["scenario"]
    free = 7.4 * GB if sc != "ok" else 14.2 * GB
    return [{
        "id": "backone", "name": "backone", "roles": ["api", "воркеры", "БД", "Qdrant", "Ollama", "nginx"],
        "os": "Ubuntu 24.04.4 LTS", "kernel": "6.8.0-147-generic", "vcpu": 12, "mem_total_bytes": int(23.47 * GB),
        "uptime_s": 37 * 86400 + 12 * 3600, "security_updates": 7, "updates_pending": 49, "reboot_required": False,
        "agent_version": "1.0.0", "last_seen_at": ago(seconds=12),
        "state": "ok",
        "cpu_pct": 23.4 if sc != "down" else 91.2, "load": [1.48, 1.85, 1.62],
        "mem_used_bytes": int(3.94 * GB), "swap_used_bytes": 0, "swap_total_bytes": 0,
        "disks": [{"mount": "/", "total_bytes": 50 * GB, "free_bytes": int(free), "free_pct": round(free / (50 * GB) * 100, 1)}],
        "net_rx_bps": 2_100_000, "net_tx_bps": 6_400_000, "docker_error": None,
        "thresholds": THRESHOLDS,
    }]


def services():
    sc = STATE["scenario"]
    items = [
        {"id": "rocket-api", "name": "rocket-api", "kind": "container", "host_id": "backone", "port": 8089, "note": "FastAPI", "state": "ok",
         "health": {"kind": "http", "target": "/v1/health", "ok": True, "latency_ms": 18, "heartbeat_age_s": None}, "uptime_s": 600, "restarts_24h": 0,
         "cpu_pct": 7.1, "mem_bytes": 612 * MB, "mem_limit_bytes": None, "version": "t65@a1c3f20", "image": "rocket-api:t65-20261202"},
        {"id": "rocket-knowledge", "name": "rocket-knowledge", "kind": "container", "host_id": "backone", "port": 8090, "note": "поиск по ядру", "state": "ok",
         "health": {"kind": "docker", "target": "/health", "ok": True, "latency_ms": None, "heartbeat_age_s": None}, "uptime_s": 21 * 86400, "restarts_24h": 0,
         "cpu_pct": 3.2, "mem_bytes": int(1.2 * GB), "mem_limit_bytes": None, "version": "57816bd", "image": "57816bd2777a"},
        {"id": "rocket-knowledge-ingest", "name": "rocket-knowledge-ingest", "kind": "container", "host_id": "backone", "port": None, "note": "загрузка в ядро",
         "state": "degraded" if sc != "ok" else "ok",
         "health": {"kind": "heartbeat", "ok": True, "latency_ms": None, "heartbeat_age_s": 154 if sc != "ok" else 12}, "uptime_s": 57 * 60, "restarts_24h": 1 if sc != "ok" else 0,
         "cpu_pct": 92.0 if sc != "ok" else 4.0, "mem_bytes": int(3.7 * GB) if sc != "ok" else int(1.1 * GB), "mem_limit_bytes": 4 * GB, "version": "kstats@4be19d0", "image": "rocket-knowledge-ingest:kstats-20261202"},
        {"id": "rocket-worker", "name": "rocket-worker", "kind": "container", "host_id": "backone", "port": None, "note": "PINN · CAD",
         "state": "down" if sc == "down" else "ok",
         "health": {"kind": "heartbeat", "ok": sc != "down", "latency_ms": None, "heartbeat_age_s": 812 if sc == "down" else 4, "message": "контейнер остановлен (exit 137)" if sc == "down" else None},
         "uptime_s": None if sc == "down" else 35 * 60, "restarts_24h": 3 if sc == "down" else 0,
         "cpu_pct": None if sc == "down" else 1.1, "mem_bytes": None if sc == "down" else int(0.9 * GB), "mem_limit_bytes": 4 * GB, "version": "pinn@c08e7d1", "image": "rocket-worker:pinn-20261202"},
        {"id": "rocket-fem", "name": "rocket-fem", "kind": "container", "host_id": "backone", "port": None, "note": "расчёт прочности", "state": "ok",
         "health": {"kind": "heartbeat", "ok": True, "latency_ms": None, "heartbeat_age_s": 9}, "uptime_s": 2 * 86400 + 4 * 3600, "restarts_24h": 0,
         "cpu_pct": 0.4, "mem_bytes": 240 * MB, "mem_limit_bytes": 12 * GB, "version": "materials@5f2a9b3", "image": "rocket-worker:materials-20261130"},
        {"id": "factory-agent-worker", "name": "factory-agent-worker", "kind": "container", "host_id": "backone", "port": None, "note": "ядро фабриканта", "state": "planned_off",
         "planned_off": True, "planned_off_note": "работает в цикле rocket-knowledge-ingest", "health": None, "uptime_s": None, "restarts_24h": None, "cpu_pct": None, "mem_bytes": None, "mem_limit_bytes": None, "version": None},
        {"id": "rocket-qdrant", "name": "Qdrant", "kind": "container", "host_id": "backone", "port": 6333, "note": None, "state": "ok",
         "health": {"kind": "tcp", "ok": True, "latency_ms": 2, "heartbeat_age_s": None}, "uptime_s": 36 * 86400, "restarts_24h": 0,
         "cpu_pct": 2.0, "mem_bytes": int(1.6 * GB), "mem_limit_bytes": None, "version": "1.15.x", "image": "qdrant/qdrant:latest"},
        {"id": "postgresql", "name": "PostgreSQL", "kind": "systemd", "host_id": "backone", "port": 5432, "note": "16-main", "state": "ok",
         "health": {"kind": "tcp", "target": "127.0.0.1:5432", "ok": True, "latency_ms": 1.0, "heartbeat_age_s": None}, "uptime_s": 37 * 86400, "restarts_24h": 0,
         "cpu_pct": 1.0, "mem_bytes": 410 * MB, "mem_limit_bytes": None, "version": "16"},
        {"id": "ollama", "name": "Ollama", "kind": "systemd", "host_id": "backone", "port": 11434, "note": "qwen3:4b", "state": "ok",
         "health": {"kind": "http", "target": "/api/tags", "ok": True, "latency_ms": 6, "heartbeat_age_s": None}, "uptime_s": 37 * 86400, "restarts_24h": 0,
         "cpu_pct": 0.2, "mem_bytes": int(2.7 * GB), "mem_limit_bytes": None, "version": "модель в памяти"},
        {"id": "nginx", "name": "nginx", "kind": "container", "host_id": "backone", "port": 443, "note": "zapusk.io · admin", "state": "ok",
         "health": {"kind": "http", "target": "конфиг", "ok": True, "latency_ms": 3, "heartbeat_age_s": None}, "uptime_s": 9 * 86400, "restarts_24h": 0,
         "cpu_pct": 0.1, "mem_bytes": 38 * MB, "mem_limit_bytes": None, "version": "nginx:latest"},
        {"id": "frontend", "name": "Фронтенд · админка", "kind": "static", "host_id": "backone", "port": None, "note": "/usr/share/nginx", "state": "ok",
         "health": {"kind": "checks", "target": None, "ok": True, "latency_ms": None, "heartbeat_age_s": None}, "uptime_s": 86400, "restarts_24h": 0,
         "cpu_pct": None, "mem_bytes": None, "mem_limit_bytes": None, "version": "main@97e7072"},
    ]
    return items


def checks():
    sc = STATE["scenario"]
    api_down = sc == "down"
    return [
        {"id": "site", "name": "zapusk.io", "url": "https://zapusk.io/", "state": "ok", "last_code": 200, "last_ms": 88, "last_at": ago(seconds=20), "last_error": None,
         "p95_ms_24h": 312, "uptime_30d_pct": 99.92, "fails_in_row": 0, "tls_days_left": 61, "tls_expires_at": iso(now() + timedelta(days=61)), "parts": None},
        {"id": "admin", "name": "admin.zapusk.io", "url": "https://admin.zapusk.io/", "state": "ok", "last_code": 200, "last_ms": 64, "last_at": ago(seconds=20), "last_error": None,
         "p95_ms_24h": 140, "uptime_30d_pct": 99.97, "fails_in_row": 0, "tls_days_left": 12 if sc != "ok" else 74, "tls_expires_at": iso(now() + timedelta(days=12 if sc != "ok" else 74)), "parts": None},
        {"id": "api", "name": "API /v1/health", "url": "https://zapusk.io/api/v1/health", "state": "down" if api_down else "ok",
         "last_code": 503 if api_down else 200, "last_ms": 2140 if api_down else 41, "last_at": ago(seconds=20), "last_error": "HTTP 503" if api_down else None,
         "p95_ms_24h": 120, "uptime_30d_pct": 99.90, "fails_in_row": 4 if api_down else 0, "tls_days_left": 61, "tls_expires_at": iso(now() + timedelta(days=61)),
         "parts": {"db": "ok", "ollama": "ok", "worker": "down" if api_down else "ok"}},
    ]


def overview(me):
    sc = STATE["scenario"]
    alerts = []
    if sc != "ok":
        alerts += [
            {"id": "al-1", "severity": "warning", "rule": "disk_free", "title": "Диск backone /: свободно 7,4 ГБ (14,8 %)", "message": "порог 15 %", "target": "backone:/", "since": ago(hours=6)},
            {"id": "al-2", "severity": "warning", "rule": "heartbeat", "title": "rocket-knowledge-ingest: пульс 2 мин 34 с назад", "target": "rocket-knowledge-ingest", "since": ago(minutes=3)},
            {"id": "al-3", "severity": "warning", "rule": "tls", "title": "TLS admin.zapusk.io: 12 дн. до окончания", "target": "admin", "since": ago(hours=20)},
        ]
    if sc == "down":
        alerts.insert(0, {"id": "al-4", "severity": "critical", "rule": "service_down", "title": "Сервис rocket-worker упал", "message": "exited, код выхода 137", "target": "rocket-worker", "since": ago(minutes=13)})
        alerts.insert(1, {"id": "al-5", "severity": "critical", "rule": "site_down", "title": "API /v1/health: 503, 4 проверки подряд", "target": "api", "since": ago(minutes=4)})
    svc = services()
    up = sum(1 for s in svc if s["state"] in ("ok", "degraded"))
    off = sum(1 for s in svc if s["state"] == "planned_off")
    down = sum(1 for s in svc if s["state"] == "down")
    degr = sum(1 for s in svc if s["state"] == "degraded")
    ch = checks()
    data = {
        "generated_at": iso(now()),
        "status": {"ok": "ok", "degraded": "degraded", "down": "down"}[sc],
        "alerts": alerts,
        "sla_30d": [{"id": c["id"], "label": {"site": "zapusk.io", "admin": "admin", "api": "API"}[c["id"]], "uptime_pct": c["uptime_30d_pct"]} for c in ch],
        "summary": {
            "sites_up": sum(1 for c in ch if c["state"] != "down"), "sites_total": len(ch), "sites_p95_ms": 312,
            "services_up": up, "services_total": len(svc) - off, "services_planned_off": off, "services_down": down, "services_degraded": degr,
            "http_5xx_share_24h": 0.4, "http_5xx_24h": 142, "http_requests_24h": 35610, "http_5xx_warn_pct": 2,
            "last_backup": {"at": ago(hours=1, minutes=12), "name": "rocket_engine_20261202.sql.gz", "size_bytes": 878019, "count": 14, "offsite": False,
                            "offsite_at": None, "qdrant_snapshot_at": None, "restore_check_at": None, "status": "ok", "error": None},
        },
        "checks": ch,
        "hosts": hosts(),
        "feed": feed(sc),
        "access": "full",
    }
    if not FULL & set(me["roles"]):
        data.update({"summary": None, "hosts": None, "feed": None, "access": "status"})
    return data


def feed(sc):
    items = [
        {"kind": "deploy", "at": ago(hours=2, minutes=5), "id": "12", "title": "T65 fix/dialog-thrust-edits", "detail": "mrkriodev/zapusk@3030111", "severity": None},
        {"kind": "incident_closed", "at": ago(hours=5), "id": "inc-2", "title": "CPU хоста backone > 85 %", "detail": "host_cpu", "severity": "warning"},
        {"kind": "restart", "at": ago(minutes=57), "id": "rocket-knowledge-ingest", "title": "Перезапуск rocket-knowledge-ingest", "detail": None, "severity": "warning"},
        {"kind": "deploy", "at": ago(days=1, hours=3), "id": "11", "title": "zapusk_kb в Лаборатории (PR #16)", "detail": "mrkriodev/zapusk_frontend@97e7072", "severity": None},
    ]
    if sc == "down":
        items.insert(0, {"kind": "incident_opened", "at": ago(minutes=13), "id": "inc-3", "title": "Сервис rocket-worker упал", "detail": "service_down", "severity": "critical"})
    if sc == "ok":
        items = [i for i in items if i["kind"] != "restart"]
    return sorted(items, key=lambda i: i["at"], reverse=True)


GEN_STEPS = [  # T78: шаги pipeline.py в порядке выполнения: key, label, order, p50, p95 мс за 24 ч (order 5 общий)
    ("thermochem", "Термохимия", 1, 1800, 3100),
    ("chamber", "Оценка камеры", 2, 420, 900),
    ("pinn_thermo", "PINN: термодинамика", 3, 6200, 11800),
    ("pinn_nozzle", "PINN: сопло", 4, 5400, 9700),
    ("pinn_heat_strength", "PINN: тепло + прочность", 5, 14800, 31200),
    ("pinn_tpa", "PINN: ТНА", 5, 7300, 13900),
    ("tpa_geometry", "Геометрия ТНА", 5, 3900, 7400),
    ("rag_features", "RAG-фичи", 5, 2600, 6100),
    ("geometry_advisor", "Советник по геометрии", 6, 21500, 64000),
    ("step_stl", "STEP / STL", 7, 11200, 19800),
]
GEN_LLM = [  # вызовы модели в фиксированном порядке контракта: key, label, phase, p50, p95, timeouts, прочие ошибки
    ("conversation_router.route_conversation", "Маршрутизация диалога", "before_calc", 4100, 12800, 0, 0),
    ("numeric_interpretation.verify_operations", "Проверка операций", "before_calc", 6900, 31000, 1, 0),
    ("numeric_interpretation.review_number_words", "Числа словами", "before_calc", 3200, 9400, 0, 0),
    ("material_profiles.choose_profile", "Профиль материала", "before_calc", 5600, 18300, 0, 0),
    ("feature_router.route_features", "Маршрутизация фич", "before_calc", 4800, 15200, 0, 0),
    ("component_dialogue.decide", "Решение по компоненту", "before_calc", 5200, 90000, 3, 1),
    ("dialogue.decide_dialogue", "Решение диалога", "before_calc", 3700, 11000, 0, 0),
    ("geometry_advisor._qwen3_commentary", "Комментарий советника", "pipeline", 9800, 62000, 1, 0),
]


def generation_timings(period):
    """Формат — dev-manager/drafts/gen-timings/backend-contract.md. STATE["gen"]: normal | empty | missing (404)."""
    k = 1.0 if period == "24h" else 1.12
    jobs = 20 if period == "24h" else 137
    if STATE["gen"] == "empty":
        jobs = 0
    n = lambda v: None if not jobs else int(v * k)
    failed = 1 if jobs else 0
    clarified = 2 if jobs else 0
    steps = [{"key": key, "label": label, "order": order, "count": jobs, "p50_ms": n(a), "p95_ms": n(b),
              "failed": failed if key == "step_stl" else 0} for key, label, order, a, b in GEN_STEPS]
    calls = []
    for key, label, phase, a, b, t, other in GEN_LLM if jobs else []:
        cnt = jobs * (2 if key.startswith("numeric") else 1)
        to = t if period == "24h" else t * 6
        calls.append({"key": key, "label": label, "phase": phase, "model": "qwen3:4b", "count": cnt, "p50_ms": n(a), "p95_ms": n(b),
                      "timeouts": to, "failed": to + other, "timeout_share_pct": round(to / cnt * 100, 1),
                      "tokens_p50": 900 + len(label) * 40, "tokens_out_p50": 30 + len(label)})
    total_calls = sum(c["count"] for c in calls)
    total_to = sum(c["timeouts"] for c in calls)
    return {
        "period": period, "generated_at": iso(now()), "since": iso(now() - timedelta(hours=24 if period == "24h" else 168)),
        "jobs": jobs, "jobs_failed": failed, "jobs_clarified": clarified,
        "total": {"p50_ms": n(118000), "p95_ms": n(254000), "count": max(0, jobs - failed - clarified)},
        "to_start": {"p50_ms": n(41200), "p95_ms": n(168000), "count": max(0, jobs - clarified)},
        "llm_calls_count": total_calls, "llm_timeouts": total_to,
        "llm_timeout_share_pct": round(total_to / total_calls * 100, 1) if total_calls else None,
        "steps": steps, "llm_calls": calls,
        "advisor_zero_share_pct": None,
    }


POINTS = {"1h": (60, 60), "24h": (288, 300), "7d": (336, 1800), "30d": (360, 7200)}


def series(kind, oid, metric, rng):
    n, step = POINTS.get(rng, POINTS["24h"])
    seed = sum(map(ord, f"{oid}:{metric}:{rng}"))
    rnd = random.Random(seed)
    end = now()
    pts = []
    unit, warn, crit = "pct", None, None
    for i in range(n):
        t = end - timedelta(seconds=step * (n - 1 - i))
        ph = i / n * 2 * math.pi * (1 if rng == "1h" else 3)
        if metric == "cpu":
            base = 18 if kind == "host" else 6
            v = base + 12 * max(0, math.sin(ph)) + rnd.random() * 8
            if kind == "host" and n * 0.62 < i < n * 0.66:
                v = 88 + rnd.random() * 6  # всплеск над порогом
            warn, crit = (85, 95) if kind == "host" else (None, None)
        elif metric == "mem" and kind == "host":  # у хоста mem — занято, %
            v = (3.6 + 0.4 * math.sin(ph) + rnd.random() * 0.1) / 23.47 * 100
            warn = 90
        elif metric in ("mem", "mem_bytes"):  # у сервиса mem — байты, crit — лимит контейнера
            unit = "bytes"
            v = (3.6 + 0.4 * math.sin(ph) + rnd.random() * 0.1) * GB if kind == "host" else (0.6 + 0.2 * math.sin(ph)) * GB
            crit = LIMITS.get(oid) if kind == "service" else None
        elif metric == "latency":
            unit = "ms"
            v = 60 + 40 * max(0, math.sin(ph)) + rnd.random() * 30
        elif metric == "load":
            unit = "load"
            v = 1.2 + 0.9 * max(0, math.sin(ph)) + rnd.random() * 0.4
        elif metric.startswith("disk:"):
            v = (16.6 + 1.8 * (1 - i / n) + rnd.random() * 0.1)  # свободно, %
            warn, crit = 15, 5
        elif metric in ("net_rx", "net_tx"):
            unit = "bps"
            v = (2.0 + 1.6 * max(0, math.sin(ph)) + rnd.random()) * 1e6
        else:
            v = rnd.random() * 10
        if n * 0.30 < i < n * 0.32:
            v = None  # агент не присылал снимков
        pts.append([iso(t), None if v is None else round(v, 2)])
    key = {"host": "host_id", "service": "service_id", "check": "check_id"}[kind]
    return {key: oid, "metric": metric, "range": rng, "unit": unit, "step_s": step, "points": pts, "warn": warn, "crit": crit}


LIMITS = {"rocket-knowledge-ingest": 4 * GB, "rocket-worker": 4 * GB, "rocket-fem": 12 * GB}
HOST_METRICS = {"cpu", "mem", "mem_bytes", "swap", "load", "net_rx", "net_tx"}


def handle(path, method, q, me, ok, err):
    if not path.startswith("/admin/infra"):
        return None
    roles = set(me["roles"])
    if not roles & (FULL | {"support"}):
        return err(403, "forbidden", "Нет доступа")
    if method != "GET":
        return err(405, "method_not_allowed", "Только чтение")
    if path == "/admin/infra/overview":
        STATE["calls"] += 1
        return ok(overview(me))
    if path == "/admin/infra/checks":
        return ok({"items": checks()})
    m = re.fullmatch(r"/admin/infra/checks/([^/]+)/series", path)
    if m:
        return ok(series("check", m.group(1), q.get("metric", ["latency"])[0], q.get("range", ["24h"])[0]))
    if not roles & FULL:
        return err(403, "forbidden", "Нет доступа")
    if path == "/admin/infra/generation-timings":
        period = q.get("period", ["24h"])[0]
        STATE["gen_calls"].append(period)
        if STATE["gen"] == "missing":
            return err(404, "not_found", "Not Found")
        if period not in ("24h", "7d"):
            return err(422, "http_422", "period: 24h или 7d")  # на бэкенде — стандартный 422 FastAPI без своего code
        return ok(generation_timings(period))
    if path == "/admin/infra/hosts":
        return ok({"items": hosts()})
    if path == "/admin/infra/services":
        return ok({"items": services()})
    m = re.fullmatch(r"/admin/infra/(hosts|services)/([^/]+)/series", path)
    if m:
        STATE["series_calls"] += 1
        metric = q.get("metric", ["cpu"])[0]
        allowed = HOST_METRICS if m.group(1) == "hosts" else {"cpu", "mem", "latency"}
        if metric not in allowed and not (m.group(1) == "hosts" and metric.startswith("disk:")):
            return err(422, "invalid_metric", "Неизвестная метрика")
        return ok(series("host" if m.group(1) == "hosts" else "service", m.group(2), q.get("metric", ["cpu"])[0], q.get("range", ["24h"])[0]))
    return err(404, "not_found", "Появится во второй выкатке")
