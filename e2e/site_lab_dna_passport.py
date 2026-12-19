"""C1–C3 Лаборатории (zapusk #224, docs/contracts/lab_dna_passport.md): паспорт модели, ДНК изделия, возврат к версии.

    BASE=http://localhost:4173 python3 -u e2e/site_lab_dna_passport.py [OUT_DIR]

Бэкенда на test ещё нет — мок по контракту (CadStateOut.dna_checksum/restored_from, GET …/passport, GET …/dna,
POST …/restore). Проверяем:
  legacy   — сервер без C1–C3 (поля dna_checksum нет): ни паспорта, ни ДНК, ни «Вернуть эту версию»;
  passport — «Паспорт модели» на карточке v3: все разделы контракта 3.2, плашка неподтверждённых значений и
             «инженерного запаса», полная сумма, ?lang; «Скачать ДНК (JSON)» и «Скачать паспорт (JSON)» — вложения
             dna_v3.json / passport_v3.json; у старой версии без generator — «сведения не сохранялись»;
  list     — список версий: у последней кнопки нет, у старых — «Вернуть эту версию» с подтверждением (Отмена — без
             запроса); после возврата v2 — v4 «восстановлена из v2» в списке и карточкой в ленте; «тот же вход, что v1»;
  errors   — 409 generation_running, 409 already_latest, 404 (не автор) — понятными текстами, версия не создаётся;
  smoke274 — user_id диалога с «u:» (как /conversations на zapusk.io) — «Вернуть эту версию» видна автору;
             «Ограничения»: группы «Критично/Предупреждения/Справочно», «[warn] CODE @ path» — бейдж и подпись,
             путь свёрнут, внутренние ключи — в «Технических деталях построения», исследование — списком со ссылкой
             «Исследователь»; «Сообщение» МКЭ — подписями; «Расчётный модуль: NASA CEA 3.3» на en/zh;
  i18n     — en/zh: заголовки и подписи на языке сайта (кириллица только в данных); тёмная тема, 390 px — без
             горизонтальной прокрутки.
Скриншоты: 1440 светлая/тёмная, 390 тёмная (ru), 1440 en и zh.
"""
import copy
import json
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock, ago  # noqa: E402

import os  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/lab_dna_passport")
OUT.mkdir(parents=True, exist_ok=True)
STL = Path(__file__).parent / "fixtures" / "test_chamber.stl"
CID = "c-chamber"

SHA_A = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90"
SHA_B = "9f8e7d6c5b4a39281706f5e4d3c2b1a09f8e7d6c5b4a39281706f5e4d3c2b1a0"
PARAMS = {"product_id": "engine_assembly", "thrust_N": 2000, "Pc_MPa": 2, "fuel": "Methane", "oxidizer": "LOX", "material": "Inconel718"}
FILES = {"stl": "v.stl", "step": "v.step", "preview_mesh": "v.mesh", "model_params": None}
REQUEST = "Камера ЖРД 2 кН, метан и кислород, давление 2 МПа"
LAUNCH = {"ru": ("Оценка срока", "~1,5 мин, до 4 мин", "Фактическое время", "2 мин", "Токены модели (вход / выход)",
                 "Фактически кредитов", "3 000 кредитов · теневой учёт, не списано"),
          "en": ("Estimated time", "~1.5 min, up to 4 min", "Actual time", "Model tokens (in / out)", "Actual credits",
                 "3,000 credits · shadow accounting, not charged"),
          "zh": ("预计用时", "实际用时", "实际积分", "影子记账，未扣除")}
CALC = {"ru": ("Метод", "База знаний ЗАПУСК", "Версия базы знаний", "Термодинамика", "NASA CEA (равновесие)", "Статус", "выполнен",
               "Ожидание в очереди", "12 с", "Длительность", "1,5 мин", "Расчётный модуль", "NASA CEA 3.3 (IAC, равновесие)",
               "Максимальная температура — не проходит; Предел текучести — справочно"),
        "en": ("Method", "ZAPUSK knowledge base", "Knowledge base version", "NASA CEA (equilibrium)", "completed", "Duration", "1.5 min",
               "Solver module", "NASA CEA 3.3 (IAC, equilibrium)", "Maximum temperature — fails; Yield strength — for reference"),
        "zh": ("ZAPUSK 知识库", "NASA CEA（平衡）", "已完成", "计算模块", "NASA CEA 3.3 (IAC, 平衡)", "最高温度 — 未通过; 屈服强度 — 仅供参考")}
# smoke после #274: строки «Ограничений» как на zapusk.io (engine_calc limitations + meta.notes построителя)
METHOD_LIMITS = [
    "1D-регенеративка: без осевой теплопроводности стенки и без завесы; однофазная (кипение — только проверка Tb < Tsat(p)).",
    "Материалы: [σ] = σ0,2(T)/1,2 по таблице владельца; выше 500 °C — нарушение.",
]
WARNINGS = [
    "[warn] WALL_OVERHEATED @ chamber: стенка 1407 K выше целевой 983 K для Inconel718 — поднять расход охладителя",
    "[error] OVER_SERVICE_TEMPERATURE @ chamber: Inconel718: 1407 K выше рабочей 1033 K — сменить материал",
    "[info] PINN_WALL_ESTIMATE_OUT_OF_RANGE @ chamber: оценка heat PINN 3420 K вне области применимости",
    "[warn] STRUCTURAL_PINN_FAILED @ dimensions.chamber.wall_thickness: прочностной PINN не подтвердил запас: sigma_vm=368 МПа — утолщить стенку",
    "Близко к критической точке, возможна деградация теплоотдачи: давление на выходе тракта 2.4 МПа < 1,1·p_крит.",
    "Не проходит: коксование RP-1 — стенка со стороны охладителя Twc 1331 K > 644 K.",
    "Порог Twc 644 K для RP-1 — эмпирическое правило 600–700 °F, NTRS-20050158764.",
    "Справочно, с сажевым слоем: Twc ≈ 1331 K — оценка, неопределённость высокая.",
    "Что можно сделать: очищенное топливо или RP-2, выше скорость охладителя в каналах.",
    "Цель Twg 983 K = предел 1033 K − 50 K — инженерный запас без первичного источника.",
    "nozzle.ring_with_holes не строится — конус не разделён на upper/lower",
    "chamber.wall_thickness=3.5 — стенка вместе с каналом охлаждения. См. cooling_channels.",
    "ribs.inside_start_offset/inside_end_offset отсутствуют — рёбра не заходят внутрь сопла",
    "стыки объявлены, но не построены: cooling_jacket↔convergent",
    # ревью #275: критичное и предупреждения со snake_case-ключами не уходят в «Технические детали»
    "Не проходит: запас прочности sigma_vm 368 МПа выше предела 300 МПа",
    "Нарушение: давление в cooling_channels выше максимального",
    "Не проходит: lre.wall_pressure_stress — нет данных материала",
    "Возможна деградация теплоотдачи: inside_start_offset не задан",
]
# сырой ключ в видимой строке → подпись (ключ без подписи — моноширинным)
VISIBLE_KEYS = {"critical": ("эквивалентное напряжение σ (Мизес) 368 МПа", "давление в каналы охлаждения выше",
                             "Не проходит: прочность огневой стенки от давления охладителя — нет данных материала"),
                "warning": ("эквивалентное напряжение σ (Мизес) = 368 МПа",)}
# lab/research.py assess(): блок research паспорта
RESEARCH = {"mode": "class", "class": {"id": "lre", "title": "Жидкостный ракетный двигатель", "status": "working", "responsible": True},
            "status_title": "рабочий", "message": "Класс «Жидкостный ракетный двигатель», статус: рабочий. Не хватает данных: 1.",
            "gaps": [{"id": "class_material_allowable", "kind": "material_data", "kind_title": "данные материала",
                      "title": "Допускаемые напряжения материала при рабочей T", "why": "проверки класса не выполнены без данных материала",
                      "where": ["справочник материалов ядра (spec/material_data, таблица владельца МКЭ)",
                                "Исследователь ЗАПУСК: сбор источников в реестр ядра (registry.csv)"],
                      "blocks": ["lre.wall_pressure_stress"], "level_now": None, "level_with": None, "class_candidate": True,
                      "details": {"material": "Inconel718"}}],
            "gaps_count": {"material_data": 1}}
LIMITS = {
    "ru": ("Критично", "Предупреждения", "Справочно", "Стенка перегрета", "предупреждение", "Температура выше рабочей для материала",
           "Технические детали построения (4)", "Исследование: каких знаний не хватает (1)", "Что нужно:", "данные материала", "Исследователь"),
    "en": ("Critical", "Warnings", "For reference", "Wall overheated", "warning", "Temperature above the material service limit",
           "Technical build details (4)", "Research: missing knowledge (1)", "What is needed:", "material data", "Researcher"),
    "zh": ("严重", "警告", "参考", "壁面过热", "温度超过材料使用温度", "建模技术细节（4）", "研究：缺少的知识（1）", "材料数据", "研究员"),
}
CLASS = {"ru": "ЖРД (камера)", "en": "Liquid rocket engine", "zh": "液体火箭发动机"}
METHOD = {"ru": "метод: формула Барца", "en": "Bartz correlation", "zh": "Bartz 关联式"}
SECTIONS = ["request", "dna", "generator", "calculations", "checks", "conformance", "limitations", "dimensions", "sources"]
H2 = {"ru": "Паспорт модели · CAD v3", "en": "Model passport · CAD v3", "zh": "模型护照 · CAD v3"}
BTN = {"ru": ("Паспорт модели", "Скачать ДНК (JSON)", "Скачать паспорт (JSON)", "Вернуть эту версию", "Вернуть", "Отмена"),
       "en": ("Model passport", "Download DNA (JSON)", "Download passport (JSON)", "Restore this version", "Restore", "Cancel"),
       "zh": ("模型护照", "下载 DNA（JSON）", "下载护照（JSON）", "恢复此版本", "恢复", "取消")}
RESTORED = {"ru": "восстановлена из v2", "en": "restored from v2", "zh": "恢复自 v2"}
MARGIN = {
    "twg_target": {"ru": "Цель расчёта Twg (предел − 50 K)", "en": "Hot-gas-side wall temperature design target", "zh": "燃气侧壁温设计目标"},
    "dp_over_pc": {"ru": "Потери давления в тракте охлаждения", "en": "Cooling channel pressure loss", "zh": "冷却通道压力损失"},
}
ERRORS = {
    "generation_running": "Сейчас идёт генерация модели. Вернуть версию можно, когда она закончится.",
    "already_latest": "Эта версия уже последняя — возвращать нечего.",
    "not_found": "Версия не найдена или вернуть её может только автор модели.",
}


def cad(v, sha, restored=None, legacy=False):
    c = {"id": f"cad-{v}", "conversation_id": CID, "message_id": f"m-cad-{v}", "version": v, "base_version": restored or (v - 1 or None),
         "params": {**PARAMS, "thrust_N": 1000 * (2 if v != 2 else 3)}, "physics": None,
         "generation_report": {"requested_params": PARAMS, "applied_params": PARAMS}, "files": FILES, "formats": ["stl", "step"],
         "source": "kernel", "created_at": ago(hours=10 - v), "compare": None}
    if not legacy:
        c.update(dna_checksum=sha, restored_from=restored)
    return c


def passport(v, lang, known=True):
    title = {"ru": "Температура огневой стенки", "en": "Hot-gas wall temperature", "zh": "燃气侧壁温"}[lang]
    return {
        "schema": "zapusk.passport/1", "conversation_id": CID, "version": v, "created_at": ago(hours=10 - v),
        "request": {"text": REQUEST, "message_id": "m-1", "job_id": "job-1" if known else None, "requested_at": ago(hours=10 - v),
                    "draft_revision": 7 if known else None, "base_version": 2 if v == 3 else None, "restored_from": None,
                    "requested_params": PARAMS,
                    # C4 (zapusk #226): «оценка → факт»; кредиты сервер убирает при выключенном флаге
                    "launch": {"estimate": {"operation": "generation.assembly", "duration": {"p50_s": 95, "p95_s": 240, "basis": "measured_7d"}},
                               "actual": {"duration_s": 132, "llm_tokens_in": 1200, "llm_tokens_out": 800,
                                          # credits_ledger.md 5: факт по кредитам (теневой учёт)
                                          "credits": {"mode": "shadow", "reserved": 15000, "charged": 3000, "released": 12000}},
                               "dna_checksum": SHA_A, "quota_source": "plan"} if known else None},
        "dna": {"schema": "zapusk.dna/1", "checksum": SHA_A, "provenance": "launch" if known else "reconstructed",
                "href": f"/v1/conversations/{CID}/cad/{v}/dna"},
        "generator": {"known": True, "platform_build": "6770382", "geometry_engine": "cadquery", "cad_generation_mode": "partwise",
                      "zapusk_kb_version": "1.2", "lab_class": {"id": "lre", "status": "working"}, "glossary_version": "2026-12-11.1",
                      "dna_schema": "zapusk.dna/1"} if known else {"known": False},
        "calculations": {"engineering": {"method": "zapusk_kb", "zapusk_kb_version": "1.2", "llm": False, "thermo_source": "cea",
                                         "thermo_backend": "NASA CEA 3.3 (IAC, равновесие)", "fallback_reason": None, "status": "ok"} if known else None,
                         "level2": {"schema": "zapusk.level2/1", "title": "Расчёт уровня 2: МКЭ огневой стенки (статика + тепло)",
                                    "status": "done", "reason": None, "job_id": "job-l2",
                                    "message": "fem.thermal_max_temperature: fail; fem.static_yield: info", "wait_s": 12.0, "duration_s": 95.0,
                                    "updated_at": ago(hours=5)} if known else None,
                         "fem_runs": [{"id": "fr-1", "run_id": "fem-0042", "status": "done", "summary": {"max_von_mises_MPa": 412},
                                       "from_version": v, "created_at": ago(hours=5)}] if known else []},
        "checks": [{"check": "twg_limit", "title": title, "level": "1b", "value": 742.0, "unit": "K", "unit_label": "K", "limit": 773.15,
                    "margin": 0.04, "verdict": "warn", "uncertainty": "±5 %", "method": "Bartz", "sources": [{"id": "HH", "registry_id": "NTRS-19710019929"}]},
                   {"check": "wall_stress", "title": "σ", "level": "1a", "value": 180.0, "unit": "MPa", "limit": 420.0, "margin": 1.33,
                    "verdict": "pass", "method": "Lame", "sources": []}] if known else [],
        "checks_summary": {"verdict": "warn", "counts": {"pass": 1, "warn": 1}} if known else {},
        "conformance": {"status": "checked", "mismatches": [], "adjustments": [{"path": "throat_d", "requested": 20, "applied": 20.4}]},
        "limitations": {"class_status": "working", "method_limitations": ["Bartz: ±20 % для теплового потока", *METHOD_LIMITS] if known else [],
                        "warnings": WARNINGS if known else [], "research": RESEARCH if known else None,
                        "unconfirmed_values": [{"key": "OF_ratio", "section": "loads", "value": 3.4, "unit": "", "origin": "default"},
                                               {"key": "expansion_ratio", "section": "design", "value": 8, "unit": "1", "origin": "derived"}] if known else [],
                        # как lab.product_class.Criterion.as_dict(): title по-русски; у dp_over_pc подписи нет — словарь фронта
                        "engineering_margin": [{"id": "twg_target", "title": "Цель расчёта Twg (предел − 50 K)", "value": 723.15, "unit": "K",
                                                "kind": "max", "basis": "предел − 50 K", "note": "инженерный запас без первичного источника"},
                                               {"id": "dp_over_pc", "value": 0.25, "unit": "1", "note": "инженерный запас без первичного источника"}] if known else []},
        "dimensions": {"total": 12, "confirmed": 3, "corrected": 1, "extracted": 8, "href": f"/v1/conversations/{CID}/cad/{v}/passport/dimensions"},
        "sources": [{"id": "HH", "registry_id": "NTRS-19710019929", "title": "Huzel & Huang — Design of Liquid Propellant Rocket Engines"},
                    {"id": "STD", "registry_id": "ST-01", "title": "NASA-STD-5012C"}],
        "status": {"product_class": {"id": "lre", "status": "working", "title": "ЖРД (камера)"}, "verdict": "warn" if known else None},
    }


# smoke после #276: уровень важности — из limitations.items сервера (api/lab_dna.py limitation_items), а не по словам;
# методы проверок — подписями вместо ключей (lab/classes/lre_checks.py, lab/crosscheck.py)
SMOKE_WARNINGS = [
    ("[error] OVER_SERVICE_TEMPERATURE @ chamber: Inconel718: 1407 K выше рабочей 1033 K — сменить материал", "error"),
    ("[warn] WALL_OVERHEATED @ chamber: стенка 1407 K выше целевой 983 K для Inconel718 — поднять расход охладителя", "warning"),
    ("Не проходит: коксование RP-1 — стенка со стороны охладителя Twc 1331 K > 644 K.", "error"),
    # по словам — «Критично», по серверу — справка
    ("Нарушений нет: стыки без осевой нагрузки, проверка только по давлению.", "info"),
    # по словам — «Справочно», по серверу — предупреждение
    ("Справочно, с сажевым слоем: Twc ≈ 1331 K — оценка, неопределённость высокая.", "warning"),
    ("nozzle.ring_with_holes не строится — конус не разделён на upper/lower", "info"),
]
SMOKE_TEXT_EN = {"limitations.method_limitations[2]": "Materials: [σ] = σ0.2(T)/1.2 from the owner table; above 500 °C — violation."}
SMOKE_CHECKS = [
    {"check": "lre.cooling_solution", "title": "Охлаждение 1D: решение и баланс энергии", "level": "1b", "value": 0.001, "unit": "1", "verdict": "pass",
     "method": "1D-регенеративка zapusk_kb, газ — Бартц, охладитель — gnielinski", "sources": []},
    {"check": "crosscheck.wall_temperature", "title": "Сверка уровней: температура огневой стенки", "level": "2", "value": 0.04, "unit": "1", "verdict": "pass",
     "method": "|v1 − v2| / |v2|, v1 — lre.twg (ур. 1b), v2 — fem.thermal_max_temperature (ур. 2)", "sources": []},
    {"check": "lre.material_temperature", "title": "Материал стенки: макс. расчётная T", "level": "1a", "value": 1407.0, "unit": "K", "verdict": "fail",
     "method": "таблица материалов владельца; T стенки — lre.twg", "sources": ["zapusk_kb.materials", "NTRS-20070017311"]},
    {"check": "lre.unmapped_fails", "title": "Прочие непройденные проверки zapusk_kb", "level": "1b", "verdict": "fail", "method": "zapusk_kb", "sources": ["zapusk_kb"]},
]
SMOKE_LABELS = {
    "ru": ("1D-расчёт регенеративного охлаждения (база знаний ЗАПУСК), газ — формула Барца, охладитель — корреляция Гнелински",
           "v1 — температура огневой стенки Twg (ур. 1b), v2 — максимальная температура МКЭ (ур. 2)",
           "источники: Справочник материалов ЗАПУСК, NTRS-20070017311", "Прочие непройденные проверки ЗАПУСК", "метод: База знаний ЗАПУСК"),
    "en": ("1D regenerative cooling (ZAPUSK knowledge base), gas side — Bartz correlation, coolant side — Gnielinski correlation",
           "v1 — hot-gas wall temperature Twg (level 1b), v2 — FEM maximum temperature (level 2)", "ZAPUSK materials reference, NTRS-20070017311",
           "ZAPUSK knowledge base"),
    "zh": ("一维再生冷却（ZAPUSK 知识库），燃气侧 — Bartz 关联式，冷却剂侧 — Gnielinski 关联式", "v1 — 燃气侧壁温 Twg（等级 1b），v2 — 有限元最高温度（等级 2）",
           "ZAPUSK 材料手册, NTRS-20070017311"),
}


def smoke276_passport(doc, lang):
    lim = doc["limitations"]
    lim["warnings"] = [w for w, _ in SMOKE_WARNINGS]
    items = [{"level": "info", "code": "method.limitation", "path": f"limitations.method_limitations[{i}]", "text_ru": t_, "text": t_, "params": {}}
             for i, t_ in enumerate(lim["method_limitations"])]
    items += [{"level": lvl, "code": "text", "path": f"limitations.warnings[{i}]", "text_ru": w, "text": w, "params": {}}
              for i, (w, lvl) in enumerate(SMOKE_WARNINGS)]
    items.append({"level": "warning", "code": "research.class", "path": "limitations.research", "text_ru": "Исследование", "text": "Исследование", "params": {}})
    if lang == "en":
        for it in items:
            it["text"] = SMOKE_TEXT_EN.get(it["path"], it["text"])
    lim["items"] = items
    doc["checks"] = doc["checks"] + copy.deepcopy(SMOKE_CHECKS)


class Mock(SiteMock):
    def __init__(self, legacy=False, owner=True, smoke276=False):
        super().__init__(stl_path=str(STL))
        self.smoke276 = smoke276
        # /conversations отдаёт user_id с префиксом «u:», /users/me — без (smoke после #274): сравнение через sameUserId
        self.owner = "u:" + USER["id"] if owner else "u:u-2002"  # участник проекта видит чужой диалог
        self.versions = [cad(1, SHA_A, legacy=legacy), cad(2, SHA_B, legacy=legacy), cad(3, SHA_A, legacy=legacy)]
        self.messages = [{"id": "m-1", "conversation_id": CID, "role": "user", "content": REQUEST, "cad_state_id": None,
                          "has_model_params": False, "created_at": ago(hours=11)}]
        self.fail = None
        self.calls = []

    def convs(self):
        return [{**c, "user_id": self.owner} if c["id"] == CID else c for c in super().convs()]

    def conv(self):
        return {"id": CID, "user_id": self.owner, "title": "Камера сгорания ЖРД 2 кН", "current_version": self.versions[-1]["version"],
                "message_count": len(self.messages), "created_at": ago(days=1), "updated_at": ago(hours=1), "messages": self.messages,
                "current_cad": self.versions[-1]}

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = parse_qs(url.query)
        if path == f"/conversations/{CID}/cad" and req.method == "GET":
            return self.ok(route, {"items": copy.deepcopy(self.versions), "current_version": self.versions[-1]["version"]})
        if path == f"/conversations/{CID}" and req.method == "GET":
            return self.ok(route, self.conv())
        m = re.fullmatch(rf"/conversations/{CID}/cad/(\d+)/(passport|dna|restore)", path)
        if m:
            v, what = int(m.group(1)), m.group(2)
            self.calls.append((req.method, what, v, {k: x[0] for k, x in q.items()}))
            if what == "passport":
                lang_q = (q.get("lang") or ["ru"])[0]
                doc = passport(v, lang_q, known=v != 1)
                if self.smoke276 and v != 1:
                    smoke276_passport(doc, lang_q)
                body = json.dumps(doc, ensure_ascii=False)
                headers = {"Content-Type": "application/json"}
                if q.get("download"):
                    headers["Content-Disposition"] = f'attachment; filename="passport_v{v}.json"'
                return route.fulfill(status=200, body=body, headers=headers)
            if what == "dna":
                doc = {"schema": "zapusk.dna/1", "loads": {"thrust_N": {"value": 2000, "unit": "Н", "si": {"value": 2000, "unit": "N"}, "origin": "user", "confirmed": True}},
                       "checksum": {"algorithm": "sha256", "value": SHA_A}}
                return route.fulfill(status=200, body=json.dumps(doc), headers={"Content-Type": "application/json", "ETag": f'"{SHA_A}"',
                                                                              "Content-Disposition": f'attachment; filename="dna_v{v}.json"'})
            if req.method == "POST":
                if self.fail == "not_found":
                    return self.err(route, 404, "conversation_not_found", "Диалог не найден")
                if self.fail:
                    return self.err(route, 409, self.fail, "…")
                base = next(c for c in self.versions if c["version"] == v)
                n = self.versions[-1]["version"] + 1
                new = {**copy.deepcopy(base), "id": f"cad-{n}", "version": n, "base_version": v, "restored_from": v,
                       "message_id": f"m-cad-{n}", "created_at": ago(minutes=0)}
                self.versions.append(new)
                self.messages.append({"id": f"m-cad-{n}", "conversation_id": CID, "role": "assistant", "cad_state_id": new["id"],
                                      "content": f"Возврат к версии {v} — сохранено как версия {n}. Модель не перестраивалась.",
                                      "has_model_params": False, "created_at": ago(minutes=0)})
                return self.ok(route, {"cad": new, "restored_from": v}, status=201)
        return super().handle(route)


def new_page(browser, mock, lang="ru", theme="light", width=1440):
    ctx = browser.new_context(viewport={"width": width, "height": 900 if width > 600 else 844}, color_scheme=theme, accept_downloads=True,
                              device_scale_factor=2 if width < 600 else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.authUser',JSON.stringify({json.dumps(USER)}));")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + f"/lab?conversation={CID}")
    expect(page.locator("li[data-cad-version='3'] section").first).to_be_visible(timeout=20000)
    return page, errors


def card(page, v):
    return page.locator(f"li[data-cad-version='{v}'] section").first


def no_hscroll(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "горизонтальная прокрутка"


def open_list(page, width):
    if width < 600:
        page.get_by_role("button", name=re.compile("Открыть панель|Open sidebar|打开侧边栏")).first.click()
    item = page.locator("li[title^='Камера сгорания ЖРД 2 кН'] >> visible=true").first
    expect(item).to_be_visible()
    item.hover()
    item.get_by_role("button", name=re.compile("Показать сгенерированные модели|Show generated models|显示已生成的模型")).click()
    pop = page.locator("[role=dialog]").filter(has=page.locator("section")).last
    expect(pop.locator("section").first).to_be_visible(timeout=10000)
    return pop


def check_limitations(page, dlg, lang, theme, width, shot):
    """smoke после #274: «Ограничения» — группы, бейджи кодов, технические детали свёрнуты, исследование списком"""
    lim = dlg.locator("[data-passport-section=limitations]")
    for text in LIMITS[lang]:
        expect(lim).to_contain_text(text)
    for group in ("critical", "warning", "info"):
        expect(lim.locator(f"[data-limit-group={group}]")).to_have_count(1)
    expect(lim.locator("[data-limit-group=critical] [data-limit-code=OVER_SERVICE_TEMPERATURE]")).to_have_attribute("data-limit-level", "error")
    expect(lim.locator("[data-limit-group=warning] [data-limit-code=WALL_OVERHEATED]")).to_have_count(1)
    expect(lim.locator("[data-limit-group=info] [data-limit-code=PINN_WALL_ESTIMATE_OUT_OF_RANGE]")).to_have_count(1)
    # «Не проходит: коксование…» — в «Критично», «Справочно, с сажевым слоем» — в «Справочно»
    expect(lim.locator("[data-limit-group=critical]")).to_contain_text("коксование RP-1")
    expect(lim.locator("[data-limit-group=info]")).to_contain_text("с сажевым слоем")
    for group, texts in VISIBLE_KEYS.items():
        for t_ in texts:
            expect(lim.locator(f"[data-limit-group={group}]")).to_contain_text(t_)
    shown = " ".join(lim.locator("[data-limit-group=critical], [data-limit-group=warning]").all_inner_texts())
    assert not re.search(r"sigma_vm|cooling_channels|lre\.wall_pressure_stress", shown), shown
    expect(lim.locator("[data-limit-group=warning] li", has_text="Возможна деградация теплоотдачи").locator("code[data-raw-key]")).to_have_text("inside_start_offset")
    text = lim.inner_text()
    assert not re.search(r"\[(warn|error|info)\]|WALL_OVERHEATED|\{\"gaps\"|\"kind\"", text), text
    # путь замечания — свёрнут в «Подробности»
    item = lim.locator("[data-limit-code=STRUCTURAL_PINN_FAILED]")
    path = item.get_by_text("dimensions.chamber.wall_thickness")
    expect(path).to_be_hidden()
    # внутренние ключи — только в свёрнутом блоке «Технические детали построения»
    tech = lim.locator("[data-limit-technical]")
    expect(tech).not_to_have_attribute("open", "")
    expect(tech.locator("li")).to_have_count(4)
    for key in ("nozzle.ring_with_holes", "chamber.wall_thickness=", "ribs.inside_start_offset", "cooling_jacket↔convergent"):
        expect(tech.get_by_text(key, exact=False)).to_be_hidden()
        assert key not in " ".join(lim.locator("[data-limit-group] li").all_inner_texts())
    gap = lim.locator("[data-gap=class_material_allowable]")
    expect(gap).to_contain_text("Допускаемые напряжения материала при рабочей T")
    expect(gap).to_contain_text("проверки класса не выполнены без данных материала")
    link = gap.locator("a[data-researcher-link]")
    expect(link).to_have_attribute("href", "/knowledge")
    if lang != "ru":
        labels = " ".join(lim.locator("[data-limit-group] > span, summary, [data-limit-level] > div, a, [data-research] > p:first-child").all_inner_texts())
        assert not re.search("[А-Яа-яЁё]", labels), labels
    if shot:
        item.locator("summary").click()
        expect(path).to_be_visible()
        tech.locator("summary").click()
        expect(tech.get_by_text("cooling_jacket↔convergent", exact=False)).to_be_visible()
        lim.evaluate("e => e.scrollIntoView({block: 'start'})")
        page.wait_for_timeout(200)
        if width < 600:  # секция выше экрана: снимок экрана, а не элемента (иначе шапка и поле ввода ложатся поверх)
            page.screenshot(path=str(OUT / f"c12-limitations-{lang}-{width}-{theme}.png"))
            lim.locator("[data-research]").evaluate("e => e.scrollIntoView({block: 'center'})")
            page.wait_for_timeout(200)
            page.screenshot(path=str(OUT / f"c12-limitations-{lang}-{width}-{theme}-research.png"))
        else:
            lim.screenshot(path=str(OUT / f"c12-limitations-{lang}-{width}-{theme}.png"))
        item.locator("summary").click()
        tech.locator("summary").click()


def check_passport(page, mock, lang, theme, width, shot):
    b = BTN[lang]
    c3 = card(page, 3)
    expect(c3.locator("[data-dna-checksum]")).to_have_text(re.compile(r"a1b2c3d4$"))
    expect(c3.locator("[data-dna-checksum]")).to_have_attribute("data-dna-checksum", SHA_A)
    c3.get_by_role("button", name=b[0]).click()
    dlg = page.locator("dialog[data-passport]")
    expect(dlg).to_be_visible()
    expect(dlg.get_by_role("heading", level=2)).to_have_text(H2[lang])
    for s in SECTIONS:
        expect(dlg.locator(f"[data-passport-section={s}]")).to_have_count(1)
    # «Расчёты», «Генератор», методы проверок — подписями, без сырых ключей отчёта (ревью #270)
    calc = dlg.locator("[data-passport-section=calculations]")
    for text in CALC[lang]:
        expect(calc).to_contain_text(text)
    raw = r"\b(zapusk_kb_version|zapusk_kb|thermo_source|thermo_backend|schema|job_id|updated_at|wait_s|duration_s|done|ok|fail)\b|fem\."
    assert not re.search(raw, calc.inner_text()), calc.inner_text()
    gen = dlg.locator("[data-passport-section=generator]")
    gen.scroll_into_view_if_needed()
    dlg.locator("[data-passport-section=generator], [data-passport-section=calculations]").first.screenshot(path=str(OUT / f"c12-generator-{lang}-{width}-{theme}.png"))
    calc.screenshot(path=str(OUT / f"c12-calc-{lang}-{width}-{theme}.png"))
    assert not re.search(r"\b(lre|partwise)\b", gen.inner_text()), gen.inner_text()
    expect(gen).to_contain_text(CLASS[lang])
    checks = dlg.locator("[data-passport-section=checks]").inner_text()
    assert lang != "ru" or not re.search(r"\b(Bartz|Lame)\b", checks), checks
    expect(dlg.locator("[data-passport-section=checks]")).to_contain_text(METHOD[lang])
    if lang != "ru":
        assert not re.search("[А-Яа-яЁё]", calc.inner_text() + gen.inner_text()), calc.inner_text() + gen.inner_text()
    check_limitations(page, dlg, lang, theme, width, shot)
    launch = LAUNCH[lang]
    for text in launch:
        expect(dlg.locator("[data-passport-section=request]")).to_contain_text(text)
    expect(dlg.locator("[data-passport-checksum]")).to_have_text(SHA_A)
    plaque = dlg.locator("[data-passport-unconfirmed]")
    expect(plaque).to_be_visible()
    expect(plaque.locator("[data-unconfirmed]")).to_have_count(2)
    # «инженерный запас» — подписью, а не кодом критерия: title сервера на русском, иначе словарь фронта
    expect(plaque.locator("[data-margin]")).to_have_count(2)
    expect(plaque.locator("[data-margin=twg_target]")).to_contain_text(MARGIN["twg_target"][lang])
    expect(plaque.locator("[data-margin=dp_over_pc]")).to_contain_text(MARGIN["dp_over_pc"][lang])
    margins = " ".join(plaque.locator("[data-margin]").all_inner_texts())
    assert not re.search(r"twg_target|dp_over_pc|без первичного источника", margins), margins
    if lang == "ru":
        # basis «предел − 50 K» уже есть в title — не повторяем
        expect(plaque.locator("[data-margin=twg_target]")).to_have_text(re.compile(r"^Цель расчёта Twg \(предел − 50 K\): 723,15\s[KК]$"))
    else:
        assert not re.search("[А-Яа-яЁё]", plaque.inner_text()), plaque.inner_text()
    expect(dlg.locator("[data-check]")).to_have_count(2)
    expect(dlg.locator("[data-check=twg_limit]")).to_have_attribute("data-verdict", "warn")
    expect(dlg.locator("[data-fem-run=fr-1]")).to_be_visible()
    # плашка неподтверждённых — жёлтая (warning), как прочие предупреждения
    tone = page.evaluate("""el => { const d = document.createElement('div'); d.className = 'bg-warning-soft'; document.body.append(d);
        const r = [getComputedStyle(el).backgroundColor, getComputedStyle(d).backgroundColor]; d.remove(); return r; }""", plaque.element_handle())
    assert tone[0] == tone[1], tone
    langs = [c[3].get("lang") for c in mock.calls if c[1] == "passport" and not c[3].get("download")]
    assert langs and langs[-1] == lang, mock.calls
    if lang != "ru":
        # подписи и заголовки на языке сайта; кириллица — только в данных (запрос, класс, источники, ограничения метода)
        heads = " ".join(dlg.locator("h2, h3, dt, button").all_inner_texts())
        assert not re.search("[А-Яа-яЁё]", heads), heads
    box = dlg.locator("> div").bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= page.viewport_size["width"] + 0.5, box
    if shot:
        name = f"c12-passport-{lang}-{width}-{theme}"
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"{name}.png"))
        if width > 600:
            dlg.locator("> div").evaluate("e => e.scrollTo(0, e.scrollHeight)")
            page.wait_for_timeout(200)
            page.screenshot(path=str(OUT / f"{name}-end.png"))
        print("saved", name)
    if lang == "ru" and width > 600:
        with page.expect_download() as d:
            dlg.get_by_role("button", name=b[1]).click()
        assert d.value.suggested_filename == "dna_v3.json", d.value.suggested_filename
        assert json.loads(Path(d.value.path()).read_text())["checksum"]["value"] == SHA_A
        with page.expect_download() as d:
            dlg.get_by_role("button", name=b[2]).click()
        assert d.value.suggested_filename == "passport_v3.json", d.value.suggested_filename
        assert ("GET", "passport", 3, {"download": "1", "lang": "ru"}) in mock.calls, mock.calls
    dlg.get_by_role("button", name=re.compile("Закрыть паспорт|Close model passport|关闭模型护照")).click()
    expect(dlg).to_have_count(0)


def run_ru(browser):
    # legacy: сервер без C1–C3
    mock = Mock(legacy=True)
    page, errors = new_page(browser, mock)
    page.wait_for_timeout(800)
    expect(page.locator("[data-dna-bar]")).to_have_count(0)
    pop = open_list(page, 1440)
    expect(pop.locator("section")).to_have_count(3)
    expect(pop.locator("[data-restore]")).to_have_count(0)
    assert not [c for c in mock.calls], mock.calls
    assert not errors, errors
    page.context.close()
    print("OK legacy: без dna_checksum — ни паспорта, ни ДНК, ни возврата")

    mock = Mock()
    page, errors = new_page(browser, mock)
    check_passport(page, mock, "ru", "light", 1440, shot=True)
    # старая версия без generator (known: false), reconstructed
    card(page, 1).scroll_into_view_if_needed()
    card(page, 1).get_by_role("button", name="Паспорт модели").click()
    dlg = page.locator("dialog[data-passport]")
    expect(dlg.locator("[data-passport-section=generator]")).to_contain_text("Сведения о генераторе для этой версии не сохранялись")
    expect(dlg.locator("[data-passport-section=dna]")).to_contain_text("восстановлена по параметрам версии")
    expect(dlg.locator("[data-passport-unconfirmed]")).to_have_count(0)
    page.keyboard.press("Escape")
    expect(dlg).to_have_count(0)
    # ДНК с карточки
    with page.expect_download() as d:
        card(page, 3).get_by_role("button", name="Скачать ДНК (JSON)").click()
    assert d.value.suggested_filename == "dna_v3.json"
    print("OK passport: разделы, плашка, сумма, скачивание")

    # список версий и возврат
    pop = open_list(page, 1440)
    expect(pop.locator("section")).to_have_count(3)
    expect(pop.locator("[data-restore]")).to_have_count(2)
    expect(pop.locator("[data-restore='3']")).to_have_count(0)
    expect(pop.locator("[data-same-input='1']")).to_have_text("тот же вход, что v1")
    pop.locator("[data-restore='2']").click()
    confirm = pop.locator("[data-restore-confirm='2']")
    expect(confirm).to_contain_text("Будет создана версия 4 — копия v2 без перегенерации.")
    page.screenshot(path=str(OUT / "c3-confirm-ru-1440-light.png"))
    confirm.get_by_role("button", name="Отмена").click()
    expect(confirm).to_have_count(0)
    assert not [c for c in mock.calls if c[1] == "restore"], "Отмена — без запроса"
    # ошибки — понятными текстами, версия не создаётся
    for code, msg in ERRORS.items():
        mock.fail = code
        pop.locator("[data-restore='1']").click()
        pop.locator("[data-restore-confirm='1']").get_by_role("button", name="Вернуть", exact=True).click()
        expect(pop.locator("[data-restore-confirm='1'] [role=alert]")).to_have_text(msg)
        pop.locator("[data-restore-confirm='1']").get_by_role("button", name="Отмена").click()
    expect(pop.locator("section")).to_have_count(3)
    mock.fail = None
    pop.locator("[data-restore='2']").click()
    pop.locator("[data-restore-confirm='2']").get_by_role("button", name="Вернуть", exact=True).click()
    expect(pop.locator("section")).to_have_count(4, timeout=10000)
    expect(pop.locator("[data-restored-from='2']")).to_have_text(RESTORED["ru"])
    expect(pop.locator("[data-restore]")).to_have_count(3)  # у новой последней (v4) кнопки нет, у v3 — появилась
    expect(pop.locator("[data-restore='4']")).to_have_count(0)
    assert [c for c in mock.calls if c[1] == "restore"][-1][:3] == ("POST", "restore", 2)
    page.screenshot(path=str(OUT / "c3-list-ru-1440-light.png"))
    page.keyboard.press("Escape")
    c4 = card(page, 4)
    expect(c4).to_be_visible(timeout=10000)
    expect(c4.locator("[data-restored-from='2']")).to_have_text(RESTORED["ru"])
    expect(page.get_by_text("Возврат к версии 2 — сохранено как версия 4.")).to_be_visible()
    c4.scroll_into_view_if_needed()
    c4.screenshot(path=str(OUT / "c3-card-v4-ru-1440-light.png"))
    no_hscroll(page)
    assert not errors, errors
    page.context.close()
    print("OK list: подтверждение, ошибки, возврат v2 → v4")

    # участник проекта (диалог чужой): паспорт и ДНК — да, «Вернуть эту версию» — нет (сервер вернул бы 404)
    mock = Mock(owner=False)
    page, errors = new_page(browser, mock)
    expect(card(page, 3).get_by_role("button", name="Паспорт модели")).to_be_visible()
    pop = open_list(page, 1440)
    expect(pop.locator("section")).to_have_count(3)
    expect(pop.locator("[data-restore]")).to_have_count(0)
    assert not errors, errors
    page.context.close()
    print("OK member: без «Вернуть эту версию»")


def run_theme(browser, lang, theme, width):
    mock = Mock()
    page, errors = new_page(browser, mock, lang=lang, theme=theme, width=width)
    b = BTN[lang]
    c3 = card(page, 3)
    c3.locator("[data-dna-bar]").scroll_into_view_if_needed()
    expect(c3.get_by_role("button", name=b[1])).to_be_visible()
    no_hscroll(page)
    bar, sec = c3.locator("[data-dna-bar]").bounding_box(), c3.bounding_box()
    assert bar["x"] + bar["width"] <= sec["x"] + sec["width"] + 0.5, (bar, sec)
    page.screenshot(path=str(OUT / f"c12-card-{lang}-{width}-{theme}.png"))
    check_passport(page, mock, lang, theme, width, shot=True)
    pop = open_list(page, width)
    pop.locator("[data-restore='2']").click()
    confirm = pop.locator(f"[data-restore-confirm='2']")
    expect(confirm.get_by_role("button", name=b[4], exact=True)).to_be_visible()
    if lang != "ru":
        assert not re.search("[А-Яа-яЁё]", confirm.inner_text()), confirm.inner_text()
    pw = pop.bounding_box()
    assert pw["x"] >= 0 and pw["x"] + pw["width"] <= page.viewport_size["width"] + 0.5, pw
    page.screenshot(path=str(OUT / f"c3-confirm-{lang}-{width}-{theme}.png"))
    confirm.get_by_role("button", name=b[4], exact=True).click()
    expect(pop.locator("[data-restored-from='2']")).to_have_text(RESTORED[lang], timeout=10000)
    page.screenshot(path=str(OUT / f"c3-list-{lang}-{width}-{theme}.png"))
    assert not errors, errors
    page.context.close()
    print("OK", lang, theme, width)


def run_smoke276(browser, lang, theme, width):
    """smoke после #276: «Ограничения» — по уровню сервера, «Проверки» — подписи методов и источников"""
    mock = Mock(smoke276=True)
    page, errors = new_page(browser, mock, lang=lang, theme=theme, width=width)
    c3 = card(page, 3)
    c3.scroll_into_view_if_needed()
    c3.get_by_role("button", name=BTN[lang][0]).click()
    dlg = page.locator("dialog[data-passport]")
    expect(dlg).to_be_visible()
    lim = dlg.locator("[data-passport-section=limitations]")
    crit, warn, info = (lim.locator(f"[data-limit-group={g}]") for g in ("critical", "warning", "info"))
    expect(crit).to_be_visible(timeout=10000)
    # методические заметки — «Справочно», а не «Критично»/«Предупреждения»
    first_crit = crit.locator("li[data-limit]").first.inner_text()
    assert "σ0,2" not in first_crit and "σ0.2" not in first_crit, first_crit
    for g in (crit, warn):
        txt = g.inner_text()
        assert not re.search(r"σ0[,.]2\(T\)|без осевой теплопроводности|without axial|Нарушений нет", txt), txt
    expect(crit.locator("[data-limit-code=OVER_SERVICE_TEMPERATURE]")).to_have_count(1)
    expect(crit).to_contain_text("коксование RP-1")
    expect(warn.locator("[data-limit-code=WALL_OVERHEATED]")).to_have_count(1)
    expect(warn).to_contain_text("с сажевым слоем")
    if info.locator("summary").count():
        info.locator("summary").first.click()
    expect(info).to_contain_text("без осевой теплопроводности")
    expect(info).to_contain_text("Нарушений нет")
    expect(info).to_contain_text("Materials: [σ] = σ0.2(T)/1.2" if lang == "en" else "Материалы: [σ] = σ0,2(T)/1,2")
    # исследование — своим блоком, не строкой ограничений; служебная строка построителя — в технических деталях
    assert "Исследование" not in " ".join(lim.locator("[data-limit-group] li").all_inner_texts())
    expect(lim.locator("[data-limit-technical] li")).to_have_count(1)
    lim.evaluate("e => e.scrollIntoView({block: 'start'})")
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"s276-limitations-{lang}-{width}-{theme}.png"))
    # «Проверки»: подписи вместо ключей методов и источников
    checks = dlg.locator("[data-passport-section=checks]")
    for text in SMOKE_LABELS[lang]:
        expect(checks).to_contain_text(text)
    shown = checks.inner_text()
    assert not re.search(r"zapusk_kb|gnielinski|\blre\.|\bfem\.", shown), shown
    row = checks.locator("[data-check='lre.cooling_solution']")
    row.evaluate("e => e.scrollIntoView({block: 'start'})")
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"s276-checks-{lang}-{width}-{theme}.png"))
    no_hscroll(page)
    assert not errors, errors
    page.context.close()
    print("OK smoke276", lang, theme, width)


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader"])
    if not os.environ.get("ONLY_SMOKE276"):  # ONLY_SMOKE276=1 — только сценарии smoke после #276
        run_ru(browser)
        run_theme(browser, "ru", "dark", 1440)
        run_theme(browser, "ru", "dark", 390)
        run_theme(browser, "en", "light", 1440)
        run_theme(browser, "zh", "light", 1440)
        run_theme(browser, "en", "dark", 390)
    for args in (("ru", "light", 1440), ("en", "light", 1440), ("zh", "dark", 1440), ("ru", "dark", 390)):
        run_smoke276(browser, *args)
    browser.close()
print("OK site_lab_dna_passport")
