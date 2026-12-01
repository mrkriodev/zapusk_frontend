"""Моки админ-разделов Моделплейса (T45): опубликованные, запросы на покупку, лицензии, превью ревизий,
поля каталога в карточке модерации. Формы — по modelplace-api-shapes.json от бэкенда.

Подключается в mock_api.install_mocks перед mock_moderation: handle(...) возвращает None, если путь не наш.
"""
import copy
import re
from pathlib import Path

import mock_moderation as mm

NOW, iso, ago = mm.NOW, mm.iso, mm.ago
ASSETS = Path("/tmp/mp_assets")

A1 = {"user_id": "u-501", "email": "irina.belova@rocketlab.ru", "name": "Ирина Белова"}
A2 = {"user_id": "u-502", "email": "kafedra202@mai.ru", "name": None}
A3 = {"user_id": "u-503", "email": "p.orlov@zapusk.io", "name": "Павел Орлов"}
B1 = {"user_id": "u-601", "email": "buyer@techno-soplo.ru", "name": "Дмитрий Ершов"}
B2 = {"user_id": "u-602", "email": "lab@spbstu.ru", "name": "Лаборатория СПбПУ"}


def prev(rid, status="ready", tri=1152):
    return {"status": status, "mesh_url": f"/v1/admin/modelplace/revisions/{rid}/preview.stl", "png_url": f"/v1/admin/modelplace/revisions/{rid}/preview.png", "triangles": tri if status == "ready" else None}


def listing(lid, title, author, cat, lic, price, views, reqs, days, asset, **kw):
    d = {"id": lid, "conversation_id": f"c-{lid}", "title": title, "author": author, "agent_name": None, "status": "published", "category": cat,
         "license": lic, "price_rub": price, "views": views, "purchase_requests": reqs, "published_at": ago(days=days), "lre_label": False,
         "export_class": None, "catalog_visible": True, "hidden_reason": None, "unpublished_at": None, "unpublish_reason_code": None,
         "unpublish_comment": None, "preview": prev(f"r-{lid}"), "_asset": asset}
    d.update(kw)
    return d


def _listings():
    return [
        listing("mp-chamber", "Камера сгорания ЖРД 2 кН, кислород-керосин", A1, "engine_chamber", "commercial", 48000, 412, 2, 3, "chamber", lre_label=True),
        listing("mp-nozzle", "Сопло Лаваля 1:16 для учебного двигателя", A2, "nozzle", "personal", 0, 268, 1, 7, "nozzle", lre_label=True, status="pending"),
        listing("mp-bracket", "Кронштейн крепления агрегата, 50 кг", A3, "bracket", "commercial", 3900, 155, 0, 11, "bracket", agent_name="Конструктор-1"),
        listing("mp-manifold", "Коллектор форсунок кольцевой, 8 отводов", A1, "manifold", "personal", 21000, 201, 1, 15, "manifold", lre_label=True, preview=prev("r-mp-manifold", "missing")),
        listing("mp-tna", "Крыльчатка ТНА с валом, 30 000 об/мин", A1, "turbopump", "commercial", 56000, 179, 0, 19, "turbopump", lre_label=True,
                catalog_visible=False, hidden_reason="export_controlled", export_class="controlled"),
        listing("mp-hx", "Теплообменник трубчатый 20 каналов", A3, "heat_exchanger", "exclusive", 34000, 88, 0, 23, "hx", status="unpublished",
                catalog_visible=False, hidden_reason="unpublished", unpublished_at=ago(days=1), unpublish_reason_code="rights_claim",
                unpublish_comment="Правообладатель прислал чертежи 2019 года, модель совпадает с ними."),
    ]


def _requests():
    return [
        {"id": "pr-7a1c3e", "listing_id": "mp-chamber", "listing_title": "Камера сгорания ЖРД 2 кН, кислород-керосин", "revision_id": "r-mp-chamber", "buyer": B1, "author": A1,
         "license": "commercial", "units": 10, "comment": "Нужна для стендовых испытаний в январе, изготовим на своём SLM-принтере.", "status": "new", "admin_comment": None,
         "created_at": ago(hours=3), "updated_at": ago(hours=3)},
        {"id": "pr-5b2d90", "listing_id": "mp-chamber", "listing_title": "Камера сгорания ЖРД 2 кН, кислород-керосин", "revision_id": "r-mp-chamber", "buyer": B2, "author": A1,
         "license": "commercial", "units": 1, "comment": None, "status": "contacted", "admin_comment": "Автор ответил покупателю через платформу",
         "created_at": ago(days=2), "updated_at": ago(days=1)},
        {"id": "pr-3e9f12", "listing_id": "mp-manifold", "listing_title": "Коллектор форсунок кольцевой, 8 отводов", "revision_id": "r-mp-manifold", "buyer": B1, "author": A1,
         "license": "personal", "units": 4, "comment": "Четыре штуки для учебной группы.", "status": "closed", "admin_comment": "Сделка состоялась вне платформы",
         "created_at": ago(days=6), "updated_at": ago(days=4)},
        {"id": "pr-1d4a77", "listing_id": "mp-nozzle", "listing_title": "Сопло Лаваля 1:16 для учебного двигателя", "revision_id": "r-mp-nozzle", "buyer": B2, "author": A2,
         "license": "personal", "units": 2, "comment": "Передумали", "status": "cancelled", "admin_comment": None, "created_at": ago(days=8), "updated_at": ago(days=8)},
    ]


LIC_T = {
    "personal": ("Личное использование", "Personal use", "个人使用"),
    "commercial": ("Коммерческое использование", "Commercial use", "商业使用"),
    "exclusive": ("Исключительные права", "Exclusive rights", "独占权利"),
}
LIC_B = {
    "personal": "Проект условий, до утверждения юристом. Неисключительная лицензия на использование модели в личных некоммерческих целях: просмотр, изучение и изготовление изделий для себя в пределах количества, указанного автором. Нельзя продавать изделия, передавать файлы модели третьим лицам и публиковать их.",
    "commercial": "Покупатель может изготавливать и продавать изделия по модели без ограничения количества, в том числе заказывать серию на Фабрике. Перепродавать сами файлы модели нельзя. Права автора сохраняются.",
    "exclusive": "Автор передаёт покупателю исключительное право на модель. После сделки модель снимается с публикации, автор больше не может её продавать.",
}


def _licenses():
    out = []
    for i, (c, t) in enumerate(LIC_T.items()):
        out.append({"code": c, "title_ru": t[0], "title_en": t[1], "title_zh": t[2], "body_ru": LIC_B[c], "body_en": "Draft terms, pending legal approval. " + t[1] + ".", "body_zh": "条款草案，待法务审核。",
                    "version": 2 if c == "commercial" else 1, "is_draft": c != "commercial", "updated_at": ago(days=12 - i * 3), "updated_by_email": "admin@zapusk.io" if c == "commercial" else None})
    return out


UNPUBLISH_REASONS = [
    {"code": "rights_claim", "kind": "unpublish", "text_ru": "Поступила обоснованная претензия правообладателя.", "text_en": "A justified claim from a rights holder was received.", "text_zh": "收到权利人的合理投诉。", "rule_ref": "ТЗ 12.6, права на модели", "active": True, "sort": 110},
    {"code": "author_request", "kind": "unpublish", "text_ru": "Снято по просьбе автора.", "text_en": "Removed at the author's request.", "text_zh": "应作者要求下架。", "rule_ref": "ТЗ 6, Моделплейс", "active": True, "sort": 120},
    {"code": "listing_outdated", "kind": "unpublish", "text_ru": "Карточка устарела или не соответствует модели.", "text_en": "The listing is outdated or does not match the model.", "text_zh": "商品信息已过时或与模型不符。", "rule_ref": "ТЗ 6, Моделплейс", "active": True, "sort": 130},
    {"code": "rules_violation", "kind": "unpublish", "text_ru": "Нарушены правила платформы.", "text_en": "The platform rules were violated.", "text_zh": "违反平台规则。", "rule_ref": "Правила платформы", "active": True, "sort": 140},
]

# Поля каталога для ревизий модерации (по id заявки)
CATALOG = {
    "lst-1042": {"category": "engine_chamber", "summary": "Регенеративное охлаждение, 34 канала, под SLM без поддержек в каналах", "tags": ["SLM", "Inconel 718", "ЖРД"],
                 "tech_specs": {"material": "Inconel 718", "technology": "slm", "dims_mm": {"x": 80.0, "y": 80.0, "z": 180.0}, "mass_g": 1240, "volume_cm3": 158.4,
                                "purpose": "Стендовые огневые испытания", "recommended_tech": ["slm", "cnc"],
                                "params": [{"key": "Pc_MPa", "label": None, "value": 2.5, "unit": "MPa"}, {"key": "thrust_N", "label": "Тяга", "value": 2000, "unit": "N"}]},
                 "distribution": {"factory_serial_allowed": True, "max_units": None, "modification_allowed": True, "attribution_required": False, "resale_forbidden": True, "territory": "world", "term": "perpetual", "notes": "Для лётных изделий — согласовать с автором."},
                 "lre_label": True, "_preview": "missing", "_asset": "chamber"},
    "lst-1046": {"category": "manifold", "summary": "Равномерная раздача по 12 форсункам, фланец 6 мм", "tags": ["коллектор", "SLM"],
                 "tech_specs": {"material": "Inconel 625", "technology": "slm", "dims_mm": {"x": 138.0, "y": 138.0, "z": 48.0}, "mass_g": 690, "volume_cm3": 81.2, "purpose": "Смесительная головка", "recommended_tech": ["slm"], "params": [{"key": "n", "label": "Число отводов", "value": 12, "unit": ""}]},
                 "distribution": {"factory_serial_allowed": False, "max_units": 5, "modification_allowed": True, "attribution_required": True, "resale_forbidden": True, "territory": "ru", "term": "years:3", "notes": ""},
                 "lre_label": True, "_preview": "ready", "_asset": "manifold"},
    # опубликованная модель, у которой превью не собралось — для кнопки «Собрать превью»
    "lst-1030": {"category": "other", "summary": "Тестовый куб для настройки принтера", "tags": ["калибровка"],
                 "tech_specs": {"material": "AlSi10Mg", "technology": "slm", "dims_mm": {"x": 20.0, "y": 20.0, "z": 20.0}, "mass_g": 21.6, "volume_cm3": 8.0, "purpose": None, "recommended_tech": ["slm"], "params": []},
                 "distribution": {"factory_serial_allowed": False, "max_units": 1, "modification_allowed": True, "attribution_required": True, "resale_forbidden": True, "territory": "ru", "term": "perpetual", "notes": None},
                 "lre_label": False, "_preview": "missing", "_asset": "bracket"},
}

STATE = {}


def reset():
    STATE.clear()
    STATE.update(listings=_listings(), requests=_requests(), licenses=_licenses(), built=set(), audit=[])


reset()

_orig_detail = mm.detail


def detail(l, me):
    d = _orig_detail(l, me)
    extra = CATALOG.get(l["id"])
    if not extra:
        return d
    d = copy.deepcopy(d)
    fields = {k: v for k, v in extra.items() if not k.startswith("_")}
    for key in ("current", "published"):
        r = d.get(key)
        if r:
            st = "ready" if (extra["_preview"] == "ready" or l["id"] in STATE["built"]) else extra["_preview"]
            r.update(fields, lite_preview=prev(f"{l['id']}-{r['n']}", st, 1152))
    for r in d.get("revisions") or []:
        if r["n"] == d["current"]["n"]:
            r.update(fields)
    return d


mm.detail = detail


def _asset_for(rid):
    for l in STATE["listings"]:
        if rid == f"r-{l['id']}":
            return l["_asset"]
    for lid, ex in CATALOG.items():
        if rid.startswith(lid):
            return ex["_asset"]
    return "bracket"


def public(l):
    return {k: v for k, v in l.items() if not k.startswith("_")}


def handle(path, method, q, body, me, ok, err, raw):
    """Возвращает True, если ответили сами, иначе None."""
    res = _handle(path, method, q, body, me, ok, err, raw)
    return None if res is NOT_OURS else True


NOT_OURS = object()


def _handle(path, method, q, body, me, ok, err, raw):
    g = lambda k: (q.get(k) or [""])[0]
    roles = set(me["roles"])
    write = bool(roles & {"superadmin", "moderator"})

    if path == "/admin/moderation/reasons" and method == "GET" and g("kind") in ("unpublish", "all"):
        base = [] if g("kind") == "unpublish" else mm.STATE["reasons"]
        return ok({"items": base + UNPUBLISH_REASONS})

    m = re.fullmatch(r"/admin/modelplace/revisions/([^/]+)/preview\.(png|stl)", path)
    if m:
        f = ASSETS / f"{_asset_for(m.group(1))}.{m.group(2)}"
        return raw(f.read_bytes(), "image/png" if m.group(2) == "png" else "model/stl", f.name)

    if not path.startswith("/admin/modelplace"):
        return NOT_OURS
    if not roles & {"superadmin", "moderator", "support"}:
        return err(403, "forbidden", "Недостаточно прав")

    if path == "/admin/modelplace/listings" and method == "GET":
        items = STATE["listings"]
        st = g("state") or "all"
        if st == "visible":
            items = [l for l in items if l["catalog_visible"]]
        elif st == "hidden":
            items = [l for l in items if not l["catalog_visible"] and l["status"] != "unpublished"]
        elif st == "unpublished":
            items = [l for l in items if l["status"] == "unpublished"]
        s = g("q").lower()
        if s:
            items = [l for l in items if s in l["title"].lower() or s in l["author"]["email"] or s in l["id"]]
        lim, off = int(g("limit") or 25), int(g("offset") or 0)
        return ok({"items": [public(l) for l in items[off: off + lim]], "total": len(items)})

    m = re.fullmatch(r"/admin/modelplace/listings/([^/]+)/(unpublish|preview)", path)
    if m and method == "POST":
        if not write:
            return err(403, "forbidden", "Недостаточно прав")
        lid = m.group(1)
        if m.group(2) == "preview":
            STATE["built"].add(lid)
            for l in STATE["listings"]:
                if l["id"] == lid:
                    l["preview"] = prev(f"r-{lid}")
            return ok(prev(f"r-{lid}"))
        if body.get("reason_code") not in {r["code"] for r in UNPUBLISH_REASONS}:
            return err(422, "invalid_reason", "Неизвестная причина")
        l = next((x for x in STATE["listings"] if x["id"] == lid), None)
        if not l:
            return err(404, "listing_not_found", "Модель не найдена")
        l.update(status="unpublished", catalog_visible=False, hidden_reason="unpublished", unpublished_at=iso(NOW), unpublish_reason_code=body["reason_code"], unpublish_comment=body.get("comment"))
        STATE["audit"].append(("unpublish", lid, body))
        return ok(public(l))

    if path == "/admin/modelplace/purchase-requests" and method == "GET":
        items = STATE["requests"]
        if g("status"):
            items = [r for r in items if r["status"] == g("status")]
        if g("listing_id"):
            items = [r for r in items if r["listing_id"] == g("listing_id")]
        return ok({"items": items, "total": len(items)})

    m = re.fullmatch(r"/admin/modelplace/purchase-requests/([^/]+)/status", path)
    if m and method == "POST":
        if not write:
            return err(403, "forbidden", "Недостаточно прав")
        r = next((x for x in STATE["requests"] if x["id"] == m.group(1)), None)
        if not r:
            return err(404, "purchase_not_found", "Запрос не найден")
        if not (body.get("comment") or "").strip():
            return err(422, "reason_required", "Укажите основание")
        r.update(status=body["status"], admin_comment=body["comment"], updated_at=iso(NOW))
        return ok(r)

    if path == "/admin/modelplace/licenses" and method == "GET":
        return ok(STATE["licenses"])

    m = re.fullmatch(r"/admin/modelplace/licenses/([^/]+)", path)
    if m and method == "PUT":
        if "superadmin" not in roles:
            return err(403, "forbidden", "Только суперадминистратор")
        lic = next((x for x in STATE["licenses"] if x["code"] == m.group(1)), None)
        if not lic:
            return err(404, "not_found", "Нет такой лицензии")
        lic.update({k: v for k, v in body.items() if k.startswith(("title_", "body_")) or k == "is_draft"}, version=lic["version"] + 1, updated_at=iso(NOW), updated_by_email=me["email"])
        STATE["audit"].append(("license", lic["code"], body))
        return ok(lic)

    return err(404, "not_found", "Нет такого пути")
