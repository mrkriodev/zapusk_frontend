"""Мок API вкладки «ТЗ» (zapusk docs/contracts/admin_spec.md, раздел 5): текущая ревизия, список, ревизия по sha,
diff по разделам (difflib, как на сервере), ручная синхронизация с исходами stored / not_modified / ошибками.

Текст ТЗ — синтетический: реальный gist секретный, а репозиторий фронта публичный. Структура как у ТЗ:
# заголовок и «Версия X.YY», история «### Изменения в версии …» (её больше 150 КБ — проверка деления страниц),
разделы ## с ### и ####, таблицы, вложенные списки, формулы \\( \\) и \\[ \\], ссылки на якоря, `код`.
"""
import difflib
import json
import re
from urllib.parse import parse_qs, urlparse

GIST = "ddeff5e84dea5ee53c7321989c93835f"


def anchor(title, seen):
    """Якорь по правилу GitHub (раздел 4 контракта): повторы — -1, -2"""
    base = re.sub(r"[^\w\- ]", "", title.strip().lower()).replace(" ", "-")
    n = seen.get(base, 0)
    seen[base] = n + 1
    return base if n == 0 else f"{base}-{n}"


def changelog(version_idx):
    """История изменений: свежие версии сверху; старые пункты длинные, чтобы раздел # был больше 150 КБ"""
    out = []
    for v in range(version_idx, 0, -1):
        ver = f"7.{v:02d}"
        out.append(f"### Изменения в версии {ver}\n")
        if v == 42:
            out.append("- **Кредиты: журнал и сверка в админке [на test, версия 7.42].** Резерв, списание и возврат одного запуска — одной строкой; см. раздел [9.2 Тарификация через кредиты](#92-тарификация-через-кредиты-доп-версия-742).")
            out.append("- **Актуальное ТЗ в админке.** Вкладка «ТЗ» в «Обновлениях платформы»: оглавление, поиск, ревизии и сравнение.")
            out.append("  - синхронизация с gist раз в час, без внешнего ИИ;")
            out.append("  - кнопка «Синхронизировать сейчас» — только superadmin.")
        elif v == 43:
            out.append("- **Проект: роли участников [в ТЗ, версия 7.43].** Владелец, редактор, наблюдатель; права — в разделе 9.6.")
        else:
            for k in range(1, 9):
                out.append(f"- **Пункт {k} версии {ver}.** " + ("Подробное описание изменения: что сделано, где видно и как проверить, со ссылками на задачи T1{v:02d}{k} и PR. " * 6).strip())
        out.append("")
    return out


def spec_text(version):
    """Текст ТЗ версии 7.41, 7.42 или 7.43"""
    n = int(version.split(".")[1])
    lines = [
        "# ЗАПУСК — функциональное описание платформы",
        "",
        f"Версия {version} · 14 декабря 2026 · рабочий документ",
        "",
        *changelog(n),
        "## 0. Принятые решения (версия 6.94)",
        "",
        "| № | Вопрос | Решение | Где отражено |",
        "|---|---|---|---|",
        "| 1 | Отрасли | Аэрокосмос, энергетика, медицина | Разделы 7.2, 13 |",
        "| 2 | Ответственность платформы | Платформа — посредник; приёмка по паспорту изделия | Раздел 7.3 |",
        "| 61 | Типы аккаунтов | Личный, бюро, компания | Раздел 9.4 |" if n >= 42 else "| 61 | Типы аккаунтов | Личный и компания | Раздел 9.4 |",
        "",
        "## 1. Ключевые принципы",
        "",
        "1. Инженер получает изделие, а не модель: расчёт, геометрия и производство связаны.",
        "2. Физика проверяется детерминированно, без «на глаз».",
        "3. Каждое действие агента имеет уровень риска (раздел [10.3](#103-уровни-риска-действий)).",
        "",
        "## 4. Ядро знаний — core.zapusk.io [Игорь]",
        "",
        "### 4.3 Физическое вычислительное ядро [БТ п. 4.1]",
        "",
        "Тяга идеального сопла считается по формуле \\(F = \\dot m\\, v_e + (p_e - p_a) A_e\\), удельный импульс — \\(I_{sp} = F / (\\dot m g_0)\\).",
        "",
        "\\[ c^* = \\frac{p_c A_t}{\\dot m} \\]",
        "",
        "#### Допуски расчёта",
        "",
        "- Расхождение с эталоном HYPROB — не больше 5 %." if n >= 42 else "- Расхождение с эталоном HYPROB — не больше 8 %.",
        "- Температура стенки `Tw` задаётся профилем:",
        "  - для охлаждаемой камеры — по каналам;",
        "  - для неохлаждаемой — по излучению.",
        "",
        "## 9. Личный кабинет [Игорь]",
        "",
        "### 9.1 Тарифы [Игорь, тарифы v2 на сервере, версия 7.20]",
        "",
        "| Тариф | Цена, ₽/мес | Кредиты | Генерации |",
        "|---|---:|---:|---|",
        "| Старт | 0 | 100 | 3 в сутки |",
        "| Инженер | 2 900 | 3 000 | без лимита |",
        "| Бюро | 19 000 | 25 000 | без лимита, 5 мест |" if n >= 42 else "| Бюро | 17 000 | 20 000 | без лимита, 5 мест |",
        "",
        "### 9.2 Тарификация через кредиты [Доп., версия 6.45]" if n < 42 else "### 9.2 Тарификация через кредиты [Доп., версия 7.42]",
        "",
        "Кредит — единица оплаты вычислений. Запуск сначала резервирует оценку, затем списывает факт, остаток резерва возвращается.",
        "",
        *([
            "- Журнал всех счетов и сверка — в админке, раздел «Кредиты».",
            "- Начисление и корректировка — с причиной и кодом 2FA.",
        ] if n >= 42 else ["- Журнал — позже."]),
        "",
        *([
            "### 9.6 Проект — совместное пространство участников [Игорь, версия 7.43]",
            "",
            "- Владелец приглашает участников по почте; роли: владелец, редактор, наблюдатель.",
            "",
        ] if n >= 43 else []),
        "## 10. ИИ-агенты: пользователи и сотрудники платформы [Доп.]",
        "",
        "### 10.3 Уровни риска действий",
        "",
        "| Уровень | Пример | Подтверждение |",
        "|---|---|---|",
        "| 0 | чтение | нет |",
        "| 2 | черновик карточки | человек публикует |",
        "| 4 | выплата | двое людей |",
        "",
        *([] if n >= 42 else ["## 11. Расчёты и выплаты [Доп.]", "", "- Выплаты производителям — раз в неделю.", ""]),
        "## 12. Сквозные требования",
        "",
        "### 12.3 Прочее [Доп.]",
        "",
        "- nginx: `try_files $uri $uri/index.html /spa.html` — одиночный «$» в коде не формула.",
        "- Ссылка наружу: https://github.com/mrkriodev/zapusk/pull/230.",
        "",
    ]
    return "\n".join(lines)


def parse(md):
    toc, changes, seen = [], [], {}
    fence = False
    lines = md.split("\n")
    for i, l in enumerate(lines):
        if l.startswith("```"):
            fence = not fence
        m = None if fence else re.match(r"^(#{1,4})\s+(.+?)\s*$", l)
        if m:
            a = anchor(m.group(2), seen)
            toc.append({"level": len(m.group(1)), "title": m.group(2), "anchor": a, "line": i + 1})
            cv = re.match(r"^#{2,4} Изменения в версии (\d+\.\d+)", l)
            if cv:
                items, j = [], i + 1
                while j < len(lines) and not lines[j].startswith("#"):
                    if lines[j].startswith(("- ", "* ")):
                        items.append(lines[j])
                    elif lines[j].startswith("  ") and items:
                        items[-1] += "\n" + lines[j]
                    j += 1
                changes.append({"version": cv.group(1), "anchor": a, "items": items})
    return toc, changes


def sections(md):
    """Разделы по заголовкам; ключ — путь заголовков без пометок [..]"""
    out, path, cur = [], [], None
    seen = {}
    for l in md.split("\n"):
        m = re.match(r"^(#{1,6})\s+(.+?)\s*$", l)
        if m:
            lvl, title = len(m.group(1)), m.group(2)
            clean = re.sub(r"\s+", " ", re.sub(r"\[[^\]]*\]", "", title)).strip()
            path = [p for p in path if p[0] < lvl] + [(lvl, clean)]
            cur = {"key": " / ".join(p[1] for p in path), "title": title, "anchor": anchor(title, seen), "lines": []}
            out.append(cur)
        elif cur is not None:
            cur["lines"].append(l)
    return out


def diff(md_from, md_to):
    a = {s["key"]: s for s in sections(md_from)}
    b = sections(md_to)
    res, plus_all, minus_all = [], 0, 0
    keys_b = {s["key"] for s in b}
    for s in b:
        old = a.get(s["key"])
        if old is None:
            res.append({"status": "added", "key": s["key"], "title": s["title"], "title_from": None, "anchor": s["anchor"], "anchor_from": None,
                        "plus": len(s["lines"]), "minus": 0, "hunks": [{"op": "add", "lines": s["lines"]}], "truncated": False})
            plus_all += len(s["lines"])
            continue
        if old["lines"] == s["lines"] and old["title"] == s["title"]:
            continue
        sm = difflib.SequenceMatcher(a=old["lines"], b=s["lines"], autojunk=False)
        hunks, plus, minus = [], 0, 0
        ops = sm.get_opcodes()
        for k, (tag, i1, i2, j1, j2) in enumerate(ops):
            if tag == "equal":
                seg = old["lines"][i1:i2]
                head = seg[:2] if k > 0 else []
                tail = seg[-2:] if k < len(ops) - 1 else []
                if len(seg) <= 4 and k > 0 and k < len(ops) - 1:
                    hunks.append({"op": "eq", "lines": seg})
                    continue
                if head:
                    hunks.append({"op": "eq", "lines": head})
                skipped = len(seg) - len(head) - len(tail)
                if skipped > 0:
                    hunks.append({"op": "skip", "count": skipped})
                if tail:
                    hunks.append({"op": "eq", "lines": tail})
            else:
                if i2 > i1:
                    hunks.append({"op": "del", "lines": old["lines"][i1:i2]})
                    minus += i2 - i1
                if j2 > j1:
                    hunks.append({"op": "add", "lines": s["lines"][j1:j2]})
                    plus += j2 - j1
        plus_all += plus
        minus_all += minus
        res.append({"status": "changed", "key": s["key"], "title": s["title"], "title_from": old["title"], "anchor": s["anchor"], "anchor_from": old["anchor"],
                    "plus": plus, "minus": minus, "hunks": hunks, "truncated": False})
    for key, s in a.items():
        if key not in keys_b:
            res.append({"status": "removed", "key": key, "title": s["title"], "title_from": s["title"], "anchor": None, "anchor_from": s["anchor"],
                        "plus": 0, "minus": len(s["lines"]), "hunks": [{"op": "del", "lines": s["lines"]}], "truncated": False})
            minus_all += len(s["lines"])
    summary = {k: sum(1 for x in res if x["status"] == k) for k in ("added", "removed", "changed")}
    summary.update(lines_plus=plus_all, lines_minus=minus_all)
    return res, summary


def make_rev(version, sha, gist_at, synced_at, update_id=None, prev_md=None, card_sync=None):
    md = spec_text(version)
    toc, changes = parse(md)
    return {
        "revision_id": sha, "short": sha[:7], "version": version, "file_name": f"ZAPUSK_funkcionalnoe_opisanie_v{version}.md",
        "sha256": "e3b0" + sha[:60], "size": len(md.encode()), "lines": md.count("\n") + 1,
        "gist_updated_at": gist_at, "synced_at": synced_at, "is_current": False,
        "gist_url": f"https://gist.github.com/Igor-Zapusk/{GIST}/{sha}", "update_id": update_id, "card_sync": card_sync,
        "sections_changed": None if prev_md is None else len(diff(prev_md, md)[0]),
        "changes_count": len(changes[0]["items"]) if changes else 0,
        "toc": toc, "changes": changes,
        "decisions": [{"n": "1", "question": "Отрасли", "decision": "Аэрокосмос, энергетика, медицина", "where": "Разделы 7.2, 13"}],
        "content_md": md,
    }


def initial_spec(me, empty=False, last_error=None, enabled=True):
    r40 = make_rev("7.41", "1c0ffee0d15ea5e5" * 2 + "abcd1234", "2026-12-13T09:12:00Z", "2026-12-13T10:00:03Z")
    r41 = make_rev("7.41", "2b5e1d0c9a8f7e6d" * 2 + "0f0f0f0f", "2026-12-13T18:40:00Z", "2026-12-13T19:00:02Z", prev_md=r40["content_md"])
    r41["sections_changed"] = 0
    r42 = make_rev("7.42", "8f5816a1b4801547b4e6a4cb820112cb0b7ff010", "2026-12-14T14:36:52Z", "2026-12-15T13:00:04Z", update_id="upd-spec-742", prev_md=r41["content_md"], card_sync="created")
    revs = [] if empty else [r42, r41, r40]
    if revs:
        revs[0]["is_current"] = True
    return {
        "me": me, "revs": revs, "calls": [], "posts": [], "sync_next": "stored",
        "sync": {"enabled": enabled, "interval_s": 3600, "last_success_at": None if empty else "2026-12-15T13:00:04Z",
                 "checked_at": "2026-12-15T13:00:04Z", "last_error": last_error, "last_error_at": "2026-12-15T13:00:04Z" if last_error else None,
                 "retry_after": "2026-12-15T14:00:00Z" if last_error == "rate_limited" else None},
    }


def item(r):
    return {k: r[k] for k in ("revision_id", "short", "version", "gist_updated_at", "synced_at", "sha256", "size", "is_current", "update_id", "card_sync", "sections_changed", "changes_count")}


def find(state, rev):
    return next((r for r in state["revs"] if r["revision_id"].startswith(rev) and len(rev) >= 7), None)


def install_spec(page, state):
    def handler(route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        okr = lambda d, s=200: route.fulfill(status=s, content_type="application/json", body=json.dumps(d, ensure_ascii=False))
        err = lambda s, code, msg, **extra: route.fulfill(status=s, content_type="application/json", body=json.dumps({"detail": {"code": code, "message": msg, **extra}}, ensure_ascii=False))
        state["calls"].append((req.method, path, q))
        roles = set(state["me"].get("roles") or [])
        if path == "/admin/spec" and req.method == "GET":
            cur = state["revs"][0] if state["revs"] else None
            return okr({"revision": cur, "sync": state["sync"]})
        if path == "/admin/spec/revisions" and req.method == "GET":
            items = state["revs"]
            if q.get("before"):
                items = [r for r in items if r["gist_updated_at"] < q["before"]]
            limit = int(q.get("limit", 50))
            page_items = items[:limit]
            nb = page_items[-1]["gist_updated_at"] if len(items) > limit else None
            return okr({"items": [item(r) for r in page_items], "next_before": nb, "sync": state["sync"]})
        m = re.match(r"^/admin/spec/revisions/([^/]+)$", path)
        if m and req.method == "GET":
            r = find(state, m.group(1))
            if not r:
                return err(404, "spec_revision_not_found", "Ревизия не найдена")
            return okr({"revision": r, "sync": state["sync"]})
        if path == "/admin/spec/diff" and req.method == "GET":
            a = find(state, q.get("from", ""))
            b = find(state, q["to"]) if q.get("to") else state["revs"][0]
            if not a or not b:
                return err(404, "spec_revision_not_found", "Ревизия не найдена")
            secs, summary = diff(a["content_md"], b["content_md"]) if a is not b else ([], {"added": 0, "removed": 0, "changed": 0, "lines_plus": 0, "lines_minus": 0})
            return okr({"from": {"revision_id": a["revision_id"], "version": a["version"]}, "to": {"revision_id": b["revision_id"], "version": b["version"]},
                        "summary": summary, "sections": secs, "truncated": False})
        if path == "/admin/spec/sync" and req.method == "POST":
            state["posts"].append((path, json.loads(req.post_data or "{}")))
            if "superadmin" not in roles:
                return err(403, "forbidden", "Нет доступа")
            nxt = state["sync_next"]
            if nxt == "disabled":
                return err(409, "spec_sync_disabled", "Синхронизация выключена")
            if nxt == "busy":
                return err(409, "spec_sync_busy", "Синхронизация уже идёт")
            if nxt == "rate":
                return err(429, "spec_rate_limited", "Лимит GitHub", retry_after=1800)
            if nxt == "unavailable":
                return err(502, "spec_source_unavailable", "Gist недоступен", reason="unavailable")
            state["sync"]["checked_at"] = "2026-12-15T13:30:00Z"
            if nxt == "not_modified" or not state["revs"]:
                return okr({"status": "not_modified", "revision": item(state["revs"][0]) if state["revs"] else None, "version": None, "created_update_id": None, "backfilled": [], "sync": state["sync"]})
            prev = state["revs"][0]
            if nxt == "conflict":
                # правка той же версии 7.42: карточку правил человек → предложение в её истории (admin_spec §6)
                new = make_rev("7.42", "b7e6d5c4b3a2918f7e6d5c4b3a2918f7e6d5c4b", "2026-12-15T13:20:00Z", "2026-12-15T13:30:01Z", update_id="upd-spec-742", prev_md=prev["content_md"], card_sync="conflict")
                prev["is_current"] = False
                new["is_current"] = True
                state["revs"].insert(0, new)
                state["sync_next"] = "not_modified"
                return okr({"status": "stored", "revision": item(new), "version": None, "created_update_id": None, "backfilled": [], "sync": state["sync"]})
            new = make_rev("7.43", "a4c3b2e1f0d9c8b7a6f5e4d3c2b1a0f9e8d7c6b5", "2026-12-15T13:20:00Z", "2026-12-15T13:30:01Z", update_id="upd-spec-743", prev_md=prev["content_md"], card_sync="created")
            prev["is_current"] = False
            new["is_current"] = True
            state["revs"].insert(0, new)
            state["sync"]["last_success_at"] = "2026-12-15T13:30:01Z"
            state["sync_next"] = "not_modified"
            return okr({"status": "stored", "revision": item(new), "version": "7.43", "created_update_id": "upd-spec-743", "backfilled": [], "sync": state["sync"]})
        return route.fallback()

    page.route(re.compile(r".*/api/admin/spec.*"), handler)
