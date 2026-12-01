"""Сквозная проверка модерации Моделплейса на настоящем бэкенде (zapusk, ветка feature/moderation).

Подготовка:
  - API: ROCKET_DATABASE_URL=... ROCKET_ADMIN_EMAILS=root-e2e@zapusk.io ROCKET_OUTPUT_ROOT=/tmp/e2e_output uvicorn api.main:app --port 8089
  - админка: npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4174   (прокси /api → :8089/v1)
  - сайт:    VITE_API_URL=http://localhost:8089/v1 npx vite build --outDir /tmp/site_real_dist
             npx vite preview --outDir /tmp/site_real_dist --port 4175

    python3 admin/e2e/moderation_real_backend.py OUT_DIR [PSQL_URL]

Автор подаёт заявку на сайте (и переносит старую заявку из zapusk.listings), суперадмин в админке
отправляет её на доработку, автор видит причину и уведомление, исправляет, суперадмин публикует.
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

ADMIN = "http://localhost:4174"
SITE = "http://localhost:4175"
API = "http://localhost:8089/v1"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "admin/e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
PSQL = sys.argv[2] if len(sys.argv) > 2 else "postgresql://rocket:rocket_dev@localhost:5432/rocket_admin_e2e"
RUN = uuid.uuid4().hex[:6]
ROOT = "root-e2e@zapusk.io"
ALICE = f"author-{RUN}@example.com"
PASSWORD = "E2e-secret-123"
STL = "/tmp/test_chamber.stl"
SECRETS_FILE = Path("/tmp/admin_e2e_totp_secrets.json")
SECRETS: dict[str, str] = json.loads(SECRETS_FILE.read_text()) if SECRETS_FILE.exists() else {}
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
bugs: list[str] = []


def totp(secret: str) -> str:
    key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
    h = hmac.new(key, struct.pack(">Q", int(time.time() // 30)), hashlib.sha1).digest()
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
    if st == 409:
        st, body = call("POST", "/auth/login", {"email": email, "password": PASSWORD})
    assert st in (200, 201), (st, body)
    return body


def psql(sql):
    out = subprocess.run(["psql", PSQL, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql], capture_output=True, text=True)
    assert out.returncode == 0, out.stderr
    return out.stdout.strip()


def seed_object(token, title):
    """Объект с одной CAD-версией (STL на диске) — вставкой в БД, без генерации."""
    st, conv = call("POST", "/conversations", {"title": title}, token=token)
    assert st == 201, (st, conv)
    cid = conv["id"]
    files = Path("/tmp/e2e_output") / cid
    files.mkdir(parents=True, exist_ok=True)
    stl = files / "model_v1.stl"
    shutil.copy(STL, stl)
    m1, m2 = str(uuid.uuid4()), str(uuid.uuid4())
    params = json.dumps({"thrust_n": 2000, "material": "Inconel 718"})
    psql(f"""
      INSERT INTO messages(id, conversation_id, role, content, created_at) VALUES
        ('{m1}', '{cid}', 'user', 'Сделай камеру сгорания', now() - interval '5 min'),
        ('{m2}', '{cid}', 'assistant', 'Готово, версия v1', now() - interval '4 min');
      INSERT INTO cad_states(id, conversation_id, message_id, version, params, stl_path, created_at) VALUES
        ('{uuid.uuid4()}', '{cid}', '{m2}', 1, '{params}', '{stl}', now() - interval '4 min');
    """)
    return cid


def check(cond, msg):
    if not cond:
        bugs.append(msg)
        print("BUG:", msg)


def my_listing(token, cid):
    st, body = call("GET", "/listings", token=token)
    assert st == 200, (st, body)
    items = body if isinstance(body, list) else body.get("items", [])
    found = [li for li in items if li["conversation_id"] == cid]
    return found[0] if found else None


def admin_login(page):
    page.goto(ADMIN + "/")
    page.get_by_label("Почта").fill(ROOT)
    page.get_by_label("Пароль").fill(PASSWORD)
    with page.expect_response(lambda r: r.url.endswith("/api/admin/auth/login")) as resp:
        page.get_by_role("button", name="Продолжить").click()
    body = resp.value.json()
    if body["status"] == "totp_setup":
        SECRETS[ROOT] = body["secret"]
        SECRETS_FILE.write_text(json.dumps(SECRETS))
    page.get_by_label("Код из приложения").fill(totp(SECRETS[ROOT]))
    page.get_by_role("button", name="Подтвердить и войти" if body["status"] == "totp_setup" else "Войти").click()
    expect(page.get_by_role("heading", name="Сводка")).to_be_visible()


def site_card(page, title):
    return page.locator("div.group").filter(has=page.get_by_role("button", name=f"Открыть объект «{title}» в Лаборатории").first)


def shot(page, name, full=False):
    page.wait_for_timeout(600)
    if full:
        size = page.viewport_size
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 48, size["height"]), 4200)})
        page.wait_for_timeout(800)
        page.screenshot(path=str(OUT / f"{name}.png"))
        page.set_viewport_size(size)
    else:
        page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")


TITLE_A = f"Камера сгорания E2E {RUN}"
TITLE_B = f"Сопло E2E {RUN}"

with sync_playwright() as p:
    register(ROOT, "Root E2E")
    alice = register(ALICE, "Автор Тестовый")
    cid_a = seed_object(alice["token"], TITLE_A)
    cid_b = seed_object(alice["token"], TITLE_B)
    browser = p.chromium.launch(args=ARGS)
    errors: list[str] = []

    # ── Сайт: вход, перенос старой заявки, новая заявка через окно ──
    legacy = {cid_b: {"conversationId": cid_b, "version": 1, "title": TITLE_B, "description": "Сопло Лаваля 1:8, сталь 12Х18Н10Т.",
                      "license": "personal", "price": 0, "status": "review", "submittedAt": "2026-11-30T10:00:00Z"}}
    sctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    sctx.add_init_script("localStorage.setItem('zapusk.lang','ru');if(!sessionStorage.getItem('seeded')){localStorage.setItem('zapusk.listings',JSON.stringify(%s));sessionStorage.setItem('seeded','1')}" % json.dumps(legacy, ensure_ascii=False))
    site = sctx.new_page()
    site.on("pageerror", lambda e: errors.append(f"site: {e}"))
    site.goto(SITE + "/profile")
    site.get_by_role("button", name="Войти", exact=True).first.click()
    site.get_by_label("Почта").fill(ALICE)
    site.get_by_label("Пароль", exact=True).fill(PASSWORD)
    site.get_by_role("dialog").get_by_role("button", name="Войти", exact=True).click()
    expect(site_card(site, TITLE_A)).to_be_visible(timeout=20000)
    token = site.evaluate("localStorage.getItem('zapusk.authToken')")
    # перенос zapusk.listings
    for _ in range(20):
        if my_listing(token, cid_b):
            break
        time.sleep(0.5)
    lb = my_listing(token, cid_b)
    check(lb is not None and lb["status"] == "pending", f"перенос старой заявки: {lb}")
    check(site.evaluate("localStorage.getItem('zapusk.listings')") is None, "zapusk.listings не очищен после переноса")
    expect(site_card(site, TITLE_B).get_by_text("На проверке в Моделплейсе")).to_be_visible(timeout=10000)

    site_card(site, TITLE_A).get_by_role("button", name=f"Разместить «{TITLE_A}» в Моделплейсе").click()
    dlg = site.get_by_role("dialog")
    expect(dlg.get_by_role("heading", name="Разместить в Моделплейсе")).to_be_visible()
    dlg.get_by_label("Описание").fill("Камера сгорания ЖРД.")
    dlg.get_by_role("button", name="Отправить на проверку").click()
    expect(site.get_by_text("отправлена на проверку").first).to_be_visible()
    la = my_listing(token, cid_a)
    check(la is not None and la["status"] == "pending", f"заявка A после POST: {la}")
    expect(site_card(site, TITLE_A).get_by_text("На проверке в Моделплейсе")).to_be_visible()
    shot(site, "r01_site_submitted", full=True)

    # ── Админка: очередь, карточка с 3D, решение «на доработку» ──
    actx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    adm = actx.new_page()
    adm.on("pageerror", lambda e: errors.append(f"admin: {e}"))
    admin_login(adm)
    admin_token = adm.evaluate("sessionStorage.getItem('zapusk.admin.token')")
    adm.get_by_role("link", name="Модерация").first.click()
    expect(adm.get_by_role("heading", name="Модерация Моделплейса")).to_be_visible()
    expect(adm.get_by_role("link", name=TITLE_A)).to_be_visible(timeout=10000)
    expect(adm.get_by_role("link", name=TITLE_B)).to_be_visible()
    shot(adm, "r02_admin_queue")
    adm.get_by_role("link", name=TITLE_A).click()
    expect(adm.get_by_text("Габариты:")).to_be_visible(timeout=20000)
    shot(adm, "r03_admin_card", full=True)

    def audit_total(action, target):
        st, body = call("GET", f"/admin/audit?action={action}&target={target}&limit=100", token=admin_token)
        assert st == 200, (st, body)
        return body["total"]

    check(audit_total("listing.view", la["id"]) >= 1, "открытие карточки не записало listing.view")
    check(audit_total("model.view", cid_a) >= 1, "3D-просмотр в карточке не записал model.view")

    take = adm.get_by_role("button", name="Взять в работу")
    if take.count():
        take.click()
        expect(adm.get_by_text("Заявка закреплена за вами")).to_be_visible()
    adm.get_by_text("На доработку", exact=True).last.click()
    if adm.get_by_text("Обычное изделие", exact=True).count():  # только для заявок с экспортной проверкой
        adm.get_by_text("Обычное изделие", exact=True).click()
    adm.get_by_label("Карточка заполнена не полностью", exact=False).check()
    adm.get_by_role("button", name="Комментарии к полям карточки").click()
    adm.get_by_label("Описание", exact=True).fill("Укажите материал, давление и компоненты топлива")
    adm.get_by_label("Комментарий автору").fill("Остальное в порядке.")
    panel = adm.get_by_text("Уведомление автору").locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]")
    expect(panel).to_contain_text("Карточка заполнена не полностью", timeout=5000)
    expect(panel).to_contain_text("Остальное в порядке.")
    shot(adm, "r04_admin_decision", full=True)
    adm.get_by_role("button", name="На доработку", exact=True).click()
    expect(adm.get_by_text("Заявка отправлена на доработку")).to_be_visible()
    la = my_listing(token, cid_a)
    check(la["status"] == "changes_requested", f"статус после «На доработку»: {la['status']}")

    # ── Сайт: причина, уведомление, «Исправить и отправить» ──
    site.reload()
    card_a = site_card(site, TITLE_A)
    expect(card_a.get_by_text("Нужна доработка")).to_be_visible(timeout=15000)
    expect(card_a.get_by_text("Укажите материал, давление и компоненты топлива")).to_be_visible()
    expect(site.get_by_role("heading", name="Уведомления")).to_be_visible()
    expect(site.get_by_label("Непрочитанных: 1")).to_be_visible()
    expect(site.get_by_text(f"«{TITLE_A}»").first).to_be_visible()
    shot(site, "r05_site_changes_requested", full=True)
    card_a.get_by_role("button", name=f"Исправить и отправить «{TITLE_A}»").click()
    dlg = site.get_by_role("dialog")
    expect(dlg.get_by_text("Укажите материал, давление и компоненты топлива")).to_be_visible()
    dlg.get_by_label("Описание").fill("Камера сгорания ЖРД 2 кН, Inconel 718, 4 МПа, кислород + керосин.")
    dlg.get_by_role("button", name="Отправить на проверку").click()
    expect(site.get_by_text(f"Исправленная заявка «{TITLE_A}» отправлена на проверку.")).to_be_visible()
    la = my_listing(token, cid_a)
    check(la["status"] == "pending", f"статус после PUT: {la['status']}")

    # ── Админка: публикация ──
    adm.reload()
    expect(adm.get_by_text("Габариты:")).to_be_visible(timeout=20000)
    take = adm.get_by_role("button", name="Взять в работу")
    if take.count():
        take.click()
    adm.get_by_text("Опубликовать", exact=True).last.click()
    if adm.get_by_text("Обычное изделие", exact=True).count():  # только для заявок с экспортной проверкой
        adm.get_by_text("Обычное изделие", exact=True).click()
    adm.get_by_role("button", name="Опубликовать", exact=True).click()
    expect(adm.get_by_text("Модель опубликована, автор получил уведомление")).to_be_visible()
    la = my_listing(token, cid_a)
    check(la["status"] == "published", f"статус после публикации: {la['status']}")

    # ── Сайт: опубликовано, уведомления, отзыв второй заявки ──
    site.reload()
    expect(site_card(site, TITLE_A).get_by_text("Опубликована в Моделплейсе")).to_be_visible(timeout=15000)
    expect(site.get_by_label("Непрочитанных: 2")).to_be_visible()
    shot(site, "r06_site_published", full=True)
    site.get_by_role("button", name="Прочитать все").click()
    expect(site.get_by_label("Непрочитанных: 2")).to_have_count(0)
    st, body = call("GET", "/notifications?unread=true", token=token)
    check(st == 200 and body.get("unread") == 0, f"после «Прочитать все»: {st} {body}")
    site_card(site, TITLE_B).get_by_role("button", name=f"Отозвать «{TITLE_B}» с проверки").click()
    expect(site_card(site, TITLE_B).get_by_text("На проверке в Моделплейсе")).to_have_count(0, timeout=10000)
    lb = my_listing(token, cid_b)
    check(lb["status"] == "withdrawn", f"статус после отзыва: {lb['status']}")
    shot(site, "r07_site_withdrawn", full=True)

    # Журнал решений
    check(audit_total("listing.decision", la["id"]) >= 2, "в журнале меньше двух решений по заявке")

    check(not errors, f"page errors: {errors}")
    browser.close()

print("BUGS:", bugs if bugs else "нет")
print("OK" if not bugs else "DONE WITH ISSUES")
