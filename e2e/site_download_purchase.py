"""Тарифы v2 (backend PR #131): на FREE версию модели можно купить для скачивания — «Купить за 99 ₽».

    npm run build && npx vite preview --port 4173 &
    VITE_BILLING_ENABLED=1 npx vite build --outDir dist-billing && npx vite preview --outDir dist-billing --port 4174 &
    SITE_E2E_URL=http://localhost:4173 SITE_E2E_URL_BILLING=http://localhost:4174 python3 e2e/site_download_purchase.py [OUT_DIR]

Сценарии:
1. Сборка без флага оплаты: кнопки покупки нет, только «На тарифе FREE — только просмотр».
2. Сборка с флагом, billing_enabled: «Мои объекты» — «Купить за 99 ₽», тело POST {product: model_download, conversation_id,
   version}, тестовая оплата, затем «Скачать STL/STEP» этой версии.
3. Версия уже куплена (409 already_purchased) — сразу кнопки скачивания; скачивание в тарифе (409 download_included).
4. billing_enabled=false или старый ответ без download_purchase — кнопки нет.
5. en и zh, тёмная тема, телефон 390 — скриншоты.
Без SITE_E2E_URL_BILLING выполняется только п. 1 (в CI на :4174 сборка «Мои файлы»).
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_studio_mock import PlanMock  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL", os.environ.get("BASE", "http://localhost:4173")).rstrip("/")
BASE_ON = os.environ.get("SITE_E2E_URL_BILLING", "").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
TITLE = "Камера сгорания ЖРД 2 кН"
NB = "\u00a0"
FREE = {**USER, "plan": "FREE", "studio": {"lightweight_only": True, "can_download": False}}
PURCHASE = {"product": "model_download", "plan": "free", "price_rub": 99, "currency": "RUB", "per": "model_version",
            "formats": ["stl", "step"], "repeat_free": True}


class BuyMock(PlanMock):
    """GET /account/plans (v2), POST /billing/payments (model_download), мок-оплата; после оплаты версия скачивается."""

    def __init__(self, billing=True, purchase=True, conflict=None):
        super().__init__(FREE, deny_download=True)
        self.billing = billing
        self.purchase = purchase
        self.conflict = conflict  # already_purchased | download_included
        self.bodies = []

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        if path == "/account/plans":
            data = {"plans": [], "current": "free", "paid_plan": "pro", "billing_enabled": self.billing,
                    "provider": "mock" if self.billing else None}
            if self.purchase:
                data.update(addons=[], welcome_generations=3, download_purchase=PURCHASE)
            return self.ok(route, data)
        if path == "/billing/payments" and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            self.bodies.append(body)
            if self.conflict:
                self.deny_download = False
                return self.err(route, 409, self.conflict)
            return self.ok(route, {"id": "pay-dl-1", "product": "model_download", "plan": None, "periods": None,
                                   "cad_id": f"cad-{body.get('conversation_id')}-{body.get('version')}", "quantity": 1,
                                   "amount_rub": 99, "currency": "RUB", "period_days": None, "provider": "mock",
                                   "status": "pending", "created_at": None, "paid_at": None, "plan_applied": False,
                                   "confirmation_url": None}, status=201)
        m = re.fullmatch(r"/billing/mock/payments/([^/]+)/complete", path)
        if m and req.method == "POST":
            self.deny_download = False  # версия куплена: дальше скачивается без ограничений
            return self.ok(route, {"ok": True, "status": "succeeded", "changed": True, "plan_applied": False})
        return super().handle(route)


def new_page(browser, base, mock, width=1440, height=900, dark=False, lang="ru"):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow",
                              accept_downloads=True)
    init = f"localStorage.setItem('zapusk.lang','{lang}');"
    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(FREE, ensure_ascii=False)
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(base + "/profile")
    return page, errors


def card(page):
    c = page.locator("div.group").filter(has=page.get_by_test_id("plan-download-note")).first
    expect(c).to_be_visible(timeout=15000)
    return c


def main_card(page):
    c = page.locator("div.group").filter(has=page.get_by_role("button", name=f"Открыть объект «{TITLE}» в Лаборатории").first)
    expect(c).to_be_visible(timeout=15000)
    return c


def shot(page, locator, name):
    page.wait_for_timeout(800)
    locator.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)

        # 1. Без флага оплаты — кнопки покупки нет
        page, errors = new_page(browser, BASE, BuyMock())
        c = main_card(page)
        expect(c.get_by_test_id("plan-download-note")).to_contain_text("На тарифе FREE — только просмотр.")
        expect(c.get_by_role("link", name="Скачивание — на тарифах Старт, PRO и Бюро")).to_be_visible()
        expect(page.get_by_test_id("download-buy")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 1: без флага оплаты кнопки нет")

        if not BASE_ON:
            print("skip billing build: SITE_E2E_URL_BILLING не задан")
            browser.close()
            print("OK site_download_purchase")
            return

        # 2. Покупка версии: тело POST, мок-оплата, скачивание STL и STEP
        mock = BuyMock()
        page, errors = new_page(browser, BASE_ON, mock)
        c = main_card(page)
        buy = c.get_by_test_id("download-buy")
        expect(buy).to_have_text(f"Купить за 99{NB}₽")
        expect(c.get_by_test_id("download-purchase")).to_contain_text("STL и STEP этой версии, повторное скачивание бесплатно")
        shot(page, c, "download-buy-ru-1440-light")
        buy.click()
        expect(c.get_by_test_id("download-buy-finish")).to_be_visible()
        assert mock.bodies == [{"product": "model_download", "conversation_id": mock.convs()[0]["id"], "version": mock.convs()[0]["current_version"]}], mock.bodies
        c.get_by_test_id("download-buy-finish").click()
        expect(c.get_by_test_id("download-purchased")).to_contain_text("Оплата прошла. Версия куплена — скачивание бесплатно.")
        with page.expect_download() as dl:
            c.get_by_test_id("download-purchased-stl").click()
        assert dl.value.suggested_filename.endswith(".stl"), dl.value.suggested_filename
        with page.expect_download() as dl:
            c.get_by_test_id("download-purchased-step").click()
        assert dl.value.suggested_filename.endswith(".step"), dl.value.suggested_filename
        shot(page, c, "download-bought-ru-1440-light")
        assert not errors, errors
        page.context.close()
        print("OK 2: покупка и скачивание")

        # 3. Уже куплено / входит в тариф
        for code, text in (("already_purchased", "Эта версия уже куплена — скачивание бесплатно."),
                           ("download_included", "Скачивание входит в ваш тариф.")):
            page, errors = new_page(browser, BASE_ON, BuyMock(conflict=code))
            c = main_card(page)
            c.get_by_test_id("download-buy").click()
            expect(c.get_by_test_id("download-purchased")).to_contain_text(text)
            with page.expect_download() as dl:
                c.get_by_test_id("download-purchased-stl").click()
            assert dl.value.suggested_filename.endswith(".stl")
            assert not errors, errors
            page.context.close()
        print("OK 3: 409 already_purchased и download_included")

        # 4. Оплата выключена на сервере или старый ответ — кнопки нет
        for mock in (BuyMock(billing=False), BuyMock(purchase=False)):
            page, errors = new_page(browser, BASE_ON, mock)
            main_card(page)
            page.wait_for_timeout(500)
            expect(page.get_by_test_id("download-buy")).to_have_count(0)
            assert not errors, errors
            page.context.close()
        print("OK 4: без billing_enabled / download_purchase кнопки нет")

        # 5. en, zh, тёмная, телефон
        for lang, dark, width, label, price in (("en", False, 1440, "Buy for", "₽99"), ("zh", True, 390, "以", f"99{NB}₽"),
                                               ("ru", True, 390, "Купить за", f"99{NB}₽")):
            page, errors = new_page(browser, BASE_ON, BuyMock(), width=width, height=900 if width > 400 else 844, dark=dark, lang=lang)
            c = card(page)
            expect(c.get_by_test_id("download-buy")).to_contain_text(label)
            expect(c.get_by_test_id("download-buy")).to_contain_text(price)
            if lang != "ru":
                assert not re.search("[А-Яа-яЁё]", c.get_by_test_id("download-purchase").inner_text())
            shot(page, c, f"download-buy-{lang}-{width}-{'dark' if dark else 'light'}")
            assert not errors, errors
            page.context.close()
        print("OK 5: en/zh, тёмная, 390")

        browser.close()
    print("OK site_download_purchase")


if __name__ == "__main__":
    main()
