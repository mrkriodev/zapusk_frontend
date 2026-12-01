"""Мок модерации Моделплейса (контракт moderation-api-contract.md, ТЗ 6.68 §12.10.1).

Состояние живёт в модуле: очередь, карточки, справочник причин. reset() возвращает исходные данные.
"""
import copy
import hashlib
import re
from datetime import datetime, timedelta, timezone

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))

REASONS0 = [
    {"code": "incomplete_card", "kind": "changes", "text_ru": "Карточка заполнена не полностью: добавьте описание назначения и условий работы детали.", "text_en": "The listing is incomplete: describe the part's purpose and operating conditions.", "text_zh": "商品信息不完整：请补充零件的用途和工作条件。", "rule_ref": "12.10.1 п. 2", "active": True, "sort": 10},
    {"code": "bad_title", "kind": "changes", "text_ru": "Название не отражает содержимое модели.", "text_en": "The title does not describe the model.", "text_zh": "标题与模型内容不符。", "rule_ref": "12.10.1 п. 2", "active": True, "sort": 20},
    {"code": "bad_preview", "kind": "changes", "text_ru": "Превью не показывает модель целиком — смените ракурс или версию.", "text_en": "The preview does not show the whole model — change the view or version.", "text_zh": "预览未完整显示模型，请更换视角或版本。", "rule_ref": "12.10.1 п. 3", "active": True, "sort": 30},
    {"code": "price_unclear", "kind": "changes", "text_ru": "Цена не соответствует выбранной лицензии.", "text_en": "The price does not match the selected license.", "text_zh": "价格与所选许可不符。", "rule_ref": "12.10.1 п. 4", "active": True, "sort": 40},
    {"code": "geometry_defect", "kind": "both", "text_ru": "Геометрия содержит дефекты: незамкнутые оболочки или самопересечения.", "text_en": "The geometry has defects: open shells or self-intersections.", "text_zh": "几何存在缺陷：壳体未闭合或自相交。", "rule_ref": "12.10.1 п. 5", "active": True, "sort": 50},
    {"code": "duplicate", "kind": "reject", "text_ru": "Такая модель уже опубликована в Моделплейсе.", "text_en": "This model is already published in the Modelplace.", "text_zh": "该模型已在模型市场发布。", "rule_ref": "12.10.1 п. 6", "active": True, "sort": 60},
    {"code": "rights_violation", "kind": "reject", "text_ru": "Есть признаки нарушения чужих прав на модель.", "text_en": "There are signs of infringement of third-party rights.", "text_zh": "存在侵犯他人权利的迹象。", "rule_ref": "12.10.1 п. 7", "active": True, "sort": 70},
    {"code": "prohibited_item", "kind": "reject", "text_ru": "Изделие запрещено к размещению правилами платформы.", "text_en": "This item is prohibited by the platform rules.", "text_zh": "平台规则禁止发布该物品。", "rule_ref": "12.10.1 п. 8", "active": True, "sort": 80},
    {"code": "export_check", "kind": "both", "text_ru": "Требуется проверка экспортного контроля.", "text_en": "An export control review is required.", "text_zh": "需要进行出口管制审查。", "rule_ref": "12.10.1 п. 9", "active": True, "sort": 90},
    {"code": "spam", "kind": "reject", "text_ru": "Заявка не содержит модели или повторяется массово.", "text_en": "The submission has no model or is mass-duplicated.", "text_zh": "提交内容不含模型或大量重复。", "rule_ref": "12.10.1 п. 10", "active": True, "sort": 100},
    {"code": "old_wording", "kind": "changes", "text_ru": "Устаревшая формулировка (не используется).", "text_en": "Outdated wording (unused).", "text_zh": "过时的措辞（未使用）。", "rule_ref": None, "active": False, "sort": 200},
]

AUTHORS = {
    "a": {"user_id": "u-1001", "email": "a.smirnov@rocketlab.ru", "name": "Алексей Смирнов"},
    "m": {"user_id": "u-1002", "email": "m.petrova@bmstu.ru", "name": "Мария Петрова"},
    "d": {"user_id": "u-1005", "email": "d.volkov@npo-energomash.ru", "name": "Дмитрий Волков"},
    "i": {"user_id": "u-1007", "email": "ivan.k@3dprint-lab.ru", "name": "Иван Козлов"},
}
MOD = {"user_id": "u-3001", "email": "moderator@zapusk.io", "name": "Павел Никитин"}

DESC = (
    "Камера сгорания ЖРД тягой 2 кН для аддитивного производства (SLM, Inconel 718). "
    "Регенеративное охлаждение: 48 спиральных каналов 1,2×1,6 мм. Давление в камере 4 МПа, "
    "компоненты — кислород и керосин. В комплект входит STEP и STL, рекомендованная ориентация печати — соплом вверх."
)


def rev(lid, n, version, title, desc, lic, price, lang, submitted, decision=None, codes=None, comment=None, fc=None, decided=None, by=None):
    return {
        "id": f"{lid}-r{n}", "n": n, "version": version, "geometry_sha256": hashlib.sha256(f"{lid}/{version}".encode()).hexdigest(),
        "title": title, "description": desc, "license": lic, "price_rub": price, "lang": lang,
        "params": {"engine": "lre", "thrust_kn": 2, "material": "Inconel 718"},
        "submitted_at": submitted, "decision": decision, "reason_codes": codes or [], "comment": comment,
        "field_comments": fc, "decided_by_email": by, "decided_at": decided,
    }


def build():
    L = []

    def add(lid, conv, author, status, submitted_h, revs, assignee=None, export_review=False, published=None, export_class=None, title=None):
        sub = NOW - timedelta(hours=submitted_h)
        due = sub + timedelta(days=3 if submitted_h < 100 else 1)
        if submitted_h >= 100:
            due = NOW - timedelta(hours=submitted_h - 96)
        L.append({
            "id": lid, "conversation_id": conv, "conversation_title": title or revs[-1]["title"], "status": status, "priority": False,
            "submitted_at": iso(sub), "due_at": iso(due), "assignee": assignee, "assigned_at": iso(NOW - timedelta(minutes=40)) if assignee else None,
            "export_review": export_review, "export_class": export_class, "author": AUTHORS[author],
            "revisions": revs, "published_rev": published,
        })

    add("lst-1042", "c-7f3a9e21-chamber", "a", "pending", 30, [
        rev("lst-1042", 1, 2, "Камера сгорания 2 кН", "Камера сгорания.", "personal", 0, "ru", ago(days=6), "changes", ["incomplete_card", "bad_preview"], "Добавьте условия работы и покажите модель целиком.", {"description": "Опишите материал, давление и компоненты топлива.", "preview": "Сейчас видно только сопло."}, ago(days=5), MOD["email"]),
        rev("lst-1042", 2, 3, "Камера сгорания ЖРД 2 кН с регенеративным охлаждением", DESC, "commercial", 14500, "ru", ago(hours=30)),
    ])
    add("lst-1043", "c-12ab-nozzle", "m", "pending", 104, [
        rev("lst-1043", 1, 1, "Сопло Лаваля 1:8, нержавеющая сталь", "Сопло для стенда, степень расширения 8, под печать из 12Х18Н10Т.", "personal", 0, "ru", ago(hours=104)),
    ], title="Сопло стенда")
    add("lst-1044", "c-55de-bracket", "d", "pending", 5, [
        rev("lst-1044", 1, 4, "Bracket for satellite reaction wheel", "Topology-optimized bracket, AlSi10Mg, 3 mounting points, max load 180 N.", "commercial", 3200, "en", ago(hours=5)),
    ], assignee=MOD)
    add("lst-1045", "c-88aa-turbopump", "a", "pending", 2, [
        rev("lst-1045", 1, 2, "Крыльчатка ТНА, D = 46 мм", "Шнекоцентробежное колесо турбонасосного агрегата, 32 000 об/мин.", "exclusive", 120000, "ru", ago(hours=2)),
    ], export_review=True)
    add("lst-1046", "c-91ff-manifold", "i", "pending", 20, [
        rev("lst-1046", 1, 1, "Коллектор форсунок, 12 каналов", "Коллектор для смесительной головки.", "personal", 0, "ru", ago(days=40), "publish", [], None, None, ago(days=39), MOD["email"]),
        rev("lst-1046", 2, 2, "Коллектор форсунок, 12 каналов, усиленный фланец", "Коллектор для смесительной головки. Фланец утолщён до 6 мм, добавлены рёбра.", "personal", 0, "ru", ago(hours=20)),
    ], published=0)
    add("lst-1047", "c-a3c1-chamber-copy", "m", "pending", 3, [
        rev("lst-1047", 1, 3, "Камера сгорания 2 кН, регенеративное охлаждение", "Камера сгорания для стендовых испытаний. Тяга 2 кН, Inconel 718.", "commercial", 9900, "ru", ago(hours=3)),
    ], export_review=True)
    L[-1]["revisions"][-1]["geometry_sha256"] = L[0]["revisions"][-1]["geometry_sha256"]
    add("lst-1030", "c-0101-cube", "i", "published", 900, [
        rev("lst-1030", 1, 1, "Калибровочный куб 20 мм", "Тестовая модель для настройки принтера.", "personal", 0, "ru", ago(days=40), "publish", [], None, None, ago(days=39), MOD["email"]),
    ], published=0)
    add("lst-1031", "c-0202-copy", "i", "rejected", 900, [
        rev("lst-1031", 1, 1, "Корпус фильтра (копия)", "Скачано из открытого каталога.", "commercial", 900, "ru", ago(days=20), "reject", ["rights_violation"], "Модель совпадает с опубликованной на внешнем ресурсе.", None, ago(days=19), MOD["email"]),
    ])
    return L


CHECK_ORDER = ["completeness", "prohibited_text", "medical", "trademark", "export_hint", "duplicate_exact", "duplicate_shape", "author_rights"]
CLEAN_MSG = {
    "completeness": "Карточка заполнена: название, описание, материал, STL.",
    "prohibited_text": "Запрещённых формулировок не найдено.",
    "military": "Признаков военного назначения не найдено.",
    "medical": "Медицинских терминов не найдено.",
    "trademark": "Товарных знаков не найдено.",
    "export_hint": "Признаков экспортного контроля не найдено.",
    "duplicate_exact": "Точных копий геометрии не найдено.",
    "duplicate_shape": "Похожих по форме моделей не найдено.",
    "author_rights": "Ограничение FREE (решение 41) не включено.",
}

# Переопределения проверок по заявкам; None — автопроверка не проводилась
AUTOCHECK0 = {
    "lst-1042": {"duplicate_shape": ("doubt", "Форма совпадает с заявкой другого автора в пределах 2 %.", {"listing_ids": ["lst-1047"], "tolerance": "2 %"})},
    "lst-1043": None,
    "lst-1044": {"trademark": ("doubt", "Найден товарный знак в описании.", {"hits": [{"dictionary": "trademark", "term": "alsi10mg", "lang": "en", "field": "title"}]})},
    "lst-1045": {"export_hint": ("doubt", "Термины словаря ЖРД: возможен экспортный контроль.", {"hits": [{"dictionary": "export_lrd", "term": "турбонасосный агрегат", "lang": "ru", "field": "description"}], "params": ["rpm"], "export_class_hint": "controlled"})},
    "lst-1046": {"completeness": ("doubt", "В карточке не указан материал.", {"missing": ["material"]})},
    "lst-1047": {
        "export_hint": ("doubt", "Термины словаря ЖРД и параметр тяги: заявка передана на экспортный контроль.", {"hits": [{"dictionary": "export_lrd", "term": "камера сгорания", "lang": "ru", "field": "title"}, {"dictionary": "export_lrd", "term": "тяга", "lang": "ru", "field": "description"}], "params": ["thrust_n"], "export_class_hint": "lrd"}),
        "duplicate_exact": ("stop", "Такая же геометрия уже подана другим автором.", {"listing_ids": ["lst-1042"]}),
        "duplicate_shape": ("doubt", "Форма совпадает с другой заявкой в пределах 2 %.", {"listing_ids": ["lst-1042"], "tolerance": "2 %"}),
    },
}
SIMILAR0 = {"lst-1047": [("lst-1042", "exact", 0)], "lst-1042": [("lst-1047", "shape", 0.4)]}
WORKDAYS = {"lst-1042": 2, "lst-1043": None, "lst-1044": 3, "lst-1045": 3, "lst-1046": 2, "lst-1047": 3}

LEVEL_RANK = {"clean": 0, "doubt": 1, "stop": 2}


def make_checks(lid):
    ov = AUTOCHECK0.get(lid, None)
    if ov is None:
        return None
    out = []
    for c in CHECK_ORDER:
        lvl, msg, det = ov.get(c, ("clean", CLEAN_MSG[c], None))
        out.append({"code": c, "level": lvl, "message": msg, "details": det, "created_at": ago(hours=1)})
    return out


TERMS0 = []


def _terms():
    data = {
        "prohibited": [("ru", "наркотическое средство"), ("ru", "взрывное устройство"), ("en", "explosive device"), ("zh", "爆炸装置")],
        "military": [("ru", "боевая часть"), ("ru", "боеприпас"), ("ru", "глушитель"), ("en", "warhead"), ("en", "suppressor"), ("zh", "弹头")],
        "medical": [("ru", "имплант"), ("ru", "эндопротез"), ("en", "implant"), ("en", "prosthesis")],
        "trademark": [("ru", "роскосмос"), ("en", "spacex"), ("en", "nasa"), ("en", "airbus")],
        "export_lrd": [("ru", "ЖРД"), ("ru", "ракетный двигатель"), ("ru", "камера сгорания"), ("ru", "сопло"), ("ru", "турбонасосный агрегат"), ("ru", "тяга"), ("en", "nozzle"), ("en", "thrust"), ("en", "combustion chamber"), ("zh", "火箭发动机"), ("zh", "燃烧室")],
    }
    out, n = [], 1
    for d, items in data.items():
        for lang, t in items:
            out.append({"id": n, "dictionary": d, "term": t.lower(), "lang": lang, "active": True, "created_by": "миграция 0012" if n % 3 else MOD["email"], "created_at": ago(days=10 - n % 5)})
            n += 1
    out.append({"id": n, "dictionary": "trademark", "term": "boeing", "lang": "en", "active": False, "created_by": {"user_id": "u-0001", "email": "igor@zapusk.io", "name": "Игорь Лоскутов"}, "created_at": ago(days=2)})
    return out


def _init():
    for l in STATE["listings"]:
        l["checks"] = make_checks(l["id"])
        l["similar_ids"] = list(SIMILAR0.get(l["id"], []))
        l["due_workdays_left"] = WORKDAYS.get(l["id"])


STATE = {"listings": build(), "reasons": copy.deepcopy(REASONS0), "audit": [], "terms": _terms()}
_init()


def reset():
    STATE["listings"] = build()
    STATE["reasons"] = copy.deepcopy(REASONS0)
    STATE["audit"] = []
    STATE["terms"] = _terms()
    _init()


def level(l):
    if not l.get("checks"):
        return None
    return max((c["level"] for c in l["checks"]), key=LEVEL_RANK.get)


def similar(l):
    out = []
    for sid, match, diff in l.get("similar_ids", []):
        x = next(y for y in STATE["listings"] if y["id"] == sid)
        cur = x["revisions"][-1]
        out.append({"listing_id": sid, "title": cur["title"], "author": x["author"], "status": x["status"], "version": cur["version"], "conversation_id": x["conversation_id"],
                    "revision_id": cur["id"], "preview_url": f"/v1/admin/conversations/{x['conversation_id']}/versions/{cur['version']}/stl?purpose=preview", "match": match, "max_diff_pct": diff})
    return out


def reason_refs(codes, lang="ru"):
    out = []
    for c in codes:
        r = next((x for x in STATE["reasons"] if x["code"] == c), None)
        out.append({"code": c, "text": r[f"text_{lang}"] if r else c})
    return out


def overdue(l):
    return l["status"] == "pending" and l["due_at"] < iso(NOW)


def queue_item(l):
    cur = l["revisions"][-1]
    return {
        "id": l["id"], "title": cur["title"], "author": l["author"], "conversation_id": l["conversation_id"], "conversation_title": l["conversation_title"],
        "version": cur["version"], "status": l["status"], "priority": l["priority"], "submitted_at": l["submitted_at"], "due_at": l["due_at"],
        "overdue": overdue(l), "assignee": l["assignee"], "revision_n": cur["n"], "export_review": l["export_review"], "export_class": l["export_class"], "is_update": l["published_rev"] is not None and l["status"] == "pending",
        "autocheck_level": level(l), "autocheck_codes": [c["code"] for c in (l.get("checks") or []) if c["level"] != "clean"],
        "due_workdays_left": l.get("due_workdays_left") if l["status"] == "pending" else None,
    }


def last_decision(l):
    r = next((r for r in reversed(l["revisions"]) if r["decision"]), None)
    if not r:
        return None
    return {"decision": r["decision"], "reasons": reason_refs(r["reason_codes"], r["lang"]), "comment": r["comment"], "field_comments": r["field_comments"], "decided_at": r["decided_at"]}


def can_decide(l, me):
    roles = set(me["roles"])
    if "superadmin" in roles:
        return True
    return "export_control" in roles if l["export_review"] else "moderator" in roles


def detail(l, me):
    revs = l["revisions"]
    cur = revs[-1]
    pub = revs[l["published_rev"]] if l["published_rev"] is not None else None
    if l["status"] == "published":
        cur = pub
    diff = {"has_published": pub is not None, "geometry_changed": False, "fields": []}
    if pub and pub is not cur:
        for k in ("title", "description", "license", "price_rub", "lang", "version", "geometry_sha256"):
            if pub[k] != cur[k]:
                diff["fields"].append({"field": k, "published": pub[k], "current": cur[k]})
        diff["geometry_changed"] = pub["geometry_sha256"] != cur["geometry_sha256"]
    history = [
        {"id": x["id"], "conversation_id": x["conversation_id"], "title": x["revisions"][-1]["title"], "status": x["status"], "submitted_at": x["submitted_at"], "last_decision": last_decision(x)}
        for x in STATE["listings"] if x["author"]["user_id"] == l["author"]["user_id"] and x["id"] != l["id"]
    ]
    return {
        "id": l["id"], "conversation_id": l["conversation_id"], "status": l["status"], "priority": l["priority"],
        "submitted_at": l["submitted_at"], "due_at": l["due_at"], "overdue": overdue(l), "assignee": l["assignee"], "assigned_at": l["assigned_at"],
        "export_review": l["export_review"], "export_class": l["export_class"], "author": l["author"], "current": cur, "published": pub,
        "revisions": list(reversed(revs)), "diff": diff, "last_decision": last_decision(l), "author_history": history,
        "preview_url": f"/v1/admin/conversations/{l['conversation_id']}/versions/{cur['version']}/stl?purpose=preview",
        "can_decide": can_decide(l, me) and l["status"] == "pending",
        "autocheck_level": level(l), "checks": l.get("checks") or [], "similar": similar(l),
        "due_workdays_left": l.get("due_workdays_left") if l["status"] == "pending" else None,
        "can_recheck": bool(set(me["roles"]) & {"superadmin", "moderator"}),
    }


TITLES = {
    "ru": {"publish": "Модель опубликована", "changes": "Заявка на доработке", "reject": "Заявка отклонена"},
    "en": {"publish": "Model published", "changes": "Changes requested", "reject": "Submission rejected"},
    "zh": {"publish": "模型已发布", "changes": "需要修改", "reject": "申请被拒绝"},
}
PHRASE = {
    "ru": {"publish": "Модель «{t}» опубликована в Моделплейсе.", "changes": "Модель «{t}» нужно доработать перед публикацией.", "reject": "Модель «{t}» не прошла проверку."},
    "en": {"publish": "“{t}” is now published in the Modelplace.", "changes": "“{t}” needs changes before it can be published.", "reject": "“{t}” did not pass moderation."},
    "zh": {"publish": "“{t}”已在模型市场发布。", "changes": "“{t}”需要修改后才能发布。", "reject": "“{t}”未通过审核。"},
}
LBL = {"ru": ("Причина", "Комментарий модератора"), "en": ("Reason", "Moderator's comment"), "zh": ("原因", "审核员备注")}


def notice(l, decision, codes, comment):
    cur = l["revisions"][-1]
    lang = cur["lang"]
    lines = [PHRASE[lang][decision].replace("{t}", cur["title"])]
    for r in reason_refs(codes, lang):
        lines.append(f"{LBL[lang][0]}: {r['text']}")
    if comment:
        lines.append(f"{LBL[lang][1]}: {comment}")
    kind = {"publish": "listing.published", "changes": "listing.changes", "reject": "listing.rejected"}[decision]
    return {"kind": kind, "lang": lang, "title": TITLES[lang][decision], "body": "\n".join(lines), "link": f"/profile#listing-{l['id']}"}


def counts(me):
    pend = [l for l in STATE["listings"] if l["status"] == "pending"]
    return {"pending": len(pend), "overdue": sum(1 for l in pend if overdue(l)), "mine": sum(1 for l in pend if l["assignee"] and l["assignee"]["user_id"] == me["user_id"]), "stop": sum(1 for l in pend if level(l) == "stop")}


def stats_extra(me):
    c = counts(me)
    return {"moderation_pending": c["pending"], "moderation_overdue": c["overdue"], "moderation_stop": c["stop"]}


MOD_ROLES = {"superadmin", "moderator", "export_control", "support"}


def handle(path, method, q, body, me, ok, err):
    """Возвращает результат ok/err или None, если путь не про модерацию."""
    if not path.startswith("/admin/moderation"):
        return None
    roles = set(me["roles"])
    if not roles & MOD_ROLES:
        return err(403, "forbidden", "Недостаточно прав")
    full = bool(roles & {"superadmin", "moderator"})
    person = {"user_id": me["user_id"], "email": me["email"], "name": me.get("name")}

    if path == "/admin/moderation/reasons":
        if method == "GET":
            return ok({"items": STATE["reasons"]})
        if "superadmin" not in roles:
            return err(403, "forbidden", "Недостаточно прав")
        if not body.get("reason"):
            return err(422, "reason_required", "Укажите основание изменения")
        if any(r["code"] == body.get("code") for r in STATE["reasons"]):
            return err(409, "reason_exists", "Причина с таким кодом уже есть")
        r = {k: body.get(k) for k in ("code", "kind", "text_ru", "text_en", "text_zh", "rule_ref", "active", "sort")}
        STATE["reasons"].append(r)
        STATE["audit"].append(("reason.create", r["code"], body["reason"]))
        return ok(r, 201)
    m = re.fullmatch(r"/admin/moderation/reasons/([^/]+)", path)
    if m:
        if "superadmin" not in roles:
            return err(403, "forbidden", "Недостаточно прав")
        if not body.get("reason"):
            return err(422, "reason_required", "Укажите основание изменения")
        r = next((x for x in STATE["reasons"] if x["code"] == m.group(1)), None)
        if not r:
            return err(404, "not_found", "Причина не найдена")
        for k in ("kind", "text_ru", "text_en", "text_zh", "rule_ref", "active", "sort"):
            if k in body:
                r[k] = body[k]
        STATE["audit"].append(("reason.update", r["code"], body["reason"]))
        return ok(r)

    if path == "/admin/moderation/terms":
        if method == "GET":
            d = (q.get("dictionary") or [""])[0]
            return ok({"items": [t for t in STATE["terms"] if not d or t["dictionary"] == d]})
        if "superadmin" not in roles:
            return err(403, "forbidden", "Недостаточно прав")
        if not (body.get("reason") or "").strip():
            return err(422, "reason_required", "Укажите основание изменения")
        term = (body.get("term") or "").strip()
        if len(term) < 2:
            return err(422, "invalid_term", "Термин слишком короткий")
        if any(t["dictionary"] == body.get("dictionary") and t["term"].lower() == term.lower() and t["lang"] == body.get("lang") for t in STATE["terms"]):
            return err(409, "term_exists", "Такой термин уже есть")
        t = {"id": max(x["id"] for x in STATE["terms"]) + 1, "dictionary": body.get("dictionary"), "term": term.lower().replace("ё", "е"), "lang": body.get("lang"), "active": True, "created_by": person, "created_at": iso(NOW)}
        STATE["terms"].append(t)
        STATE["audit"].append(("term.create", t["id"], body["reason"]))
        return ok(t, 201)
    m = re.fullmatch(r"/admin/moderation/terms/([^/]+)", path)
    if m:
        if "superadmin" not in roles:
            return err(403, "forbidden", "Недостаточно прав")
        if not (body.get("reason") or "").strip():
            return err(422, "reason_required", "Укажите основание изменения")
        t = next((x for x in STATE["terms"] if str(x["id"]) == m.group(1)), None)
        if not t:
            return err(404, "term_not_found", "Термин не найден")
        if "term" in body:
            t["term"] = body["term"].strip().lower().replace("ё", "е")
        if "active" in body:
            t["active"] = bool(body["active"])
        STATE["audit"].append(("term.update", t["id"], body["reason"]))
        return ok(t)

    if path == "/admin/moderation/queue":
        items = STATE["listings"]
        if "export_control" in roles and not full and "support" not in roles:
            items = [l for l in items if l["export_review"]]
        st = (q.get("status") or ["pending"])[0]
        if st and st != "all":
            items = [l for l in items if l["status"] == st]
        a = (q.get("assignee") or [""])[0]
        if a == "me":
            items = [l for l in items if l["assignee"] and l["assignee"]["user_id"] == me["user_id"]]
        elif a == "none":
            items = [l for l in items if not l["assignee"]]
        if q.get("overdue"):
            items = [l for l in items if overdue(l)]
        if q.get("export_review"):
            items = [l for l in items if l["export_review"]]
        if q.get("autocheck"):
            want = q["autocheck"][0]
            if want not in ("stop", "doubt", "clean"):
                return err(422, "invalid_autocheck", "Неизвестный уровень автопроверки")
            items = [l for l in items if (level(l) or "clean") == want]
        if q.get("q"):
            s = q["q"][0].lower()
            items = [l for l in items if s in l["revisions"][-1]["title"].lower() or s in l["author"]["email"] or s in l["id"]]
        items = sorted(items, key=lambda l: (not overdue(l), level(l) != "stop", not l["priority"], l["submitted_at"]))
        limit = int((q.get("limit") or ["50"])[0])
        offset = int((q.get("offset") or ["0"])[0])
        return ok({"total": len(items), "items": [queue_item(l) for l in items[offset:offset + limit]], "counters": counts(me)})

    m = re.fullmatch(r"/admin/moderation/listings/([^/]+)(?:/(assign|release|decision|notice-preview|recheck))?", path)
    if not m:
        return err(404, "not_found", "Не найдено")
    l = next((x for x in STATE["listings"] if x["id"] == m.group(1)), None)
    if not l:
        return err(404, "not_found", "Заявка не найдена")
    action = m.group(2)
    if action is None:
        if "export_control" in roles and not full and "support" not in roles and not l["export_review"]:
            return err(403, "forbidden", "Недостаточно прав")
        STATE["audit"].append(("listing.view", l["id"], None))
        return ok(detail(l, me))
    if action == "notice-preview":
        return ok(notice(l, body.get("decision", "publish"), body.get("reason_codes") or [], (body.get("comment") or "").strip()))
    if action == "recheck":
        if not roles & {"superadmin", "moderator"}:
            return err(403, "forbidden", "Недостаточно прав")
        if not (body.get("reason") or "").strip():
            return err(422, "reason_required", "Укажите причину повторной проверки")
        if l.get("checks") is None:
            AUTOCHECK0[l["id"]] = {}
        l["checks"] = make_checks(l["id"])
        for c in l["checks"]:
            c["created_at"] = iso(NOW)
        STATE["audit"].append(("listing.recheck", l["id"], body["reason"]))
        return ok(detail(l, me))
    if not can_decide(l, me):
        if l["export_review"] and "moderator" in roles:
            return err(403, "export_review_required", "Заявку решает экспортный контроль")
        return err(403, "forbidden", "Недостаточно прав")
    if action == "assign":
        if l["assignee"] and l["assignee"]["user_id"] != me["user_id"] and "superadmin" not in roles:
            return err(409, "listing_assigned", f"Заявку уже взял {l['assignee']['email']}")
        l["assignee"] = person
        l["assigned_at"] = iso(NOW)
        return ok(detail(l, me))
    if action == "release":
        if l["assignee"] and l["assignee"]["user_id"] != me["user_id"] and "superadmin" not in roles:
            return err(409, "listing_assigned", "Заявку проверяет другой модератор")
        l["assignee"] = None
        l["assigned_at"] = None
        return ok(detail(l, me))
    # decision
    if l["status"] != "pending":
        return err(409, "invalid_status", "Заявка уже не на проверке")
    if l["assignee"] and l["assignee"]["user_id"] != me["user_id"] and "superadmin" not in roles:
        return err(409, "listing_assigned", "Заявку проверяет другой модератор")
    d = body.get("decision")
    codes = body.get("reason_codes") or []
    kinds = {r["code"]: r["kind"] for r in STATE["reasons"] if r["active"]}
    if d in ("changes", "reject"):
        if not codes:
            return err(422, "reason_required", "Выберите причину решения")
        if not all(kinds.get(c) in (d, "both") for c in codes):
            return err(422, "invalid_reason", "Причина не подходит")
    if set((body.get("field_comments") or {}).keys()) - {"title", "description", "license", "price", "preview"}:
        return err(422, "invalid_field_comments", "Недопустимые поля")
    if d == "export_review" and not codes:
        return err(422, "reason_required", "Укажите причину передачи на экспортный контроль")
    if l["export_review"] and d != "export_review":
        ec = body.get("export_class")
        if not ec:
            return err(422, "export_class_required", "Укажите экспортный класс")
        if ec == "forbidden" and d != "reject":
            return err(422, "export_class_forbidden", "Для запрещённого изделия допустимо только отклонение")
        l["export_class"] = ec
    cur = l["revisions"][-1]
    if d == "export_review":
        if l["export_review"]:
            return err(409, "already_in_export_review", "Уже в экспортном контроле")
        l["export_review"] = True
        l["assignee"] = None
        return ok(detail(l, me))
    cur.update(decision=d, reason_codes=codes, comment=body.get("comment") or None, field_comments=body.get("field_comments") or None, decided_at=iso(NOW), decided_by_email=me["email"])
    if d == "publish":
        l["status"] = "published"
        l["published_rev"] = len(l["revisions"]) - 1
    elif l["published_rev"] is not None:
        l["status"] = "published"  # правка не принята, в каталоге остаётся прежняя ревизия
    else:
        l["status"] = "changes_requested" if d == "changes" else "rejected"
    l["assignee"] = None
    STATE["audit"].append(("listing.decision", l["id"], d))
    return ok(detail(l, me))
