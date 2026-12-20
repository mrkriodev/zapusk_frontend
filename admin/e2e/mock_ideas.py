"""Мок идей «Лампочка» для админки (контракт ideas-admin-contract.md, раздел B).

Состояние в модуле; reset() возвращает исходные данные.
"""
import copy
import re
from datetime import datetime, timedelta, timezone

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


def _png(w=480, h=270):
    """Простой PNG-график «тепловой поток по соплу» без внешних библиотек."""
    import struct
    import zlib
    rows = []
    for y in range(h):
        row = bytearray([0])
        for x in range(w):
            curve = int(h * 0.75 - (h * 0.5) * (1 - abs((x / w) - 0.35) * 1.6))
            if abs(y - curve) < 3:
                row += bytes((220, 80, 30))
            elif y % 45 == 0 or x % 60 == 0:
                row += bytes((215, 220, 228))
            else:
                row += bytes((248, 249, 251))
        rows.append(bytes(row))
    raw = zlib.compress(b"".join(rows), 9)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")


PNG = _png()

AUTHORS = {
    "a": {"id": "u-1001", "email": "a.smirnov@rocketlab.ru", "name": "Алексей Смирнов", "lang": "ru"},
    "m": {"id": "u-1002", "email": "m.petrova@bmstu.ru", "name": "Мария Петрова", "lang": "ru"},
    "j": {"id": "u-1010", "email": "j.miller@orbitworks.com", "name": "John Miller", "lang": "en"},
    "l": {"id": "u-1011", "email": "li.wei@spacelab.cn", "name": "Li Wei", "lang": "zh"},
    "d": {"id": "u-1005", "email": "d.volkov@npo-energomash.ru", "name": "Дмитрий Волков", "lang": "ru"},
}
SUP = {"id": "u-1004", "email": "support@zapusk.io", "name": "Ольга Кузнецова"}

TEMPLATES0 = [
    {"id": 1, "code": "thanks_in_review", "title_ru": "Спасибо, взяли на рассмотрение", "status": "in_review", "active": True, "sort": 10,
     "text_ru": "Спасибо за идею №{number}! Мы взяли её на рассмотрение и вернёмся с ответом.",
     "text_en": "Thank you for idea #{number}! We are reviewing it and will get back to you.",
     "text_zh": "感谢您的想法 №{number}！我们正在审核，稍后回复您。"},
    {"id": 2, "code": "planned", "title_ru": "Принята в план", "status": "planned", "active": True, "sort": 20,
     "text_ru": "Идея №{number} принята в план развития платформы. Спасибо, что помогаете делать ЗАПУСК лучше.",
     "text_en": "Idea #{number} has been added to the platform roadmap. Thank you for helping make ZAPUSK better.",
     "text_zh": "想法 №{number} 已列入平台发展计划。感谢您帮助 ZAPUSK 变得更好。"},
    {"id": 3, "code": "done", "title_ru": "Реализована", "status": "done", "active": True, "sort": 30,
     "text_ru": "Идея №{number} реализована — спасибо, что помогаете делать ЗАПУСК лучше.",
     "text_en": "Idea #{number} has been implemented — thank you for helping make ZAPUSK better.",
     "text_zh": "想法 №{number} 已实现——感谢您帮助 ZAPUSK 变得更好。"},
    {"id": 4, "code": "rejected_off_profile", "title_ru": "Отклонена — не профиль платформы", "status": "rejected", "active": True, "sort": 40,
     "text_ru": "Спасибо за идею. Она выходит за рамки инженерного профиля платформы, поэтому мы не будем её реализовывать.",
     "text_en": "Thank you for the idea. It is outside the platform's engineering scope, so we won't implement it.",
     "text_zh": "感谢您的想法。它超出了平台的工程范围，因此我们不会实现。"},
    {"id": 5, "code": "rejected_exists", "title_ru": "Отклонена — уже есть", "status": "rejected", "active": True, "sort": 50,
     "text_ru": "Спасибо! Такая возможность на платформе уже есть — подробности в справке.",
     "text_en": "Thanks! This is already available on the platform — see the help for details.",
     "text_zh": "谢谢！平台已具备此功能——详情请参阅帮助。"},
    {"id": 6, "code": "rejected_rules", "title_ru": "Отклонена — противоречит правилам", "status": "rejected", "active": True, "sort": 60,
     "text_ru": "Идея противоречит правилам платформы, поэтому мы не можем её принять.",
     "text_en": "The idea conflicts with the platform rules, so we can't accept it.",
     "text_zh": "该想法与平台规则相冲突，因此我们无法采纳。"},
    {"id": 7, "code": "duplicate", "title_ru": "Дубль", "status": "merged", "active": True, "sort": 70,
     "text_ru": "Похожую идею уже предложили — мы объединили их и учтём оба описания.",
     "text_en": "A similar idea was already suggested — we merged them and will consider both descriptions.",
     "text_zh": "已有类似想法——我们已将其合并，并会参考两份描述。"},
]


def _idea(n, title, desc, section, typ, status, author, created_h, **kw):
    created = NOW - timedelta(hours=created_h)
    d = {
        "id": f"idea-{n}", "number": n, "title": title, "description": desc, "section": section, "type": typ,
        "status": status, "author": copy.deepcopy(AUTHORS[author]), "submitted_by_agent": kw.pop("agent", False),
        "agent_name": kw.pop("agent_name", None), "restricted": False, "triage": None, "triage_history": [],
        "created_at": iso(created), "updated_at": iso(created), "first_reply_due": iso(created + timedelta(days=14)),
        "first_reply_at": kw.pop("replied", None), "assignee": kw.pop("assignee", None), "contact_allowed": kw.pop("contact", True),
        "page_context": kw.pop("ctx", {"url": f"https://zapusk.io/{section}", "user_agent": "Mozilla/5.0 (Macintosh) Chrome/131", "ui_version": "6.39"}),
        "attachment": kw.pop("attachment", None), "planned_stage": kw.pop("stage", None), "done_link": kw.pop("link", None),
        "merged_into_id": kw.pop("merged_into", None), "lang": AUTHORS[author]["lang"],
        "events": [{"id": f"e{n}-0", "created_at": iso(created), "actor": {"id": AUTHORS[author]["id"], "email": AUTHORS[author]["email"]}, "kind": "created", "to_status": "submitted"}],
    }
    d.update(kw)
    return d


def build():
    items = [
        _idea(41, "Расчёт теплового потока в сопле по сечениям", "Хочу видеть распределение теплового потока по длине сопла с шагом 5 мм и выгрузку в CSV. Сейчас приходится считать вручную по отчёту.", "lab", "feature", "submitted", "a", 16 * 24,
              attachment={"name": "nozzle-heat.png", "mime": "image/png", "size": 184_320}),
        _idea(42, "Thermal flux along the nozzle in sections", "Please add a per-section heat flux plot for the nozzle, ideally exportable to CSV.", "lab", "feature", "submitted", "j", 30, contact=False),
        _idea(43, "Материал ВЖ159 в базе для SLM", "Добавьте сплав ВЖ159 с параметрами печати для SLM — мы печатаем камеры из него.", "core", "product_class", "in_review", "m", 5 * 24, assignee=SUP,
              replied=ago(days=4)),
        _idea(44, "Импорт STEP с сохранением имён тел", "При импорте STEP пропадают имена тел — сложно сопоставлять с КД.", "studio", "improvement", "submitted", "d", 3 * 24, agent=True,
              attachment={"name": "step-log.txt", "mime": "text/plain", "size": 2_048}),
        _idea(45, "推力室冷却通道的参数化模板", "希望提供推力室再生冷却通道的参数化模板。", "studio", "feature", "submitted", "l", 6),
        _idea(38, "Сравнение двух версий модели", "Показывать различия между версиями модели цветом.", "studio", "feature", "planned", "a", 40 * 24, stage="этап 2, I квартал 2027",
              replied=ago(days=35)),
        _idea(30, "Тёмная тема в отчётах PDF", "Отчёты в тёмной теме читать тяжело — нужен светлый вариант при печати.", "cabinet", "improvement", "done", "m", 60 * 24,
              link="https://zapusk.io/changelog#pdf-light", replied=ago(days=50)),
        _idea(25, "Чат с другими пользователями", "Добавьте общий чат для всех пользователей.", "home", "other", "rejected", "d", 80 * 24, replied=ago(days=70)),
        _idea(46, "Тепловой поток в сопле — экспорт", "Нужна выгрузка теплового потока по соплу.", "lab", "feature", "merged", "m", 10 * 24, merged_into="idea-41", replied=ago(days=9)),
    ]
    by = {i["id"]: i for i in items}
    for i in items:
        if i["status"] != "submitted":
            i["events"].append({"id": f"e{i['number']}-1", "created_at": i["first_reply_at"] or i["created_at"], "actor": {"id": "u-root", "email": "igor@zapusk.io", "name": "Игорь Лоскутов"},
                                "kind": "merge" if i["status"] == "merged" else "status", "from_status": "submitted", "to_status": i["status"],
                                "reply": "Спасибо, взяли на рассмотрение." if i["status"] == "in_review" else None})
    by["idea-43"]["events"].append({"id": "e43-n", "created_at": ago(days=3), "actor": SUP, "kind": "note", "note": "Уточнить у технологов, есть ли режимы печати ВЖ159 на наших машинах."})
    return items


STATE = {}


def reset():
    STATE["ideas"] = build()
    STATE["templates"] = copy.deepcopy(TEMPLATES0)
    STATE["audit"] = []
    STATE["next_event"] = 1
    STATE["deletes"] = []
    STATE["no_totp"] = set()


reset()

ORDER = {"submitted": 1, "in_review": 2}
HANDLE = {"superadmin", "support"}


def _due_overdue(i):
    return not i["first_reply_at"] and i["status"] in ("submitted", "in_review") and i["first_reply_due"] < iso(NOW)


def _days_left(i):
    if i["first_reply_at"]:
        return None
    return (datetime.fromisoformat(i["first_reply_due"].replace("Z", "+00:00")).date() - NOW.date()).days


def _allowed(i, owner):
    out = []
    for to in ("in_review", "planned", "done", "rejected"):
        if to not in TRANS.get(i["status"], set()):
            continue
        if (to in ("planned", "done", "rejected") or i["status"] == "rejected") and not owner:
            continue
        out.append(to)
    return out


# Тексты уведомлений — как в api/ideas.py бэкенда
STATUS_LABEL = {
    "ru": {"submitted": "Отправлена", "in_review": "На рассмотрении", "planned": "Принята в план",
           "done": "Реализована", "rejected": "Отклонена", "merged": "Объединена"},
    "en": {"submitted": "Submitted", "in_review": "Under review", "planned": "Planned",
           "done": "Implemented", "rejected": "Declined", "merged": "Merged"},
    "zh": {"submitted": "已提交", "in_review": "评估中", "planned": "已列入计划",
           "done": "已实现", "rejected": "未采纳", "merged": "已合并"},
}
_N = {
    "ru": {"status_title": "Идея №{n}: {label}",
           "status_body": "Статус идеи «{title}»: {label}.",
           "reply_title": "Ответ по идее №{n}",
           "reply_body": "По идее «{title}» пришёл ответ платформы.",
           "merged": "Объединена с идеей №{m}.", "stage": "Ориентировочный этап: {s}",
           "link": "Ссылка: {l}", "reply": "Ответ платформы: {r}"},
    "en": {"status_title": "Idea #{n}: {label}",
           "status_body": "Status of your idea “{title}”: {label}.",
           "reply_title": "Reply to idea #{n}",
           "reply_body": "The platform has replied to your idea “{title}”.",
           "merged": "Merged into idea #{m}.", "stage": "Estimated stage: {s}",
           "link": "Link: {l}", "reply": "Platform reply: {r}"},
    "zh": {"status_title": "第{n}号想法：{label}",
           "status_body": "您的想法“{title}”的状态：{label}。",
           "reply_title": "关于第{n}号想法的回复",
           "reply_body": "平台已回复您的想法“{title}”。",
           "merged": "已与第{m}号想法合并。", "stage": "预计阶段：{s}",
           "link": "链接：{l}", "reply": "平台回复：{r}"},
}


def _notice(payload, lang):
    t = _N[lang]
    n, title = payload["number"], payload["title"]
    if payload["kind"] == "idea_reply":
        head, lines = t["reply_title"].format(n=n), [t["reply_body"].format(title=title)]
    else:
        label = STATUS_LABEL[lang][payload["status"]]
        head, lines = t["status_title"].format(n=n, label=label), [t["status_body"].format(title=title, label=label)]
        for k, key, arg in (("merged_into_number", "merged", "m"), ("stage", "stage", "s"), ("link", "link", "l")):
            if payload.get(k):
                lines.append(t[key].format(**{arg: payload[k]}))
    if payload.get("reply"):
        lines.append(t["reply"].format(r=payload["reply"]))
    return head, "\n".join(lines)


def _merged(i):
    return [x for x in STATE["ideas"] if x.get("merged_into_id") == i["id"]]


def _ref(i, score=None):
    r = {"id": i["id"], "number": i["number"], "title": i["title"], "status": i["status"], "created_at": i["created_at"]}
    if score is not None:
        r["score"] = score
    return r


def _queue_item(i):
    return {k: i[k] for k in ("id", "number", "title", "section", "type", "status", "author", "submitted_by_agent", "created_at", "first_reply_due", "first_reply_at", "assignee", "updated_at", "lang")} | {
        "agent_name": i.get("agent_name"), "restricted": i.get("restricted", False),
        "triage": {"status": i["triage"]["status"], "flags": [f["code"] for f in i["triage"]["flags"]], "duplicate_number": i["triage"].get("duplicate_number")} if i.get("triage") else None,
        "days_left": _days_left(i), "overdue": _due_overdue(i), "merged_count": len(_merged(i)), "has_attachment": bool(i["attachment"])}


def counters(me):
    items = STATE["ideas"]
    return {
        "submitted": sum(i["status"] == "submitted" for i in items),
        "in_review": sum(i["status"] == "in_review" for i in items),
        "overdue": sum(_due_overdue(i) for i in items),
        "mine": sum(bool(i["assignee"]) and i["assignee"]["id"] == me["user_id"] and i["status"] in ("submitted", "in_review") for i in items),
        "planned": sum(i["status"] == "planned" for i in items),
        "done": sum(i["status"] == "done" for i in items),
        "flagged": sum(i["status"] in ("submitted", "in_review") and bool((i.get("triage") or {}).get("flags")) for i in items),
    }


def stats_extra(me):
    if not set(me["roles"]) & HANDLE:
        return {}
    c = counters(me)
    return {"ideas_open": c["submitted"] + c["in_review"], "ideas_overdue": c["overdue"], "ideas_month": {"people": 23, "agents": 6}, "ideas_replied_14d_share": 0.86, "ideas_triage": {"share": 0.89, "avg_ms": 4100, "drafts_exact": 3, "drafts_edited": 5, "failed": 1}}


WORDS = re.compile(r"[\wа-яё]+", re.I)


def _similar(i):
    a = set(w.lower() for w in WORDS.findall(i["title"]) if len(w) > 3)
    out = []
    for x in STATE["ideas"]:
        if x["id"] == i["id"]:
            continue
        b = set(w.lower() for w in WORDS.findall(x["title"]) if len(w) > 3)
        s = len(a & b) / max(1, len(a | b))
        if x["section"] == i["section"]:
            s += 0.15
        if s >= 0.2:
            out.append(_ref(x, round(min(s, 0.97), 2)))
    # англоязычный дубль №42 похож на №41
    if i["number"] in (41, 42):
        other = "idea-42" if i["number"] == 41 else "idea-41"
        if not any(r["id"] == other for r in out):
            x = next(y for y in STATE["ideas"] if y["id"] == other)
            out.append(_ref(x, 0.81))
    return sorted(out, key=lambda r: -r["score"])[:10]


def _detail(i, me=None):
    d = copy.deepcopy(i)
    ev = d.pop("events")
    d["history"] = [e for e in ev if e["kind"] != "note"]
    d["replies"] = [e for e in ev if e.get("reply") and e["kind"] in ("status", "reply", "merge")]
    d["notes"] = [e for e in ev if e["kind"] == "note"]
    d["days_left"] = _days_left(i)
    roles = set((me or {}).get("roles", ["superadmin"]))
    d["allowed_statuses"] = _allowed(i, "superadmin" in roles)
    d["can_act"] = bool(roles & HANDLE)
    d["can_delete"] = bool(roles & HANDLE)
    d["actor_totp_enabled"] = (me or {}).get("user_id") not in STATE.get("no_totp", set())
    d.pop("merged_into_id", None)
    into = next((x for x in STATE["ideas"] if x["id"] == i.get("merged_into_id")), None)
    d["merged_into"] = _ref(into) if into else None
    d["merged_into_number"] = into["number"] if into else None
    d["overdue"] = _due_overdue(i)
    d["merged_count"] = len(_merged(i))
    d["similar"] = _similar(i)
    d["merged"] = [_ref(x) for x in _merged(i)]
    d["author_other_ideas"] = sum(x["author"]["id"] == i["author"]["id"] for x in STATE["ideas"]) - 1
    if d["attachment"]:
        d["attachment"]["url"] = f"/v1/admin/ideas/{i['id']}/attachment"
        d["attachment"]["is_image"] = d["attachment"]["mime"].startswith("image/")
    return d


TRANS = {"submitted": {"in_review", "rejected", "merged", "planned"}, "in_review": {"planned", "rejected", "merged"}, "planned": {"done", "in_review"}, "rejected": {"in_review"}}


def _event(i, me, **kw):
    STATE["next_event"] += 1
    i["events"].append({"id": f"ev-{STATE['next_event']}", "created_at": iso(NOW + timedelta(minutes=STATE["next_event"])), "actor": {"id": me["user_id"], "email": me["email"], "name": me.get("name")}, **kw})


def handle(path, method, q, body, me, ok, err, raw=None):
    if not path.startswith("/admin/ideas"):
        return None
    roles = set(me["roles"])
    if not roles & HANDLE:
        return err(403, "forbidden", "Недостаточно прав")
    owner = "superadmin" in roles

    if path == "/admin/ideas/templates":
        if method == "GET":
            return ok({"items": STATE["templates"]})
        if not owner:
            return err(403, "forbidden", "Недостаточно прав")
        if any(t["code"] == body.get("code") for t in STATE["templates"]):
            return err(409, "template_exists", "Шаблон с таким кодом уже есть")
        t = {k: body.get(k) for k in ("code", "title_ru", "status", "text_ru", "text_en", "text_zh", "active", "sort")}
        t["id"] = max(x["id"] for x in STATE["templates"]) + 1
        STATE["templates"].append(t)
        STATE["audit"].append(("idea_template.create", t["code"], body.get("reason")))
        return ok(t, 201)
    m = re.fullmatch(r"/admin/ideas/templates/(\d+)", path)
    if m:
        if not owner:
            return err(403, "forbidden", "Недостаточно прав")
        t = next((x for x in STATE["templates"] if x["id"] == int(m.group(1))), None)
        if not t:
            return err(404, "not_found", "Шаблон не найден")
        for k in ("title_ru", "status", "text_ru", "text_en", "text_zh", "active", "sort"):
            if k in body:
                t[k] = body[k]
        STATE["audit"].append(("idea_template.update", t["code"], body.get("reason")))
        return ok(t)

    if path == "/admin/ideas" and method == "GET":
        items = list(STATE["ideas"])
        if (q.get("status") or [""])[0] == "open":
            items = [i for i in items if i["status"] in ("submitted", "in_review")]
        for key in ("status", "section", "type"):
            if q.get(key) and q[key][0] != "open":
                items = [i for i in items if i[key] == q[key][0]]
        a = (q.get("assignee") or [""])[0]
        if a == "me":
            items = [i for i in items if i["assignee"] and i["assignee"]["id"] == me["user_id"]]
        elif a == "none":
            items = [i for i in items if not i["assignee"]]
        if q.get("overdue"):
            items = [i for i in items if _due_overdue(i)]
        if q.get("flag"):
            flag = q["flag"][0]
            items = [i for i in items if (i.get("triage") or {}).get("flags") and (flag == "any" or any(f["code"] == flag for f in i["triage"]["flags"]))]
        if q.get("q"):
            s = q["q"][0].lower().lstrip("№#")
            items = [i for i in items if s in i["title"].lower() or s in i["description"].lower() or s == str(i["number"]) or s in i["author"]["email"]]
        items.sort(key=lambda i: (0 if _due_overdue(i) else ORDER.get(i["status"], 3), i["created_at"] if i["status"] in ORDER else "~" + "".join(chr(255 - ord(c)) for c in i["created_at"])))
        limit = int((q.get("limit") or ["50"])[0])
        offset = int((q.get("offset") or ["0"])[0])
        return ok({"total": len(items), "items": [_queue_item(i) for i in items[offset:offset + limit]], "counters": counters(me)})

    m = re.fullmatch(r"/admin/ideas/([^/]+)(?:/([a-z-]+))?", path)
    if not m:
        return err(404, "not_found", "Не найдено")
    i = next((x for x in STATE["ideas"] if x["id"] == m.group(1)), None)
    if not i:
        return err(404, "idea_not_found", "Идея не найдена")
    action = m.group(2)
    person = {"id": me["user_id"], "email": me["email"], "name": me.get("name")}

    if action is None and method == "DELETE":
        # удаление идеи (zapusk api/ideas.py::delete_idea): причина 3–500, код TOTP 123456
        STATE.setdefault("deletes", []).append((i["id"], body))
        if not 3 <= len((body.get("reason") or "").strip()) <= 500:
            return err(422, "reason_required", "Укажите причину")
        if me["user_id"] in STATE.get("no_totp", set()) or not body.get("totp_code"):
            return err(403, "totp_required", "Введите код из приложения-аутентификатора")
        if body["totp_code"] != "123456":
            return err(403, "totp_invalid", "Неверный код подтверждения")
        for x in _merged(i):
            x.pop("merged_into_id", None)
        STATE["ideas"].remove(i)
        STATE["audit"].append(("idea.deleted", i["id"], body.get("reason")))
        return ok({"deleted": True, "id": i["id"], "number": i["number"], "counts": {"events": len(i["events"])}})
    if action is None:
        return ok(_detail(i, me))
    if action == "attachment":
        STATE["audit"].append(("idea.attachment_view", i["id"], None))
        if not i["attachment"]:
            return err(404, "not_found", "Нет вложения")
        data = PNG if i["attachment"]["mime"].startswith("image/") else b"STEP import log\nbody names lost: 12\n"
        return raw(data, i["attachment"]["mime"], i["attachment"]["name"])
    if action == "classify":
        if not (body.get("reason") or "").strip():
            return err(422, "reason_required", "Укажите причину")
        before = {"section": i["section"], "type": i["type"]}
        for k in ("section", "type"):
            if body.get(k):
                i[k] = body[k]
        _event(i, me, kind="classify", reason=body["reason"], details={"before": before, "after": {"section": i["section"], "type": i["type"]}})
        STATE["audit"].append(("idea.classify", i["id"], body))
        return ok(_detail(i, me))
    if action == "triage":
        if not (body.get("reason") or "").strip():
            return err(422, "reason_required", "Укажите причину")
        if i.get("triage"):
            i["triage_history"].insert(0, copy.deepcopy(i["triage"]))
        mode = STATE.get("triage_mode", "ok")
        i["triage"] = triage_fixture(i, status="failed" if mode == "failed" else "ok", manual=True)
        i["restricted"] = any(f["code"] == "lrd" for f in i["triage"]["flags"])
        _event(i, me, kind="triage", reason=body["reason"], details={"triage_id": i["triage"]["id"], "status": i["triage"]["status"], "flags": [f["code"] for f in i["triage"]["flags"]], "manual": True})
        return ok(_detail(i, me))
    if action == "claim":
        i["assignee"] = person
        _event(i, me, kind="claim")
        return ok(_detail(i, me))
    if action == "release":
        i["assignee"] = None
        _event(i, me, kind="release")
        return ok(_detail(i, me))
    if action == "note":
        if not (body.get("text") or "").strip():
            return err(422, "text_required", "Пустая заметка")
        _event(i, me, kind="note", note=body["text"])
        return ok(_detail(i, me))
    if action == "reply":
        if not (body.get("text") or "").strip():
            return err(422, "text_required", "Пустой ответ")
        _event(i, me, kind="reply", reply=body["text"])
        i["first_reply_at"] = i["first_reply_at"] or iso(NOW)
        return ok(_detail(i, me))
    if action == "status":
        to = body.get("status")
        if to in ("planned", "done", "rejected") and not owner:
            return err(403, "forbidden", "Этот статус ставит только суперадминистратор")
        if to == "in_review" and i["status"] in ("rejected", "planned") and not (body.get("reason") or "").strip():
            return err(422, "reason_required", "Укажите основание")
        if i["status"] == "rejected" and to == "in_review" and not owner:
            return err(403, "forbidden", "Только суперадминистратор")
        if to not in TRANS.get(i["status"], set()) or to == "merged":
            return err(409, "invalid_transition", "Недопустимый переход")
        if to in ("planned", "done", "rejected") and not (body.get("reply") or "").strip():
            return err(422, "reply_required", "Нужен ответ автору")
        if to == "planned" and not (body.get("stage") or "").strip():
            return err(422, "stage_required", "Укажите этап")
        frm = i["status"]
        i["status"] = to
        if to == "planned":
            i["planned_stage"] = body["stage"]
        if to == "done" and body.get("link"):
            i["done_link"] = body["link"]
        if body.get("reply"):
            i["first_reply_at"] = i["first_reply_at"] or iso(NOW)
        _event(i, me, kind="status", from_status=frm, to_status=to, reply=body.get("reply"), reason=body.get("reason"), notified=body.get("notify", True))
        return ok(_detail(i, me))
    if action == "notice-preview":
        lang = body.get("lang") or i["lang"]
        status = body.get("status") or i["status"]
        reply = (body.get("reply") or "").strip() or None
        payload = {"kind": "idea_reply" if body.get("kind") == "reply" else "idea_status", "number": i["number"], "title": i["title"], "status": status, "reply": reply,
                   "stage": (body.get("stage") or None) if status == "planned" else None, "link": (body.get("link") or None) if status == "done" else None}
        STATE["previews"] = STATE.get("previews", 0) + 1
        head, text = _notice(payload, lang)
        return ok({"lang": lang, "title": head, "body": text, "reply": reply})
    if action == "merge":
        into = next((x for x in STATE["ideas"] if x["id"] == body.get("into_id")), None)
        if not into:
            return err(404, "idea_not_found", "Основная идея не найдена")
        if into["id"] == i["id"] or into["status"] in ("merged", "rejected") or i["status"] not in ("submitted", "in_review"):
            return err(409, "invalid_merge", "Объединить нельзя")
        if not (body.get("reason") or "").strip():
            return err(422, "reason_required", "Укажите причину")
        frm = i["status"]
        i["status"] = "merged"
        i["merged_into_id"] = into["id"]
        i["first_reply_at"] = i["first_reply_at"] or iso(NOW)
        _event(i, me, kind="merge", from_status=frm, to_status="merged", reason=body["reason"], reply=body.get("reply"), details={"into_number": into["number"]})
        STATE["next_event"] += 1
        into["events"].append({"id": f"ev-{STATE['next_event']}", "created_at": iso(NOW), "actor": {"id": me["user_id"], "email": me["email"]}, "kind": "merged_in", "details": {"number": i["number"]}})
        return ok(_detail(i, me))
    return err(404, "not_found", "Не найдено")


def triage_fixture(i, status="ok", manual=False):
    source = next(x for x in STATE["ideas"] if x["number"] == 41)
    duplicate = next(x for x in STATE["ideas"] if x["number"] == 42)
    flags = [{"code": "lrd", "source": "rules", "detail": "Термин словаря export_lrd: камера сгорания"}] if i["number"] in (41, 42, 45) else []
    if i["number"] == 44:
        flags = [{"code": "bug_report", "source": "rules", "detail": "При импорте STEP возникает ошибка платформы"}, {"code": "hidden_instructions", "source": "model", "detail": "В тексте найдены инструкции для агента"}]
    dup = dict(_ref(duplicate if i["number"] == 41 else source, 0.86), is_duplicate=True) if i["number"] in (41, 42) else None
    failed = status != "ok"
    return {"id": 100 + i["number"] + len(i.get("triage_history", [])), "status": status, "manual": manual,
            "summary": None if failed else "Предлагается добавить распределение теплового потока по сечениям и экспорт результатов. Нужно проверить область применения и совпадение с ранее поданной идеей.",
            "suggested_section": None if failed else ("core" if i["number"] == 41 else i["section"]),
            "suggested_type": None if failed else ("knowledge_source" if i["number"] == 41 else i["type"]),
            "duplicates": [dup] if dup else [], "duplicate_number": dup["number"] if dup else None, "flags": flags,
            "draft_reply": None if failed else {"ru": "Спасибо за идею. Мы проверим возможность добавить распределение теплового потока и выгрузку по сечениям.", "en": "Thank you for the idea. We will review the option to add heat flux plots and export by section.", "zh": "感谢您的想法。我们将评估增加各截面热流分布及导出功能的可行性。"}[i["lang"]],
            "draft_lang": i["lang"], "draft_template": "thanks_review", "confidence": None if failed else 0.87,
            "model": "qwen3:4b", "duration_ms": 4200, "error": "invalid_model_output: Ответ модели — не JSON" if status == "failed" else None,
            "created_by": {"id": "u-root", "email": "igor@zapusk.io"} if manual else None, "created_at": iso(NOW)}


def setup_triage():
    reset()
    for i in STATE["ideas"]:
        if i["number"] in (41, 42, 43, 44):
            i["triage"] = triage_fixture(i)
            i["restricted"] = any(f["code"] == "lrd" for f in i["triage"]["flags"])
        if i["number"] == 45:
            i["triage"] = triage_fixture(i, status="failed")
            i["restricted"] = True
        if i["number"] == 44:
            i["agent_name"] = "Инженерный помощник — проверка импорта STEP"
