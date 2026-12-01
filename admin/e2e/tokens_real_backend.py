"""Служебные токены (T44): админка против настоящего стенда бэкенда (ветка feature/knowledge-tokens).

Стенд на :8089 (см. knowledge_real_backend.py), сборка админки: VITE_API_URL=/api npm run build:admin,
npx vite preview -c admin/vite.config.ts --port 4196 (прокси /api → :8089/v1).
python3 admin/e2e/tokens_real_backend.py [OUT_DIR]
"""
import json
import re
import sys
import uuid
from pathlib import Path

import pymupdf as fitz
import requests
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from knowledge_real_auth import API, call, register, root_auth  # noqa: E402
from ideas2_screens_helpers import ARGS, no_clip  # noqa: E402

ADMIN = "http://localhost:4196"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/tokens/real")
OUT.mkdir(parents=True, exist_ok=True)
RUN = uuid.uuid4().hex[:6]


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(500)
    if full:
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        page.wait_for_timeout(150)
    no_clip(page)
    page.screenshot(path=str(OUT / (name + ".png")), full_page=full)
    print("saved", OUT / (name + ".png"))


def make_pdf(name, pages=4):
    doc = fitz.open()
    for i in range(pages):
        doc.new_page().insert_textbox(fitz.Rect(56, 56, 540, 790), f"Section {i + 1} {RUN}. Pressure loss in the cooling channel "
                                      "is estimated by the Darcy-Weisbach equation. " * 20, fontsize=10)
    path = Path("/tmp") / name
    doc.save(str(path))
    return path


def raw(method, path, token, **kw):
    return requests.request(method, API + path, headers={"Authorization": f"Bearer {token}"}, timeout=60, **kw)


def code(r):
    try:
        d = r.json().get("detail")
        return d.get("code") if isinstance(d, dict) else d
    except ValueError:
        return None


ROOT_TOKEN = root_auth()
ME = call("GET", "/admin/me", token=ROOT_TOKEN)
assert ME.get("auth") == "session", ME

TRAINER_EMAIL = f"agent-{RUN}@zapusk.io"
register(TRAINER_EMAIL, f"Агент {RUN}")
member = call("POST", "/admin/members", {"email": TRAINER_EMAIL, "roles": ["knowledge_trainer"]}, token=ROOT_TOKEN)
NAME = f"Агент-Исследователь {RUN}"

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": 1440, "height": 950}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ADMIN)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token',%s);sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
                        % (json.dumps(ROOT_TOKEN), json.dumps(ME, ensure_ascii=False)))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(ADMIN + "/members")
    b = page.locator("section").filter(has=page.get_by_text("Служебные токены", exact=False)).first
    expect(b).to_be_visible()

    # Выпуск через UI
    b.get_by_role("button", name="Выпустить токен").click()
    d = page.get_by_role("dialog")
    d.get_by_label("Запись").select_option(label=f"Агент {RUN} · {TRAINER_EMAIL}")
    d.get_by_label("Название").fill(NAME)
    d.get_by_text("30 дней").click()
    shot(page, "r01_issue_dialog", full=False)
    d.get_by_role("button", name="Выпустить", exact=True).click()
    shown = page.get_by_role("dialog", name="Токен выпущен")
    expect(shown.get_by_text("Сохраните сейчас: повторно не показывается.")).to_be_visible()
    token = shown.locator("#api-token-value").inner_text().strip()
    assert token.startswith("zk_kt_") and len(token) == 46, token
    shown.get_by_role("button", name="Скопировать").click()
    expect(shown.get_by_role("button", name="Скопировано")).to_be_visible()
    assert page.evaluate("navigator.clipboard.readText()") == token
    shot(page, "r02_token_shown_once", full=False)
    shown.get_by_role("button", name="Я сохранил токен").click()
    assert token not in page.content()
    prefix = token[:14]
    row = b.locator("tbody tr").filter(has_text=NAME)
    expect(row.get_by_text(prefix + "…")).to_be_visible()
    expect(row.get_by_text("не использовался")).to_be_visible()

    # Токен в деле: только «Ядро знаний»
    me = raw("GET", "/admin/me", token)
    assert me.ok and me.json()["auth"] == "api_token" and me.json()["token_prefix"] == prefix, me.text
    assert raw("GET", "/admin/knowledge/overview", token).ok
    for method, path in (("GET", "/admin/members"), ("POST", "/admin/knowledge/inventory"), ("GET", "/admin/api-tokens")):
        r = raw(method, path, token)
        assert r.status_code == 403 and code(r) == "token_scope", (path, r.status_code, r.text)
    pdf = make_pdf(f"token_upload_{RUN}.pdf", pages=4)
    with open(pdf, "rb") as fh:
        up = raw("POST", "/admin/knowledge/sources", token, files={"file": (pdf.name, fh)},
                 data={"title": f"Загрузка по токену {RUN}", "rights_basis": "open_license", "visibility": "public",
                       "language": "en", "domain": "hydraulics"})
    assert up.status_code == 202, (up.status_code, up.text)

    page.reload()
    row = b.locator("tbody tr").filter(has_text=NAME)
    expect(row.get_by_text(re.compile(r"\d\d\.\d\d\.\d{4}, \d\d:\d\d"))).to_be_visible()
    row.scroll_into_view_if_needed()
    shot(page, "r03_tokens_list_used")

    # Лимит 3 действующих: ещё два через API, четвёртый через UI
    for i in (2, 3):
        call("POST", "/admin/api-tokens", {"member_user_id": member["user_id"], "name": f"{NAME} #{i}", "days": 30}, token=ROOT_TOKEN)
    page.reload()
    b.get_by_role("button", name="Выпустить токен").click()
    d = page.get_by_role("dialog")
    d.get_by_label("Запись").select_option(label=f"Агент {RUN} · {TRAINER_EMAIL}")
    d.get_by_label("Название").fill("Четвёртый")
    d.get_by_role("button", name="Выпустить", exact=True).click()
    expect(d.get_by_text("У этой записи уже 3 действующих токена — отзовите один из них")).to_be_visible()
    shot(page, "r04_token_limit", full=False)
    d.get_by_role("button", name="Отмена").click()

    # Отзыв
    b.get_by_role("button", name=f"Отозвать токен {NAME}", exact=True).click()
    d = page.get_by_role("dialog", name="Отозвать токен?")
    expect(d).to_contain_text(prefix + "…")
    shot(page, "r05_revoke_confirm", full=False)
    d.get_by_role("button", name="Отозвать", exact=True).click()
    expect(page.get_by_text(f"Токен «{NAME}» отозван")).to_be_visible()
    row = b.locator("tbody tr").filter(has_text=NAME).filter(has_text=prefix)
    expect(row.get_by_text("отозван", exact=True)).to_be_visible()
    r = raw("GET", "/admin/me", token)
    assert r.status_code == 401 and code(r) == "token_revoked", (r.status_code, r.text)
    row.scroll_into_view_if_needed()
    shot(page, "r06_after_revoke")

    # Журнал
    page.goto(ADMIN + "/audit")
    rows = page.locator("tbody tr")
    up_row = rows.filter(has_text=TRAINER_EMAIL).filter(has_text="Загрузка источника знаний").first
    expect(up_row.get_by_text(f"по токену · {prefix}…")).to_be_visible()
    expect(rows.filter(has_text="Выпуск служебного токена").filter(has_text=prefix).first).to_be_visible()
    rev = rows.filter(has_text="Отзыв служебного токена").filter(has_text=prefix).first
    expect(rev).to_be_visible()
    expect(rev.get_by_text("по токену")).to_have_count(0)
    shot(page, "r07_audit_via_token", full=False)
    assert not errors, errors
    browser.close()

# Убираем оставшиеся токены прогона
for t in call("GET", f"/admin/api-tokens?member_user_id={member['user_id']}&status=active", token=ROOT_TOKEN)["items"]:
    call("POST", f"/admin/api-tokens/{t['id']}/revoke", token=ROOT_TOKEN)
print("OK")
