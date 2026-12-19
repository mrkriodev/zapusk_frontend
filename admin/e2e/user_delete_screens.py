"""Удаление пользователя суперадмином (zapusk api/admin_user_delete.py): кнопка на карточке, окно с превью, блокерами,
основанием, причиной, e-mail и кодом 2FA; после удаления — список с уведомлением.

Мок-API, preview админки:
npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4241 --strictPort &
BASE=http://localhost:4241 python3 admin/e2e/user_delete_screens.py [OUT_DIR]
Скриншоты 1440 и 390, светлая и тёмная тема, ru; en и zh — окно на 1440.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, SUPPORT, install_mocks  # noqa: E402
from ideas2_screens_helpers import ARGS  # noqa: E402
from mock_user_delete import TOTP_OK, install_user_delete  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4241").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/udel_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")


def admin_page(browser, me=ME, width=1440, dark=False, lang="ru"):
    opts = {"viewport": {"width": width, "height": 950 if width > 600 else 844}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if width < 600:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s');localStorage.setItem('zapusk.admin.lang','%s')" % ("dark" if dark else "light", lang))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=me)
    state = {"me": me}
    install_user_delete(page, state)
    return page, errors, state


def wait_ready(page):
    page.wait_for_function("() => !document.querySelector('main')?.textContent.includes('Загрузка…')", timeout=15000)
    page.wait_for_timeout(300)


def no_overflow(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('[role=dialog] p,[role=dialog] span,[role=dialog] h2,[role=dialog] h3,[role=dialog] button,[role=dialog] dt,[role=dialog] dd,[role=dialog] li')]
      .filter(e => e.offsetParent && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, bad
    assert page.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), "горизонтальная прокрутка"


def shot(page, name):
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=False)
    print(OUT / f"{name}.png")


def open_modal(page, uid):
    page.goto(f"{BASE}/users/{uid}")
    wait_ready(page)
    page.get_by_test_id("user-delete").click()
    page.wait_for_selector("[role=dialog] dl")
    page.wait_for_timeout(200)


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)

        # не superadmin: кнопки нет
        page, errors, _ = admin_page(browser, me=SUPPORT)
        page.goto(f"{BASE}/users/u-1001")
        wait_ready(page)
        expect(page.get_by_test_id("user-delete")).to_have_count(0)
        page.context.close()

        for width in (1440, 390):
            for dark in (False, True):
                tag = f"{width}_{'dark' if dark else 'light'}"
                page, errors, state = admin_page(browser, width=width, dark=dark)
                page.goto(f"{BASE}/users/u-1001")
                wait_ready(page)
                expect(page.get_by_test_id("user-delete")).to_be_visible()
                shot(page, f"card_{tag}")

                # блокеры: возврат и активная заявка — кнопка неактивна, ссылка на возвраты
                open_modal(page, "u-1002")
                expect(page.get_by_test_id("udel-blockers")).to_contain_text("643,50")
                expect(page.get_by_test_id("udel-confirm")).to_be_disabled()
                link = page.get_by_role("link", name="Перейти к возвратам")
                assert link.get_attribute("href") == "/billing/refunds?q=m.petrova%40bmstu.ru"
                no_overflow(page)
                shot(page, f"modal_blocked_{tag}")
                page.keyboard.press("Escape")

                # можно удалить: основание «нарушение правил» → предупреждение
                open_modal(page, "u-1001")
                expect(page.get_by_test_id("udel-warnings")).to_be_visible()
                ph = page.get_by_label("Введите e-mail пользователя для подтверждения").get_attribute("placeholder")
                assert ph == "Введите e-mail пользователя" and "@" not in ph, ph   # подсказка — не сама почта
                page.get_by_label("Основание").select_option("rules_violation")
                expect(page.get_by_test_id("udel-basis-warn")).to_have_text("Порядок расчётов при удалении за нарушение правил согласуйте с юристом")
                page.get_by_label("Причина (обязательно)").fill("Спам-рассылка, обращение №512")
                page.get_by_label("Введите e-mail пользователя для подтверждения").fill("wrong@mail.ru")
                page.get_by_label("Код 2FA").fill("000000")
                page.get_by_test_id("udel-confirm").click()
                expect(page.get_by_text("E-mail не совпадает с почтой пользователя").first).to_be_visible()
                assert not state["deletes"], "запрос ушёл с неверным e-mail"
                page.get_by_label("Введите e-mail пользователя для подтверждения").fill("A.Smirnov@rocketlab.ru")
                page.get_by_test_id("udel-confirm").click()
                expect(page.get_by_text("Неверный код подтверждения")).to_be_visible()
                page.get_by_label("Код 2FA").fill(TOTP_OK)
                no_overflow(page)
                page.locator("[role=dialog] .thin-scroll").evaluate("e => { e.scrollTop = e.scrollHeight }")
                page.locator("[role=dialog] input, [role=dialog] textarea").first.evaluate("e => e.blur()")
                shot(page, f"modal_form_{tag}")
                page.get_by_test_id("udel-confirm").click()
                page.wait_for_url(f"{BASE}/users")
                expect(page.get_by_test_id("users-notice")).to_contain_text("Пользователь a.smirnov@rocketlab.ru удалён")
                uid, body = state["deletes"][-1]
                assert uid == "u-1001" and body["basis"] == "rules_violation" and body["totp_code"] == TOTP_OK
                assert body["confirm_email"] == "A.Smirnov@rocketlab.ru" and body["reason"].startswith("Спам")
                wait_ready(page)
                shot(page, f"list_notice_{tag}")

                # администратор — блокер is_admin
                open_modal(page, "u-1004")
                expect(page.get_by_test_id("udel-blockers")).to_contain_text("администратор")
                expect(page.get_by_test_id("udel-confirm")).to_be_disabled()
                assert not errors, errors
                page.context.close()

        for lang, title, warn in (("en", "Delete a.smirnov@rocketlab.ru?", "Agree the settlement"), ("zh", "删除 a.smirnov@rocketlab.ru？", "律师")):
            for dark in (False, True):
                page, errors, _ = admin_page(browser, dark=dark, lang=lang)
                open_modal(page, "u-1001")
                expect(page.get_by_role("dialog")).to_contain_text(title)
                page.locator("[role=dialog] select").select_option("rules_violation")
                expect(page.get_by_test_id("udel-basis-warn")).to_contain_text(warn)
                no_overflow(page)
                shot(page, f"modal_{lang}_1440_{'dark' if dark else 'light'}")
                open_modal(page, "u-1002")
                shot(page, f"modal_blocked_{lang}_1440_{'dark' if dark else 'light'}")
                assert not errors, errors
                page.context.close()
        browser.close()
    print("OK")


if __name__ == "__main__":
    run()
