"""Regression for a reply being edited while the admin idea card refreshes.

Run against the local admin frontend; no backend is needed:
  python admin/e2e/ideas_claim_draft.py [--base-url http://127.0.0.1:4174]
"""
import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

import mock_ideas
from mock_api import install_mocks


IDEA = "idea-44"
DETAIL = f"/api/admin/ideas/{IDEA}"
ADMIN = {
    "user_id": "regression-admin", "email": "admin@example.invalid",
    "name": "Тестовый администратор", "roles": ["superadmin"], "is_bootstrap": False,
}
DRAFT = "Спасибо за идею. Мы проверим, как улучшить импорт STEP."


def verify(browser, base_url, width, screenshot):
    mock_ideas.setup_triage()
    idea = next(item for item in mock_ideas.STATE["ideas"] if item["id"] == IDEA)
    idea["triage"]["draft_reply"] = "Спасибо за предложение по импорту STEP."
    log, errors, held = [], [], []
    with browser.new_context(viewport={"width": width, "height": 900}, reduced_motion="reduce") as context:
        context.add_init_script(
            "sessionStorage.setItem('zapusk.admin.token','regression-token');"
            f"sessionStorage.setItem('zapusk.admin.me', {json.dumps(json.dumps(ADMIN))});"
        )
        context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base_url + "/") else route.abort())
        context.route("https://fonts.googleapis.com/**", lambda route: route.fulfill(content_type="text/css", body=""))
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append((message.location["url"], message.text)) if message.type == "error" else None)
        install_mocks(page, os.devnull, me=ADMIN, log=log)
        page.route("**/api/admin/factory/orgs?**", lambda route: route.fulfill(json={"items": [], "total": 0}))
        page.goto(base_url + "/ideas")
        page.get_by_role("link", name=idea["title"], exact=False).click()
        claim = page.get_by_role("button", name="Взять в работу", exact=True)
        expect(claim).to_be_visible()
        field = page.get_by_placeholder("Текст ответа увидит автор в «Моих идеях»")

        def delay_refresh(route):
            if route.request.method == "GET" and not held:
                held.append(route)
            else:
                route.fallback()

        page.route("**" + DETAIL, delay_refresh)
        with page.expect_request(lambda r: r.url.endswith(DETAIL) and r.method == "GET"):
            claim.click()
        field.fill(DRAFT)
        expect(field).to_have_value(DRAFT)
        assert len(held) == 1, "The detail refresh must still be held while the user is typing"
        held[0].fallback()
        expect(page.get_by_text("В работе у вас", exact=True)).to_be_visible()
        expect(field).to_have_value(DRAFT, timeout=2500)

        if screenshot:
            page.locator("#idea-decision section").screenshot(path=screenshot, animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")

        page.get_by_role("textbox", name="Новая заметка").fill("Внутренняя тестовая заметка.")
        page.get_by_role("button", name="Добавить заметку", exact=True).click()
        expect(page.get_by_text("Внутренняя тестовая заметка.", exact=True)).to_be_visible()
        expect(field).to_have_value(DRAFT)

        page.get_by_role("button", name="Подставить в ответ", exact=True).click()
        expect(field).to_have_value(idea["triage"]["draft_reply"])
        expect(page.get_by_role("radio", name="Только ответить", exact=True)).to_be_checked()
        page.get_by_role("button", name="Отправить ответ", exact=True).click()
        expect(page.get_by_role("status")).to_contain_text("Ответ опубликован")
        expect(field).to_have_value("")

        page.get_by_role("radio", name="На рассмотрение", exact=True).click()
        field.fill(DRAFT)
        page.get_by_role("button", name="Взять на рассмотрение", exact=True).click()
        expect(page.get_by_role("status")).to_contain_text("Статус изменён: На рассмотрении")
        expect(page.get_by_role("radio", name="На рассмотрение", exact=True)).to_have_count(0)
        expect(field).to_have_value("")
        assert any(method == "POST" and path.endswith(f"/{IDEA}/status") and
                   body.get("status") == "in_review" and body.get("reply") == DRAFT
                   for method, path, _, body in log)
        assert not errors, errors
    print(f"PASS {width}px: claim and note refresh preserve reply; explicit draft, send and status reset work")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:4174")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    base_url = args.base_url.rstrip("/")
    if urlparse(base_url).hostname not in {"127.0.0.1", "localhost", "::1"}:
        parser.error("--base-url must point to a local frontend")
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chromium")
        for width in (1440, 375):
            screenshot = args.screenshots / f"ideas-claim-draft-{width}.png" if args.screenshots else None
            verify(browser, base_url, width, screenshot)
        browser.close()
