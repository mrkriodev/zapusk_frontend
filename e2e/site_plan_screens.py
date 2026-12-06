"""Кабинет, «Тарифный план» (T133): текущий тариф, лимиты и использование, сравнение FREE и платного,
«Оплата скоро» без флага, тестовая оплата через мок при VITE_BILLING_ENABLED=1 — на мок-API.

    npm run build && npx vite preview --port 4173 &                                   # флаг выключен
    VITE_BILLING_ENABLED=1 npx vite build --outDir dist-on && npx vite preview --outDir dist-on --port 4174 &
    python3 e2e/site_plan_screens.py [OUT_DIR]

    SITE_E2E_URL / SITE_E2E_URL_BILLING переопределяют адреса сборок без флага и с флагом.
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL", "http://localhost:4173").rstrip("/")
BASE_ON = os.environ.get("SITE_E2E_URL_BILLING", "http://localhost:4174").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/t133_shots")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--disable-gpu"]  # на странице нет 3D: WebGL не нужен
DEMO_USER = {**USER, "name": "Демо-профиль", "email": "demo@example.test", "plan": "FREE"}

PLANS = [
    {"id": "free", "title": "FREE", "price_rub": 0, "currency": "RUB", "period": "calendar_month", "period_days": None, "paid": False,
     "limits": {"generations": 1, "llm_tokens": 200000}, "download": False, "warn_pct": None, "stop_pct": 100},
    {"id": "pro", "title": "PRO", "price_rub": 1990, "currency": "RUB", "period": "30d_from_payment", "period_days": 30, "paid": True,
     "limits": {"generations": 300, "llm_tokens": 5000000}, "download": True, "warn_pct": 80, "stop_pct": 100},
]


def _days(today):
    vals = [0, 8200, 0, 15400, 22100, 3100, 0, 0, 9800, 31000, 12500, 4700, 18900, 6300]
    out = []
    for i, v in enumerate(vals):
        if v:
            d = (today - timedelta(days=len(vals) - 1 - i)).date().isoformat()
            out.append({"day": d, "tokens_in": int(v * 0.8), "tokens_out": v - int(v * 0.8), "calls": max(1, v // 1500)})
    return out


class PlanMock(SiteMock):
    """SiteMock + /account/usage, /account/plans и /billing/* (мок-провайдер)."""

    def __init__(self, billing=False, fail=False, enforce=False, paid=False, gens=None):
        super().__init__(os.devnull)
        self.billing = billing
        self.fail = fail
        self.enforce = enforce
        self.paid = paid
        self.gens = gens
        self.calls = []
        self.payments = {}

    def usage(self):
        now = datetime.now(timezone.utc)
        days = _days(now)
        tin = sum(d["tokens_in"] for d in days)
        tout = sum(d["tokens_out"] for d in days)
        plan = PLANS[1] if self.paid else PLANS[0]
        lim = plan["limits"]
        gens = self.gens if self.gens is not None else (37 if self.paid else 1)
        if self.paid:
            start, end, basis = now, now + timedelta(days=30), "paid_period"
        else:
            start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
            end = (start + timedelta(days=32)).replace(day=1)
            basis = "calendar_month"
        pct = {"generations": round(100 * gens / lim["generations"], 1),
               "llm_tokens": round(100 * (tin + tout) / lim["llm_tokens"], 1)}

        def state(v):
            if v >= plan["stop_pct"]:
                return "stop"
            return "warn" if plan["warn_pct"] is not None and v >= plan["warn_pct"] else "ok"
        return {"plan": plan["id"], "plan_title": plan["title"], "paid": plan["paid"],
                "thresholds": {"warn_pct": plan["warn_pct"], "stop_pct": plan["stop_pct"]},
                "state": {k: state(v) for k, v in pct.items()}, "enforce": self.enforce,
                "period": {"start": start.isoformat(), "end": end.isoformat(), "basis": basis,
                           "kind": plan["period"], "days": plan["period_days"]},
                "limits": lim, "download": plan["download"],
                "usage": {"generations": gens, "llm_tokens": tin + tout, "llm_tokens_in": tin, "llm_tokens_out": tout,
                          "llm_calls": sum(d["calls"] for d in days)},
                "percent": {"generations": round(100 * gens / lim["generations"], 1),
                            "llm_tokens": round(100 * (tin + tout) / lim["llm_tokens"], 1)},
                "days": days, "billing_enabled": self.billing}

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        authed = req.headers.get("authorization", "").startswith("Bearer ")
        self.calls.append((req.method, path))
        if path.startswith("/account/") and self.fail:
            return self.err(route, 500, "internal_error")
        if path == "/account/usage":
            assert parse_qs(url.query).get("days") == ["30"]
            return self.ok(route, self.usage())
        if path == "/account/plans":
            return self.ok(route, {"plans": PLANS, "current": "pro" if self.paid else "free", "paid_plan": "pro",
                                   "billing_enabled": self.billing, "provider": "mock" if self.billing else None})
        if path == "/account/subscription":  # T179: «Подписка и оплата» в кабинете
            return self.ok(route, {"active": self.paid, "plan": "pro" if self.paid else None, "autorenew": False})
        if path.startswith("/billing/"):
            if not self.billing:
                return self.err(route, 404, "billing_disabled")
            if not authed:
                return self.err(route, 401, "auth_required")
            if path == "/billing/payments" and req.method == "POST":
                pid = f"pay-{len(self.payments) + 1}"
                self.payments[pid] = {"id": pid, "plan": "pro", "amount_rub": 1990, "currency": "RUB", "period_days": 30,
                                      "provider": "mock", "status": "pending", "created_at": None, "paid_at": None,
                                      "plan_applied": False, "confirmation_url": None}
                return self.ok(route, self.payments[pid], status=201)
            if path == "/billing/payments" and req.method == "GET":
                return self.ok(route, {"items": [], "total": 0})
            if path == "/billing/refunds" and req.method == "GET":
                return self.ok(route, {"items": []})
            m = re.fullmatch(r"/billing/payments/([^/]+)", path)
            if m and req.method == "GET":
                return self.ok(route, self.payments[m.group(1)])
            m = re.fullmatch(r"/billing/mock/payments/([^/]+)/complete", path)
            if m and req.method == "POST":
                self.payments[m.group(1)]["status"] = "succeeded"
                self.paid = True
                return self.ok(route, {"ok": True, "status": "succeeded", "changed": True, "plan_applied": True})
        if path == "/notifications":
            return self.ok(route, {"items": [], "unread": 0})
        return super().handle(route)


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p, span, h1, h2, h3, a, button, label, li')].filter(e => {
        const s = getComputedStyle(e);
        if (!e.offsetParent || !e.textContent.trim() || e.closest('[aria-hidden=true], .sr-only')) return false;
        const clip = s.overflow !== 'visible' || s.textOverflow === 'ellipsis';
        return clip && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && e.clientWidth > 0;
      }).map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, f"обрезанный текст: {bad}"
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"


def shot(page, name, full=True, max_h=4200):
    page.wait_for_timeout(500)
    size = page.viewport_size
    if full:
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 48, size["height"]), max_h)})
        page.wait_for_timeout(600)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def new_page(browser, mock, base, width=1440, height=900, dark=False, lang="ru", authenticated=True):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block")
    ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
    if authenticated:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(DEMO_USER, ensure_ascii=False)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    if authenticated:
        page.route("https://zapusk.io/api/users/me", lambda route: mock.ok(route, DEMO_USER))
    return page, errors


def open_plan(page, base):
    page.goto(base + "/account/plan")
    expect(page.get_by_test_id("plan-current")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("plan-compare")).to_be_visible()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)

        # 1. Флаг выключен, светлая тема 1440: FREE текущий, лимиты и расход, «Оплата скоро», /billing не вызывается
        mock = PlanMock()
        page, errors = new_page(browser, mock, BASE)
        open_plan(page, BASE)
        expect(page.get_by_test_id("plan-current")).to_contain_text("Ваш тариф: FREE")
        expect(page.get_by_test_id("plan-current")).to_contain_text("Лимиты за календарный месяц")
        expect(page.get_by_test_id("plan-meter-generations")).to_contain_text("1")
        expect(page.get_by_test_id("plan-meter-generations")).to_contain_text("из 1")
        expect(page.get_by_test_id("plan-meter-generations")).to_contain_text("использовано 100%")
        # Тарифы 05.12: FREE и PRO — значения сервера (лимиты из мока), Старт и Бюро — из src/pricing/catalog.ts (подробно — site_pricing_plans.py)
        expect(page.get_by_test_id("plan-card-free")).to_contain_text("Затем 1 генерация в месяц")
        expect(page.get_by_test_id("plan-card-free")).to_contain_text("Скачивание STL/STEP — 99 ₽ за версию, повторно бесплатно")
        expect(page.get_by_test_id("plan-card-pro")).to_contain_text("300 генераций за 30 дней")
        expect(page.get_by_test_id("plan-card-pro")).to_contain_text("Скачивание STL/STEP включено")
        expect(page.get_by_test_id("plan-card-free")).not_to_contain_text("30 дней")
        expect(page.get_by_test_id("plan-card-pro")).to_contain_text("за 30 дней")
        # enforce=false (T132 выключен): расход информативный, без плашек и красного цвета
        expect(page.get_by_test_id("plan-not-enforced")).to_contain_text("Ограничения пока не действуют")
        expect(page.get_by_test_id("plan-limit-stop")).to_have_count(0)
        expect(page.get_by_test_id("plan-limit-warn")).to_have_count(0)
        expect(page.get_by_test_id("plan-meter-generations")).to_have_attribute("data-state", "ok")
        expect(page.get_by_test_id("plan-meter-tokens")).to_contain_text("из 200")
        expect(page.get_by_test_id("plan-card-free")).to_have_attribute("aria-current", "true")
        expect(page.get_by_test_id("plan-card-free")).to_contain_text("Бесплатно")
        expect(page.get_by_test_id("plan-card-pro")).to_contain_text("1990 ₽".replace("1990", "1\u00a0990"))
        expect(page.get_by_test_id("plan-card-pro").get_by_test_id("plan-pay-soon")).to_contain_text("Оплата скоро")
        expect(page.get_by_test_id("plan-card-pro").get_by_test_id("plan-pay-soon").get_by_role("button")).to_be_disabled()
        assert page.locator("[data-testid=plan-daily] li").count() == 14
        assert not [c for c in mock.calls if c[1].startswith("/billing")], mock.calls
        shot(page, "t133_01_light_1440", full=False)
        shot(page, "t133_01b_light_1440_full")
        assert not errors, errors

        # 2. Тёмная тема 1440
        page, errors = new_page(browser, PlanMock(), BASE, dark=True)
        open_plan(page, BASE)
        assert page.evaluate("document.documentElement.classList.contains('dark') || document.documentElement.dataset.theme === 'dark'"), "тёмная тема не включилась"
        shot(page, "t133_02_dark_1440", full=False)
        assert not errors, errors

        # 3. Мобильная ширина 390, светлая и тёмная
        for dark, name in ((False, "t133_03_mobile_390"), (True, "t133_04_mobile_390_dark")):
            page, errors = new_page(browser, PlanMock(), BASE, width=390, height=844, dark=dark)
            open_plan(page, BASE)
            shot(page, name, full=False)
            shot(page, name + "_full")
            assert not errors, errors

        # 4. Сервер включил биллинг, а сборка без флага — всё равно «Оплата скоро»
        page, errors = new_page(browser, PlanMock(billing=True), BASE)
        open_plan(page, BASE)
        expect(page.get_by_test_id("plan-card-pro").get_by_test_id("plan-pay-soon")).to_be_visible()
        expect(page.get_by_test_id("plan-pay")).to_have_count(0)
        assert not errors, errors

        # 5. Сборка с VITE_BILLING_ENABLED=1, но сервер выключен — «Оплата скоро»
        page, errors = new_page(browser, PlanMock(billing=False), BASE_ON)
        open_plan(page, BASE_ON)
        expect(page.get_by_test_id("plan-card-pro").get_by_test_id("plan-pay-soon")).to_be_visible()
        assert not errors, errors

        # 6. Флаг и сервер включены: оплатить → тестовый режим → завершить → тариф PRO
        mock = PlanMock(billing=True)
        page, errors = new_page(browser, mock, BASE_ON)
        open_plan(page, BASE_ON)
        pay = page.get_by_test_id("plan-pay")
        expect(pay.get_by_role("button")).to_contain_text("Оплатить 1\u00a0990 ₽")
        shot(page, "t133_05_billing_on", full=False)
        pay.get_by_role("button").click()
        # T179: окно оформления (оферта обязательна) → экран оплаты СБП с тестовым режимом
        page.get_by_test_id("checkout-offer").check()
        page.get_by_test_id("checkout-submit").click()
        page.wait_for_url("**/billing/pay/pay-1")
        expect(page.get_by_test_id("pay-mock")).to_contain_text("Тестовый режим: деньги не списываются.")
        shot(page, "t133_06_billing_mock_pending", full=False)
        page.get_by_role("button", name="Завершить тестовую оплату").click()
        expect(page.get_by_test_id("pay-status")).to_have_text("Оплачено", timeout=10000)
        page.goto(BASE_ON + "/account/plan")
        expect(page.get_by_test_id("plan-current")).to_contain_text("Ваш тариф: PRO", timeout=15000)
        expect(page.get_by_test_id("plan-current")).to_contain_text("Оплаченный период")
        expect(page.get_by_test_id("plan-card-pro")).to_have_attribute("aria-current", "true")
        expect(page.get_by_test_id("plan-meter-generations")).to_contain_text("из 300")
        assert ("POST", "/billing/payments") in mock.calls and ("POST", "/billing/mock/payments/pay-1/complete") in mock.calls, mock.calls
        shot(page, "t133_07_billing_paid", full=False)
        assert not errors, errors

        # 7. Гость при включённом флаге: «Войдите, чтобы оплатить» открывает вход
        page, errors = new_page(browser, PlanMock(billing=True), BASE_ON, authenticated=False)
        open_plan(page, BASE_ON)
        page.get_by_test_id("plan-pay-login").click()
        expect(page.get_by_role("dialog")).to_be_visible()
        assert not errors, errors

        # 7b. Лимиты действуют (enforce): FREE 1/1 — «Лимит исчерпан»; PRO 83 % — предупреждение; PRO 100 % — «Лимит исчерпан»
        page, errors = new_page(browser, PlanMock(enforce=True), BASE)
        open_plan(page, BASE)
        expect(page.get_by_test_id("plan-limit-stop")).to_contain_text("Лимит исчерпан")
        expect(page.get_by_test_id("plan-limit-stop")).to_contain_text("генераций моделей")
        expect(page.get_by_test_id("plan-meter-generations")).to_have_attribute("data-state", "stop")
        expect(page.get_by_test_id("plan-not-enforced")).to_have_count(0)
        shot(page, "t133_11_enforce_free_stop", full=False)
        assert not errors, errors
        for dark, width, name in ((False, 1440, "t133_12_enforce_pro_warn"), (True, 390, "t133_13_enforce_pro_warn_390_dark")):
            page, errors = new_page(browser, PlanMock(enforce=True, paid=True, gens=250), BASE, width=width, height=900 if width > 400 else 844, dark=dark)
            open_plan(page, BASE)
            expect(page.get_by_test_id("plan-limit-warn")).to_contain_text("Лимит скоро закончится")
            expect(page.get_by_test_id("plan-limit-warn")).to_contain_text("83,3%")
            expect(page.get_by_test_id("plan-meter-generations")).to_have_attribute("data-state", "warn")
            expect(page.get_by_test_id("plan-limit-stop")).to_have_count(0)
            shot(page, name, full=False)
            assert not errors, errors
        page, errors = new_page(browser, PlanMock(enforce=True, paid=True, gens=300), BASE)
        open_plan(page, BASE)
        expect(page.get_by_test_id("plan-limit-stop")).to_contain_text("Лимит исчерпан")
        expect(page.get_by_test_id("plan-limit-warn")).to_have_count(0)
        shot(page, "t133_14_enforce_pro_stop", full=False)
        assert not errors, errors
        # PRO 83 % без enforce — без плашки
        page, errors = new_page(browser, PlanMock(paid=True, gens=250), BASE)
        open_plan(page, BASE)
        expect(page.get_by_test_id("plan-limit-warn")).to_have_count(0)
        expect(page.get_by_test_id("plan-not-enforced")).to_be_visible()
        assert not errors, errors

        # 8. Ошибка сервера: сообщение и «Повторить»
        page, errors = new_page(browser, PlanMock(fail=True), BASE)
        page.goto(BASE + "/account/plan")
        expect(page.get_by_test_id("plan-error")).to_be_visible(timeout=15000)
        shot(page, "t133_08_error", full=False)
        assert not errors, errors

        # 9. Перевод: английский и китайский (390, тёмная для zh)
        for lang, title, soon, dark, free_gen, view in (
                ("en", "Your plan: FREE", "Payment coming soon", False, "Then 1 generation per month", "STL/STEP download: ₽99 per version"),
                ("zh", "您的套餐：FREE", "即将开放付款", True, "之后每月 1 次生成", "STL/STEP 下载：每个版本")):
            page, errors = new_page(browser, PlanMock(), BASE, lang=lang, dark=dark)
            open_plan(page, BASE)
            expect(page.get_by_test_id("plan-current")).to_contain_text(title)
            expect(page.get_by_test_id("plan-card-pro").get_by_test_id("plan-pay-soon")).to_contain_text(soon)
            expect(page.get_by_test_id("plan-card-free")).to_contain_text(free_gen)
            expect(page.get_by_test_id("plan-card-free")).to_contain_text(view)
            page2, errors2 = new_page(browser, PlanMock(enforce=True, paid=True, gens=250), BASE, lang=lang, width=390, height=844, dark=dark)
            open_plan(page2, BASE)
            expect(page2.get_by_test_id("plan-limit-warn")).to_be_visible()
            shot(page2, f"t133_15_{lang}_warn_390")
            assert not errors2, errors2
            shot(page, f"t133_09_{lang}_1440", full=False)
            page.set_viewport_size({"width": 390, "height": 844})
            shot(page, f"t133_10_{lang}_390")
            assert not errors, errors

        browser.close()
    print("ok")


if __name__ == "__main__":
    main()
