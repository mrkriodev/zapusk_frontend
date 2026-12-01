"""Фабрика 1а (T46): сайт и админка против настоящего стенда бэкенда (feature/factory-1a, :8092).

Сайт: VITE_API_URL=http://localhost:8092/v1 npx vite build --outDir /tmp/fab_site; npx vite preview --outDir /tmp/fab_site --port 4198
Админка: VITE_API_URL=/api npx vite build -c admin/vite.config.ts --outDir /tmp/fab_admin;
         ADMIN_API_PROXY=http://localhost:8092 npx vite preview -c admin/vite.config.ts --outDir /tmp/fab_admin --port 4197
Данные стенда: /tmp/zk_fab_stand_out/stand.json (токены пользователей и админов, id организаций по статусам).
python3 e2e/factory_real.py [OUT_DIR]
"""
import json
import os
import sys
from pathlib import Path

import requests
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "admin" / "e2e"))
from ideas2_screens_helpers import ARGS, no_clip  # noqa: E402

API = os.environ.get("FACTORY_API", "http://localhost:8092/v1")
SITE = os.environ.get("FACTORY_SITE", "http://localhost:4198")
ADMIN = os.environ.get("FACTORY_ADMIN", "http://localhost:4197")
STAND = json.load(open(os.environ.get("FACTORY_STAND", "/tmp/zk_fab_stand_out/stand.json")))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/factory/real")
OUT.mkdir(parents=True, exist_ok=True)
ORG = {k: v["id"] for k, v in STAND["orgs"].items()}
DESK = {"viewport": {"width": 1440, "height": 950}}
PHONE = {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
ERRORS = []


def get(path, token):
    r = requests.get(API + path, headers={"Authorization": f"Bearer {token}"}, timeout=30)
    r.raise_for_status()
    return r.json()


def shot(page, name, full=True, max_h=5200):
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


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # ---------- Сайт ----------
    ctx, page = site_ctx(browser)
    page.goto(SITE + "/factory")
    expect(page.get_by_role("link", name="Кабинет фабриканта").or_(page.get_by_role("button", name="Кабинет фабриканта")).first).to_be_visible()
    shot(page, "s01_factory_entry", full=False)

    page.goto(SITE + "/factory/join?new=1")
    expect(page.get_by_role("button", name="Сохранить и дальше")).to_be_visible()
    shot(page, "s02_join_company")
    page.goto(SITE + f"/factory/join?org={ORG['draft']}&step=3")
    page.wait_for_load_state("networkidle")
    shot(page, "s03_join_documents")
    page.goto(SITE + f"/factory/join?org={ORG['draft']}&step=5")
    page.wait_for_load_state("networkidle")
    shot(page, "s04_join_rules")
    page.goto(SITE + f"/factory/join?org={ORG['draft']}&step=6")
    page.wait_for_load_state("networkidle")
    shot(page, "s05_join_submit")

    page.goto(SITE + f"/factory/vendor?org={ORG['approved']}")
    expect(page.get_by_text("Организация проверена")).to_be_visible()
    shot(page, "s06_vendor_company")
    page.goto(SITE + f"/factory/vendor?org={ORG['approved']}&tab=members")
    page.wait_for_load_state("networkidle")
    expect(page.get_by_text(STAND["orgs"]["approved"]["pending_invite"]["email"]).first).to_be_visible()
    shot(page, "s07_vendor_members")
    page.goto(SITE + f"/factory/vendor?org={ORG['approved']}&tab=passport")
    page.wait_for_load_state("networkidle")
    shot(page, "s08_vendor_passport")
    edit = page.get_by_role("button", name="Изменить").first
    if edit.count():
        edit.click()
        expect(page.get_by_role("dialog")).to_be_visible()
        shot(page, "s09_passport_editor", full=False)
        page.keyboard.press("Escape")
    page.goto(SITE + f"/factory/vendor?org={ORG['changes']}")
    expect(page.get_by_text("Нужны исправления").first).to_be_visible()
    shot(page, "s10_vendor_changes_requested", full=False)
    ctx.close()

    ctx, page = site_ctx(browser, who="owner3")
    page.goto(SITE + f"/factory/vendor?org={ORG['closing']}")
    expect(page.get_by_text("Выход запрошен").first).to_be_visible()
    shot(page, "s11_vendor_closing", full=False)
    page.goto(SITE + f"/factory/vendor?org={ORG['suspended']}")
    expect(page.get_by_text("Организация отключена").first).to_be_visible()
    shot(page, "s12_vendor_suspended", full=False)
    ctx.close()

    ctx, page = site_ctx(browser, who="invitee")
    page.goto(SITE + STAND["orgs"]["approved"]["pending_invite"]["link"])
    page.wait_for_load_state("networkidle")
    shot(page, "s13_invite", full=False)
    ctx.close()

    ctx, page = site_ctx(browser, theme="dark")
    page.goto(SITE + f"/factory/vendor?org={ORG['approved']}&tab=passport")
    page.wait_for_load_state("networkidle")
    shot(page, "s14_passport_dark")
    page.goto(SITE + f"/factory/join?org={ORG['draft']}&step=1")
    page.wait_for_load_state("networkidle")
    shot(page, "s15_join_dark")
    ctx.close()

    ctx, page = site_ctx(browser, opts=PHONE)
    page.goto(SITE + f"/factory/join?org={ORG['draft']}&step=2")
    page.wait_for_load_state("networkidle")
    shot(page, "s16_join_phone")
    page.goto(SITE + f"/factory/vendor?org={ORG['approved']}")
    page.wait_for_load_state("networkidle")
    shot(page, "s17_vendor_phone")
    page.goto(SITE + f"/factory/vendor?org={ORG['approved']}&tab=passport")
    page.wait_for_load_state("networkidle")
    edit = page.get_by_role("button", name="Изменить").first
    if edit.count():
        edit.click()
        expect(page.get_by_role("dialog")).to_be_visible()
        shot(page, "s18_passport_editor_phone", full=False)
    ctx.close()

    for lang, n in (("en", 19), ("zh", 20)):
        ctx, page = site_ctx(browser, lang=lang)
        page.goto(SITE + f"/factory/vendor?org={ORG['approved']}&tab=passport")
        page.wait_for_load_state("networkidle")
        shot(page, f"s{n}_passport_{lang}")
        ctx.close()
    ctx, page = site_ctx(browser, lang="en")
    page.goto(SITE + f"/factory/join?org={ORG['draft']}&step=6")
    page.wait_for_load_state("networkidle")
    shot(page, "s21_join_submit_en")
    ctx.close()

    # ---------- Админка ----------
    ctx, page = admin_ctx(browser)
    page.goto(ADMIN + "/factory")
    expect(page.get_by_role("heading", name="Фабрика")).to_be_visible()
    expect(page.get_by_text(STAND["orgs"]["submitted"]["short_name"])).to_be_visible()
    shot(page, "a01_queue")
    page.goto(ADMIN + "/factory?tab=orgs")
    expect(page.get_by_text(STAND["orgs"]["closing"]["short_name"])).to_be_visible()
    shot(page, "a02_orgs")
    page.goto(ADMIN + f"/factory/{ORG['submitted']}")
    expect(page.get_by_text("Проверки").first).to_be_visible()
    shot(page, "a03_card_manager")
    # Проверка строки паспорта менеджером Фабрики
    vb = page.get_by_role("button", name="Отметить проверенной").first
    if vb.count():
        vb.click()
        page.get_by_placeholder("Что сверили", exact=False).fill("Сверили паспорт EOS M290 и сертификаты на порошок Ti-6Al-4V")
        page.get_by_role("button", name="Подтвердить").click()
        expect(page.get_by_text("Проверена", exact=False).first).to_be_visible()
    # Решение «На исправления» — только открываем окно
    page.get_by_role("button", name="На исправления").click()
    d = page.get_by_role("dialog")
    expect(d).to_be_visible()
    sel = d.get_by_role("combobox").first
    sel.select_option(index=1)
    d.get_by_placeholder("Что именно исправить").fill("Загрузите выписку ЕГРЮЛ не старше 30 дней.")
    shot(page, "a04_decision_changes", full=False)
    d.get_by_role("button", name="Отмена").click()
    ctx.close()

    ctx, page = admin_ctx(browser, who="export_control")
    page.goto(ADMIN + f"/factory/{ORG['overdue']}")
    expect(page.get_by_text("Проверки").first).to_be_visible()
    row = page.locator("li").filter(has=page.get_by_text("Санкционные списки", exact=True)).first
    row.get_by_role("button", name="Отметить").or_(row.get_by_role("button", name="Изменить")).first.click()
    d = page.get_by_role("dialog")
    d.get_by_text("С замечанием").click()
    d.get_by_placeholder("https://egrul.nalog.ru/…").fill("https://fedsfm.ru/documents/terrorists-catalog-portal-act")
    d.get_by_placeholder("Что найдено и чем это грозит").fill("Совпадение по фамилии учредителя, не тот человек: другая дата рождения.")
    shot(page, "a05_check_modal", full=False)
    d.get_by_role("button", name="Сохранить отметку").click()
    expect(page.get_by_text("сохранена", exact=False)).to_be_visible()
    shot(page, "a06_card_export_control")
    ctx.close()

    ctx, page = admin_ctx(browser, who="superadmin", theme="dark")
    page.goto(ADMIN + f"/factory/{ORG['closing']}")
    expect(page.get_by_text("Выход запрошен").first).to_be_visible()
    shot(page, "a07_card_closing_dark")
    page.goto(ADMIN + "/factory")
    expect(page.get_by_role("heading", name="Фабрика")).to_be_visible()
    shot(page, "a08_queue_dark")
    ctx.close()

    ctx, page = admin_ctx(browser, opts=PHONE)
    page.goto(ADMIN + "/factory")
    expect(page.get_by_role("heading", name="Фабрика")).to_be_visible()
    shot(page, "a09_queue_phone")
    page.goto(ADMIN + f"/factory/{ORG['submitted']}")
    expect(page.get_by_text("Проверки").first).to_be_visible()
    shot(page, "a10_card_phone")
    ctx.close()

    ctx, page = admin_ctx(browser, who="finance")
    page.goto(ADMIN + f"/factory/{ORG['approved']}")
    expect(page.get_by_text("Реквизиты").first).to_be_visible()
    shot(page, "a11_card_finance_readonly")
    ctx.close()
    browser.close()

assert not ERRORS, ERRORS
print("OK")
