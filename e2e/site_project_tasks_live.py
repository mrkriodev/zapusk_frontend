"""P4 «Задачи и этапы» против настоящего API (zapusk#204, 62aba9a), без моков. В CI не входит: нужен поднятый бэкенд и чистая БД.

Запуск (бэкенд на :8099 с PROJECT_TASKS_REMINDER_S=5, фронт собран с VITE_PROJECTS_ENABLED=1 VITE_API_URL=http://localhost:8099/v1):
    P1_API=http://localhost:8099/v1 SITE_E2E_URL_PROJECTS=http://localhost:4178 python3 e2e/site_project_tasks_live.py [OUT]
LLM не вызывается: диалоги создаются пустыми.

Сценарий: владелец A, инженер B, наблюдатель C (все по @id).
1. A: этап через интерфейс; задача B со сроком (пояс пользователя → UTC на сервере), этапом и объектом.
2. B: уведомление collab.task.assigned в Колокольчике → карточка; в работу → на проверку; done недоступен; своя задача; «Взять себе».
3. A: collab.task.review; принимает (done) → прогресс этапа, сводка в шапке; фильтры assignee=@B, просроченные.
4. Просроченная задача: бэкенд присылает collab.task.overdue (цикл напоминаний), фильтр «Просроченные».
5. C (viewer): только просмотр; PATCH от C — 403 project_forbidden.
6. A убирает B из проекта → задачи B без ответственного; журнал task.* и milestone.* с реальными details.
"""
from __future__ import annotations

import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_projects_live import BASE, call, new_page, register  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/project_tasks_live")
OUT.mkdir(parents=True, exist_ok=True)


def shot(page, name):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
    print("saved", OUT / f"{name}.png")


def notifications(who, kind, task_id, tries=60):
    for _ in range(tries):
        _, data = call("GET", "/notifications?lang=ru", who["token"])
        found = [n for n in data["items"] if n["kind"] == kind and task_id in (n.get("link") or "")]
        if found:
            return found[0]
        time.sleep(1)
    raise AssertionError(f"нет уведомления {kind} для {task_id}: {[n['kind'] for n in data['items']]}")


def main():
    a, b, c = register("a.smirnov"), register("k.petrova"), register("o.ivanova")
    _, conv = call("POST", "/conversations", a["token"], {"title": "Камера сгорания P4"})
    _, project = call("POST", "/projects", a["token"], {"title": "Двигатель РД-1, задачи", "starts_on": "2026-12-01", "ends_on": "2027-03-31"})
    pid = project["id"]
    call("POST", f"/projects/{pid}/members", a["token"], {"handle": b["handle"], "role": "engineer"})
    call("POST", f"/projects/{pid}/members", a["token"], {"handle": c["handle"], "role": "viewer"})
    call("POST", f"/projects/{pid}/objects", a["token"], {"object_id": conv["id"]})

    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. A: этап и задача через интерфейс
        page, errors = new_page(browser, a)
        page.goto(BASE + f"/projects/{pid}?tab=tasks")
        expect(page.get_by_test_id("project-tasks")).to_be_visible(timeout=15000)
        expect(page.get_by_test_id("milestones")).to_contain_text("Этапов пока нет")
        page.locator("[data-action=add-milestone]").click()
        page.get_by_test_id("milestone-form").get_by_label("Название этапа").fill("Рабочая документация")
        page.get_by_test_id("milestone-form").get_by_label("Срок этапа").fill("2027-01-31")
        page.get_by_test_id("milestone-form").get_by_role("button", name="Создать этап").click()
        expect(page.get_by_test_id("milestone")).to_have_count(1)
        expect(page.get_by_test_id("tasks-empty")).to_be_visible()
        page.locator("[data-action=add-task]").click()
        form = page.get_by_test_id("task-form")
        form.get_by_label("Название").fill("Чертёж камеры сгорания")
        form.get_by_label("Ответственный").select_option(b["handle"])
        form.get_by_label("Срок выполнения").fill("2027-01-20T10:00")
        form.get_by_label("Этап").select_option(label="Рабочая документация")
        form.locator(f"[data-pick-object='{conv['id']}']").check()
        form.get_by_role("button", name="Создать задачу").click()
        card = page.get_by_test_id("task-card")
        expect(card.get_by_role("heading")).to_contain_text("#1 Чертёж камеры сгорания", timeout=15000)
        tid = page.url.rstrip("/").split("/")[-1]
        _, task = call("GET", f"/projects/{pid}/tasks/{tid}", a["token"])
        assert task["due_at"].startswith("2027-01-20T07:00:00"), task["due_at"]  # 10:00 МСК = 07:00 UTC
        assert task["assignee"]["user"]["handle"] == b["handle"] and task["milestone"]["title"] == "Рабочая документация", task
        assert [o["object_id"] for o in task["objects"]] == [conv["id"]], task["objects"]
        expect(card.get_by_label("Срок выполнения")).to_have_value("2027-01-20T10:00")
        page.keyboard.press("Escape")
        _, free = call("POST", f"/projects/{pid}/tasks", a["token"], {"title": "Подобрать датчики давления"})
        assert not errors, errors
        page.context.close()
        print("OK 1: этап и задача через интерфейс; срок 10:00 МСК → 07:00 UTC на сервере")

        # 2. B: уведомление, статусы, своя задача, взять себе
        n = notifications(b, "collab.task.assigned", tid)
        assert n["category"] == "collab" and n["link"] == f"/projects/{pid}/tasks/{tid}", n
        page, errors = new_page(browser, b)
        page.goto(BASE + "/projects")
        page.wait_for_load_state("networkidle")
        page.get_by_test_id("notif-bell").click()
        item = page.get_by_test_id("notif-panel").get_by_test_id("notif-item").filter(has_text="Вам назначена задача")
        expect(item).to_have_attribute("data-category", "collab")
        item.click()
        card = page.get_by_test_id("task-card")
        expect(card.get_by_role("heading")).to_contain_text("Чертёж камеры сгорания", timeout=15000)
        expect(card.get_by_test_id("task-status").locator("[data-set-status=done]")).to_be_disabled()
        expect(card.get_by_label("Срок выполнения")).to_have_count(0)
        expect(card.locator("[data-action=delete-task]")).to_have_count(0)
        card.locator("[data-action=next-step]").click()
        expect(card.locator("[data-status-badge]")).to_have_text("В работе")
        card.locator("[data-action=next-step]").click()
        expect(card.locator("[data-status-badge]")).to_have_text("На проверке")
        status, err = call("PATCH", f"/projects/{pid}/tasks/{tid}", b["token"], {"status": "done"}, ok=None)
        assert status == 403 and err["detail"]["code"] == "project_forbidden", (status, err)
        page.keyboard.press("Escape")
        page.locator("[data-action=add-task]").click()
        form = page.get_by_test_id("task-form")
        expect(form.get_by_label("Ответственный")).to_have_count(0)
        form.get_by_label("Название").fill("Проверить шероховатость канала")
        form.get_by_role("button", name="Создать задачу").click()
        card = page.get_by_test_id("task-card")
        expect(card.locator("[data-assignee]").first).to_contain_text("@" + b["handle"], timeout=15000)
        expect(card.locator("[data-action=delete-task]")).to_have_count(1)
        page.keyboard.press("Escape")
        page.goto(BASE + f"/projects/{pid}/tasks/{free['id']}")
        expect(page.locator("[data-action=take-task]")).to_be_visible(timeout=15000)
        page.locator("[data-action=take-task]").click()
        expect(page.get_by_test_id("task-card").locator("[data-assignee]").first).to_contain_text("@" + b["handle"])
        shot(page, "p4_live_engineer_took")
        assert not errors, errors
        page.context.close()
        print("OK 2: инженер — уведомление → карточка, на проверку, done 403, своя задача, взять себе")

        # 3. A: review → done, прогресс, фильтры
        notifications(a, "collab.task.review", tid)
        page, errors = new_page(browser, a)
        page.goto(BASE + f"/projects/{pid}/tasks/{tid}")
        card = page.get_by_test_id("task-card")
        expect(card.locator("[data-action=next-step]")).to_have_text("Принять", timeout=15000)
        card.locator("[data-action=next-step]").click()
        expect(card.locator("[data-status-badge]")).to_have_text("Готова")
        page.keyboard.press("Escape")
        ms = page.get_by_test_id("milestone").first
        expect(ms).to_contain_text("Задач: 1 из 1")
        expect(ms.get_by_role("progressbar")).to_have_attribute("aria-valuenow", "100")
        expect(page.get_by_test_id("project-tasks-summary")).to_contain_text("Задачи: 1 из 3 готово")
        page.locator("[data-filter=assignee]").select_option(b["handle"])
        expect(page.get_by_test_id("task-list").locator("[data-task-row]")).to_have_count(3)
        page.locator("[data-filter-status=done]").click()
        expect(page.get_by_test_id("task-list").locator("[data-task-row]")).to_have_count(1)
        page.locator("[data-action=reset-filters]").click()
        print("OK 3: принять работу → прогресс этапа и сводка; фильтр по @id и статусу")

        # 4. Просроченная задача и напоминание
        past = (datetime.now(timezone.utc) - timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
        _, late = call("POST", f"/projects/{pid}/tasks", a["token"], {"title": "Согласовать допуски", "assignee": {"handle": c["handle"]}, "due_at": past})
        page.reload()
        page.locator("[data-filter=overdue]").click()
        rows = page.get_by_test_id("task-list").locator("[data-task-row]")
        expect(rows).to_have_count(1, timeout=15000)
        expect(rows.first).to_have_attribute("data-overdue", "1")
        expect(page.get_by_test_id("project-tasks-summary").locator("[data-overdue]")).to_have_text("Просрочено: 1")
        shot(page, "p4_live_overdue")
        overdue = notifications(c, "collab.task.overdue", late["id"])
        assert overdue["severity"] == "danger", overdue
        page.locator("[data-action=reset-filters]").click()
        print("OK 4: просроченная задача — фильтр, сводка, collab.task.overdue от цикла напоминаний")

        # 5. C: только просмотр
        pc, errors_c = new_page(browser, c)
        pc.goto(BASE + f"/projects/{pid}/tasks/{late['id']}")
        expect(pc.get_by_test_id("task-readonly")).to_be_visible(timeout=15000)
        expect(pc.locator("[data-action=add-task]")).to_have_count(0)
        expect(pc.locator("[data-action=save-task], [data-action=delete-task]")).to_have_count(0)
        status, err = call("PATCH", f"/projects/{pid}/tasks/{late['id']}", c["token"], {"status": "in_progress"}, ok=None)
        assert status == 403 and err["detail"]["code"] == "project_forbidden", (status, err)
        assert not errors_c, errors_c
        pc.context.close()
        print("OK 5: наблюдатель — только просмотр, PATCH 403")

        # 6. A убирает B; журнал
        call("DELETE", f"/projects/{pid}/members/{b['user']['id']}", a["token"])
        _, left = call("GET", f"/projects/{pid}/tasks?assignee=none", a["token"])
        assert {t["number"] for t in left["items"]} >= {2, 3}, [(t["number"], t["assignee"]) for t in left["items"]]
        page.goto(BASE + f"/projects/{pid}?tab=tasks&assignee=none")
        expect(page.get_by_test_id("task-list").locator("[data-task-row]")).to_have_count(len(left["items"]), timeout=15000)
        page.goto(BASE + f"/projects/{pid}?tab=journal")
        journal = page.get_by_test_id("project-journal")
        expect(journal).to_contain_text("создал(а) этап «Рабочая документация» со сроком", timeout=15000)
        expect(journal).to_contain_text(f"создал(а) задачу #1 «Чертёж камеры сгорания» для @{b['handle']}")
        expect(journal).to_contain_text("перевёл(а) задачу #1 «Чертёж камеры сгорания»: на проверке → готова")
        expect(journal).to_contain_text(f"назначил(а) задачу #2 «Подобрать датчики давления» на @{b['handle']}")
        expect(journal).to_contain_text(f"убрал(а) @{b['handle']} из проекта — задача #")
        shot(page, "p4_live_journal")
        assert not errors, errors
        page.context.close()
        browser.close()
    print("OK 6: участник убран — задачи без ответственного; журнал")
    print("OK site_project_tasks_live")


if __name__ == "__main__":
    main()
