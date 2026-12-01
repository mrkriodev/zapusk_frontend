"""Модерация Моделплейса, шаг 2, на настоящем бэкенде (zapusk, ветка feature/moderation-2).

Подготовка:
  - API: ROCKET_DATABASE_URL=... ROCKET_ADMIN_EMAILS=root-e2e@zapusk.io ROCKET_OUTPUT_ROOT=/tmp/e2e_output uvicorn api.main:app --port 8089
  - админка: npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4174   (прокси /api → :8089/v1)
  - сайт:    VITE_API_URL=http://localhost:8089/v1 npx vite build --outDir /tmp/site_real_dist
             npx vite preview --outDir /tmp/site_real_dist --port 4175

    python3 admin/e2e/moderation2_real_backend.py OUT_DIR [PSQL_URL]

1. Заявка с ЖРД-термином получает export_review и проверку export_hint.
2. Заявка с той же геометрией от другого автора получает stop (duplicate_exact) и похожую модель;
   в админке два 3D-просмотра рядом, «Проверить заново» пишет listing.recheck.
3. Словари: добавление и выключение термина суперадмином с основанием.
4. Отклонение копии; автор видит уведомление на en и zh (API и сайт).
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


def seed_object(token, title, params=None):
    """Объект с одной CAD-версией (STL на диске) — вставкой в БД, без генерации."""
    st, conv = call("POST", "/conversations", {"title": title}, token=token)
    assert st == 201, (st, conv)
    cid = conv["id"]
    files = Path("/tmp/e2e_output") / cid
    files.mkdir(parents=True, exist_ok=True)
    stl = files / "model_v1.stl"
    shutil.copy(STL, stl)
    m1, m2 = str(uuid.uuid4()), str(uuid.uuid4())
    params = json.dumps(params or {"material": "Inconel 718", "wall_thickness_mm": 2})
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



def scaled_stl(src, dst, k):
    """Своя геометрия на каждый прогон: прошлые прогоны не дают совпадений по хешу и форме."""
    data = bytearray(Path(src).read_bytes())
    n = struct.unpack_from("<I", data, 80)[0]
    for i in range(n):
        off = 84 + i * 50 + 12
        vals = struct.unpack_from("<9f", data, off)
        struct.pack_into("<9f", data, off, *(v * k for v in vals))
    Path(dst).write_bytes(bytes(data))


STL = f"/tmp/e2e_stl_{RUN}.stl"
scaled_stl("/tmp/test_chamber.stl", STL, 1.05 + (int(RUN, 16) % 4000) / 400)

TITLE_A = f"Камера сгорания E2E {RUN}"
TITLE_B = f"Корпус фильтра E2E {RUN}"
TITLE_C = f"Кронштейн стенда E2E {RUN}"
BOB = f"copier-{RUN}@example.com"


def submit(token, cid, title, desc, lang="ru"):
    st, body = call("POST", "/listings", {"conversation_id": cid, "version": 1, "title": title, "description": desc,
                                          "license": "personal", "price_rub": 0, "lang": lang}, token=token)
    assert st in (200, 201), (st, body)
    return body


with sync_playwright() as p:
    register(ROOT, "Root E2E")
    alice = register(ALICE, "Автор Тестовый")
    bob = register(BOB, "Bob Copier")
    cid_a = seed_object(alice["token"], TITLE_A)
    cid_b = seed_object(bob["token"], TITLE_B)
    cid_c = seed_object(alice["token"], TITLE_C, {"material": "Inconel 718", "thrust_N": 2000, "Pc_MPa": 4})
    la = submit(alice["token"], cid_a, TITLE_A, "Камера сгорания для стендовых испытаний, Inconel 718, печать SLM.")
    lb = submit(bob["token"], cid_b, TITLE_B, "Housing for a water filter, printed in PA12, wall thickness 2 mm.", lang="en")
    lc = submit(alice["token"], cid_c, TITLE_C, "Кронштейн для стенда, печать SLM, материал Inconel 718.")
    browser = p.chromium.launch(args=ARGS)
    errors: list[str] = []

    actx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    adm = actx.new_page()
    adm.on("pageerror", lambda e: errors.append(f"admin: {e}"))
    admin_login(adm)
    admin_token = adm.evaluate("sessionStorage.getItem('zapusk.admin.token')")

    def card(lid):
        st, body = call("GET", f"/admin/moderation/listings/{lid}", token=admin_token)
        assert st == 200, (st, body)
        return body

    def audit_total(action, target):
        st, body = call("GET", f"/admin/audit?action={action}&target={target}&limit=100", token=admin_token)
        assert st == 200, (st, body)
        return body["total"]

    # ── API: результаты автопроверки ──
    ca, cb, cc = card(la["id"]), card(lb["id"]), card(lc["id"])
    chk = lambda c, code: next((x for x in c.get("checks", []) if x["code"] == code), {})
    check(ca["export_review"] is True, f"A: export_review={ca['export_review']}")
    check(chk(ca, "export_hint").get("level") == "doubt", f"A: export_hint={chk(ca, 'export_hint')}")
    check(cb["autocheck_level"] == "stop" and chk(cb, "duplicate_exact").get("level") == "stop", f"B: level={cb['autocheck_level']} dup={chk(cb, 'duplicate_exact')}")
    check(any(s["listing_id"] == la["id"] and s["match"] == "exact" for s in cb.get("similar", [])), f"B: similar={cb.get('similar')}")
    check(cb["export_review"] is False, f"B: export_review={cb['export_review']}")
    check(isinstance(ca.get("due_workdays_left"), int), f"A: due_workdays_left={ca.get('due_workdays_left')}")
    # ЖРД только в параметрах: export_review не включается, заявка поднята в очереди, решает модератор
    check(cc["export_review"] is False and cc.get("lrd_priority") is True and cc["can_decide"] is True,
          f"C: export_review={cc['export_review']} lrd_priority={cc.get('lrd_priority')} can_decide={cc['can_decide']}")
    check(chk(cc, "export_hint").get("message", "").startswith("ЖРД: параметры модели"), f"C: export_hint={chk(cc, 'export_hint')}")

    # ── Очередь: фильтр «Стоп», колонка автопроверки ──
    adm.get_by_role("link", name="Модерация").first.click()
    expect(adm.get_by_role("heading", name="Модерация Моделплейса")).to_be_visible()
    expect(adm.get_by_role("link", name=TITLE_A)).to_be_visible(timeout=10000)
    shot(adm, "r01_admin_queue_autocheck", full=True)
    adm.get_by_label("Автопроверка", exact=True).select_option("stop")
    expect(adm.get_by_role("link", name=TITLE_B)).to_be_visible()
    expect(adm.get_by_role("link", name=TITLE_A)).to_have_count(0)
    shot(adm, "r02_admin_queue_stop")

    # ── Карточка копии: стоп, два 3D-просмотра ──
    adm.get_by_role("link", name=TITLE_B).click()
    expect(adm.get_by_text("Похожие модели (", exact=False)).to_be_visible(timeout=15000)
    expect(adm.get_by_text("Габариты:")).to_have_count(3, timeout=30000)
    shot(adm, "r03_admin_card_stop", full=True)
    adm.get_by_role("radiogroup", name="Похожая заявка для сравнения").scroll_into_view_if_needed()
    adm.mouse.wheel(0, -120)
    adm.wait_for_timeout(800)
    shot(adm, "r04_admin_similar_two_3d")
    check(audit_total("model.view", cid_a) >= 1, "просмотр похожей модели не записал model.view")

    # Проверить заново
    before = audit_total("listing.recheck", lb["id"])
    adm.get_by_role("button", name="Проверить заново").click()
    dlg = adm.get_by_role("dialog")
    dlg.get_by_label("Причина (обязательно)").fill("Повторная проверка после e2e")
    dlg.get_by_role("button", name="Проверить").click()
    expect(adm.get_by_text("Автопроверка выполнена заново")).to_be_visible()
    check(audit_total("listing.recheck", lb["id"]) == before + 1, "recheck не записал listing.recheck")

    # Решение: отклонить копию
    take = adm.get_by_role("button", name="Взять в работу")
    if take.count():
        take.click()
        expect(adm.get_by_text("Заявка закреплена за вами")).to_be_visible()
    adm.get_by_text("Отклонить", exact=True).last.click()
    adm.get_by_label("Модель повторяет чужую работу", exact=False).check()
    adm.get_by_label("Комментарий автору").fill("Геометрия совпадает с заявкой другого автора.")
    adm.get_by_role("button", name="Отклонить", exact=True).click()
    expect(adm.get_by_text("автор получил уведомление", exact=False)).to_be_visible()

    # ── Карточка с ЖРД-термином ──
    adm.goto(ADMIN + f"/moderation/{la['id']}")
    expect(adm.get_by_text("Экспортный контроль", exact=True).first).to_be_visible(timeout=15000)
    expect(adm.get_by_text("«камера сгорания»", exact=False).first).to_be_visible()
    adm.wait_for_timeout(1500)
    shot(adm, "r05_admin_card_export", full=True)

    adm.goto(ADMIN + f"/moderation/{lc['id']}")
    expect(adm.get_by_text("параметры ЖРД — заявка поднята в очереди")).to_be_visible(timeout=15000)
    adm.wait_for_timeout(1200)
    shot(adm, "r05b_admin_card_lrd_params")

    # ── Словари ──
    term = f"e2e термин {RUN}"
    adm.goto(ADMIN + "/terms")
    expect(adm.get_by_role("heading", name="Словари автопроверки")).to_be_visible()
    adm.get_by_role("button", name="Добавить термин").click()
    dlg = adm.get_by_role("dialog")
    dlg.get_by_label("Словарь").select_option("trademark")
    dlg.get_by_placeholder("Например: камера сгорания").fill(term.upper())
    dlg.get_by_label("Основание изменения", exact=False).fill("e2e: добавление")
    dlg.get_by_role("button", name="Сохранить").click()
    expect(adm.get_by_role("cell", name=term).first).to_be_visible()
    adm.get_by_role("button", name=f"Изменить термин {term}").click()
    dlg = adm.get_by_role("dialog")
    dlg.get_by_label("Действует").uncheck()
    dlg.get_by_label("Основание изменения", exact=False).fill("e2e: выключение")
    dlg.get_by_role("button", name="Сохранить").click()
    expect(dlg).to_have_count(0)
    st, terms = call("GET", "/admin/moderation/terms?dictionary=trademark", token=admin_token)
    items = terms["items"] if isinstance(terms, dict) else terms
    t = next((x for x in items if x["term"] == term), None)
    check(t is not None and t["active"] is False, f"термин после выключения: {t}")
    adm.get_by_role("searchbox").fill(RUN) if adm.get_by_role("searchbox").count() else adm.get_by_placeholder("Поиск термина").fill(RUN)
    shot(adm, "r06_admin_terms")
    check(audit_total("moderation_term.create", t["id"] if t else "") >= 1 or audit_total("moderation_term.create", "") >= 1, "нет moderation_term.create в журнале")

    # ── Уведомление на en и zh: API и сайт ──
    texts = {}
    for lang in ("en", "zh", "ru"):
        st, body = call("GET", f"/notifications?lang={lang}", token=bob["token"])
        assert st == 200, (st, body)
        items = body if isinstance(body, list) else body.get("items", [])
        n = items[0] if items else None
        texts[lang] = n
        print(lang, json.dumps(n, ensure_ascii=False)[:400])
    check(texts["en"] and texts["zh"] and texts["en"]["title"] != texts["zh"]["title"] != texts["ru"]["title"], "заголовки уведомления не различаются по языкам")
    check(texts["en"] and "Геометрия совпадает с заявкой другого автора." in texts["en"]["body"], "комментарий модератора не в уведомлении en")
    st, _ = call("GET", "/notifications?lang=de", token=bob["token"])
    check(st == 422, f"lang=de → {st}")

    user = json.dumps(bob["user"], ensure_ascii=False)
    for lang in ("en", "zh"):
        sctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
        sctx.add_init_script("localStorage.setItem('zapusk.lang',%s);localStorage.setItem('zapusk.authToken',%s);localStorage.setItem('zapusk.authUser',%s);"
                             % (json.dumps(lang), json.dumps(bob["token"]), json.dumps(user)))
        site = sctx.new_page()
        site.on("pageerror", lambda e: errors.append(f"site: {e}"))
        langs = []
        site.on("request", lambda r: ("/notifications" in r.url or "/listings" in r.url) and langs.append(r.url))
        site.goto(SITE + "/profile")
        expect(site.get_by_text(texts[lang]["title"]).first).to_be_visible(timeout=20000)
        check(any(f"lang={lang}" in u for u in langs if "/notifications" in u), f"сайт не передал lang={lang}: {langs}")
        site.mouse.move(5, 5)
        shot(site, f"r0{7 if lang == 'en' else 8}_site_notice_{lang}", full=True)
        sctx.close()

    check(not errors, f"page errors: {errors}")
    browser.close()

print("BUGS:", bugs if bugs else "нет")
print("OK" if not bugs else "DONE WITH ISSUES")
