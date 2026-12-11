"""P2 «Проект» против настоящего API P1 (zapusk#201), без моков. В CI не входит: нужен поднятый бэкенд и чистая БД.

Запуск (бэкенд P1 на :8099, фронт собран с VITE_PROJECTS_ENABLED=1 VITE_API_URL=http://localhost:8099/v1):
    P1_API=http://localhost:8099/v1 SITE_E2E_URL_PROJECTS=http://localhost:4178 python3 e2e/site_projects_live.py [OUT]
У бэкенда ROCKET_CORS_ORIGINS должен включать адрес фронта. LLM не вызывается: диалоги создаются пустыми.

Сценарий: три пользователя (владелец A, инженер B по @id, C по почте).
1. A: мастер создаёт проект → карточка, роль «Владелец».
2. A: объект со вкладки (свой диалог); приглашение B по @id (сразу участник), C по почте (ссылка показывается один раз).
3. A: смена роли B: architect → engineer.
4. C: открывает ссылку /invite/project/{token}, принимает → карточка, роль «Наблюдатель».
5. B (engineer): объект A только на чтение, журнала нет, свой объект добавляет и сам убирает.
6. A: журнал с реальными details — @id находятся и там, где бэкенд пишет только target_id.
7. A: убирает C, передаёт владение B, журнал; B удаляет проект.
8. Без прав: C (viewer) не видит приглашения и меню действий; запрос журнала от C — 403 project_forbidden.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

API = os.environ.get("P1_API", "http://localhost:8099/v1").rstrip("/")
BASE = os.environ.get("SITE_E2E_URL_PROJECTS", "http://localhost:4178").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/projects_live")
OUT.mkdir(parents=True, exist_ok=True)
RUN = str(int(time.time()))[-6:]
PASSWORD = "Passw0rd-p2-live"


def call(method, path, token=None, body=None, ok=(200, 201, 204)):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None)
    req.add_header("content-type", "application/json")
    if token:
        req.add_header("authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req) as r:
            status, raw = r.status, r.read()
    except urllib.error.HTTPError as e:
        status, raw = e.code, e.read()
    data = json.loads(raw) if raw else None
    if ok and status not in ok:
        raise AssertionError(f"{method} {path} → {status} {data}")
    return status, data


def register(local):
    email = f"{local}.{RUN}@rocketlab.test"
    _, reg = call("POST", "/auth/register", body={"email": email, "password": PASSWORD})
    _, me = call("GET", "/users/me", reg["token"])
    assert me.get("handle"), me
    return {"email": email, "token": reg["token"], "user": me, "handle": me["handle"]}


def new_page(browser, who, width=1440):
    ctx = browser.new_context(viewport={"width": width, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block",
                              device_scale_factor=2 if width < 500 else 1)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','light');"
                        "localStorage.setItem('zapusk.authToken',%s);localStorage.setItem('zapusk.authUser',JSON.stringify(%s));"
                        % (json.dumps(who["token"]), json.dumps(who["user"], ensure_ascii=False)))
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return page, errors


def shot(page, name):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
    print("saved", OUT / f"{name}.png")


def main():
    a, b, c = register("a.smirnov"), register("k.petrova"), register("o.ivanova")
    _, conv_a = call("POST", "/conversations", a["token"], {"title": f"Камера сгорания {RUN}"})
    _, conv_b = call("POST", "/conversations", b["token"], {"title": f"Форсуночная головка {RUN}"})
    title = f"Двигатель РД-{RUN}"

    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. A: мастер
        page, errors = new_page(browser, a)
        page.goto(BASE + "/projects/new")
        page.get_by_label("Название").fill(title)
        page.get_by_label("Описание").fill("Живой прогон P2 против API P1.")
        page.get_by_role("button", name="Далее").click()
        page.get_by_label("Начало").fill("2026-12-01")
        page.get_by_label("Окончание").fill("2027-03-31")
        page.get_by_test_id("wizard-submit").click()
        expect(page.get_by_test_id("project-header")).to_contain_text(title, timeout=15000)
        expect(page.get_by_test_id("project-header").locator("[data-role-badge=owner]")).to_be_visible()
        pid = re.search(r"/projects/([0-9a-f-]{36})", page.url).group(1)

        # 2. объект и приглашения
        page.locator("[data-action=add-object]").click()
        page.get_by_test_id("pick-object").locator(f"[data-pick='{conv_a['id']}']").click()
        expect(page.locator(f"[data-testid=project-object][data-object='{conv_a['id']}']")).to_be_visible()
        page.locator("[data-tab=members]").click()
        form = page.get_by_test_id("invite-form")
        who = form.get_by_label("@id или почта")
        who.fill("@nobody_" + RUN)
        form.get_by_role("button", name="Пригласить").click()
        expect(page.get_by_role("alert").first).to_have_text("Пользователь с таким @id не найден.")
        who.fill("@" + b["handle"])
        form.get_by_label("Роль").select_option("architect")
        form.get_by_role("button", name="Пригласить").click()
        expect(page.get_by_test_id("invite-added")).to_contain_text(f"@{b['handle']} добавлен в проект как архитектор")
        who.fill(c["email"])
        form.get_by_label("Роль").select_option("viewer")
        form.get_by_role("button", name="Создать ссылку").click()
        link = page.get_by_test_id("invite-link").get_by_label("Ссылка-приглашение")
        expect(link).to_have_value(re.compile(r"/invite/project/[A-Za-z0-9_-]{20,}$"))
        invite_path = re.sub(r"^https?://[^/]+", "", link.input_value())
        expect(page.get_by_test_id("project-invite")).to_have_count(1)
        # владелец первым, без отдельной строки в БД (v2)
        expect(page.get_by_test_id("project-member").first).to_have_attribute("data-handle", a["handle"])

        # 3. смена роли B
        row_b = page.locator(f"[data-testid=project-member][data-handle={b['handle']}]")
        row_b.locator("select").select_option("engineer")
        expect(row_b).to_have_attribute("data-role", "engineer")
        shot(page, "live-members-owner")
        assert not errors, errors
        page.context.close()
        print("OK 1–3: мастер, объект, @id, почта, роль")

        # 4. C принимает приглашение
        page, errors = new_page(browser, c)
        page.goto(BASE + invite_path)
        card = page.get_by_test_id("project-invite-page")
        expect(card).to_contain_text(title, timeout=15000)
        card.get_by_role("button", name="Принять приглашение").click()
        expect(page).to_have_url(re.compile(rf"/projects/{pid}$"))
        expect(page.get_by_test_id("project-header").locator("[data-role-badge=viewer]")).to_be_visible()
        # 8. viewer: без журнала, без формы приглашения, объект только на чтение
        expect(page.locator("[data-tab=journal]")).to_have_count(0)
        expect(page.locator(f"[data-testid=project-object][data-object='{conv_a['id']}'] [data-readonly]")).to_be_visible()
        page.locator("[data-tab=members]").click()
        expect(page.get_by_test_id("invite-form")).to_have_count(0)
        expect(page.get_by_test_id("members-readonly")).to_be_visible()
        status, err = call("GET", f"/projects/{pid}/audit", c["token"], ok=None)
        assert status == 403 and err["detail"]["code"] == "project_forbidden", (status, err)
        shot(page, "live-viewer")
        assert not errors, errors
        page.context.close()
        print("OK 4, 8: приглашение по ссылке, права наблюдателя")

        # 5. B (engineer)
        page, errors = new_page(browser, b)
        page.goto(BASE + f"/projects/{pid}")
        expect(page.get_by_test_id("project-header").locator("[data-role-badge=engineer]")).to_be_visible(timeout=15000)
        expect(page.locator("[data-tab=journal]")).to_have_count(0)
        obj_a = page.locator(f"[data-testid=project-object][data-object='{conv_a['id']}']")
        expect(obj_a.locator("[data-readonly]")).to_be_visible()
        expect(obj_a.locator("[data-action=remove-object]")).to_have_count(0)
        page.locator("[data-action=add-object]").click()
        page.get_by_test_id("pick-object").locator(f"[data-pick='{conv_b['id']}']").click()
        obj_b = page.locator(f"[data-testid=project-object][data-object='{conv_b['id']}']")
        expect(obj_b).to_be_visible()
        obj_b.locator("[data-action=remove-object]").click()
        obj_b.get_by_test_id("remove-object-confirm").get_by_role("button", name="Убрать", exact=True).click()
        expect(obj_b).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 5: инженер — чужое на чтение, своё добавил и убрал")

        # 6–7. A: журнал, удаление участника, передача владения
        page, errors = new_page(browser, a)
        page.goto(BASE + f"/projects/{pid}?tab=members")
        expect(page.get_by_test_id("project-member")).to_have_count(3, timeout=15000)
        row_c = page.locator(f"[data-testid=project-member][data-handle={c['handle']}]")
        row_c.locator("[data-action=remove-member]").click()
        row_c.get_by_test_id("member-confirm").get_by_role("button", name="Убрать", exact=True).click()
        expect(row_c).to_have_count(0)
        row_b = page.locator(f"[data-testid=project-member][data-handle={b['handle']}]")
        row_b.locator("[data-action=transfer]").click()
        row_b.get_by_test_id("member-confirm").get_by_role("button", name="Передать").click()
        expect(row_b).to_have_attribute("data-role", "owner")
        expect(page.get_by_test_id("project-header").locator("[data-role-badge=architect]")).to_be_visible()
        page.locator("[data-tab=journal]").click()
        j = page.get_by_test_id("project-journal")
        expect(j).to_contain_text(f"передал(а) владение @{b['handle']}")
        expect(j).to_contain_text(f"убрал(а) @{c['handle']} (наблюдатель) из проекта")
        expect(j).to_contain_text(f"@{c['handle']} вступил(а) в проект по приглашению как наблюдатель")
        expect(j).to_contain_text(f"сменил(а) роль @{b['handle']}: архитектор → инженер")
        expect(j).to_contain_text(f"добавил(а) @{b['handle']} как архитектор")
        expect(j).to_contain_text(f"отозвал(а) свой объект «Форсуночная головка {RUN}»")  # f33efe3: details.by=author
        expect(j).to_contain_text(f"добавил(а) объект «Камера сгорания {RUN}»")
        expect(j).to_contain_text("создал(а) проект")
        text = j.inner_text()
        assert "участника" not in text and "Без названия" not in text and "project." not in text and "member." not in text, text
        shot(page, "live-journal")
        assert not errors, errors
        page.context.close()
        print("OK 6–7: журнал с реальными details, удаление, передача")

        # 7а (f33efe3). B — новый владелец — убирает A; A отзывает свой объект из профиля без членства
        page, errors = new_page(browser, b)
        page.goto(BASE + f"/projects/{pid}?tab=members")
        row_a = page.locator(f"[data-testid=project-member][data-handle={a['handle']}]")
        row_a.locator("[data-action=remove-member]").click(timeout=15000)
        row_a.get_by_test_id("member-confirm").get_by_role("button", name="Убрать", exact=True).click()
        expect(row_a).to_have_count(0)
        assert not errors, errors
        page.context.close()
        page, errors = new_page(browser, a)
        page.goto(BASE + "/profile")
        mine = page.locator(f"[data-testid=my-project-object][data-object='{conv_a['id']}'][data-project='{pid}']")
        expect(mine).to_have_attribute("data-member", "0", timeout=15000)
        expect(mine).to_contain_text("Вы больше не участник")
        expect(mine.get_by_role("link")).to_have_count(0)
        mine.locator("[data-action=withdraw]").click()
        mine.get_by_test_id("withdraw-confirm").get_by_role("button", name="Убрать", exact=True).click()
        expect(mine).to_have_count(0)
        _, left = call("GET", "/users/me/project-objects", a["token"])
        assert not [i for i in left["items"] if i["project"]["id"] == pid], left
        assert not errors, errors
        page.context.close()
        print("OK 7а: «Мои объекты в проектах» — отзыв объекта вне проекта")

        # 7б. B: журнал видит отзыв; архив — 409 project_archived; удаление проекта
        page, errors = new_page(browser, b)
        page.goto(BASE + f"/projects/{pid}?tab=journal")
        j = page.get_by_test_id("project-journal")
        expect(j).to_contain_text(f"отозвал(а) свой объект «Камера сгорания {RUN}» (уже не участник)", timeout=15000)
        call("PATCH", f"/projects/{pid}", b["token"], {"status": "archived"})
        status, err = call("POST", f"/projects/{pid}/members", b["token"], {"handle": c["handle"], "role": "viewer"}, ok=None)
        assert status == 409 and err["detail"]["code"] == "project_archived", (status, err)
        page.goto(BASE + f"/projects/{pid}?tab=members")
        expect(page.get_by_test_id("project-archived-note")).to_be_visible(timeout=15000)
        expect(page.get_by_test_id("invite-form")).to_have_count(0)
        page.goto(BASE + f"/projects/{pid}")
        header = page.get_by_test_id("project-header")
        header.locator("[data-action=delete-project]").click(timeout=15000)
        header.get_by_test_id("delete-project-confirm").get_by_role("button", name="Удалить", exact=True).click()
        expect(page).to_have_url(re.compile(r"/projects$"))
        status, _ = call("GET", f"/projects/{pid}", b["token"], ok=None)
        assert status == 404, status
        assert not errors, errors
        page.context.close()
        print("OK 7б: удаление проекта")
        browser.close()
    print("OK site_projects_live")


if __name__ == "__main__":
    main()
