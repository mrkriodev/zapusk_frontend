"""Сквозная проверка панели администратора на настоящем бэкенде (zapusk, ветка feature/admin).

Подготовка (см. admin/README.md):
  - локальный Postgres, отдельная БД (например rocket_admin_e2e);
  - API: ROCKET_DATABASE_URL=... ROCKET_ADMIN_EMAILS=root-e2e@zapusk.io uvicorn api.main:app --port 8089
  - npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4174   (прокси /api → :8089/v1)

    python3 admin/e2e/real_backend.py OUT_DIR [PSQL_URL]

Создаёт пользователей через /v1/auth/register, объект с CAD-версией — вставкой в БД (дёшево, без генерации),
дальше всё через интерфейс в Playwright. TOTP-код считается из секрета (RFC 6238).
"""
import base64
import hashlib
import hmac
import json
import shutil
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

APP = "http://localhost:4174"
API = "http://localhost:8089/v1"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "admin/e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
PSQL = sys.argv[2] if len(sys.argv) > 2 else "postgresql://rocket:rocket_dev@localhost:5432/rocket_admin_e2e"
RUN = uuid.uuid4().hex[:6]
ROOT = "root-e2e@zapusk.io"
ALICE = f"alice-{RUN}@example.com"
BOB = f"bob-{RUN}@example.com"
PASSWORD = "E2e-secret-123"
STL = "/tmp/test_chamber.stl"
SECRETS_FILE = Path("/tmp/admin_e2e_totp_secrets.json")  # секреты TOTP между запусками
SECRETS: dict[str, str] = json.loads(SECRETS_FILE.read_text()) if SECRETS_FILE.exists() else {}
bugs: list[str] = []


def totp(secret: str, at: float | None = None) -> str:
    key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
    counter = int((at or time.time()) // 30)
    h = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    o = h[-1] & 0x0F
    return f"{(struct.unpack('>I', h[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def call(method, path, body=None, token=None, headers=None):
    h = {"Content-Type": "application/json", **(headers or {})}
    if token:
        h["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(API + path, method=method, headers=h, data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw.decode()


def register(email, name):
    st, body = call("POST", "/auth/register", {"email": email, "password": PASSWORD, "name": name}, headers={"X-User-Id": f"fp-{uuid.uuid4().hex}"})
    if st == 409:  # повторный запуск
        st, body = call("POST", "/auth/login", {"email": email, "password": PASSWORD})
    assert st in (200, 201), (st, body)
    return body


def psql(sql):
    out = subprocess.run(["psql", PSQL, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql], capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    return out.stdout.strip()


def seed_object(user_token):
    """Объект с двумя CAD-версиями, сообщениями и заданиями cad/fem."""
    st, conv = call("POST", "/conversations", {"title": f"E2E камера сгорания {RUN}"}, token=user_token)
    assert st == 201, (st, conv)
    cid = conv["id"]
    files = Path("/tmp/e2e_output") / cid
    files.mkdir(parents=True, exist_ok=True)
    stl = files / "engine_v1.stl"
    shutil.copy(STL, stl)
    step = files / "engine_v1.step"
    step.write_text("ISO-10303-21;\nEND-ISO-10303-21;\n")
    m1, m2, c1, c2 = (str(uuid.uuid4()) for _ in range(4))
    params = json.dumps({"thrust_n": 2000, "chamber_pressure_bar": 25, "material": "Inconel 718"}, ensure_ascii=False)
    report = json.dumps({"status": "ok", "watertight": True, "warnings": []})
    psql(f"""
      INSERT INTO messages(id, conversation_id, role, content, created_at) VALUES
        ('{m1}', '{cid}', 'user', 'Камера сгорания на 2 кН, 25 бар', now() - interval '5 min'),
        ('{m2}', '{cid}', 'assistant', 'Готово, версия v1', now() - interval '4 min');
      INSERT INTO cad_states(id, conversation_id, message_id, version, params, generation_report, stl_path, step_path, created_at) VALUES
        ('{c1}', '{cid}', '{m2}', 1, '{params}', '{report}', '{stl}', '{step}', now() - interval '4 min'),
        ('{c2}', '{cid}', NULL, 2, '{params}', NULL, '/nonexistent/v2.stl', NULL, now() - interval '1 min');
      INSERT INTO jobs(id, conversation_id, kind, status, request, created_at, started_at, finished_at) VALUES
        ('{uuid.uuid4()}', '{cid}', 'cad', 'done', '{{}}', now() - interval '5 min', now() - interval '5 min', now() - interval '4 min'),
        ('{uuid.uuid4()}', '{cid}', 'fem', 'error', '{{}}', now() - interval '3 min', now() - interval '3 min', now() - interval '2 min');
      UPDATE jobs SET error = 'E2E: сетка не построена' WHERE conversation_id = '{cid}' AND kind = 'fem';
    """)
    return cid


def check(cond, msg):
    if not cond:
        bugs.append(msg)
        print("BUG:", msg)


def ui_login(page, email):
    page.goto(APP + "/")
    page.get_by_label("Почта").fill(email)
    page.get_by_label("Пароль").fill(PASSWORD)
    with page.expect_response(lambda r: r.url.endswith("/api/admin/auth/login")) as resp:
        page.get_by_role("button", name="Продолжить").click()
    body = resp.value.json()
    assert resp.value.status == 200, body
    if body["status"] == "totp_setup":
        expect(page.get_by_role("img", name="QR-код для приложения-аутентификатора")).to_be_visible()
        SECRETS[email] = body["secret"]
        SECRETS_FILE.write_text(json.dumps(SECRETS))
    page.get_by_label("Код из приложения").fill(totp(SECRETS[email]))
    page.get_by_role("button", name="Подтвердить и войти" if body["status"] == "totp_setup" else "Войти").click()
    expect(page.get_by_role("heading", name="Сводка")).to_be_visible()
    return body["status"]


with sync_playwright() as p:
    register(ROOT, "Root E2E")
    alice = register(ALICE, "Алиса Тестовая")
    register(BOB, "Боб Поддержкин")
    cid = seed_object(alice["token"])

    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    page = ctx.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    # Вход суперадмина (bootstrap) с настройкой 2FA
    status = ui_login(page, ROOT)
    print("root login:", status)
    expect(page.get_by_text("Регистрации за 30 дней")).to_be_visible()
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / "e2e_01_dashboard.png"), full_page=True)

    # Пользователи → карточка Алисы
    page.get_by_role("link", name="Пользователи").click()
    page.get_by_role("searchbox").fill(ALICE)
    expect(page.get_by_role("link", name=ALICE)).to_be_visible()
    page.get_by_role("link", name=ALICE).click()
    expect(page.get_by_role("heading", name=ALICE)).to_be_visible()

    # Блокировка с причиной → обычный вход Алисы отклоняется
    page.get_by_role("button", name="Заблокировать").click()
    page.get_by_role("dialog").get_by_role("textbox").fill(f"E2E-проверка блокировки {RUN}")
    page.get_by_role("dialog").get_by_role("button", name="Заблокировать").click()
    expect(page.get_by_text("Пользователь заблокирован")).to_be_visible()
    expect(page.get_by_text(f"Причина: E2E-проверка блокировки {RUN}")).to_be_visible()
    page.screenshot(path=str(OUT / "e2e_02_user_blocked.png"), full_page=True)
    st, body = call("POST", "/auth/login", {"email": ALICE, "password": PASSWORD})
    print("alice login while blocked:", st, body)
    check(st == 403 and isinstance(body, dict) and body.get("detail", {}).get("code") == "account_blocked", f"blocked login: {st} {body}")
    st, body = call("GET", "/conversations", token=alice["token"])
    check(st in (401, 403), f"old session of blocked user still works: {st}")

    page.get_by_role("button", name="Разблокировать").click()
    page.get_by_role("dialog").get_by_role("textbox").fill("E2E: разблокировка")
    page.get_by_role("dialog").get_by_role("button", name="Разблокировать").click()
    expect(page.get_by_text("Пользователь разблокирован")).to_be_visible()
    st, body = call("POST", "/auth/login", {"email": ALICE, "password": PASSWORD})
    check(st == 200, f"login after unblock: {st} {body}")
    if st == 200:
        alice["token"] = body["token"]

    # Объект с 3D
    page.get_by_role("link", name=f"E2E камера сгорания {RUN}").click()
    # По умолчанию открыта последняя версия (v2, без файла) — сначала она
    expect(page.get_by_text("Для этой версии нет STL-файла")).to_be_visible()
    page.get_by_role("tab", name="v1").click()
    expect(page.get_by_text("Габариты:")).to_be_visible(timeout=20000)
    page.wait_for_timeout(800)
    page.screenshot(path=str(OUT / "e2e_03_object_3d.png"), full_page=True)
    admin_token = page.evaluate("sessionStorage.getItem('zapusk.admin.token')")

    def audit_count(action):
        st, body = call("GET", f"/admin/audit?action={action}&target={cid}&limit=100", token=admin_token)
        assert st == 200, (st, body)
        return body["total"]

    views, downloads = audit_count("model.view"), audit_count("model.download")
    print("after open: model.view", views, "model.download", downloads)
    check(views >= 1, f"3D-просмотр не записал model.view ({views})")
    check(downloads == 0, f"3D-просмотр записал model.download ({downloads})")
    with page.expect_download() as dl:
        page.get_by_role("button", name="Скачать STL").click()
    print("download:", dl.value.suggested_filename)
    page.wait_for_timeout(500)
    v2, d2 = audit_count("model.view"), audit_count("model.download")
    print("after click: model.view", v2, "model.download", d2)
    check(d2 == 1, f"скачивание: model.download = {d2}, ожидалось 1")
    check(v2 == views, f"скачивание добавило model.view ({views} → {v2})")

    # Очередь: фильтр по роду
    page.get_by_role("link", name="Очередь заданий").click()
    page.get_by_label("Тип").select_option("fem")
    expect(page.get_by_text("E2E: сетка не построена").first).to_be_visible()
    page.get_by_label("Статус").select_option("error")
    expect(page.locator("tbody tr").first).to_be_visible()

    # Администраторы: несуществующая почта, затем Боб с ролью «Поддержка»
    page.get_by_role("link", name="Администраторы").click()
    page.get_by_placeholder("name@example.com").fill(f"nobody-{RUN}@example.com")
    page.get_by_role("button", name="Добавить", exact=True).click()
    expect(page.get_by_text("Пользователь с такой почтой не зарегистрирован")).to_be_visible()
    page.get_by_placeholder("name@example.com").fill(BOB)
    page.get_by_role("button", name="Добавить", exact=True).click()
    expect(page.get_by_text(f"{BOB} добавлен в администраторы")).to_be_visible()
    expect(page.get_by_role("cell", name=f"{BOB} Боб Поддержкин")).to_be_visible()
    # Повторное добавление → 409
    page.get_by_placeholder("name@example.com").fill(BOB)
    page.get_by_role("button", name="Добавить", exact=True).click()
    expect(page.get_by_role("alert")).to_be_visible()
    print("409 text:", page.get_by_role("alert").inner_text())
    # Свои роли изменить нельзя (кнопка неактивна)
    expect(page.get_by_role("button", name=f"Изменить роли {ROOT}")).to_have_count(0)

    # Журнал
    page.get_by_role("link", name="Журнал").click()
    for action in ["Блокировка пользователя", "Разблокировка пользователя", "Добавление администратора", "Просмотр объекта", "3D-просмотр модели", "Скачивание модели", "Вход"]:
        expect(page.get_by_text(action, exact=True).first).to_be_visible()
    page.wait_for_timeout(500)  # дождаться анимации подсветки пункта меню
    page.screenshot(path=str(OUT / "e2e_04_audit.png"))
    page.get_by_role("button", name="Выйти").click()
    expect(page.get_by_role("heading", name="Вход")).to_be_visible()
    ctx.close()

    # Боб (поддержка): меню и права
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    page = ctx.new_page()
    print("bob login:", ui_login(page, BOB))
    nav = page.get_by_role("navigation", name="Разделы")
    for name in ["Сводка", "Пользователи", "Объекты", "Очередь заданий"]:
        expect(nav.get_by_role("link", name=name)).to_be_visible()
    for name in ["Администраторы", "Журнал"]:
        expect(nav.get_by_role("link", name=name)).to_have_count(0)
    page.goto(APP + "/members")
    expect(page.get_by_role("heading", name="Нет доступа")).to_be_visible()
    page.goto(APP + "/users")
    expect(page.get_by_role("link", name=ALICE)).to_be_visible()
    # Сервер тоже не пускает поддержку в журнал
    token = page.evaluate("sessionStorage.getItem('zapusk.admin.token')")
    st, _ = call("GET", "/admin/audit", token=token)
    check(st == 403, f"support /admin/audit -> {st}")
    st, _ = call("GET", "/admin/members", token=token)
    check(st == 403, f"support /admin/members -> {st}")
    # Обычный токен пользователя в админку не пускает
    st, _ = call("GET", "/admin/stats", token=alice["token"])
    check(st == 401, f"user token on /admin/stats -> {st}")
    ctx.close()

    check(not errors, f"page errors: {errors}")
    browser.close()

print("BUGS:", bugs if bugs else "нет")
print("OK" if not bugs else "DONE WITH ISSUES")
