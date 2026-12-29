"""Мок «Черновиков Справочника» (T230): /admin/spravochnik/topics, /drafts, /drafts/{id}, /decision, /export.

install(page, me, log, enabled=True) — поверх mock_api.install_mocks (маршрут, добавленный позже, срабатывает первым).
enabled=False — каждая ручка отвечает 404 feature_disabled, как при выключенном разделе на сервере;
enabled="error" — 500 (раздел не показывается). STATE["drop_closed"] = id — следующий approve вернёт 409 facts_not_closed.
STATE["enabled"] — переключить режим на ходу (сбой, затем «Повторить»).
"""
import copy
import json
import re
from urllib.parse import parse_qs, urlparse

DECIDERS = {"superadmin", "core_engineer", "knowledge_trainer"}
READERS = DECIDERS | {"agent_owner"}

SRC = {
    "s1": {"source_id": "s1", "title": "Справочник по теплофизическим свойствам металлов", "authors": "Зиновьев В. Е.", "year": 1989, "source_url": "https://example.org/zinoviev", "rights_basis": "public_domain"},
    "s2": {"source_id": "s2", "title": "Thermophysical Properties of Matter, vol. 1", "authors": "Touloukian Y. S.", "year": 1970, "source_url": "https://example.org/tprc-1", "rights_basis": "open_license"},
    "s3": {"source_id": "s3", "title": "Скан: свойства жаропрочных сплавов", "authors": None, "year": 1975, "source_url": "https://example.org/scan-1975", "rights_basis": "permission"},
}


def v(sid, value=None, page=None, page_end=None, ocr=False, constants=None):
    s = SRC[sid]
    return {"value": value, "constants": constants, "page": page, "page_end": page_end, "from_ocr": ocr, "source_id": sid, "source_title": s["title"], "source_url": s["source_url"]}


LABEL = {"confirmed": "подтверждено независимым источником", "mismatch": "[расхождение источников: решает инженер]",
         "incomparable": "[несопоставимо: у второго источника другие условия]", "single_source": "[один источник: второго независимого нет]",
         "ocr_only": "[только распознанный скан: сверить с оригиналом]"}
LAB = {"ok": "сошлось", "fail": "не сошлось", "unknown": "проверить не могу"}


def row(rid, quantity, mat, t, disp, unit, status, values, notes=(), kind="value", lab=None, remarks=(), state=None, regime=None, in_calc=True):
    return {"id": rid, "key": f"k-{rid}", "kind": kind, "quantity": quantity, "unit": unit or "", "material": mat and mat.lower(), "material_name": mat,
            "temperature_K": t, "state": state and "solid", "state_name": state, "regime": regime, "display_value": disp, "display_unit": unit,
            "status": status, "status_label": LABEL[status], "in_calc": in_calc, "notes": list(notes), "values": values,
            "lab": {"result": lab, "label": LAB[lab], "remarks": list(remarks)} if lab else None,
            "needs_closing": status != "confirmed" or (lab is not None and lab != "ok"), "closed_by": None, "closed_at": None}


ROWS = [
    row("f1", "Теплопроводность", "Медь М1", [300], "398", "Вт/(м·К)", "confirmed", [v("s1", 398, 112), v("s2", 401, 74, 75)], lab="ok"),
    row("f2", "Теплопроводность", "Сталь 12Х18Н10Т", [300, 400], "15,0 / 17,8", "Вт/(м·К)", "mismatch", [v("s1", 15.0, 230), v("s2", 17.8, 1210)],
        notes=["расхождение 17 % больше допуска 5 %"], lab="fail", remarks=["Значения разных источников расходятся больше допуска; проверьте условия измерения в Touloukian, с. 1210."]),
    row("f3", "Удельная теплоёмкость", "Никелевый сплав ХН77ТЮР", [600], "540", "Дж/(кг·К)", "single_source", [v("s1", 540, 301)], notes=["второго независимого источника нет"], lab="unknown",
        remarks=["Нет второго источника для сверки."]),
    row("f4", "Плотность", "Титан ВТ6", [293], "4430", "кг/м³", "ocr_only", [v("s3", 4430, 18, ocr=True), v("s3", 4428, 44, ocr=True)], lab="ok", state="твёрдое"),
    row("f5", "Коэффициент линейного расширения", "Алюминий АД1", [300, 500], "23,1", "10⁻⁶/К", "incomparable", [v("s1", 23.1, 95), v("s2", 25.4, 302)],
        notes=["у второго источника другой диапазон температур"], lab="ok", regime="heating"),
    row("f6", "Закон Фурье", None, None, r"q = -\lambda \frac{dT}{dx}", None, "confirmed", [v("s1", page=12), v("s2", page=3)], kind="formula", lab="ok", in_calc=False),
]

BODY = r"""---
section: teplofizika
slug: teploprovodnost-metallov
order: 7
title: "Теплопроводность металлов"
updated: 2026-12-28
reviewed: false
indexable: false
---

Теплопроводность показывает, какой тепловой поток проходит через слой материала при перепаде температуры.

## Формулы

\[ q = -\lambda \frac{dT}{dx} \]

Источники: Зиновьев, с. 12; Touloukian, с. 3. Статус: подтверждено независимым источником.

## Значения

| Материал | Условия | Значение, Вт/(м·К) | Источники | Статус |
|---|---|---|---|---|
| Медь М1 | 300 К | 398 | Зиновьев, с. 112; Touloukian, с. 74–75 | подтверждено независимым источником |
| Сталь 12Х18Н10Т | 300–400 К | 15,0 / 17,8 | Зиновьев, с. 230; Touloukian, с. 1210 | [расхождение источников: решает инженер] |

## Источники

- Зиновьев В. Е. [Справочник по теплофизическим свойствам металлов](https://example.org/zinoviev)
- Touloukian Y. S. [Thermophysical Properties of Matter, vol. 1](https://example.org/tprc-1)
"""

# Подписи причин отбора — с сервера; код без подписи приходит с подписью, равной коду
EXCLUDED_LABELS = {"rights": "нет прав на источник", "no_source_url": "у источника нет ссылки", "rule_x": "rule_x"}
STATS = {"queries": 9, "chunks": 64, "unknown_source": 3, "excluded": {"rights": 4, "no_source_url": 2, "rule_x": 1}, "excluded_labels": EXCLUDED_LABELS, "facts": 11, "rows": 6,
         "by_status": {"confirmed": 2, "mismatch": 1, "incomparable": 1, "single_source": 1, "ocr_only": 1}}


def summary(rows):
    s = {"ok": 0, "fail": 0, "unknown": 0}
    for r in rows:
        if r["lab"]:
            s[r["lab"]["result"]] += 1
    return s


def draft(did, slug, title, status, rows, lab=True, created_by="agent:knowledge_analyst", created_at="2026-12-28T09:15:00+00:00", decided_by=None, note=None):
    rows = copy.deepcopy(rows)
    if not lab:
        for r in rows:
            r["lab"] = None
            r["needs_closing"] = r["status"] != "confirmed"
    conf = sum(1 for r in rows if r["status"] == "confirmed")
    return {"id": did, "slug": slug, "section": "teplofizika", "title": title, "status": status, "confirmed_count": conf, "flagged_count": len(rows) - conf,
            "created_by": created_by, "created_at": created_at, "lab_checked": lab, "lab_summary": summary(rows) if lab else None, "decided_by": decided_by,
            "decided_at": "2026-12-28T15:20:00+00:00" if decided_by else None,
            "rows": rows, "frontmatter": {"section": "teplofizika", "slug": slug, "title": title, "updated": "2026-12-28", "reviewed": False, "indexable": False},
            "body_md": BODY.replace("teploprovodnost-metallov", slug), "facts": [], "sources": list(SRC.values()), "stats": STATS, "calc_spec": None,
            "excluded": sorted([{"code": k, "label": EXCLUDED_LABELS.get(k, k), "count": n} for k, n in STATS["excluded"].items()], key=lambda x: -x["count"]),
            "lab_check": ({"summary": summary(rows), "text_remarks": ["В абзаце «Значения» число 401 не из таблицы фактов."], "calc_remarks": []} if lab else None),
            "lab_checked_by": "agent:lab_engineer" if lab else None, "decision_note": note}


D1 = "0b7c1f7e-0000-4000-8000-000000000001"
D2 = "0b7c1f7e-0000-4000-8000-000000000002"
D3 = "0b7c1f7e-0000-4000-8000-000000000003"
D4 = "0b7c1f7e-0000-4000-8000-000000000004"
D5 = "0b7c1f7e-0000-4000-8000-000000000005"
NEW = "0b7c1f7e-0000-4000-8000-000000000009"

TOPICS = [
    {"slug": "teploemkost-splavov", "section": "teplofizika", "title": "Теплоёмкость сплавов", "concept": "удельная теплоёмкость", "reserve": False, "state": "available", "reason": ""},
    {"slug": "plotnost-metallov", "section": "teplofizika", "title": "Плотность металлов", "concept": "плотность", "reserve": True, "state": "available", "reason": ""},
    {"slug": "lineynoe-rasshirenie", "section": "teplofizika", "title": "Линейное расширение", "concept": "КЛТР", "reserve": False, "state": "available", "reason": ""},
    {"slug": "teploprovodnost-metallov", "section": "teplofizika", "title": "Теплопроводность металлов", "concept": "теплопроводность", "reserve": False, "state": "draft_open", "reason": ""},
    {"slug": "modul-yunga", "section": "prochnost", "title": "Модуль Юнга", "concept": "модуль упругости", "reserve": False, "state": "duplicate", "reason": "статья prochnost/modul-yunga уже на сайте"},
    {"slug": "istoriya-teplofiziki", "section": "teplofizika", "title": "История теплофизики", "concept": "—", "reserve": True, "state": "excluded", "reason": "тема вне Справочника"},
]


def reset():
    STATE.clear()
    STATE.update({
        "drafts": [
            draft(D1, "teploprovodnost-metallov", "Теплопроводность металлов", "draft", ROWS),
            draft(D2, "temperaturoprovodnost", "Температуропроводность", "draft", ROWS[:2] + ROWS[5:], lab=False, created_at="2026-12-28T11:40:00+00:00"),
            draft(D3, "teplota-plavleniya", "Теплота плавления металлов", "approved", [ROWS[0], ROWS[5]], created_by="core@zapusk.io", created_at="2026-12-27T08:00:00+00:00",
                  decided_by="core@zapusk.io", note="Сверено с оригиналами."),
            draft(D4, "stepen-chernoty", "Степень черноты поверхностей", "returned", ROWS[:3], created_at="2026-12-26T14:05:00+00:00", decided_by="trainer@zapusk.io",
                  note="Мало подтверждённых строк: добавить второй источник по стали."),
            draft(D5, "teplota-sgoraniya", "Теплота сгорания топлив", "rejected", ROWS[:1], created_at="2026-12-25T10:00:00+00:00", decided_by="lead@zapusk.io", note="Тема вне Справочника."),
        ],
        "topics": copy.deepcopy(TOPICS),
    })


STATE = {}
reset()


def brief(d):
    return {k: d[k] for k in ("id", "slug", "section", "title", "status", "confirmed_count", "flagged_count", "created_by", "created_at", "lab_checked", "lab_summary", "decided_by", "decided_at")}


def install(page, me, log=None, enabled=True):
    def handler(route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = parse_qs(url.query)
        body = {}
        if req.post_data:
            try:
                body = json.loads(req.post_data)
            except Exception:
                body = {}
        if log is not None:
            log.append((req.method, path, url.query, body))

        def ok(data, status=200):
            route.fulfill(status=status, content_type="application/json", body=json.dumps(data, ensure_ascii=False))

        def err(status, code, message, **extra):
            route.fulfill(status=status, content_type="application/json", body=json.dumps({"detail": {"code": code, "message": message, **extra}}, ensure_ascii=False))

        mode = STATE.get("enabled", enabled)
        if mode == "error":
            return err(500, "internal", "Внутренняя ошибка")
        if not mode:
            return err(404, "feature_disabled", "Черновики Справочника пока выключены")
        roles = set(me["roles"])
        if not roles & READERS:
            return err(403, "forbidden", "Нет доступа")
        p = path[len("/admin/spravochnik"):]
        if p == "/topics":
            return ok({"frontend_ref": "test@2b79cef", "items": STATE["topics"]})
        if p == "/drafts" and req.method == "GET":
            items = STATE["drafts"]
            st = (q.get("status") or [""])[0]
            lab = (q.get("lab") or [""])[0]
            if st:
                items = [d for d in items if d["status"] == st]
            if lab == "pending":
                items = [d for d in items if not d["lab_checked"] and d["status"] == "draft"]
            elif lab == "done":
                items = [d for d in items if d["lab_checked"]]
            return ok({"items": [brief(d) for d in items]})
        if p == "/drafts" and req.method == "POST":
            if not roles & DECIDERS:
                return err(403, "forbidden", "Нет доступа")
            slug = body.get("topic")
            if slug == "plotnost-metallov":
                return err(422, "no_confirmed_facts", "Нет ни одного факта, подтверждённого независимым источником",
                           stats={"by_status": {"confirmed": 0, "single_source": 3, "ocr_only": 2}, "excluded": {"rights": 5, "no_source_url": 1, "rule_x": 2}, "excluded_labels": EXCLUDED_LABELS},
                           excluded=[{"code": "rights", "label": EXCLUDED_LABELS["rights"], "count": 5}, {"code": "rule_x", "label": "rule_x", "count": 2}, {"code": "no_source_url", "label": EXCLUDED_LABELS["no_source_url"], "count": 1}])
            if slug == "lineynoe-rasshirenie":
                return err(503, "knowledge_unavailable", "Поиск ядра недоступен")
            t = next(x for x in STATE["topics"] if x["slug"] == slug)
            d = draft(NEW, slug, t["title"], "draft", ROWS[:2], lab=False, created_by=me["email"], created_at="2026-12-29T09:30:00+00:00")
            STATE["drafts"].insert(0, d)
            t["state"] = "draft_open"
            return ok(d, 201)
        m = re.fullmatch(r"/drafts/([^/]+)(/decision|/export)?", p)
        if m:
            d = next((x for x in STATE["drafts"] if x["id"] == m.group(1)), None)
            if d is None:
                return err(404, "draft_not_found", "Черновик не найден")
            if m.group(2) is None:
                return ok(d)
            if not roles & DECIDERS:
                return err(403, "forbidden", "Нет доступа")
            if m.group(2) == "/decision":
                if d["status"] != "draft":
                    return err(409, "draft_closed", "Черновик уже решён")
                dec, note = body.get("decision"), (body.get("note") or "").strip()
                cf = body.get("closed_facts")
                if dec in ("return", "reject") and not note:
                    return err(422, "note_required", "Укажите причину")
                if dec != "approve" and cf is not None:
                    return err(422, "closed_facts_only_on_approve", "closed_facts только при одобрении")
                if dec == "approve":
                    if not d["lab_checked"]:
                        return err(409, "lab_check_missing", "Сначала проверка ИИ-инженера Лаборатории")
                    cf = list(cf or [])
                    ids = {r["id"] for r in d["rows"]}
                    unknown = [x for x in cf if x not in ids]
                    if unknown:
                        return err(422, "unknown_facts", "Таких строк в черновике нет", facts=unknown)
                    need = [r["id"] for r in d["rows"] if r["needs_closing"]]
                    extra = [x for x in cf if x not in need]
                    if extra:
                        return err(422, "facts_not_flagged", "Эти строки закрывать не нужно", facts=extra)
                    # Для e2e: сервер «потерял» отметку одной строки — 409 facts_not_closed
                    drop = STATE.get("drop_closed")
                    remaining = [x for x in need if x not in cf or x == drop]
                    if remaining:
                        STATE["drop_closed"] = None
                        return err(409, "facts_not_closed", "Закрыты не все помеченные строки", remaining=remaining)
                    for r in d["rows"]:
                        if r["needs_closing"]:
                            r["closed_by"], r["closed_at"] = me["email"], "2026-12-29T10:05:00+00:00"
                d["status"] = {"approve": "approved", "return": "returned", "reject": "rejected"}[dec]
                d["decided_by"], d["decision_note"], d["decided_at"] = me["email"], note or None, "2026-12-29T10:05:00+00:00"
                return ok(d)
            if d["status"] != "approved":
                return err(409, "draft_not_approved", "Выгрузить можно только одобренный черновик")
            return route.fulfill(status=200, body=d["body_md"].encode(), headers={
                "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": f'attachment; filename="{d["slug"]}.md"',
                "X-Spravochnik-Path": f"src/spravochnik/content/{d['section']}/{d['slug']}.md"})
        return err(404, "not_found", "Не найдено")

    page.route(re.compile(r".*/api/admin/spravochnik/.*"), handler)
