"""Мок API основного сайта для Playwright: объекты, вход, заявки в Моделплейс и уведомления.

    from site_mock_api import SiteMock
    mock = SiteMock(stl_path="/tmp/test_chamber.stl")
    mock.install(page)

Перехватывает запросы на https://zapusk.io/api/** (база API по умолчанию в сборке) и /api/**.
"""
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

NOW = datetime.now(timezone.utc).replace(microsecond=0)


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


USER = {"id": "u-1001", "email": "a.smirnov@rocketlab.ru", "name": "Алексей Смирнов", "created_at": ago(days=41), "last_login_at": ago(hours=2)}

CONVS = [
    ("c-chamber", "Камера сгорания ЖРД 2 кН", 3),
    ("c-nozzle", "Сопло Лаваля 1:8", 1),
    ("c-bracket", "Кронштейн маховика", 4),
    ("c-cube", "Калибровочный куб", 1),
    ("c-copy", "Корпус фильтра", 2),
    ("c-manifold", "Коллектор форсунок", 2),
    ("c-new", "Крыльчатка ТНА", 2),
]

REASONS = {
    "incomplete_card": {"ru": "Карточка заполнена не полностью: добавьте описание назначения и условий работы детали.", "en": "The listing is incomplete: describe the part's purpose and operating conditions.", "zh": "商品信息不完整：请补充零件的用途和工作条件。"},
    "bad_preview": {"ru": "Превью не показывает модель целиком — смените ракурс или версию.", "en": "The preview does not show the whole model — change the view or version.", "zh": "预览未完整显示模型，请更换视角或版本。"},
    "rights_violation": {"ru": "Есть признаки нарушения чужих прав на модель.", "en": "There are signs of infringement of third-party rights.", "zh": "存在侵犯他人权利的迹象。"},
    "geometry_defect": {"ru": "Геометрия содержит дефекты: незамкнутые оболочки или самопересечения.", "en": "The geometry has defects: open shells or self-intersections.", "zh": "几何存在缺陷：壳体未闭合或自相交。"},
}


def rev(lid, n, version, title, lic="personal", price=0, lang="ru", desc="", decision=None, decided=None, submitted=None):
    return {"id": f"{lid}-r{n}", "n": n, "version": version, "geometry_sha256": "ab" * 32, "title": title, "description": desc, "license": lic,
            "price_rub": price, "lang": lang, "submitted_at": submitted or ago(days=2), "decision": decision, "decided_at": decided, "withdrawn_at": None}


def decision(d, codes, comment=None, fc=None, lang="ru", at=None):
    return {"decision": d, "reasons": [{"code": c, "text": REASONS[c][lang]} for c in codes], "comment": comment, "field_comments": fc, "decided_at": at or ago(hours=3)}


def initial_listings():
    return [
        {"id": "lst-1", "conversation_id": "c-chamber", "status": "changes_requested", "priority": False, "submitted_at": ago(days=2), "due_at": ago(days=-1),
         "current": rev("lst-1", 1, 3, "Камера сгорания ЖРД 2 кН", "commercial", 14500, desc="Камера сгорания.", decision="changes", decided=ago(hours=3)),
         "published": None,
         "last_decision": decision("changes", ["incomplete_card", "bad_preview"], "Опишите материал и давление, покажите модель целиком.", {"description": "Добавьте материал, давление и компоненты топлива.", "price": "Для коммерческой лицензии укажите цену с учётом STEP."})},
        {"id": "lst-2", "conversation_id": "c-nozzle", "status": "pending", "priority": False, "submitted_at": ago(hours=5), "due_at": ago(days=-3),
         "current": rev("lst-2", 1, 1, "Сопло Лаваля 1:8, нержавеющая сталь", submitted=ago(hours=5)), "published": None, "last_decision": None},
        {"id": "lst-3", "conversation_id": "c-cube", "status": "published", "priority": False, "submitted_at": ago(days=20), "due_at": None,
         "current": rev("lst-3", 1, 1, "Калибровочный куб 20 мм", decision="publish", decided=ago(days=19)), "published": rev("lst-3", 1, 1, "Калибровочный куб 20 мм", decision="publish", decided=ago(days=19)),
         "last_decision": decision("publish", [], None, None, at=ago(days=19))},
        {"id": "lst-4", "conversation_id": "c-copy", "status": "rejected", "priority": False, "submitted_at": ago(days=6), "due_at": None,
         "current": rev("lst-4", 1, 2, "Корпус фильтра (копия)", "commercial", 900, decision="reject", decided=ago(days=5)), "published": None,
         "last_decision": decision("reject", ["rights_violation"], "Модель совпадает с опубликованной на внешнем ресурсе.", at=ago(days=5))},
        {"id": "lst-5", "conversation_id": "c-manifold", "status": "pending", "priority": False, "submitted_at": ago(hours=20), "due_at": ago(days=-2),
         "current": rev("lst-5", 2, 2, "Коллектор форсунок, усиленный фланец", submitted=ago(hours=20)), "published": rev("lst-5", 1, 1, "Коллектор форсунок", decision="publish", decided=ago(days=30)),
         "last_decision": decision("publish", [], at=ago(days=30))},
    ]


def initial_notifications():
    return [
        {"id": "n-3", "kind": "listing.changes", "title": "Заявка на доработке", "created_at": ago(hours=3), "read_at": None, "link": "/profile#listing-lst-1",
         "body": "Модель «Камера сгорания ЖРД 2 кН» нужно доработать перед публикацией.\nПричина: " + REASONS["incomplete_card"]["ru"] + "\nПричина: " + REASONS["bad_preview"]["ru"] + "\nКомментарий модератора: Опишите материал и давление, покажите модель целиком.",
         "payload": {"kind": "listing.changes", "listing_id": "lst-1", "title": "Камера сгорания ЖРД 2 кН", "decision": "changes", "revision_n": 1, "reason_codes": ["incomplete_card", "bad_preview"], "comment": "Опишите материал и давление, покажите модель целиком."}},
        {"id": "n-2", "kind": "listing.rejected", "title": "Заявка отклонена", "created_at": ago(days=5), "read_at": None, "link": "/profile#listing-lst-4",
         "body": "Модель «Корпус фильтра (копия)» не прошла проверку.\nПричина: " + REASONS["rights_violation"]["ru"] + "\nКомментарий модератора: Модель совпадает с опубликованной на внешнем ресурсе.",
         "payload": {"kind": "listing.rejected", "listing_id": "lst-4", "title": "Корпус фильтра (копия)", "decision": "reject", "revision_n": 1, "reason_codes": ["rights_violation"], "comment": "Модель совпадает с опубликованной на внешнем ресурсе."}},
        {"id": "n-1", "kind": "listing.published", "title": "Модель опубликована", "created_at": ago(days=19), "read_at": ago(days=18), "link": "/profile#listing-lst-3",
         "body": "Модель «Калибровочный куб 20 мм» опубликована в Моделплейсе.", "payload": {"kind": "listing.published", "listing_id": "lst-3", "title": "Калибровочный куб 20 мм", "decision": "publish", "revision_n": 1, "reason_codes": []}},
    ]


NOTICE = {
    "listing.changes": {"ru": ("Заявка на доработке", "Модель «{title}» нужно доработать перед публикацией."),
                        "en": ("Changes requested", "“{title}” needs changes before it can be published."),
                        "zh": ("申请需要修改", "模型“{title}”需要修改后才能发布。")},
    "listing.rejected": {"ru": ("Заявка отклонена", "Модель «{title}» не прошла проверку."),
                         "en": ("Listing rejected", "“{title}” did not pass review."),
                         "zh": ("申请被拒绝", "模型“{title}”未通过审核。")},
    "listing.published": {"ru": ("Модель опубликована", "Модель «{title}» опубликована в Моделплейсе."),
                          "en": ("Model published", "“{title}” is now published in the Modelplace."),
                          "zh": ("模型已发布", "模型“{title}”已在模型市场发布。")},
}
LABELS = {"ru": ("Причина", "Комментарий модератора"), "en": ("Reason", "Moderator's comment"), "zh": ("原因", "审核员备注")}


def localize_notification(n, lang):
    """Как сервер шага 2: title и body собираются из payload на языке запроса; комментарий не переводится."""
    pl = n.get("payload") or {}
    if lang not in NOTICE.get(n["kind"], {}) or "title" not in pl:
        return n
    title, first = NOTICE[n["kind"]][lang]
    lines = [first.format(title=pl["title"])]
    reason, comment = LABELS[lang]
    lines += [f"{reason}: {REASONS[c][lang]}" for c in pl.get("reason_codes", [])]
    if pl.get("comment"):
        lines.append(f"{comment}: {pl['comment']}")
    return {**n, "title": title, "body": "\n".join(lines)}


def localize_listing(li, lang):
    ld = li.get("last_decision")
    if not ld or lang not in ("ru", "en", "zh"):
        return li
    return {**li, "last_decision": {**ld, "reasons": [{"code": r["code"], "text": REASONS.get(r["code"], {}).get(lang, r["text"])} for r in ld["reasons"]]}}


# Тексты уведомлений по идеям — те же, что в моке админки (как в api/ideas.py бэкенда)
import sys as _sys  # noqa: E402
from pathlib import Path as _Path  # noqa: E402

_sys.path.insert(0, str(_Path(__file__).resolve().parent.parent / "admin" / "e2e"))
from mock_ideas import _notice as _idea_notice  # noqa: E402


def idea_notification(nid, idea, reply=None, into=None, at=None, kind="idea_status"):
    payload = {"kind": kind, "idea_id": idea["id"], "number": idea["number"], "status": idea["status"], "title": idea["title"], "reply_present": bool(reply), "reply": reply,
               "stage": idea.get("planned_stage") if idea["status"] == "planned" else None, "link": idea.get("done_link") if idea["status"] == "done" else None,
               "merged_into_number": into, "lang": idea.get("lang", "ru")}
    return {"id": nid, "kind": kind, "title": "", "body": "", "created_at": at or iso(NOW), "read_at": None, "link": "/account/ideas", "payload": payload}


def localize_idea_notification(n, lang):
    pl = n["payload"]
    lang = lang if lang in ("ru", "en", "zh") else pl.get("lang", "ru")
    title, body = _idea_notice(pl, lang)
    return {**n, "title": title, "body": body}


V1 = "eval_dataset_v1.json:16:5d0c1a7e9b21"
V2 = "eval_dataset.json:90:a41f0c83de57"


def knowledge_stats(status="ok", switch_at=None):
    """switch_at — индекс дня, с которого замеры идут на новом наборе (90 вопросов вместо 16)."""
    """Ответ GET /knowledge/stats в формате бэкенда (knowledge-admin-api-shapes.json)."""
    import random
    from datetime import date, timedelta
    rnd = random.Random(5)
    coll = [("general", "Общие сведения", 270483, 108700, 172), ("structural", "Прочность", 173167, 58120, 214),
            ("thermodynamics", "Термодинамика", 147765, 64503, 231), ("hydraulics", "Гидравлика", 86440, 48500, 223),
            ("geometry", "Геометрия", 12152, 6318, 208)]
    total = sum(c[2] for c in coll)
    series, pts = [], total - 9000
    for i in range(90):
        d = date(2026, 12, 1) - timedelta(days=89 - i)
        if i in (40, 62, 81, 84, 88):
            pts += {40: 2100, 62: 1700, 81: 3160, 84: 2210, 88: 1284}[i]
        has_eval = i >= 6 and i not in (70, 71, 72)     # 70–72: обработчик стоял — ни среза, ни замера
        has_snap = i not in (70, 71, 72)
        if i == 86:                                     # срез есть, а ночного замера не было
            has_eval = False
        old = switch_at is not None and i < switch_at
        hit = (0.55 + i * 0.0002 if old else 0.70 + i * 0.0007) if switch_at is None or old else 0.46 + (i - switch_at) * 0.0008
        series.append({"day": d.isoformat(), "points_total": pts if has_snap else None,
                       "hit_at_k": round(hit + rnd.uniform(-0.006, 0.006), 3) if has_eval else None,
                       "mrr": round((0.45 if old else 0.39 if switch_at is not None else 0.52) + i * 0.0005, 3) if has_eval else None,
                       "snapshot": has_snap, "quality_measured": has_eval,
                       "dataset_version": (V1 if old else V2) if has_eval else None,
                       "queries": (16 if old else 90) if has_eval else None})
    series[-1]["points_total"] = total
    return {
        "updated_at": "2026-12-01T09:57:00Z",
        "data_updated_at": "2026-12-01T09:55:00Z",
        "sources_public": 41,
        "points_total": total,
        "latex_chunks": sum(c[3] for c in coll),
        "collections": [{"key": k, "name_ru": n, "points": p, "latex": l, "sources": s} for k, n, p, l, s in coll],
        "sources_total": 284,
        "sources_added_30d": 4,
        "recent_public_sources": [
            {"title": "Теплообмен в каналах охлаждения ЖРД с аддитивной структурой стенки", "year": 2024, "domain": "thermodynamics", "activated_at": "2026-11-29T09:00:00Z"},
            {"title": "NASA SP-125: Design of Liquid Propellant Rocket Engines", "year": 1967, "domain": "general", "activated_at": "2026-11-22T09:00:00Z"},
            {"title": "ГОСТ Р 57558-2017 Аддитивные технологические процессы", "year": 2017, "domain": "general", "activated_at": "2026-11-19T09:00:00Z"},
            {"title": "Гидравлические потери в каналах сложной формы", "year": 2021, "domain": "hydraulics", "activated_at": "2026-10-31T09:00:00Z"},
        ],
        "quality": {"hit_at_k": series[-1]["hit_at_k"], "mrr": series[-1]["mrr"], "top_k": 5, "measured_at": "2026-12-01T00:30:00Z", "queries": 90,
                    "dataset_version": V2, "series": series},
        "status": status,
    }


class SiteMock:
    def __init__(self, stl_path, listings=None, notifications=None, ideas=None):
        self.stl = open(stl_path, "rb").read()
        self.listings = initial_listings() if listings is None else listings
        self.notifications = initial_notifications() if notifications is None else notifications
        self.log = []
        self.unmatched = []
        self.progress_polls = []  # T186: GET …/chat/{request_id}/progress
        self.langs = []  # (path, lang) для GET /listings и /notifications
        self.lang = "ru"
        self.ideas = [] if ideas is None else ideas
        self.ideas_today = 0
        self.idea_posts = []
        # Публичная статистика ядра знаний: None — сервер отвечает 503 (проверка запасного варианта)
        self.knowledge_stats = knowledge_stats()
        # Справочник материалов (T121): реальные ответы GET /materials из e2e/fixtures; False — сервер отвечает 503
        self.materials_ok = True

    def convs(self):
        return [{"id": cid, "user_id": "u:" + USER["id"], "title": t, "current_version": v, "message_count": 6, "created_at": ago(days=10 + i), "updated_at": ago(hours=2 + i * 7)} for i, (cid, t, v) in enumerate(CONVS)]

    def install(self, page):
        page.route(re.compile(r"^https://zapusk\.io/api/.*"), self.handle)

    def ok(self, route, data, status=200):
        if data is None:
            return route.fulfill(status=204, body="")
        return route.fulfill(status=status, content_type="application/json", body=json.dumps(data, ensure_ascii=False))

    def err(self, route, status, code, message=""):
        return route.fulfill(status=status, content_type="application/json", body=json.dumps({"detail": {"code": code, "message": message}}, ensure_ascii=False))

    def handle(self, route):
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
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        self.log.append((req.method, path, body, authed))

        if path == "/auth/login" and req.method == "POST":
            return self.ok(route, {"token": "site-token", "expires_at": ago(days=-30), "user": USER, "claimed_conversations": 0})
        if path == "/users/me":
            return self.ok(route, USER) if authed else self.err(route, 401, "auth_required")
        if path == "/conversations" and req.method == "GET":
            items = self.convs()
            return self.ok(route, {"items": items, "total": len(items)})
        # T175: миниатюры «Моих объектов», публикации и Фабрики — по облегчённой сетке
        if re.fullmatch(r"/conversations/([^/]+)/cad/(\d+)/preview-mesh", path):
            return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
        m = re.fullmatch(r"/conversations/([^/]+)/cad/(\d+)/download", path)
        if m:
            if (q.get("format") or [""])[0] == "stl":
                return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
            return self.ok(route, {})

        if path == "/materials" and req.method == "GET":
            if not self.materials_ok:
                return self.err(route, 503, "materials_unavailable", "Справочник недоступен")
            lang = (q.get("lang") or ["ru"])[0]
            fixture = _Path(__file__).parent / "fixtures" / f"materials.{lang}.json"
            return self.ok(route, json.loads(fixture.read_text(encoding="utf-8")))

        if path == "/knowledge/stats":
            if self.knowledge_stats is None:
                return self.err(route, 503, "knowledge_unavailable", "Сервис ядра знаний недоступен")
            return self.ok(route, self.knowledge_stats)

        if path.startswith("/ideas"):
            if not authed:
                return self.err(route, 401, "auth_required", "Требуется вход")
            return self.ideas_api(route, req, path, q)

        if path.startswith("/listings") or path.startswith("/notifications"):
            if not authed:
                return self.err(route, 401, "auth_required", "Требуется вход")
            if req.method == "GET" and path in ("/listings", "/notifications"):
                self.lang = (q.get("lang") or [None])[0]
                self.langs.append((path, self.lang))
            return self.listings_api(route, req.method, path, body)

        # T186: этап ответа ИИ — как сервер при промахе воркера: «working», подпись прежняя («Генерируем ответ...»)
        if re.fullmatch(r"/conversations/[^/]+/chat/[^/]+/progress", path) and req.method == "GET":
            self.progress_polls.append(path)
            return self.ok(route, {"stage": "working", "elapsed_s": None, "stages": [], "known": False})

        self.unmatched.append((req.method, path))
        return self.err(route, 404, "not_found")

    def listings_api(self, route, method, path, body):
        if path == "/listings" and method == "GET":
            return self.ok(route, [localize_listing(li, self.lang) for li in self.listings])
        if path == "/listings" and method == "POST":
            if any(l["conversation_id"] == body.get("conversation_id") and l["status"] != "withdrawn" for l in self.listings):
                return self.err(route, 409, "listing_exists")
            title = (body.get("title") or "").strip()
            if not 3 <= len(title) <= 120:
                return self.err(route, 422, "invalid_title")
            lid = f"lst-{len(self.listings) + 10}"
            r = rev(lid, 1, body["version"], title, body["license"], body["price_rub"], body["lang"], body.get("description", ""), submitted=iso(NOW))
            l = {"id": lid, "conversation_id": body["conversation_id"], "status": "pending", "priority": False, "submitted_at": iso(NOW), "due_at": ago(days=-3), "current": r, "published": None, "last_decision": None}
            self.listings.append(l)
            return self.ok(route, l, 201)
        m = re.fullmatch(r"/listings/([^/]+)(/withdraw)?", path)
        if m:
            l = next((x for x in self.listings if x["id"] == m.group(1)), None)
            if not l:
                return self.err(route, 404, "listing_not_found")
            if m.group(2):
                if l["status"] not in ("pending", "changes_requested"):
                    return self.err(route, 409, "invalid_status")
                if l["published"]:
                    l["status"] = "published"
                    l["current"] = l["published"]
                else:
                    l["status"] = "withdrawn"
                return self.ok(route, l)
            if method == "PUT":
                if l["status"] not in ("changes_requested", "rejected", "published"):
                    return self.err(route, 409, "invalid_status")
                n = l["current"]["n"] + 1
                l["current"] = rev(l["id"], n, body.get("version") or l["current"]["version"], body["title"], body["license"], body["price_rub"], body["lang"], body.get("description", ""), submitted=iso(NOW))
                l["status"] = "pending"
                l["submitted_at"] = iso(NOW)
                l["due_at"] = ago(days=-3)
                return self.ok(route, l)
            return self.ok(route, l)
        if path == "/notifications":
            return self.ok(route, {"items": [localize_idea_notification(n, self.lang) if n["kind"] in ("idea_status", "idea_reply") else localize_notification(n, self.lang) for n in self.notifications], "unread": sum(1 for n in self.notifications if not n["read_at"])})
        if path == "/notifications/read-all":
            for n in self.notifications:
                n["read_at"] = n["read_at"] or iso(NOW)
            return self.ok(route, None)
        m = re.fullmatch(r"/notifications/([^/]+)/read", path)
        if m:
            for n in self.notifications:
                if n["id"] == m.group(1):
                    n["read_at"] = n["read_at"] or iso(NOW)
            return self.ok(route, None)
        return self.err(route, 404, "not_found")

    def ideas_api(self, route, req, path, q):
        if path == "/ideas" and req.method == "GET":
            items = sorted(self.ideas, key=lambda i: i["created_at"], reverse=True)
            return self.ok(route, {"items": items, "total": len(items)})
        if path == "/ideas" and req.method == "POST":
            raw = req.post_data_buffer or b""
            text = raw.decode("utf-8", "replace")
            fields = dict(re.findall(r'name="([a-z_]+)"\r\n\r\n(.*?)\r\n--', text, re.S))
            self.idea_posts.append(fields)
            if self.ideas_today >= 10:
                return self.err(route, 429, "ideas_daily_limit", "Не больше 10 идей в сутки")
            self.ideas_today += 1
            n = max([i["number"] for i in self.ideas] + [40]) + 1
            idea = {"id": f"idea-{n}", "number": n, "title": fields.get("title", ""), "description": fields.get("description", ""), "section": fields.get("section", "home"),
                    "type": fields.get("type", "other"), "status": "submitted", "reply": None, "reply_at": None, "planned_stage": None, "done_link": None, "merged_into_number": None,
                    "contact_allowed": fields.get("contact_allowed") == "true", "has_attachment": "attachment" in fields, "lang": fields.get("lang", "ru"),
                    "submitted_by_agent": False, "created_at": iso(NOW + timedelta(seconds=n)), "updated_at": iso(NOW + timedelta(seconds=n))}
            self.ideas.append(idea)
            return self.ok(route, idea, 201)
        m = re.fullmatch(r"/ideas/([^/]+)", path)
        if m:
            idea = next((i for i in self.ideas if i["id"] == m.group(1)), None)
            return self.ok(route, idea) if idea else self.err(route, 404, "idea_not_found")
        return self.err(route, 404, "not_found")

    def set_idea_status(self, idea_id, status, reply=None, stage=None, link=None, into=None):
        """Как админка: меняем статус и кладём уведомление idea_status."""
        idea = next(i for i in self.ideas if i["id"] == idea_id)
        idea["status"] = status
        if reply:
            idea["reply"] = reply
            idea["reply_at"] = iso(datetime.now(timezone.utc))
        if stage:
            idea["planned_stage"] = stage
        if link:
            idea["done_link"] = link
        if into:
            idea["merged_into_number"] = into
        self.notifications.insert(0, idea_notification(f"n-idea-{idea['number']}-{status}", idea, reply, into))
        return idea

    def reply_idea(self, idea_id, text):
        """Ответ без смены статуса: уведомление idea_reply."""
        idea = next(i for i in self.ideas if i["id"] == idea_id)
        idea["reply"] = text
        idea["reply_at"] = iso(datetime.now(timezone.utc))
        self.notifications.insert(0, idea_notification(f"n-idea-{idea['number']}-reply-{len(self.notifications)}", idea, text, kind="idea_reply"))
        return idea
