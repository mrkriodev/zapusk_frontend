"""Hotfix prod после #223: пустой аккаунт (0 объектов) — новый объект открывается, а не стартовая страница.

    BASE=http://localhost:4173 python3 e2e/site_lab_empty_account.py [OUT_DIR]

Дефект: список GET /conversations пришёл пустым до POST /conversations, и Лаборатория при пустом списке показывала
стартовую «У вас пока нет объектов…», хотя адрес уже /lab?conversation=<новый id>. Теперь ?conversation=X открывает X,
даже если X нет в загруженном списке (объект берётся из GET /conversations/X и стоит первым в «Недавних»).
Список в моке «застывший» (stale=True — всегда пустой, как на prod) и обычный (stale=False — с новым объектом).
Проверки (1440 и 390):
  1. Вошедший, 0 объектов: текст в поле главной → «Перейти в Лабораторию» → новый объект: поле ввода с текстом,
     стартовой страницы нет, объект в «Недавних», /chat не уходит; фокус на каталоге, после выбора изделия — в поле.
  2. Гость → окно регистрации → вход в аккаунт с 0 объектов → то же.
  3. Вошедший, 0 объектов: «Новый объект» на стартовой странице → «Создать» → объект открыт.
  4. Прямая ссылка /lab?conversation=<id>, которого нет в списке, — открыт объект.
  smoke #226: во всех путях адрес /lab?conversation=<id>; фокус на первом изделии каталога (activeElement), после выбора —
  в поле; на телефоне название объекта в шапке целиком (18/15 px) или скрыто значком, без многоточия посреди слова.
Скриншоты: OUT_DIR/empty-<сценарий>-<width>.png
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_landing_prompt as slp  # noqa: E402
from site_landing_prompt import NEW, PROMPT, check, conversation, failures, lab_input  # noqa: E402
from site_mock_api import USER, ago  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/lab-empty-account")
OUT.mkdir(parents=True, exist_ok=True)


class EmptyMock(slp.LandingMock):
    """Аккаунт без объектов. stale — список не знает о созданном объекте (как на prod после #223)"""
    stale = True

    def convs(self):
        return [{"id": NEW, "user_id": USER["id"], "title": c.get("title") or "Новый объект", "current_version": 0,
                 "message_count": 0, "created_at": ago(seconds=5), "updated_at": ago(seconds=5)} for c in self.created[:1]]

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", req.url.split("zapusk.io", 1)[1].split("?")[0])
        if path == "/conversations" and req.method == "GET":
            self.log.append((req.method, path, {}, req.headers.get("authorization", "").startswith("Bearer ")))
            items = [] if self.stale else self.convs()
            return self.ok(route, {"items": items, "total": len(items)})
        return super().handle(route)


def stale_mock(stale):
    def make():
        m = EmptyMock()
        m.stale = stale
        return m
    return make


def opened(page, tag, text, *, focus=True):
    """Открыт новый объект: адрес, поле ввода с текстом, стартовой страницы нет, объект в «Недавних», ничего не отправлено"""
    page.wait_for_url(re.compile(rf"/lab\?.*conversation={NEW}"), timeout=15000)
    lab_input(page, text)
    check(page.get_by_test_id("lab-start-new").count() == 0, f"{tag}: стартовой страницы нет")
    check(page.get_by_text("У вас пока нет объектов").count() == 0, f"{tag}: «У вас пока нет объектов» нет")
    if focus:
        expect(page.locator("button[aria-pressed]").first).to_be_focused(timeout=5000)
        # smoke #226: фокус именно на первом изделии каталога (не на «Уточнить» и не на body)
        first = page.locator("button[aria-pressed]").first.inner_text().strip()
        active = page.evaluate("() => { const a = document.activeElement; return a ? [a.tagName, (a.textContent || '').trim(), a.getAttribute('aria-pressed')] : null }")
        check(active and active[0] == "BUTTON" and active[1] == first and active[2] is not None, f"{tag}: фокус на «{first}» ({active})")
        page.keyboard.press("Enter")
        expect(page.locator("#lab-chat-input")).to_be_focused(timeout=10000)
        expect(page.locator("#lab-chat-input")).to_have_value(text)
        check(True, f"{tag}: фокус на каталоге, после выбора изделия — в поле ввода, текст на месте")
    page.wait_for_timeout(600)
    check(conversation(page) == NEW, f"{tag}: открыт новый объект ({page.url})")
    # smoke #226: название объекта в шапке на телефоне — целиком (18 или 15 px, или две строки 15 px по словам) или скрыто значком
    hdr = page.evaluate("""() => { const box = document.querySelector('header [data-header-title]');
        const span = box && box.querySelector(':scope > span:not([data-header-title-icon])');
        if (!box || !span) return null;
        const icon = box.querySelector('[data-header-title-icon]');
        const vis = getComputedStyle(box).visibility !== 'hidden';
        return { text: span.textContent, fit: box.dataset.fit || 'full', visible: vis, whole: span.getBoundingClientRect().right <= box.getBoundingClientRect().right + 0.5,
                 icon: icon ? icon.getAttribute('aria-label') : null, mobile: innerWidth < 1024 }; }""")
    if hdr and hdr["mobile"]:
        ok = (hdr["visible"] and hdr["whole"] and hdr["fit"] in ("full", "small", "two")) or (hdr["fit"] == "none" and not hdr["visible"])
        check(ok and hdr["text"] == "Новый объект", f"{tag}: название в шапке целиком или скрыто ({hdr})")
    check(not page.mock.chat_posts(), f"{tag}: текст не отправлен")
    posts = page.mock.posts("/conversations")
    check(len(posts) == 1 and posts[0][3], f"{tag}: один POST /conversations с Bearer ({len(posts)})")


def in_recent(page, tag, mobile):
    if mobile:
        page.get_by_role("button", name="Открыть панель").first.click()
        page.wait_for_timeout(500)
    expect(page.locator("li .truncate", has_text="Новый объект").locator("visible=true").first).to_be_visible(timeout=10000)
    check(True, f"{tag}: новый объект в «Недавних»")
    if mobile:
        page.get_by_role("button", name="Закрыть панель").first.click()
        page.wait_for_timeout(300)


def run(p):
    for stale in (True, False):
        slp.LandingMock = stale_mock(stale)
        kind = "stale" if stale else "fresh"
        for width in (1440, 390):
            mobile = width < 600
            # 1. Вошедший с 0 объектов: поле главной → новый объект
            tag = f"вошедший {kind} {width}"
            ctx, page = slp.context(p, width=width, authed=True)
            page.goto("/")
            expect(page.get_by_test_id("landing-start")).to_have_text("Перейти в Лабораторию", timeout=20000)
            page.get_by_test_id("landing-prompt").fill(PROMPT)
            page.get_by_test_id("landing-start").click()
            opened(page, tag, PROMPT)
            in_recent(page, tag, mobile)
            page.screenshot(path=str(OUT / f"empty-authed-{kind}-{width}.png"))
            check(not page.errors, f"{tag}: без ошибок JS ({page.errors[:2]})")
            ctx.close()

            # 2. Гость → вход в аккаунт с 0 объектов
            tag = f"гость после входа {kind} {width}"
            ctx, page = slp.context(p, width=width)
            page.goto("/")
            expect(page.get_by_test_id("landing-prompt-form")).to_be_visible(timeout=20000)
            page.get_by_test_id("landing-prompt").fill(PROMPT)
            page.get_by_test_id("landing-start").click()
            dialog = page.get_by_role("dialog")
            expect(dialog.locator("#auth-email")).to_be_visible(timeout=5000)
            if dialog.locator("#auth-name").count():
                dialog.get_by_role("button", name="Войти", exact=True).last.click()
            dialog.locator("#auth-email").fill(USER["email"])
            dialog.locator("#auth-password").fill("secret123")
            dialog.locator("button[type=submit]").click()
            opened(page, tag, PROMPT)
            page.screenshot(path=str(OUT / f"empty-guest-login-{kind}-{width}.png"))
            check(not page.errors, f"{tag}: без ошибок JS ({page.errors[:2]})")
            ctx.close()

        # 3. «Новый объект» на стартовой странице пустого аккаунта
        tag = f"«Новый объект» {kind}"
        ctx, page = slp.context(p, authed=True)
        page.goto("/lab")
        expect(page.get_by_text("У вас пока нет объектов")).to_be_visible(timeout=20000)
        page.get_by_test_id("lab-start-new").click()
        page.get_by_role("dialog").get_by_role("button", name="Создать").click()
        opened(page, tag, "")
        page.screenshot(path=str(OUT / f"empty-new-button-{kind}-1440.png"))
        check(not page.errors, f"{tag}: без ошибок JS ({page.errors[:2]})")
        ctx.close()

    # 4. Прямая ссылка на объект, которого нет в списке (список пуст)
    slp.LandingMock = stale_mock(True)
    ctx, page = slp.context(p, authed=True)
    page.mock.created.append({"title": "Новый объект"})
    page.goto(f"/lab?conversation={NEW}")
    lab_input(page, "")
    check(page.get_by_test_id("lab-start-new").count() == 0 and conversation(page) == NEW, "прямая ссылка: объект вне списка открыт")
    check(not page.errors, f"прямая ссылка: без ошибок JS ({page.errors[:2]})")
    ctx.close()
    if slp._browser:
        slp._browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        run(p)
    if failures:
        print(f"\n{len(failures)} FAIL")
        sys.exit(1)
    print("\nALL OK")
