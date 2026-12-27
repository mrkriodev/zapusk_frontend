"""Агент фабриканта 1г-1 (T47): кабинет и админка против настоящего стенда бэкенда (scripts/factory_stand.sh, :8092).

Сайт:    VITE_FACTORY_AGENT_ENABLED=1 VITE_API_URL=http://localhost:8092/v1 npx vite build --outDir /tmp/fa/site
         npx vite preview --outDir /tmp/fa/site --port 4198
Админка: VITE_FACTORY_AGENT_ENABLED=1 VITE_API_URL=/api npx vite build -c admin/vite.config.ts --outDir /tmp/fa/admin
         ADMIN_API_PROXY=http://localhost:8092 npx vite preview -c admin/vite.config.ts --outDir /tmp/fa/admin --port 4197
Данные стенда: $FACTORY_STAND (по умолчанию /tmp/zk_fab_stand_out/stand.json).
python3 e2e/factory_agent_real.py [OUT_DIR]
"""
import json
import os
import sys
import time
from pathlib import Path

import requests
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "admin" / "e2e"))
from ideas2_screens_helpers import ARGS  # noqa: E402

API = os.environ.get("FACTORY_API", "http://localhost:8092/v1")
SITE = os.environ.get("FACTORY_SITE", "http://localhost:4198")
ADMIN = os.environ.get("FACTORY_ADMIN", "http://localhost:4197")
STAND = json.load(open(os.environ.get("FACTORY_STAND", "/tmp/zk_fab_stand_out/stand.json")))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/factory-agent/real")
OUT.mkdir(parents=True, exist_ok=True)
ORG = STAND["orgs"]["approved"]["id"]
ORG_NAME = STAND["orgs"]["approved"]["short_name"]
DESK = {"viewport": {"width": 1440, "height": 950}}
PHONE = {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
ERRORS = []


def get(path, token):
    r = requests.get(API + path, headers={"Authorization": f"Bearer {token}"}, timeout=30)
    r.raise_for_status()
    return r.json()


def wait_jobs(timeout=120):
    """Ждём, пока обработчик стенда разберёт засеянные источники."""
    tok = STAND["users"]["owner"]["token"]
    end = time.time() + timeout
    while time.time() < end:
        items = get(f"/factory/orgs/{ORG}/agent/sources", tok)["items"]
        busy = [s for s in items if s["status"] in ("queued", "processing")]
        if not busy:
            print("sources:", ", ".join(f"{s['title']}={s['status']}" for s in items))
            return
        time.sleep(2)
    print("WARN: источники ещё в обработке:", [s["title"] for s in busy])


def no_clip(page):
    """Как в ideas2_screens_helpers, но без боковой панели оболочки: длинное имя там сокращается намеренно."""
    bad = page.evaluate("""() => [...document.querySelectorAll('p,span,h1,h2,h3,a,button,label,li,td,dd,dt')].filter(e => {
      const s=getComputedStyle(e);
      if(!e.offsetParent || !e.textContent.trim() || e.closest('.sr-only,[aria-hidden=true],aside'))return false;
      return (s.overflow==='hidden'||s.overflowX==='hidden'||s.textOverflow==='ellipsis') && e.clientWidth>0 && (e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+2);
    }).map(e=>e.textContent.trim().slice(0,100))""")
    assert not bad, f"Обрезан текст: {bad}"


def shot(page, name, full=True, max_h=6000):
    page.mouse.move(2, 2)
    page.wait_for_timeout(600)
    size = page.viewport_size
    if full:
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 32, size["height"]), max_h)})
        page.wait_for_timeout(500)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def site_ctx(browser, who="owner", theme="light", lang="ru", opts=DESK):
    u = STAND["users"][who]
    me = get("/users/me", u["token"])
    ctx = browser.new_context(locale="ru-RU", timezone_id="Europe/Moscow", **opts)
    ctx.add_init_script(
        "localStorage.setItem('zapusk.theme',%s);localStorage.setItem('zapusk.lang',%s);"
        "localStorage.setItem('zapusk.authToken',%s);localStorage.setItem('zapusk.authUser',JSON.stringify(%s));"
        % (json.dumps(theme), json.dumps(lang), json.dumps(u["token"]), json.dumps(me, ensure_ascii=False))
    )
    page = ctx.new_page()
    page.on("pageerror", lambda e: ERRORS.append(f"site {who}: {e}"))
    page.on("response", lambda r: r.status >= 400 and "/v1/" in r.url and print("HTTP", r.status, r.request.method, r.url.split("/v1", 1)[1][:120]))
    page.on("requestfailed", lambda r: "/v1/" in r.url and print("FAILED", r.method, r.url.split("/v1", 1)[1][:120], r.failure))
    return ctx, page


def admin_ctx(browser, who="factory_manager", theme="light", opts=DESK):
    a = STAND["admins"][who]
    me = get("/admin/me", a["token"])
    ctx = browser.new_context(locale="ru-RU", timezone_id="Europe/Moscow", **opts)
    ctx.add_init_script(
        "localStorage.setItem('zapusk.theme',%s);sessionStorage.setItem('zapusk.admin.token',%s);sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
        % (json.dumps(theme), json.dumps(a["token"]), json.dumps(me, ensure_ascii=False))
    )
    page = ctx.new_page()
    page.on("pageerror", lambda e: ERRORS.append(f"admin {who}: {e}"))
    return ctx, page


def agent_url(sec=None, **extra):
    q = f"?org={ORG}" + (f"&sec={sec}" if sec else "") + "".join(f"&{k}={v}" for k, v in extra.items())
    return SITE + "/factory/vendor/agent" + q


def open_sec(page, sec=None, **extra):
    page.goto(agent_url(sec, **extra))
    page.wait_for_load_state("networkidle")


def accept_legal():
    """Стенд засевает пользователей без согласий — принимаем текущие редакции, чтобы не мешало окно документов."""
    for u in STAND["users"].values():
        cur = get("/users/me/legal", u["token"])
        if not cur.get("reaccept", True) and not cur.get("needs_reaccept", True):
            continue
        r = requests.post(API + "/users/me/legal-acceptance", headers={"Authorization": f"Bearer {u['token']}"},
                          json={"terms_version": "2", "pdn_consent_version": "2", "lang": "ru"}, timeout=30)
        if r.status_code >= 400:
            print("WARN legal", u["email"], r.status_code, r.text[:200])


accept_legal()
wait_jobs()

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # ---------- Владелец ----------
    ctx, page = site_ctx(browser)
    open_sec(page)
    expect(page.get_by_text("Полнота паспорта").first).to_be_visible()
    shot(page, "r01_overview")
    open_sec(page, "sources")
    expect(page.get_by_text("Машины цеха SLM").first).to_be_visible()
    expect(page.get_by_text("О производстве").first).to_be_visible()
    shot(page, "r02_sources")
    open_sec(page, "facts", filter="pending")
    expect(page.get_by_text("Требует подтверждения").first).to_be_visible()
    shot(page, "r03_facts_pending")
    page.get_by_role("button", name="Подтвердить").first.click()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(800)
    shot(page, "r04_facts_after_confirm")
    open_sec(page, "facts")
    shot(page, "r05_facts_active")
    open_sec(page, "settings")
    expect(page.get_by_text("Режим работы")).to_be_visible()
    shot(page, "r06_settings")
    ctx.close()

    # ---------- Роли ----------
    for who in ("technologist", "manager"):
        ctx, page = site_ctx(browser, who)
        open_sec(page, "sources")
        shot(page, f"r10_{who}_sources")
        open_sec(page, "facts", filter="pending")
        shot(page, f"r11_{who}_facts")
        ctx.close()

    # ---------- Тема, телефон, языки ----------
    ctx, page = site_ctx(browser, "owner", "dark")
    open_sec(page, "sources")
    shot(page, "r20_dark_sources")
    ctx.close()
    ctx, page = site_ctx(browser, "owner", "dark", "ru", PHONE)
    open_sec(page)
    shot(page, "r30_phone_dark_overview")
    open_sec(page, "facts")
    shot(page, "r31_phone_dark_facts")
    ctx.close()
    for lang in ("en", "zh"):
        ctx, page = site_ctx(browser, "owner", "light", lang)
        open_sec(page)
        shot(page, f"r40_{lang}_overview")
        open_sec(page, "sources")
        shot(page, f"r41_{lang}_sources")
        ctx.close()

    # ---------- Админка ----------
    ctx, page = admin_ctx(browser)
    page.goto(ADMIN + "/factory/agents")
    expect(page.get_by_text(ORG_NAME).first).to_be_visible()
    shot(page, "a01_agents_list")
    page.goto(ADMIN + f"/factory/agents/{ORG}")
    expect(page.get_by_role("heading", name="Задания обработчика")).to_be_visible()
    shot(page, "a02_agent_card")
    ctx.close()
    ctx, page = admin_ctx(browser, theme="dark", opts=PHONE)
    page.goto(ADMIN + f"/factory/agents/{ORG}")
    expect(page.get_by_role("heading", name="Задания обработчика")).to_be_visible()
    shot(page, "a03_card_phone_dark")
    ctx.close()
    ctx, page = admin_ctx(browser, who="technologist")
    page.goto(ADMIN + "/factory/agents")
    expect(page.get_by_text(ORG_NAME).first).to_be_visible()
    shot(page, "a04_technologist_list")
    ctx.close()


    # ---------- Остановка, журнал, удаление данных (последним: стирает данные агента на стенде) ----------
    PWD = os.environ.get("FACTORY_STAND_PASSWORD", "secret-123")

    # роль без права: технолог — нет журнала, нет кнопок остановки и удаления, сервер отвечает 403
    ctx, page = site_ctx(browser, "technologist")
    open_sec(page, "settings")
    expect(page.get_by_text("Удалить данные агента может только владелец организации.")).to_be_visible()
    expect(page.get_by_role("button", name="Удалить данные агента")).to_have_count(0)
    expect(page.get_by_role("button", name="Остановить")).to_have_count(0)
    expect(page.get_by_role("tab", name="Журнал")).to_have_count(0)
    shot(page, "r50_technologist_settings")
    ctx.close()
    for who in ("technologist", "manager"):
        r = requests.post(API + f"/factory/orgs/{ORG}/agent/purge", headers={"Authorization": f"Bearer {STAND['users'][who]['token']}"},
                          json={"confirm": "УДАЛИТЬ", "password": PWD}, timeout=30)
        assert r.status_code == 403, (who, r.status_code, r.text[:200])
        print(f"purge as {who}: {r.status_code} {r.json().get('detail', {}).get('code') if isinstance(r.json().get('detail'), dict) else r.text[:80]}")

    # менеджер: журнал и остановка есть, удаления нет
    ctx, page = site_ctx(browser, "manager")
    open_sec(page, "settings")
    expect(page.get_by_text("Удалить данные агента может только владелец организации.")).to_be_visible()
    expect(page.get_by_role("button", name="Удалить данные агента")).to_have_count(0)
    expect(page.get_by_role("tab", name="Журнал")).to_be_visible()
    shot(page, "r51_manager_settings")
    ctx.close()

    # владелец: журнал до удаления
    ctx, page = site_ctx(browser)
    open_sec(page, "journal")
    expect(page.get_by_text("Журнал действий")).to_be_visible()
    expect(page.get_by_text("Факт подтверждён").first).to_be_visible()
    shot(page, "r52_journal")
    # остановка автоответа (агент включён засевом стенда)
    open_sec(page, "settings")
    stop_btn = page.get_by_role("button", name="Остановить", exact=True)
    if stop_btn.is_enabled():
        stop_btn.click()
        page.get_by_role("dialog").get_by_role("button", name="Остановить", exact=True).click()
        expect(page.get_by_text("Автоответ остановлен. Агент работает в режиме «Подсказка менеджеру».")).to_be_visible()
    else:
        # автоответ пока недоступен (auto_available=false) — в режиме подсказки останавливать нечего
        expect(page.get_by_text("Автоответ не включён — агент работает в режиме подсказки.")).to_be_visible()
    # окно удаления: неверное слово, неверный пароль
    page.get_by_role("button", name="Удалить данные агента").click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_text("Что останется")).to_be_visible()
    go = dlg.get_by_role("button", name="Удалить навсегда")
    dlg.get_by_label("Чтобы подтвердить, введите слово УДАЛИТЬ").fill("удалить")
    dlg.get_by_label("Пароль от аккаунта").fill("wrong-password")
    expect(go).to_be_disabled()
    expect(dlg.get_by_text("Введите УДАЛИТЬ заглавными буквами")).to_be_visible()
    dlg.get_by_label("Чтобы подтвердить, введите слово УДАЛИТЬ").fill("УДАЛИТЬ")
    expect(go).to_be_enabled()
    shot(page, "r53_purge_dialog", full=False)
    go.click()
    expect(dlg.get_by_text("Пароль не подошёл.")).to_be_visible()
    assert get(f"/factory/orgs/{ORG}/agent", STAND["users"]["owner"]["token"])["status"] not in ("purging", "purged")
    shot(page, "r54_purge_wrong_password", full=False)
    dlg.get_by_role("button", name="Отмена").click()
    ctx.close()

    # то же окно — телефон, тёмная тема
    ctx, page = site_ctx(browser, "owner", "dark", "ru", PHONE)
    open_sec(page, "settings")
    page.get_by_role("button", name="Удалить данные агента").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Чтобы подтвердить, введите слово УДАЛИТЬ").fill("УДАЛИТЬ")
    shot(page, "r55_purge_dialog_phone_dark", full=False)
    pwd = dlg.get_by_label("Пароль от аккаунта")
    pwd.fill("wrong-password")
    pwd.blur()
    pwd.scroll_into_view_if_needed()
    expect(dlg.get_by_role("button", name="Удалить навсегда")).to_be_enabled()
    shot(page, "r55b_purge_dialog_phone_dark_end", full=False)
    ctx.close()

    # успешное удаление
    ctx, page = site_ctx(browser)
    open_sec(page, "settings")
    page.get_by_role("button", name="Удалить данные агента").click()
    dlg = page.get_by_role("dialog")
    dlg.get_by_label("Чтобы подтвердить, введите слово УДАЛИТЬ").fill("УДАЛИТЬ")
    dlg.get_by_label("Пароль от аккаунта").fill(PWD)
    dlg.get_by_role("button", name="Удалить навсегда").click()
    expect(page.get_by_text("Удаляем данные агента").first).to_be_visible()
    shot(page, "r56_purging")
    tok = STAND["users"]["owner"]["token"]
    end = time.time() + 120
    while time.time() < end and get(f"/factory/orgs/{ORG}/agent", tok)["status"] != "purged":
        time.sleep(2)
    a = get(f"/factory/orgs/{ORG}/agent", tok)
    assert a["status"] == "purged", a["status"]
    srcs = get(f"/factory/orgs/{ORG}/agent/sources", tok)["items"]
    assert not srcs, [x["title"] for x in srcs]
    print("purged; counts:", a["counts"])
    open_sec(page, "settings")
    expect(page.get_by_text("Данные агента удалены", exact=False).first).to_be_visible()
    shot(page, "r57_purged_settings")
    open_sec(page, "journal")
    expect(page.get_by_text("Данные удалены").first).to_be_visible()
    expect(page.get_by_text("Запрошено удаление данных").first).to_be_visible()
    shot(page, "r58_journal_after_purge")
    ctx.close()

    browser.close()

print("errors:", ERRORS or "нет")
