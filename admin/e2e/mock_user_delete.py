"""Мок удаления пользователя (zapusk api/admin_user_delete.py): превью и DELETE /admin/users/{id}.

Сценарии по id: u-1001 — можно удалить (предупреждения), u-1002 — блокер refund_required и активная заявка,
u-1004 — администратор (is_admin). Код 2FA — 123456.
"""
import json
import re
from urllib.parse import urlparse

TOTP_OK = "123456"
EMAILS = {"u-1001": "a.smirnov@rocketlab.ru", "u-1002": "m.petrova@bmstu.ru", "u-1004": "support@zapusk.io"}

COUNTS = {"conversations": 14, "messages": 212, "model_versions": 37, "projects": 3, "files": 18, "objects_in_projects": 9,
          "project_memberships": 1, "ideas": 2, "listings": 1, "purchase_requests": 0, "org_memberships": 0,
          "factory_applications": 0, "notifications": 46, "emails": 5, "credits": {"available": 120.0, "accounts": 1}}
KEPT = {"payments": 4, "refunds": 1, "receipts": 4, "offer_acceptances": 2, "legal_acceptances": 3, "credit_ledger": 58,
        "audit_entries": 2, "retention_years": {"payer_requisites": 5, "receipts": 5, "billing_other": 3, "consent_ip": 3,
                                                "legal": 3, "audit": 3}}
BASIS_WARNINGS = {"rules_violation": "Порядок расчётов при удалении за нарушение правил согласуйте с юристом"}


def preview(uid):
    email = EMAILS[uid]
    blockers, warnings, refund = [], [], {"amount_kopecks": 0, "amount_rub": 0, "items": []}
    if uid == "u-1001":
        warnings = [{"code": "credits_not_refunded", "message": "Бесплатные и начисленные администратором кредиты не возвращаются",
                     "details": {"available": 120.0}},
                    {"code": "subscription_canceled", "message": "Автопродление и подписка СБП будут отключены", "details": {"count": 1}}]
    if uid == "u-1002":
        refund = {"amount_kopecks": 64350, "amount_rub": 643.5, "items": [{"payment_id": "p-1", "amount_kopecks": 64350}]}
        blockers = [{"code": "refund_required", "message": "Нужно вернуть деньги", "details": {
                        "amount_kopecks": 64350, "amount_rub": 643.5, "payments": refund["items"], "url": "/billing/refunds"}},
                    {"code": "active_order", "message": "Есть активные заявки", "details": {"count": 2}}]
    if uid == "u-1004":
        blockers = [{"code": "is_admin", "message": "Администратор", "details": {"roles": ["support"]}}]
    return {"user": {"id": uid, "email": email, "name": None, "handle": "user_" + uid[-4:], "status": "active", "plan": "pro"},
            "counts": COUNTS, "kept": KEPT, "refund": refund, "blockers": blockers, "warnings": warnings,
            "basis_warnings": BASIS_WARNINGS, "can_delete": not blockers, "notice_email": True, "decisions": []}


def install_user_delete(page, state):
    state.setdefault("deletes", [])

    def handler(route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        okr = lambda d, s=200: route.fulfill(status=s, content_type="application/json", body=json.dumps(d, ensure_ascii=False))  # noqa: E731
        err = lambda s, code, msg: route.fulfill(status=s, content_type="application/json",  # noqa: E731
                                                 body=json.dumps({"detail": {"code": code, "message": msg}}, ensure_ascii=False))
        m = re.fullmatch(r"/admin/users/([^/]+)/deletion-preview", path)
        m2 = re.fullmatch(r"/admin/users/([^/]+)", path)
        if not m and not (m2 and req.method == "DELETE"):
            return route.fallback()
        if "superadmin" not in state["me"]["roles"]:
            return err(403, "forbidden", "Нет прав")
        uid = (m or m2).group(1)
        if uid not in EMAILS or uid in state.get("deleted", set()):
            return err(404, "user_not_found", "Пользователь не найден")
        pv = preview(uid)
        if m:
            return okr(pv)
        body = json.loads(req.post_data or "{}")
        state["deletes"].append((uid, body))
        if len((body.get("reason") or "").strip()) < 3:
            return err(422, "reason_required", "Укажите причину")
        if pv["blockers"]:
            return route.fulfill(status=409, content_type="application/json", body=json.dumps(
                {"detail": {"code": "deletion_blocked", "message": "Удаление недоступно", "blockers": pv["blockers"]}}, ensure_ascii=False))
        if (body.get("confirm_email") or "").strip().lower() != pv["user"]["email"]:
            return err(422, "email_mismatch", "E-mail не совпадает")
        if not body.get("totp_code"):
            return err(403, "totp_required", "Введите код")
        if body["totp_code"] != TOTP_OK:
            return err(403, "totp_invalid", "Неверный код подтверждения")
        state.setdefault("deleted", set()).add(uid)
        return okr({"deleted": True, "removed": {"projects": 3, "files": 18, "conversations": 14}, "notified": True})

    page.route(re.compile(r".*/api/admin/users/.*"), handler)
