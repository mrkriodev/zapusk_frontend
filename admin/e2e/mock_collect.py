"""T201: мок раздела «Сбор» аналитика ядра (бэкенд mrkriodev/zapusk#185, api/knowledge_collect.py run_collect).

collect() — словарь, как run_collect(): mode, limits, day, gaps, found, duplicates, uploaded / prepared, human,
rejected, rejected_examples, stopped, errors, requests, hosts, batch, checks.
apply(state_runners, mode) кладёт его в details.collect запусков knowledge_analyst и в collect отчёта;
add_source() добавляет в mock_knowledge источник с added_by=knowledge_analyst и карточкой collect_meta.
"""
import copy

import mock_knowledge

GAP_CH4 = {"key": "retrieval:thermodynamics", "kind": "retrieval_empty", "label": "Теплообмен сверхкритического метана в каналах охлаждения",
           "domain": "thermodynamics", "concepts": ["methane", "supercritical", "cooling channel"]}
GAP_SLM = {"key": "eval:q-118", "kind": "eval_miss", "label": "Минимальная толщина стенки SLM Inconel 718", "domain": "additive", "concepts": ["SLM", "Inconel 718", "thin wall"]}
GAP_FAT = {"key": "topic:t-07", "kind": "topic", "label": "Усталость кронштейнов из АМг6", "domain": "structural", "concepts": ["fatigue", "АМг6"]}

LIMITS = {"daily": 20, "daily_mb": 1024, "file_max_mb": 200, "max_drop": 0.02, "rate_per_host_s": 1.0, "rate_arxiv_s": 3.0,
          "errors_in_row_stop": 3, "rf_server": False, "catalogs": ["ntrs", "osti", "arxiv", "doaj", "zenodo", "unpaywall"], "ollama": False,
          "catalog_status": {"ntrs": "on", "arxiv": "on", "osti": "on", "openalex": "off_until_key", "unpaywall": "doi_only", "doaj": "on", "zenodo": "on", "cyberleninka": "off"},
          "robots_strict": True}

ITEMS = [
    {"title": "Heat Transfer Characteristics of Supercritical Methane in Rocket Cooling Channels", "catalog": "ntrs", "catalog_id": "20190027561",
     "card_url": "https://ntrs.nasa.gov/citations/20190027561", "file_url": "https://ntrs.nasa.gov/api/citations/20190027561/downloads/20190027561.pdf",
     "rights_class": "A", "license": "US Gov work (PUBLIC, PUBLIC_USE_PERMITTED)", "section": "термо", "pages": 42, "size": 3_812_000, "gap": GAP_CH4},
    {"title": "Thin-wall manufacturability limits for laser powder bed fusion of Inconel 718", "catalog": "osti", "catalog_id": "1823304",
     "card_url": "https://www.osti.gov/biblio/1823304", "file_url": "https://www.osti.gov/servlets/purl/1823304", "rights_class": "A",
     "license": "US Gov (DOE)", "section": "аддитив", "pages": 18, "size": 1_204_000, "gap": GAP_SLM},
    {"title": "Fatigue of aluminium-magnesium alloy brackets with stress concentrators: open dataset and report", "catalog": "zenodo", "catalog_id": "10.5281/zenodo.8812231",
     "card_url": "https://zenodo.org/records/8812231", "file_url": "https://zenodo.org/records/8812231/files/report.pdf", "rights_class": "B",
     "license": "CC BY-NC 4.0", "section": "прочность", "pages": 27, "size": 2_410_000, "gap": GAP_FAT},
]

HUMAN = [
    {"title": "Regenerative cooling of LOX/methane thrust chambers: test results", "catalog": "ntrs", "catalog_id": "20210011234",
     "card_url": "https://ntrs.nasa.gov/citations/20210011234", "file_url": "https://ntrs.nasa.gov/api/citations/20210011234/downloads/paper.pdf", "year": 2021,
     "rights_class": "A", "license": "US Gov work", "reason": "материал по ЖРД — обработка только на сервере в РФ (AGENT_KNOWLEDGE_COLLECT_RF_SERVER=1)", "gap": GAP_CH4},
    {"title": "Surface roughness of SLM channels and its effect on pressure drop", "catalog": "doaj", "catalog_id": "doaj-4f1e2a",
     "card_url": "https://doaj.org/article/4f1e2a", "file_url": "https://www.mdpi-files.example.net/roughness.pdf", "year": 2023,
     "rights_class": "A", "license": "CC BY 4.0", "reason": "файл на сайте вне белого списка: www.mdpi-files.example.net", "gap": GAP_SLM},
    {"title": "Методика расчёта усталостной долговечности кронштейнов", "catalog": "arxiv", "catalog_id": "2311.04512",
     "card_url": "https://arxiv.org/abs/2311.04512", "file_url": None, "year": 2023, "rights_class": "C",
     "license": None, "reason": "класс C: лицензия в каталоге не указана, доступ без условий не подтверждён", "gap": GAP_FAT},
]

REJ_EX = [
    {"title": "Combustion stability of methane engines (ITAR controlled)", "catalog": "ntrs", "card_url": "https://ntrs.nasa.gov/citations/20200001111",
     "code": "export_control", "message": "Экспортные пометки: ITAR"},
    {"title": "Turbopump bearing life — distribution limited", "catalog": "ntrs", "card_url": "https://ntrs.nasa.gov/citations/20180004444",
     "code": "rights_reject", "message": "NTRS: distribution = FEDERAL_ONLY, не PUBLIC"},
    {"title": "Thermal barrier coatings review", "catalog": "doaj", "card_url": "https://doaj.org/article/77aa", "code": "not_relevant",
     "message": "Название и аннотация не совпали с пробелом"},
    {"title": "Scanned 1972 report, no OCR", "catalog": "osti", "card_url": "https://www.osti.gov/biblio/4412", "code": "no_text_layer",
     "message": "В PDF нет текстового слоя"},
]

CHECKS = [
    {"batch_id": "collect-20261207-040112-a1b2c3", "sources": 2, "verdict": "rolled_back", "baseline": {"eval_run_id": "ke-5", "hit_at_k": 0.766, "mrr": 0.582},
     "per_source": [{"source_id": "ks-0201", "title": "Combustion chamber wall temperature survey", "status": "disabled", "delta_hit_at_k": -0.031, "delta_mrr": -0.024},
                    {"source_id": "ks-0202", "title": "Nozzle film cooling experiments", "status": "active", "delta_hit_at_k": 0.004, "delta_mrr": 0.002}],
     "disabled": ["ks-0201"], "reasons": ["«Combustion chamber wall temperature survey»: hit@5 −0.031, MRR −0.024"],
     "total_delta_hit_at_k": -0.027, "total_delta_mrr": -0.019},
    {"batch_id": "collect-20261208-040230-d4e5f6", "sources": 3, "verdict": "ok", "baseline": {"eval_run_id": "ke-6", "hit_at_k": 0.74, "mrr": 0.561},
     "per_source": [{"source_id": "ks-0211", "title": "Inconel 718 thermal conductivity data", "status": "active", "delta_hit_at_k": 0.012, "delta_mrr": 0.009}],
     "disabled": [], "reasons": [], "total_delta_hit_at_k": 0.016, "total_delta_mrr": 0.011},
    {"batch_id": "collect-20261209-040305-0a9b8c", "sources": 2, "verdict": "waiting", "baseline": {"eval_run_id": "ke-7", "hit_at_k": 0.756, "mrr": 0.57},
     "per_source": [], "disabled": [], "reasons": []},
    {"batch_id": "collect-20261206-040050-77e1aa", "sources": 1, "verdict": "unknown", "baseline": {"eval_run_id": None, "hit_at_k": None, "mrr": None},
     "per_source": [{"source_id": "ks-0190", "title": "Film cooling correlations, NASA TN D-1234", "status": "active", "delta_hit_at_k": None, "delta_mrr": None}],
     "disabled": [], "reasons": ["нет дельт по источникам и нет оценки после пачки"]},
]


DEFERRED = ("magic_bytes", "text_layer", "min_pages", "garbage", "sha256_duplicate", "export_markers_in_text", "lre_in_text", "section_by_text")


def collect(mode="auto"):
    items = copy.deepcopy(ITEMS)
    if mode == "auto":
        for i, it in enumerate(items):
            it.update({"source_id": f"ks-{301 + i:04d}", "job_id": f"kj-{901 + i}"})
    else:
        # «Подготовка»: файл не скачивается, только HEAD; проверки по содержимому — в «Авто»
        for i, it in enumerate(items):
            it.update({"content_type": "application/pdf", "head_status": "ok" if i != 1 else "head_not_supported", "lre": False,
                       "file_checked": False, "deferred_checks": list(DEFERRED), "pages": None})
            if i == 1:
                it["size"] = None
    gaps = [
        {**GAP_CH4, "priority": 17, "queries_en": ["supercritical methane heat transfer cooling channel", "methane regenerative cooling Nusselt"], "queries_ru": ["теплоотдача сверхкритический метан канал"], "hints": [], "taken": 1},
        {**GAP_SLM, "priority": 11, "queries_en": ["laser powder bed fusion Inconel 718 minimum wall thickness"], "queries_ru": [], "hints": ["20200009999"], "taken": 1},
        {**GAP_FAT, "priority": 6, "queries_en": ["aluminium magnesium alloy bracket fatigue stress concentration"], "queries_ru": ["усталость кронштейн АМг6"], "hints": [], "taken": 1},
    ]
    return {
        "enabled": True, "mode": mode, "limits": copy.deepcopy(LIMITS), "checks": copy.deepcopy(CHECKS),
        "day": {"uploaded_24h": 3 if mode == "auto" else 0, "mb_24h": 7.1 if mode == "auto" else 0.0},
        "batch_id": "collect-20261209-040305-0a9b8c", "gaps": gaps, "found": 46, "duplicates": 4,
        "uploaded": items if mode == "auto" else [], "prepared": [] if mode == "auto" else items,
        "human": copy.deepcopy(HUMAN), "rejected": {"not_relevant": 21, "export_control": 6, "rights_reject": 4, "no_text_layer": 2, "file_too_large": 1, "robots_disallow": 1, "upload_file_too_large": 1, "x_new_code": 1},
        "rejected_examples": copy.deepcopy(REJ_EX), "stopped": None,
        "errors": [{"code": "rate_limited", "host": "export.arxiv.org", "catalog": "arxiv", "message": "429 Too Many Requests — повтор через 3 с"}],
        "requests": 58, "hosts": {"ntrs.nasa.gov": 22, "www.osti.gov": 12, "export.arxiv.org": 9, "doaj.org": 8, "zenodo.org": 7},
        **({"batch": {"id": "collect-20261209-040305-0a9b8c", "created_at": "2026-12-09T01:03:05Z", "sources": ["ks-0301", "ks-0302", "ks-0303"]}} if mode == "auto" else {}),
    }


def apply(runners, report, mode="auto"):
    """runs[].collect (#185, head 93c6d8d) у двух последних успешных запусков knowledge_analyst и collect в отчёте.
    В /runners (last_run) и в ответе POST …/run collect всегда null."""
    ka = runners["knowledge_analyst"]
    ka["mode"] = mode
    c = collect(mode)
    ka["runs"][0]["collect"] = c
    ka["runs"][0]["summary"] = "Отчёт «что добавить»: 5 тем; «Сбор»: загружено 3, кандидатов для человека 3, отклонено 37, дублей 4; откат пачек: 1"
    old = collect("prepare")
    old.update({"stopped": "time_budget", "checks": [], "human": old["human"][:1], "rejected": {"not_relevant": 9, "host_not_whitelisted": 2, "catalog_off": 1}, "rejected_examples": REJ_EX[2:3]})
    ka["runs"][1]["collect"] = old
    for r in runners.values():
        for x in r["runs"]:
            x.setdefault("collect", None)
        r["last_run"] = {**r["last_run"], "collect": None} if r.get("last_run") else None
    if report is not None:
        report["collect"] = copy.deepcopy(c)
    return c


META = {"catalog": "ntrs", "catalog_id": "20190027561", "doi": None, "license": "US Gov work (PUBLIC, PUBLIC_USE_PERMITTED)", "rights_class": "A",
        "rights_reason": "NTRS: работа правительства США, distribution PUBLIC", "card_url": "https://ntrs.nasa.gov/citations/20190027561",
        "file_url": "https://ntrs.nasa.gov/api/citations/20190027561/downloads/20190027561.pdf", "export_control": "нет пометок / проверено 2026-12-09",
        "gap": GAP_CH4, "batch_id": "collect-20261209-040305-0a9b8c", "lre_group": False, "section": "термо",
        "query": "supercritical methane heat transfer cooling channel", "checked_at": "2026-12-09", "pages": 42}

AGENT_USER = {"id": "u-agent-ka", "email": "knowledge_analyst@agents.zapusk.io", "name": "Аналитик ядра знаний"}


def add_source():
    s = mock_knowledge._src(301, ITEMS[0]["title"], "Pizzarelli M., Nasuti F.", 2019, "thermodynamics", "active", 406, 0.52, by=AGENT_USER, vis="internal",
                            rights="public_domain", language="en", days=0, tags=["collect", "ntrs"], registry_id="ntrs:20190027561",
                            rights_note="«Сбор»: NTRS, US Gov work, distribution PUBLIC", license_url=None, pages=42,
                            probe_queries=["supercritical methane heat transfer", "methane cooling channel Nusselt"])
    s.update({"added_by": "knowledge_analyst", "collect": copy.deepcopy(META)})
    mock_knowledge.STATE["sources"] = [x for x in mock_knowledge.STATE["sources"] if x["id"] != s["id"]] + [s]
    return s


def summary(c):
    """Сводка «Сбора» прошлого запуска (#185 f152df8, summary_only)."""
    if not c:
        return None
    return {"summary_only": True, "mode": c.get("mode"), "batch_id": c.get("batch_id"), "found": c.get("found"), "duplicates": c.get("duplicates"),
            "uploaded_count": len(c.get("uploaded") or []), "prepared_count": len(c.get("prepared") or []), "human_count": len(c.get("human") or []),
            "rejected_count": sum((c.get("rejected") or {}).values()), "errors_count": len(c.get("errors") or []), "requests": c.get("requests"),
            "stopped": c.get("stopped"),
            "checks": [{"batch_id": ch["batch_id"], "verdict": ch["verdict"], "disabled_count": len(ch.get("disabled") or [])} for ch in c.get("checks") or []]}


def install(page, state):
    """GET /admin/agents/knowledge_analyst/runner[?run_id=]: полный collect у последнего запуска или у run_id, у остальных — сводка;
    run_id не из последних 20 → 404 run_not_found. Регистрировать после install_runners (позже — приоритетнее)."""
    import json
    import re
    from urllib.parse import parse_qs, urlparse

    def handler(route):
        req = route.request
        if req.method != "GET":
            return route.fallback()
        u = urlparse(req.url)
        rid = (parse_qs(u.query).get("run_id") or [None])[0]
        state["log"].append(("GET", "/admin/agents/knowledge_analyst/runner" + (f"?run_id={rid}" if rid else "")))
        r = copy.deepcopy(state["runners"]["knowledge_analyst"])
        runs = r["runs"][:20]
        if rid and not any(x["id"] == rid for x in runs):
            return route.fulfill(status=404, content_type="application/json",
                                 body=json.dumps({"detail": {"code": "run_not_found", "message": "Запуск не найден среди последних 20"}}, ensure_ascii=False))
        full = rid or (runs[0]["id"] if runs else None)
        for x in runs:
            if x["id"] != full:
                x["collect"] = summary(x.get("collect"))
        body = json.dumps(r, ensure_ascii=False)
        if state.get("hold") and rid:
            # ответ придержан: e2e видит сводку и «загружаем подробности», затем release()
            state.setdefault("held", []).append((route, body))
            return
        route.fulfill(status=200, content_type="application/json", body=body)

    page.route(re.compile(r".*/api/admin/agents/knowledge_analyst/runner(\?.*)?$"), handler)


def release(state):
    for route, body in state.pop("held", []):
        route.fulfill(status=200, content_type="application/json", body=body)
