"""T184: загрузка файлов через чат Лаборатории (в поиске /knowledge загрузки нет), на мок-API по контракту бэкенда T184
(mrkriodev/zapusk, ветка feature/t184-chat-attach: POST /user-files с conversation_id, GET /conversations/{id}/attachments,
progress {stage, percent, eta_s, overdue}, POST /user-files/{id}/to-lab с value_ids → draft_revision, GET /user-files/{id}/preview-mesh).

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    python3 e2e/site_chat_attach.py [OUT_DIR]

SITE_E2E_URL_USER_FILES переопределяет адрес сборки с флагом.

Сценарии (ru; 1440 светлая и 390 тёмная, на 390 — без горизонтальной прокрутки и обрезанных подписей):
  D01.docx — скрепка → «Загружается» → «Проверка» → сообщение-вложение «Читается ≈N%»; сервер дважды занижает процент — на экране
             он не откатывается; дольше оценки — «Ещё читаю…» на 95 %; «Прочитан» → «Как я понял» (ваш файл): 50 кН, 7,0 МПа, 0,08 МПа,
             2,6 (низкая уверенность — не отмечено); отмечаем 2,6 → «Применить к объекту (4)» → to-lab с value_ids и
             expected_draft_revision → «Применено… версия объекта 4» (ревизия +1), в карточке Лаборатории тяга «из вашего файла»;
  X02.xlsx — перетаскивание в чат → значения применены, метка «ваш файл», ссылка на ячейку;
  STEP     — «Как я понял» с габаритами и объёмом → «Открыть в Студии»: preview-mesh сначала 409 mesh_not_ready, затем сетка;
  150 МБ   — прогресс загрузки виден, поле ввода и кнопки чата доступны, пока файл грузится;
  ошибки   — 250 МБ → «больше 180 МБ» (предел сервера из /user-files/formats) без запроса; .sldprt → подсказка про STEP; 5xx → «Повторить»;
  гость    — скрепка на пустом экране → окно «Зарегистрируйтесь или войдите», POST /user-files не уходит;
  /knowledge — скрепки и перетаскивания нет, вложение из прежней истории не видно, вопрос уходит без file_ids;
  старый сервер — /capabilities без features.chat_attach: скрепки нет в Лаборатории, /knowledge и у гостя, к /user-files ни одного запроса;
  сирота   — пустой экран: .sldprt → объект не создаётся; 422 signature_mismatch и 422 валидации → объект удалён (DELETE), понятный
             текст на пустом экране; 5xx → «Повторить» создаёт объект заново.
"""
import copy
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import CAPS, CONV, CardMock, draft  # noqa: E402
from site_mock_api import USER, iso  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL_USER_FILES", "http://localhost:4174").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/chat_attach")
GL = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
CHATS_PROJECT = "p-chat-files"
MB = 1024 * 1024
LOGIN_TITLE = "Зарегистрируйтесь или войдите"


def param(i, key, label, value, unit, si, ref, conf):
    return {"value_id": f"params/{i}", "key": key, "label_raw": label, "value": value, "unit": unit, "si_value": si, "ref": ref,
            "confidence": conf, "needs_confirm": conf < 0.8}


def doc(fid, kind, params=(), geometry=None):
    return {"schema": "zapusk.doc/1", "file_id": fid, "kind": kind, "reader": {"name": "mock", "version": "1"}, "status": "ok", "errors": [],
            "geometry": geometry, "title_block": None, "params": list(params), "dimensions": [], "tables": [], "formulas": [], "text_chunks": []}


# D01: расчётная записка — тяга 50 кН, давление в камере 7,0 МПа, на срезе 0,08 МПа, Км 2,6 (низкая уверенность)
DOCS = {
    "D01.docx": doc("f-d01", "note", [
        param(0, "thrust_N", "Тяга номинальная", 50, "кН", 50000, {"paragraph": 8}, 0.95),
        param(1, "Pc_MPa", "Давление в камере сгорания", 7.0, "МПа", 7e6, {"table": 0, "cell": "r2c3"}, 0.93),
        param(2, "Pe_MPa", "Давление на срезе сопла", 0.08, "МПа", 8e4, {"table": 0, "cell": "r3c3"}, 0.9),
        param(3, "OF_ratio", "Км", 2.6, None, 2.6, {"table": 0, "cell": "r4c3"}, 0.62),
    ]),
    "X02.xlsx": doc("f-x02", "table", [
        param(0, "thrust_N", "Тяга", 5000, "Н", 5000, {"sheet": "Расчёт", "cell": "B3"}, 0.97),
        param(1, "Pc_MPa", "Pк", 6.5, "МПа", 6.5e6, {"sheet": "Расчёт", "cell": "B4"}, 0.96),
    ]),
    "Сопло.step": doc("f-step", "model3d", geometry={
        "bbox_mm": [120.0, 120.0, 310.5], "volume_mm3": 412345.6, "area_mm2": 98211.0, "watertight": True, "min_wall_mm": 1.5,
        "overhang_area_mm2": 0.0, "units_guess": "mm", "mass_kg": None, "density_kg_m3": None, "material_code": None, "bodies": 1,
        "triangles": 52000, "build_axis": "Z", "overhang_angle_deg": 45, "checks": {},
        "values": {"volume_mm3": {"value": 412345.6, "unit": "мм³", "ref": {"face": "all"}, "confidence": 0.99, "value_id": "geometry/volume_mm3", "needs_confirm": False}}}),
}
EXT_KIND = {"D01.docx": "note", "X02.xlsx": "table", "Сопло.step": "model3d"}

# Ход чтения по опросам GET /attachments: сервер иногда занижает оценку — экран не должен откатываться
SCHEDULE = {
    "D01.docx": [("queued", 0, False), ("reading", 40, False), ("reading", 25, False), ("reading", 60, False), ("reading", 95, True), ("reading", 95, True), ("ready", 100, False)],
    "X02.xlsx": [("reading", 50, False), ("ready", 100, False)],
    "Сопло.step": [("reading", 30, False), ("reading", 70, False), ("ready", 100, False)],
}


class AttachMock(CardMock):
    def __init__(self):
        super().__init__()
        self.state = copy.deepcopy(self.state)
        self.files = {}  # id → UserFile
        self.order = []  # id в порядке загрузки
        self.polls = {}  # id → номер опроса
        self.uploads = []  # (conversation_id, project_id, name)
        self.to_lab = []
        self.rag = []
        self.mesh_gets = 0
        self.fail_next = None  # (status, code[, message | detail])
        self.features = {"chat_attach": True}  # None — старый сервер: поля features нет
        self.hold = False
        self.held = []

    def file_for(self, name, size, project):
        fid = DOCS[name]["file_id"] if name in DOCS else f"f-{len(self.files) + 1}"
        ext = "." + name.rsplit(".", 1)[1].lower()
        f = {"id": fid, "project_id": project, "name": name, "ext": ext, "size": size, "sha256": "ab" * 32, "status": "queued", "error_code": None,
             "kind": None, "reader": None, "values_total": 0, "values_confirm": 0, "values_confirmed": 0, "chunks": None, "uploaded_by": USER["id"],
             "created_at": iso(datetime.now(timezone.utc)), "read_at": None, "progress": {"stage": "queued", "percent": 0, "eta_s": 12, "overdue": False}}
        self.files[fid] = f
        self.order.append(fid)
        return f

    def advance(self, f):
        steps = SCHEDULE.get(f["name"], [("ready", 100, False)])
        n = self.polls.get(f["id"], 0)
        self.polls[f["id"]] = n + 1
        stage, percent, overdue = steps[min(n, len(steps) - 1)]
        f["status"] = stage
        f["progress"] = {"stage": stage, "percent": percent, "eta_s": 0 if overdue or stage == "ready" else 6, "overdue": overdue}
        if stage == "ready":
            d = DOCS.get(f["name"])
            f.update(kind=EXT_KIND.get(f["name"]), values_total=len(d["params"]) if d else 0,
                     values_confirm=sum(p["needs_confirm"] for p in d["params"]) if d else 0, chunks=4, read_at=iso(datetime.now(timezone.utc)))

    def attachment_item(self, f):
        return {"file": f, "message_id": f.get("_message"), "attached_at": f["created_at"], "progress": f["progress"],
                "summary": {"kind": f["kind"], "values_total": f["values_total"], "values_confirm": f["values_confirm"], "error_code": f["error_code"]}}

    def public(self, f):
        return {k: v for k, v in f.items() if not k.startswith("_")}

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        if path == "/capabilities":
            return self.ok(route, CAPS if self.features is None else {**CAPS, "features": self.features})
        if path.startswith("/user-files") and not authed:
            return self.err(route, 401, "auth_required")
        if path == "/user-files/formats":
            return self.ok(route, {"items": [{"ext": e, "enabled": True, "max_bytes": 180 * MB} for e in (".pdf", ".docx", ".xlsx", ".csv", ".step", ".stp", ".stl")],
                                   "max_bytes": 180 * MB})
        if path == "/user-files" and req.method == "POST":
            raw = (req.post_data_buffer or b"").decode("utf-8", "replace")
            fields = dict(re.findall(r'name="([a-z_]+)"\r\n\r\n(.*?)\r\n--', raw, re.S))
            name = re.search(r'filename="([^"]*)"', raw).group(1)
            cid = fields.get("conversation_id")
            self.uploads.append((cid, fields.get("project_id"), name))
            if self.fail_next:
                status, code, *rest = self.fail_next
                self.fail_next = None
                if code is None:  # ошибка валидации FastAPI: detail — массив
                    return route.fulfill(status=status, content_type="application/json", body=json.dumps({"detail": rest[0]}, ensure_ascii=False))
                return self.err(route, status, code, rest[0] if rest else "Сервис временно недоступен")
            if self.hold:
                self.held.append(route)
                return None
            return self.accept(route, name, cid, fields.get("project_id"))
        if path == f"/conversations/{CONV}/attachments":
            items = []
            for fid in self.order:
                f = self.files[fid]
                if f.get("_conv") != CONV:
                    continue
                if f["status"] in ("queued", "reading"):
                    self.advance(f)
                items.append(self.attachment_item(f))
            return self.ok(route, {"conversation_id": CONV, "items": items})
        m = re.fullmatch(r"/user-files/([^/]+)(/document|/to-lab|/preview-mesh)?", path)
        if m and m.group(1) in self.files:
            f = self.files[m.group(1)]
            sub = m.group(2)
            if not sub:
                if f["status"] in ("queued", "reading"):
                    self.advance(f)
                return self.ok(route, self.public(f))
            if sub == "/document":
                return self.ok(route, DOCS.get(f["name"]) or doc(f["id"], "model3d")) if f["status"] == "ready" else self.err(route, 409, "not_ready")
            if sub == "/preview-mesh":
                self.mesh_gets += 1
                if self.mesh_gets == 1:
                    return self.err(route, 409, "mesh_not_ready", "Сетка ещё готовится")
                return route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl"})
            if sub == "/to-lab":
                body = json.loads(req.post_data or "{}")
                self.to_lab.append(body)
                d = DOCS[f["name"]]
                chosen = [p for p in d["params"] if p["value_id"] in body.get("value_ids", [])]
                applied = [p["key"] for p in chosen if p["key"] in {"thrust_N", "Pc_MPa", "OF_ratio"}]
                skipped = [{"value_id": p["value_id"], "reason": "not_in_product"} for p in chosen if p["key"] not in applied]
                rev = self.state["revision"] + 1
                cc = copy.deepcopy(self.state["confirm_card"])
                cc["revision"] = rev
                for fld in cc["fields"]:
                    p = next((p for p in chosen if p["key"] == fld["key"]), None)
                    if p:
                        si = p["si_value"] if fld["key"] == "thrust_N" else p["value"]
                        fld.update(value=si, si_value=p["si_value"], display=f"{p['value']} {p['unit'] or ''}".strip(), origin="user_file",
                                   source_text=f"{p['label_raw']}: {p['value']} {p['unit'] or ''}".strip())
                self.state = draft(rev, cc)
                return self.ok(route, {"conversation_id": body["conversation_id"], "applied": applied, "skipped": skipped, "draft_revision": rev, "draft": self.state})
        if path == "/rag/ask" and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.rag.append(body)
            return self.ok(route, {"query": body.get("query"), "answer": "По вашей записке тяга 50 кН [1].", "knowledge_status": "grounded",
                                   "sources": [{"citation_id": 1, "chunk_id": "u-1", "source": "D01.docx", "page": None, "chapter": "", "excerpt": "Тяга номинальная 50 кН",
                                                "origin": "user_file", "file_id": "f-d01", "file_name": "D01.docx", "ref": {"paragraph": 8}}]})
        return super().handle(route)

    def accept(self, route, name, cid, project):
        f = self.file_for(name, 4096, project or CHATS_PROJECT)
        attachment = None
        if cid:
            now = datetime.now(timezone.utc)
            n = len(self.messages)
            user = {"id": f"m-{n + 1}", "conversation_id": cid, "role": "user", "content": f"Файл: {name}", "cad_state_id": None, "has_model_params": False,
                    "created_at": iso(now), "attachment": {"file_id": f["id"], "name": name, "size": f["size"], "ext": f["ext"]}}
            answer = {"id": f"m-{n + 2}", "conversation_id": cid, "role": "assistant", "content": f"Читаю файл «{name}», это займёт около минуты. Пишите дальше — диалог не ждёт; когда прочитаю, покажу, что понял.", "cad_state_id": None,
                      "has_model_params": False, "created_at": iso(now + timedelta(milliseconds=1))}
            self.messages += [user, answer]
            f["_conv"], f["_message"] = cid, user["id"]
            attachment = {"conversation_id": cid, "message_id": user["id"]}
        return route.fulfill(status=202, content_type="application/json",
                             body=json.dumps({**self.public(f), "attachment": attachment}, ensure_ascii=False))

    def release(self, name):
        route = self.held.pop(0)
        self.accept(route, name, CONV, None)


# 150 МБ без 150 МБ в памяти: File с подменённым size, а XHR перед отправкой отдаёт медленный прогресс по этому размеру
SLOW_XHR = """
(() => {
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    const total = window.__slowUpload;
    if (!total || !(body instanceof FormData)) return send.call(this, body);
    window.__slowUpload = 0;
    let step = 0;
    const tick = () => {
      step += 1;
      if (step <= 12) {  // последний — все байты ушли (у перехваченного запроса Chromium своих событий upload не шлёт)
        this.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded: Math.floor(total * step / 12), total }));
        setTimeout(tick, 400);
      } else send.call(this, body);
    };
    tick();
  };
})();
"""


def context(p, theme, width, authed=True):
    mobile = width < 600
    browser = p.chromium.launch(args=GL)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    init = f"localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','{theme}');sessionStorage.clear();"
    if authed:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False)
    ctx.add_init_script(init + SLOW_XHR)
    return browser, ctx


def pick(page, names, size=None):
    """Выбор файлов скрепкой: системное окно → скрытый input."""
    with page.expect_file_chooser() as fc:
        page.locator("[data-attach]").first.click()
    files = [{"name": n, "mimeType": "application/octet-stream", "buffer": b"P" * 4096} for n in names]
    if size is None:
        fc.value.set_files(files)
        return
    # Большой файл: подменяем size у File в обработчике change
    page.evaluate("""([name, size]) => {
      const input = document.querySelector('[data-attach-input]');
      const f = new File([new Uint8Array(4096).fill(80)], name, { type: 'application/octet-stream' });
      Object.defineProperty(f, 'size', { get: () => size });
      const dt = new DataTransfer(); dt.items.add(f);
      Object.defineProperty(input, 'files', { value: dt.files, configurable: true });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      delete input.files;  // дальше — обычный выбор файла
    }""", [names[0], size])


def drop(page, name):
    dt = page.evaluate_handle("""(n) => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(4096).fill(80)], n)); return dt; }""", name)
    zone = page.locator("[data-chat-dropzone]").first
    zone.dispatch_event("dragenter", {"dataTransfer": dt})
    expect(page.get_by_text("Отпустите, чтобы приложить файл")).to_be_visible()
    zone.dispatch_event("drop", {"dataTransfer": dt})


def bubble(page, name):
    return page.locator("li[data-attachment]").filter(has_text=name).last


def no_overflow(page):
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"
    clipped = page.evaluate("""() => [...document.querySelectorAll('[data-attachment] p, [data-attachment] span, [data-attachment] button, [data-understood] label, [data-understood] h3')]
        .filter(e => e.offsetParent && e.textContent.trim() && e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible')
        .map(e => e.textContent.trim().slice(0, 60))""")
    assert not clipped, f"обрезанный текст: {clipped}"
    wide = page.evaluate("""() => [...document.querySelectorAll('[data-attachment], [data-understood]')]
        .filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).length""")
    assert wide == 0, f"вложение шире экрана: {wide}"


def shot(page, name):
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"{name}.png"))


def seen_percents(page, name, until, timeout=30000):
    """Собираем проценты «Читается ≈N%», пока статус не станет until."""
    seen = []
    status = bubble(page, name).locator("[data-attach-status]")
    deadline = datetime.now() + timedelta(milliseconds=timeout)
    while datetime.now() < deadline:
        text = status.inner_text() if status.count() else ""
        m = re.search(r"≈(\d+)\s*%", text)
        if m and (not seen or seen[-1] != int(m.group(1))):
            seen.append(int(m.group(1)))
        if "Ещё читаю" in text and (not seen or seen[-1] != "overdue"):
            seen.append("overdue")
        if until in text:
            return seen
        page.wait_for_timeout(150)
    raise AssertionError(f"{name}: нет «{until}», видели {seen}")


def run_lab(p, theme, width):
    mock = AttachMock()
    mobile = width < 600
    tag = f"{width}_{theme}"
    browser, ctx = context(p, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    box = page.locator("#lab-chat-input")
    expect(box).to_be_visible(timeout=15000)
    expect(page.locator("[data-attach]")).to_be_visible()
    # подпись скрепки — предел сервера, а не число из кода
    expect(page.locator("[data-attach]")).to_have_attribute("title", re.compile(r"до 180 МБ$"))

    # 1. D01: скрепка → статусы → «Как я понял»
    pick(page, ["D01.docx"])
    d01 = bubble(page, "D01.docx")
    expect(d01).to_be_visible()
    expect(d01.locator("[data-attach-status]")).to_contain_text(re.compile(r"Читается|Проверка|Загружается|В очереди"))
    assert mock.uploads[-1][0] == CONV, mock.uploads
    seen = seen_percents(page, "D01.docx", "Прочитан")
    nums = [s for s in seen if s != "overdue"]
    assert nums == sorted(nums), f"процент откатился: {seen}"
    assert 25 not in nums, f"заниженная оценка сервера попала на экран: {seen}"
    assert "overdue" in seen, f"нет «Ещё читаю…»: {seen}"
    assert all(n <= 95 for n in nums), seen
    card = page.locator("[data-understood='f-d01']")
    expect(card).to_be_visible(timeout=10000)
    expect(card.locator("[data-source-origin=user_file]")).to_have_text("ваш файл")
    expect(page.get_by_text(re.compile(r"^Читаю файл"))).to_have_count(0)  # ответ сервера (api/chat_files.py) скрыт: статус — в самом вложении
    for value in ("50", "7", "0,08", "2,6"):
        expect(card).to_contain_text(value)
    expect(card.locator("input[data-value='params/0']")).to_be_checked()
    expect(card.locator("input[data-value='params/3']")).not_to_be_checked()  # Км с низкой уверенностью — вручную
    if mobile:
        no_overflow(page)
    shot(page, f"d01_understood_{tag}")
    card.locator("input[data-value='params/3']").check()
    apply = card.locator("[data-apply]")
    expect(apply).to_contain_text("(4)")
    rev = mock.state["revision"]
    apply.click()
    expect(card.locator("[data-applied]")).to_be_visible()
    expect(card.locator("[data-applied]")).to_have_attribute("data-revision", str(rev + 1))
    body = mock.to_lab[-1]
    assert body["conversation_id"] == CONV and body.get("expected_draft_revision") == rev, body
    assert set(body["value_ids"]) == {"params/0", "params/1", "params/2", "params/3"}, body
    expect(page.locator("[data-confirm-card]")).to_contain_text("из вашего файла", timeout=10000)
    shot(page, f"d01_applied_{tag}")

    # 2. X02: перетаскивание → применено, «ваш файл», ссылка на ячейку
    drop(page, "X02.xlsx")
    x02 = page.locator("[data-understood='f-x02']")
    expect(x02).to_be_visible(timeout=20000)
    expect(x02.locator("[data-source-origin=user_file]")).to_have_text("ваш файл")
    expect(x02).to_contain_text("B3")
    x02.locator("[data-apply]").click()
    expect(x02.locator("[data-applied]")).to_be_visible()
    assert set(mock.to_lab[-1]["value_ids"]) == {"params/0", "params/1"}, mock.to_lab[-1]

    # 3. STEP: габариты и объём → Студия по облегчённой сетке
    pick(page, ["Сопло.step"])
    step = page.locator("[data-understood='f-step']")
    expect(step).to_be_visible(timeout=20000)
    expect(step).to_have_attribute("data-understood", "f-step")
    expect(step.locator("[data-doc-kind=model3d]")).to_be_visible()
    expect(step).to_contain_text("120")
    expect(step).to_contain_text("310,5")
    step.locator("[data-open-studio]").click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible()
    expect(dialog.locator("canvas")).to_be_visible(timeout=20000)
    assert mock.mesh_gets >= 2, mock.mesh_gets
    shot(page, f"step_studio_{tag}")
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)

    # 4. 150 МБ: прогресс виден, чат не заблокирован
    mock.hold = True
    page.evaluate(f"window.__slowUpload = {150 * MB}")
    pick(page, ["Камера в сборе.step"], size=150 * MB)
    big = bubble(page, "Камера в сборе.step")
    expect(big.locator("[data-attach-status]")).to_contain_text(re.compile(r"Загружается \d+%"))
    expect(big).to_contain_text("150")
    expect(box).to_be_enabled()
    box.fill("Пока грузится — уточню материал")
    expect(box).to_have_value("Пока грузится — уточню материал")
    expect(page.locator("[data-attach]").last).to_be_enabled()
    shot(page, f"big_uploading_{tag}")
    expect(big.locator("[data-attach-status]")).to_contain_text("Проверка", timeout=15000)
    for _ in range(50):
        if mock.held:
            break
        page.wait_for_timeout(100)
    mock.hold = False
    mock.release("Камера в сборе.step")
    box.fill("")

    # 5. Ошибки: больше предела сервера (180 МБ) — без запроса; закрытый формат; 5xx → «Повторить»
    n = len(mock.uploads)
    pick(page, ["Огромный.step"], size=250 * MB)
    huge = bubble(page, "Огромный.step")
    expect(huge.locator("[data-attach-error]")).to_contain_text("180 МБ")
    assert len(mock.uploads) == n, "файл больше лимита ушёл на сервер"
    pick(page, ["Корпус.sldprt"])
    expect(bubble(page, "Корпус.sldprt").locator("[data-attach-error]")).to_contain_text("STEP")
    mock.fail_next = (503, "unavailable")
    pick(page, ["X03.xlsx"])
    x03 = bubble(page, "X03.xlsx")
    expect(x03.locator("[data-attach-error]")).to_be_visible()
    if mobile:
        no_overflow(page)
    shot(page, f"errors_{tag}")
    x03.get_by_role("button", name="Повторить").click()
    expect(page.locator("li[data-attachment]").filter(has_text="X03.xlsx").locator("[data-attach-error]")).to_have_count(0, timeout=10000)

    if mobile:
        no_overflow(page)
    assert not errors, errors
    browser.close()


def run_guest(p, theme, width):
    mock = AttachMock()
    browser, ctx = context(p, theme, width, authed=False)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/lab")
    attach = page.locator("[data-attach]").first
    expect(attach).to_be_visible(timeout=15000)
    expect(attach).to_contain_text("Приложить файл")
    attach.click()
    expect(page.get_by_role("dialog").filter(has_text=LOGIN_TITLE)).to_be_visible()
    assert not mock.uploads
    if width < 600:
        overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 1, overflow
    shot(page, f"guest_{width}_{theme}")
    browser.close()


def run_knowledge(p, theme, width):
    mock = AttachMock()
    browser, ctx = context(p, theme, width)
    page = ctx.new_page()
    errors, files_requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    # История прежней версии: рядом с вопросом лежит вложение
    old = [{"id": "o1", "role": "file", "fileId": "f-d01", "projectId": CHATS_PROJECT, "name": "D01.docx", "size": 4096, "ext": ".docx"},
           {"id": "o2", "role": "user", "text": "Прежний вопрос", "domain": "all"}]
    page.add_init_script("sessionStorage.setItem('knowledge-chat', %s)" % json.dumps(json.dumps(old, ensure_ascii=False), ensure_ascii=False))
    page.on("request", lambda r: "/user-files" in r.url and files_requests.append(r.url))
    page.goto(BASE + "/knowledge")
    field = page.get_by_role("textbox", name="Поиск по ядру знаний")
    expect(field).to_be_visible(timeout=15000)
    expect(page.get_by_text("Прежний вопрос")).to_be_visible()
    page.wait_for_timeout(1000)  # /capabilities с chat_attach уже пришёл
    for gone in ("[data-attach]", "input[type=file]", "[data-chat-dropzone]", "li[data-attachment]"):
        assert page.locator(gone).count() == 0, f"загрузка файлов в /knowledge: {gone}"
    field.fill("Какая тяга в записке?")
    field.press("Enter")
    expect(page.get_by_text("По вашей записке тяга 50 кН")).to_be_visible(timeout=10000)
    assert "file_ids" not in mock.rag[-1], mock.rag
    assert not files_requests and not mock.uploads, (files_requests, mock.uploads)
    if width < 600:
        no_overflow(page)
    shot(page, f"knowledge_{width}_{theme}")
    assert not errors, errors
    browser.close()


class EmptyMock(AttachMock):
    """Аккаунт без объектов: POST /conversations создаёт объект под файл, DELETE удаляет его."""
    def __init__(self):
        super().__init__()
        self.created = []
        self.deleted = []
        self.hold_delete = False  # DELETE получен, ответ задержан до release_deletes()
        self.held = []

    def release_deletes(self):
        while self.held:
            self.ok(self.held.pop(0), None)

    def convs(self):
        return [{"id": cid, "user_id": USER["id"], "title": "Файл", "current_version": 0, "message_count": 0,
                 "created_at": iso(datetime.now(timezone.utc)), "updated_at": iso(datetime.now(timezone.utc))} for cid in self.created]

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        if path == "/conversations" and req.method == "POST":
            cid = f"c-new-{len(self.created) + len(self.deleted) + 1}"
            self.created.append(cid)
            return self.ok(route, self.convs()[-1], status=201)
        m = re.fullmatch(r"/conversations/(c-new-\d+)(/attachments|/cad|/fem)?", path)
        if m:
            cid, sub = m.groups()
            if req.method == "DELETE" and not sub:
                self.deleted.append(cid)
                self.created = [c for c in self.created if c != cid]
                if self.hold_delete:
                    self.held.append(route)
                    return None
                return self.ok(route, None)
            if sub == "/attachments":
                items = []
                for f in (self.files[fid] for fid in self.order if self.files[fid].get("_conv") == cid):
                    if f["status"] in ("queued", "reading"):
                        self.advance(f)
                    items.append(self.attachment_item(f))
                return self.ok(route, {"conversation_id": cid, "items": items})
            if sub == "/cad":
                return self.ok(route, {"items": [], "current_version": 0})
            if sub == "/fem":
                return self.ok(route, {"items": []})
            conv = next((c for c in self.convs() if c["id"] == cid), None)
            if not conv:
                return self.err(route, 404, "conversation_not_found")
            return self.ok(route, {**conv, "messages": [m for m in self.messages if m["conversation_id"] == cid], "current_cad": None, "dialog_state": None})
        return super().handle(route)


def run_no_features(p, theme, width):
    """Старый сервер (нет features.chat_attach): скрепки и перетаскивания нет, к /user-files ни одного запроса."""
    mock = AttachMock()
    mock.features = None
    browser, ctx = context(p, theme, width)
    page = ctx.new_page()
    errors, files_requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: "/user-files" in r.url and files_requests.append(r.url))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    page.wait_for_timeout(1500)
    assert page.locator("[data-attach]").count() == 0, "скрепка в Лаборатории без поддержки сервера"
    page.goto(BASE + "/knowledge")
    expect(page.get_by_role("textbox", name="Поиск по ядру знаний")).to_be_visible(timeout=15000)
    page.wait_for_timeout(1000)
    assert page.locator("[data-attach]").count() == 0, "скрепка в /knowledge без поддержки сервера"
    shot(page, f"no_features_knowledge_{width}_{theme}")
    assert not files_requests, files_requests
    browser.close()
    # Гость на пустом экране — тоже без скрепки
    browser, ctx = context(p, theme, width, authed=False)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/lab")
    expect(page.get_by_role("button", name="Новый объект").last).to_be_visible(timeout=15000)
    page.wait_for_timeout(1000)
    assert page.locator("[data-attach]").count() == 0, "скрепка у гостя без поддержки сервера"
    shot(page, f"no_features_guest_{width}_{theme}")
    assert not errors, errors
    browser.close()


def until(page, check, what, timeout=10000):
    """Ждём состояния мока: DELETE объекта-сироты уходит асинхронно, после показа ошибки."""
    deadline = datetime.now() + timedelta(milliseconds=timeout)
    while not check():
        if datetime.now() > deadline:
            raise AssertionError(what())
        page.wait_for_timeout(100)


def close_empty_error(page, empty):
    """Закрыть ошибку на пустом экране и дождаться, что она ушла и сеть затихла, — только потом следующий файл."""
    empty.get_by_role("button", name=re.compile("Убрать|Закрыть|Скрыть")).first.click()
    expect(empty.get_by_role("button", name=re.compile("Убрать|Закрыть|Скрыть"))).to_have_count(0, timeout=10000)
    page.wait_for_load_state("networkidle")


def run_orphan(p, theme, width):
    """Файл с пустого экрана не принят — объект-сирота не остаётся, понятная ошибка видна на пустом экране."""
    mock = EmptyMock()
    browser, ctx = context(p, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab")
    expect(page.locator("[data-attach]").first).to_contain_text("Приложить файл", timeout=15000)
    empty = page.locator("[data-empty-uploads]")

    # 1. Закрытый формат не пройдёт проверку — объект даже не создаётся
    pick(page, ["Корпус.sldprt"])
    expect(empty).to_contain_text("закрытый формат САПР")
    assert not mock.created and not mock.deleted and not mock.uploads, (mock.created, mock.deleted, mock.uploads)
    close_empty_error(page, empty)

    # 2. 422 signature_mismatch: объект создан под файл, файл не принят → DELETE, ошибка на пустом экране
    mock.fail_next = (422, "signature_mismatch", "Content does not match .docx")
    pick(page, ["D01.docx"])
    expect(empty).to_contain_text("Содержимое файла не совпадает с расширением", timeout=15000)
    until(page, lambda: mock.deleted == ["c-new-1"] and not mock.created, lambda: (mock.created, mock.deleted))
    assert mock.uploads[-1][0] == "c-new-1", mock.uploads
    expect(page.get_by_role("button", name="Новый объект").last).to_be_visible()
    if width < 600:
        no_overflow(page)
    shot(page, f"orphan_422_{width}_{theme}")
    close_empty_error(page, empty)

    # 3. 422 валидации FastAPI (detail — массив) — общий понятный текст, не «Ошибка: http_422»
    mock.fail_next = (422, None, [{"loc": ["body", "file"], "msg": "field required", "type": "missing"}])
    pick(page, ["X02.xlsx"])
    expect(empty).to_contain_text("Сервер не принял файл. Проверьте, что он открывается", timeout=15000)
    until(page, lambda: mock.deleted == ["c-new-1", "c-new-2"] and not mock.created, lambda: (mock.created, mock.deleted))

    # 4. 5xx → «Повторить» создаёт объект заново, файл принят — объект остаётся
    close_empty_error(page, empty)
    mock.fail_next = (503, "unavailable")
    pick(page, ["D01.docx"])
    retry = empty.get_by_role("button", name="Повторить")
    expect(retry).to_be_visible(timeout=15000)
    until(page, lambda: mock.deleted[-1:] == ["c-new-3"] and not mock.created, lambda: (mock.created, mock.deleted))
    retry.click()
    expect(bubble(page, "D01.docx").locator("[data-attach-status]")).to_contain_text(re.compile(r"Читается|Прочитан|В очереди"), timeout=15000)
    assert mock.created == ["c-new-4"] and mock.uploads[-1][0] == "c-new-4", (mock.created, mock.uploads)
    if width < 600:
        no_overflow(page)
    shot(page, f"orphan_retry_{width}_{theme}")
    assert not errors, errors
    browser.close()


def run_orphan_race(p, theme, width):
    """Следующий файл выбран, пока DELETE сироты ещё без ответа, — он уходит в новый объект, не в удаляемый."""
    mock = EmptyMock()
    mock.hold_delete = True
    browser, ctx = context(p, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab")
    expect(page.locator("[data-attach]").first).to_contain_text("Приложить файл", timeout=15000)
    empty = page.locator("[data-empty-uploads]")
    mock.fail_next = (422, "signature_mismatch", "Content does not match .docx")
    pick(page, ["D01.docx"])
    expect(empty).to_contain_text("Содержимое файла не совпадает с расширением", timeout=15000)
    until(page, lambda: mock.deleted == ["c-new-1"], lambda: mock.deleted)
    empty.get_by_role("button", name=re.compile("Убрать|Закрыть|Скрыть")).first.click()
    pick(page, ["X02.xlsx"])  # ответа на DELETE ещё нет
    until(page, lambda: len(mock.uploads) == 2, lambda: mock.uploads)
    assert mock.uploads[-1][0] == "c-new-2" and mock.created == ["c-new-2"], (mock.uploads, mock.created)
    mock.release_deletes()
    expect(bubble(page, "X02.xlsx").locator("[data-attach-status]")).to_contain_text(re.compile(r"Читается|Прочитан|В очереди"), timeout=15000)
    shot(page, f"orphan_race_{width}_{theme}")
    assert not errors, errors
    browser.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        for theme, width in (("light", 1440), ("dark", 390)):
            run_lab(p, theme, width)
            run_guest(p, theme, width)
            run_knowledge(p, theme, width)
            run_no_features(p, theme, width)
            run_orphan(p, theme, width)
            run_orphan_race(p, theme, width)
            print(f"ok {width} {theme}")
    print("site_chat_attach: ok")


if __name__ == "__main__":
    main()
