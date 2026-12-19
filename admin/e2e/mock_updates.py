"""T145: мок API «Обновления платформы» (/api/admin/updates) по контракту v1 бэкенда.

install_updates(page, state) — page.route поверх install_mocks; state = initial_state(me).
Картинки рисуются без PIL (чистый PNG через zlib), чтобы скрипт работал в CI.
"""
import copy
import functools
import json
import re
import struct
import zlib
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

NOW = datetime(2026, 12, 4, 12, 40, tzinfo=timezone.utc)
MEDIA_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
MAX_BYTES = 5 * 1024 * 1024
ROOT = {"id": "u-root", "email": "igor@zapusk.io", "name": "Игорь Лоскутов"}
CORE = {"id": "u-1007", "email": "core@zapusk.io", "name": "Павел Орлов"}


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def ago(**kw):
    return iso(NOW - timedelta(**kw))


# ---------- PNG без зависимостей ----------
def _chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def png(w, h, bg, blocks=()):
    """Картинка «как скриншот»: фон, полоса заголовка и прямоугольники blocks=[(x,y,w,h,(r,g,b))] в долях 0..1."""
    rows = []
    rects = [(int(x * w), int(y * h), int((x + bw) * w), int((y + bh) * h), c) for x, y, bw, bh, c in blocks]
    for yy in range(h):
        row = bytearray([0])
        line = [bg] * w
        for x0, y0, x1, y1, c in rects:
            if y0 <= yy < y1:
                for xx in range(max(0, x0), min(w, x1)):
                    line[xx] = c
        for r, g, b in line:
            row += bytes((r, g, b))
        rows.append(bytes(row))
    raw = b"".join(rows)
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + _chunk(b"IDAT", zlib.compress(raw, 6)) + _chunk(b"IEND", b"")


@functools.lru_cache(maxsize=None)
def screen_png(accent, w=480, h=300, white_strip=False):
    blocks = [
        (0, 0, 1, 0.1, (30, 41, 59)),
        (0.04, 0.18, 0.26, 0.7, (226, 232, 240)),
        (0.34, 0.18, 0.62, 0.12, accent),
        (0.34, 0.36, 0.62, 0.08, (203, 213, 225)),
        (0.34, 0.48, 0.5, 0.08, (203, 213, 225)),
        (0.34, 0.62, 0.3, 0.1, accent),
    ]
    if white_strip:
        blocks.append((0, 0.86, 1, 0.14, (255, 255, 255)))
    return png(w, h, (241, 245, 249) if not white_strip else (248, 250, 252), blocks)


@functools.lru_cache(maxsize=None)
def diagram_png(w=480, h=260):
    return png(w, h, (255, 255, 255), [
        (0.06, 0.35, 0.2, 0.3, (59, 130, 246)), (0.26, 0.48, 0.14, 0.04, (100, 116, 139)),
        (0.4, 0.35, 0.2, 0.3, (16, 185, 129)), (0.6, 0.48, 0.14, 0.04, (100, 116, 139)),
        (0.74, 0.35, 0.2, 0.3, (245, 158, 11)),
    ])


def media(uid, mid, caption, role, sort, data, w, h):
    return {"id": mid, "caption": caption, "role": role, "sort": sort, "mime": "image/png", "size": len(data), "width": w, "height": h,
            "url": f"/v1/admin/updates/{uid}/media/{mid}", "thumb_url": f"/v1/admin/updates/{uid}/media/{mid}/thumb", "_data": data}


def link(kind, repo, ref):
    url = f"https://github.com/mrkriodev/{repo}/{'pull' if kind == 'pr' else 'commit'}/{ref}"
    return {"kind": kind, "repo": f"mrkriodev/{repo}", "ref": ref, "url": url}


def rec(uid, title, summary, body, kind, areas, audience, status, env, version, released, tasks=(), tz=(), links=(), author=ROOT, agent=None, media_=(), revisions=(), published_by=None):
    created = released or ago(hours=3)
    return {
        "id": uid, "title": title, "summary": summary, "body": body, "kind": kind, "areas": list(areas), "audience": audience, "status": status, "environment": env,
        "version": version, "released_at": released, "tz_refs": list(tz), "tasks": list(tasks), "links": list(links), "media": list(media_),
        "author": author, "author_agent": agent, "published_by": published_by, "published_at": released if status == "published" else None,
        "created_at": created, "updated_at": created, "revisions": list(revisions),
        # T157: «Сообщить пользователям»; рассылка platform.update уходит один раз
        "notify_users": False, "users_notified_at": None,
    }


def rev(i, action, at, diff=None, actor=ROOT, agent=None):
    return {"id": f"r-{i}", "actor": actor, "actor_agent": agent, "action": action, "diff": diff or {}, "at": at}


def seed():
    k_before = screen_png((59, 130, 246), white_strip=True)
    k_after = screen_png((59, 130, 246))
    t142 = rec(
        "u-142", "Ядро знаний: ответ ждёт до 200 с и страница без белой полосы", "Долгие вопросы к ядру знаний больше не обрываются через минуту: ответ ждём до 200 секунд и показываем подсказку. Белая полоса внизу /knowledge убрана.",
        "## Что нового\n- Ответ на сложный вопрос ждём до **200 с** вместо 60 с, при ожидании дольше 20 с — подсказка «Ищем по источникам».\n- Внизу страницы /knowledge больше нет белой полосы на тёмной теме.\n\n"
        "## Как пользоваться\nНичего делать не нужно: задайте вопрос как обычно. Время ожидания $t \\le 200\\,\\text{с}$, после этого — понятное сообщение и кнопка «Повторить».\n\n"
        "## Ограничения\nЕсли источников больше 40, ответ может занять до трёх минут.\n\n## Что изменилось для пользователя\nВопросы про расчёт сопла вида $$\\dot m = \\frac{p_0 A^*}{\\sqrt{T_0}} \\sqrt{\\frac{\\gamma}{R}} \\left(\\frac{2}{\\gamma+1}\\right)^{\\frac{\\gamma+1}{2(\\gamma-1)}}$$ теперь доходят до ответа.",
        "fix", ["Ядро знаний"], "users", "published", "prod", "2026.12.04-2", ago(hours=3, minutes=28), tasks=["T142"], tz=["12.7.3"],
        links=[link("pr", "zapusk_frontend", "91"), link("commit", "zapusk_frontend", "e1a4688"), link("pr", "zapusk_frontend", "92")],
        media_=[media("u-142", "m-1421", "До: белая полоса внизу страницы", "before", 0, k_before, 480, 300), media("u-142", "m-1422", "После: страница до самого низа", "after", 1, k_after, 480, 300)],
        revisions=[rev(3, "publish", ago(hours=3, minutes=28)), rev(2, "edit", ago(hours=4), {"summary": ["Таймаут 200 с", "Долгие вопросы к ядру знаний больше не обрываются через минуту…"]}), rev(1, "import", ago(hours=5), agent="импорт PR")],
        published_by=ROOT,
    )
    t143 = rec(
        "u-143", "Админка: кольца вкладок больше не обрезаются", "Фокус и выделение вкладок в разделах админки видны целиком, сверху и снизу.",
        "## Что изменилось\nКольцо фокуса у вкладок раньше срезалось на 2 px сверху. Теперь вкладки с отступом.\n\n![Вкладки раздела «Агенты»](media:m-1431)\n",
        "fix", ["Админка"], "admins", "published", "admin", "2026.12.04-1", ago(hours=0, minutes=40), tasks=["T143"], links=[link("pr", "zapusk_frontend", "93")],
        media_=[media("u-143", "m-1431", "Вкладки раздела «Агенты»", "screen", 0, screen_png((139, 92, 246)), 480, 300)], revisions=[rev(4, "publish", ago(minutes=40))], published_by=ROOT,
    )
    t132 = rec(
        "u-132", "Тарифы: пробный период и предупреждения о лимитах", "FREE временно без ограничений, у платных тарифов — пробный период 14 дней. За 80 % лимита показываем предупреждение.",
        "## Что нового\n- Страница /trial: пробный период 14 дней для тарифов PRO и TEAM.\n- Предупреждение при расходе 80 % лимита: $u = \\frac{used}{limit} \\ge 0{,}8$.\n\n## Как пользоваться\nОткройте «Тарифы» → «Попробовать».\n\n## Ограничения\nОдин пробный период на аккаунт.\n",
        "new", ["Тарифы", "Вход и аккаунт"], "users", "published", "prod", "2026.12.03-1", ago(days=1, hours=2), tasks=["T132"], tz=["9.4", "9.5"],
        links=[link("pr", "zapusk_frontend", "88")],
        media_=[media("u-132", "m-1321", "Страница «Пробный период»", "screen", 0, screen_png((16, 185, 129)), 480, 300), media("u-132", "m-1322", "Как считается предупреждение", "diagram", 1, diagram_png(), 480, 260)],
        revisions=[rev(5, "publish", ago(days=1, hours=2)), rev(6, "media_add", ago(days=1, hours=3), {"media": [None, "Как считается предупреждение"]})], published_by=ROOT,
    )
    draft_agent = rec(
        "u-d90", "e2e: /trial в скриншотах языков", "Черновик из PR #90: в мок e2e site_lang_screens добавлена страница /trial.",
        "## Что нового\nВ проверку языков добавлена страница /trial.\n", "infra", ["Инфраструктура"], "internal", "draft", "test", None, None, tasks=["T132"],
        links=[link("pr", "zapusk_frontend", "90")], author=None, agent="импорт PR", revisions=[rev(7, "import", ago(hours=2), agent="импорт PR")],
    )
    review = rec(
        "u-r145", "Админка: раздел «Обновления платформы»", "Лента изменений платформы с картинками, фильтрами и импортом черновиков из PR.",
        "## Что нового\nРаздел «Обновления платформы» в админке.\n", "new", ["Админка"], "admins", "review", "admin", None, None, tasks=["T145"], author=CORE,
        revisions=[rev(8, "submit", ago(minutes=20), actor=CORE), rev(9, "create", ago(hours=1), actor=CORE)],
    )
    review["created_at"] = ago(hours=1)
    base = rec(
        "u-base", "Июнь–октябрь 2026: основа платформы", "Лаборатория, Студия, расчёты и первая версия ядра знаний — сводка 75 PR до нового дизайна.",
        "## Что вошло\n- Лаборатория: генерация моделей и PINN-расчёты.\n- Студия: просмотр STL и STEP.\n- Ядро знаний: первые 200 источников.\n", "infra", ["Лаборатория", "Студия", "Инфраструктура"], "users", "published", "prod", None,
        iso(datetime(2026, 10, 31, 18, 0, tzinfo=timezone.utc)), links=[link("pr", "zapusk", "1")], published_by=ROOT,
    )
    archived = rec(
        "u-old", "Старый вход по ссылке из письма", "Вход по одноразовой ссылке заменён на пароль и код.", "", "improve", ["Вход и аккаунт"], "users", "archived", "prod", None,
        iso(datetime(2026, 11, 20, 10, 0, tzinfo=timezone.utc)),
    )
    return {u["id"]: u for u in (t142, t143, t132, draft_agent, review, base, archived)}


def spec_card():
    """Черновик «ТЗ обновлено» v7.42, который правил человек; синк v7.43 не перезаписал его, а оставил предложение (admin_spec §6)."""
    proposal = "## Изменения в версии 7.42\n" + "\n".join(f"- Раздел 9.{i}: уточнены правила тарификации и журнал списаний для пункта {i}." for i in range(1, 9))
    return rec(
        "upd-spec-742", "ТЗ обновлено до 7.42", "Изменения в версии 7.42: кредиты и журнал — проверено", "## Изменения в версии 7.42\n- Тарификация через кредиты — правка вручную.",
        "improve", ["Админка"], "internal", "draft", "admin", "7.42", "2026-12-14T14:36:52Z", author=None, agent="синхронизация ТЗ",
        links=[{"kind": "commit", "repo": "gist:ddeff5e84dea5ee53c7321989c93835f", "ref": "8f5816a1b4801547b4e6a4cb820112cb0b7ff010", "url": "https://gist.github.com/Igor-Zapusk/ddeff5e84dea5ee53c7321989c93835f/8f5816a1b4801547b4e6a4cb820112cb0b7ff010"}],
        revisions=[
            rev("sc1", "spec_sync_conflict", ago(minutes=5), {
                "summary": ["Изменения в версии 7.42: кредиты и журнал — проверено", "Изменения в версии 7.42: 9 пунктов"],
                "body": ["## Изменения в версии 7.42\n- Тарификация через кредиты — правка вручную.", proposal],
                "spec_revision": ["8f5816a1b4801547b4e6a4cb820112cb0b7ff010", "b7e6d5c4b3a2918f7e6d5c4b3a2918f7e6d5c4b"],
            }, actor=None, agent="синхронизация ТЗ"),
            rev("sc0", "edit", ago(hours=1), {"summary": ["Изменения в версии 7.42: 8 пунктов", "Изменения в версии 7.42: кредиты и журнал — проверено"]}),
            rev("sc-1", "create", ago(hours=2), actor=None, agent="синхронизация ТЗ"),
        ],
    )


def initial_state(me):
    # notify=False — сервер до T157: в карточке нет notify_users/users_notified_at
    return {"updates": seed(), "me": me, "import": "ok", "seq": 0, "log": [], "notify": True, "broadcasts": []}


def _person(me):
    return {"id": me["user_id"], "email": me.get("email"), "name": me.get("name")}


def can(u, me):
    roles = set(me.get("roles") or [])
    sa = "superadmin" in roles
    own = u.get("author") and u["author"]["id"] == me["user_id"] and u["status"] in ("draft", "review")
    edit = sa or (bool(roles & {"core_engineer", "agent_owner"}) and bool(own))
    return {"edit": edit, "submit": edit and u["status"] == "draft", "publish": sa and u["status"] in ("draft", "review"), "archive": sa and u["status"] != "archived", "delete": sa}


def out_media(m):
    return {k: v for k, v in m.items() if not k.startswith("_")}


state_notify = [True]


def broadcast(state, u):
    """Рассылка platform.update: только audience=users, environment=prod, опубликована, с флагом и ещё не рассылалась"""
    if u["notify_users"] and u["audience"] == "users" and u["environment"] == "prod" and u["status"] == "published" and not u["users_notified_at"]:
        u["users_notified_at"] = iso(NOW + timedelta(minutes=state["seq"] + 1))
        state["broadcasts"].append(u["id"])


def out(u, me, detail=False):
    d = {k: v for k, v in u.items() if k not in ("body", "revisions", "media")}
    if not state_notify[0]:
        d.pop("notify_users", None)
        d.pop("users_notified_at", None)
    d["media"] = [out_media(m) for m in sorted(u["media"], key=lambda m: m["sort"])]
    d["preview"] = d["media"][0] if d["media"] else None
    d["can"] = can(u, me)
    if detail:
        d["body"] = u["body"]
        d["revisions"] = u["revisions"]
    return d


def parse_multipart(buf, ctype):
    m = re.search(r"boundary=(.+)", ctype or "")
    if not m or not buf:
        return {}, None
    boundary = ("--" + m.group(1).strip('"')).encode()
    fields, file = {}, None
    for part in buf.split(boundary)[1:]:
        if part.startswith(b"--"):
            break
        head, _, data = part.lstrip(b"\r\n").partition(b"\r\n\r\n")
        data = data[:-2] if data.endswith(b"\r\n") else data
        h = head.decode("utf-8", "replace")
        name = re.search(r'name="([^"]*)"', h)
        fname = re.search(r'filename="([^"]*)"', h)
        ct = re.search(r"Content-Type:\s*([^\r\n]+)", h, re.I)
        if fname:
            file = {"name": fname.group(1), "type": (ct.group(1).strip() if ct else ""), "data": data}
        elif name:
            fields[name.group(1)] = data.decode("utf-8", "replace")
    return fields, file


def install_updates(page, state):
    def ok(route, data, status=200):
        if data is None:
            return route.fulfill(status=204, body="")
        return route.fulfill(status=status, content_type="application/json", body=json.dumps(data, ensure_ascii=False))

    def err(route, status, code, message, **extra):
        return route.fulfill(status=status, content_type="application/json", body=json.dumps({"detail": {"code": code, "message": message, **extra}}, ensure_ascii=False))

    def touch(u, action, diff=None):
        state["seq"] += 1
        u["revisions"].insert(0, rev(f"n{state['seq']}", action, iso(NOW + timedelta(minutes=state["seq"])), diff, actor=_person(state["me"])))
        u["updated_at"] = iso(NOW + timedelta(minutes=state["seq"]))

    def handler(route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        method = req.method
        me = state["me"]
        roles = set(me.get("roles") or [])
        ctype = req.headers.get("content-type") or ""
        body = {}
        if req.post_data_buffer and "multipart" not in ctype:
            try:
                body = json.loads(req.post_data)
            except Exception:
                body = {}
        state["log"].append((method, path, q, body))
        state_notify[0] = state.get("notify", True)
        ups = state["updates"]
        creator = bool(roles & {"superadmin", "core_engineer", "agent_owner"})

        if path == "/admin/updates" and method == "GET":
            items = list(ups.values())
            for key in ("kind", "audience", "status"):
                if q.get(key):
                    items = [u for u in items if u[key] == q[key]]
            if q.get("area"):
                items = [u for u in items if q["area"] in u["areas"]]
            if q.get("task"):
                t = q["task"].upper()
                t = t if t.startswith("T") else "T" + t
                items = [u for u in items if t in u["tasks"]]
            elif q.get("q"):
                s = q["q"].lower()
                items = [u for u in items if s in (u["title"] + u["summary"] + u["body"]).lower()]
            if q.get("period_from"):
                items = [u for u in items if (u["released_at"] or u["created_at"])[:10] >= q["period_from"]]
            if not q.get("status"):
                items = [u for u in items if u["status"] != "archived"]
            work = sorted([u for u in items if u["status"] in ("draft", "review")], key=lambda u: u["created_at"], reverse=True)
            done = sorted([u for u in items if u["status"] not in ("draft", "review")], key=lambda u: u["released_at"] or "", reverse=True)
            items = work + done
            page_n, size = int(q.get("page", 1)), min(100, int(q.get("page_size", 20)))
            return ok(route, {"items": [out(u, me) for u in items[(page_n - 1) * size: page_n * size]], "total": len(items), "page": page_n, "page_size": size})

        if path == "/admin/updates" and method == "POST":
            if not creator:
                return err(route, 403, "forbidden", "Недостаточно прав")
            if not (body.get("title") or "").strip():
                return err(route, 422, "validation_error", "Заполните заголовок")
            state["seq"] += 1
            uid = f"u-new{state['seq']}"
            u = rec(uid, body["title"], body.get("summary") or "", body.get("body") or "", body.get("kind") or "improve", body.get("areas") or [], body.get("audience") or "users", "draft",
                    body.get("environment") or "prod", body.get("version"), None, body.get("tasks") or [], body.get("tz_refs") or [], body.get("links") or [], author=_person(me))
            u["created_at"] = u["updated_at"] = iso(NOW + timedelta(minutes=state["seq"]))
            ups[uid] = u
            touch(u, "create")
            return ok(route, out(u, me, True), 201)

        if path == "/admin/updates/import-prs" and method == "POST":
            if not creator:
                return err(route, 403, "forbidden", "Недостаточно прав")
            if state["import"] == "503":
                return err(route, 503, "github_token_missing", "Не задан GITHUB_TOKEN")
            if state["import"] == "ok":
                state["import"] = "again"
                u = rec("u-d93", "Админка: кольца вкладок (PR #93)", "Черновик из PR #93.", "", "fix", ["Админка"], "admins", "draft", "test", None, None, ["T143"],
                        links=[link("pr", "zapusk_frontend", "93")], author=None, agent="импорт PR", revisions=[rev("imp", "import", iso(NOW), agent="импорт PR")])
                ups[u["id"]] = u
                return ok(route, {"created": 1, "merged": 1, "released": 2, "skipped": 164, "errors": []})
            return ok(route, {"created": 0, "merged": 0, "released": 0, "skipped": 167, "errors": []})

        m = re.fullmatch(r"/admin/updates/([^/]+)(?:/(submit|publish|archive|media|notify-users)(?:/([^/]+)(/thumb)?)?)?", path)
        if not m:
            return err(route, 404, "not_found", "Не найдено")
        uid, act, mid, thumb = m.groups()
        u = ups.get(uid)
        if not u:
            return err(route, 404, "not_found", "Запись не найдена")
        rights = can(u, me)

        if act is None and method == "GET":
            return ok(route, out(u, me, True))
        if act is None and method == "PATCH":
            if not rights["edit"]:
                return err(route, 403, "forbidden", "Править может автор или суперадминистратор")
            diff = {}
            for k, v in body.items():
                if k in u and u[k] != v and k not in ("id", "status", "media", "revisions"):
                    diff[k] = [u[k], v]
                    u[k] = v
            if diff:
                touch(u, "edit", diff)
            return ok(route, out(u, me, True))
        if act is None and method == "DELETE":
            if "superadmin" not in roles:
                return err(route, 403, "forbidden", "Удалять может только суперадминистратор")
            del ups[uid]
            return ok(route, None)
        if act == "submit":
            if not rights["edit"]:
                return err(route, 403, "forbidden", "Недостаточно прав")
            missing = [k for k in ("title", "summary") if not u[k].strip()] + ([] if u["areas"] else ["areas"])
            if missing:
                return err(route, 422, "update_incomplete", "Заполните обязательные поля", missing=missing)
            u["status"] = "review"
            touch(u, "submit", {"status": ["draft", "review"]})
            warnings = ["no_media"] if u["kind"] in ("new", "improve") and u["audience"] == "users" and not u["media"] else []
            return ok(route, {**out(u, me, True), "warnings": warnings})
        if act == "publish":
            if "superadmin" not in roles:
                return err(route, 403, "forbidden", "Публикует только суперадминистратор")
            old = u["status"]
            u["status"] = "published"
            u["released_at"] = body.get("released_at") or u["released_at"] or iso(NOW + timedelta(minutes=state["seq"] + 1))
            u["published_at"] = u["released_at"]
            u["published_by"] = _person(me)
            touch(u, "publish", {"status": [old, "published"]})
            if body.get("notify_users") and state.get("notify", True):
                u["notify_users"] = True
            if state.get("notify", True):
                broadcast(state, u)
            return ok(route, out(u, me, True))
        if act == "notify-users" and method == "PUT" and state.get("notify", True):
            if "superadmin" not in roles:
                return err(route, 403, "forbidden", "Только суперадминистратор")
            if u["audience"] != "users":
                return err(route, 422, "audience_not_users", "Запись не для пользователей")
            u["notify_users"] = bool(body.get("notify_users"))
            broadcast(state, u)
            return ok(route, out(u, me, True))
        if act == "archive":
            if "superadmin" not in roles:
                return err(route, 403, "forbidden", "Только суперадминистратор")
            touch(u, "archive", {"status": [u["status"], "archived"]})
            u["status"] = "archived"
            return ok(route, out(u, me, True))

        # media
        if mid is None and method == "POST":
            if not rights["edit"]:
                return err(route, 403, "forbidden", "Недостаточно прав")
            fields, f = parse_multipart(req.post_data_buffer, ctype)
            if not f:
                return err(route, 422, "invalid_media", "Картинка: PNG, JPEG, WEBP или GIF")
            if len(u["media"]) >= 10:
                return err(route, 409, "media_limit", "Не больше 10 картинок")
            if len(f["data"]) > MAX_BYTES:
                return err(route, 413, "media_too_large", "Картинка больше 5 МБ")
            if f["type"] not in MEDIA_TYPES or "broken" in f["name"]:
                return err(route, 422, "invalid_media", "Картинка: PNG, JPEG, WEBP или GIF")
            state["seq"] += 1
            mm = media(uid, f"m-n{state['seq']}", fields.get("caption", ""), fields.get("role") or "screen", len(u["media"]), f["data"], 0, 0)
            mm["mime"] = f["type"]
            mm["_name"] = f["name"]
            u["media"].append(mm)
            touch(u, "media_add", {"media": [None, mm["caption"]]})
            return ok(route, out_media(mm), 201)
        mm = next((x for x in u["media"] if x["id"] == mid), None)
        if not mm:
            return err(route, 404, "not_found", "Картинка не найдена")
        if method == "GET":
            return route.fulfill(status=200, body=mm["_data"], headers={"Content-Type": mm["mime"]})
        if method == "PATCH":
            for k in ("caption", "role", "sort"):
                if k in body:
                    mm[k] = body[k]
            touch(u, "media_edit")
            return ok(route, out_media(mm))
        if method == "DELETE":
            u["media"].remove(mm)
            touch(u, "media_delete")
            return ok(route, None)
        return err(route, 405, "method_not_allowed", "Метод не поддерживается")

    page.route(re.compile(r".*/api/admin/updates.*"), handler)


def clone(state):
    return copy.deepcopy(state)
