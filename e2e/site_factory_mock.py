"""Мок «Фабрики» (организации-фабриканты, документы, сотрудники, паспорт) поверх SiteMock: состояние меняется запросами.

Реквизиты вымышленные, контрольные суммы верные. force[(метод, хвост пути)] = (статус, detail) — разовый отказ сервера.
"""
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from site_mock_api import SiteMock, USER, ago

ALL = ["edit", "edit_bank", "upload_files", "delete_files", "accept_rules", "submit", "invite", "manage_members", "edit_capabilities"]
PROC = [("slm", "Селективное лазерное сплавление", "Selective laser melting", "A"), ("dmls", "Прямое лазерное спекание", "Direct metal laser sintering", "A"),
        ("sls", "Печать полимерами", "Polymer printing", "B"), ("cnc", "Фрезерная обработка", "CNC milling", "V"), ("laser_cut", "Лазерная резка", "Laser cutting", "G"),
        ("casting", "Литьё по выплавляемым моделям", "Investment casting", "D"), ("hip", "Горячее изостатическое прессование", "Hot isostatic pressing", "ZH")]
MAT = [("in718", "Инконель 718", "Inconel 718"), ("al12", "Силумин", "AlSi12"), ("pa12", "Полиамид 12", "PA12")]
CATALOG = {
    "processes": [{"code": c, "name": n, "name_en": e, "tech_class": k, "wave": 1, "quote_mode": "manual", "enabled": True} for c, n, e, k in PROC]
    + [{"code": "ded", "name": "Гибридная наплавка", "name_en": "Hybrid deposition", "tech_class": "E", "wave": 2, "quote_mode": "manual", "enabled": False}],
    "materials": [{"code": c, "name": n, "name_en": e, "group": "metal", "standard": None, "russia_only": False, "enabled": True} for c, n, e in MAT],
    "tech_classes": [], "inspection": [], "post_processing": [{"code": "heat", "name": "Термообработка", "name_en": "Heat treatment"}],
    "package_levels": [], "rules": {"version": "2026-12-01", "title": "Правила для фабрикантов"},
}


def _key(s, w):
    return sum(a * int(b) for a, b in zip(w, s))


def inn10(base="999900001"):
    return base + str(_key(base, [2, 4, 10, 3, 5, 9, 4, 6, 8]) % 11 % 10)


def inn12(base="9999000012"):
    a = str(_key(base, [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) % 11 % 10)
    return base + a + str(_key(base + a, [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) % 11 % 10)


def ogrn13(base="199990000001"):
    return base + str(int(base) % 11 % 10)


def account(bik, prefix, corr=False):
    """20 цифр с верным ключом по БИК: подбираем последнюю цифру."""
    head = "0" + bik[4:6] if corr else bik[-3:]
    for d in "0123456789":
        if sum(int(c) * (7, 1, 3)[i % 3] % 10 for i, c in enumerate(head + prefix + d)) % 10 == 0:
            return prefix + d
    raise ValueError(prefix)


INN, INN_IP, OGRN, BIK = inn10(), inn12(), ogrn13(), "049999001"
ACC, CORR = account(BIK, "4070281000000000001"), account(BIK, "3010181000000000000", True)
FIELDS = ["legal_name", "short_name", "country", "region", "city", "inn", "ogrn", "kpp", "legal_address", "actual_address", "website", "contact_email", "contact_phone", "description"]


def make_org(oid="org-1", status="draft", role="owner", full=False, **kw):
    o = {**{f: None for f in FIELDS}, "id": oid, "kind": "manufacturer", "status": status, "status_reason": None, "bank_details": None, "requisites_pending": False,
         "rules": {"accepted_version": None, "accepted_at": None, "current_version": "2026-12-01", "current_accepted": False}, "submitted_at": None, "due_at": None,
         "verified_at": None, "created_at": ago(days=3), "updated_at": ago(days=1), "my_role": role, "available_actions": list(ALL), "files": [], "invites": [],
         "members": [{"user_id": USER["id"], "email": USER["email"], "name": USER["name"], "role": role, "added_at": ago(days=3), "is_me": True}]}
    if full:
        o.update(legal_name="Общество с ограниченной ответственностью «Пример»", short_name="ООО «Пример»", country="RU", region="Тестовая область", city="Примерск", inn=INN, ogrn=OGRN,
                 kpp="999901001", legal_address="Примерск, ул. Тестовая, 1", actual_address="Примерск, ул. Заводская, 2", website="https://example.com",
                 contact_email="info@example.com", contact_phone="+7 000 000-00-00", bank_details={"bank_name": "Банк «Пример»", "bik": BIK, "account": ACC, "corr_account": CORR})
        o["rules"].update(accepted_version="2026-12-01", accepted_at=ago(days=2), current_accepted=True)
        o["files"] = [{"id": "f-0", "kind": "egrul_extract", "name": "vypiska.pdf", "size": 20480, "doc_date": ago(days=2)[:10], "uploaded_at": ago(days=2)}]
    o.update(kw)
    return o


class FactoryMock(SiteMock):
    def __init__(self, stl, orgs=(), caps=None, invites=None):
        super().__init__(stl)
        self.orgs = {o["id"]: o for o in orgs}
        self.caps = {oid: list((caps or {}).get(oid, [])) for oid in self.orgs}
        self.tokens = invites or {}
        self.force = {}
        self.n = 0

    def new_id(self, prefix):
        self.n += 1
        return f"{prefix}-{self.n}"

    def view(self, o):
        miss = [k for k in ("legal_name", "inn", "ogrn", "city", "legal_address", "contact_email", "contact_phone") if not o[k]]
        if o["inn"] and len(o["inn"]) == 10 and not o["kpp"]:
            miss.append("kpp")
        if not o["bank_details"]:
            miss.append("bank_details")
        if not any(f["kind"] == "egrul_extract" for f in o["files"]):
            miss.append("egrul_extract")
        if not any(c["active"] for c in self.caps[o["id"]]):
            miss.append("capability")
        if not o["rules"]["current_accepted"]:
            miss.append("rules")
        return {**o, "missing": miss}

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        if not path.startswith("/factory/"):
            return super().handle(route)
        for (m, tail), (status, detail) in list(self.force.items()):
            if m == req.method and re.search(tail + "$", path):
                del self.force[(m, tail)]
                self.log.append((req.method, path, {}, True))
                return route.fulfill(status=status, content_type="application/json", body=__import__("json").dumps({"detail": detail}, ensure_ascii=False))
        try:
            body = req.post_data_json or {}
        except Exception:
            body = {}
        if path.endswith("/files") and req.method == "POST":
            text = (req.post_data_buffer or b"").decode("utf-8", "replace")
            body = dict(re.findall(r'name="(kind|doc_date)"\r\n\r\n(.*?)\r\n', text))
            body["name"] = re.search(r'filename="([^"]+)"', text).group(1)
        self.log.append((req.method, path, body, True))
        return self.factory(route, req.method, path, body)

    def factory(self, route, method, path, body):
        if path == "/factory/catalog":
            return self.ok(route, CATALOG)
        if path == "/factory/my/orgs":
            return self.ok(route, {"items": [{k: o[k] for k in ("id", "short_name", "legal_name", "status", "my_role")} for o in self.orgs.values()]})
        if path == "/factory/orgs" and method == "POST":
            o = make_org(self.new_id("org-new"), **body)
            self.orgs[o["id"]], self.caps[o["id"]] = o, []
            return self.ok(route, self.view(o), 201)
        if path == "/factory/invites/accept":
            inv = self.tokens[body["token"]]
            return self.ok(route, {"org_id": inv["org"]["id"], "role": inv["role"]})
        m = re.fullmatch(r"/factory/invites/([^/]+)", path)
        if m:
            return self.ok(route, self.tokens[m[1]]) if m[1] in self.tokens else self.err(route, 404, "invite_expired")
        m = re.fullmatch(r"/factory/orgs/([^/]+)(?:/(\w[\w-]*))?(?:/([^/]+))?", path)
        o = self.orgs.get(m[1]) if m else None
        if not o:
            return self.err(route, 404, "org_not_found")
        kind, item = m[2], m[3]
        if kind is None:
            if method == "PATCH":
                o.update(body)
        elif kind == "bank":
            o["bank_details"] = {**body, "masked": False}
            o["requisites_pending"] = o["status"] == "approved"
        elif kind == "accept-rules":
            o["rules"].update(accepted_version=body["rules_version"], accepted_at=ago(hours=1), current_accepted=True)
        elif kind == "submit":
            o.update(status="submitted", submitted_at=ago(hours=0), due_at=(datetime.now(timezone.utc) + timedelta(days=3)).isoformat())
        elif kind == "files" and method == "POST":
            f = {"id": self.new_id("f"), "kind": body["kind"], "name": body["name"], "size": 2048, "doc_date": body.get("doc_date"), "uploaded_at": ago(hours=0)}
            o["files"].append(f)
            return self.ok(route, f, 201)
        elif kind == "files" and method == "GET":
            return route.fulfill(status=200, body=b"%PDF-1.4 test", headers={"Content-Type": "application/pdf"})
        elif kind == "files":
            o["files"] = [f for f in o["files"] if f["id"] != item]
            return self.ok(route, None)
        elif kind == "members":
            if method == "DELETE":
                o["members"] = [x for x in o["members"] if x["user_id"] != item]
            else:
                next(x for x in o["members"] if x["user_id"] == item)["role"] = body["role"]
            return self.ok(route, None)
        elif kind == "invites" and method == "POST":
            inv = {"id": self.new_id("inv"), "email": body["email"], "role": body["role"], "status": "pending", "created_at": ago(hours=0), "expires_at": ago(days=-7)}
            o["invites"].append(inv)
            return self.ok(route, {"invite": inv, "link": "/factory/vendor/invite?token=fi_test"}, 201)
        elif kind == "invites":
            o["invites"] = [x for x in o["invites"] if x["id"] != item]
            return self.ok(route, None)
        elif kind == "capabilities":
            caps = self.caps[o["id"]]
            if method == "GET":
                return self.ok(route, {"items": caps})
            if method == "POST":
                c = {**body, "id": self.new_id("cap"), "tech_class": next(p["tech_class"] for p in CATALOG["processes"] if p["code"] == body["process_code"]), "verified": False, "verified_at": None}
                caps.append(c)
                return self.ok(route, c, 201)
            c = next(x for x in caps if x["id"] == item)
            if method == "DELETE":
                caps.remove(c)
                return self.ok(route, None)
            c.update(body, verified=False)
            return self.ok(route, c)
        return self.ok(route, self.view(o))
