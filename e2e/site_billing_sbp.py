"""T179: оплата тарифов через СБП Газпромбанка — на мок-API (контракт backend_security_dev, раздел 4).

    npm run build && npx vite preview --port 4173 &                                          # флаг выключен
    VITE_BILLING_ENABLED=1 npx vite build --outDir dist-billing && npx vite preview --outDir dist-billing --port 4175 &
    SITE_E2E_URL=http://localhost:4173 SITE_E2E_URL_SBP=http://localhost:4175 python3 e2e/site_billing_sbp.py [OUT_DIR]

1. Флаг выключен: «Тарифный план» как раньше (без «Подписки и оплаты» и окна оформления), /billing/* не открывается.
2. Флаг включён, billing_enabled=false на сервере — тоже как раньше: кнопки «Оплатить» нет.
3. Оформление: галочка оферты обязательна, автопродление не отмечено и есть только у месячных (у PRO год нет),
   ссылки — на /legal/offer, /legal/refund и /legal/offer#autorenewal; тело POST /billing/payments.
4. Экран оплаты: QR на 1440, диплинк на 390; «ожидаем» → «оплачено», «отклонено», «истекло».
5. Кабинет: тариф и срок, «Отключить автопродление», места «Бюро» (+150 генераций), заявление на возврат:
   расчёт сервера (дни, генерации, применённое удержание), подтверждение и «Не согласен с расчётом».
6. /billing/cancel?token=… — отключение только по кнопке.
7. /legal/offer и /legal/refund — тексты юриста без плашки «Проект документа», якорь #autorenewal.
8. en и zh.
Без SITE_E2E_URL_SBP выполняется только п. 1.
"""
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_plan_screens as ps  # noqa: E402
from site_pricing_plans import v2_plan  # noqa: E402

BASE = ps.BASE
BASE_ON = os.environ.get("SITE_E2E_URL_SBP", "").rstrip("/")
OUT = ps.OUT
NB = "\u00a0"
OFFER = {"version": "2026-12-06", "url": "https://zapusk.io/legal/offer", "refund_url": "https://zapusk.io/legal/refund"}
TERMS = {"version": "2026-12-06", "url": "https://zapusk.io/legal/offer#autorenewal"}
QR = "https://qr.nspk.ru/AD10006M8KH0Q7G28FA9QSS6HFO9MBIL?type=02&bank=100000000001&sum=199000&cur=RUB&crc=AB12"


def iso(**kw):
    return (datetime.now(timezone.utc) + timedelta(**kw)).isoformat()


def plans(bureau_hold=False):
    def k(p, **kw):
        return {**p, "price_kopecks": p["price_rub"] * 100, **kw}
    return [
        k(v2_plan("free", "FREE", 0, 1, 200_000, download_price_rub=99)),
        k(v2_plan("start", "Старт", 690, 30, 1_000_000), autorenew=True, pay_hold=False),
        k(v2_plan("pro", "PRO", 1990, 150, 5_000_000), autorenew=True, pay_hold=False),
        k(v2_plan("pro_year", "PRO год", 19_900, 150, 5_000_000, user_plan="pro", periods=12, total_days=360), autorenew=False, pay_hold=False),
        # #160: limits «Бюро» — общая квота команды (750 генераций, 25 млн токенов), team_quota — флаг
        k(v2_plan("bureau", "Бюро", 29_900, 750, 25_000_000, seats=5, limits_per_seat=False, priority_queue=True, shared_files=True),
          autorenew=True, pay_hold=bureau_hold, team_quota=True),
    ]


# Цены и состав — как в plans.json бэкенда (a553cd2): «Бюро» 29 900 ₽, пакет 10 генераций за 290 ₽, место 5 382 ₽
ADDONS = [
    {"id": "generation_pack", "title": "Пакет", "generations": 10, "price_rub": 290, "price_kopecks": 29_000, "currency": "RUB",
     "expires": True, "validity_months": 12, "price_per_generation_kopecks": 2900, "for_plans": ["start", "pro", "bureau"]},
    {"id": "bureau_seat", "title": "Место в «Бюро»", "generations": 150, "price_rub": 5382, "price_kopecks": 538_200, "currency": "RUB",
     "period_days": 30, "for_plans": ["bureau"], "max_quantity": 50, "llm_tokens": 5_000_000, "prorated": True},
]

TITLES = {"start": "Старт, 30 дней", "pro": "PRO, 30 дней", "pro_year": "PRO, 360 дней", "bureau": "Бюро, 30 дней"}


class SbpMock(ps.PlanMock):
    """/account/plans по контракту T179, /billing/payments (СБП), подписка, возвраты, отключение по токену."""

    def __init__(self, server_billing=True, current="free", sub=None, bureau_hold=False, **kw):
        super().__init__(billing=server_billing, paid=current != "free", **kw)
        self.current = current
        self.bureau_hold = bureau_hold
        self.bodies = []
        self.sub = sub or {"active": False}
        self.next = {}  # что вернуть при создании: {"status": ..., "expires_at": ...}
        self.refund_bodies = []
        self.refunds = []
        self.token_calls = []
        self.zero = False
        self.seat_bodies = []  # расчёт «к возврату 0 ₽»

    def plans(self):
        return {"plans": plans(self.bureau_hold), "addons": ADDONS, "welcome_generations": 3, "current": self.current, "paid_plan": "pro",
                "billing_enabled": self.billing, "provider": "mock" if self.billing else None, "methods": ["sbp"],
                "autorenew_available": True, "vat_pct": 22, "offer": OFFER, "autorenew_terms": TERMS,
                "download_purchase": {"product": "model_download", "plan": "free", "price_rub": 99, "currency": "RUB",
                                      "per": "model_version", "formats": ["stl", "step"], "repeat_free": True}}

    def payment(self, body):
        pid = f"pay-{len(self.payments) + 1}"
        extra = {}
        if body.get("product") == "addon":
            # #160, п. 9.5: место в середине периода — 5 382 ₽ × места × 18 / 30
            q = body.get("quantity", 1)
            kop, title = round(538_200 * q * 18 / 30), f"Места в «Бюро» × {q}, до конца периода"
            extra = {"price_breakdown": {"price_full_kopecks": 538_200, "period_days": 30, "days_left": 18, "day_of_period": 13,
                                         "prorated": True, "quantity": q, "unit_kopecks": 322_920, "amount_kopecks": kop,
                                         "rounding": "half_up", "formula": f"5382 ₽ × {q} × 18 / 30"}}
        elif body.get("product") == "generation_pack":
            kop, title = 29_000, "Пакет 10 генераций"
        else:
            plan = next(p for p in plans() if p["id"] == body["plan"])
            kop, title = plan["price_kopecks"], TITLES[plan["id"]]
        p = {"id": pid, "product": body.get("product"), "plan": body.get("plan"), "addon": body.get("addon"), "quantity": body.get("quantity"),
             "amount_kopecks": kop, "amount_rub": kop / 100, "vat_kopecks": round(kop * 22 / 122), "currency": "RUB", "period_days": 30,
             "provider": "mock", "method": "sbp", "status": "pending", "created_at": iso(), "paid_at": None, "plan_applied": False,
             "title": title, "expires_at": iso(minutes=15), "sbp": {"qr_payload": QR, "deeplink": QR}, "failure_reason": None,
             "autorenew": bool(body.get("autorenew")), "poll_after_s": 1, **extra, **self.next}
        self.payments[pid] = p
        return p

    def handle(self, route):
        req = route.request
        url = ps.urlparse(req.url)
        path = ps.re.sub(r"^/api", "", url.path)
        q = ps.parse_qs(url.query)
        body = req.post_data_json if req.post_data else {}
        if path == "/account/plans":
            self.calls.append((req.method, path))
            return self.ok(route, self.plans())
        if path == "/account/usage":
            u = {**self.usage(), "plan": self.current, "plan_title": {"bureau": "Бюро", "pro": "PRO"}.get(self.current, "FREE")}
            if self.current == "bureau":  # #160: общий расход команды и остаток от сервера (п. 7.5)
                u["team"] = {"id": "team-1", "generations_used": 212, "generations_limit": 1050,
                             "llm_tokens_used": 18_400_000, "llm_tokens_limit": 35_000_000, "extra_seats": 2, "seats": 7}
                u["limits"] = {"generations": 1050, "llm_tokens": 35_000_000}
                u["percent"] = {"generations": 20.2, "llm_tokens": 52.6}
                u["remaining"] = {"generations": 838, "llm_tokens": 16_600_000}
                u["ai_engineer_available"] = True
            return self.ok(route, u)
        if path.startswith("/billing/") or path.startswith("/account/subscription"):
            self.calls.append((req.method, path))
            if not self.billing:
                return self.err(route, 404, "billing_disabled")
            if path == "/account/subscription/cancel-by-token" and req.method == "POST":
                self.token_calls.append(body)
                if body.get("token") == "bad":
                    return self.err(route, 400, "bad_token")
                return self.ok(route, {"canceled": True, "plan": "pro", "plan_title": "PRO", "period_end": iso(days=17)})
            if path == "/account/subscription" and req.method == "GET":
                return self.ok(route, self.sub)
            if path == "/account/subscription/seats" and req.method == "POST":
                self.seat_bodies.append(body)
                n = body["renew_seats"]
                self.sub = {**self.sub, "renew_seats": n, "next_amount_kopecks": 2_990_000 + 538_200 * n,
                            "next_amount_breakdown": {"plan_kopecks": 2_990_000, "seats": n, "seat_kopecks": 538_200,
                                                      "seats_kopecks": 538_200 * n, "total_kopecks": 2_990_000 + 538_200 * n}}
                return self.ok(route, self.sub)
            if path == "/account/subscription/autorenew" and req.method == "POST":
                assert body == {"enabled": False}, body
                self.sub = {**self.sub, "autorenew": False, "next_charge_at": None, "canceled_at": iso()}
                return self.ok(route, self.sub)
            if path == "/billing/payments" and req.method == "POST":
                self.bodies.append(body)
                # п. 9.5 оферты: в льготные дни (past_due) доп. место не подключается
                if body.get("product") == "addon" and self.sub.get("status") == "past_due":
                    return self.err(route, 409, "plan_term_ended", "Тариф не продлён")
                # seats + extra + quantity ≤ 100: в моке команда уже на пределе при 3 местах сверх двух
                if body.get("product") == "addon" and body.get("quantity", 1) > 2:
                    return self.err(route, 422, "too_many_seats", "Слишком много мест")
                return self.ok(route, self.payment(body), status=201)
            if path == "/billing/payments" and req.method == "GET":
                assert q.get("refundable") == ["1"], q
                return self.ok(route, {"items": [{"id": "pay-old", "product": "plan", "plan": "pro", "title": "PRO, 30 дней", "amount_kopecks": 199_000,
                                                  "amount_rub": 1990, "currency": "RUB", "provider": "gpb_sbp", "status": "succeeded",
                                                  "created_at": iso(days=-12), "paid_at": iso(days=-12), "plan_applied": True, "refundable": True}],
                                       "total": 1})
            m = ps.re.fullmatch(r"/billing/payments/([^/]+)", path)
            if m and req.method == "GET":
                return self.ok(route, self.payments[m.group(1)])
            m = ps.re.fullmatch(r"/billing/mock/payments/([^/]+)/complete", path)
            if m and req.method == "POST":
                p = self.payments[m.group(1)]
                if body.get("status") == "succeeded":
                    p.update(status="succeeded", paid_at=iso(), plan_applied=True)
                else:
                    p.update(status="failed", failure_reason="insufficient_funds")
                return self.ok(route, {"ok": True, "status": p["status"], "changed": True})
            if path == "/billing/refunds/quote":
                assert q.get("payment_id") == ["pay-old"], q
                bd = {"paid_kopecks": 199_000, "already_refunded_kopecks": 0, "total_days": 30, "used_days": 12,
                      "total_generations": 150, "used_generations": 90, "by_days_kopecks": 79_600, "by_generations_kopecks": 119_400,
                      "retained_kopecks": 199_000 if self.zero else 119_400, "rule": "generations", "price_per_generation_kopecks": 1327,
                      "rule_text": "Удерживается больший из двух размеров: по истёкшим дням или по израсходованным генерациям.",
                      "refund_kopecks": 0 if self.zero else 79_600,
                      "lines": [{"label": "Оплачено", "amount_kopecks": 199_000, "amount_rub": 1990},
                                {"label": "Удержание", "amount_kopecks": -119_400, "amount_rub": -1194}]}
                return self.ok(route, {"quote_id": "q-1", "payment_id": "pay-old", "valid_until": iso(minutes=15), "refund_kopecks": 0 if self.zero else 79_600,
                                       "refund_rub": 796, "breakdown": bd, "used_days": 12, "total_days": 30, "used_generations": 90})
            if path == "/billing/refunds" and req.method == "POST":
                self.refund_bodies.append(body)
                # как бэкенд: confirm всегда true, и при disagree тоже
                if body.get("confirm") is not True:
                    return self.err(route, 422, "confirm_required", "Нужно подтверждение")
                r = {"id": f"r-{len(self.refunds) + 1}", "payment_id": "pay-old", "status": "requested" if body.get("disagree") else "calculated",
                     "dispute": bool(body.get("disagree")), "amount_kopecks": 79_600, "amount_rub": 796, "requested_at": iso()}
                self.refunds.append(r)
                return self.ok(route, r, status=201)
            if path == "/billing/refunds" and req.method == "GET":
                return self.ok(route, {"items": self.refunds})
        return super().handle(route)


def card(page, pid):
    return page.get_by_test_id(f"plan-card-{pid}")


def open_checkout(page, pid):
    card(page, pid).get_by_test_id("plan-pay").get_by_role("button").first.click()
    dlg = page.get_by_test_id("checkout")
    expect(dlg).to_be_visible()
    return dlg


def check_off(browser):
    """Флаг сборки выключен — всё как до T179."""
    mock = SbpMock()
    page, errors = ps.new_page(browser, mock, BASE)
    ps.open_plan(page, BASE)
    expect(page.get_by_test_id("plan-subscription")).to_have_count(0)
    expect(page.get_by_test_id("plan-pay")).to_have_count(0)
    expect(card(page, "pro").get_by_test_id("plan-pay-soon")).to_be_visible()
    page.goto(BASE + "/billing/pay/pay-1")
    page.wait_for_timeout(800)
    expect(page.get_by_test_id("pay-screen")).to_have_count(0)
    assert not [c for c in mock.calls if c[1].startswith(("/billing/", "/account/subscription"))], mock.calls
    assert not errors, errors
    page.context.close()


def check_server_off(browser):
    mock = SbpMock(server_billing=False)
    page, errors = ps.new_page(browser, mock, BASE_ON)
    ps.open_plan(page, BASE_ON)
    expect(page.get_by_test_id("plan-subscription")).to_have_count(0)
    expect(page.get_by_test_id("plan-pay")).to_have_count(0)
    expect(card(page, "pro").get_by_test_id("plan-pay-soon")).to_be_visible()
    assert not errors, errors
    page.context.close()


def check_pricing_page(browser):
    """/pricing: оплата только с флагом, вошедшему и при billing_enabled; плашка «Оплата подключается…» остаётся."""
    def open_pricing(page):
        page.goto(BASE_ON + "/pricing")
        expect(page.get_by_test_id("pricing-page")).to_be_visible(timeout=15000)
        expect(page.get_by_test_id("pricing-notice")).to_contain_text("Оплата подключается")
        expect(page.get_by_test_id("plan-compare")).to_be_visible()

    # гость — как раньше, без запроса тарифов
    mock = SbpMock()
    page, errors = ps.new_page(browser, mock, BASE_ON, authenticated=False)
    open_pricing(page)
    expect(page.get_by_test_id("plan-pay")).to_have_count(0)
    expect(card(page, "pro").get_by_role("button", name="Начать бесплатно")).to_be_visible()
    assert not [c for c in mock.calls if c[1] == "/account/plans"], mock.calls
    assert not errors, errors
    page.context.close()

    # сервер выключил оплату — тоже как раньше
    mock = SbpMock(server_billing=False)
    page, errors = ps.new_page(browser, mock, BASE_ON)
    open_pricing(page)
    expect(page.get_by_test_id("plan-pay")).to_have_count(0)
    expect(card(page, "pro").get_by_role("link", name="Мой тариф")).to_be_visible()
    assert not errors, errors
    page.context.close()

    # вошёл, оплата включена — кнопки оплаты и окно оформления
    mock = SbpMock()
    page, errors = ps.new_page(browser, mock, BASE_ON)
    open_pricing(page)
    for pid in ("start", "pro", "bureau"):
        expect(card(page, pid).get_by_test_id("plan-pay")).to_be_visible()
    expect(card(page, "free").get_by_test_id("plan-pay")).to_have_count(0)
    # team_quota: 750 от сервера — общая квота «Бюро», а не limits.generations (150)
    expect(card(page, "bureau")).to_contain_text("750 генераций")
    expect(card(page, "bureau")).to_contain_text("25 млн токенов ИИ-инженера за 30 дней — общая квота команды")
    expect(card(page, "bureau")).to_contain_text("+150 генераций и +5 млн токенов ИИ-инженера к квоте команды")
    ps.shot(page, "t179_pricing_pay_1440")
    dlg = open_checkout(page, "pro")
    expect(dlg.get_by_test_id("checkout-offer")).not_to_be_checked()
    expect(dlg.get_by_test_id("checkout-autorenew")).not_to_be_checked()
    dlg.get_by_role("button", name="Закрыть").click()
    assert not errors, errors
    page.context.close()


def check_checkout_and_pay(browser):
    mock = SbpMock()
    page, errors = ps.new_page(browser, mock, BASE_ON)
    ps.open_plan(page, BASE_ON)
    for pid in ("start", "pro", "bureau"):
        expect(card(page, pid).get_by_test_id("plan-pay")).to_be_visible()
    expect(card(page, "free").get_by_test_id("plan-pay")).to_have_count(0)

    # PRO год — без автопродления
    card(page, "pro").get_by_role("radio", name="Год").click()
    dlg = open_checkout(page, "pro")
    expect(dlg.get_by_test_id("checkout-autorenew")).to_have_count(0)
    expect(dlg).to_contain_text("PRO")
    dlg.get_by_role("button", name="Закрыть").click()
    card(page, "pro").get_by_role("radio", name="30 дней").click()

    dlg = open_checkout(page, "pro")
    expect(dlg.get_by_test_id("checkout-total")).to_contain_text(f"1{NB}990{NB}₽")
    expect(dlg).to_contain_text("Принимаю условия публичной оферты и правил возврата")
    expect(dlg.get_by_role("link", name="публичной оферты")).to_have_attribute("href", "/legal/offer")
    expect(dlg.get_by_role("link", name="правил возврата")).to_have_attribute("href", "/legal/refund")
    expect(dlg.get_by_role("link", name="(условия автопродления)")).to_have_attribute("href", "/legal/offer#autorenewal")
    expect(dlg).to_contain_text("Продлевать автоматически каждые 30 дней")
    expect(dlg.get_by_test_id("checkout-offer")).not_to_be_checked()
    expect(dlg.get_by_test_id("checkout-autorenew")).not_to_be_checked()
    expect(dlg.get_by_test_id("checkout-submit")).to_be_disabled()
    ps.shot(page, "t179_checkout_pro_1440", full=False)
    dlg.get_by_test_id("checkout-offer").check()
    dlg.get_by_test_id("checkout-autorenew").check()
    expect(dlg.get_by_test_id("checkout-submit")).to_be_enabled()
    ps.shot(page, "t179_checkout_pro_checked_1440", full=False)
    dlg.get_by_test_id("checkout-submit").click()

    page.wait_for_url("**/billing/pay/pay-1")
    b = mock.bodies[-1]
    assert {k: b.get(k) for k in ("product", "plan", "accept_offer", "offer_version", "autorenew", "autorenew_consent_version")} == \
        {"product": "plan", "plan": "pro", "accept_offer": True, "offer_version": "2026-12-06", "autorenew": True,
         "autorenew_consent_version": "2026-12-06"}, b
    assert b["return_url"].endswith("/account/plan"), b
    screen = page.get_by_test_id("pay-screen")
    expect(screen).to_have_attribute("data-state", "pending")
    expect(page.get_by_test_id("pay-status")).to_have_text("Ожидаем оплату")
    expect(page.get_by_test_id("pay-qr")).to_be_visible()
    expect(page.get_by_test_id("pay-deeplink")).to_have_count(0)
    expect(page.get_by_test_id("pay-countdown")).to_be_visible()
    expect(page.get_by_test_id("pay-amount")).to_contain_text(f"1{NB}990{NB}₽")
    ps.shot(page, "t179_pay_pending_qr_1440", full=False)
    page.get_by_role("button", name="Завершить тестовую оплату").click()
    expect(screen).to_have_attribute("data-state", "succeeded", timeout=8000)
    expect(page.get_by_test_id("pay-status")).to_have_text("Оплачено")
    ps.shot(page, "t179_pay_succeeded_1440", full=False)
    polls = len([c for c in mock.calls if c == ("GET", "/billing/payments/pay-1")])
    page.wait_for_timeout(2500)
    assert len([c for c in mock.calls if c == ("GET", "/billing/payments/pay-1")]) == polls, "опрос не остановился"

    # «Старт» без автопродления, без галочки оферты платёж не создаётся
    ps.open_plan(page, BASE_ON)
    n = len(mock.bodies)
    dlg = open_checkout(page, "start")
    dlg.get_by_test_id("checkout-submit").click(force=True)
    page.wait_for_timeout(300)
    assert len(mock.bodies) == n
    dlg.get_by_test_id("checkout-offer").check()
    dlg.get_by_test_id("checkout-submit").click()
    page.wait_for_url("**/billing/pay/pay-2")
    assert mock.bodies[-1]["autorenew"] is False and "autorenew_consent_version" not in mock.bodies[-1], mock.bodies[-1]
    page.get_by_role("button", name="Отклонить").click()
    expect(page.get_by_test_id("pay-screen")).to_have_attribute("data-state", "declined", timeout=8000)
    expect(page.get_by_test_id("pay-status")).to_have_text("Платёж отклонён")
    expect(page.get_by_test_id("pay-screen")).to_contain_text("Недостаточно средств")
    ps.shot(page, "t179_pay_declined_1440", full=False)

    # истекло: сервер вернул expired
    mock.next = {"status": "expired", "failure_reason": "expired", "expires_at": iso(minutes=-1)}
    ps.open_plan(page, BASE_ON)
    dlg = open_checkout(page, "start")
    dlg.get_by_test_id("checkout-offer").check()
    dlg.get_by_test_id("checkout-submit").click()
    page.wait_for_url("**/billing/pay/pay-3")
    expect(page.get_by_test_id("pay-screen")).to_have_attribute("data-state", "expired")
    expect(page.get_by_test_id("pay-status")).to_have_text("Время на оплату истекло")
    ps.shot(page, "t179_pay_expired_1440", full=False)
    mock.next = {}
    assert not errors, errors
    page.context.close()


def check_mobile(browser):
    mock = SbpMock()
    page, errors = ps.new_page(browser, mock, BASE_ON, width=390, height=844)
    ps.open_plan(page, BASE_ON)
    dlg = open_checkout(page, "pro")
    dlg.get_by_test_id("checkout-offer").check()
    ps.shot(page, "t179_checkout_pro_390", full=False)
    dlg.get_by_test_id("checkout-submit").click()
    page.wait_for_url("**/billing/pay/pay-1")
    expect(page.get_by_test_id("pay-deeplink")).to_be_visible()
    expect(page.get_by_test_id("pay-deeplink")).to_have_attribute("href", QR)
    expect(page.get_by_test_id("pay-qr")).to_have_count(0)
    ps.shot(page, "t179_pay_pending_deeplink_390", full=False)
    assert not errors, errors
    page.context.close()


def check_account(browser, width=1440):
    sub = {"active": True, "plan": "bureau", "plan_title": "Бюро", "status": "active", "period_start": iso(days=-12), "period_end": iso(days=18),
           "next_charge_at": iso(days=18), "amount_kopecks": 2_990_000, "amount_rub": 29_900, "autorenew": True, "canceled_at": None,
           "consent": {"version": "2026-12-06", "accepted_at": iso(days=-12)},
           "extra_seats": 2, "renew_seats": 2, "next_amount_kopecks": 4_066_400, "next_amount_rub": 40_664, "grace_until": None,
           "next_amount_breakdown": {"plan_kopecks": 2_990_000, "seats": 2, "seat_kopecks": 538_200, "seats_kopecks": 1_076_400, "total_kopecks": 4_066_400}}
    if width < 500:
        sub = {**sub, "status": "past_due", "failed_attempts": 1, "grace_until": iso(days=3)}
    mock = SbpMock(current="bureau", sub=sub)
    page, errors = ps.new_page(browser, mock, BASE_ON, width=width, height=900 if width > 500 else 844)
    ps.open_plan(page, BASE_ON)
    panel = page.get_by_test_id("plan-subscription")
    expect(panel).to_be_visible()
    expect(panel.get_by_test_id("sub-active")).to_contain_text("Бюро")
    # остаток и расход токенов (п. 7.5 оферты) — из /account/usage
    expect(page.get_by_test_id("plan-meter-tokens")).to_contain_text("18,4 млн")
    expect(page.get_by_test_id("plan-meter-tokens")).to_contain_text("из 35 млн")
    expect(page.get_by_test_id("plan-meter-tokens-left")).to_contain_text("осталось 16,6 млн")
    expect(page.get_by_test_id("plan-meter-tokens-note")).to_contain_text("Общие для команды")
    expect(page.get_by_test_id("plan-meter-generations-left")).to_contain_text("осталось 838")
    expect(page.get_by_test_id("plan-ai-unavailable")).to_have_count(0)
    expect(panel.get_by_test_id("sub-seats-next")).to_contain_text(f"мест 2 × 5{NB}382{NB}₽ = 40{NB}664{NB}₽")
    expect(panel.get_by_test_id("sub-period-end")).to_be_visible()
    expect(panel.get_by_test_id("sub-autorenew-on")).to_be_visible()
    expect(panel.get_by_test_id("sub-buy-pack")).to_be_visible()
    expect(panel.get_by_test_id("sub-buy-seat")).to_be_visible()
    sfx = "1440" if width > 500 else "390"
    expect(panel.get_by_test_id("sub-past-due")).to_have_count(0 if width > 500 else 1)
    if width < 500:
        expect(panel.get_by_test_id("sub-past-due")).to_contain_text("Доступ сохранится до")
        # 409 plan_term_ended — место докупается только после продления
        panel.get_by_test_id("sub-buy-seat").get_by_role("button").first.click()
        dlg = page.get_by_test_id("checkout")
        dlg.get_by_test_id("checkout-offer").check()
        dlg.get_by_test_id("checkout-inn").fill("7707083893")
        dlg.get_by_test_id("checkout-submit").click()
        expect(dlg).to_contain_text("Докупить место можно после продления тарифа.")
        ps.shot(page, "t179_checkout_seat_term_ended_390", full=False)
        dlg.get_by_role("button", name="Закрыть").click()
    expect(panel.get_by_test_id("sub-autorenew-on")).to_contain_text(f"40{NB}664{NB}₽")
    seats = panel.get_by_test_id("sub-seats")
    expect(seats).to_contain_text("Дополнительные места: 2")
    expect(seats).to_contain_text("плата за текущий не возвращается")
    expect(seats.get_by_test_id("sub-seats-save")).to_be_disabled()
    ps.shot(page, f"t179_account_subscription_{sfx}")

    if width > 500:
        # места «Бюро»: +150 генераций за место, количество в теле
        panel.get_by_test_id("sub-buy-seat").get_by_role("button").first.click()
        dlg = page.get_by_test_id("checkout")
        expect(dlg).to_contain_text("+150 генераций и +5 млн токенов к квоте команды")
        expect(dlg.get_by_test_id("checkout-autorenew")).to_have_count(0)
        dlg.get_by_role("button", name="Больше").click()
        expect(dlg.get_by_test_id("checkout-total")).to_contain_text(f"10{NB}764{NB}₽")
        dlg.get_by_test_id("checkout-offer").check()
        # места «Бюро» — только от организации или ИП: отметка включена и не снимается, без ИНН платёж не создаётся
        expect(dlg.get_by_test_id("checkout-legal")).to_be_checked()
        expect(dlg.get_by_test_id("checkout-legal")).to_be_disabled()
        expect(dlg.get_by_test_id("checkout-business-only")).to_contain_text("п. 4.3 оферты")
        expect(dlg.get_by_test_id("checkout-seat-prorata")).to_contain_text("п. 9.5 оферты")
        expect(dlg.get_by_test_id("checkout-submit")).to_be_disabled()
        dlg.get_by_test_id("checkout-inn").fill("7707083893")
        expect(dlg.get_by_test_id("checkout-submit")).to_be_enabled()
        ps.shot(page, "t179_checkout_seats_1440", full=False)
        # 422 too_many_seats — понятный текст, окно остаётся открытым
        dlg.get_by_role("button", name="Больше").click()
        dlg.get_by_test_id("checkout-submit").click()
        expect(dlg).to_contain_text("в команде «Бюро» не больше 100 мест вместе с дополнительными")
        dlg.get_by_role("button", name="Меньше").click()
        dlg.get_by_test_id("checkout-submit").click()
        page.wait_for_url("**/billing/pay/pay-1")
        # #160: сумма доп. мест с сервера — пропорционально оставшимся дням (п. 9.5)
        bd = page.get_by_test_id("pay-seat-breakdown")
        expect(bd).to_have_attribute("data-prorated", "1")
        expect(bd).to_contain_text(f"5{NB}382{NB}₽ × 2 × 18 / 30 = 6{NB}458,40{NB}₽")
        expect(page.get_by_test_id("pay-amount")).to_contain_text(f"6{NB}458,40{NB}₽")
        ps.shot(page, "t179_pay_seats_prorated_1440", full=False)
        b = mock.bodies[-1]
        assert {k: b.get(k) for k in ("product", "addon", "quantity", "accept_offer", "payer_type", "payer_inn")} == \
            {"product": "addon", "addon": "bureau_seat", "quantity": 2, "accept_offer": True, "payer_type": "legal", "payer_inn": "7707083893"}, b
        ps.open_plan(page, BASE_ON)
        panel = page.get_by_test_id("plan-subscription")

        # доп. места: продлить со следующего периода одно из двух
        seats.get_by_role("button", name="Меньше").click()
        expect(seats.get_by_test_id("sub-seats-renew")).to_have_text("1")
        seats.get_by_test_id("sub-seats-save").click()
        expect(seats).to_contain_text("продлится мест: 1")
        assert mock.seat_bodies == [{"renew_seats": 1}], mock.seat_bodies
        expect(panel.get_by_test_id("sub-autorenew-on")).to_contain_text(f"35{NB}282{NB}₽")
        expect(panel.get_by_test_id("sub-seats-next")).to_contain_text(f"мест 1 × 5{NB}382{NB}₽ = 35{NB}282{NB}₽")

        # отключить автопродление — с подтверждением
        panel.get_by_test_id("sub-autorenew-off").click()
        panel.get_by_test_id("sub-autorenew-confirm").click()
        expect(panel.get_by_test_id("sub-autorenew-on")).to_have_count(0)
        assert ("POST", "/account/subscription/autorenew") in mock.calls

    # заявление на возврат: расчёт сервера до галочки
    panel.get_by_test_id("refund-open").click()
    form = panel.get_by_test_id("refund-form")
    form.get_by_role("radio").first.check()
    calc = form.get_by_test_id("refund-calc")
    expect(calc).to_be_visible()
    expect(calc).to_have_attribute("data-rule", "generations")
    expect(calc.get_by_test_id("refund-calc-days")).to_contain_text("Истекло дней: 12 из 30")
    expect(calc.get_by_test_id("refund-calc-days")).to_contain_text(f"796{NB}₽")
    expect(calc.get_by_test_id("refund-calc-gens")).to_contain_text("Израсходовано генераций: 90 из 150")
    expect(calc.get_by_test_id("refund-calc-gens")).to_have_attribute("data-applied", "1")
    expect(calc.get_by_test_id("refund-calc-gens")).to_contain_text(f"удержание: 13,27{NB}₽ × 90")
    expect(calc.get_by_test_id("refund-calc-days")).not_to_have_attribute("data-applied", "1")
    expect(calc.get_by_test_id("refund-calc-retained")).to_contain_text("больший размер, по генерациям")
    expect(calc.get_by_test_id("refund-calc-retained")).to_contain_text(f"1{NB}194{NB}₽")
    expect(calc.get_by_test_id("refund-calc-tokens")).to_contain_text("п. 2.3 Правил возврата")
    expect(form.get_by_test_id("refund-amount")).to_have_text(f"796{NB}₽")
    expect(form.get_by_test_id("refund-dispute-note")).to_contain_text("не лишает вас права оспорить расчёт")
    expect(form.get_by_test_id("refund-dispute-note").get_by_role("link")).to_have_attribute("href", "/legal/refund")
    expect(form.get_by_test_id("refund-submit")).to_be_disabled()
    form.get_by_test_id("refund-reason").fill("Тариф не подошёл для моих задач")
    expect(form.get_by_test_id("refund-submit")).to_be_disabled()
    ps.shot(page, f"t179_refund_quote_{sfx}")

    if width > 500:
        form.get_by_test_id("refund-confirm").check()
        # причина — не короче 3 символов, как на сервере (reason_required)
        form.get_by_test_id("refund-reason").fill("ок ")
        expect(form.get_by_test_id("refund-submit")).to_be_disabled()
        form.get_by_test_id("refund-reason").fill("нет")
        expect(form.get_by_test_id("refund-submit")).to_be_enabled()
        form.get_by_test_id("refund-reason").fill("Тариф не подошёл для моих задач")
        form.get_by_test_id("refund-submit").click()
        expect(form.get_by_test_id("refund-item")).to_have_count(1)
        assert mock.refund_bodies[-1] == {"quote_id": "q-1", "reason": "Тариф не подошёл для моих задач", "confirm": True}, mock.refund_bodies
        expect(form.get_by_test_id("refund-item").first).to_have_attribute("data-status", "calculated")

        # несогласие с расчётом: галочка подтверждения не нужна, обоснование обязательно
        form.get_by_role("radio").first.check()
        expect(form.get_by_test_id("refund-calc")).to_be_visible()
        form.get_by_test_id("refund-disagree").check()
        expect(form.get_by_test_id("refund-confirm")).to_have_count(0)
        expect(form.get_by_test_id("refund-submit")).to_be_disabled()
        form.get_by_test_id("refund-reason").fill("Генерации списаны по ошибке, я использовал 40")
        expect(form.get_by_test_id("refund-submit")).to_be_enabled()
        ps.shot(page, "t179_refund_disagree_1440")
        form.get_by_test_id("refund-submit").click()
        expect(form.get_by_test_id("refund-item")).to_have_count(2)
        assert mock.refund_bodies[-1] == {"quote_id": "q-1", "reason": "Генерации списаны по ошибке, я использовал 40",
                                          "confirm": True, "disagree": True}, mock.refund_bodies
        expect(form.get_by_test_id("refund-item").nth(1)).to_contain_text("Расчёт оспорен")
        ps.shot(page, "t179_refund_sent_1440")

        # к возврату 0 ₽: подтвердить нечего, подать можно только с несогласием
        mock.zero = True
        page.reload()
        ps.open_plan(page, BASE_ON)
        page.get_by_test_id("refund-open").click()
        form = page.get_by_test_id("refund-form")
        form.get_by_role("radio").first.check()
        expect(form.get_by_test_id("refund-amount")).to_have_text(f"0{NB}₽")
        expect(form.get_by_test_id("refund-zero")).to_be_visible()
        expect(form.get_by_test_id("refund-confirm")).to_have_count(0)
        form.get_by_test_id("refund-reason").fill("Не пользовался тарифом, генерации не мои")
        expect(form.get_by_test_id("refund-submit")).to_be_disabled()
        form.get_by_test_id("refund-disagree").check()
        expect(form.get_by_test_id("refund-submit")).to_be_enabled()
        ps.shot(page, "t179_refund_zero_1440")
        # оспаривание при 0 ₽: confirm true + disagree true, заявление уходит на ручную проверку
        form.get_by_test_id("refund-submit").click()
        expect(page.get_by_text("Расчёт оспорен — на ручной проверке").first).to_be_visible()
        assert mock.refund_bodies[-1] == {"quote_id": "q-1", "reason": "Не пользовался тарифом, генерации не мои",
                                          "confirm": True, "disagree": True}, mock.refund_bodies
    assert not errors, errors
    page.context.close()


def check_cancel_link(browser):
    mock = SbpMock()
    page, errors = ps.new_page(browser, mock, BASE_ON, authenticated=False)
    page.goto(BASE_ON + "/billing/cancel?token=bad")
    page.get_by_test_id("cancel-autorenew-submit").click(timeout=15000)
    expect(page.get_by_test_id("cancel-autorenew")).to_contain_text("Ссылка недействительна или устарела")
    mock.token_calls.clear()
    page.goto(BASE_ON + "/billing/cancel?token=tok-123")
    expect(page.get_by_test_id("cancel-autorenew")).to_be_visible(timeout=15000)
    page.wait_for_timeout(500)
    assert not mock.token_calls, "отключение без нажатия кнопки"
    ps.shot(page, "t179_cancel_link_1440", full=False)
    page.get_by_test_id("cancel-autorenew-submit").click()
    expect(page.get_by_test_id("cancel-autorenew")).to_contain_text("Автопродление отключено")
    assert mock.token_calls == [{"token": "tok-123"}], mock.token_calls
    ps.shot(page, "t179_cancel_done_1440", full=False)
    assert not errors, errors
    page.context.close()


def check_legal(browser, base):
    mock = SbpMock()
    page, errors = ps.new_page(browser, mock, base, authenticated=False)
    page.goto(base + "/legal/refund")
    expect(page.get_by_role("heading", level=1)).to_have_text("Правила возврата денежных средств", timeout=15000)
    expect(page.get_by_text("ПРАВИЛА ВОЗВРАТА ДЕНЕЖНЫХ СРЕДСТВ", exact=True)).to_be_visible()
    expect(page.get_by_text("Проект документа")).to_have_count(0)
    ps.shot(page, "t179_legal_refund_1440", full=False)
    page.goto(base + "/legal/offer#autorenewal")
    expect(page.get_by_role("heading", level=1)).to_have_text("Публичная оферта", timeout=15000)
    expect(page.get_by_text("Проект документа")).to_have_count(0)
    anchor = page.locator("#autorenewal")
    expect(anchor).to_be_in_viewport(timeout=5000)
    ps.shot(page, "t179_legal_offer_autorenewal_1440", full=False)
    page.goto(base + "/legal")
    expect(page.get_by_role("link", name="Правила возврата денежных средств")).to_be_visible(timeout=15000)
    assert not errors, errors
    page.context.close()


def check_lang(browser, lang):
    sub = {"active": True, "plan": "pro", "plan_title": "PRO", "status": "active", "period_start": iso(days=-12), "period_end": iso(days=18),
           "next_charge_at": iso(days=18), "amount_kopecks": 199_000, "amount_rub": 1990, "autorenew": True}
    mock = SbpMock(current="pro", sub=sub)
    page, errors = ps.new_page(browser, mock, BASE_ON, lang=lang)
    ps.open_plan(page, BASE_ON)
    tx = {"en": ("I accept the terms of the", "Renew automatically every 30 days", "Days elapsed: 12 of 30", "Waiting for payment"),
          "zh": ("我接受", "每 30 天自动续费", "已过天数：12 / 30", None)}[lang]
    page.get_by_test_id("refund-open").click()
    page.get_by_test_id("refund-form").get_by_role("radio").first.check()
    expect(page.get_by_test_id("refund-calc-days")).to_contain_text(tx[2])
    ps.shot(page, f"t179_account_{lang}_1440")
    dlg = open_checkout(page, "start")
    expect(dlg).to_contain_text(tx[0])
    expect(dlg).to_contain_text(tx[1])
    ps.shot(page, f"t179_checkout_{lang}_1440", full=False)
    dlg.get_by_test_id("checkout-offer").check()
    dlg.get_by_test_id("checkout-submit").click()
    page.wait_for_url("**/billing/pay/pay-1")
    expect(page.get_by_test_id("pay-qr")).to_be_visible()
    if tx[3]:
        expect(page.get_by_test_id("pay-status")).to_have_text(tx[3])
    ps.shot(page, f"t179_pay_{lang}_1440", full=False)
    # кириллица в интерфейсе не осталась (кроме данных сервера)
    left = page.evaluate("""() => [...document.querySelectorAll('[data-testid=pay-screen] p, [data-testid=pay-screen] button, [data-testid=pay-screen] h1')]
        .map(e => e.textContent.trim()).filter(s => /[а-яё]/i.test(s) && !/PRO|30 дней/.test(s))""")
    assert not left, left
    assert not errors, errors
    page.context.close()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ps.ARGS)
        check_off(browser)
        check_legal(browser, BASE)
        if BASE_ON:
            check_server_off(browser)
            check_pricing_page(browser)
            check_checkout_and_pay(browser)
            check_mobile(browser)
            check_account(browser, 1440)
            check_account(browser, 390)
            check_cancel_link(browser)
            check_lang(browser, "en")
            check_lang(browser, "zh")
        else:
            print("skip: SITE_E2E_URL_SBP не задан — только сборка без флага")
        browser.close()
    print("OK site_billing_sbp")


if __name__ == "__main__":
    main()
