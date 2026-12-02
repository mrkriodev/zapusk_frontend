"""Мок раздела «Инфраструктура» (/admin/infra/*) для Playwright.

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

STATE = {"scenario": "degraded", "calls": 0, "series_calls": 0}
GB = 1024 ** 3
MB = 1024 ** 2
FULL = {"superadmin", "core_engineer"}


def reset(scenario="degraded"):
    STATE.update({"scenario": scenario, "calls": 0, "series_calls": 0})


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
        "uptime_s": 37 * 86400 + 12 * 3600, "security_updates": 7, "last_seen_at": ago(seconds=12),
        "state": "degraded" if sc != "ok" else "ok",
        "cpu_pct": 23.4 if sc != "down" else 91.2, "load": [1.48, 1.85, 1.62],
        "mem_used_bytes": int(3.94 * GB), "swap_used_bytes": 0, "swap_total_bytes": 0,
        "disks": [{"mount": "/", "total_bytes": 50 * GB, "free_bytes": int(free)}],
        "net_rx_bps": 2_100_000, "net_tx_bps": 6_400_000,
        "thresholds": THRESHOLDS,
    }]


def services():
    sc = STATE["scenario"]
    items = [
        {"id": "rocket-api", "name": "rocket-api", "kind": "container", "host_id": "backone", "port": 8089, "note": "FastAPI", "state": "ok",
         "health": {"kind": "http", "target": "/v1/health", "ok": True, "latency_ms": 18, "heartbeat_age_s": None}, "uptime_s": 600, "restarts_24h": 0,
         "cpu_pct": 7.1, "mem_bytes": 612 * MB, "mem_limit_bytes": None, "version": "t65@a1c3f20", "image": "rocket-api:t65-20261202"},
        {"id": "rocket-knowledge", "name": "rocket-knowledge", "kind": "container", "host_id": "backone", "port": 8090, "note": "поиск по ядру", "state": "ok",
         "health": {"kind": "http", "target": "/health", "ok": True, "latency_ms": 41, "heartbeat_age_s": None}, "uptime_s": 21 * 86400, "restarts_24h": 0,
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
         "health": None, "uptime_s": None, "restarts_24h": None, "cpu_pct": None, "mem_bytes": None, "mem_limit_bytes": None, "version": None},
        {"id": "rocket-qdrant", "name": "Qdrant", "kind": "container", "host_id": "backone", "port": 6333, "note": None, "state": "ok",
         "health": {"kind": "tcp", "ok": True, "latency_ms": 2, "heartbeat_age_s": None}, "uptime_s": 36 * 86400, "restarts_24h": 0,
         "cpu_pct": 2.0, "mem_bytes": int(1.6 * GB), "mem_limit_bytes": None, "version": "1.15.x", "image": "qdrant/qdrant:latest"},
        {"id": "postgresql", "name": "PostgreSQL", "kind": "systemd", "host_id": "backone", "port": 5432, "note": "16-main", "state": "ok",
         "health": {"kind": "sql", "ok": True, "latency_ms": 1, "heartbeat_age_s": None}, "uptime_s": 37 * 86400, "restarts_24h": 0,
         "cpu_pct": 1.0, "mem_bytes": 410 * MB, "mem_limit_bytes": None, "version": "16"},
        {"id": "ollama", "name": "Ollama", "kind": "systemd", "host_id": "backone", "port": 11434, "note": "qwen3:4b", "state": "ok",
         "health": {"kind": "http", "target": "/api/tags", "ok": True, "latency_ms": 6, "heartbeat_age_s": None}, "uptime_s": 37 * 86400, "restarts_24h": 0,
         "cpu_pct": 0.2, "mem_bytes": int(2.7 * GB), "mem_limit_bytes": None, "version": "модель в памяти"},
        {"id": "nginx", "name": "nginx", "kind": "container", "host_id": "backone", "port": 443, "note": "zapusk.io · admin", "state": "ok",
         "health": {"kind": "http", "target": "конфиг", "ok": True, "latency_ms": 3, "heartbeat_age_s": None}, "uptime_s": 9 * 86400, "restarts_24h": 0,
         "cpu_pct": 0.1, "mem_bytes": 38 * MB, "mem_limit_bytes": None, "version": "nginx:latest"},
        {"id": "frontend", "name": "Фронтенд · админка", "kind": "static", "host_id": "backone", "port": None, "note": "/usr/share/nginx", "state": "ok",
         "health": {"kind": "http", "target": "HTTP 200", "ok": True, "latency_ms": 64, "heartbeat_age_s": None}, "uptime_s": 86400, "restarts_24h": 0,
         "cpu_pct": None, "mem_bytes": None, "mem_limit_bytes": None, "version": "main@97e7072"},
    ]
    return items


def checks():
    sc = STATE["scenario"]
    api_down = sc == "down"
    return [
        {"id": "site", "name": "zapusk.io", "url": "https://zapusk.io/", "state": "ok", "last_code": 200, "last_ms": 88, "last_at": ago(seconds=20),
         "p95_ms_24h": 312, "uptime_30d_pct": 99.92, "fails_in_row": 0, "tls_days_left": 61, "tls_expires_at": iso(now() + timedelta(days=61)), "parts": None},
        {"id": "admin", "name": "admin.zapusk.io", "url": "https://admin.zapusk.io/", "state": "ok", "last_code": 200, "last_ms": 64, "last_at": ago(seconds=20),
         "p95_ms_24h": 140, "uptime_30d_pct": 99.97, "fails_in_row": 0, "tls_days_left": 12 if sc != "ok" else 74, "tls_expires_at": iso(now() + timedelta(days=12 if sc != "ok" else 74)), "parts": None},
        {"id": "api", "name": "API /v1/health", "url": "https://zapusk.io/api/v1/health", "state": "down" if api_down else "ok",
         "last_code": 503 if api_down else 200, "last_ms": 2140 if api_down else 41, "last_at": ago(seconds=20),
         "p95_ms_24h": 120, "uptime_30d_pct": 99.90, "fails_in_row": 4 if api_down else 0, "tls_days_left": 61, "tls_expires_at": iso(now() + timedelta(days=61)),
         "parts": {"db": "ok", "ollama": "ok", "worker": "down" if api_down else "ok"}},
    ]


def overview(me):
    sc = STATE["scenario"]
    alerts = []
    if sc != "ok":
        alerts += [
            {"id": "al-1", "severity": "warning", "rule": "disk_free", "title": "Диск backone /: свободно 7,4 ГБ (14,8 %)", "target": "backone:/", "since": ago(hours=6)},
            {"id": "al-2", "severity": "warning", "rule": "heartbeat", "title": "rocket-knowledge-ingest: пульс 2 мин 34 с назад", "target": "rocket-knowledge-ingest", "since": ago(minutes=3)},
            {"id": "al-3", "severity": "warning", "rule": "tls", "title": "TLS admin.zapusk.io: 12 дн. до окончания", "target": "admin", "since": ago(hours=20)},
        ]
    if sc == "down":
        alerts.insert(0, {"id": "al-4", "severity": "critical", "rule": "service_down", "title": "rocket-worker упал 13 мин назад", "target": "rocket-worker", "since": ago(minutes=13)})
        alerts.insert(1, {"id": "al-5", "severity": "critical", "rule": "site_down", "title": "API /v1/health: 503, 4 проверки подряд", "target": "api", "since": ago(minutes=4)})
    svc = services()
    up = sum(1 for s in svc if s["state"] in ("ok", "degraded"))
    off = sum(1 for s in svc if s["state"] == "planned_off")
    down = sum(1 for s in svc if s["state"] == "down")
    ch = checks()
    data = {
        "generated_at": iso(now()),
        "status": {"ok": "ok", "degraded": "degraded", "down": "down"}[sc],
        "alerts": alerts,
        "sla_30d": [{"id": c["id"], "label": {"site": "zapusk.io", "admin": "admin", "api": "API"}[c["id"]], "uptime_pct": c["uptime_30d_pct"]} for c in ch],
        "summary": {
            "sites_up": sum(1 for c in ch if c["state"] != "down"), "sites_total": len(ch), "sites_p95_ms": 312,
            "services_up": up, "services_total": len(svc) - off, "services_planned_off": off, "services_down": down,
            "http_5xx_share_24h": 0.4, "http_5xx_24h": 142, "http_requests_24h": 35610, "http_5xx_warn_pct": 2,
            "last_backup": {"at": ago(hours=1, minutes=12), "size_bytes": 878019, "offsite": False, "status": "ok"},
        },
        "checks": ch,
    }
    if not FULL & set(me["roles"]):
        data["summary"] = None
    return data


POINTS = {"1h": (120, 30), "24h": (288, 300), "7d": (336, 1800), "30d": (360, 7200)}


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
        elif metric == "mem":
            unit = "bytes"
            v = (3.6 + 0.4 * math.sin(ph) + rnd.random() * 0.1) * GB if kind == "host" else (0.6 + 0.2 * math.sin(ph)) * GB
            warn = 0.9 * 23.47 * GB if kind == "host" else None
        elif metric == "load":
            unit = "load"
            v = 1.2 + 0.9 * max(0, math.sin(ph)) + rnd.random() * 0.4
        elif metric.startswith("disk:"):
            unit = "bytes"
            v = (42.6 - 0.9 * (1 - i / n) + rnd.random() * 0.05) * GB
            warn, crit = 50 * GB * 0.85, 50 * GB - 1.5 * GB
        elif metric in ("net_rx", "net_tx"):
            unit = "bps"
            v = (2.0 + 1.6 * max(0, math.sin(ph)) + rnd.random()) * 1e6
        else:
            v = rnd.random() * 10
        if n * 0.30 < i < n * 0.32:
            v = None  # агент не присылал снимков
        pts.append([iso(t), None if v is None else round(v, 2)])
    return {"metric": metric, "range": rng, "unit": unit, "step_s": step, "points": pts, "warn": warn, "crit": crit}


def handle(path, method, q, me, ok, err):
    if not path.startswith("/admin/infra"):
        return None
    roles = set(me["roles"])
    if not roles & (FULL | {"support"}):
        return err(403, "forbidden", "Недостаточно прав")
    if method != "GET":
        return err(405, "method_not_allowed", "Только чтение")
    if path == "/admin/infra/overview":
        STATE["calls"] += 1
        return ok(overview(me))
    if path == "/admin/infra/checks":
        return ok({"items": checks()})
    if not roles & FULL:
        return err(403, "forbidden", "Недостаточно прав")
    if path == "/admin/infra/hosts":
        return ok({"items": hosts()})
    if path == "/admin/infra/services":
        return ok({"items": services()})
    m = re.fullmatch(r"/admin/infra/(hosts|services)/([^/]+)/series", path)
    if m:
        STATE["series_calls"] += 1
        return ok(series("host" if m.group(1) == "hosts" else "service", m.group(2), q.get("metric", ["cpu"])[0], q.get("range", ["24h"])[0]))
    return err(404, "not_found", "Появится во второй выкатке")
