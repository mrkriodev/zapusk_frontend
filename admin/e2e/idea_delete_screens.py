"""Удаление идеи в админке (zapusk api/ideas.py::delete_idea): кнопка «Удалить» в карточке, окно с тем, что удалится,
причиной и кодом 2FA; без 2FA — подсказка «включите 2FA»; после удаления — список идей с уведомлением.

Мок-API, preview админки:
npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4241 --strictPort &
BASE=http://localhost:4241 python3 admin/e2e/idea_delete_screens.py [OUT_DIR]
Скриншоты 1440 и 390, светлая и тёмная тема, ru; en и zh — окно на 1440.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_ideas  # noqa: E402
from mock_api import ME, SUPPORT, install_mocks  # noqa: E402
from ideas2_screens_helpers import ARGS  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4241").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/idel_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")


def admin_page(browser, me=ME, width=1440, dark=False, lang="ru"):
    mock_ideas.reset()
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
    return page, errors


def wait_ready(page):
    page.wait_for_function("() => !document.querySelector('main')?.textContent.includes('Загрузка…')", timeout=15000)
    page.wait_for_timeout(300)


def no_overflow(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('[role=dialog] p,[role=dialog] span,[role=dialog] h2,[role=dialog] h3,[role=dialog] button,[role=dialog] dt,[role=dialog] dd')]
      .filter(e => e.offsetParent && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, bad
    assert page.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), "горизонтальная прокрутка"


def shot(page, name):
    page.mouse.move(2, 2)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=False)
    print(OUT / f"{name}.png")


def open_modal(page, iid="idea-41"):
    page.goto(f"{BASE}/ideas/{iid}")
    wait_ready(page)
    page.get_by_test_id("idea-delete").click()
    page.wait_for_selector("[role=dialog] dl")
    page.wait_for_timeout(200)


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)

        for width in (1440, 390):
            for dark in (False, True):
                tag = f"{width}_{'dark' if dark else 'light'}"
                page, errors = admin_page(browser, width=width, dark=dark)
                page.goto(f"{BASE}/ideas/idea-41")
                wait_ready(page)
                expect(page.get_by_test_id("idea-delete")).to_be_visible()
                shot(page, f"card_{tag}")

                open_modal(page)
                dlg = page.get_by_role("dialog")
                expect(dlg).to_contain_text("Удалить идею №41?")
                expect(dlg).to_contain_text("Вложение")
                expect(page.get_by_test_id("idel-merged")).to_contain_text("(1)")
                page.get_by_test_id("idel-confirm").click()
                expect(page.get_by_text("Укажите причину: от 3 до 500 символов")).to_be_visible()
                assert not mock_ideas.STATE.get("deletes"), "запрос ушёл без причины"
                page.get_by_label("Причина (обязательно)").fill("Спам, жалоба автора №17")
                page.get_by_label("Код 2FA").fill("000000")
                page.get_by_test_id("idel-confirm").click()
                expect(page.get_by_text("Неверный код подтверждения")).to_be_visible()
                page.get_by_label("Код 2FA").fill("123456")
                page.locator("[role=dialog] input, [role=dialog] textarea").first.evaluate("e => e.blur()")
                no_overflow(page)
                page.locator("[role=dialog] .thin-scroll").evaluate("e => { e.scrollTop = 0 }")
                shot(page, f"modal_{tag}")
                page.get_by_test_id("idel-confirm").click()
                page.wait_for_url(f"{BASE}/ideas")
                expect(page.get_by_test_id("ideas-notice")).to_contain_text("Идея №41 удалена")
                iid, body = mock_ideas.STATE["deletes"][-1]
                assert iid == "idea-41" and body == {"reason": "Спам, жалоба автора №17", "totp_code": "123456"}, body
                wait_ready(page)
                expect(page.locator("main")).not_to_contain_text("Расчёт теплового потока в сопле по сечениям")
                shot(page, f"list_notice_{tag}")
                assert not errors, errors
                page.context.close()

                # поддержка без 2FA: подсказка, кнопка неактивна
                page, errors = admin_page(browser, me=SUPPORT, width=width, dark=dark)
                mock_ideas.STATE["no_totp"] = {SUPPORT["user_id"]}
                open_modal(page, "idea-43")
                expect(page.get_by_test_id("idel-no2fa")).to_contain_text("Включите 2FA")
                expect(page.get_by_test_id("idel-confirm")).to_be_disabled()
                no_overflow(page)
                shot(page, f"modal_no2fa_{tag}")
                assert not errors, errors
                page.context.close()

        for lang, title in (("en", "Delete idea #41?"), ("zh", "删除第41号创意？")):
            page, errors = admin_page(browser, lang=lang)
            open_modal(page)
            expect(page.get_by_role("dialog")).to_contain_text(title)
            no_overflow(page)
            shot(page, f"modal_{lang}_1440_light")
            assert not errors, errors
            page.context.close()
        browser.close()
    print("OK")


if __name__ == "__main__":
    run()
