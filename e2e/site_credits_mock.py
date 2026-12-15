"""Мок кредитов для сайта (zapusk docs/contracts/credits_ledger.md, разделы 5–5.4, 6, 7).

    from site_credits_mock import CreditsState, handle_credits, credits_features
    state = CreditsState()                     # учёт вкл., не enforced, личный счёт с бонусом
    ...в handle(route) SiteMock: if handle_credits(self, route, state): return

Ручки: GET /credits/balance, GET /credits/ledger (фильтры from, to, entry, conversation_id, project_id; курсор
before_id → next_before_id; limit ≤ 200; ?format=csv), POST /credits/estimate. Пользователю — только записи
mode = live своего счёта, без resources.llm и calc.rates; участник «Бюро» видит только свои записи (actor_owner).
Раздел профиля — при visible (/credits/balance) и features.credits_visible = CREDITS_LEDGER && CREDITS_ESTIMATE_VISIBLE:
credits_features(ledger, estimate_visible, enforced) → features для /capabilities.
"""
import copy
import csv
import io
import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

NOW = datetime(2026, 12, 15, 9, 0, tzinfo=timezone.utc)
PRICE_LIST = {"version": "tz-9.2.2-draft", "status": "draft"}
PRICES = {"generation.assembly": (3000, 15000), "generation.component": (300, 900)}


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


def credits_features(ledger=True, estimate_visible=True, enforced=False):
    """features для /capabilities (5): credits_visible = CREDITS_LEDGER && CREDITS_ESTIMATE_VISIBLE"""
    return {"credits_ledger": ledger, "credits_estimate_visible": estimate_visible, "credits_enforced": enforced and ledger,
            "credits_visible": ledger and estimate_visible}


def lot(lid, kind, amount, remaining, held=0, expires_days=None):
    return {"id": lid, "kind": kind, "amount": amount, "remaining": remaining, "held": held,
            "expires_at": iso(NOW + timedelta(days=expires_days)) if expires_days is not None else None}


def entry(eid, kind, amount, hours, mode="live", lot_kind=None, job=None, conv=None, actor="u:u-1001", op=None, note=None,
          resources=None, project=None, lot_id=None):
    """Запись журнала 5.1"""
    return {"id": eid, "at": ago(hours=hours), "entry": kind, "amount": float(amount), "mode": mode,
            "lot_id": lot_id or ("lot-b" if lot_kind else None), "lot_kind": lot_kind, "job_id": job, "conversation_id": conv,
            "project_id": project, "operation": op, "actor_owner": actor,
            "price_list_version": PRICE_LIST["version"] if op else None, "resources": resources, "note": note}


def resources(fact, low=3000.0):
    """charge.resources (4.4): сырые замеры; llm и calc.rates сервер пользователю не отдаёт — мок вырезает в ledger()"""
    return {"duration_s": 132.4, "wall_s": 132.4, "queue_s": 8.1, "cpu_s": 121.7, "cpu_basis": "process", "cores": 8,
            "cpu_core_h": 0.034, "gpu_h": 0.0, "llm": {"calls": 3, "in": 1200, "out": 800, "cached": 300, "reasoning": 0,
                                                        "by_model": {"deepseek-chat": {"calls": 3, "in": 1200, "out": 800}}},
            "steps_ms": {"spec": 900, "cad": 98000, "checks": 21000}, "parts": 4, "product_id": "lre_assembly",
            "files_bytes": {"stl": 2_400_000, "step": 5_100_000}, "fem": {"level2": True, "level2_job_id": "job-l2", "fem_l1": None},
            "calc": {"cost": 0.06, "min": low, "rates": {"llm_in_per_1k": 0.65, "llm_out_per_1k": 0.65, "cpu_core_h": 4, "gpu_h": 450}},
            "fact": float(fact)}


def generation(first_id, job, conv, hours, fact, op="generation.assembly", actor="u:u-1001", mode="live"):
    """reserve −max → charge 0 (факт в resources.fact и note) → release +(max − fact); итог по журналу −fact"""
    low, reserve = PRICES[op]
    return [entry(first_id + 2, "release", reserve - fact, hours - 0.04, mode, "bonus", job, conv, actor, op, None),
            entry(first_id + 1, "charge", 0, hours - 0.04, mode, "bonus", job, conv, actor, op, f"fact={fact:.3f}", resources(fact, low)),
            entry(first_id, "reserve", -reserve, hours, mode, "bonus", job, conv, actor, op)]


def default_entries():
    """Новые сверху: две генерации, одна упавшая (полный возврат), начисление бонуса; теневая — пользователю не видна"""
    out = []
    out += generation(40, "job-3", "c-chamber", 2, 3000)
    out += [entry(38, "release", 15000, 5.9, "live", "bonus", "job-2", "c-nozzle", op="generation.assembly", note="задание упало — резерв возвращён"),
            entry(37, "reserve", -15000, 6, "live", "bonus", "job-2", "c-nozzle", op="generation.assembly")]
    out += generation(30, "job-1", "c-chamber", 30, 3000)
    out += generation(20, "job-s", "c-chamber", 31, 3000, mode="shadow")
    out += [entry(12, "grant", 2000, 48, "live", "bonus", note="компенсация за сбой 13.12", lot_id="lot-c"),
            entry(10, "grant", 50000, 72, "live", "bonus", note="бонус за участие в бета-тесте")]
    return out


@dataclass
class CreditsState:
    ledger_enabled: bool = True
    #: CREDITS_ESTIMATE_VISIBLE: вместе с ledger_enabled даёт visible — раздел «Кредиты» в профиле
    estimate_visible: bool = True
    enforced: bool = False
    account: dict = field(default_factory=lambda: {"kind": "user", "team_id": None})
    lots: list = field(default_factory=lambda: [lot("lot-b", "bonus", 50000, 44000, 0, 30), lot("lot-c", "bonus", 2000, 2000, 0, 3)])
    entries: list = field(default_factory=default_entries)
    #: участник «Бюро» (не владелец) — видит только свои записи счёта команды
    team_member: str | None = None
    status: int = 200
    calls: list = field(default_factory=list)

    def balance(self):
        if not self.ledger_enabled:
            return {"ledger_enabled": False, "enforced": False, "visible": False, "account": None, "available": 0, "held": 0,
                    "by_kind": [], "lots": [], "price_list": PRICE_LIST}
        by_kind = {}
        for item in self.lots:
            k = by_kind.setdefault(item["kind"], {"kind": item["kind"], "available": 0, "nearest_expiry": None})
            k["available"] += item["remaining"]
            if item["expires_at"] and (not k["nearest_expiry"] or item["expires_at"] < k["nearest_expiry"]):
                k["nearest_expiry"] = item["expires_at"]
        return {"ledger_enabled": True, "enforced": self.enforced, "visible": self.estimate_visible, "account": self.account,
                "available": sum(x["remaining"] for x in self.lots), "held": sum(x["held"] for x in self.lots),
                "by_kind": list(by_kind.values()), "lots": copy.deepcopy(self.lots), "price_list": PRICE_LIST}

    def ledger(self, q):
        if not self.ledger_enabled:
            return {"ledger_enabled": False, "items": [], "next_before_id": None}
        items = [e for e in self.entries if e["mode"] == "live"]
        if self.team_member:
            items = [e for e in items if e["actor_owner"] == f"u:{self.team_member}"]
        for key in ("entry", "conversation_id", "project_id"):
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
        page = items[:limit]
        out = []
        for e in page:
            e = copy.deepcopy(e)
            if e.get("resources"):
                e["resources"].pop("llm", None)  # токены модели и ставки — только finance/superadmin
                (e["resources"].get("calc") or {}).pop("rates", None)
            out.append(e)
        return {"ledger_enabled": True, "items": out, "next_before_id": page[-1]["id"] if len(items) > limit else None}


CSV_FIELDS = ["id", "at", "entry", "amount", "mode", "lot_kind", "operation", "job_id", "conversation_id", "project_id",
              "actor_owner", "price_list_version", "note"]  # 5.1


def to_csv(items):
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=CSV_FIELDS, extrasaction="ignore")
    w.writeheader()
    for e in items:
        w.writerow(e)
    return buf.getvalue()


def insufficient(required=15000.0, available=1200.0, operation="generation.assembly"):
    """Тело 402 при запуске (5.4, только features.credits_enforced): «Не хватает кредитов», без кнопки покупки"""
    return {"detail": {"code": "credits_insufficient", "message": "Не хватает кредитов", "required": required,
                       "available": available, "operation": operation}}


def handle_credits(mock, route, state: CreditsState) -> bool:
    """Обработать /credits/*; True — ответ отдан. mock — SiteMock (ok/err)."""
    req = route.request
    url = urlparse(req.url)
    path = re.sub(r"^/api", "", url.path)
    if not path.startswith("/credits/"):
        return False
    q = {k: v[0] for k, v in parse_qs(url.query).items()}
    state.calls.append((req.method, path, q))
    if not req.headers.get("authorization"):
        mock.err(route, 401, "auth_required", "Войдите в аккаунт")
        return True
    if state.status != 200:
        mock.err(route, state.status, "credits_unavailable", "Учёт кредитов недоступен")
        return True
    if path == "/credits/balance":
        mock.ok(route, state.balance())
    elif path == "/credits/ledger":
        page = state.ledger(q)
        if q.get("format") == "csv":
            route.fulfill(status=200, body=to_csv(page["items"]),
                          headers={"Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="credits_ledger.csv"'})
        else:
            mock.ok(route, page)
    elif path == "/credits/estimate" and req.method == "POST":
        op = json.loads(req.post_data or "{}").get("operation", "generation.assembly")
        lo, hi = PRICES.get(op, PRICES["generation.assembly"])
        mock.ok(route, {"min": lo, "max": hi, "reserve": hi, "unit": "credit", "price_list": PRICE_LIST})
    else:
        mock.err(route, 404, "not_found", "Нет ручки")
    return True
