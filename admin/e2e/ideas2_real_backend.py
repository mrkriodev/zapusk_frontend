"""Шаг 2 «Идей» — настоящий локальный API и подменная Ollama, без внешних моделей.

Запуск:
  python scripts/fake_ollama.py --port 11500                 # в backend repo
  OLLAMA_HOST=http://127.0.0.1:11500 IDEAS_TRIAGE_TIMEOUT_S=5 ... uvicorn api.main:app --port 8089
  npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4184
  VITE_API_URL=http://localhost:8089/v1 npx vite build --outDir /tmp/ideas2_site_real_dist
  npx vite preview --outDir /tmp/ideas2_site_real_dist --port 4185
  python3 admin/e2e/ideas2_real_backend.py [OUT_DIR]

Подмена /api/chat управляется через /__mode. Исходная классификация не меняется
автоматически. Метка #classify в описании даёт предложение core/knowledge_source.
"""
import base64
import hashlib
import hmac
import json
import struct
import sys
import os
import time
import uuid
from urllib.parse import quote
from pathlib import Path

import requests
from playwright.sync_api import expect, sync_playwright

from ideas2_screens_helpers import ARGS, no_clip

API = "http://localhost:8089/v1"
ADMIN = "http://localhost:4184"
SITE = "http://localhost:4185"
FAKE = "http://localhost:11500"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/ideas2_real_out")
OUT.mkdir(parents=True, exist_ok=True)
RUN = uuid.uuid4().hex[:6]
ROOT = "root-e2e@zapusk.io"
PASSWORD = "E2e-secret-123"
SECRET_FILE = Path("/tmp/admin_e2e_totp_secrets.json")
SECRETS = json.loads(SECRET_FILE.read_text()) if SECRET_FILE.exists() else {}


def call(method, path, body=None, token=None):
    r = requests.request(method, API + path, json=body, headers={"Authorization": f"Bearer {token}"} if token else {}, timeout=70)
    assert r.ok, (method, path, r.status_code, r.text)
    return r.json() if r.content else None


def register(email, name):
    r = requests.post(API + "/auth/register", json={"email": email, "password": PASSWORD, "name": name}, headers={"X-User-Id": f"fp-{uuid.uuid4().hex}"}, timeout=15)
    if r.status_code == 409:
        r = requests.post(API + "/auth/login", json={"email": email, "password": PASSWORD}, timeout=15)
    assert r.ok, r.text
    return r.json()


def totp(secret):
    key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
    h = hmac.new(key, struct.pack(">Q", int(time.time() // 30)), hashlib.sha1).digest()
    off = h[-1] & 15
    return f"{(struct.unpack('>I', h[off:off + 4])[0] & 0x7fffffff) % 1000000:06d}"


def root_auth():
    register(ROOT, "Root E2E")
    challenge = call("POST", "/admin/auth/login", {"email": ROOT, "password": PASSWORD})
    if challenge["status"] == "totp_setup":
        SECRETS[ROOT] = challenge["secret"]
        SECRET_FILE.write_text(json.dumps(SECRETS))
    return call("POST", "/admin/auth/totp", {"challenge": challenge["challenge"], "code": totp(SECRETS[ROOT])})["token"]


def fake(mode):
    r = requests.post(FAKE + "/__mode", json={"mode": mode}, timeout=5)
    assert r.ok, r.text


def submit(token, title, description, agent=None):
    headers = {"Authorization": f"Bearer {token}"}
    if agent:
        # Заголовки HTTP — latin-1; кириллицу передаём %-кодированием, как MCP.
        headers["X-Agent-Name"] = quote(agent, safe=" -:")
    r = requests.post(API + "/ideas", headers=headers, files={k: (None, v) for k, v in {"title": title, "description": description, "section": "lab", "type": "feature", "lang": "ru", "contact_allowed": "false"}.items()}, timeout=15)
    assert r.ok, (r.status_code, r.text)
    return r.json()


def card(idea_id):
    return call("GET", f"/admin/ideas/{idea_id}", token=ROOT_TOKEN)


def wait_triage(idea_id):
    deadline = time.monotonic() + 25
    while time.monotonic() < deadline:
        d = card(idea_id)
        if d.get("triage") and d["triage"]["status"] != "pending":
            return d
        time.sleep(0.2)
    raise AssertionError("Разбор не завершился за 25 секунд")


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(700)  # даём закончиться плавной прокрутке к блоку решения
    if full:
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        page.wait_for_function("window.scrollY === 0")
        page.wait_for_timeout(150)
    no_clip(page)
    page.screenshot(path=str(OUT / (name + ".png")), full_page=full)
    print("saved", OUT / (name + ".png"))


def panel(page):
    return page.get_by_role("region", name="Разбор агентом", exact=True)


def confirm(page, label, reason="Ручная проверка результатов разбора, e2e"):
    dialog = page.get_by_role("dialog")
    dialog.get_by_role("textbox").fill(reason)
    dialog.get_by_role("button", name=label, exact=True).click()
    expect(dialog).to_have_count(0, timeout=20000)


def site_page(browser, auth):
    ctx = browser.new_context(viewport={"width": 1440, "height": 950}, locale="ru-RU")
    ctx.add_init_script("localStorage.setItem('zapusk.authToken',%s);localStorage.setItem('zapusk.authUser',JSON.stringify(%s));localStorage.setItem('zapusk.lang','ru');" % (json.dumps(auth["token"]), json.dumps(auth["user"], ensure_ascii=False)))
    pg = ctx.new_page()
    return pg


SCENARIO = os.environ.get("IDEAS2_SCENARIO", "main")
fake("ok")
ROOT_TOKEN = root_auth()
AUTHOR = register(f"idea2{RUN}@ex.io", "Алиса Идеева")
if SCENARIO == "nonlocal":
    # Сервер запущен с IDEAS_TRIAGE_MODEL=glm-5.3:cloud: бэкенд не вызывает модель.
    calls = requests.get(FAKE + "/__calls", timeout=5).json()["calls"]
    raw = requests.post(API + "/ideas", headers={"Authorization": f"Bearer {AUTHOR['token']}", "X-Agent-Name": "Помощник UTF-8".encode()}, files={k: (None, v) for k, v in {"title": f"Облачная модель запрещена {RUN}", "description": "Проверка, что разбор не уходит во внешнюю модель", "section": "studio", "type": "improvement", "lang": "ru", "contact_allowed": "false"}.items()}, timeout=15)
    assert raw.ok, raw.text
    nl = wait_triage(raw.json()["id"])
    assert nl["agent_name"] == "Помощник UTF-8", nl["agent_name"]
    assert nl["triage"]["status"] == "failed" and nl["triage"]["error"].startswith("non_local_model"), nl["triage"]
    assert requests.get(FAKE + "/__calls", timeout=5).json()["calls"] == calls
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        ctx = browser.new_context(viewport={"width": 1440, "height": 950}, locale="ru-RU", timezone_id="Europe/Moscow")
        me = call("GET", "/admin/me", token=ROOT_TOKEN)
        ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token',%s);sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % (json.dumps(ROOT_TOKEN), json.dumps(me, ensure_ascii=False)))
        page = ctx.new_page()
        page.goto(ADMIN + "/ideas/" + nl["id"])
        expect(panel(page).get_by_text("Не удалось разобрать", exact=True)).to_be_visible()
        expect(panel(page)).to_contain_text("Настроена не локальная модель")
        expect(page.get_by_text("Отправлена агентом · Помощник UTF-8", exact=True)).to_be_visible()
        shot(page, "r15_non_local_model")
        browser.close()
    print("OK — шаг 2, запрет нелокальной модели")
    sys.exit(0)
ME = call("GET", "/admin/me", token=ROOT_TOKEN)
base_stats = call("GET", "/admin/stats", token=ROOT_TOKEN)["ideas_triage"]
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    # Живая отправка человеком через Лампочку.
    pg = site_page(browser, AUTHOR)
    pg.goto(SITE + "/")
    pg.locator("header button:has(.lamp-bulb)").click()
    dialog = pg.get_by_role("dialog")
    title = f"Экспорт расчёта камеры сгорания по сечениям {RUN}"
    # Одно поле «Описание идеи»: первая строка — заголовок идеи
    dialog.locator("#idea-description").fill(title + "\nДобавьте выгрузку теплового потока: камера сгорания ЖРД. #classify")
    dialog.locator("button[type=submit]").click()
    expect(pg.get_by_role("status").filter(has_text="Идея отправлена")).to_be_visible()
    shot(pg, "r01_site_sent", full=False)
    ideas = call("GET", "/ideas", token=AUTHOR["token"])["items"]
    idea = next(i for i in ideas if i["title"] == title)
    d = wait_triage(idea["id"])
    assert d["status"] == "submitted" and d["section"] == "lab" and d["type"] == "feature", d
    assert d["triage"]["status"] == "ok" and d["restricted"], d
    assert any(f["code"] == "lrd" for f in d["triage"]["flags"]), d
    assert d["triage"]["suggested_section"] == "core" and d["triage"]["suggested_type"] == "knowledge_source", d
    pg.context.close()
    # Агент того же принципала отправляет похожую идею через заголовок X-Agent-Name.
    agent_name = "Инженерный помощник — проверка импорта STEP и экспорта расчётов"
    agent = submit(AUTHOR["token"], title + " CSV", "Добавьте выгрузку теплового потока: камера сгорания ЖРД. #classify", agent=agent_name)
    ad = wait_triage(agent["id"])
    assert ad["submitted_by_agent"] and ad["agent_name"] == agent_name, ad
    assert any(x["id"] == idea["id"] and x["is_duplicate"] for x in ad["triage"]["duplicates"]), ad
    # Админка работает с настоящим API (session инициируется токеном API/TOTP).
    ctx = browser.new_context(viewport={"width": 1440, "height": 950}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token',%s);sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % (json.dumps(ROOT_TOKEN), json.dumps(ME, ensure_ascii=False)))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(ADMIN + "/ideas?q=" + RUN)
    expect(page.locator("tbody tr")).to_have_count(2)
    expect(page.locator("tbody")).to_contain_text("ЖРД")
    expect(page.locator("tbody")).to_contain_text(agent_name)
    shot(page, "r02_admin_queue")
    page.get_by_label("Флаг разбора").select_option("lrd")
    expect(page.locator("tbody tr")).to_have_count(2)
    page.goto(ADMIN + "/ideas/" + idea["id"])
    expect(panel(page).get_by_text("ЖРД", exact=True)).to_be_visible()
    shot(page, "r03_triage_lrd")
    panel(page).get_by_role("button", name="Применить", exact=True).click()
    shot(page, "r04_classify_confirmation", full=False)
    confirm(page, "Применить")
    expect(page.get_by_role("status")).to_contain_text("Раздел и тип обновлены")
    d = card(idea["id"])
    assert d["section"] == "core" and d["type"] == "knowledge_source" and d["status"] == "submitted", d
    assert any(e["kind"] == "classify" and e["reason"] for e in d["history"]), d
    panel(page).get_by_role("button", name="Подставить в ответ", exact=True).click()
    field = page.locator("#idea-decision textarea").first
    expect(field).to_have_value(d["triage"]["draft_reply"])
    assert not card(idea["id"])["replies"], "Подстановка сама отправила ответ"
    shot(page, "r05_draft_in_decision")
    page.get_by_role("button", name="Отправить ответ", exact=True).click()
    expect(page.get_by_role("status")).to_contain_text("Ответ опубликован")
    d = card(idea["id"])
    assert any((e.get("details") or {}).get("draft") == "exact" for e in d["replies"]), d
    # Отредактированный черновик отличаем от принятого без правки.
    panel(page).get_by_role("button", name="Подставить в ответ", exact=True).click()
    page.locator("#idea-decision textarea").first.fill(d["triage"]["draft_reply"] + " Уточните, пожалуйста, формат CSV.")
    page.get_by_role("button", name="Отправить ответ", exact=True).click()
    expect(page.get_by_role("status")).to_contain_text("Ответ опубликован")
    assert any((e.get("details") or {}).get("draft") == "edited" for e in card(idea["id"])["replies"])
    # Возможный дубль и объединение из разбора.
    page.goto(ADMIN + "/ideas/" + agent["id"])
    expect(page.get_by_text("Отправлена агентом · " + agent_name, exact=True)).to_be_visible()
    shot(page, "r06_agent_duplicate")
    duplicate = panel(page).locator("li").filter(has=page.get_by_role("link", name=f"№{idea['number']} ", exact=False)).first
    duplicate.get_by_role("button", name="Объединить", exact=True).click()
    confirm(page, "Объединить", "Дубль основной идеи, подтверждено человеком")
    expect(page.get_by_role("status")).to_contain_text("объединена")
    assert card(agent["id"])["merged_into"]["id"] == idea["id"]
    shot(page, "r07_merged")
    # Повторный разбор с failed, прежние флаги по правилам остаются видны.
    fake("invalid")
    page.goto(ADMIN + "/ideas/" + idea["id"])
    panel(page).get_by_role("button", name="Разобрать заново").click()
    confirm(page, "Запустить разбор", "Проверка ошибочного JSON от локальной модели")
    expect(panel(page).get_by_text("Не удалось разобрать", exact=True)).to_be_visible()
    assert card(idea["id"])["triage"]["status"] == "failed"
    expect(panel(page).get_by_text("ЖРД", exact=True)).to_be_visible()
    assert card(idea["id"])["status"] == "submitted"
    shot(page, "r08_failed")
    fake("ok")
    panel(page).get_by_role("button", name="Разобрать заново").click()
    confirm(page, "Запустить разбор", "Повтор после восстановления локальной модели")
    expect(panel(page).get_by_text("Разбор готов", exact=True)).to_be_visible()
    expect(panel(page)).to_contain_text("Предыдущие разборы")
    shot(page, "r09_retriage_ok")
    # Новый pending и таймаут — UI сам подгружает результат, решение не блокируется.
    fake("slow")
    slow = submit(AUTHOR["token"], f"Разбор ЖРД с ожиданием {RUN}", "камера сгорания ЖРД")
    page.goto(ADMIN + "/ideas/" + slow["id"])
    expect(panel(page).get_by_text("Разбор идёт", exact=True)).to_be_visible()
    shot(page, "r10_pending")
    expect(panel(page).get_by_text("Не удалось разобрать", exact=True)).to_be_visible(timeout=20000)
    assert wait_triage(slow["id"])["triage"]["error"].startswith("timeout")
    expect(panel(page)).to_contain_text("Модель не ответила вовремя.")
    shot(page, "r11_timeout")
    fake("ok")
    page.goto(ADMIN + "/")
    expect(page.get_by_text("Черновиков без правки", exact=True)).to_be_visible()
    stats = call("GET", "/admin/stats", token=ROOT_TOKEN)["ideas_triage"]
    assert stats["drafts_exact"] >= base_stats["drafts_exact"] + 1 and stats["drafts_edited"] >= base_stats["drafts_edited"] + 1, stats
    shot(page, "r12_dashboard")
    assert not errors, errors
    page.goto(ADMIN + "/ideas/" + idea["id"])
    page.set_viewport_size({"width": 390, "height": 950})
    expect(panel(page).get_by_text("ЖРД", exact=True)).to_be_visible()
    shot(page, "r13_phone_triage")
    page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    no_clip(page)
    box = panel(page).bounding_box()
    page.screenshot(path=str(OUT / "r13b_phone_triage_panel.png"), full_page=True, clip={"x": 0, "y": box["y"] - 8, "width": 390, "height": box["height"] + 16})
    print("saved", OUT / "r13b_phone_triage_panel.png")
    ctx.close()
    pg = site_page(browser, AUTHOR)
    pg.goto(SITE + "/account/ideas")
    expect(pg.get_by_text("отправлена агентом · " + agent_name, exact=True)).to_be_visible()
    expect(pg.get_by_text(f"Объединена с №{idea['number']}", exact=True)).to_be_visible()
    shot(pg, "r14_site_agent")
    pg.context.close()
    browser.close()
print("OK — шаг 2, настоящий backend + подменная Ollama")
