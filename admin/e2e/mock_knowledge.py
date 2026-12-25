"""Мок ядра знаний для админки (knowledge-admin-contract.md §6).

Состояние в модуле; reset() возвращает исходные данные.
Задания двигаются по кадрам: каждый GET /jobs/{id} — следующий кадр.
STATE["pause_at"] = "embed" — задание останавливается на этой стадии (для скриншотов).
Имя файла управляет сценарием: «dup» → 409, «fail» → ошибка разбора, .png/.jpg/.tiff → needs_ocr;
.djvu — полная обработка, а «scan» в имени .djvu → задание done с result.needs_ocr после разбора (T164) со старым
сообщением сервера «…будет на шаге 2» (до T211); «ocr» в имени → result.ocr_pages=42, «mixed» → scan_pages_skipped=12
и источник active с причиной (zapusk #320, текст как page_notes), «glitch» — сбой распознавания, 37 стр. и 3 пустые; «bigscan» в имени .pdf/.djvu → needs_ocr с причиной T211 «Скан 1240
страниц — больше лимита распознавания 1000; разделите файл». Изображениям сервер и после T211 шлёт NEEDS_OCR_MESSAGE.
"""
import copy
import random
import re
from datetime import date, datetime, timedelta, timezone

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


# T165: сайты, разрешённые для загрузки по ссылке (как KNOWLEDGE_URL_ALLOWLIST по умолчанию, укрупнённо).
URL_SITES = ("ntrs.nasa.gov", "archive.org", "arxiv.org", "osti.gov", "dtic.mil", "gost.ru")

ROOT = {"id": "u-root", "email": "igor@zapusk.io"}
TRAINER = {"id": "u-2101", "email": "trainer@zapusk.io"}
ENGINEER = {"id": "u-1003", "email": "core@zapusk.io"}

COLL = [
    ("general", "Общие сведения", 269227, 108274, 170),
    ("structural", "Прочность", 170957, 57283, 212),
    ("thermodynamics", "Термодинамика", 146733, 64111, 229),
    ("hydraulics", "Гидравлика", 86244, 48428, 222),
    ("geometry", "Геометрия", 12152, 6318, 208),
]
TOTAL = sum(c[2] for c in COLL)


def _src(i, title, authors, year, domain, status, chunks, novelty, by=ROOT, vis="public", rights="open_license", ext="pdf", days=10, **kw):
    s = {
        "id": f"ks-{i:04d}", "title": title, "authors": authors, "year": year, "language": kw.pop("language", "ru"), "domain": domain,
        "domain_auto": domain == "auto", "status_message": kw.pop("status_message", None),
        "file_name": kw.pop("file_name", f"{title[:40].replace(' ', '_')}.{ext}"), "file_ext": ext, "file_size": kw.pop("file_size", 4_800_000 + i * 91_000),
        "sha256": f"{i:04x}" + "9f2c4be1d07a" * 5, "rights_basis": rights, "rights_note": kw.pop("rights_note", None),
        "license_url": kw.pop("license_url", "https://creativecommons.org/licenses/by/4.0/" if rights == "open_license" else None),
        "registry_id": kw.pop("registry_id", f"SRC-{140 + i:04d}"), "visibility": vis, "status": status,
        "chunks_total": chunks, "chunks_by_domain": {domain if domain != "auto" else "general": chunks},
        "latex_chunks": int(chunks * 0.38), "pages": kw.pop("pages", max(1, chunks // 9)), "novelty": novelty, "tags": kw.pop("tags", []),
        "probe_queries": kw.pop("probe_queries", []), "uploaded_by": by, "created_at": ago(days=days, hours=2),
        "activated_at": ago(days=days, hours=1) if status in ("active", "disabled") else None,
        "disabled_at": kw.pop("disabled_at", None), "disabled_by": kw.pop("disabled_by", None), "updated_at": ago(days=max(0, days - 1)),
        "last_job": None,
    }
    s.update(kw)
    return s


SOURCES0 = [
    _src(1, "Теплообмен в каналах охлаждения ЖРД с аддитивной структурой стенки", "Кузнецов В. А., Ли Д.", 2024, "thermodynamics", "active", 1284, 0.63, by=TRAINER, days=2,
         tags=["SLM", "теплообмен", "ЖРД"], probe_queries=["Коэффициент теплоотдачи в регенеративном канале охлаждения", "Шероховатость стенки после SLM и гидросопротивление", "Критерий Нуссельта для винтовых каналов", "Inconel 718 теплопроводность при 900 K"]),
    _src(2, "Прочность тонкостенных оболочек: справочное пособие", "Бояршинов С. В.", 2019, "structural", "active", 2210, 0.41, rights="permission", rights_note="Письмо издательства № 112/24 от 14.10.2026", vis="internal", days=6),
    _src(3, "NASA SP-125: Design of Liquid Propellant Rocket Engines", "Huzel D. K., Huang D. H.", 1967, "general", "active", 3160, 0.22, rights="public_domain", language="en", days=9),
    _src(4, "Гидравлика трубопроводных систем двигательных установок", "Идельчик И. Е.", 1992, "hydraulics", "processing", 0, None, by=TRAINER, days=0, rights="licensed", rights_note="Лицензия ООО «Техкнига», дог. 45-Л"),
    _src(5, "ГОСТ Р 57558-2017 Аддитивные технологические процессы", None, 2017, "general", "active", 186, 0.08, rights="standard_public", days=12, vis="public"),
    _src(6, "Каталог шероховатостей SLM-образцов, сканы 1978", "ЦИАМ", 1978, "geometry", "needs_ocr", 0, None, ext="djvu", by=TRAINER, days=3, rights="own",
         status_message="В DJVU нет текстового слоя (скан) — нужно распознавание текста, будет на шаге 2"),
    _src(7, "Конспект лекций по термодинамике рабочего тела", "Лебедев К. П.", 2011, "thermodynamics", "failed", 0, None, by=TRAINER, days=1, rights="own"),
    _src(8, "Геометрическое моделирование сопел Лаваля", "Шишков А. А.", 2008, "geometry", "disabled", 412, 0.35, days=20, disabled_at=ago(days=4), disabled_by=ROOT, rights="permission", rights_note="Разрешение автора от 02.09.2026"),
    _src(9, "Аэродинамика ракетных сопел (из прежней базы)", None, None, "general", "legacy", 5320, None, rights="legacy_unverified", days=80, registry_id=None, license_url=None),
    _src(10, "Ресурс камер сгорания при циклическом нагружении", "Мюллер Т., Кравченко О.", 2022, "structural", "queued", 0, None, by=TRAINER, days=0, rights="open_license", language="en"),
]

P = {"done": 136, "total": 136}
C = {"done": 1284, "total": 1284}
E = {"done": 81, "total": 81}
R = {"done": 1, "total": 1}
EB = {"done": 120, "total": 120}
I = {"done": 81, "total": 81}
FRAMES = [
    # (stage, progress, stage_progress, message) — ключи stage_progress как у бэкенда
    ("upload", 5, {"upload": {"done": 8_388_608, "total": 8_388_608}}, "Файл загружен, ждёт обработчика"),
    ("parse", 12, {"parse": {"done": 38, "total": 136}}, "Разбор файла"),
    ("parse", 26, {"parse": {"done": 118, "total": 136}}, "Разбор файла"),
    ("chunk", 35, {"parse": P, "chunk": {"done": 640, "total": 1284}}, "Страниц: 136. Нарезка на чанки"),
    ("embed", 48, {"parse": P, "chunk": C, "embed": {"done": 16, "total": 81}}, "Чанков: 1284. Эмбеддинги"),
    ("embed", 62, {"parse": P, "chunk": C, "embed": {"done": 44, "total": 81}}, "Чанков: 1284. Эмбеддинги"),
    ("index", 85, {"parse": P, "chunk": C, "embed": E, "route": R, "eval_before": EB, "index": {"done": 52, "total": 81}}, "Запись в индекс"),
    ("evaluate", 95, {"parse": P, "chunk": C, "embed": E, "route": R, "eval_before": EB, "index": I, "eval_after": {"done": 64, "total": 120}}, "Оценка после индексации"),
    ("done", 100, {"parse": P, "chunk": C, "embed": E, "route": R, "eval_before": EB, "index": I, "eval_after": EB}, "Источник добавлен в ядро"),
]
LOG = [
    {"at": "2026-12-01T12:00:00+00:00", "level": "info", "text": "Задание поставлено в очередь"},
    {"at": "2026-12-01T12:00:01+00:00", "level": "info", "text": "Задание взято обработчиком"},
    {"at": "2026-12-01T12:00:03+00:00", "level": "info", "text": "Разбор файла"},
    {"at": "2026-12-01T12:00:41+00:00", "level": "info", "text": "Страниц: 136. Нарезка на чанки"},
    {"at": "2026-12-01T12:01:10+00:00", "level": "info", "text": "Чанков: 1284. Эмбеддинги"},
    {"at": "2026-12-01T12:02:30+00:00", "level": "info", "text": "Подбор коллекций и новизна"},
    {"at": "2026-12-01T12:02:41+00:00", "level": "info", "text": "Оценка до индексации"},
    {"at": "2026-12-01T12:02:55+00:00", "level": "info", "text": "Запись в индекс"},
    {"at": "2026-12-01T12:03:20+00:00", "level": "info", "text": "Оценка после индексации"},
    {"at": "2026-12-01T12:03:40+00:00", "level": "info", "text": "Готово: 1284 чанков, новизна 63 %"},
]
LOG_AT = [1, 3, 3, 4, 5, 5, 8, 9, 10]


def _result(chunks, novelty, dh, dm, dom="thermodynamics"):
    return {"chunks_total": chunks, "chunks_by_domain": {dom: chunks}, "latex_chunks": int(chunks * 0.38), "pages": max(1, chunks // 9), "novelty": novelty,
            "delta_hit_at_k": dh, "delta_mrr": dm, "source_hits": 9, "eval_before_id": "ke-4", "eval_after_id": "ke-5", "before_run_reused": None}


def _job(i, source, kind="ingest", status="done", frame=8, attempts=1, by=ROOT, days=0, error=None, **kw):
    st, prog, sp, msg = FRAMES[frame]
    j = {
        "id": f"kj-{i:04d}", "source_id": source["id"] if source else None, "source_title": source["title"] if source else None,
        "kind": kind, "stage": st, "status": status, "progress": prog, "stage_progress": sp, "message": msg, "error": error,
        "attempts": attempts, "log": LOG[: LOG_AT[frame]], "created_by": by,
        "trigger": None, "cancel_requested": False, "retry_of": None,
        "created_at": ago(days=days, minutes=40), "started_at": ago(days=days, minutes=39), "finished_at": ago(days=days, minutes=30) if status in ("done", "failed", "cancelled") else None,
        "heartbeat_at": ago(seconds=3), "result": None,
    }
    j.update(kw)
    return j


def _nov(v):
    if v is None:
        return None
    warn = v < 0.15
    return {"value": v, "percent": round(v * 100), "warning": warn,
            "message": "Источник почти полностью повторяет имеющиеся материалы ядра" if warn else None}


def _impact(s):
    if s["id"] != "ks-0001":
        d = s["domain"] if s["domain"] != "auto" else "general"
        coll = {c[0]: c[2] for c in COLL}[d]
        return {"volume": {"chunks_total": s["chunks_total"], "latex_chunks": s["latex_chunks"], "pages": s["pages"], "share_core": s["chunks_total"] / TOTAL,
                           "by_domain": [{"domain": d, "chunks": s["chunks_total"], "share_collection": s["chunks_total"] / coll, "share_core": s["chunks_total"] / TOTAL}]},
                "novelty": _nov(s["novelty"]),
                "quality": {"top_k": 5, "queries": 120, "before": {"hit_at_k": 0.741, "mrr": 0.560, "run_id": "ke-3", "measured_at": ago(days=6)}, "after": {"hit_at_k": 0.741, "mrr": 0.561, "run_id": "ke-4", "measured_at": ago(days=6)},
                            "delta": {"hit_at_k": 0.0, "mrr": 0.001, "run_id": None, "measured_at": None}, "source_hits": 1,
                            "by_domain": {d: {"before": {"hit_at_k": 0.76, "mrr": 0.58}, "after": {"hit_at_k": 0.76, "mrr": 0.581}}}},
                "probes": [], "usage": {"period_days": 30, "retrievals": 40, "avg_rank": 3.1, "share_answers": 0.12}}
    return {
        "volume": {"chunks_total": s["chunks_total"], "latex_chunks": s["latex_chunks"], "pages": s["pages"], "share_core": s["chunks_total"] / TOTAL,
                   "by_domain": [{"domain": "thermodynamics", "chunks": 1032, "share_collection": 1032 / 146733, "share_core": 1032 / TOTAL},
                                 {"domain": "hydraulics", "chunks": 196, "share_collection": 196 / 86244, "share_core": 196 / TOTAL},
                                 {"domain": "general", "chunks": 56, "share_collection": 56 / 269227, "share_core": 56 / TOTAL}]},
        "novelty": _nov(s["novelty"]),
        "quality": {"top_k": 5, "queries": 120, "before": {"hit_at_k": 0.742, "mrr": 0.561, "run_id": "ke-4", "measured_at": ago(days=2, minutes=20)},
                    "after": {"hit_at_k": 0.768, "mrr": 0.583, "run_id": "ke-5", "measured_at": ago(days=2)},
                    "delta": {"hit_at_k": 0.026, "mrr": 0.022, "run_id": None, "measured_at": None}, "source_hits": 9,
                    "by_domain": {"thermodynamics": {"before": {"hit_at_k": 0.70, "mrr": 0.52}, "after": {"hit_at_k": 0.78, "mrr": 0.59}},
                                  "hydraulics": {"before": {"hit_at_k": 0.73, "mrr": 0.55}, "after": {"hit_at_k": 0.75, "mrr": 0.56}},
                                  "structural": {"before": {"hit_at_k": 0.81, "mrr": 0.62}, "after": {"hit_at_k": 0.80, "mrr": 0.62}},
                                  "general": {"before": {"hit_at_k": 0.76, "mrr": 0.58}, "after": {"hit_at_k": 0.76, "mrr": 0.58}},
                                  "all": {"before": {"hit_at_k": 0.72, "mrr": 0.54}, "after": {"hit_at_k": 0.74, "mrr": 0.55}}}},
        "probes": [{"query": q, "before_rank": None, "after_rank": r, "before_hit": False, "after_hit": r is not None} for q, r in zip(s["probe_queries"], [1, 2, None, 4])],
        "usage": {"period_days": 30, "retrievals": 214, "avg_rank": 2.4, "share_answers": 0.31},
    }


def _series(days=90):
    rnd = random.Random(7)
    out = []
    pts = TOTAL - 9000
    src = 272
    for i in range(days):
        d = date(2026, 12, 1) - timedelta(days=days - 1 - i)
        if i in (40, 62, 81, 84, 88):
            pts += {40: 2100, 62: 1700, 81: 3160, 84: 2210, 88: 1284}[i]
            src += 1
        out.append({"day": d.isoformat(), "points_total": pts, "sources_active": src,
                    "hit_at_k": round(0.70 + i * 0.0007 + rnd.uniform(-0.006, 0.006), 3), "mrr": round(0.52 + i * 0.0005 + rnd.uniform(-0.005, 0.005), 3),
                    "retrievals": int(380 + i * 3 + rnd.uniform(-60, 60) + (120 if d.weekday() < 5 else -90))})
    return out


SERIES90 = _series()
ACTIVATIONS = [
    {"day": SERIES90[81]["day"], "source_id": "ks-0003", "title": "NASA SP-125"},
    {"day": SERIES90[84]["day"], "source_id": "ks-0002", "title": "Прочность тонкостенных оболочек"},
    {"day": SERIES90[88]["day"], "source_id": "ks-0001", "title": "Теплообмен в каналах охлаждения ЖРД"},
]

RUNS0 = [
    {"id": f"ke-{i}", "trigger": t, "dataset_version": "eval_dataset.json:120:4c1a9e7b", "top_k": 5, "queries": 120, "hit_at_k": h, "mrr": m, "points_total": p,
     "source_id": sid, "source_hits": None, "created_at": c, "job_id": f"kj-e{i}", "probes": [],
     "per_query": [{"id": f"q{n}", "domain": d, "hit": n % 4 != 0, "rank": (n % 4) or None, "results": 5, "source_rank": None} for n, d in enumerate(["general", "structural", "thermodynamics", "hydraulics", "geometry"] * 2)],
     "by_domain": {"general": {"hit_at_k": h + 0.01, "mrr": m + 0.01}, "structural": {"hit_at_k": h + 0.05, "mrr": m + 0.04},
                   "thermodynamics": {"hit_at_k": h - 0.04 + (0.06 if i >= 5 else 0), "mrr": m - 0.04 + (0.05 if i >= 5 else 0)},
                   "hydraulics": {"hit_at_k": h - 0.01, "mrr": m - 0.01}, "geometry": {"hit_at_k": h - 0.08, "mrr": m - 0.07}}}
    for i, (t, h, m, p, sid, stitle, c) in enumerate([
        ("nightly", 0.731, 0.552, TOTAL - 9000 + 3800, None, None, ago(days=12)),
        ("before_ingest", 0.735, 0.553, TOTAL - 2210 - 1284 - 3160, "ks-0003", "NASA SP-125", ago(days=9, minutes=50)),
        ("after_ingest", 0.739, 0.557, TOTAL - 2210 - 1284, "ks-0003", "NASA SP-125", ago(days=9, minutes=10)),
        ("after_ingest", 0.742, 0.561, TOTAL - 1284, "ks-0002", "Прочность тонкостенных оболочек", ago(days=6)),
        ("nightly", 0.741, 0.560, TOTAL - 1284, None, None, ago(days=3)),
        ("after_ingest", 0.768, 0.583, TOTAL, "ks-0001", "Теплообмен в каналах охлаждения ЖРД", ago(days=2)),
        ("manual", 0.766, 0.582, TOTAL, None, None, ago(hours=5)),
    ])
][::-1]

STATE = {}


def reset():
    srcs = copy.deepcopy(SOURCES0)
    by_id = {s["id"]: s for s in srcs}
    jobs = [
        _job(1, by_id["ks-0004"], status="running", frame=4, by=TRAINER, days=0),
        _job(2, by_id["ks-0010"], status="queued", frame=0, by=TRAINER, days=0, stage="upload", progress=5),
        _job(3, by_id["ks-0007"], status="failed", frame=1, by=TRAINER, days=1, error="Не удалось разобрать PDF: файл защищён паролем. Снимите защиту и загрузите файл снова или нажмите «Повторить», если пароль уже снят на сервере."),
        _job(4, by_id["ks-0001"], status="done", frame=8, by=TRAINER, days=2, result=_result(1284, 0.63, 0.026, 0.022)),
        _job(5, by_id["ks-0002"], status="done", frame=8, days=6, result=_result(2210, 0.41, 0.003, 0.004, "structural")),
        _job(6, by_id["ks-0008"], kind="disable", status="done", frame=8, days=4),
        _job(7, None, kind="eval", status="done", frame=8, days=0),
        _job(8, by_id["ks-0003"], status="cancelled", frame=3, days=10, attempts=1),
        _job(9, by_id["ks-0003"], status="done", frame=8, days=9, attempts=2, result=_result(3160, 0.22, 0.004, 0.004, "general")),
    ]
    for j in jobs:
        if j["kind"] == "eval":
            j.update({"stage": "done", "stage_progress": {}, "trigger": "manual", "message": "Оценка завершена", "result": {"run_id": "ke-6", "hit_at_k": 0.766, "mrr": 0.582}})
        if j["kind"] == "disable":
            j.update({"stage_progress": {}, "message": "Источник отключён", "log": LOG[:2]})
    by_id["ks-0004"]["last_job"] = {k: jobs[0][k] for k in ("id", "status", "stage", "progress", "kind")}
    by_id["ks-0010"]["last_job"] = {k: jobs[1][k] for k in ("id", "status", "stage", "progress", "kind")}
    STATE.clear()
    STATE.update({"sources": srcs, "jobs": jobs, "runs": copy.deepcopy(RUNS0), "frame": {}, "pause_at": None, "seq": 100, "fail_once": set(), "audit": [], "uploads": []})


reset()

VIEW = {"superadmin", "knowledge_trainer", "core_engineer"}


def _overview():
    srcs = STATE["sources"]
    by_status = {}
    for s in srcs:
        by_status[s["status"]] = by_status.get(s["status"], 0) + 1
    by_status["active"] = by_status.get("active", 0) + 270
    jobs = STATE["jobs"]
    running = next((j for j in jobs if j["status"] == "running"), None)
    return {
        "checked_at": ago(seconds=20),
        "knowledge_service": {"status": "ok", "response_ms": 184},
        "qdrant": {"status": "ok", "version": "1.12.4", "collections": [{"key": k, "name_ru": n, "status": "green", "points": p} for k, n, p, l, c in COLL]},
        "worker": {"status": "ok", "heartbeat_at": ago(seconds=4), "current_job_id": running["id"] if running else None},
        "disk": {"free_gb": 38.6, "total_gb": 160, "min_free_gb": 10, "upload_max_mb": 50, "low": False},
        "points_total": TOTAL,
        "sources_by_status": by_status,
        "queue": {"queued": sum(j["status"] == "queued" for j in jobs), "running": sum(j["status"] == "running" for j in jobs),
                  "items": [_jout(j) for j in jobs if j["status"] in ("queued", "running")]},
        "last_eval": STATE["runs"][0],
        "retrievals": {"h24": 612, "d7": 3874},
    }


CTX = {"me": None}


def _rights(me):
    roles = set(me["roles"]) if me else set()
    return "superadmin" in roles, "knowledge_trainer" in roles


def _jout(j):
    owner, trainer = _rights(CTX["me"])
    mine = CTX["me"] and (j.get("created_by") or {}).get("id") == CTX["me"]["user_id"]
    may = owner or (trainer and mine) or (trainer and j["kind"] == "eval")
    d = {k: v for k, v in j.items() if not k.startswith("_")}
    d["can_retry"] = bool(may and j["status"] in ("failed", "cancelled"))
    d["can_cancel"] = bool(may and j["status"] in ("queued", "running") and not j.get("cancel_requested"))
    return d


def _sout(s):
    owner, trainer = _rights(CTX["me"])
    mine = CTX["me"] and (s.get("uploaded_by") or {}).get("id") == CTX["me"]["user_id"]
    may = owner or (trainer and mine)
    live = any(j["source_id"] == s["id"] and j["status"] in ("queued", "running") for j in STATE["jobs"])
    d = dict(s)
    d["can_edit"] = bool(may)
    d["can_disable"] = bool(may and s["status"] == "active" and not live)
    d["can_enable"] = bool(may and s["status"] == "disabled" and not live)
    d["can_reindex"] = bool(may and s["status"] in ("active", "failed") and not live)
    return d


def _detail(s):
    d = _sout(s)
    d["jobs"] = [_jout(j) for j in STATE["jobs"] if j["source_id"] == s["id"]]
    d["impact"] = _impact(s) if s["status"] in ("active", "disabled") else None
    return d


def _advance(j):
    """Следующий кадр задания; учитывает паузу и сценарий ошибки."""
    if j["status"] not in ("queued", "running"):
        return j
    f = STATE["frame"].get(j["id"], 0)
    st = FRAMES[f][0]
    if j.get("cancel_requested"):
        j.update({"status": "cancelled", "finished_at": iso(NOW), "message": "Отменено"})
        j["log"] = j["log"] + [{"at": iso(NOW), "level": "warn", "text": "Отменено пользователем"}]
        _src_status(j, "failed")
        return j
    if STATE["pause_at"] and st == STATE["pause_at"] and (f + 1 >= len(FRAMES) or FRAMES[f + 1][0] != st):
        return j  # стоим на последнем кадре стадии
    if j.get("_scan_at") is not None and f >= j["_scan_at"]:
        # Как обработчик: скан DJVU без текстового слоя — задание done с result.needs_ocr (T164).
        msg = j.get("_scan_msg") or "В DJVU нет текстового слоя (скан) — нужно распознавание текста, будет на шаге 2"
        j.update({"status": "done", "stage": "done", "progress": 100, "stage_progress": {}, "message": msg,
                  "finished_at": iso(NOW), "result": {"needs_ocr": True, "chunks_total": 0},
                  "log": LOG[:2] + [{"at": iso(NOW), "level": "warning", "text": msg}]})
        s = _src_status(j, "needs_ocr")
        if s:
            s["status_message"] = msg
        return j
    if j.get("_fail_at") is not None and f >= j["_fail_at"]:
        j["status"] = "failed"
        j["error"] = "Не удалось разобрать PDF: файл защищён паролем. Снимите защиту и загрузите файл снова или нажмите «Повторить»."
        j["message"] = "Разбор остановлен"
        j["log"] = LOG[:3] + [{"at": iso(NOW), "level": "error", "text": "Ошибка разбора: файл защищён паролем"}]
        j["finished_at"] = iso(NOW)
        _src_status(j, "failed")
        return j
    f = min(f + 1, len(FRAMES) - 1)
    STATE["frame"][j["id"]] = f
    st, prog, sp, msg = FRAMES[f]
    j.update({"stage": st, "progress": prog, "stage_progress": sp, "message": msg, "status": "running", "log": LOG[: LOG_AT[f]], "heartbeat_at": iso(NOW)})
    if st == "done":
        j["status"] = "done"
        j["finished_at"] = iso(NOW)
        if j["kind"] == "eval":
            j["result"] = {"run_id": "ke-6", "hit_at_k": 0.766, "mrr": 0.582}
            j["stage_progress"] = {}
            j["message"] = "Оценка завершена"
            return j
        if j["kind"] == "inventory":
            j["result"] = {"sources": 280, "points": TOTAL}
            j["stage_progress"] = {}
            j["message"] = "Инвентаризация завершена"
            return j
        j["result"] = _result(1284, j.get("_novelty", 0.63), 0.026, 0.022)
        # T211 (zapusk #320): ocr_pages всегда в итоге (0 — без распознавания), scan_pages_skipped — только если есть.
        j["result"]["ocr_pages"] = j.get("_ocr_pages", 0)
        if j.get("_scan_skipped"):
            j["result"]["scan_pages_skipped"] = j["_scan_skipped"]
        s = _src_status(j, "active")
        if s:
            s.update({"chunks_total": 1284, "latex_chunks": 488, "pages": 136, "novelty": j["result"]["novelty"], "activated_at": iso(NOW)})
            if j.get("_scan_skipped"):
                s["status_message"] = page_notes(j["_scan_skipped"], j.get("_ocr_error"), j.get("_empty", 0))
    return j


def _pages_list(pages, limit=20):
    head = ", ".join(str(p) for p in pages[:limit])
    return head + (f" и ещё {len(pages) - limit}" if len(pages) > limit else "")


def page_notes(scan, ocr_error=None, empty=0, total=136):
    """Как api/knowledge_parse.page_notes (zapusk #320, 4f1b38e): статус активного источника о пропущенных страницах."""
    parts = []
    if scan:
        head = (f"Не распознаны страницы без текстового слоя — сканы или рисунки ({scan} из {total} стр.): "
                f"{_pages_list(list(range(3, 3 + scan)))} — ")
        if ocr_error:
            parts.append(head + f"распознавание не удалось ({ocr_error.rstrip('.')}), в поиск они не попали; повторите переиндексацией")
        else:
            parts.append(head + "распознавание выключено, в поиск они не попали; после включения переиндексируйте источник")
    if empty:
        parts.append(f"Без текста ({empty} из {total} стр., пустые или только графика): {_pages_list(list(range(120, 120 + empty)))}")
    return ". ".join(parts) or None


def _src_status(j, status):
    s = next((x for x in STATE["sources"] if x["id"] == j["source_id"]), None)
    if s:
        s["status"] = status
        s["last_job"] = {k: j.get(k) for k in ("id", "status", "stage", "progress", "kind", "created_at", "finished_at")}
        s["last_job"]["ocr_pages"] = (j.get("result") or {}).get("ocr_pages") if j.get("status") == "done" else None
    return s


def _new_job(source, kind, by, attempts=1):
    STATE["seq"] += 1
    j = _job(STATE["seq"], source, kind=kind, status="queued", frame=0, attempts=attempts, by=by)
    j.update({"created_at": iso(NOW), "started_at": None, "finished_at": None, "result": None, "error": None, "log": LOG[:1], "stage": "upload",
              "progress": 5 if kind in ("ingest", "reindex") else 0, "stage_progress": FRAMES[0][2] if kind == "ingest" else {}, "message": FRAMES[0][3] if kind == "ingest" else None})
    STATE["frame"][j["id"]] = 0
    STATE["jobs"].insert(0, j)
    if source:
        source["last_job"] = {k: j.get(k) for k in ("id", "status", "stage", "progress", "kind", "created_at", "finished_at")}
    return j


def _multipart(raw):
    """Поля multipart/form-data из тела запроса (для проверки формы)."""
    out = {}
    if not raw:
        return out
    text = raw.decode("latin-1")
    for m in re.finditer(r'name="([^"]+)"(?:; filename="([^"]*)")?\r\n(?:Content-Type: [^\r]+\r\n)?\r\n(.*?)\r\n--', text, re.S):
        name, fname, val = m.group(1), m.group(2), m.group(3)
        if fname is not None:
            out["__filename"] = fname.encode("latin-1").decode("utf-8", "replace")
            out["__size"] = len(val)
        else:
            out.setdefault(name, []).append(val.encode("latin-1").decode("utf-8", "replace"))
    return out


def handle(path, method, q, body, me, ok, err, raw_body=None):
    if not path.startswith("/admin/knowledge"):
        return None
    roles = set(me["roles"])
    if not roles & VIEW:
        return err(403, "forbidden", "Недостаточно прав")
    owner = "superadmin" in roles
    trainer = "knowledge_trainer" in roles
    who = {"id": me["user_id"], "email": me["email"]}
    CTX["me"] = me
    p = path[len("/admin/knowledge"):]

    if p == "/overview":
        return ok(_overview())
    if p == "/sources" and method == "GET":
        items = STATE["sources"]
        g = lambda k: (q.get(k) or [""])[0]
        if g("status"):
            items = [s for s in items if s["status"] == g("status")]
        if g("domain"):
            items = [s for s in items if s["domain"] == g("domain")]
        if g("uploaded_by"):
            items = [s for s in items if (s["uploaded_by"] or {}).get("id") == g("uploaded_by")]
        if g("q"):
            t = g("q").lower()
            items = [s for s in items if t in s["title"].lower() or t in (s["authors"] or "").lower() or t in (s["registry_id"] or "").lower()]
        size = min(200, int(g("page_size") or 50))
        pg = int(g("page") or 1)
        return ok({"items": [_sout(s) for s in items[(pg - 1) * size: pg * size]], "total": len(items), "page": pg, "page_size": size})
    if p == "/sources" and method == "POST":
        if not (owner or trainer):
            return err(403, "forbidden", "Недостаточно прав")
        f = _multipart(raw_body)
        STATE["uploads"].append(f)
        fname = f.get("__filename", "file.pdf")
        if not (f.get("rights_basis") or [""])[0]:
            return err(422, "rights_required", "Укажите основание прав")
        if "dup" in fname.lower():
            return ok({"detail": {"code": "duplicate", "message": "Файл с таким же содержимым уже загружен: «Теплообмен в каналах охлаждения ЖРД с аддитивной структурой стенки»", "source_id": "ks-0001"}}, 409)
        if "nospace" in fname.lower():
            return err(507, "low_disk", "На сервере мало места: свободно 4,2 ГБ при пороге 10 ГБ")
        ext = fname.rsplit(".", 1)[-1].lower()
        STATE["seq"] += 1
        s = _src(STATE["seq"], (f.get("title") or [fname])[0], (f.get("authors") or [None])[0], int((f.get("year") or ["0"])[0] or 0) or None,
                 (f.get("domain") or ["auto"])[0], "queued", 0, None, by=who, vis=(f.get("visibility") or ["internal"])[0],
                 rights=(f.get("rights_basis") or ["own"])[0], ext=ext, days=0, file_name=fname, file_size=f.get("__size"),
                 registry_id=(f.get("registry_id") or [None])[0], tags=f.get("tags", []), probe_queries=f.get("probe_queries", []),
                 rights_note=(f.get("rights_note") or [None])[0], license_url=(f.get("license_url") or [None])[0])
        s["created_at"] = iso(NOW)
        STATE["sources"].insert(0, s)
        STATE["audit"].append(("knowledge.upload", s["id"]))
        if ext in ("png", "jpg", "jpeg", "tif", "tiff"):
            msg = "Нужно распознавание текста — будет на шаге 2"
            s["status"] = "needs_ocr"
            STATE["seq"] += 1
            j = _job(STATE["seq"], s, status="done", frame=0, by=who)
            j.update({"stage": "done", "progress": 100, "stage_progress": {}, "message": msg, "log": LOG[:2],
                      "result": {"needs_ocr": True, "chunks_total": 0}})
            s["status_message"] = msg
            STATE["jobs"].insert(0, j)
            return ok({"source": _sout(s), "job": _jout(j)}, 202)
        j = _new_job(s, "ingest", who)
        if "fail" in fname.lower():
            j["_fail_at"] = 2
        if ext == "djvu" and "scan" in fname.lower():
            j["_scan_at"] = 2  # DJVU идёт в обработку; скан становится needs_ocr после разбора
        if ext in ("pdf", "djvu") and "bigscan" in fname.lower():
            j["_scan_at"] = 2  # T211: скан больше лимита распознавания — причина от сервера
            j["_scan_msg"] = "Скан 1240 страниц — больше лимита распознавания 1000; разделите файл"
        if "copy" in fname.lower():
            j["_novelty"] = 0.07
        if "ocr" in fname.lower():
            j["_ocr_pages"] = 42  # T211: скан распознан — «Распознано страниц: 42»
        if "mixed" in fname.lower():
            j["_scan_skipped"] = 12  # T211: смешанный файл при выключенном распознавании
        if "glitch" in fname.lower():
            # zapusk #320: распознавание сканов не удалось — длинный список страниц, плюс пустые страницы
            j.update({"_scan_skipped": 37, "_ocr_error": "tesseract завершился с ошибкой.", "_empty": 3})
        return ok({"source": _sout(s), "job": _jout(j)}, 202)

    # T165: источник по ссылке. «dup» в ссылке → 409 duplicate_url; чужой сайт → 422 url_not_allowed;
    # иначе источник без файла и задание running/upload «Скачивается по ссылке» (пауза — pause_at="upload").
    if p == "/sources/from-url" and method == "POST":
        if not (owner or trainer):
            return err(403, "forbidden", "Недостаточно прав")
        STATE["uploads"].append({"__url": body.get("url"), **body})
        url = (body.get("url") or "").strip()
        host = re.sub(r"^https://([^/:?#]+).*$", r"\1", url).lower() if url.startswith("https://") else ""
        if not body.get("rights_basis"):
            return err(422, "rights_required", "Укажите основание прав")
        if not host:
            return ok({"detail": {"code": "url_scheme", "field": "url", "message": "Разрешены только ссылки https://"}}, 422)
        if not any(host == d or host.endswith("." + d) for d in URL_SITES):
            return ok({"detail": {"code": "url_not_allowed", "field": "url",
                                  "message": f"Сайт {host} не в списке разрешённых. Можно: {', '.join(URL_SITES)}"}}, 422)
        if "dup" in url.lower():
            return ok({"detail": {"code": "duplicate_url", "source_id": "ks-0001",
                                  "message": "Эта ссылка уже загружена: «Теплообмен в каналах охлаждения ЖРД с аддитивной структурой стенки»"}}, 409)
        STATE["seq"] += 1
        s = _src(STATE["seq"], body.get("title") or url.rsplit("/", 1)[-1], body.get("authors"), body.get("year"),
                 body.get("domain") or "auto", "queued", 0, None, by=who, vis=body.get("visibility") or "internal",
                 rights=body.get("rights_basis"), days=0, file_name=None, file_size=None,
                 registry_id=body.get("registry_id"), tags=body.get("tags") or [], probe_queries=body.get("probe_queries") or [],
                 rights_note=body.get("rights_note"), license_url=body.get("license_url"))
        s.update({"created_at": iso(NOW), "source_url": url, "file_ext": None, "sha256": None, "status_message": "Скачивается по ссылке"})
        STATE["sources"].insert(0, s)
        STATE["audit"].append(("knowledge.upload_url", s["id"], url))
        j = _new_job(s, "ingest", who)
        done, total = 39_321_600, 88_290_918
        j.update({"status": "running", "started_at": iso(NOW), "heartbeat_at": iso(NOW), "progress": 2.2,
                  "stage_progress": {"upload": {"done": done, "total": total}},
                  "message": f"Скачивается по ссылке: {done / 1048576:.1f} из {total / 1048576:.1f} МБ".replace(".", ","),
                  "log": [{"at": iso(NOW), "level": "info", "text": "Задание поставлено в очередь"},
                          {"at": iso(NOW), "level": "info", "text": f"Скачивание по ссылке: {url}"}]})
        return ok({"source": _sout(s), "job": _jout(j)}, 202)

    m = re.fullmatch(r"/sources/([^/]+)(/disable|/enable|/reindex)?", p)
    if m:
        s = next((x for x in STATE["sources"] if x["id"] == m.group(1)), None)
        if not s:
            return err(404, "source_missing", "Источник не найден")
        mine = (s["uploaded_by"] or {}).get("id") == me["user_id"]
        act = m.group(2)
        live = any(j["source_id"] == s["id"] and j["status"] in ("queued", "running") for j in STATE["jobs"])
        if act or method == "PATCH":
            if not (owner or (trainer and mine)):
                return err(403, "forbidden", "Изменять можно только свои источники")
        if act and live:
            return err(409, "busy", "По источнику уже идёт задание")
        if act == "/disable":
            if s["status"] == "legacy":
                return err(409, "legacy_disable_unsupported", "Источник из прежней базы нельзя отключить на шаге 1")
            if s["status"] == "disabled":
                return err(409, "already_disabled", "Источник уже отключён")
            j = _new_job(s, "disable", who)
            j.update({"status": "done", "stage": "done", "progress": 100, "finished_at": iso(NOW), "message": "Источник отключён"})
            s.update({"status": "disabled", "disabled_at": iso(NOW), "disabled_by": who})
            STATE["audit"].append(("knowledge.disable", s["id"], body.get("reason")))
            return ok({"source": _sout(s), "job": _jout(j)}, 202)
        if act in ("/enable", "/reindex"):
            if act == "/enable" and s["status"] != "disabled":
                return err(409, "invalid_status", "Включить можно только отключённый источник")
            j = _new_job(s, "reindex", who)
            s["status"] = "processing"
            STATE["audit"].append(("knowledge." + act[1:], s["id"]))
            return ok({"source": _sout(s), "job": _jout(j)}, 202)
        if method == "PATCH":
            changed = "domain" in body and body["domain"] != s["domain"]
            s.update({k: v for k, v in body.items() if k in s})
            if changed:
                s["domain_auto"] = False
            s["updated_at"] = iso(NOW)
            STATE["audit"].append(("knowledge.update", s["id"]))
            return ok({"source": _sout(s), "reindex_suggested": changed})
        return ok(_detail(s))

    if p == "/jobs":
        items = STATE["jobs"]
        for k in ("status", "kind", "source_id"):
            if q.get(k):
                items = [j for j in items if j[k] == q[k][0]]
        return ok({"items": [_jout(j) for j in items], "total": len(items), "page": 1, "page_size": 50})
    m = re.fullmatch(r"/jobs/([^/]+)(/retry|/cancel)?", p)
    if m:
        j = next((x for x in STATE["jobs"] if x["id"] == m.group(1)), None)
        if not j:
            return err(404, "not_found", "Задание не найдено")
        if m.group(2):
            if not (owner or trainer):
                return err(403, "forbidden", "Недостаточно прав")
            if m.group(2) == "/cancel":
                if j["status"] not in ("queued", "running"):
                    return err(409, "invalid_status", "Задание уже завершено")
                if j["status"] == "running":
                    j["cancel_requested"] = True
                else:
                    j.update({"status": "cancelled", "finished_at": iso(NOW), "message": "Отменено"})
                    _src_status(j, "failed")
                STATE["audit"].append(("knowledge.cancel", j["id"]))
                return ok({"job": _jout(j)})
            if j["status"] not in ("failed", "cancelled") or j.get("_retried"):
                return err(409, "invalid_status", "Повторить можно только задание с ошибкой или отменённое")
            j["_retried"] = True
            s = next((x for x in STATE["sources"] if x["id"] == j["source_id"]), None)
            n = _new_job(s, j["kind"], who, attempts=(j.get("attempts") or 1) + 1)
            n["retry_of"] = j["id"]
            if s:
                s["status"] = "processing"
            STATE["audit"].append(("knowledge.retry", j["id"]))
            return ok({"job": _jout(n)}, 202)
        _advance(j)
        return ok(_jout(j))

    if p == "/impact/core":
        n = {"7d": 7, "30d": 30, "90d": 90}.get((q.get("period") or ["30d"])[0], 30)
        ser = SERIES90[-n:]
        days = {x["day"] for x in ser}
        return ok({"period": f"{n}d", "days": ser, "markers": [dict(a, activated_at=a["day"] + "T09:00:00Z") for a in ACTIVATIONS if a["day"] in days]})
    m = re.fullmatch(r"/impact/sources/([^/]+)", p)
    if m:
        n = {"7d": 7, "30d": 30, "90d": 90}.get((q.get("period") or ["30d"])[0], 30)
        rnd = random.Random(3)
        ser = [{"day": x["day"], "retrievals": 0 if i < 88 else int(28 + rnd.uniform(0, 30)) if i < 89 else 74, "avg_rank": None if i < 88 else 2.4, "share": None if i < 88 else 0.31} for i, x in enumerate(SERIES90)][-n:]
        if m.group(1) != "ks-0001":
            ser = [{"day": x["day"], "retrievals": int(8 + rnd.uniform(0, 22)), "avg_rank": round(rnd.uniform(1.8, 3.6), 1), "share": 0.12} for x in SERIES90][-n:]
        tot = sum(x["retrievals"] for x in ser)
        rk = [x for x in ser if x["avg_rank"] is not None and x["retrievals"]]
        avg = round(sum(x["avg_rank"] * x["retrievals"] for x in rk) / max(1, sum(x["retrievals"] for x in rk)), 2) if rk else None
        return ok({"period": f"{n}d", "source_id": m.group(1), "days": ser, "totals": {"period_days": n, "retrievals": tot, "avg_rank": avg, "share_answers": 0.31 if m.group(1) == "ks-0001" else 0.12}})

    if p == "/eval/runs":
        items = STATE["runs"]
        for k in ("trigger", "source_id"):
            if q.get(k):
                items = [r for r in items if r[k] == q[k][0]]
        return ok({"items": items, "total": len(items), "page": 1, "page_size": 50})
    if p in ("/eval", "/inventory") and method == "POST":
        if p == "/inventory" and not owner:
            return err(403, "forbidden", "Инвентаризацию запускает только суперадмин")
        if p == "/eval" and not (owner or trainer or "core_engineer" in roles):
            return err(403, "forbidden", "Недостаточно прав")
        if any(x["kind"] == ("eval" if p == "/eval" else "inventory") and x["status"] in ("queued", "running") for x in STATE["jobs"]):
            return err(409, "busy", "Такое задание уже выполняется")
        j = _new_job(None, "eval" if p == "/eval" else "inventory", who)
        if p == "/eval":
            j["trigger"] = "manual"
        STATE["audit"].append(("knowledge." + p[1:], j["id"]))
        return ok({"job": _jout(j)}, 202)
    return err(404, "not_found", "Не найдено")
