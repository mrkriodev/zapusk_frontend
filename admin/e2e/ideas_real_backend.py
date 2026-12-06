"""Идеи («Лампочка») на настоящем бэкенде (zapusk, ветка feature/ideas).

Подготовка:
  - API: ROCKET_DATABASE_URL=... ROCKET_ADMIN_EMAILS=root-e2e@zapusk.io ROCKET_OUTPUT_ROOT=/tmp/e2e_output uvicorn api.main:app --port 8089
  - админка: npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4174   (прокси /api → :8089/v1)
  - сайт:    VITE_API_URL=http://localhost:8089/v1 npx vite build --outDir /tmp/site_real_dist
             npx vite preview --outDir /tmp/site_real_dist --port 4175

    python3 admin/e2e/ideas_real_backend.py OUT_DIR [PSQL_URL]

1. Автор (ru) отправляет идею через «Лампочку» на сайте; второй автор (en) — похожую.
2. Суперадмин в админке берёт идею, ставит «На рассмотрении» с шаблоном — предпросмотр от сервера; ответ без смены статуса; заметка.
3. Объединение англоязычного дубля; уведомление автору на en (API и сайт).
4. Отклонение: support получает 403 (API) и замок в карточке; суперадмин отклоняет с основанием.
5. Лимит: 11-я идея за сутки — 429 ideas_daily_limit, на сайте — сообщение о лимите.
6. Сайт: ответ, «Объединена с №N», точка на лампочке; шаблоны и сводка в админке.
"""
import base64
import hashlib
import hmac
import json
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

import requests
from playwright.sync_api import expect, sync_playwright

ADMIN = "http://localhost:4174"
SITE = "http://localhost:4175"
API = "http://localhost:8089/v1"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/ideas_real_out")
OUT.mkdir(parents=True, exist_ok=True)
PSQL = sys.argv[2] if len(sys.argv) > 2 else "postgresql://rocket:rocket_dev@localhost:5432/rocket_admin_e2e"
RUN = uuid.uuid4().hex[:6]
ROOT = "root-e2e@zapusk.io"
ALICE = f"alice{RUN}@ex.io"
JOHN = f"john{RUN}@ex.io"
SUP = f"olga{RUN}@ex.io"
PASSWORD = "E2e-secret-123"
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


def admin_token(email):
    """Вход в админку через API: пароль → TOTP (при первом входе — настройка)."""
    st, body = call("POST", "/admin/auth/login", {"email": email, "password": PASSWORD})
    assert st == 200, (st, body)
    if body["status"] == "totp_setup":
        SECRETS[email] = body["secret"]
        SECRETS_FILE.write_text(json.dumps(SECRETS))
    st, tok = call("POST", "/admin/auth/totp", {"challenge": body["challenge"], "code": totp(SECRETS[email])})
    assert st == 200, (st, tok)
    return tok["token"]


def submit_api(token, title, desc="Описание идеи для проверки.", section="lab", lang="ru"):
    r = requests.post(API + "/ideas", headers={"Authorization": f"Bearer {token}"}, files={"title": (None, title), "description": (None, desc), "section": (None, section),
                                                                                           "type": (None, "feature"), "contact_allowed": (None, "true"), "lang": (None, lang)})
    return r.status_code, r.json()


def check(cond, msg):
    if not cond:
        bugs.append(msg)
        print("BUG:", msg)


def shot(page, name, full=False):
    page.wait_for_timeout(600)
    no_clip(page)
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


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p, span, h1, h2, h3, a, button, label, li, td, th, dd, dt')].filter(e => {
        const s = getComputedStyle(e);
        if (!e.offsetParent || !e.textContent.trim() || e.closest('[aria-hidden=true], .sr-only')) return false;
        const clip = s.overflow !== 'visible' || s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none';
        return clip && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && e.clientWidth > 0;
      }).map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, f"обрезанный текст: {bad}"


def admin_login(page, email):
    page.goto(ADMIN + "/")
    page.get_by_label("Почта").fill(email)
    page.get_by_label("Пароль").fill(PASSWORD)
    with page.expect_response(lambda r: r.url.endswith("/api/admin/auth/login")) as resp:
        page.get_by_role("button", name="Продолжить").click()
    body = resp.value.json()
    if body["status"] == "totp_setup":
        SECRETS[email] = body["secret"]
        SECRETS_FILE.write_text(json.dumps(SECRETS))
    time.sleep(max(0, 31 - time.time() % 30) if time.time() % 30 > 27 else 0)
    page.get_by_label("Код из приложения").fill(totp(SECRETS[email]))
    page.get_by_role("button", name="Подтвердить и войти" if body["status"] == "totp_setup" else "Войти").click()
    expect(page.get_by_role("heading", name="Сводка")).to_be_visible()


def site_page(browser, auth, lang="ru", width=1440, height=900, seen=None):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow")
    init = f"localStorage.setItem('zapusk.lang','{lang}');"
    init += "localStorage.setItem('zapusk.authToken',%s);localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % (json.dumps(auth["token"]), json.dumps(auth["user"], ensure_ascii=False))
    if seen is not None:
        init += "if(!sessionStorage.getItem('seeded')){localStorage.setItem('zapusk.ideas.seen',JSON.stringify(%s));sessionStorage.setItem('seeded','1')}" % json.dumps(seen)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return page, errors


def lamp(page):
    return page.locator("header button:has(.lamp-bulb)")


def go(page, path):
    """Сайт собран с base './': вложенные адреса открываем переходом внутри приложения."""
    page.evaluate("p => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }", path)


def site_submit(page, title, desc):
    lamp(page).click()
    dlg = page.get_by_role("dialog")
    # Одно поле «Описание идеи»: первая строка — заголовок идеи
    dlg.locator("#idea-description").fill(f"{title}\n{desc}")
    dlg.locator("button[type=submit]").click()
    return dlg


def my_ideas(token):
    st, body = call("GET", "/ideas", token=token)
    assert st == 200, (st, body)
    return body["items"]


def notifications(token, lang):
    st, body = call("GET", f"/notifications?lang={lang}", token=token)
    assert st == 200, (st, body)
    return [n for n in body["items"] if n["kind"] in ("idea_status", "idea_reply")]


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    register(ROOT, "Root E2E")
    alice = register(ALICE, "Алиса Идеева")
    john = register(JOHN, "John Ideas")
    register(SUP, "Ольга Поддержкина")
    root_tok = admin_token(ROOT)
    st, body = call("POST", "/admin/members", {"email": SUP, "roles": ["support"]}, token=root_tok)
    assert st in (201, 409), (st, body)
    sup_tok = admin_token(SUP)

    # 1. Сайт: отправка через «Лампочку» (ru), POST /v1/ideas с lang
    page, errors = site_page(browser, alice)
    page.goto(SITE + "/")
    expect(lamp(page)).to_be_visible(timeout=20000)
    title_a = f"Выгрузка теплового потока по сечениям сопла {RUN}"
    with page.expect_request(lambda r: r.url.endswith("/v1/ideas") and r.method == "POST") as req:
        site_submit(page, title_a, "Нужна выгрузка теплового потока по длине сопла с шагом 5 мм в CSV.")
    post = req.value.post_data_buffer.decode("utf-8", "replace")
    check('name="lang"\r\n\r\nru' in post, "сайт не передал lang=ru в POST /ideas")
    expect(page.get_by_role("status").filter(has_text="Идея отправлена. Спасибо")).to_be_visible()
    expect(page.get_by_role("button", name="Идеи и предложения: идея отправлена")).to_be_visible()
    shot(page, "r01_site_sent")
    ia = next(i for i in my_ideas(alice["token"]) if i["title"] == title_a)
    check(ia["status"] == "submitted" and ia["section"] == "lab", f"идея Алисы: {ia}")
    assert not errors, errors
    page.context.close()

    page, errors = site_page(browser, john, lang="en")
    page.goto(SITE + "/")
    expect(lamp(page)).to_be_visible(timeout=20000)
    title_j = f"Export of the nozzle heat flux by sections {RUN}"
    site_submit(page, title_j, "Please add CSV export of heat flux along the nozzle.")
    expect(page.get_by_role("status")).to_be_visible()
    page.context.close()
    ij = next(i for i in my_ideas(john["token"]) if i["title"] == title_j)
    st, card_j = call("GET", f"/admin/ideas/{ij['id']}", token=root_tok)
    check(card_j.get("lang") == "en", f"lang идеи John: {card_j.get('lang')}")

    # 2. Админка (superadmin): очередь, карточка, «На рассмотрении» с шаблоном и серверным предпросмотром
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow", accept_downloads=True)
    page = ctx.new_page()
    aerr = []
    page.on("pageerror", lambda e: aerr.append(str(e)))
    admin_login(page, ROOT)
    page.goto(ADMIN + "/ideas")
    expect(page.get_by_role("heading", name="Идеи", exact=True)).to_be_visible()
    page.get_by_placeholder("Текст, номер или почта автора").fill(RUN)
    row = page.locator("tbody tr").filter(has_text=title_a)
    expect(row).to_be_visible(timeout=15000)
    shot(page, "r02_admin_queue")
    row.click()
    expect(page.get_by_role("heading", name=f"№{ia['number']} {title_a}")).to_be_visible()
    page.get_by_role("button", name="Взять в работу").click()
    expect(page.get_by_text("Идея закреплена за вами")).to_be_visible()
    page.get_by_role("radio", name="На рассмотрение").click()
    page.get_by_label("Шаблон ответа").select_option(label="Спасибо, на рассмотрении")
    preview = page.get_by_label("Предпросмотр уведомления")
    with page.expect_response(lambda r: r.url.endswith("/notice-preview")) as pr:
        page.get_by_placeholder("Текст ответа увидит автор в «Моих идеях»").press("End")
    check(pr.value.status == 200, f"notice-preview: {pr.value.status} {pr.value.text()[:200]}")
    expect(preview).to_contain_text(f"Идея №{ia['number']}: На рассмотрении")
    expect(preview).to_contain_text(f"Статус идеи «{title_a}»: На рассмотрении.")
    expect(preview).to_contain_text(f"Ответ платформы: Спасибо за идею №{ia['number']}.")
    shot(page, "r03_admin_status_preview", full=True)
    page.get_by_role("button", name="Взять на рассмотрение").click()
    expect(page.get_by_text("Статус изменён: На рассмотрении, автор получит уведомление")).to_be_visible()
    # ответ без смены статуса и заметка
    page.get_by_role("radio", name="Только ответить").click()
    page.get_by_placeholder("Текст ответа увидит автор в «Моих идеях»").fill("Уточните, пожалуйста, нужен ли шаг меньше 5 мм?")
    page.get_by_role("button", name="Отправить ответ").click()
    expect(page.get_by_text("Ответ опубликован, автор получит уведомление")).to_be_visible()
    page.get_by_placeholder("Внутренняя заметка — видят только администраторы").fill("Проверить отчёт теплового расчёта.")
    page.get_by_role("button", name="Добавить заметку").click()
    expect(page.get_by_text("Заметка добавлена")).to_be_visible()
    expect(page.get_by_text("Проверить отчёт теплового расчёта.").first).to_be_visible()
    shot(page, "r04_admin_card_after_reply", full=True)
    st, card = call("GET", f"/admin/ideas/{ia['id']}", token=root_tok)
    check(card["status"] == "in_review" and len(card["replies"]) == 2 and len(card["notes"]) == 1, f"карточка после ответа: status={card['status']} replies={len(card['replies'])} notes={len(card['notes'])}")
    check(card["first_reply_at"] is not None and card["days_left"] is None, "first_reply_at/days_left после ответа")
    ia2 = next(i for i in my_ideas(alice["token"]) if i["id"] == ia["id"])
    check(ia2["status"] == "in_review" and ia2["reply"] == "Уточните, пожалуйста, нужен ли шаг меньше 5 мм?", f"идея Алисы на сайте: {ia2}")
    na = notifications(alice["token"], "ru")
    check({n["kind"] for n in na} == {"idea_status", "idea_reply"}, f"уведомления Алисы: {[n['kind'] for n in na]}")

    # 3. Объединение дубля John (en) с идеей Алисы
    page.goto(ADMIN + f"/ideas/{ij['id']}")
    expect(page.get_by_label("Язык ответа")).to_have_value("en")
    # Англоязычный дубль поиск похожих не находит — объединяем по номеру
    page.get_by_label("Объединить с идеей по номеру").fill(str(ia["number"]))
    page.get_by_role("button", name="Найти и объединить").click()
    dlg = page.get_by_role("dialog")
    expect(dlg).to_contain_text(f"Объединить №{ij['number']} с №{ia['number']}")
    dlg.get_by_placeholder("Например: обращение в поддержку №123").fill("Дубль на английском")
    shot(page, "r05_admin_merge_modal")
    with page.expect_request(lambda r: r.url.endswith("/merge")) as mreq:
        dlg.get_by_role("button", name="Объединить").click()
    check(mreq.value.post_data_json == {"into_id": ia["id"], "reason": "Дубль на английском"}, f"тело merge: {mreq.value.post_data_json}")
    expect(page.get_by_text(f"Идея объединена с №{ia['number']}, автор получит уведомление")).to_be_visible()
    expect(page.get_by_text(f"Объединена с №{ia['number']}").first).to_be_visible()
    shot(page, "r06_admin_merged_card", full=True)
    ij2 = next(i for i in my_ideas(john["token"]) if i["id"] == ij["id"])
    check(ij2["status"] == "merged" and ij2["merged_into_number"] == ia["number"], f"идея John после объединения: {ij2}")
    nj = notifications(john["token"], "en")
    check(bool(nj) and nj[0]["title"] == f"Idea #{ij['number']}: Merged" and f"Merged into idea #{ia['number']}." in nj[0]["body"], f"уведомление John en: {nj[:1]}")
    page.goto(ADMIN + f"/ideas/{ia['id']}")
    expect(page.get_by_text("Объединены с этой идеей · 1")).to_be_visible()
    expect(page.get_by_text(f"Присоединена идея №{ij['number']}").or_(page.get_by_text("Присоединён дубль"))).to_be_visible()

    # 4. Отклонение: support — 403 и замок, superadmin — с основанием
    st, i3 = submit_api(alice["token"], f"Общий чат для всех пользователей {RUN}", section="home")
    assert st == 201, (st, i3)
    st, body = call("POST", f"/admin/ideas/{i3['id']}/status", {"status": "rejected", "reply": "Нет", "reason": "проверка"}, token=sup_tok)
    check(st == 403 and body.get("detail", {}).get("code") == "forbidden", f"support отклоняет: {st} {body}")
    st, sup_card = call("GET", f"/admin/ideas/{i3['id']}", token=sup_tok)
    check("rejected" not in sup_card["allowed_statuses"] and "in_review" in sup_card["allowed_statuses"], f"allowed_statuses support: {sup_card['allowed_statuses']}")
    sctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    spage = sctx.new_page()
    admin_login(spage, SUP)
    spage.goto(ADMIN + f"/ideas/{i3['id']}")
    expect(spage.get_by_role("radio", name="Отклонить")).to_be_disabled()
    expect(spage.get_by_role("radio", name="На рассмотрение")).to_be_enabled()
    expect(spage.get_by_text("ставит только суперадминистратор").first).to_be_visible()
    shot(spage, "r07_support_card_locked", full=True)
    sctx.close()
    page.goto(ADMIN + f"/ideas/{i3['id']}")
    page.get_by_role("radio", name="Отклонить").click()
    page.get_by_label("Шаблон ответа").select_option(label="Отклонена: не по профилю")
    page.get_by_placeholder("Видят только администраторы", exact=True).fill("Чат не входит в профиль платформы")
    page.get_by_role("button", name="Отклонить идею").click()
    expect(page.get_by_text("Статус изменён: Отклонена, автор получит уведомление")).to_be_visible()
    shot(page, "r08_admin_rejected", full=True)
    st, c3 = call("GET", f"/admin/ideas/{i3['id']}", token=root_tok)
    check(c3["status"] == "rejected", f"после отклонения: {c3['status']}")
    ev = [e for e in c3["history"] if e["kind"] == "status" and e["to_status"] == "rejected"]
    check(bool(ev) and ev[-1]["reason"] == "Чат не входит в профиль платформы", f"основание в истории: {ev}")

    # шаблоны и сводка
    page.goto(ADMIN + "/idea-templates")
    expect(page.get_by_role("heading", name="Шаблоны ответов")).to_be_visible()
    expect(page.locator("tbody tr")).to_have_count(7)
    shot(page, "r09_admin_templates", full=True)
    page.goto(ADMIN + "/")
    expect(page.get_by_role("heading", name="Идеи", exact=True)).to_be_visible()
    shot(page, "r10_admin_dashboard", full=True)
    check(not aerr, f"ошибки админки: {aerr}")
    ctx.close()

    # 5. Лимит: у Алисы уже 2 идеи; добиваем до 10 и проверяем 11-ю (API и сайт)
    have = len(my_ideas(alice["token"]))
    for k in range(10 - have):
        st, body = submit_api(alice["token"], f"Идея для лимита {k} {RUN}")
        assert st == 201, (k, st, body)
    st, body = submit_api(alice["token"], f"Одиннадцатая {RUN}")
    check(st == 429 and body.get("detail", {}).get("code") == "ideas_daily_limit", f"11-я идея: {st} {body}")
    page, errors = site_page(browser, alice, seen={})
    page.goto(SITE + "/")
    expect(lamp(page)).to_be_visible(timeout=20000)
    dlg = site_submit(page, f"Двенадцатая {RUN}", "Проверка лимита.")
    expect(dlg.get_by_role("alert")).to_have_text("Лимит — 10 идей в сутки. Попробуйте завтра.")
    shot(page, "r11_site_limit_429")
    dlg.get_by_role("button", name="Закрыть").click()

    # 6. Сайт (ru): точка на лампочке, «Мои идеи» с ответом; уведомления в профиле
    page.reload()
    expect(page.get_by_test_id("idea-status-dot")).to_be_visible(timeout=20000)
    go(page, "/account/ideas")
    li = page.locator("main li").filter(has_text=title_a)
    expect(li).to_contain_text("На рассмотрении")
    expect(li).to_contain_text("Уточните, пожалуйста, нужен ли шаг меньше 5 мм?")
    li3 = page.locator("main li").filter(has_text=f"Общий чат для всех пользователей {RUN}")
    expect(li3).to_contain_text("Отклонена")
    expect(li3).to_contain_text("Сейчас она не подходит к профилю платформы")
    expect(page.get_by_test_id("idea-status-dot")).to_have_count(0)
    shot(page, "r12_site_my_ideas", full=True)
    page.goto(SITE + "/profile")
    notes = page.locator("section[aria-labelledby='notifications-title']")
    expect(notes.get_by_text(f"Ответ по идее №{ia['number']}")).to_be_visible(timeout=20000)
    expect(notes.get_by_text(f"Идея №{i3['number']}: Отклонена")).to_be_visible()
    shot(page, "r13_site_notifications_ru", full=True)
    assert not errors, errors
    page.context.close()

    # Сайт (en): John видит уведомление на английском и «Merged with #N»
    page, errors = site_page(browser, john, lang="en")
    page.goto(SITE + "/profile")
    notes = page.locator("section[aria-labelledby='notifications-title']")
    expect(notes.get_by_text(f"Idea #{ij['number']}: Merged")).to_be_visible(timeout=20000)
    expect(notes).to_contain_text(f"Merged into idea #{ia['number']}.")
    shot(page, "r14_site_notifications_en", full=True)
    go(page, "/account/ideas")
    expect(page.locator("main li").filter(has_text=title_j)).to_contain_text(f"Merged with #{ia['number']}")
    shot(page, "r15_site_my_ideas_en", full=True)
    assert not errors, errors
    page.context.close()
    browser.close()

print("BUGS:" if bugs else "OK, багов бэкенда не найдено")
for b in bugs:
    print(" -", b)
