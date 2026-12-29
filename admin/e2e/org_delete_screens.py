"""Удаление организации-фабриканта суперадмином (zapusk api/admin_org_delete.py): кнопка на карточке, окно с превью,
препятствиями, причиной, ИНН и кодом 2FA; после удаления — список организаций с сообщением. Данные вымышленные.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4241 --strictPort &
BASE=http://localhost:4241 python3 admin/e2e/org_delete_screens.py [OUT_DIR]
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from ideas2_screens_helpers import ARGS  # noqa: E402
from mock_api import ME  # noqa: E402
from user_delete_screens import BASE, admin_page, no_overflow, wait_ready  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/odel_shots")
OUT.mkdir(parents=True, exist_ok=True)
TOTP_OK = "123456"
INN = "7700000000"
MANAGER = {**ME, "user_id": "u-fm", "roles": ["factory_manager"], "is_bootstrap": False}
STATUS = {"o-draft": "submitted", "o-live": "approved", "o-agent": "closed", "o-noinn": "draft"}


def org(oid):
    noinn = oid == "o-noinn"
    return {"id": oid, "legal_name": "Общество с ограниченной ответственностью «Пример-Металл»", "short_name": "Пример-Металл",
            "inn": None if noinn else INN, "ogrn": None, "kpp": None, "country": "RU", "city": "Город", "region": None,
            "legal_address": None, "actual_address": None, "website": None, "contact_email": "info@example.test",
            "contact_phone": None, "description": None, "bank_details": None, "status": STATUS[oid], "status_reason": None,
            "rules": None, "created_at": "2026-12-01T09:00:00Z", "submitted_at": None, "due_at": None, "verified_at": None,
            "my_role": None, "members": [], "files": []}


def card(oid):
    return {"org": org(oid), "members": [], "capabilities": [], "checks": [], "checks_latest": {}, "approve_blockers": [],
            "allowed_decisions": [], "allowed_checks": [], "history": []}


def preview(oid):
    o = org(oid)
    b = {"o-live": [{"code": "org_active", "message": "Организация работает на платформе. Сначала нажмите «Начать выход», затем «Закрыть организацию»", "details": {"status": "approved"}}],
         "o-agent": [{"code": "agent_data", "message": "Остались данные агента организации. Сначала удалите их на карточке агента", "details": None}]}.get(oid, [])
    return {"org": o, "confirm": {"kind": "inn", "value": INN} if o["inn"] else {"kind": "name", "value": o["legal_name"]},
            "counts": {"members": 2, "invites": 0, "files": 4, "checks": 5, "capabilities": 3, "notifications": 6},
            "kept": {"audit_entries": 17, "agent_actions": 0}, "blockers": b, "can_delete": not b,
            "warnings": [{"code": "under_review", "message": "Заявка ещё не рассмотрена", "details": None},
                         {"code": "members_lose_access", "message": "Сотрудники потеряют доступ к кабинету фабриканта. Их аккаунты останутся", "details": None}]}


def install(page, state):
    def handler(route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        send = lambda d, s=200: route.fulfill(status=s, content_type="application/json", body=json.dumps(d, ensure_ascii=False))  # noqa: E731
        if path == "/admin/factory/orgs":
            return send({"items": [], "total": 0})
        m = re.fullmatch(r"/admin/factory/orgs/([^/]+)(/deletion-preview)?", path)
        if not m:
            return send({"processes": [], "materials": [], "tech_classes": [], "inspection": [], "post_processing": []}
                        if path.endswith("/catalog") else {})
        if m.group(2):
            return send(preview(m.group(1)))
        if req.method == "DELETE":
            body = json.loads(req.post_data or "{}")
            state["deletes"].append((m.group(1), body))
            if body["totp_code"] != TOTP_OK:
                return send({"detail": {"code": "totp_invalid", "message": "Неверный код"}}, 403)
            return send({"deleted": True, "removed": {}, "notified": 2})
        return send(card(m.group(1)))
    page.route(re.compile(r".*/api/(admin/)?factory/.*"), handler)


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"))


def open_card(page, oid):
    page.goto(f"{BASE}/factory/{oid}")
    wait_ready(page)


def open_modal(page, oid):
    open_card(page, oid)
    page.get_by_test_id("org-delete").click()
    page.wait_for_selector("[role=dialog] dl")
    page.wait_for_timeout(200)


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        page, errors, _ = admin_page(browser, me=MANAGER)
        install(page, {"deletes": []})
        open_card(page, "o-draft")
        expect(page.get_by_role("heading", name="Пример-Металл")).to_be_visible()
        expect(page.get_by_test_id("org-delete")).to_have_count(0)      # не суперадмин
        page.context.close()

        for width in (1440, 390):
            for dark in (False, True):
                tag = f"{width}_{'dark' if dark else 'light'}"
                page, errors, state = admin_page(browser, width=width, dark=dark)
                state["deletes"] = []
                install(page, state)
                open_card(page, "o-draft")
                shot(page, f"card_{tag}")
                for oid, word in (("o-live", "Начать выход"), ("o-agent", "данные агента")):
                    open_modal(page, oid)
                    expect(page.get_by_test_id("odel-blockers")).to_contain_text(word)
                    expect(page.get_by_test_id("odel-confirm")).to_be_disabled()
                    no_overflow(page)
                    shot(page, f"{oid}_{tag}")
                assert page.get_by_role("link", name="Открыть агента").get_attribute("href") == "/factory/agents/o-agent"

                open_modal(page, "o-noinn")
                expect(page.get_by_label("Введите полное название организации")).to_be_visible()
                no_overflow(page)

                open_modal(page, "o-draft")
                inn, code, ok = page.get_by_label("Введите ИНН организации"), page.get_by_label("Код 2FA"), page.get_by_test_id("odel-confirm")
                ok.click()
                expect(page.get_by_text("Укажите причину: от 3 до 500 символов")).to_be_visible()
                page.get_by_label("Причина (обязательно)").fill("Тестовая заявка")
                inn.fill("7700000001")
                code.fill("000000")
                ok.click()
                expect(page.get_by_text("ИНН не совпадает")).to_be_visible()
                assert not state["deletes"], "запрос ушёл с неверным ИНН"
                inn.fill(INN)
                ok.click()
                expect(page.get_by_text("Неверный код подтверждения")).to_be_visible()
                no_overflow(page)
                page.locator("[role=dialog] .thin-scroll").evaluate("e => { e.scrollTop = e.scrollHeight }")
                shot(page, f"form_{tag}")
                code.fill(TOTP_OK)
                ok.click()
                page.wait_for_url(f"{BASE}/factory?tab=orgs")
                expect(page.get_by_test_id("orgs-notice")).to_have_text("Организация «Пример-Металл» удалена.")
                assert state["deletes"][-1] == ("o-draft", {"reason": "Тестовая заявка", "confirm": INN, "totp_code": TOTP_OK})
                shot(page, f"notice_{tag}")
                page.reload()
                wait_ready(page)
                expect(page.get_by_test_id("orgs-notice")).to_have_count(0)
                assert not errors, errors
                page.context.close()
        browser.close()
    print("OK")


if __name__ == "__main__":
    run()
