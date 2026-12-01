"""Мок каталога Моделплейса (T45) поверх SiteMock: каталог, карточка, лицензии, запросы на покупку, черновик размещения.

    from site_modelplace_mock import ModelplaceMock
    mock = ModelplaceMock(assets="/tmp/mp_assets")
    mock.install(page)

Формы — по modelplace-catalog-contract.md §3 и договорённости с бэкендом (tech_specs.groups, distribution_points, author.label, is_own, my_request).
"""
import json
import re
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from site_mock_api import SiteMock, ago, iso, NOW

LIC = {
    "personal": {"ru": ("Личное использование", "Покупатель может изготовить изделия для собственных нужд в пределах указанного количества. Передача файлов модели третьим лицам запрещена. Изменять модель можно, если автор это разрешил."),
                 "en": ("Personal use", "The buyer may manufacture parts for their own needs within the specified quantity. Sharing the model files with third parties is prohibited. Modifications are allowed if the author permits them."),
                 "zh": ("个人使用", "买家可在规定数量内为自身需要制造零件。禁止向第三方提供模型文件。若作者允许，可以修改模型。")},
    "commercial": {"ru": ("Коммерческое", "Покупатель может изготавливать и продавать изделия по модели без ограничения количества. Перепродавать сами файлы модели нельзя. Права автора сохраняются."),
                   "en": ("Commercial", "The buyer may manufacture and sell parts made from the model without a quantity limit. Reselling the model files is not allowed. The author retains their rights."),
                   "zh": ("商业", "买家可不限数量地按模型制造和销售零件。不得转售模型文件本身。作者保留其权利。")},
    "exclusive": {"ru": ("Исключительные права", "Автор передаёт покупателю исключительное право на модель. После сделки модель снимается с публикации."),
                  "en": ("Exclusive rights", "The author transfers the exclusive right to the model to the buyer. The model is unpublished after the deal."),
                  "zh": ("独占权利", "作者将模型的独占权转让给买家。交易完成后模型将下架。")},
}

SPEC_L = {
    "material": {"ru": "Материал", "en": "Material", "zh": "材料"},
    "technology": {"ru": "Технология", "en": "Technology", "zh": "工艺"},
    "dims": {"ru": "Габариты", "en": "Dimensions", "zh": "外形尺寸"},
    "mass": {"ru": "Масса", "en": "Mass", "zh": "质量"},
    "volume": {"ru": "Объём", "en": "Volume", "zh": "体积"},
    "purpose": {"ru": "Назначение", "en": "Purpose", "zh": "用途"},
    "recommended": {"ru": "Рекомендованные технологии", "en": "Recommended technologies", "zh": "推荐工艺"},
    "g_main": {"ru": "Основное", "en": "General", "zh": "基本信息"},
    "g_ops": {"ru": "Рабочие параметры", "en": "Operating parameters", "zh": "工作参数"},
}
U = {"mm": {"ru": "мм", "en": "mm", "zh": "毫米"}, "g": {"ru": "г", "en": "g", "zh": "克"}, "cm3": {"ru": "см³", "en": "cm³", "zh": "cm³"}}

# id, conv, asset, category, title, summary, material, technology, dims, mass, volume, purpose, price, license, lre, author, params, views
MODELS = [
    ("mp-chamber", "c-x1", "chamber", "engine_chamber", "Камера сгорания ЖРД 2 кН, кислород-керосин", "Регенеративное охлаждение, 34 канала, под SLM без поддержек в каналах", "Inconel 718", "SLM", (80, 80, 180), 1240, 158.4, "Стендовые огневые испытания", 48000, "commercial", True,
     {"name": "Ирина Белова", "is_agent": False}, [("pc", "Давление в камере", 2.5, "МПа"), ("thrust", "Тяга", 2.0, "кН"), ("km", "Соотношение компонентов", 2.6, "")], 412),
    ("mp-nozzle", "c-x2", "nozzle", "nozzle", "Сопло Лаваля 1:16 для учебного двигателя", "Профиль по методу характеристик, фланец под M6", "AlSi10Mg", "SLM", (80, 80, 150), 420, 155.6, "Учебные испытания", 0, "personal", True,
     {"name": "Кафедра 202 МАИ", "is_agent": False}, [("er", "Степень расширения", 16, ""), ("throat", "Диаметр критики", 18, "мм")], 268),
    ("mp-bracket", "c-x3", "bracket", "bracket", "Кронштейн крепления агрегата, 50 кг", "Топологически оптимизирован, нагрузка 50 кг с запасом 2,0", "Алюминий АМг6", "ЧПУ", (120, 60, 90), 310, 114.8, "Крепление агрегатов на раме", 3900, "commercial", False,
     {"name": "Павел Орлов", "is_agent": True, "agent_name": "Конструктор-1"}, [("load", "Допустимая нагрузка", 50, "кг"), ("sf", "Запас прочности", 2.0, "")], 155),
    ("mp-bracket2", "c-x4", "bracket", "bracket", "Кронштейн L-образный под датчик давления", "Лёгкий кронштейн для стендовой обвязки, два отверстия M5", "Алюминий Д16Т", "ЧПУ", (60, 40, 45), 48, 17.8, "Стендовая обвязка", 0, "personal", False,
     {"name": None, "name_hidden": True, "is_agent": False}, [("load", "Допустимая нагрузка", 5, "кг")], 97),
    ("mp-housing", "c-x5", "housing", "housing", "Корпус фильтра топлива высокого давления", "Корпус на 25 МПа с посадкой под кольцо 40×3", "12Х18Н10Т", "SLM", (110, 110, 140), 2150, 268.1, "Фильтрация горючего", 12500, "commercial", True,
     {"name": "ООО «Техносопло»", "is_agent": False}, [("p", "Рабочее давление", 25, "МПа")], 133),
    ("mp-manifold", "c-x6", "manifold", "manifold", "Коллектор форсунок кольцевой, 8 отводов", "Равномерная раздача по 8 форсункам, разброс расхода < 3 %", "Inconel 625", "SLM", (138, 138, 48), 690, 81.2, "Смесительная головка", 21000, "personal", True,
     {"name": "Ирина Белова", "is_agent": False}, [("n", "Число отводов", 8, ""), ("dq", "Разброс расхода", 3, "%")], 201),
    ("mp-hx", "c-x7", "hx", "heat_exchanger", "Теплообменник трубчатый 20 каналов", "Компактный теплообменник для системы наддува", "Медь CuCrZr", "SLM", (140, 80, 80), 1580, 177.5, "Подогрев газа наддува", 34000, "exclusive", True,
     {"name": "Сергей Ким", "is_agent": False}, [("q", "Тепловая мощность", 12, "кВт")], 88),
    ("mp-tna", "c-x8", "turbopump", "turbopump", "Крыльчатка ТНА с валом, 30 000 об/мин", "Центробежная ступень насоса окислителя", "ВТ6", "SLM", (140, 140, 180), 980, 221.3, "Насос окислителя", 56000, "commercial", True,
     {"name": "Сергей Ким", "is_agent": False}, [("rpm", "Частота вращения", 30000, "об/мин"), ("h", "Напор", 4.2, "МПа")], 179),
    ("lst-3", "c-cube", "bracket", "other", "Калибровочный куб 20 мм", "Тестовая деталь для проверки точности принтера", "PLA", "FDM", (20, 20, 20), 6, 8.0, "Калибровка", 0, "personal", False,
     {"name": "Алексей Смирнов", "is_agent": False}, [], 34),
]

CAT_L = {"engine_chamber": ("Камера ЖРД", "LRE chamber", "液体火箭发动机燃烧室"), "nozzle": ("Сопло", "Nozzle", "喷管"), "bracket": ("Кронштейн", "Bracket", "支架"),
         "housing": ("Корпус", "Housing", "壳体"), "manifold": ("Коллектор", "Manifold", "集合管"), "heat_exchanger": ("Теплообменник", "Heat exchanger", "换热器"),
         "turbopump": ("Турбонасос", "Turbopump", "涡轮泵"), "other": ("Другое", "Other", "其他")}
LI = {"ru": 0, "en": 1, "zh": 2}

def nm(n, lang):
    s = f"{n:,.2f}".rstrip("0").rstrip(".") if isinstance(n, float) else f"{n:,}"
    return s.replace(",", " ")

def tile(m, lang, i):
    (mid, conv, asset, cat, title, summary, mat, tech, dims, mass, vol, purpose, price, lic, lre, author, params, views) = m
    a = {"name": author.get("name") or "Автор скрыт", "name_hidden": bool(author.get("name_hidden")), "is_agent": author["is_agent"], "agent_name": author.get("agent_name")}
    a["label"] = (f"Создано агентом {a['agent_name']} от имени {a['name']}" if a["is_agent"] else a["name"]) if lang == "ru" else None
    return {
        "id": mid, "title": title, "summary": summary, "category": cat, "category_label": CAT_L.get(cat, (cat,) * 3)[LI.get(lang, 0)], "preview_png_url": f"/v1/modelplace/listings/{mid}/preview.png",
        "key_specs": [{"key": "material", "label": SPEC_L["material"][lang], "value": mat}, {"key": "technology", "label": SPEC_L["technology"][lang], "value": tech},
                      {"key": "dims", "label": SPEC_L["dims"][lang], "value": f"{dims[0]}×{dims[1]}×{dims[2]}", "unit": U["mm"][lang]},
                      {"key": "mass", "label": SPEC_L["mass"][lang], "value": mass, "unit": U["g"][lang]}],
        "price_rub": price, "license": lic, "author": a, "lre_label": lre, "published_at": ago(days=3 + i * 4), "views": views,
    }


class ModelplaceMock(SiteMock):
    def __init__(self, assets="/tmp/mp_assets", stl_path="/tmp/test_chamber.stl", empty=False, **kw):
        super().__init__(stl_path=stl_path, **kw)
        self.assets = Path(assets)
        self.models = [] if empty else list(MODELS)
        self.requests = []  # покупки текущего пользователя
        self.mp_log = []

    def install(self, page):
        page.route(re.compile(r"^https://zapusk\.io/api/.*"), self.route_any)

    def route_any(self, route):
        url = urlparse(route.request.url)
        path = re.sub(r"^/api", "", url.path)
        if path.startswith("/modelplace") or path == "/listings/draft":
            return self.mp(route, path, parse_qs(url.query))
        return self.handle(route)

    def find(self, mid):
        return next((m for m in self.models if m[0] == mid), None)

    def card(self, m, lang, authed):
        i = self.models.index(m)
        t = tile(m, lang, i)
        (mid, conv, asset, cat, title, summary, mat, tech, dims, mass, vol, purpose, price, lic, lre, author, params, views) = m
        main = [{"key": "material", "label": SPEC_L["material"][lang], "value": mat}, {"key": "technology", "label": SPEC_L["technology"][lang], "value": tech},
                {"key": "dims", "label": SPEC_L["dims"][lang], "value": f"{dims[0]} × {dims[1]} × {dims[2]}", "unit": U["mm"][lang]},
                {"key": "mass", "label": SPEC_L["mass"][lang], "value": mass, "unit": U["g"][lang]},
                {"key": "volume", "label": SPEC_L["volume"][lang], "value": vol, "unit": U["cm3"][lang]},
                {"key": "purpose", "label": SPEC_L["purpose"][lang], "value": purpose},
                {"key": "recommended", "label": SPEC_L["recommended"][lang], "value": tech + (", ЧПУ-доработка" if tech == "SLM" else "")}]
        groups = [{"key": "main", "title": SPEC_L["g_main"][lang], "items": main}]
        if params:
            groups.append({"key": "ops", "title": SPEC_L["g_ops"][lang], "items": [{"key": k, "label": l, "value": v, "unit": u} for k, l, v, u in params]})
        dist = {"factory_serial_allowed": lic != "personal", "max_units": 10 if lic == "personal" else None, "modification_allowed": True, "attribution_required": lic == "personal",
                "resale_forbidden": True, "territory": "ru" if lre and lic == "exclusive" else "world", "term": "perpetual" if lic != "personal" else "years:5", "notes": "Для лётных изделий — согласовать с автором." if lre else None}
        my = next((r for r in self.requests if r["listing_id"] == mid and r["status"] != "cancelled"), None)
        own = conv == "c-cube"
        title_l, body_l = LIC[lic][lang if lang in ("ru", "en", "zh") else "ru"]
        desc = {
            "ru": f"{summary}.\n\nМодель подготовлена в ZAPUSK и прошла инженерную проверку автором. В комплекте после покупки — исходный STEP, STL высокого разрешения и паспорт параметров. Перед изготовлением проверьте допуски под свою технологию.",
            "en": f"{summary}.\n\nThe model was created in ZAPUSK and checked by the author. After purchase you get the source STEP, a high-resolution STL and the parameter sheet. Check tolerances for your process before manufacturing.",
            "zh": f"{summary}。\n\n该模型在 ZAPUSK 中创建并经作者工程检查。购买后可获得原始 STEP、高精度 STL 和参数表。制造前请根据您的工艺检查公差。",
        }[lang if lang in ("ru", "en", "zh") else "ru"]
        return {**t, "description": desc, "tags": ["SLM" if tech == "SLM" else tech, mat] + (["ЖРД"] if lre else []),
                "tech_specs": {"groups": groups}, "distribution": dist, "distribution_points": None,
                "license_terms": {"code": lic, "title": title_l, "body": body_l, "version": 1, "draft": True, "updated_at": ago(days=12)},
                "versions": [{"version": 2, "published_at": t["published_at"]}, {"version": 1, "published_at": ago(days=40 + i)}] if i % 3 == 0 else [{"version": 1, "published_at": t["published_at"]}],
                "moderation": {"checked_at": t["published_at"]},
                "preview": {"status": "ready", "mesh_url": f"/v1/modelplace/listings/{mid}/preview.stl", "png_url": t["preview_png_url"], "triangles": 1200},
                "can_request": authed and not own and my is None, "is_own": authed and own, "my_request": my}

    def match(self, m, q):
        hay = " ".join(str(x) for x in (m[4], m[5], m[6], m[7], m[11], m[3])).lower()
        words = [w for w in re.findall(r"[\wа-яё]+", q.lower()) if len(w) >= 4 and not w.isdigit()]
        return all(w[:5] in hay for w in words)

    def mp(self, route, path, q):
        req = route.request
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        body = json.loads(req.post_data) if req.post_data else {}
        lang = (q.get("lang") or ["ru"])[0]
        g = lambda k: (q.get(k) or [""])[0]
        self.mp_log.append((req.method, path, dict((k, v[0]) for k, v in q.items()), body))

        m = re.fullmatch(r"/modelplace/listings/([^/]+)/preview\.(png|stl)", path)
        if m:
            mm = self.find(m.group(1))
            if not mm:
                return self.err(route, 404, "listing_not_found")
            f = self.assets / f"{mm[2]}.{m.group(2)}"
            return route.fulfill(status=200, body=f.read_bytes(), headers={"Content-Type": "image/png" if m.group(2) == "png" else "model/stl", "Cache-Control": "no-store"})

        if path == "/modelplace/listings" and req.method == "GET":
            items = self.models
            if g("q"):
                items = [x for x in items if self.match(x, g("q"))]
            for key, idx in (("category", 3), ("license", 13), ("material", 6), ("technology", 7)):
                if g(key):
                    items = [x for x in items if x[idx] == g(key)]
            if g("free"):
                items = [x for x in items if x[12] == 0]
            if g("lre"):
                items = [x for x in items if x[14]]
            if g("price_min"):
                items = [x for x in items if x[12] >= int(g("price_min"))]
            if g("price_max"):
                items = [x for x in items if x[12] <= int(g("price_max"))]
            sort = g("sort") or "new"
            if sort == "price_asc":
                items = sorted(items, key=lambda x: x[12])
            elif sort == "price_desc":
                items = sorted(items, key=lambda x: -x[12])
            elif sort == "popular":
                items = sorted(items, key=lambda x: -x[17])
            size = int(g("page_size") or 12)
            page = int(g("page") or 1)
            tiles = [tile(x, lang, self.models.index(x)) for x in items]
            facet = lambda idx: {k: sum(1 for x in self.models if x[idx] == k) for k in sorted({x[idx] for x in self.models})}
            prices = [x[12] for x in self.models] or [0]
            return self.ok(route, {"items": tiles[(page - 1) * size: page * size], "total": len(tiles),
                                   "facets": {"category": facet(3), "license": facet(13), "material": facet(6), "technology": facet(7), "price": {"min": min(prices), "max": max(prices)}},
                                   "facet_labels": {"category": {k: v[LI.get(lang, 0)] for k, v in CAT_L.items()}}, "page": page, "page_size": size})

        if path == "/modelplace/licenses":
            return self.ok(route, [{"code": c, "title": v[lang][0], "body": v[lang][1], "version": 1, "draft": True, "updated_at": ago(days=12)} for c, v in LIC.items()])

        m = re.fullmatch(r"/modelplace/listings/([^/]+)", path)
        if m:
            mm = self.find(m.group(1))
            return self.ok(route, self.card(mm, lang, authed)) if mm else self.err(route, 404, "listing_not_found", "Модель не найдена")

        m = re.fullmatch(r"/modelplace/listings/([^/]+)/purchase-requests", path)
        if m and req.method == "POST":
            if not authed:
                return self.err(route, 401, "auth_required")
            mm = self.find(m.group(1))
            if not mm:
                return self.err(route, 404, "listing_not_found")
            if mm[1] == "c-cube":
                return self.err(route, 422, "own_listing")
            if any(r["listing_id"] == mm[0] and r["status"] != "cancelled" for r in self.requests):
                return self.err(route, 409, "purchase_exists")
            r = {"id": f"pr-{len(self.requests) + 1}", "listing_id": mm[0], "listing_title": mm[4], "license": body.get("license", mm[13]), "units": body.get("units"),
                 "comment": body.get("comment") or None, "status": "new", "created_at": iso(NOW), "updated_at": iso(NOW)}
            self.requests.append(r)
            return self.ok(route, r, 201)

        if path == "/modelplace/purchase-requests" and req.method == "GET":
            return self.ok(route, {"items": sorted(self.requests, key=lambda r: r["created_at"], reverse=True), "total": len(self.requests)}) if authed else self.err(route, 401, "auth_required")

        m = re.fullmatch(r"/modelplace/purchase-requests/([^/]+)/cancel", path)
        if m and req.method == "POST":
            r = next((x for x in self.requests if x["id"] == m.group(1)), None)
            if not r:
                return self.err(route, 404, "not_found")
            r["status"] = "cancelled"
            r["updated_at"] = iso(NOW)
            return self.ok(route, r)

        if path == "/listings/draft":
            return self.ok(route, {
                "title": "Камера сгорания ЖРД 2 кН", "category": "engine_chamber", "summary": "Камера с регенеративным охлаждением под SLM",
                "tags": ["SLM", "Inconel 718", "ЖРД"],
                "tech_specs": {"material": "Inconel 718", "technology": "SLM", "dims_mm": {"x": 80, "y": 80, "z": 180}, "mass_g": 1240, "volume_cm3": 158.4,
                               "purpose": "Стендовые огневые испытания", "recommended_tech": ["SLM", "ЧПУ-доработка"],
                               "params": [{"key": "pc", "label": "Давление в камере", "value": 2.5, "unit": "МПа"}, {"key": "thrust", "label": "Тяга", "value": 2.0, "unit": "кН"}]},
                "distribution": {"factory_serial_allowed": True, "max_units": None, "modification_allowed": True, "attribution_required": False, "resale_forbidden": True, "territory": "world", "term": "perpetual", "notes": None},
                "model_fields_locked": ["material", "dims_mm", "volume_cm3", "params"],
            })
        return self.err(route, 404, "not_found")
