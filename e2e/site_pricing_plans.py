"""Тарифы 05.12 на /account/plan: FREE, «Старт», PRO (30 дней / год), «Бюро».

Проверки:
- цены и лимиты: что есть в GET /account/plans — с сервера, остальное — из src/pricing/catalog.ts;
- полный каталог с сервера (будущий контракт): значения сервера главнее конфига;
- PRO: переключатель «30 дней / Год», год 19 900 ₽ по цене 10 месяцев, без автопродления; пакет 10 генераций за 290 ₽;
- «Бюро»: 5 мест, общая квота команды 750 генераций и 25 млн токенов, доп. место 5 382 ₽ (+150 генераций, +5 млн токенов, в середине периода — пропорционально дням), только для организаций и ИП, общие «Мои файлы», приоритетная очередь;
- пакет 10 генераций за 290 ₽ действует 12 месяцев с даты оплаты; «Цены указаны с НДС 22 %» (оферта T179);
- ставка комиссии Фабрики и учебный доступ нигде не показываются;
- оплата — только у тарифа, который сервер умеет оплачивать (paid_plan), у остальных «Оплата скоро»;
- ru/en/zh, светлая/тёмная, 1440 и 390 без обрезанного текста и горизонтальной прокрутки.

    SITE_E2E_URL=http://localhost:4793 python3 e2e/site_pricing_plans.py OUT_DIR
"""
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_plan_screens as ps  # noqa: E402

NB = "\u00a0"
FULL_CATALOG = [
    {"id": "free", "title": "FREE", "price_rub": 0, "currency": "RUB", "period": "calendar_month", "period_days": None, "paid": False,
     "limits": {"generations": 1, "llm_tokens": None}, "download": False, "warn_pct": None, "stop_pct": 100},
    {"id": "start", "title": "Старт", "price_rub": 790, "currency": "RUB", "period": "30d_from_payment", "period_days": 30, "paid": True,
     "limits": {"generations": 35, "llm_tokens": 1_000_000}, "download": True, "warn_pct": 80, "stop_pct": 100},
    {"id": "pro", "title": "PRO", "price_rub": 1990, "currency": "RUB", "period": "30d_from_payment", "period_days": 30, "paid": True,
     "limits": {"generations": 150, "llm_tokens": 5_000_000}, "download": True, "warn_pct": 80, "stop_pct": 100},
]


class CatalogMock(ps.PlanMock):
    """Сервер уже отдаёт «Старт» с другими ценой и лимитами — страница должна взять их."""

    def handle(self, route):
        path = re.sub(r"^/api", "", ps.urlparse(route.request.url).path)
        if path == "/account/plans":
            self.calls.append((route.request.method, path))
            return self.ok(route, {"plans": FULL_CATALOG, "current": "free", "paid_plan": "pro",
                                   "billing_enabled": self.billing, "provider": "mock" if self.billing else None})
        return super().handle(route)


class ApprovedMock(ps.PlanMock):
    """Для скриншотов: ответ «тарифы v2» с утверждёнными 05.12 ценами и лимитами (APPROVED_V2 ниже)."""

    def handle(self, route):
        path = re.sub(r"^/api", "", ps.urlparse(route.request.url).path)
        if path == "/account/plans":
            self.calls.append((route.request.method, path))
            return self.ok(route, {**APPROVED_V2, "billing_enabled": self.billing, "provider": "mock" if self.billing else None})
        return super().handle(route)


class LegacyPlanMock(ApprovedMock):
    """users.plan вне каталога: на бэкенде PAID_PLANS = min/pro/max (api/trial.py)."""

    def __init__(self, plan, paid, **kw):
        super().__init__(paid=paid, **kw)
        self.legacy = plan

    def usage(self):
        return {**super().usage(), "plan": self.legacy, "plan_title": self.legacy.upper(), "paid": self.paid}

    def handle(self, route):
        path = re.sub(r"^/api", "", ps.urlparse(route.request.url).path)
        if path == "/account/plans":
            plans = [dict(FULL_CATALOG[0], limits={"generations": 1, "llm_tokens": 200_000}), FULL_CATALOG[2]]
            return self.ok(route, {"plans": plans, "current": self.legacy, "paid_plan": "pro",
                                   "billing_enabled": self.billing, "provider": "mock" if self.billing else None})
        return super().handle(route)


def check_legacy(browser, base, billing):
    """max/paid → текущая PRO и без кнопки оплаты; min/не оплачен → текущая FREE."""
    page, errors = ps.new_page(browser, LegacyPlanMock("max", True, billing=billing), base)
    ps.open_plan(page, base)
    expect(card(page, "pro")).to_have_attribute("aria-current", "true")
    expect(page.locator("[data-testid^=plan-card-][aria-current=true]")).to_have_count(1)
    expect(card(page, "pro").get_by_test_id("plan-pay")).to_have_count(0)
    expect(card(page, "pro").get_by_test_id("plan-pay-soon")).to_have_count(0)
    expect(page.get_by_test_id("plan-pay")).to_have_count(0)
    # подписчику PRO на карточке «Год» оплату не предлагаем
    card(page, "pro").get_by_role("radio", name="Год").click()
    expect(card(page, "pro")).to_have_attribute("data-plan", "pro_year")
    expect(card(page, "pro").get_by_test_id("plan-pay")).to_have_count(0)
    expect(card(page, "pro").get_by_test_id("plan-pay-soon")).to_have_count(0)
    assert not errors, errors
    page, errors = ps.new_page(browser, LegacyPlanMock("min", False, billing=billing), base)
    ps.open_plan(page, base)
    expect(card(page, "free")).to_have_attribute("aria-current", "true")
    expect(page.locator("[data-testid^=plan-card-][aria-current=true]")).to_have_count(1)
    if billing:
        expect(card(page, "pro").get_by_test_id("plan-pay")).to_be_visible()
    assert not errors, errors


def v2_plan(pid, title, price, gens, tokens, **kw):
    paid = price > 0
    return {"id": pid, "title": title, "price_rub": price, "currency": "RUB",
            "period": "30d_from_payment" if paid else "calendar_month", "period_days": 30 if paid else None, "paid": paid,
            "limits": {"generations": gens, "llm_tokens": tokens}, "download": paid, "warn_pct": 80 if paid else None,
            "stop_pct": 100, "user_plan": pid, "periods": 1, "total_days": 30 if paid else None, "autorenew": False,
            "seats": None, "limits_per_seat": False, "priority_queue": False, "shared_files": False,
            "price_range_rub": None, "download_price_rub": None, **kw}


# Контракт «тарифы v2» (backend PR #131). Значения нарочно отличаются от конфига там, где это видно:
# «Бюро» 6 мест, пакет 12 генераций за 300 ₽, 4 приветственные, скачивание 109 ₽.
V2_PLANS = {
    "plans": [
        v2_plan("free", "FREE", 0, 1, 200_000, download_price_rub=109),
        v2_plan("start", "Старт", 690, 30, 1_000_000, price_range_rub=[590, 690]),
        v2_plan("pro", "PRO", 1990, 150, 5_000_000),
        v2_plan("pro_year", "PRO год", 19_900, 150, 5_000_000, user_plan="pro", periods=12, total_days=360),
        v2_plan("bureau", "Бюро", 29_900, 150, 5_000_000, seats=6, limits_per_seat=True, priority_queue=True, shared_files=True),
    ],
    "addons": [{"id": "generation_pack", "title": "Пакет", "generations": 12, "price_rub": 300, "currency": "RUB",
                "expires": False, "for_plans": ["start", "pro", "bureau"]}],
    "welcome_generations": 4,
    "download_purchase": {"product": "model_download", "plan": "free", "price_rub": 109, "currency": "RUB",
                          "per": "model_version", "formats": ["stl", "step"], "repeat_free": True},
    "current": "free", "paid_plan": "pro",
}


APPROVED_V2 = {
    **V2_PLANS,
    "plans": [
        v2_plan("free", "FREE", 0, 1, 200_000, download_price_rub=99),
        *V2_PLANS["plans"][1:4],
        v2_plan("bureau", "Бюро", 29_900, 150, 5_000_000, seats=5, limits_per_seat=True, priority_queue=True, shared_files=True),
    ],
    "addons": [{**V2_PLANS["addons"][0], "generations": 10, "price_rub": 290}],
    "welcome_generations": 3,
    "download_purchase": {**V2_PLANS["download_purchase"], "price_rub": 99},
}


class V2Mock(ps.PlanMock):
    def __init__(self, files_ready=None, **kw):
        super().__init__(**kw)
        self.bodies = []
        self.files_ready = files_ready

    def usage(self):
        return {**super().usage(), "bonus": {"welcome_generations": 2, "extra_generations": 12}}

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", ps.urlparse(req.url).path)
        if path == "/account/plans":
            self.calls.append((req.method, path))
            plans = V2_PLANS["plans"]
            if self.files_ready is not None:
                plans = [dict(x, shared_files_available=self.files_ready) if x["id"] == "bureau" else x for x in plans]
            return self.ok(route, {**V2_PLANS, "plans": plans, "billing_enabled": self.billing, "provider": "mock" if self.billing else None})
        if path == "/billing/payments" and req.method == "POST":
            self.bodies.append(req.post_data_json)
        return super().handle(route)


def check_v2(browser, base, billing):
    mock = V2Mock(billing=billing)
    page, errors = ps.new_page(browser, mock, base)
    ps.open_plan(page, base)
    for pid in ("free", "start", "pro", "bureau"):
        expect(card(page, pid)).to_have_attribute("data-source", "api")
    expect(card(page, "free")).to_contain_text("4 приветственные генерации при регистрации")
    expect(card(page, "free")).to_contain_text(f"Скачивание STL/STEP — 109{NB}₽ за версию")
    # Ответ до T179 не знает validity_months и team_quota: срок пакета и общая квота «Бюро» — из каталога (оферта)
    expect(card(page, "start")).to_contain_text(f"Пакет 12 генераций — 300{NB}₽, действует 12 месяцев с даты оплаты")
    expect(card(page, "pro")).to_contain_text(f"Пакет 12 генераций — 300{NB}₽, действует 12 месяцев с даты оплаты")
    expect(card(page, "bureau")).to_contain_text(f"Пакет 12 генераций — 300{NB}₽, действует 12 месяцев с даты оплаты")
    expect(card(page, "bureau")).to_contain_text("6 мест в команде")
    expect(card(page, "bureau")).to_contain_text("750 генераций за 30 дней — общая квота команды")
    expect(card(page, "bureau")).to_contain_text("25 млн токенов ИИ-инженера за 30 дней — общая квота команды")
    expect(card(page, "bureau")).not_to_contain_text("на место")
    expect(page.get_by_test_id("plan-compare")).not_to_contain_text("без срока")
    expect(card(page, "bureau")).to_contain_text("Общие «Мои файлы» команды — скоро")  # shared_files_available нет
    expect(page.get_by_test_id("plan-compare")).to_contain_text("годовой — 360 дней")
    expect(page.get_by_test_id("plan-bonus")).to_contain_text("приветственных генераций 2, из пакетов 12")
    no_secrets(page)
    pro = card(page, "pro")
    pro.get_by_role("radio", name="Год").click()
    expect(pro).to_have_attribute("data-source", "api")
    expect(pro.get_by_test_id("plan-price")).to_have_text(f"19{NB}900{NB}₽")
    expect(pro).to_contain_text("Год по цене 10 месяцев")
    expect(pro).to_contain_text("Без автопродления")
    expect(pro).not_to_contain_text("Пакет")
    if billing:
        # v2: оплачивается любой платный тариф, тело {product: "plan", plan}
        expect(pro.get_by_test_id("plan-pay")).to_be_visible()
        pro.get_by_role("radio", name="30 дней").click()
        for pid in ("start", "pro"):
            expect(card(page, pid).get_by_test_id("plan-pay")).to_be_visible()
        # «Бюро» пока не оплачиваем (блокер по местам в backend #131)
        expect(card(page, "bureau").get_by_test_id("plan-pay")).to_have_count(0)
        expect(card(page, "bureau").get_by_test_id("plan-pay-soon")).to_be_visible()
        # T179: кнопка открывает оформление — без галочки оферты платёж не создаётся
        card(page, "start").get_by_test_id("plan-pay").get_by_role("button").first.click()
        dlg = page.get_by_test_id("checkout")
        expect(dlg).to_be_visible()
        expect(dlg.get_by_test_id("checkout-submit")).to_be_disabled()
        dlg.get_by_test_id("checkout-offer").check()
        dlg.get_by_test_id("checkout-submit").click()
        page.wait_for_timeout(500)
        assert mock.bodies, mock.bodies
        sent = mock.bodies[0]
        assert {k: sent.get(k) for k in ("product", "plan", "accept_offer", "autorenew")} == \
            {"product": "plan", "plan": "start", "accept_offer": True, "autorenew": False}, sent
        assert sent.get("return_url", "").endswith("/account/plan"), sent
    else:
        for pid in ("start", "pro", "bureau"):
            expect(card(page, pid).get_by_test_id("plan-pay-soon")).to_be_visible()
    assert not errors, errors


# Контракт T179 (backend PR #158): общая квота «Бюро», срок пакета, доп. место и НДС — с сервера.
# Значения нарочно отличаются от каталога: квота 800 и 30 млн токенов, пакет 6 месяцев, место 5 000 ₽ / +100 / +4 млн без пропорции, НДС 20 %.
T179_PLANS = {
    **V2_PLANS,
    "plans": [*V2_PLANS["plans"][:4],
              v2_plan("bureau", "Бюро", 29_900, 800, 30_000_000, seats=5, team_quota=True, priority_queue=True, shared_files=True)],
    "addons": [{**V2_PLANS["addons"][0], "expires": True, "validity_months": 6},
               {"id": "bureau_seat", "title": "Доп. место «Бюро»", "price_rub": 5000, "currency": "RUB", "period_days": 30,
                "generations": 100, "llm_tokens": 4_000_000, "prorated": False, "max_quantity": 50, "for_plans": ["bureau"]}],
    "vat_pct": 20,
}


class T179Mock(V2Mock):
    def handle(self, route):
        path = re.sub(r"^/api", "", ps.urlparse(route.request.url).path)
        if path == "/account/plans":
            return self.ok(route, {**T179_PLANS, "billing_enabled": self.billing, "provider": None})
        return super().handle(route)


def check_t179(browser, base):
    page, errors = ps.new_page(browser, T179Mock(billing=False), base)
    ps.open_plan(page, base)
    expect(card(page, "bureau")).to_contain_text("800 генераций за 30 дней — общая квота команды")
    expect(card(page, "bureau")).to_contain_text("30 млн токенов ИИ-инженера за 30 дней — общая квота команды")
    expect(card(page, "bureau")).to_contain_text(f"Доп. место — 5{NB}000{NB}₽ за 30 дней, +100 генераций и +4 млн токенов ИИ-инженера к квоте команды")
    expect(card(page, "bureau")).not_to_contain_text("в середине периода")  # prorated: false с сервера
    expect(card(page, "pro")).to_contain_text(f"Пакет 12 генераций — 300{NB}₽, действует 6 месяцев с даты оплаты")
    expect(page.get_by_test_id("plan-vat")).to_have_text("Цены указаны с НДС 20 %.")
    assert not errors, errors


def card(page, pid):
    return page.get_by_test_id(f"plan-card-{pid}")


def no_secrets(page):
    text = page.get_by_test_id("plan-compare").inner_text()
    assert not re.search(r"комисси|commission|佣金|учебн|student|academic|教育", text, re.I), text


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ps.ARGS)

        # 1. ru, светлая 1440: сервер отдаёт FREE и PRO (мок T133: PRO 300 генераций), «Старт» и «Бюро» — из конфига
        page, errors = ps.new_page(browser, ps.PlanMock(), ps.BASE)
        ps.open_plan(page, ps.BASE)
        for pid in ("free", "start", "pro", "bureau"):
            expect(card(page, pid)).to_be_visible()
        expect(card(page, "free")).to_have_attribute("data-source", "api")
        expect(card(page, "start")).to_have_attribute("data-source", "config")
        expect(card(page, "free")).to_contain_text("Бесплатно")
        expect(card(page, "free")).to_contain_text("3 приветственные генерации при регистрации")
        expect(card(page, "free")).to_contain_text("Затем 1 генерация в месяц")
        expect(card(page, "free")).to_contain_text(f"Скачивание STL/STEP — 99{NB}₽ за версию, повторно бесплатно")
        expect(card(page, "start").get_by_test_id("plan-price")).to_have_text(f"690{NB}₽")
        expect(card(page, "start")).to_contain_text("за 30 дней")
        expect(card(page, "start")).to_contain_text("30 генераций за 30 дней")
        expect(card(page, "start")).to_contain_text("1 млн токенов ИИ-инженера за 30 дней")
        expect(card(page, "start")).to_contain_text("Скачивание STL/STEP включено")
        expect(card(page, "pro").get_by_test_id("plan-price")).to_have_text(f"1{NB}990{NB}₽")
        expect(card(page, "pro")).to_contain_text("300 генераций за 30 дней")  # значение сервера, не 150 из конфига
        expect(card(page, "pro")).to_contain_text("5 млн токенов ИИ-инженера за 30 дней")
        # Пакет докупается на «Старт», PRO и «Бюро» (plans.json: generation_pack.for_plans)
        for pid in ("start", "pro", "bureau"):
            expect(card(page, pid)).to_contain_text(f"Пакет 10 генераций — 290{NB}₽, действует 12 месяцев с даты оплаты")
        expect(card(page, "free")).not_to_contain_text("Пакет")
        expect(card(page, "bureau").get_by_test_id("plan-price")).to_have_text(f"29{NB}900{NB}₽")
        expect(card(page, "bureau")).to_contain_text("5 мест в команде")
        expect(card(page, "bureau")).to_contain_text("750 генераций за 30 дней — общая квота команды")
        expect(card(page, "bureau")).to_contain_text("25 млн токенов ИИ-инженера за 30 дней — общая квота команды")
        expect(card(page, "bureau")).to_contain_text(f"Доп. место — 5{NB}382{NB}₽ за 30 дней, +150 генераций и +5 млн токенов ИИ-инженера к квоте команды")
        expect(card(page, "bureau")).to_contain_text(f"Доп. место в середине периода — 5{NB}382{NB}₽ × оставшиеся дни / 30, дальше по полной цене")
        expect(card(page, "bureau").get_by_test_id("plan-business-only")).to_have_text("Только для организаций и ИП")
        expect(page.get_by_test_id("plan-vat")).to_have_text("Цены указаны с НДС 22 %.")
        expect(card(page, "bureau")).to_contain_text("Общие «Мои файлы» команды")
        expect(card(page, "bureau")).to_contain_text("Приоритетная очередь генерации")
        expect(card(page, "free")).to_have_attribute("aria-current", "true")
        expect(card(page, "free").get_by_test_id("plan-pay-soon")).to_have_count(0)
        for pid in ("start", "pro", "bureau"):
            expect(card(page, pid).get_by_test_id("plan-pay-soon").get_by_role("button")).to_be_disabled()
        no_secrets(page)

        # PRO год: 19 900 ₽, год по цене 10 месяцев, без автопродления; обратно — 30 дней
        pro = card(page, "pro")
        pro.get_by_role("radio", name="Год").click()
        expect(pro).to_have_attribute("data-plan", "pro_year")
        expect(pro.get_by_test_id("plan-price")).to_have_text(f"19{NB}900{NB}₽")
        expect(pro).to_contain_text("за год")
        expect(pro).to_contain_text("Год по цене 10 месяцев")
        expect(pro).to_contain_text("Без автопродления")
        expect(pro).not_to_contain_text("Пакет 10 генераций")
        pro.get_by_role("radio", name="30 дней").click()
        expect(pro).to_have_attribute("data-plan", "pro")
        assert not errors, errors

        # 1б. Скриншоты ru 1440 светлая: каталог по утверждённым тарифам
        page, errors = ps.new_page(browser, ApprovedMock(), ps.BASE)
        ps.open_plan(page, ps.BASE)
        expect(card(page, "pro")).to_contain_text("150 генераций за 30 дней")
        ps.shot(page, "pricing-ru-1440-light", full=False)
        ps.shot(page, "pricing-ru-1440-light-full")
        card(page, "pro").get_by_role("radio", name="Год").click()
        expect(card(page, "pro")).to_have_attribute("data-plan", "pro_year")
        page.get_by_test_id("plan-compare").scroll_into_view_if_needed()
        ps.shot(page, "pricing-ru-1440-light-pro-year", full=False)
        assert not errors, errors

        # 2. Полный каталог с сервера: «Старт» 790 ₽ / 35 генераций — значения сервера главнее конфига
        page, errors = ps.new_page(browser, CatalogMock(), ps.BASE)
        ps.open_plan(page, ps.BASE)
        expect(card(page, "start")).to_have_attribute("data-source", "api")
        expect(card(page, "start").get_by_test_id("plan-price")).to_have_text(f"790{NB}₽")
        expect(card(page, "start")).to_contain_text("35 генераций за 30 дней")
        expect(card(page, "pro")).to_contain_text("150 генераций за 30 дней")
        expect(card(page, "bureau")).to_have_attribute("data-source", "config")
        assert not errors, errors

        # 2б. users.plan вне каталога (min/max): текущая карточка по paid, PRO не предлагаем оплатить повторно
        check_legacy(browser, ps.BASE, billing=False)

        # 2в. Контракт «тарифы v2»: всё с сервера
        check_v2(browser, ps.BASE, billing=False)
        check_t179(browser, ps.BASE)
        page, errors = ps.new_page(browser, V2Mock(files_ready=True), ps.BASE)
        ps.open_plan(page, ps.BASE)
        expect(card(page, "bureau")).to_contain_text("Общие «Мои файлы» команды")
        expect(card(page, "bureau")).not_to_contain_text("команды — скоро")
        assert not errors, errors

        # 3. Тёмная 1440 и телефон 390 (светлая и тёмная)
        page, errors = ps.new_page(browser, ApprovedMock(), ps.BASE, dark=True)
        ps.open_plan(page, ps.BASE)
        page.get_by_test_id("plan-compare").scroll_into_view_if_needed()
        ps.shot(page, "pricing-ru-1440-dark", full=False)
        assert not errors, errors
        for dark in (False, True):
            page, errors = ps.new_page(browser, ApprovedMock(), ps.BASE, width=390, height=844, dark=dark)
            ps.open_plan(page, ps.BASE)
            page.get_by_test_id("plan-compare").scroll_into_view_if_needed()
            ps.shot(page, f"pricing-ru-390-{'dark' if dark else 'light'}", full=False)
            ps.shot(page, f"pricing-ru-390-{'dark' if dark else 'light'}-full")
            assert not errors, errors

        # 4. en и zh: 1440 и 390
        texts = {
            "en": ("Start", "Bureau", "3 welcome generations on sign-up", "Then 1 generation per month", "STL/STEP download: ₽99 per version",
                   "5 team seats", "750 generations per 30 days, shared team quota", "Pack of 10 generations: ₽290, valid for 12 months from the payment date", "Year",
                   "A year for the price of 10 months", "No auto-renewal", "Shared team “My files” (soon)"),
            "zh": ("入门版", "团队版", "注册赠送 3 次生成", "之后每月 1 次生成", f"STL/STEP 下载：每个版本 99{NB}₽",
                   "团队 5 个席位", "每 30 天 750 次生成，团队共享额度", f"10 次生成包：290{NB}₽，自付款之日起 12 个月内有效", "一年",
                   "一年只需 10 个月的价格", "不自动续费", "团队共享“我的文件”（即将推出）"),
        }
        for lang, dark in (("en", False), ("zh", True)):
            tx = texts[lang]
            for width in (1440, 390):
                page, errors = ps.new_page(browser, ApprovedMock(), ps.BASE, lang=lang, dark=dark, width=width, height=900 if width > 400 else 844)
                ps.open_plan(page, ps.BASE)
                expect(card(page, "start")).to_contain_text(tx[0])
                expect(card(page, "bureau")).to_contain_text(tx[1])
                expect(card(page, "free")).to_contain_text(tx[2])
                expect(card(page, "free")).to_contain_text(tx[3])
                expect(card(page, "free")).to_contain_text(tx[4])
                expect(card(page, "bureau")).to_contain_text(tx[5])
                expect(card(page, "bureau")).to_contain_text(tx[6])
                expect(card(page, "pro")).to_contain_text(tx[7])
                expect(card(page, "bureau")).to_contain_text(tx[11])
                text = page.get_by_test_id("plan-compare").inner_text()
                assert not re.search("[А-Яа-яЁё]", text), text
                no_secrets(page)
                page.get_by_test_id("plan-compare").scroll_into_view_if_needed()
                ps.shot(page, f"pricing-{lang}-{width}-{'dark' if dark else 'light'}", full=False)
                if width == 1440:
                    card(page, "pro").get_by_role("radio", name=tx[8]).click()
                    expect(card(page, "pro")).to_contain_text(tx[9])
                    expect(card(page, "pro")).to_contain_text(tx[10])
                assert not errors, errors

        # 5. Оплата включена (сборка с VITE_BILLING_ENABLED=1, если поднята): кнопка оплаты только у PRO
        if os.environ.get("SITE_E2E_URL_BILLING"):  # в CI на :4174 сборка «Мои файлы», не оплата
            try:
                page, errors = ps.new_page(browser, ps.PlanMock(billing=True), ps.BASE_ON)
                ps.open_plan(page, ps.BASE_ON)
            except Exception as e:  # noqa: BLE001 — сборки с флагом нет: шаг пропускаем
                print("skip billing build:", str(e).splitlines()[0])
            else:
                check_legacy(browser, ps.BASE_ON, billing=True)
                check_v2(browser, ps.BASE_ON, billing=True)
                expect(card(page, "pro").get_by_test_id("plan-pay")).to_be_visible()
                expect(page.get_by_test_id("plan-pay")).to_have_count(1)
                expect(card(page, "start").get_by_test_id("plan-pay-soon")).to_be_visible()
                expect(card(page, "bureau").get_by_test_id("plan-pay-soon")).to_be_visible()
                card(page, "pro").get_by_role("radio", name="Год").click()
                expect(card(page, "pro").get_by_test_id("plan-pay")).to_have_count(0)  # год сервер пока не оплачивает
                expect(card(page, "pro").get_by_test_id("plan-pay-soon")).to_be_visible()
                assert not errors, errors

        browser.close()
    print("OK site_pricing_plans")


if __name__ == "__main__":
    main()
