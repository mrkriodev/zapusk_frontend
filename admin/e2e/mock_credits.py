"""Мок раздела «Кредиты» админки (zapusk docs/contracts/credits_ledger.md, разделы 5.1–5.4, 6, 7).

    from mock_credits import initial_credits, install_credits, TOTP_OK
    state = initial_credits(me=FINANCE)
    install_credits(page, state)               # после install_mocks: маршрут /admin/credits/* поверх общего мока

Ручки:
  GET  /admin/credits/ledger     — все счета, в том числе mode = shadow, полные resources (llm, calc.rates); фильтры
                                   account_id, mode, entry, from, to, conversation_id, project_id; курсор before_id →
                                   next_before_id; ?format=csv (первая колонка account_id)
  POST /admin/credits/grant      — 5.3: {user_id | team_id, amount > 0, kind: bonus | adjust, direction: credit | debit
                                   (debit — только adjust), expires_in_days? (только credit), reason 3–500, request_id,
                                   totp_code}; 201 {entry, created: true, balance}; повтор request_id — 200, created: false
  GET  /admin/credits/reconcile  — 5.2: {ledger_enabled, enforced, ok, accounts[], stale_holds[]}
Ошибки 5.4: 403 forbidden / totp_required / totp_invalid / totp_session_required; 409 credits_ledger_disabled /
credits_insufficient (списание больше доступного); 422 reason_required / owner_required / invalid_amount / invalid_direction.
state["service_token"] = True — сессия без 2FA сотрудника (totp_session_required).
Второго ключа нет (решение 15.12).
"""
import copy
import csv
import io
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

NOW = datetime(2026, 12, 15, 9, 0, tzinfo=timezone.utc)
TOTP_OK = "123456"
ROLES = {"superadmin", "finance"}
PRICE = "tz-9.2.2-draft"


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


ACCOUNTS = {
    "acc-u1": {"id": "acc-u1", "owner_kind": "user", "user_id": "u-1001", "team_id": None, "label": "a.smirnov@rocketlab.ru"},
    "acc-u2": {"id": "acc-u2", "owner_kind": "user", "user_id": "u-1002", "team_id": None, "label": "m.ivanova@kb-orbita.ru"},
    "acc-t1": {"id": "acc-t1", "owner_kind": "team", "user_id": None, "team_id": "team-1", "label": "Бюро «Орбита»"},
}


def resources():
    # полные замеры 4.4 — админке видны llm и calc.rates (пользователю — нет)
    return {"duration_s": 132.4, "wall_s": 132.4, "queue_s": 8.1, "cpu_s": 121.7, "cpu_basis": "process", "cores": 8,
            "cpu_core_h": 0.034, "gpu_h": 0.0,
            "llm": {"calls": 3, "in": 1200, "out": 800, "cached": 300, "reasoning": 0,
                    "by_model": {"deepseek-chat": {"calls": 3, "in": 1200, "out": 800}}},
            "steps_ms": {"spec": 900, "cad": 98000, "checks": 21000}, "parts": 4, "product_id": "lre_assembly",
            "files_bytes": {"stl": 2_400_000, "step": 5_100_000}, "fem": {"level2": False, "level2_job_id": None, "fem_l1": None},
            "calc": {"cost": 0.06, "min": 3000.0, "rates": {"llm_in_per_1k": 0.65, "llm_out_per_1k": 0.65, "cpu_core_h": 4, "gpu_h": 450}},
            "fact": 3000.0}


def row(eid, acc, kind, amount, hours, mode="live", lot_kind="bonus", job=None, conv=None, actor=None, op=None, note=None):
    """Запись журнала 5.1 с account_id"""
    user = ACCOUNTS[acc]["user_id"]
    return {"id": eid, "at": ago(hours=hours), "account_id": acc, "entry": kind, "amount": float(amount), "mode": mode,
            "lot_id": f"lot-{acc}" if lot_kind else None, "lot_kind": lot_kind, "job_id": job, "conversation_id": conv,
            "project_id": None, "operation": op, "actor_owner": actor or (f"u:{user}" if user else None),
            "price_list_version": PRICE if op else None, "resources": resources() if kind == "charge" else None, "note": note}


def generation(first, acc, job, conv, hours, fact=3000, reserve=15000, mode="live", actor=None):
    op = "generation.assembly"
    return [row(first + 2, acc, "release", reserve - fact, hours - 0.04, mode, job=job, conv=conv, actor=actor, op=op),
            row(first + 1, acc, "charge", 0, hours - 0.04, mode, job=job, conv=conv, actor=actor, op=op, note=f"fact={fact:.3f}"),
            row(first, acc, "reserve", -reserve, hours, mode, job=job, conv=conv, actor=actor, op=op)]


def live_sum(state, acc):
    return sum(e["amount"] for e in state["entries"] if e["account_id"] == acc and e["mode"] == "live")


def account_balance(state, acc):
    """Баланс счёта (как /credits/balance без флагов): в моке одна сводная партия на счёт"""
    a = ACCOUNTS[acc]
    avail = live_sum(state, acc)
    return {"account": {"kind": a["owner_kind"], "team_id": a["team_id"]}, "available": avail, "held": 0.0,
            "by_kind": [{"kind": "bonus", "available": avail, "nearest_expiry": None}],
            "lots": [{"id": f"lot-{acc}", "kind": "bonus", "amount": avail, "remaining": avail, "held": 0.0, "expires_at": None}],
            "price_list": {"version": PRICE, "status": "draft"}}


def initial_credits(me=None, enabled=True, enforced=False):
    entries = []
    entries += generation(70, "acc-t1", "job-t2", "c-t2", 1, actor="u:u-2001")
    entries += generation(60, "acc-u1", "job-s2", "c-chamber", 3, mode="shadow")
    entries += generation(50, "acc-u1", "job-3", "c-chamber", 4)
    entries += [row(41, "acc-u2", "adjust", -2000, 20, lot_kind="adjust", note="ошибочное начисление 12.12"),
                row(40, "acc-u2", "grant", 10000, 50, note="компенсация за сбой 10.12")]
    entries += generation(30, "acc-u1", "job-s1", "c-chamber", 70, mode="shadow")
    entries += [row(20, "acc-t1", "grant", 100000, 90, note="пилот «Бюро»"),
                row(10, "acc-u1", "grant", 50000, 96, note="бонус за участие в бета-тесте")]
    return {
        "me": me or {"user_id": "u-root", "email": "igor@zapusk.io", "name": "Игорь Лоскутов", "roles": ["superadmin"], "is_bootstrap": True},
        "enabled": enabled,
        "enforced": enforced,
        "service_token": False,
        "entries": entries,
        "next_id": 100,
        "grants": {},  # request_id → ответ (идемпотентность)
        "grant_bodies": {},  # request_id → тело без totp_code и request_id (409 при другом теле)
        "drop_response": False,
        "posts": [],
        "calls": [],
        # расхождение у acc-u2 (журнал 8000, партии 8500) и висящий резерв — для экрана сверки
        "reconcile_mismatch": {"acc-u2": 8500.0},
        "stale_holds": [{"job_id": "job-x", "mode": "live", "amount": 15000.0, "created_at": ago(hours=9)}],
    }


def reconcile(state):
    if not state["enabled"]:
        return {"ledger_enabled": False, "enforced": False, "ok": True, "accounts": [], "stale_holds": []}
    rows = []
    for acc in ACCOUNTS:
        s = live_sum(state, acc)
        lots = state["reconcile_mismatch"].get(acc, s)
        rows.append({"account_id": acc, "ledger_sum": s, "lots_remaining": lots, "ok": abs(s - lots) < 1e-6})
    holds = copy.deepcopy(state["stale_holds"])
    return {"ledger_enabled": True, "enforced": state["enforced"], "ok": all(r["ok"] for r in rows) and not holds,
            "accounts": rows, "stale_holds": holds}


CSV_FIELDS = ["account_id", "id", "at", "entry", "amount", "mode", "lot_kind", "operation", "job_id", "conversation_id",
              "project_id", "actor_owner", "price_list_version", "note"]  # 5.1, у админки account_id первым


def install_credits(page, state):
    def handler(route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        body = json.loads(req.post_data) if req.post_data else {}
        okr = lambda d, s=200: route.fulfill(status=s, content_type="application/json", body=json.dumps(d, ensure_ascii=False))
        err = lambda s, code, msg: route.fulfill(status=s, content_type="application/json",
                                                 body=json.dumps({"detail": {"code": code, "message": msg}}, ensure_ascii=False))
        state["calls"].append((req.method, path, q))
        if req.method == "POST":
            state["posts"].append((path, body))
        if not set(state["me"]["roles"]) & ROLES:
            return err(403, "forbidden", "Нет прав")
        if path == "/admin/credits/ledger":
            if not state["enabled"]:
                return okr({"ledger_enabled": False, "items": [], "next_before_id": None})
            items = list(state["entries"])
            for key in ("account_id", "mode", "entry", "conversation_id", "project_id"):
                if q.get(key):
                    items = [e for e in items if e[key] == q[key]]
            if q.get("from"):
                items = [e for e in items if e["at"] >= q["from"]]
            if q.get("to"):
                items = [e for e in items if e["at"] <= q["to"]]
            items.sort(key=lambda e: -e["id"])
            if q.get("before_id"):
                items = [e for e in items if e["id"] < int(q["before_id"])]
            limit = min(int(q.get("limit", 50)), 200)
            page_items = items[:limit]
            if q.get("format") == "csv":
                buf = io.StringIO()
                w = csv.DictWriter(buf, fieldnames=CSV_FIELDS, extrasaction="ignore")
                w.writeheader()
                for e in page_items:
                    w.writerow(e)
                return route.fulfill(status=200, body=buf.getvalue(), headers={
                    "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="credits_ledger_admin.csv"'})
            return okr({"ledger_enabled": True, "items": copy.deepcopy(page_items), "next_before_id": page_items[-1]["id"] if len(items) > limit else None})
        if path == "/admin/credits/reconcile":
            return okr(reconcile(state))
        if path == "/admin/credits/grant" and req.method == "POST":
            if not state["enabled"]:
                return err(409, "credits_ledger_disabled", "Учёт кредитов выключен")
            if state["service_token"]:
                return err(403, "totp_session_required", "Нужна личная сессия сотрудника с 2FA")
            if not body.get("totp_code"):
                return err(403, "totp_required", "Нужен код 2FA")
            if body["totp_code"] != TOTP_OK:
                return err(403, "totp_invalid", "Код 2FA неверный")
            rid = body.get("request_id")
            same = {k: v for k, v in body.items() if k not in ("totp_code", "request_id")}
            if rid and rid in state["grants"]:
                # follow-up #230: повтор request_id с другим телом — 409 credits_request_conflict
                if state["grant_bodies"].get(rid) != same:
                    return err(409, "credits_request_conflict", "request_id уже использован с другим телом")
                return okr({**state["grants"][rid], "created": False}, 200)
            amount = body.get("amount")
            if isinstance(amount, (int, float)) and not isinstance(amount, bool) and amount >= state.get("amount_max", 1e11):
                # follow-up #230: граница GrantIn (amount < 1e11) — 422 валидации FastAPI, detail — массив
                return route.fulfill(status=422, content_type="application/json", body=json.dumps(
                    {"detail": [{"type": "less_than", "loc": ["body", "amount"], "msg": "Input should be less than 100000000000"}]}))
            reason = (body.get("reason") or "").strip()
            if not 3 <= len(reason) <= 500:
                return err(422, "reason_required", "Причина: 3–500 символов")
            if bool(body.get("user_id")) == bool(body.get("team_id")):
                return err(422, "owner_required", "Нужен ровно один получатель: user_id или team_id")
            amount = body.get("amount")
            if isinstance(amount, bool) or not isinstance(amount, (int, float)) or amount <= 0:
                return err(422, "invalid_amount", "amount > 0")
            direction, kind = body.get("direction"), body.get("kind")
            if direction not in ("credit", "debit") or kind not in ("bonus", "adjust") or (kind == "bonus" and direction == "debit"):
                return err(422, "invalid_direction", "debit — только kind = adjust")
            acc = next((a for a in ACCOUNTS.values() if (body.get("user_id") and a["user_id"] == body["user_id"])
                        or (body.get("team_id") and a["team_id"] == body["team_id"])), None)
            if not acc:
                return err(422, "owner_required", "Получатель не найден")
            if direction == "debit" and amount > live_sum(state, acc["id"]):
                return err(409, "credits_insufficient", "Недостаточно кредитов для списания")
            sign = -1 if direction == "debit" else 1
            state["next_id"] += 1
            e = row(state["next_id"], acc["id"], "adjust" if kind == "adjust" else "grant", sign * amount, 0,
                    lot_kind=kind, actor=f"u:{state['me']['user_id']}", note=reason)
            state["entries"].insert(0, e)
            resp = {"entry": copy.deepcopy(e), "created": True, "balance": account_balance(state, acc["id"])}
            if rid:
                state["grants"][rid] = resp
                state["grant_bodies"][rid] = same
            if state.get("drop_response"):
                # запрос выполнен, ответ потерян (обрыв связи) — оператор видит ошибку, request_id не меняется
                state["drop_response"] = False
                return route.abort("connectionreset")
            return okr(resp, 201)
        return err(404, "not_found", "Нет ручки")

    page.route(re.compile(r".*/api/admin/credits/.*"), handler)
