"""Ссылка на объект, которого нет (удалён, чужой): GET /conversations/X = 404 → стартовая /lab и «Объект не найден».

    BASE=http://localhost:4173 python3 e2e/site_lab_not_found.py [OUT_DIR]

Проверки (1440 и 390, ru и en): адрес без ?conversation, стартовая страница с кнопкой «Новый объект», уведомление
role=status «Объект не найден» / «Object not found»; поля ввода нет, /chat не уходит. Аккаунт с объектами и пустой.
Открыли другой объект — уведомление снято. Смена языка в шапке на лету (RU → EN → 中 → RU) — уведомление
остаётся; ушли на другую страницу и вернулись — снято. Скриншоты: OUT_DIR/not-found-<lang>-<width>.png
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_landing_prompt as slp  # noqa: E402
import site_lab_empty_account as empty  # noqa: E402
from site_landing_prompt import check, conversation, failures  # noqa: E402
from site_trial_free import CONV  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/lab-not-found")
OUT.mkdir(parents=True, exist_ok=True)
GONE = "c-gone"
TEXT = {"ru": "Объект не найден", "en": "Object not found"}


def with_404(base):
    class Gone(base):
        def handle(self, route):
            path = re.sub(r"^/api", "", route.request.url.split("zapusk.io", 1)[1].split("?")[0])
            if path.startswith(f"/conversations/{GONE}"):
                self.log.append((route.request.method, path, {}, True))
                return self.err(route, 404, "not_found", "Conversation not found")
            return super().handle(route)
    return Gone


def run(p):
    landing_mock = slp.LandingMock
    for kind, base in (("objects", landing_mock), ("empty", empty.EmptyMock)):
        slp.LandingMock = with_404(base)
        for lang in ("ru", "en"):
            for width in (1440, 390):
                tag = f"{kind} {lang} {width}"
                ctx, page = slp.context(p, width=width, lang=lang, authed=True)
                page.goto(f"/lab?conversation={GONE}")
                note = page.get_by_test_id("lab-not-found")
                expect(note).to_have_text(TEXT[lang], timeout=15000)
                check(note.get_attribute("role") == "status", f"{tag}: уведомление role=status")
                expect(page.get_by_test_id("lab-start-new")).to_be_visible()
                page.wait_for_timeout(500)
                check(conversation(page) is None, f"{tag}: адрес без ?conversation ({page.url})")
                check(page.locator("#lab-chat-input").count() == 0, f"{tag}: поля ввода нет — стартовая страница")
                check(not [e for e in page.mock.log if e[1].endswith("/chat")], f"{tag}: /chat не уходит")
                if lang == "ru":
                    # Смена языка на лету (smoke #229): дерево пересоздаётся, уведомление остаётся — RU → EN → 中 → RU
                    lang_btn = page.locator("header [data-header-actions] button[aria-label*='Язык'], header [data-header-actions] button[aria-label*='language'], header [data-header-actions] button[aria-label*='语言']")
                    for expect_text, code in (("Object not found", "en"), ("未找到对象", "zh"), ("Объект не найден", "ru")):
                        lang_btn.first.click()
                        page.wait_for_function("c => document.documentElement.lang === c || localStorage.getItem('zapusk.lang') === c", arg=code, timeout=5000)
                        expect(page.get_by_test_id("lab-not-found")).to_have_text(expect_text, timeout=5000)
                        check(True, f"{tag}: после смены языка на {code} уведомление на месте")
                        if code == "en" and kind == "objects":
                            page.screenshot(path=str(OUT / f"not-found-lang-en-{width}.png"))
                    check(conversation(page) is None and page.get_by_test_id("lab-start-new").is_visible(), f"{tag}: после смены языка — стартовая")
                if kind == "empty" and lang == "ru":
                    # Ушли со страницы и вернулись — уведомления нет
                    if width < 600:
                        page.get_by_role("button", name="Открыть панель").first.click()
                        page.wait_for_timeout(500)
                    page.get_by_role("link", name="Моделплейс").locator("visible=true").first.click()
                    page.wait_for_url(re.compile(r"/modelplace"), timeout=15000)
                    # Моделплейс — отдельный чанк: пока грузится, на экране ещё Лаборатория
                    expect(page.get_by_test_id("lab-start-new")).to_have_count(0, timeout=15000)
                    page.go_back()
                    expect(page.get_by_test_id("lab-start-new")).to_be_visible(timeout=15000)
                    page.wait_for_timeout(300)
                    check(page.get_by_test_id("lab-not-found").count() == 0, f"{tag}: ушли и вернулись — уведомления нет")
                if kind == "objects" and lang == "ru":
                    page.screenshot(path=str(OUT / f"not-found-{lang}-{width}.png"))
                    # Открыли существующий объект — уведомления нет
                    # Открыли существующий объект из «Недавних» (без перезагрузки) — уведомление снято
                    if width < 600:
                        page.get_by_role("button", name="Открыть панель").first.click()
                        page.wait_for_timeout(500)
                    page.locator("li .truncate").locator("visible=true").first.click()
                    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
                    check(conversation(page) == CONV, f"{tag}: открыт объект из «Недавних» ({page.url})")
                    if width < 600:
                        page.get_by_role("button", name="Открыть панель").first.click()
                        page.wait_for_timeout(500)
                    page.get_by_role("link", name="Лаборатория").locator("visible=true").first.click()
                    expect(page.get_by_test_id("lab-start-new")).to_be_visible(timeout=15000)
                    check(page.get_by_test_id("lab-not-found").count() == 0, f"{tag}: после другого объекта уведомления нет")
                elif lang == "en" and width == 1440:
                    page.screenshot(path=str(OUT / f"not-found-{kind}-en-1440.png"))
                check(not page.errors, f"{tag}: без ошибок JS ({page.errors[:2]})")
                ctx.close()
    slp.LandingMock = landing_mock
    if slp._browser:
        slp._browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        run(p)
    if failures:
        print(f"\n{len(failures)} FAIL")
        sys.exit(1)
    print("\nALL OK")
