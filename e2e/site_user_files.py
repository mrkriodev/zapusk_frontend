"""T146-F: «Мои файлы» — личное ядро знаний из файлов пользователя, на мок-API по контракту T146-A
(mrkriodev/zapusk, ветка feature/user-files: api/openapi.yaml, тег user-files; модель zapusk.doc/1 — api/user_files_doc.py).

    npm run build && npx vite preview --port 4173 &                                            # флаг выключен
    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    python3 e2e/site_user_files.py [OUT_DIR]

SITE_E2E_URL / SITE_E2E_URL_USER_FILES переопределяют адреса сборок без флага и с флагом.

Сценарий (ru, светлая и тёмная тема, 1440 и 390):
  список файлов проекта со статусами, фрагментами и ошибкой; опрос, пока файл читается (reading → ready);
  перетаскивание закрытого формата (.sldprt) → подсказка про STEP и PDF; перетаскивание .docx → прогресс → 202 queued;
  413 file_too_large от сервера → ошибка в списке загрузок;
  карточка «Как я понял»: тяга, давление в камере, топливо, окислитель, соотношение компонентов — с местом в файле и
  уверенностью; соотношение с низкой уверенностью подтверждается вручную; «Перенести в Лабораторию» →
  POST /values и /to-lab → Лаборатория; там ответ с метками «ваш файл: …, с. 4» и «ядро ЗАПУСК»;
  удаление с подтверждением «Удалятся и фрагменты из поиска» → DELETE; метки источника на /knowledge.
en и zh: тот же экран без кириллицы, кроме содержимого файлов (имена, подписи и значения из файла).
Без флага: /account/knowledge — прежняя заглушка, меток источника нет.
"""
import json
import copy
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import CONV, CardMock  # noqa: E402
from site_mock_api import CONVS, USER, ago, iso  # noqa: E402

BASE_OFF = os.environ.get("SITE_E2E_URL", "http://localhost:4173").rstrip("/")
BASE = os.environ.get("SITE_E2E_URL_USER_FILES", "http://localhost:4174").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/user_files")
OUT.mkdir(parents=True, exist_ok=True)
GL = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]  # Лаборатория с 3D
NO_GL = ["--disable-gpu"]

PROJECT = {"id": "p-engine", "title": "Двигатель 2 кН", "role": "owner", "owner_id": USER["id"], "files_count": 4, "created_at": ago(days=3)}

NOTE = "Расчётная записка ЖРД.docx"
F_NOTE, F_STL, F_XLSX, F_PDF = "f-note", "f-stl", "f-xlsx", "f-pdf"


def ufile(fid, name, ext, size, status, kind=None, error=None, total=0, confirm=0, chunks=None, created=None):
    return {"id": fid, "project_id": PROJECT["id"], "name": name, "ext": ext, "size": size, "sha256": "ab" * 32, "status": status,
            "error_code": error, "kind": kind, "reader": None, "values_total": total, "values_confirm": confirm, "values_confirmed": 0,
            "chunks": chunks, "uploaded_by": USER["id"], "created_at": created or ago(hours=2), "read_at": None}


# zapusk.doc/1 записки: так сервер отдаёт GET /document — с value_id и needs_confirm у каждого значения
DOC_NOTE = {
    "schema": "zapusk.doc/1", "file_id": F_NOTE, "kind": "note", "reader": {"name": "docx-python-docx", "version": "1.1.2"},
    "status": "ok", "errors": [], "geometry": None, "title_block": None,
    "params": [
        {"key": "thrust_N", "label_raw": "Тяга номинальная", "value": 2000, "unit": "Н", "si_value": 2000, "ref": {"paragraph": 12}, "confidence": 0.95},
        {"key": "Pc_MPa", "label_raw": "Давление в камере сгорания", "value": 6, "unit": "МПа", "si_value": 6e6, "ref": {"table": 0, "cell": "r2c3"}, "confidence": 0.91},
        {"key": "fuel", "label_raw": "Горючее", "value": "керосин РГ-1", "unit": None, "ref": {"paragraph": 14}, "confidence": 0.88},
        {"key": "oxidizer", "label_raw": "Окислитель", "value": "жидкий кислород", "unit": None, "ref": {"paragraph": 14}, "confidence": 0.86},
        {"key": "OF_ratio", "label_raw": "Км", "value": 2.6, "unit": None, "ref": {"table": 0, "cell": "r4c3"}, "confidence": 0.62},
        {"key": None, "label_raw": "Расход охладителя", "value": 0.31, "unit": "кг/с", "si_value": 0.31, "ref": {"paragraph": 31}, "confidence": 0.45},
    ],
    "dimensions": [], "tables": [{"title": "Параметры камеры", "header": ["Параметр", "Обозначение", "Значение"], "rows": [["Тяга", "P", 2000]], "units": [None, None, "Н"], "ref": {"table": 0}, "kind": "params"}],
    "formulas": [{"latex": "P = \\dot m \\cdot w_a", "ref": {"paragraph": 20}}, {"latex": "K_m = \\dot m_o / \\dot m_f", "ref": {"paragraph": 22}}],
    "text_chunks": [{"text": f"Фрагмент {i}", "ref": {"paragraph": i}} for i in range(14)],
}
for _i, _p in enumerate(DOC_NOTE["params"]):
    _p["value_id"] = f"params/{_i}"
    _p["needs_confirm"] = _p["confidence"] < 0.8

DOC_STL = {
    "schema": "zapusk.doc/1", "file_id": F_STL, "kind": "model3d", "reader": {"name": "geom-trimesh", "version": "4.5.3"}, "status": "ok", "errors": [],
    "geometry": {"bbox_mm": [62.0, 62.0, 148.5], "volume_mm3": 81234.5, "area_mm2": 40211.2, "watertight": True, "min_wall_mm": 1.2,
                 "overhang_area_mm2": 1520.0, "units_guess": "mm", "mass_kg": 0.724, "density_kg_m3": 8910, "material_code": "CuCrZr",
                 "bodies": 1, "triangles": 184220, "build_axis": "Z", "overhang_angle_deg": 45, "checks": {},
                 "values": {"volume_mm3": {"value": 81234.5, "unit": "мм³", "ref": {"face": "all"}, "confidence": 0.99, "value_id": "geometry/volume_mm3", "needs_confirm": False},
                            "min_wall_mm": {"value": 1.2, "unit": "мм", "ref": {"face": 41}, "confidence": 0.7, "value_id": "geometry/min_wall_mm", "needs_confirm": True}}},
    "title_block": None, "dimensions": [], "params": [], "tables": [], "formulas": [], "text_chunks": [],
}

# Слова из содержимого файлов: на en/zh они остаются как в файле
FILE_TEXT = [NOTE, "Камера охлаждения.stl", "Параметры камеры.xlsx", "Скан ТЗ.pdf", "Отчёт по испытаниям.docx", "Корпус форсунок.sldprt", "Сборка ТНА.step", "Сопло.step",
             "Двигатель 2 кН", "Тяга номинальная", "Давление в камере сгорания", "Горючее", "керосин РГ-1", "Окислитель", "жидкий кислород", "Км",
             "Расход охладителя", "кг/с", "МПа", "мм³", "мм", "Н"] + [title for _, title, _ in CONVS]  # названия диалогов в выборе — данные пользователя


def chat_sources():
    return [
        {"citation_id": 1, "chunk_id": "u-1", "source": NOTE, "page": 4, "chapter": "", "excerpt": "Номинальная тяга двигателя P = 2000 Н при давлении 6 МПа.",
         "origin": "user_file", "file_id": F_NOTE, "file_name": "записка.docx", "ref": {"page": 4}},
        {"citation_id": 2, "chunk_id": "u-2", "source": "Параметры камеры.xlsx", "page": None, "chapter": "", "excerpt": "Км = 2,6",
         "origin": "user_file", "file_id": F_XLSX, "file_name": "Параметры камеры.xlsx", "ref": {"sheet": "Расчёт", "cell": "B3"}},
        {"citation_id": 3, "chunk_id": "c-1", "source": "Добровольский. Жидкостные ракетные двигатели", "page": 112, "chapter": "Гл. 3", "excerpt": "Удельный импульс …", "origin": "core"},
    ]


class FilesMock(CardMock):
    """CardMock (Лаборатория с карточкой) + /projects, /user-files/*, ответы ядра с метками источника."""

    def __init__(self):
        super().__init__()
        # После «Перенести в Лабораторию» тяга в карточке — из файла пользователя (origin=user_file, T146-A)
        self.state = copy.deepcopy(self.state)
        thrust = next(f for f in self.state["confirm_card"]["fields"] if f["key"] == "thrust_N")
        thrust.update(origin="user_file", source_text="Тяга номинальная: 5000 Н")
        self.projects = [dict(PROJECT)]
        self.files = [
            ufile(F_XLSX, "Параметры камеры.xlsx", ".xlsx", 48_213, "reading", created=ago(minutes=1)),
            ufile(F_NOTE, NOTE, ".docx", 1_284_330, "ready", "note", total=6, confirm=2, chunks=14, created=ago(hours=1)),
            ufile(F_STL, "Камера охлаждения.stl", ".stl", 9_400_512, "ready", "model3d", total=2, confirm=1, chunks=0, created=ago(hours=5)),
            ufile(F_PDF, "Скан ТЗ.pdf", ".pdf", 22_018_000, "error", error="reader_failed", created=ago(days=1)),
        ]
        self.list_gets = 0
        self.uploads = []
        self.held = []
        self.deleted = []
        self.sources = chat_sources()
        self.busy_once = False  # первый DELETE → 409 file_busy (файл ещё индексируется)
        self.confirmed = {}
        self.value_posts = []
        self.to_lab = []
        self.rag = []
        self.fail_next_upload = False
        self.paths = []

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        self.paths.append(path)
        q = parse_qs(url.query)
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        body = {}
        if req.post_data and "json" in (req.headers.get("content-type") or ""):
            body = json.loads(req.post_data)
        if path.startswith(("/projects", "/user-files")) and not authed:
            return self.err(route, 401, "auth_required")
        if path == "/projects" and req.method == "GET":
            return self.ok(route, {"items": self.projects})
        if path == "/projects" and req.method == "POST":
            p = {**PROJECT, "id": f"p-{len(self.projects) + 1}", "title": body["title"], "files_count": 0}
            self.projects.append(p)
            return self.ok(route, p, 201)
        if path == "/user-files" and req.method == "GET":
            assert q.get("project_id") == [PROJECT["id"]], q
            self.list_gets += 1
            if self.list_gets >= 3:  # опрос: таблица дочиталась
                for f in self.files:
                    if f["id"] == F_XLSX and f["status"] == "reading":
                        f.update(status="ready", kind="table", values_total=3, chunks=5, read_at=iso(datetime.now(timezone.utc)))
            return self.ok(route, {"items": self.files})
        if path == "/user-files" and req.method == "POST":
            raw = (req.post_data_buffer or b"").decode("utf-8", "replace")
            fields = dict(re.findall(r'name="([a-z_]+)"(?:; filename="[^"]*")?\r\n(?:Content-Type: [^\r]*\r\n)?\r\n(.*?)\r\n--', raw, re.S))
            name = re.search(r'filename="([^"]*)"', raw).group(1)
            self.uploads.append({"project_id": fields.get("project_id"), "name": name})
            if self.fail_next_upload:
                self.fail_next_upload = False
                return self.err(route, 413, "quota_exceeded", "В проекте закончилось место для файлов")
            self.held.append((route, name))  # ответ — из сценария, чтобы увидеть прогресс
            return None
        m = re.fullmatch(r"/user-files/([^/]+)(/document|/values|/to-lab)?", path)
        if m:
            fid, sub = m.group(1), m.group(2)
            f = next((x for x in self.files if x["id"] == fid), None)
            if not f:
                return self.err(route, 404, "not_found")
            if not sub and req.method == "DELETE" and self.busy_once:
                self.busy_once = False
                return self.err(route, 409, "file_busy", "Файл сейчас индексируется, повторите удаление через несколько секунд")
            if not sub and req.method == "DELETE":
                self.deleted.append(fid)
                self.files.remove(f)
                return self.ok(route, None)
            if sub == "/document":
                doc = {F_NOTE: DOC_NOTE, F_STL: DOC_STL}.get(fid)
                return self.ok(route, doc) if doc else self.err(route, 409, "not_ready")
            if sub == "/values" and req.method == "GET":
                return self.ok(route, {"items": list(self.confirmed.get(fid, {}).values())})
            if sub == "/values" and req.method == "POST":
                self.value_posts.append(body)
                doc = DOC_NOTE if fid == F_NOTE else DOC_STL
                store = self.confirmed.setdefault(fid, {})
                for v in body["values"]:
                    if v.get("remove"):
                        store.pop(v["value_id"], None)
                        continue
                    i = int(v["value_id"].split("/")[1]) if v["value_id"].startswith("params/") else None
                    p = doc["params"][i] if i is not None else {}
                    store[v["value_id"]] = {"value_id": v["value_id"], "key": p.get("key"), "label_raw": p.get("label_raw"), "value": p.get("value"),
                                            "unit": p.get("unit"), "si_value": p.get("si_value"), "ref": p.get("ref", {}), "confidence": p.get("confidence", 1),
                                            "source": "read", "confirmed_by": USER["id"], "confirmed_at": iso(datetime.now(timezone.utc))}
                return self.ok(route, {"items": list(store.values())})
            if sub == "/to-lab":
                self.to_lab.append(body)
                applied = [v["key"] for v in self.confirmed.get(fid, {}).values() if v["key"]]
                skipped = [{"value_id": v["value_id"], "reason": "no_key"} for v in self.confirmed.get(fid, {}).values() if not v["key"]]
                return self.ok(route, {"conversation_id": body["conversation_id"], "applied": applied, "skipped": skipped, "draft": self.state})
            return self.ok(route, f)
        if path == "/rag/ask" and req.method == "POST":
            self.rag.append(body)
            return self.ok(route, {"query": body.get("query"), "answer": "Номинальная тяга по вашей записке — 2000 Н [1], Км = 2,6 [2]; типичный диапазон Км для керосина и кислорода — 2,3–2,8 [3].",
                                   "knowledge_status": "grounded", "sources": self.sources})
        if path == f"/conversations/{CONV}/chat" and "моей записке" in (json.loads(req.post_data or "{}").get("text") or ""):
            text = json.loads(req.post_data)["text"]
            n = len(self.messages)
            now = datetime.now(timezone.utc)
            user = {"id": f"m-{n + 1}", "conversation_id": CONV, "role": "user", "content": text, "cad_state_id": None, "has_model_params": False, "created_at": iso(now)}
            answer = {"id": f"m-{n + 2}", "conversation_id": CONV, "role": "assistant", "content": "По вашей записке тяга 2000 Н [1], Км = 2,6 [2]. Для пары керосин — кислород это в типичном диапазоне [3].",
                      "cad_state_id": None, "has_model_params": False, "created_at": iso(now)}
            self.messages += [user, answer]
            return self.ok(route, {"conversation_id": CONV, "request_id": "r", "user_message": user, "assistant_message": answer, "action": "answered",
                                   "knowledge_status": "grounded", "sources": self.sources, "draft": self.state, "generation": {}})
        return super().handle(route)

    def release(self, status=202):
        route, name = self.held.pop(0)
        f = ufile(f"f-new-{len(self.files)}", name, "." + name.rsplit(".", 1)[1].lower(), 512_000, "queued", created=iso(datetime.now(timezone.utc)))
        self.files.insert(0, f)
        route.fulfill(status=status, content_type="application/json", body=json.dumps(f, ensure_ascii=False))


def context(p, lang, theme, width, gl=False, authed=True):
    mobile = width < 600
    browser = p.chromium.launch(args=GL if gl else NO_GL)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale={"ru": "ru-RU", "en": "en-US", "zh": "zh-CN"}[lang],
                              timezone_id="Europe/Moscow", has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
    if authed:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    ctx.add_init_script(init)
    return browser, ctx


def drop(page, names):
    """Перетаскивание файлов в зону загрузки (DataTransfer с File, как у браузера)."""
    dt = page.evaluate_handle("""(names) => {
        const dt = new DataTransfer();
        for (const n of names) dt.items.add(new File([new Uint8Array(4096).fill(80)], n, { type: 'application/octet-stream' }));
        return dt;
    }""", names)
    zone = page.locator("[data-dropzone]")
    zone.dispatch_event("dragover", {"dataTransfer": dt})
    zone.dispatch_event("drop", {"dataTransfer": dt})


def drop_big(page, name, size):
    """Перетаскивание файла с настоящим размером > 100 МБ: у File переопределён size, содержимое не создаётся."""
    page.locator("[data-dropzone]").evaluate("""(zone, [name, size]) => {
        const f = new File([new Uint8Array(1024).fill(73)], name, { type: 'application/step' });
        Object.defineProperty(f, 'size', { get: () => size });
        for (const type of ['dragover', 'drop']) {
            const ev = new DragEvent(type, { bubbles: true, cancelable: true });
            Object.defineProperty(ev, 'dataTransfer', { value: { files: [f], types: ['Files'], dropEffect: 'copy' } });
            zone.dispatchEvent(ev);
        }
    }""", [name, size])


BIG = 1_288_490_189  # 1,2 ГБ


def no_overflow(page):
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"
    clipped = page.evaluate("""() => [...document.querySelectorAll('[data-user-files] p, [data-user-files] span, [data-user-files] h3, [data-user-files] button, [data-user-files] label')]
        .filter(e => e.offsetParent && e.textContent.trim() && !e.closest('.sr-only') && e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible')
        .map(e => e.textContent.trim().slice(0, 60))""")
    assert not clipped, f"обрезанный текст: {clipped}"


def cyrillic_left(page):
    text = page.evaluate("() => [document.querySelector('[data-header-title]')?.innerText ?? '', document.querySelector('[data-user-files]').innerText,"
                         " document.querySelector('[role=alertdialog]')?.innerText ?? ''].join('\\n')")
    for s in sorted(FILE_TEXT, key=len, reverse=True):
        text = text.replace(s, "")
    return sorted(set(re.findall(r"[А-Яа-яЁё][А-Яа-яЁё\s.,«»:-]*", text)))


def shot(page, name):
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"{name}.png"))


def card(page):
    return page.locator(f"[data-file-card='{F_NOTE}']")


def row(page, label):
    return card(page).locator("li[data-level]").filter(has_text=label)


def leave_in_app(page, path):
    """Переход внутри приложения (без перезагрузки): страница размонтируется, а JS продолжает работать"""
    page.evaluate("(p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }", path)


def run_leave(p):
    """Ушли со страницы во время очереди: текущая загрузка отменяется, следующие файлы не отправляются"""
    mock = FilesMock()
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    expect(page.locator("li[data-file]").first).to_be_visible(timeout=15000)
    drop(page, ["Первый.step", "Второй.step", "Третий.step", "Четвёртый.step"])
    for _ in range(100):
        if len(mock.uploads) >= 3:
            break
        page.wait_for_timeout(50)
    page.wait_for_timeout(300)
    # до трёх файлов сразу, четвёртый ждёт
    assert sorted(u["name"] for u in mock.uploads) == sorted(["Первый.step", "Второй.step", "Третий.step"]), mock.uploads
    leave_in_app(page, "/")
    expect(page.locator("[data-dropzone]")).to_have_count(0, timeout=10000)
    try:
        mock.release()  # ответ на уже отменённый запрос — браузер его не примет
    except Exception:  # noqa: BLE001
        pass
    page.wait_for_timeout(1500)
    assert len(mock.uploads) == 3, mock.uploads
    assert not errors, errors
    browser.close()
    print("ok leave", flush=True)


def run_ru(p, theme, width, lab=True):
    mock = FilesMock()
    mobile = width < 600
    browser, ctx = context(p, "ru", theme, width, gl=lab)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    tag = f"ru_{width}_{theme}"
    page.goto(BASE + "/account/knowledge")

    # 1. Список: статусы, фрагменты, ошибка; опрос, пока таблица читается
    # 22.12 (дизайнер): название — видимый h1 страницы, в шапке его нет (не дважды подряд)
    expect(page.get_by_role("heading", level=1)).to_have_text("Мои файлы")
    expect(page.locator("[data-header-title]")).to_have_text("")
    files = page.locator("li[data-file]")
    expect(files).to_have_count(4)
    expect(page.get_by_text("В общее ядро ЗАПУСК файлы не попадают", exact=False)).to_be_visible()
    expect(page.get_by_text("PDF, DOCX, XLSX, CSV, STEP, STL, 3MF, OBJ — до 100 МБ каждый")).to_be_visible()
    note = page.locator(f"li[data-file='{F_NOTE}']")
    expect(note.locator("[data-status-badge]")).to_have_text("Прочитан")
    expect(note.locator("[data-counts]")).to_have_text("фрагментов: 14 · значений: 6 · с низкой уверенностью: 2")
    expect(page.locator(f"li[data-file='{F_PDF}'] [data-file-error]")).to_have_text("Читатель не смог разобрать файл")
    expect(page.locator(f"li[data-file='{F_PDF}'] [data-status-badge]")).to_have_text("Ошибка чтения")
    expect(page.locator(f"li[data-file='{F_XLSX}']")).to_have_attribute("data-status", "reading", timeout=2000)
    shot(page, f"files_{tag}_list")
    expect(page.locator(f"li[data-file='{F_XLSX}']")).to_have_attribute("data-status", "ready", timeout=12000)
    expect(page.locator(f"li[data-file='{F_XLSX}'] [data-counts]")).to_contain_text("фрагментов: 5")

    # 2. Закрытый формат: подсказка STEP/PDF для SolidWorks, остальные САПР под катом
    drop(page, ["Корпус форсунок.sldprt"])
    hint = page.locator("[data-closed-hint='solidworks']")
    expect(hint).to_contain_text("закрытый формат SolidWorks")
    expect(hint).to_contain_text("STEP: Файл → Сохранить как… → STEP AP214 (*.step)")
    hint.locator("summary").click()
    for cad in ("КОМПАС-3D", "T-FLEX CAD", "Siemens NX", "Autodesk Inventor", "nanoCAD"):
        expect(hint).to_contain_text(cad)
    assert not mock.uploads, "закрытый формат не должен уходить на сервер"
    hint.scroll_into_view_if_needed()
    shot(page, f"files_{tag}_closed_hint")
    hint.get_by_role("button", name="Скрыть подсказку").click()
    expect(hint).to_have_count(0)

    # 3. Загрузка перетаскиванием: прогресс → 202 queued; второй файл — 413 от сервера
    page.evaluate("window.scrollTo(0, 0)")
    drop(page, ["Отчёт по испытаниям.docx"])
    bar = page.get_by_role("progressbar", name="Загрузка «Отчёт по испытаниям.docx»")
    expect(bar).to_be_visible()
    for _ in range(50):
        if mock.held:
            break
        page.wait_for_timeout(100)
    assert mock.uploads[-1] == {"project_id": PROJECT["id"], "name": "Отчёт по испытаниям.docx"}, mock.uploads
    shot(page, f"files_{tag}_uploading")
    mock.release()
    expect(bar).to_have_count(0)
    expect(page.locator("li[data-file]").first).to_contain_text("Отчёт по испытаниям.docx")
    expect(page.locator("li[data-file]").first.locator("[data-status-badge]")).to_have_text("В очереди")
    mock.fail_next_upload = True
    page.locator("[data-file-input]").set_input_files({"name": "Сопло.step", "mimeType": "application/step", "buffer": b"ISO-10303-21;" * 64})
    expect(page.locator("li[data-upload='error']").first).to_contain_text("В проекте закончилось место для файлов")
    drop_big(page, "Сборка ТНА.step", BIG)
    big = page.locator("li[data-upload='error']").filter(has_text="Сборка ТНА.step")
    expect(big).to_contain_text("Файл больше 100 МБ")
    expect(big).to_contain_text("1,2 ГБ")
    # лимит 100 МБ: 150 МБ уже не проходит
    drop_big(page, "Корпус ТНА.step", 150 * 1024 * 1024)
    mid = page.locator("li[data-upload='error']").filter(has_text="Корпус ТНА.step")
    expect(mid).to_contain_text("Файл больше 100 МБ")
    page.locator("[data-file-input]").set_input_files({"name": "макрос.xlsm", "mimeType": "application/octet-stream", "buffer": b"PK" * 64})
    expect(page.locator("li[data-upload='error']").first).to_contain_text("Формат .xlsm не читается")
    assert len(mock.uploads) == 2, mock.uploads

    # 4. «Как я понял»: значения со ссылкой на место и уверенностью; низкая уверенность — вручную
    note.locator("[data-open-card]").click()
    expect(card(page)).to_be_visible()
    expect(row(page, "Тяга")).to_contain_text(re.compile(r"2\s000 Н"))
    expect(row(page, "Тяга")).to_contain_text("«Тяга номинальная» · абз. 13 · уверенность 95 %")
    expect(row(page, "Давление в камере")).to_contain_text("6 МПа")
    expect(row(page, "Давление в камере")).to_contain_text("табл. 1, r2c3")
    expect(row(page, "Топливо")).to_contain_text("керосин РГ-1")
    expect(row(page, "Окислитель")).to_contain_text("жидкий кислород")
    of = row(page, "Соотношение компонентов")
    expect(of).to_contain_text("2,6")
    expect(of).to_have_attribute("data-level", "atypical")
    expect(of).to_contain_text("уверенность 62 %")
    expect(of).to_contain_text("Низкая уверенность чтения")
    expect(row(page, "Расход охладителя")).to_contain_text("нет поля Лаборатории")
    expect(card(page).locator("[data-waiting]")).to_have_attribute("data-waiting", "2")
    expect(card(page).locator("[data-to-lab]")).to_have_text(re.compile(r"Перенести в Лабораторию \(4\)"))
    expect(card(page)).to_contain_text("таблиц: 1, формул: 2, фрагментов текста: 14")
    card(page).scroll_into_view_if_needed()
    shot(page, f"files_{tag}_card")
    of.get_by_role("checkbox", name="Подтверждаю вручную").check()
    expect(of).to_have_attribute("data-level", "ok")
    expect(card(page).locator("[data-waiting]")).to_have_attribute("data-waiting", "1")
    expect(card(page).locator("[data-to-lab]")).to_have_text(re.compile(r"\(5\)"))
    card(page).get_by_role("combobox").select_option(CONV)
    card(page).locator("[data-to-lab]").click()
    page.wait_for_url(re.compile(r"/lab$"), timeout=10000)
    assert mock.value_posts == [{"values": [{"value_id": f"params/{i}"} for i in range(5)]}], mock.value_posts
    assert mock.to_lab == [{"conversation_id": CONV}], mock.to_lab

    # 5. Лаборатория: ответ с метками источника
    if lab:
        box = page.get_by_placeholder("Опишите нужную вам деталь")
        box.wait_for(timeout=20000)
        page.wait_for_function("(el) => !el.disabled", arg=box.element_handle(), timeout=20000)
        box.fill("Какая тяга в моей записке?")
        box.press("Enter")
        expect(page.get_by_text("По вашей записке тяга 2000 Н")).to_be_visible(timeout=10000)
        expect(page.locator("[data-field-key='thrust_N']").first).to_contain_text("из вашего файла: «Тяга номинальная: 5000 Н»")
        src = page.locator("details").filter(has_text="Источники из ядра знаний (3)").last
        src.locator("summary").click()
        expect(src.locator("[data-source-origin='user_file']").first).to_have_text("ваш файл: записка.docx, с. 4")
        expect(src.locator("[data-source-origin='user_file']").nth(1)).to_have_text("ваш файл: Параметры камеры.xlsx, лист Расчёт, B3")
        expect(src.locator("[data-source-origin='core']")).to_have_text("ядро ЗАПУСК")
        src.scroll_into_view_if_needed()
        shot(page, f"lab_{tag}_sources")

    # 6. Удаление с подтверждением: удалятся и фрагменты из поиска
    page.goto(BASE + "/account/knowledge")
    expect(page.locator("li[data-file]")).to_have_count(5)
    page.locator(f"li[data-file='{F_STL}'] [data-delete]").click()
    dialog = page.get_by_role("alertdialog", name="Удалить файл?")
    expect(dialog).to_contain_text("Удалятся и фрагменты из поиска")
    expect(dialog).to_contain_text("Камера охлаждения.stl")
    shot(page, f"files_{tag}_delete")
    mock.busy_once = True
    dialog.get_by_role("button", name="Удалить").click()
    expect(dialog.locator("[data-delete-error]")).to_have_text("Файл ещё читается, попробуйте удалить через несколько секунд")
    assert mock.deleted == [], mock.deleted
    dialog.get_by_role("button", name="Удалить").click()
    expect(dialog).to_have_count(0)
    expect(page.locator(f"li[data-file='{F_STL}']")).to_have_count(0)
    assert mock.deleted == [F_STL], mock.deleted

    # 7. Ядро знаний /knowledge: метки источника в ответе
    if not mobile or theme == "dark":
        page.goto(BASE + "/knowledge")
        box = page.get_by_label("Поиск по ядру знаний")
        box.fill("Какая тяга в моей записке?")
        box.press("Enter")
        src = page.locator("details").filter(has_text="Источники из ядра знаний (3)")
        src.locator("summary").click()
        expect(src.locator("[data-source-origin='user_file']").first).to_have_text("ваш файл: записка.docx, с. 4")
        expect(src.locator("[data-source-origin='core']")).to_have_text("ядро ЗАПУСК")
        src.scroll_into_view_if_needed()
        shot(page, f"knowledge_{tag}_sources")

    assert not errors, errors
    browser.close()
    print("ok", tag, flush=True)


def run_lang(p, lang, theme, width):
    """en/zh: список, подсказка, загрузка с ошибкой, карточка, удаление — без кириллицы, кроме содержимого файлов."""
    mock = FilesMock()
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    tag = f"{lang}_{width}_{theme}"
    page.goto(BASE + "/account/knowledge")
    expect(page.locator("li[data-file]")).to_have_count(4)
    expect(page.get_by_role("heading", level=1)).to_have_text({"en": "My files", "zh": "我的文件"}[lang])
    drop(page, ["Корпус форсунок.sldprt"])
    page.locator("[data-closed-hint] summary").click()
    drop_big(page, "Сборка ТНА.step", BIG)
    expect(page.locator("li[data-upload='error']")).to_contain_text({"en": "1.2 GB", "zh": "1.2 GB"}[lang])
    page.locator(f"li[data-file='{F_NOTE}'] [data-open-card]").click()
    expect(card(page)).to_be_visible()
    expect(row(page, {"en": "Chamber pressure", "zh": "燃烧室压力"}[lang])).to_contain_text({"en": "table 1, r2c3", "zh": "表 1，r2c3"}[lang])
    page.locator(f"li[data-file='{F_STL}'] [data-open-card]").click()
    expect(page.locator(f"[data-file-card='{F_STL}'] [data-geometry]")).to_be_visible()
    page.wait_for_timeout(300)
    left = cyrillic_left(page)
    assert not left, f"{tag}: кириллица в интерфейсе: {left}"
    no_overflow(page)
    shot(page, f"files_{tag}_full")
    page.locator(f"li[data-file='{F_PDF}'] [data-delete]").click()
    expect(page.get_by_role("alertdialog")).to_be_visible()
    mock.busy_once = True
    page.locator("[data-confirm-delete]").click()
    expect(page.locator("[data-delete-error]")).to_have_text({"en": "The file is still being read. Try deleting it again in a few seconds", "zh": "文件仍在读取中，请过几秒再删除"}[lang])
    left = cyrillic_left(page)
    assert not left, f"{tag}: кириллица в окне удаления: {left}"
    shot(page, f"files_{tag}_delete")
    assert not errors, errors
    browser.close()
    print("ok", tag, flush=True)


def run_layout(p, theme, width):
    """ru: геометрия STL, вид без переполнения на ширине; гость видит приглашение войти."""
    mock = FilesMock()
    browser, ctx = context(p, "ru", theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    page.locator(f"li[data-file='{F_STL}'] [data-open-card]").click()
    geo = page.locator(f"[data-file-card='{F_STL}'] [data-geometry]")
    expect(geo).to_contain_text("62 × 62 × 148,5 мм")
    expect(geo).to_contain_text("CuCrZr")
    expect(page.locator(f"[data-file-card='{F_STL}'] li[data-level]").filter(has_text="Минимальная стенка")).to_contain_text("грань 41")
    no_overflow(page)
    geo.scroll_into_view_if_needed()
    shot(page, f"files_ru_{width}_{theme}_geometry")
    browser.close()
    browser, ctx = context(p, "ru", theme, width, authed=False)
    page = ctx.new_page()
    FilesMock().install(page)
    page.goto(BASE + "/account/knowledge")
    expect(page.get_by_test_id("user-files-guest")).to_contain_text("Войдите, чтобы загружать свои файлы")
    shot(page, f"files_ru_{width}_{theme}_guest")
    browser.close()
    print("ok layout", width, theme, flush=True)


XSS_DOCX = '<img src=x onerror="window.__xss=1">.docx'
XSS_PDF = '"><svg onload="window.__xss=2">.pdf'
XSS_EXCERPT = 'Тяга $\\href{javascript:window.__xss=3}{P}$ и $\\url{javascript:window.__xss=4}$, $\\htmlClass{x}{y}$ <b onclick="window.__xss=5">жирный</b>'


def no_injected(page, scope):
    found = page.evaluate("""(sel) => {
        const root = document.querySelector(sel);
        if (!root) return ['нет ' + sel];
        const bad = [...root.querySelectorAll('img[src="x"], svg[onload], [onerror], [onload], [onclick], b')].map((e) => e.outerHTML.slice(0, 80));
        bad.push(...[...root.querySelectorAll('a[href]')].filter((a) => /^\\s*javascript:/i.test(a.getAttribute('href'))).map((a) => a.outerHTML.slice(0, 80)));
        if (window.__xss) bad.push('window.__xss=' + window.__xss);
        return bad;
    }""", scope)
    assert not found, f"разметка из данных попала в DOM ({scope}): {found}"


def run_xss(p, base, flag):
    """Имена файлов с HTML и excerpt с \\href/\\url/\\htmlClass выводятся текстом (замечание 2 ревью #95)."""
    mock = FilesMock()
    mock.sources = [dict(mock.sources[0], source=XSS_DOCX, file_name=XSS_DOCX, excerpt=XSS_EXCERPT),
                    dict(mock.sources[1], source=XSS_PDF, file_name=XSS_PDF, ref={"page": 2}), mock.sources[2]]
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: (errors.append("alert: " + d.message), d.dismiss()))
    mock.install(page)
    if flag:
        mock.files[0].update(name=XSS_DOCX)
        mock.files[3].update(name=XSS_PDF)
        page.goto(base + "/account/knowledge")
        expect(page.locator("li[data-file]")).to_have_count(4)
        expect(page.locator("li[data-file]").filter(has_text=XSS_DOCX)).to_have_count(1)
        expect(page.locator("li[data-file]").filter(has_text=XSS_PDF)).to_have_count(1)
        no_injected(page, "[data-user-files]")
        page.locator("li[data-file]").filter(has_text=XSS_PDF).locator("[data-delete]").click()
        expect(page.get_by_role("alertdialog")).to_contain_text(f"Файл «{XSS_PDF}» будет удалён")
        no_injected(page, "[role=alertdialog]")
        shot(page, "files_ru_1440_light_xss")
        page.keyboard.press("Escape")
    page.goto(base + "/knowledge")
    box = page.get_by_label("Поиск по ядру знаний")
    box.fill("Какая тяга в моей записке?")
    box.press("Enter")
    src = page.locator("details").filter(has_text="Источники из ядра знаний (3)")
    src.locator("summary").click()
    expect(src.locator("[data-source-origin='user_file']").first).to_have_text(f"ваш файл: {XSS_DOCX}, с. 4")
    expect(src.locator("[data-source-origin='user_file']").nth(1)).to_have_text(f"ваш файл: {XSS_PDF}, с. 2")
    expect(src).to_contain_text(XSS_DOCX)
    expect(src).to_contain_text('<b onclick="window.__xss=5">жирный</b>')
    page.evaluate("document.querySelector('details[open]')?.setAttribute('data-xss-scope', '')")
    no_injected(page, "[data-xss-scope]")
    shot(page, f"knowledge_xss_{'on' if flag else 'off'}")
    assert not errors, errors
    browser.close()
    print("ok xss", "on" if flag else "off", flush=True)


def run_flag_off(p):
    """Сборка без VITE_USER_FILES_ENABLED: прежняя заглушка, меток источника нет."""
    mock = FilesMock()
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE_OFF + "/account/knowledge")
    expect(page.locator("[data-header-title]")).to_have_text("Личное ядро знаний")
    expect(page.locator("[data-user-files]")).to_have_count(0)
    page.goto(BASE_OFF + "/knowledge")
    box = page.get_by_label("Поиск по ядру знаний")
    box.fill("Какая тяга в моей записке?")
    box.press("Enter")
    src = page.locator("details").filter(has_text="Источники из ядра знаний (3)")
    src.locator("summary").click()
    expect(src.locator("li")).to_have_count(3)
    # Флаги фронта и сервера могут разойтись: «ваш файл» показывается всегда, «ядро ЗАПУСК» — только с флагом
    expect(src.locator("[data-source-origin='user_file']")).to_have_count(2)
    expect(src.locator("[data-source-origin='user_file']").first).to_have_text("ваш файл: записка.docx, с. 4")
    expect(src.locator("[data-source-origin='core']")).to_have_count(0)
    shot(page, "knowledge_flag_off_sources")
    assert not [x for x in mock.paths if x.startswith(("/user-files", "/projects"))], "без флага экран не ходит в /user-files"
    browser.close()
    print("ok flag-off", flush=True)


if __name__ == "__main__":
    only = os.environ.get("ONLY", "")
    with sync_playwright() as p:
        if only in ("", "off"):
            run_flag_off(p)
        if only in ("", "xss"):
            run_xss(p, BASE, True)
            run_xss(p, BASE_OFF, False)
        if only in ("", "leave"):
            run_leave(p)
        if only in ("", "ru"):
            run_ru(p, "light", 1440)
            run_ru(p, "dark", 390)
            run_ru(p, "dark", 1440, lab=False)
            run_ru(p, "light", 390, lab=False)
        if only in ("", "lang"):
            run_lang(p, "en", "light", 1440)
            run_lang(p, "zh", "dark", 390)
        if only in ("", "layout"):
            run_layout(p, "light", 390)
            run_layout(p, "dark", 1440)
    print("OK")
