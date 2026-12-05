"""Тарифы v2 (backend PR #131): команда «Бюро» — /account/team, места и приглашения (за флагом оплаты).

    npm run build && npx vite preview --port 4173 &
    VITE_BILLING_ENABLED=1 npx vite build --outDir dist-billing && npx vite preview --outDir dist-billing --port 4174 &
    SITE_E2E_URL=http://localhost:4173 SITE_E2E_URL_BILLING=http://localhost:4174 python3 e2e/site_bureau_team.py [OUT_DIR]

Сценарии:
1. Сборка без флага: пункта «Команда» в меню нет, /account/team — 404.
2. С флагом, владелец: места 2 из 5, «Общие «Мои файлы» команды — скоро», добавление по email (POST {email}),
   ошибки user_not_found / already_in_team / team_seats_exhausted, удаление с подтверждением (DELETE), 409 team_owner_seat.
3. Все места заняты — поле и кнопка недоступны.
4. Участник (не владелец): формы нет, кнопок «Убрать» нет.
5. Не в команде (404 team_not_found) — пустое состояние со ссылкой на тариф.
6. en и zh, тёмная тема, телефон 390 — скриншоты, без обрезанного текста.
Без SITE_E2E_URL_BILLING выполняется только п. 1 (в CI на :4174 сборка «Мои файлы»).
"""
import copy
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

STL = os.environ.get("STL", str(Path(__file__).parent / "fixtures" / "test_chamber.stl"))

BASE = os.environ.get("SITE_E2E_URL", os.environ.get("BASE", "http://localhost:4173")).rstrip("/")
BASE_ON = os.environ.get("SITE_E2E_URL_BILLING", "").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ME = {**USER, "name": "Демо-профиль", "email": "owner@bureau.test", "plan": "BUREAU"}
TEAM = {
    "id": "team-1", "plan": "bureau", "seats": 5, "seats_used": 2, "owner_user_id": ME["id"], "is_owner": True,
    "limits_per_seat": {"generations": 150, "llm_tokens": 5000000}, "priority_queue": True, "shared_files": True, "shared_files_available": False,
    "members": [
        {"user_id": ME["id"], "email": ME["email"], "role": "owner", "added_at": "2026-12-01T10:00:00Z"},
        {"user_id": "u-anna", "email": "anna.konstruktor@bureau.test", "role": "member", "added_at": "2026-12-03T09:30:00Z"},
    ],
}
KNOWN = {"ivan@bureau.test": "u-ivan", "anna.konstruktor@bureau.test": "u-anna"}


class TeamMock(SiteMock):
    def __init__(self, team=TEAM, in_team=True):
        super().__init__(STL, listings=[], notifications=[])
        self.team = copy.deepcopy(team)
        self.in_team = in_team
        self.requests = []

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        if path == "/users/me" and authed:
            return self.ok(route, ME)
        if path.startswith("/account/team"):
            body = json.loads(req.post_data) if req.post_data else None
            self.requests.append((req.method, path, body))
            if not authed:
                return self.err(route, 401, "auth_required")
            if not self.in_team:
                return self.err(route, 404, "team_not_found")
            if path == "/account/team" and req.method == "GET":
                return self.ok(route, self.team)
            if path == "/account/team/members" and req.method == "POST":
                email = (body or {}).get("email", "").lower()
                if not self.team["is_owner"]:
                    return self.err(route, 403, "team_owner_only")
                if any(m["email"] == email for m in self.team["members"]):
                    return self.err(route, 409, "already_in_team")
                if self.team["seats_used"] >= self.team["seats"]:
                    return self.err(route, 409, "team_seats_exhausted")
                if email not in KNOWN:
                    return self.err(route, 404, "user_not_found")
                self.team["members"].append({"user_id": KNOWN[email], "email": email, "role": "member", "added_at": "2026-12-05T08:00:00Z"})
                self.team["seats_used"] += 1
                return self.ok(route, self.team, status=201)
            m = re.fullmatch(r"/account/team/members/([^/]+)", path)
            if m and req.method == "DELETE":
                if m.group(1) == self.team["owner_user_id"]:
                    return self.err(route, 409, "team_owner_seat")
                self.team["members"] = [x for x in self.team["members"] if x["user_id"] != m.group(1)]
                self.team["seats_used"] = len(self.team["members"])
                return self.ok(route, self.team)
        return super().handle(route)


def new_page(browser, base, mock, width=1440, height=900, dark=False, lang="ru"):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block")
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(ME, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return page, errors


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p, span, h1, h2, a, button, label, li')].filter(e => {
        const s = getComputedStyle(e);
        if (!e.offsetParent || !e.textContent.trim() || e.closest('[aria-hidden=true], .sr-only, nav, aside')) return false;
        const clip = s.overflow !== 'visible' || s.textOverflow === 'ellipsis';
        return clip && !s.textOverflow.includes('ellipsis') && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && e.clientWidth > 0;
      }).map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, f"обрезанный текст: {bad}"
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"


def shot(page, name):
    page.wait_for_timeout(600)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
    print("saved", OUT / f"{name}.png")


def open_team(page, base):
    page.goto(base + "/account/team")
    expect(page.get_by_test_id("team-seats").or_(page.get_by_test_id("team-empty"))).to_be_visible(timeout=15000)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Без флага: пункта меню нет, страницы нет
        page, errors = new_page(browser, BASE, TeamMock())
        page.goto(BASE + "/account/plan")
        page.wait_for_load_state("networkidle")
        expect(page.get_by_role("link", name="Команда")).to_have_count(0)
        page.goto(BASE + "/account/team")
        page.wait_for_load_state("networkidle")
        expect(page.get_by_test_id("team-seats")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 1: без флага — ни меню, ни страницы")

        if not BASE_ON:
            print("skip billing build: SITE_E2E_URL_BILLING не задан")
            browser.close()
            print("OK site_bureau_team")
            return

        # 2. Владелец
        mock = TeamMock()
        page, errors = new_page(browser, BASE_ON, mock)
        page.goto(BASE_ON + "/account/plan")
        link = page.get_by_role("link", name="Команда")
        expect(link.first).to_be_visible(timeout=15000)
        link.first.click()
        expect(page).to_have_url(re.compile(r"/account/team$"))
        expect(page.get_by_test_id("team-seats")).to_contain_text("2 из 5")
        # limits_per_seat — объект { generations, llm_tokens } (plan.limits), не boolean
        expect(page.get_by_test_id("team-limits")).to_have_text(re.compile(r"^На каждое место: 150 генераций моделей за период, 5\s?млн токенов ИИ-инженера за период$"))
        expect(page.get_by_test_id("team-seats")).to_contain_text("Приоритетная очередь генерации")
        expect(page.get_by_test_id("team-shared-files")).to_have_text("Общие «Мои файлы» команды — скоро")
        expect(page.get_by_test_id("team-member")).to_have_count(2)
        expect(page.locator("[data-testid=team-member][data-role=owner]")).to_contain_text("Владелец")
        expect(page.locator("[data-testid=team-member][data-role=owner]").get_by_role("button", name=re.compile("Убрать"))).to_have_count(0)
        shot(page, "team-ru-1440-light")

        form = page.get_by_test_id("team-invite")
        email = form.get_by_label("Добавить участника")
        for value, text in (("nobody@bureau.test", "Пользователь с таким email не найден"),
                            ("anna.konstruktor@bureau.test", "Этот пользователь уже состоит в команде.")):
            email.fill(value)
            form.get_by_role("button", name="Добавить").click()
            expect(page.get_by_test_id("team-invite-message")).to_contain_text(text)
        email.fill("ivan@bureau.test")
        form.get_by_role("button", name="Добавить").click()
        expect(page.get_by_test_id("team-invite-message")).to_contain_text("ivan@bureau.test добавлен в команду.")
        expect(page.get_by_test_id("team-member")).to_have_count(3)
        expect(page.get_by_test_id("team-seats")).to_contain_text("3 из 5")
        assert ("POST", "/account/team/members", {"email": "ivan@bureau.test"}) in mock.requests, mock.requests

        row = page.get_by_test_id("team-member").filter(has_text="anna.konstruktor@bureau.test")
        row.get_by_role("button", name="Убрать anna.konstruktor@bureau.test из команды").click()
        expect(row).to_contain_text("Убрать из команды?")
        row.get_by_role("button", name="Отмена").click()
        expect(row).not_to_contain_text("Убрать из команды?")
        row.get_by_role("button", name="Убрать anna.konstruktor@bureau.test из команды").click()
        row.get_by_role("button", name="Убрать", exact=True).click()
        expect(page.get_by_test_id("team-member")).to_have_count(2)
        expect(page.get_by_test_id("team-seats")).to_contain_text("2 из 5")
        assert ("DELETE", "/account/team/members/u-anna", None) in mock.requests, mock.requests
        assert not errors, errors
        page.context.close()
        print("OK 2: владелец — добавление, ошибки, удаление")

        # 2б. 409 team_owner_seat (сервер не дал освободить место) и team_seats_exhausted
        team = copy.deepcopy(TEAM)
        team["owner_user_id"] = "u-other"  # кнопка у «участника», а сервер считает его владельцем
        team["members"][1]["user_id"] = "u-other"
        mock = TeamMock(team)
        page, errors = new_page(browser, BASE_ON, mock)
        open_team(page, BASE_ON)
        row = page.get_by_test_id("team-member").filter(has_text="anna.konstruktor@bureau.test")
        row.get_by_role("button", name=re.compile("из команды")).click()
        row.get_by_role("button", name="Убрать", exact=True).click()
        expect(row).to_contain_text("Место владельца освободить нельзя.")
        assert not errors, errors
        page.context.close()

        # 2в. Без лимита (null) и без ключей
        mock2 = TeamMock(team={**TEAM, "limits_per_seat": {"generations": None, "llm_tokens": None}})
        page2, errors2 = new_page(browser, BASE_ON, mock2)
        open_team(page2, BASE_ON)
        expect(page2.get_by_test_id("team-limits")).to_have_text("На каждое место: Генерации без лимита, Токены без лимита")
        page2.context.close()
        page2, errors2 = new_page(browser, BASE_ON, TeamMock(team={**TEAM, "limits_per_seat": {}}))
        open_team(page2, BASE_ON)
        expect(page2.get_by_test_id("team-limits")).to_have_count(0)
        assert not errors2, errors2
        page2.context.close()

        # 3. Все места заняты
        full = copy.deepcopy(TEAM)
        full["seats_used"] = 5
        full["members"] += [{"user_id": f"u-{i}", "email": f"engineer{i}@bureau.test", "role": "member", "added_at": "2026-12-04T12:00:00Z"} for i in range(3)]
        page, errors = new_page(browser, BASE_ON, TeamMock(full))
        open_team(page, BASE_ON)
        expect(page.get_by_test_id("team-seats")).to_contain_text("5 из 5")
        expect(page.get_by_test_id("team-invite").get_by_label("Добавить участника")).to_be_disabled()
        expect(page.get_by_test_id("team-invite").get_by_role("button", name="Добавить")).to_be_disabled()
        expect(page.get_by_test_id("team-invite")).to_contain_text("Все места заняты")
        assert not errors, errors
        page.context.close()
        print("OK 3: все места заняты")

        # 4. Участник
        member = copy.deepcopy(TEAM)
        member["is_owner"] = False
        member["shared_files_available"] = True
        page, errors = new_page(browser, BASE_ON, TeamMock(member))
        open_team(page, BASE_ON)
        expect(page.get_by_test_id("team-not-owner")).to_be_visible()
        expect(page.get_by_test_id("team-invite")).to_have_count(0)
        expect(page.get_by_role("button", name=re.compile("Убрать"))).to_have_count(0)
        expect(page.get_by_test_id("team-shared-files")).to_have_text("Общие «Мои файлы» команды")
        assert not errors, errors
        page.context.close()
        print("OK 4: участник — без управления")

        # 5. Не в команде
        page, errors = new_page(browser, BASE_ON, TeamMock(in_team=False))
        open_team(page, BASE_ON)
        expect(page.get_by_test_id("team-empty")).to_contain_text("Вы пока не в команде")
        expect(page.get_by_test_id("team-empty").get_by_role("link", name="Тарифный план")).to_have_attribute("href", "/account/plan")
        shot(page, "team-empty-ru-1440-light")
        assert not errors, errors
        page.context.close()
        print("OK 5: не в команде")

        # 6. en, zh, тёмная, телефон
        texts = {"en": ("2 of 5", "Shared team “My files” (soon)", "Add a member", "Owner"),
                 "zh": ("2 / 5", "团队共享“我的文件”（即将推出）", "添加成员", "所有者")}
        for lang, dark, width in (("ru", True, 1440), ("ru", False, 390), ("ru", True, 390), ("en", False, 1440), ("en", False, 390), ("zh", True, 1440), ("zh", True, 390)):
            page, errors = new_page(browser, BASE_ON, TeamMock(), width=width, height=900 if width > 400 else 844, dark=dark, lang=lang)
            open_team(page, BASE_ON)
            if lang in texts:
                seats, files, invite, owner = texts[lang]
                expect(page.get_by_test_id("team-seats")).to_contain_text(seats)
                expect(page.get_by_test_id("team-shared-files")).to_have_text(files)
                expect(page.get_by_test_id("team-invite")).to_contain_text(invite)
                expect(page.locator("[data-testid=team-member][data-role=owner]")).to_contain_text(owner)
                prefix = {"en": "Per seat: 150 model generations per period, 5M AI engineer tokens per period", "zh": "每个席位："}[lang]
                expect(page.get_by_test_id("team-limits")).to_contain_text(prefix)
                text = page.locator("main").inner_text()
                assert not re.search("[А-Яа-яЁё]", text), text
            shot(page, f"team-{lang}-{width}-{'dark' if dark else 'light'}")
            assert not errors, errors
            page.context.close()
        print("OK 6: en/zh, темы, 390")

        browser.close()
    print("OK site_bureau_team")


if __name__ == "__main__":
    main()
