"""T179: мок раздела «Платежи» — /admin/billing/* по контракту T179_plan_contract.md, раздел 5.

Платежи СБП, возвраты (заявление → расчёт → подтверждение «четырьмя глазами» → в банке), ручные начисления
(режим «два ключа» — state["two_keys"]), подписки. Флаг billing_enabled — state["enabled"].
"""
import copy
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

NOW = datetime(2026, 12, 6, 9, 30, tzinfo=timezone.utc)
FINANCE = {"user_id": "u-fin", "email": "finance@zapusk.io", "name": "Ирина Финансова", "roles": ["finance"], "is_bootstrap": False}
FINANCE2 = {"user_id": "u-fin2", "email": "buh@zapusk.io", "name": "Павел Счётов", "roles": ["finance"], "is_bootstrap": False}
SUPPORT = {"user_id": "u-sup", "email": "support@zapusk.io", "name": "Ольга Кузнецова", "roles": ["support"], "is_bootstrap": False}
ROLES = {
    "read": {"superadmin", "finance", "support"},
    "refund_request": {"superadmin", "finance", "support"},
    "refund_approve": {"superadmin", "finance"},
    "grant": {"superadmin", "finance"},
    "subscription_cancel": {"superadmin", "finance", "support"},
}


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


def pay(i, email, product, plan, title, rub, status, days_ago, **kw):
    k = rub * 100
    p = {
        "id": f"pay_{i:04d}", "user_id": f"u-{1000 + i % 7}", "user_email": email, "product": product, "plan": plan, "plan_title": title,
        "periods": kw.pop("periods", 1 if product == "plan" else None), "period_days": 30 if product in ("plan", "addon") else None,
        "quantity": kw.pop("quantity", 10 if product == "generation_pack" else None), "addon": None, "cad_id": None,
        "amount_kopecks": k, "amount_rub": rub, "refunded_kopecks": 0, "refunded_rub": 0, "currency": "RUB",
        "provider": "gpb_sbp_stub", "method": "sbp", "provider_payment_id": f"A6{i:03d}0C4D8E21F0{i:02d}" if status != "pending" else None,
        "status": status, "created_at": ago(days=days_ago, minutes=3), "paid_at": ago(days=days_ago) if status in ("succeeded", "refunded", "partially_refunded") else None,
        "expires_at": ago(days=days_ago - 30) if product == "plan" and status == "succeeded" else None,
        "failure_reason": "Банк отклонил операцию: недостаточно средств" if status == "failed" else None,
        "plan_applied": status == "succeeded", "refund_open": False,
        "payer_type": "individual", "payer_inn": None,
        "offer": {"version": "2026-12-01", "accepted_at": ago(days=days_ago, minutes=4), "ip": "85.140.12.7"},
        "autorenew_consent": None, "subscription_id": None, "receipt_status": "done" if status == "succeeded" else None,
    }
    p.update(kw)
    return p


def initial(enabled=True, two_keys=False):
    P = [
        pay(1, "a.smirnov@rocketlab.ru", "plan", "pro", "PRO", 1990, "succeeded", 0, autorenew_consent={"version": "2026-12-01", "accepted_at": ago(days=0, minutes=4), "ip": "85.140.12.7"}, subscription_id="sub_01"),
        pay(2, "m.petrova@bmstu.ru", "plan", "start", "Старт", 690, "pending", 0),
        pay(3, "d.volkov@npo-energomash.ru", "plan", "bureau", "Бюро", 29900, "succeeded", 2, payer_type="legal", payer_inn="7701234567"),
        pay(4, "e.orlova@spbstu.ru", "generation_pack", "pro", "Пакет 10 генераций", 290, "succeeded", 3),
        pay(5, "k.lebedev@cniimash.ru", "plan", "pro_year", "PRO год", 19900, "succeeded", 5, periods=12),
        pay(6, "a.smirnov@rocketlab.ru", "model_download", "free", None, 99, "failed", 6),
        pay(7, "n.sokolova@mai.ru", "plan", "pro", "PRO", 1990, "expired", 7),
        pay(8, "i.morozov@energia.ru", "plan", "pro", "PRO", 1990, "succeeded", 12),
        pay(9, "o.kozlova@kbkha.ru", "addon", "bureau", "Доп. место «Бюро»", 5980, "succeeded", 14, quantity=1),
        pay(10, "v.nikitin@roscosmos.ru", "plan", "start", "Старт", 690, "canceled", 15),
    ]
    for i in range(11, 34):
        P.append(pay(i, f"user{i}@example.ru", "plan", "pro" if i % 3 else "start", "PRO" if i % 3 else "Старт", 1990 if i % 3 else 690, "succeeded", 16 + i))
    p8 = P[7]
    p8.update(refunded_kopecks=99500, refunded_rub=995, status="partially_refunded", plan_applied=False)
    calc5 = calc_for(P[4], used_days=6, used_generations=40)
    R = [
        {"id": "rf_01", "payment_id": "pay_0005", "user_email": "k.lebedev@cniimash.ru", "status": "requested", "dispute": True, "source": "user_request",
         "statement": "Прошу вернуть деньги за годовой тариф: перешли на корпоративную лицензию. С расчётом не согласен — генерации тратил коллега.", "reason": "Заявление с сайта", "requested_by": "k.lebedev@cniimash.ru",
         "requested_at": ago(hours=20), "calc": None, "quote": calc5, "amount_kopecks": None, "amount_rub": None, "approved_by": None, "approved_at": None,
         "rejected_reason": None, "provider_refund_id": None, "revoke_plan": True, "error": None, "receipt": None},
        {"id": "rf_02", "payment_id": "pay_0004", "user_email": "e.orlova@spbstu.ru", "status": "requested", "source": "duplicate",
         "statement": "Оплатила пакет два раза подряд — второй платёж лишний.", "reason": "Обращение №4812, двойное списание", "requested_by": "support@zapusk.io",
         "requested_at": ago(hours=3), "calc": None, "quote": None, "amount_kopecks": None, "amount_rub": None, "approved_by": None, "approved_at": None,
         "rejected_reason": None, "provider_refund_id": None, "revoke_plan": True, "error": None, "receipt": None},
        {"id": "rf_03", "payment_id": "pay_0008", "user_email": "i.morozov@energia.ru", "status": "succeeded", "source": "support",
         "statement": None, "reason": "Обращение №4770: генерации не работали двое суток", "requested_by": "support@zapusk.io",
         "requested_at": ago(days=10), "calc": calc_for(p8, used_days=15, used_generations=12), "quote": None, "amount_kopecks": 99500, "amount_rub": 995,
         "approved_by": "finance@zapusk.io", "approved_at": ago(days=9), "rejected_reason": None, "provider_refund_id": "RF7781200", "revoke_plan": False, "error": None,
         "receipt": {"status": "done", "url": None}},
    ]
    for r in R:
        if r["status"] in ("requested", "calculated", "approved", "processing"):
            next(p for p in P if p["id"] == r["payment_id"])["refund_open"] = True
    G = [
        {"id": "gr_01", "user_id": "u-1002", "user_email": "m.petrova@bmstu.ru", "kind": "plan", "plan": "pro", "periods": 1, "quantity": None,
         "reason": "Компенсация за сбой 03.12, обращение №4790", "actor_email": "igor@zapusk.io", "created_at": ago(days=2), "payment_id": "pay_g001",
         **({"status": "confirmed", "confirmed_by": "finance@zapusk.io", "confirmed_at": ago(days=2)} if two_keys else {})},
    ]
    if two_keys:
        G.insert(0, {"id": "gr_02", "user_id": "u-1006", "user_email": "e.orlova@spbstu.ru", "kind": "generation_pack", "plan": None, "periods": None, "quantity": 30,
                     "reason": "Грант для курсовой МАИ, письмо кафедры №12", "actor_email": "finance@zapusk.io", "created_at": ago(hours=1), "payment_id": None,
                     "status": "pending", "confirmed_by": None, "confirmed_at": None})
    S = [
        {"id": "sub_01", "user_email": "a.smirnov@rocketlab.ru", "plan": "pro", "status": "active", "next_charge_at": iso(NOW + timedelta(days=30)),
         "consent_version": "2026-12-01", "consent_at": ago(minutes=4), "canceled_at": None, "canceled_via": None},
        {"id": "sub_02", "user_email": "user12@example.ru", "plan": "pro", "status": "canceled", "next_charge_at": None,
         "consent_version": "2026-12-01", "consent_at": ago(days=28), "canceled_at": ago(days=4), "canceled_via": "token", "period_end": iso(NOW + timedelta(days=2))},
        {"id": "sub_03", "user_email": "user15@example.ru", "plan": "start", "status": "past_due", "next_charge_at": ago(days=1),
         "consent_version": "2026-12-01", "consent_at": ago(days=31), "canceled_at": None, "canceled_via": None},
    ]
    return {"enabled": enabled, "two_keys": two_keys, "payments": P, "refunds": R, "grants": G, "subs": S, "posts": [], "seq": 100}


def calc_for(p, used_days=0, used_generations=0):
    P = p["amount_kopecks"]
    if p["product"] == "generation_pack":
        retained = min(P, 2900 * used_generations)
        lines = [{"label": f"Израсходовано генераций пакета: {used_generations} × 29 ₽", "amount_kopecks": -retained}]
        return {"paid_kopecks": P, "already_refunded_kopecks": p["refunded_kopecks"], "total_days": None, "used_days": None, "used_generations": used_generations,
                "total_generations": 10, "by_days_kopecks": None, "by_generations_kopecks": retained, "retained_kopecks": retained, "refund_kopecks": P - retained,
                "refund_rub": (P - retained) / 100, "rule": "pack", "rule_text": "Пакет: удерживаем 29 ₽ за каждую израсходованную генерацию",
                "lines": [{"label": "Оплачено", "amount_kopecks": P}, *lines]}
    D = 360 if p["plan"] == "pro_year" else 30
    Q = {"start": 30, "pro": 150, "pro_year": 1800, "bureau": 750}.get(p["plan"], 150)
    by_d = P * used_days // D
    by_g = P * used_generations // Q
    retained = min(P, max(by_d, by_g))
    rule = "days" if by_d >= by_g else "generations"
    refund = P - retained - p["refunded_kopecks"]
    return {"paid_kopecks": P, "already_refunded_kopecks": p["refunded_kopecks"], "total_days": D, "used_days": used_days, "used_generations": used_generations,
            "total_generations": Q, "by_days_kopecks": by_d, "by_generations_kopecks": by_g, "retained_kopecks": retained, "refund_kopecks": max(0, refund),
            "refund_rub": max(0, refund) / 100, "rule": rule,
            "rule_text": "Удерживаем большее из «по дням» и «по генерациям», не больше цены; округляем в пользу пользователя",
            "lines": [{"label": "Оплачено", "amount_kopecks": P},
                      {"label": f"Использовано дней: {used_days} из {D}", "amount_kopecks": -by_d if rule == "days" else 0},
                      {"label": f"Израсходовано генераций: {used_generations} из {Q}", "amount_kopecks": -by_g if rule == "generations" else 0},
                      *([{"label": "Уже возвращено", "amount_kopecks": -p["refunded_kopecks"]}] if p["refunded_kopecks"] else [])]}


def detail(state, p):
    d = copy.deepcopy(p)
    d["refunds"] = [r for r in state["refunds"] if r["payment_id"] == p["id"]]
    ev = [{"at": p["created_at"], "kind": "created", "status": "pending", "actor_email": None, "note": "QR-код СБП выдан"}]
    if p["paid_at"]:
        ev.append({"at": p["paid_at"], "kind": "webhook", "status": "succeeded", "actor_email": None, "note": "Уведомление ГПБ: оплата прошла"})
        ev.append({"at": p["paid_at"], "kind": "receipt", "status": None, "actor_email": None, "note": "Чек прихода (заглушка ОФД)"})
    if p["id"] == "pay_0009":
        ev.append({"at": p["paid_at"], "kind": "amount_mismatch", "status": None, "actor_email": None, "note": "Банк: 5 890 ₽, заказ: 5 980 ₽"})
    if p["id"] == "pay_0010":
        ev.append({"at": ago(days=1), "kind": "late_success_after_final", "status": "succeeded", "actor_email": None, "note": "ГПБ подтвердил оплату после отмены"})
    if p["id"] == "pay_0008":
        ev.append({"at": ago(days=9), "kind": "auto_refund_duplicate", "status": None, "actor_email": None, "note": None})
    if p["status"] in ("failed", "expired", "canceled"):
        ev.append({"at": ago(days=1), "kind": "status", "status": p["status"], "actor_email": None, "note": p.get("failure_reason")})
    for r in d["refunds"]:
        ev.append({"at": r["requested_at"], "kind": "refund", "status": None, "actor_email": r["requested_by"], "note": f"Заявление на возврат: {r['reason'] or ''}"})
    d["events"] = ev
    d["receipts"] = [{"id": f"rc_{p['id']}", "type": "income", "amount_kopecks": p["amount_kopecks"], "status": "done", "provider": "stub", "fiscal_id": "9960440301234567", "created_at": p["paid_at"], "error": None}] if p["paid_at"] else []
    return d


def install_billing(page, state):
    def can(me):
        r = set(me["roles"])
        return {k: bool(r & v) for k, v in ROLES.items()}

    def handler(route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        body = json.loads(req.post_data) if req.post_data else {}
        me = state["me"]
        c = can(me)
        okr = lambda d, s=200: route.fulfill(status=s, content_type="application/json", body=json.dumps(d, ensure_ascii=False))
        err = lambda s, code, msg: route.fulfill(status=s, content_type="application/json", body=json.dumps({"detail": {"code": code, "message": msg}}, ensure_ascii=False))
        if req.method == "POST":
            state["posts"].append((path, body, req.headers.get("idempotency-key")))
        if path == "/admin/billing/plans":
            return err(404, "not_found", "Нет ручки") if state.get("plans_404") else okr({
                "plans": [{"id": "free", "title": "FREE", "price_rub": 0, "period_days": None, "periods": 1, "paid": False},
                          {"id": "start", "title": "Старт", "price_rub": 690, "period_days": 30, "periods": 1, "paid": True},
                          {"id": "pro", "title": "PRO", "price_rub": 1990, "period_days": 30, "periods": 1, "paid": True},
                          {"id": "pro_year", "title": "PRO год", "price_rub": 19900, "period_days": 30, "periods": 12, "paid": True},
                          {"id": "bureau", "title": "Бюро", "price_rub": 29900, "period_days": 30, "periods": 1, "paid": True, "seats": 5}],
                "addons": [{"id": "generation_pack", "title": "Пакет 10 генераций", "generations": 10, "price_rub": 290},
                           {"id": "bureau_seat", "title": "Доп. место «Бюро»", "generations": 150, "price_rub": 5382}]})
        if path == "/admin/billing/status":
            return okr({"enabled": state["enabled"], "provider": "gpb_sbp_stub", "fiscal": "stub", "mailer": "stub", "methods": ["sbp"],
                        "can": {**c, "grant_confirm": c["grant"]}, "grant_two_keys": state["two_keys"]})
        if not state["enabled"]:
            return err(404, "billing_disabled", "Оплата выключена")
        if not c["read"]:
            return err(403, "forbidden", "Нет доступа")
        P, R = state["payments"], state["refunds"]
        if path == "/admin/billing/payments":
            items = P
            for f in ("status", "product", "method"):
                if q.get(f):
                    items = [p for p in items if p[f] == q[f]]
            if q.get("q"):
                s = q["q"].lower()
                items = [p for p in items if s in (p["user_email"] or "").lower() or s in p["id"] or s.upper() in (p["provider_payment_id"] or "")]
            if q.get("since"):
                items = [p for p in items if p["created_at"][:10] >= q["since"]]
            if q.get("until"):
                items = [p for p in items if p["created_at"][:10] <= q["until"]]
            lim, off = int(q.get("limit", 50)), int(q.get("offset", 0))
            tot = {"succeeded_kopecks": sum(p["amount_kopecks"] for p in items if p["status"] in ("succeeded", "partially_refunded", "refunded")),
                   "refunded_kopecks": sum(p["refunded_kopecks"] for p in items), "count_pending": sum(p["status"] == "pending" for p in items)}
            return okr({"items": items[off:off + lim], "total": len(items), "limit": lim, "offset": off, "totals": tot})
        m = re.fullmatch(r"/admin/billing/payments/([^/]+)(/refunds)?", path)
        if m:
            p = next((x for x in P if x["id"] == m.group(1)), None)
            if not p:
                return err(404, "payment_not_found", "Платёж не найден")
            if not m.group(2):
                return okr(detail(state, p))
            if not c["refund_request"]:
                return err(403, "forbidden", "Нет прав")
            if p["refund_open"]:
                return err(409, "refund_open", "Уже есть открытый возврат")
            if p["status"] not in ("succeeded", "partially_refunded"):
                return err(409, "not_refundable", "Нельзя вернуть")
            state["seq"] += 1
            r = {"id": f"rf_{state['seq']}", "payment_id": p["id"], "user_email": p["user_email"], "status": "requested", "source": body["source"],
                 "statement": body.get("statement"), "reason": body["reason"], "requested_by": me["email"], "requested_at": iso(NOW), "calc": None, "quote": None,
                 "amount_kopecks": None, "amount_rub": None, "approved_by": None, "approved_at": None, "rejected_reason": None, "provider_refund_id": None,
                 "revoke_plan": True, "error": None, "receipt": None}
            R.insert(0, r)
            p["refund_open"] = True
            return okr(r, 201)
        if path == "/admin/billing/refunds":
            st = q.get("status", "")
            items = R
            if st == "open":
                items = [r for r in R if r["status"] in ("requested", "calculated", "approved", "processing")]
            elif st:
                items = [r for r in R if r["status"] == st]
            if q.get("q"):
                s = q["q"].lower()
                items = [r for r in items if s in (r["user_email"] or "") or s in r["payment_id"]]
            lim, off = int(q.get("limit", 20)), int(q.get("offset", 0))
            return okr({"items": items[off:off + lim], "total": len(items), "limit": lim, "offset": off})
        m = re.fullmatch(r"/admin/billing/refunds/([^/]+)/(calculate|approve|reject)", path)
        if m:
            r = next(x for x in R if x["id"] == m.group(1))
            p = next(x for x in P if x["id"] == r["payment_id"])
            if not c["refund_approve"]:
                return err(403, "forbidden", "Нет прав")
            op = m.group(2)
            if op == "calculate":
                r["calc"] = calc_for(p, used_days=0, used_generations=4 if p["product"] == "generation_pack" else 10)
                r["status"] = "calculated"
                return okr(r)
            if r["status"] != "calculated":
                return err(409, "bad_status", "Статус изменился")
            if op == "reject":
                r.update(status="rejected", rejected_reason=body["reason"])
                p["refund_open"] = False
                return okr(r)
            if r["requested_by"] == me["email"]:
                return err(409, "same_actor", "Подтверждает другой сотрудник")
            left = p["amount_kopecks"] - p["refunded_kopecks"]
            if body["amount_kopecks"] > left:
                return err(422, "amount_exceeds", "Больше, чем можно вернуть")
            r.update(status="processing", amount_kopecks=body["amount_kopecks"], amount_rub=body["amount_kopecks"] / 100, approved_by=me["email"],
                     approved_at=iso(NOW), revoke_plan=body["revoke_plan"], provider_refund_id="RF-pending")
            return okr(r)
        if path == "/admin/billing/grants":
            if not c["grant"]:
                return err(403, "forbidden", "Нет прав")
            if req.method == "POST":
                state["seq"] += 1
                g = {"id": f"gr_{state['seq']}", "user_id": body["user_id"], "user_email": state.get("emails", {}).get(body["user_id"], body["user_id"]), "kind": body["kind"],
                     "plan": body.get("plan"), "periods": body.get("periods"), "quantity": body.get("quantity"), "reason": body["reason"], "actor_email": me["email"],
                     "created_at": iso(NOW), "payment_id": None if state["two_keys"] else f"pay_g{state['seq']}"}
                if state["two_keys"]:
                    g.update(status="pending", confirmed_by=None, confirmed_at=None)
                state["grants"].insert(0, g)
                return okr(g, 201)
            return okr({"items": state["grants"], "total": len(state["grants"]), "limit": 50, "offset": 0})
        m = re.fullmatch(r"/admin/billing/grants/([^/]+)/confirm", path)
        if m:
            g = next(x for x in state["grants"] if x["id"] == m.group(1))
            if g["actor_email"] == me["email"]:
                return err(409, "same_actor", "Подтверждает другой сотрудник")
            g.update(status="confirmed", confirmed_by=me["email"], confirmed_at=iso(NOW))
            return okr(g)
        if path == "/admin/billing/subscriptions":
            items = [s for s in state["subs"] if (not q.get("status") or s["status"] == q["status"]) and (not q.get("q") or q["q"].lower() in s["user_email"])]
            return okr({"items": items, "total": len(items), "limit": 50, "offset": 0})
        m = re.fullmatch(r"/admin/billing/subscriptions/([^/]+)/cancel", path)
        if m:
            s = next(x for x in state["subs"] if x["id"] == m.group(1))
            s.update(status="canceled", canceled_at=iso(NOW), canceled_via="admin", next_charge_at=None, period_end=iso(NOW + timedelta(days=30)))
            return okr(s)
        return err(404, "not_found", path)

    page.route(re.compile(r".*/api/admin/billing.*"), handler)
