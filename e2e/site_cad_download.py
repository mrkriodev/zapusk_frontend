"""Скачивание файлов модели (STL, STEP, 3MF): «Готовим файл…», затем «Скачиваем…» с ходом, защита от второго нажатия, обрыв и «Повторить».

    npx vite build && npx vite preview --port 4173 &
    BASE=http://localhost:4173 python3 e2e/site_cad_download.py [OUT_DIR]

Сценарии (только моки, без сервера):
1. Медленный ответ (сервер держит запрос): «Скачать STL» в «Моих объектах» → «Готовим файл…», aria-busy, повторные
   нажатия не шлют второй запрос; в окне 3D кнопка того же файла тоже занята; после ответа — один файл, кнопка прежняя.
2. Медленная отдача с Content-Length: процент и полоска хода; без Content-Length — мегабайты. Снимки 1440 и 390.
3. Обрыв на середине: «Связь прервалась, файл не скачан.» и «Повторить»; повтор скачивает файл.
4. Ответы 404, 403 plan_required и прочий 403: свой текст, кнопка снова доступна.
5. en и zh: «Preparing file…» → «Downloading… 50%», «正在准备文件…» → «正在下载… 50%».
6. Сжатый ответ: после Content-Length (или сразу при видимом Content-Encoding) — мегабайты, файл целый.
   (Playwright не распаковывает подменённые ответы, поэтому сжатие моделирует поток в fetch: длина сжатая, байты — распакованные.)
7. 401 с токеном: выход и окно входа. 8. 403 legal_reaccept_required: окно согласий.
9. Смена аккаунта посреди скачивания: старый запрос не сохраняет файл и не затирает новое скачивание.
10. Сжатый STEP с X-File-Size: процент от размера после распаковки; тело короче — обрыв.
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

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=10_000)  # медленная машина CI: ожидания по умолчанию 5 с мало
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
TITLE = "Камера сгорания ЖРД 2 кН"
PRO = {**USER, "plan": "PRO", "studio": {"lightweight_only": False, "can_download": True, "enforce": False}}

# Медленная отдача файла: fetch страницы для …/cad/{v}/download?format=stl|step|3mf отдаёт поток кусками по window.__dl
# (size байт, chunks кусков, delay мс; pauseAt — ждать window.__dlGo; breakAt — оборвать; length — Content-Length)
SLOW_FETCH = """
(() => {
  const orig = window.fetch.bind(window);
  window.__dlCalls = 0;
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    const cfg = window.__dl;
    if (!cfg || !/\\/cad\\/\\d+\\/download\\?format=(stl|step|3mf)/.test(url)) return orig(input, init);
    window.__dlCalls += 1;
    let i = 0;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const stream = new ReadableStream({
      async pull(c) {
        await wait(cfg.delay);
        if (cfg.pauseAt === i) while (!window.__dlGo) await wait(50);
        if (cfg.breakAt === i) { c.error(new TypeError('network error')); return; }
        if (i >= cfg.chunks) { c.close(); return; }
        c.enqueue(new Uint8Array(cfg.size).fill(65));
        i += 1;
      },
    });
    const headers = { 'Content-Type': 'model/stl', 'Content-Disposition': 'attachment; filename="engine_v3.stl"' };
    // length: true — точная длина; число — длина сжатого тела (как при Content-Encoding: gzip, байтов придёт больше)
    if (cfg.length) headers['Content-Length'] = String(cfg.length === true ? cfg.size * cfg.chunks : cfg.length);
    if (cfg.encoding) headers['Content-Encoding'] = cfg.encoding;
    if (cfg.fileSize) headers['X-File-Size'] = String(cfg.fileSize);
    return new Response(stream, { status: 200, headers });
  };
})();
"""


class HoldMock(PlanMock):
    """первый download?format=… держится до release() — как сервер, который долго не отвечает;
    остальные (например, загрузка модели в окно 3D) отдаются сразу"""

    def __init__(self, user, status=200, code="not_found"):
        super().__init__(user)
        self.code = code
        self.login_user = user
        self.hold = False
        self.held = []
        self.status = status
        self.downloads = 0

    def handle(self, route):
        url = route.request.url
        if re.search(r"/auth/login$", url) and route.request.method == "POST":
            return self.handle_login(route)
        if re.search(r"/cad/\d+/download\?format=(stl|step|3mf)", url):
            self.downloads += 1
            if self.status != 200:
                return self.err(route, self.status, self.code, "download refused")
            if self.hold and not self.held:
                self.held.append(route)
                return None
        return super().handle(route)

    def handle_login(self, route):
        return self.ok(route, {"token": "site-token-2", "expires_at": "2099-01-01T00:00:00Z", "user": self.login_user, "claimed_conversations": 0})

    def release(self):
        held, self.held = self.held, []
        for route in held:
            route.fulfill(status=200, body=self.stl, headers={"Content-Type": "model/stl", "Content-Disposition": 'attachment; filename="engine_v3.stl"',
                                                              "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "Content-Disposition"})


def new_page(browser, mock, width=1440, height=900, dark=False, lang="ru", slow=False):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", accept_downloads=True,
                              device_scale_factor=2 if width < 500 else 1)
    init = f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(PRO, ensure_ascii=False)
    ctx.add_init_script(init)
    if slow:
        ctx.add_init_script(SLOW_FETCH)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/profile")
    expect(page.locator("[data-cad-download=stl]").first).to_be_visible(timeout=30000)
    return page, errors


def card(page):
    return page.locator("div.group").filter(has=page.get_by_role("button", name=re.compile(f"«{TITLE}»")).first)


def stl_button(page):
    return card(page).locator("[data-cad-download=stl]")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)

        # 1. Сервер долго не отвечает: «Готовим файл…», второй клик не шлёт запрос, окно 3D видит то же скачивание
        mock = HoldMock(PRO)
        page, errors = new_page(browser, mock)
        btn = stl_button(page)
        expect(btn).to_have_text("Скачать STL")
        mock.hold = True
        downloads = []
        page.on("download", lambda d: downloads.append(d))
        btn.click()
        expect(btn).to_have_text("Готовим файл…")
        expect(btn).to_have_attribute("aria-busy", "true")
        expect(btn).to_have_attribute("aria-disabled", "true")
        expect(btn).to_be_focused()
        btn.click(force=True)
        btn.press("Enter")
        page.wait_for_timeout(400)
        assert mock.downloads == 1, mock.downloads
        # окно 3D: кнопка «Скачать STL» того же файла занята, нажатие не начинает второе скачивание
        card(page).get_by_role("button", name=re.compile("Просмотр 3D|3D")).first.click()
        dlg = page.get_by_role("dialog")
        expect(dlg.get_by_text("Габариты")).to_be_visible(timeout=20000)
        dl_in_viewer = dlg.locator("[data-cad-download=stl]")
        expect(dl_in_viewer).to_have_attribute("aria-busy", "true")
        before = mock.downloads  # +1 — загрузка модели в окно 3D
        dl_in_viewer.click(force=True)
        page.wait_for_timeout(300)
        assert mock.downloads == before, (before, mock.downloads)
        expect(dlg.locator("[data-cad-download=step]")).to_have_text("Скачать STEP")
        with page.expect_download() as d:
            mock.release()
        assert d.value.suggested_filename == "engine_v3.stl", d.value.suggested_filename
        expect(dl_in_viewer).to_have_text("Скачать STL")
        expect(dl_in_viewer).not_to_have_attribute("aria-busy", "true")
        page.wait_for_timeout(500)
        assert len(downloads) == 1, len(downloads)
        assert not errors, errors
        page.context.close()
        print("OK 1: медленный ответ — «Готовим файл…», один запрос, общее состояние с окном 3D")

        # 2. Ход по Content-Length (процент, полоска), без него — мегабайты; снимки компьютер и телефон
        for width, height, dark in ((1440, 900, False), (390, 844, True)):
            mock = HoldMock(PRO)
            page, errors = new_page(browser, mock, width, height, dark, slow=True)
            page.evaluate("() => { window.__dl = { size: 1048576, chunks: 4, delay: 30, pauseAt: 2, length: true }; }")
            btn = stl_button(page)
            btn.scroll_into_view_if_needed()
            btn.click()
            expect(btn).to_have_text("Скачиваем… 50 %", timeout=10000)
            bar = btn.locator("[data-download-bar] > span")
            expect(bar).to_have_attribute("style", re.compile(r"width: 50%"))
            page.wait_for_timeout(300)
            card(page).screenshot(path=str(OUT / f"cad_download_progress_{width}_{'dark' if dark else 'light'}.png"))
            with page.expect_download() as d:
                page.evaluate("() => { window.__dlGo = true; }")
            assert d.value.suggested_filename == "engine_v3.stl"
            assert Path(d.value.path()).stat().st_size == 4 * 1048576
            expect(btn).to_have_text("Скачать STL")
            assert page.evaluate("() => window.__dlCalls") == 1
            assert not errors, errors
            page.context.close()
        mock = HoldMock(PRO)
        page, errors = new_page(browser, mock, slow=True)
        page.evaluate("() => { window.__dl = { size: 1048576, chunks: 4, delay: 30, pauseAt: 3, length: false }; }")
        btn = stl_button(page)
        btn.click()
        expect(btn).to_have_text("Скачиваем… 3 МБ", timeout=10000)
        expect(btn.locator("[data-download-bar]")).to_have_count(0)
        with page.expect_download():
            page.evaluate("() => { window.__dlGo = true; }")
        assert not errors, errors
        page.context.close()
        print("OK 2: процент и полоска по Content-Length, без него — мегабайты; снимки 1440 и 390")

        # 3. Обрыв на середине: текст и «Повторить», повтор скачивает
        mock = HoldMock(PRO)
        page, errors = new_page(browser, mock, slow=True)
        page.evaluate("() => { window.__dl = { size: 524288, chunks: 4, delay: 30, breakAt: 2, length: true }; }")
        btn = stl_button(page)
        btn.click()
        alert = card(page).get_by_role("alert")
        expect(alert).to_contain_text("Связь прервалась, файл не скачан.", timeout=10000)
        expect(btn).to_have_text("Скачать STL")
        expect(btn).not_to_have_attribute("aria-busy", "true")
        card(page).screenshot(path=str(OUT / "cad_download_error_1440_light.png"))
        page.evaluate("() => { window.__dl = { size: 524288, chunks: 4, delay: 20, pauseAt: 2, length: true }; }")
        # «Повторить» с клавиатуры: кнопка «Повторить» исчезает, фокус — на кнопке скачивания
        alert.get_by_role("button", name="Повторить").focus()
        page.keyboard.press("Enter")
        expect(btn).to_have_text("Скачиваем… 50 %", timeout=10000)
        expect(btn).to_be_focused()
        with page.expect_download() as d:
            page.evaluate("() => { window.__dlGo = true; }")
        assert Path(d.value.path()).stat().st_size == 4 * 524288
        expect(btn).to_be_focused()
        expect(alert).to_have_count(0)
        assert page.evaluate("() => window.__dlCalls") == 2
        assert not errors, errors
        page.context.close()
        print("OK 3: обрыв — «Связь прервалась», «Повторить» скачивает файл, фокус остаётся на кнопке")

        # 4. 404 и 403 — понятный текст, кнопка снова доступна
        for status, code, text in ((404, "not_found", "Файла этой версии нет на сервере."),
                                   (403, "plan_required", "Скачивание недоступно на тарифе FREE"),
                                   (403, "forbidden", "Нет доступа к этому файлу.")):
            mock = HoldMock(PRO, status=status, code=code)
            page, errors = new_page(browser, mock)
            btn = stl_button(page)
            btn.click()
            expect(card(page).get_by_role("alert")).to_contain_text(text)
            expect(btn).to_be_enabled()
            expect(btn).not_to_have_attribute("aria-busy", "true")
            assert not errors, errors
            page.context.close()
        print("OK 4: 404, 403 plan_required и прочий 403 — свой текст")

        # 5. en и zh
        for lang, idle, busy in (("en", "Download STL", "Preparing file…"), ("zh", None, "正在准备文件…")):
            mock = HoldMock(PRO)
            mock.hold = True
            page, errors = new_page(browser, mock, lang=lang)
            btn = card(page).locator("[data-cad-download=stl]") if lang == "ru" else page.locator("[data-cad-download=stl]").first
            if idle:
                expect(btn).to_have_text(idle)
            btn.click()
            expect(btn).to_have_text(busy)
            mock.release()
            assert not errors, errors
            page.context.close()
        for lang, text in (("en", "Downloading… 50%"), ("zh", "正在下载… 50%")):
            page, errors = new_page(browser, HoldMock(PRO), lang=lang, slow=True)
            page.evaluate("() => { window.__dl = { size: 1048576, chunks: 4, delay: 30, pauseAt: 2, length: true }; }")
            btn = page.locator("[data-cad-download=stl]").first
            btn.click()
            expect(btn).to_have_text(text, timeout=10000)
            assert not errors, errors
            page.context.close()
        print("OK 5: en и zh")

        # 6. Сжатый ответ (Content-Encoding: gzip): Content-Length — длина сжатого тела, распакованных байтов больше.
        #    После Content-Length (или сразу, если заголовок кодировки виден) — мегабайты, без застревания на 99 %
        MB = 1048576
        for encoding in (None, "gzip"):
            page, errors = new_page(browser, HoldMock(PRO), slow=True)
            cfg = {"size": MB, "chunks": 6, "delay": 30, "pauseAt": 3, "length": MB}
            if encoding:
                cfg["encoding"] = encoding
            page.evaluate(f"() => {{ window.__dl = {json.dumps(cfg)}; }}")
            btn = stl_button(page)
            btn.click()
            expect(btn).to_have_text("Скачиваем… 3 МБ", timeout=10000)
            expect(btn.locator("[data-download-bar]")).to_have_count(0)
            with page.expect_download() as d:
                page.evaluate("() => { window.__dlGo = true; }")
            assert Path(d.value.path()).stat().st_size == 6 * MB
            expect(btn).to_have_text("Скачать STL")
            expect(card(page).get_by_role("alert")).to_have_count(0)
            assert not errors, errors
            page.context.close()
        print("OK 6: сжатый ответ — мегабайты после Content-Length, без застревания на 99 %")

        # 7. 401 с токеном: выход из аккаунта и окно входа (как у остальных запросов), без текста на кнопке
        mock = HoldMock(PRO, status=401, code="auth_expired")
        page, errors = new_page(browser, mock)
        stl_button(page).click()
        expect(page.locator("[aria-labelledby=auth-title]")).to_be_visible(timeout=10000)
        page.wait_for_function("() => !localStorage.getItem('zapusk.authToken')", timeout=10000)
        expect(page.locator("[data-download-error]")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 7: 401 — выход и окно входа")

        # 8. 403 legal_reaccept_required: окно повторного принятия документов, тарифного текста нет
        mock = HoldMock(PRO, status=403, code="legal_reaccept_required")
        page, errors = new_page(browser, mock)
        btn = stl_button(page)
        btn.click()
        expect(page.get_by_test_id("legal-reaccept").get_by_role("dialog")).to_be_visible(timeout=10000)
        expect(page.locator("[data-download-error]")).to_have_count(0)
        expect(page.get_by_text("Скачивание недоступно на тарифе FREE")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 8: 403 legal_reaccept_required — окно согласий")

        # 9. Смена аккаунта посреди скачивания: старый запрос (поток не прерывается) не сохраняет файл и не затирает
        #    состояние нового скачивания того же файла
        mock = HoldMock(PRO)
        page, errors = new_page(browser, mock, slow=True)
        page.evaluate("() => { window.__dl = { size: 524288, chunks: 4, delay: 30, pauseAt: 2, length: true }; }")
        downloads = []
        page.on("download", lambda d: downloads.append(d))
        btn = stl_button(page)
        btn.click()
        expect(btn).to_have_text("Скачиваем… 50 %", timeout=10000)
        out = page.get_by_role("button", name="Выйти", exact=True)
        out.scroll_into_view_if_needed()
        out.click()
        page.wait_for_function("() => !localStorage.getItem('zapusk.authToken')", timeout=10000)
        # гостю на /profile окно входа открывается само; входим снова тем же пользователем
        auth = page.get_by_role("dialog").filter(has=page.locator("#auth-title"))
        expect(auth.locator("#auth-password")).to_be_visible(timeout=10000)
        page.wait_for_timeout(500)
        if auth.get_by_text("Уже есть аккаунт?").count():  # окно гостя открывается на регистрации
            auth.get_by_role("button", name="Войти", exact=True).last.click()
        expect(auth.get_by_text("Уже есть аккаунт?")).to_have_count(0)
        auth.locator("#auth-email").fill(PRO["email"])
        auth.locator("#auth-password").fill("secret-pass-1")
        expect(auth.locator("#auth-email")).to_have_value(PRO["email"])
        auth.locator("#auth-password").press("Enter")
        page.wait_for_function("() => !!localStorage.getItem('zapusk.authToken')", timeout=10000)
        btn = stl_button(page)
        expect(btn).to_have_text("Скачать STL", timeout=15000)
        btn.click()
        expect(btn).to_have_text("Скачиваем… 50 %", timeout=10000)
        page.evaluate("() => { window.__dlGo = true; }")
        expect(btn).to_have_text("Скачать STL", timeout=10000)
        page.wait_for_timeout(800)
        assert len(downloads) == 1, len(downloads)
        assert page.evaluate("() => window.__dlCalls") == 2
        expect(page.locator("[data-download-error]")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 9: смена аккаунта — старый запрос не сохраняет файл и не трогает новое скачивание")

        # 10. Сжатый STEP с X-File-Size (размер после распаковки): процент и полоска от него, а не от Content-Length;
        #     тело короче X-File-Size — обрыв
        for encoding in (None, "gzip"):
            page, errors = new_page(browser, HoldMock(PRO), slow=True)
            cfg = {"size": MB, "chunks": 6, "delay": 30, "pauseAt": 3, "length": MB, "fileSize": 6 * MB}
            if encoding:
                cfg["encoding"] = encoding
            page.evaluate(f"() => {{ window.__dl = {json.dumps(cfg)}; }}")
            btn = stl_button(page)
            btn.click()
            expect(btn).to_have_text("Скачиваем… 50 %", timeout=10000)
            expect(btn.locator("[data-download-bar] > span")).to_have_attribute("style", re.compile(r"width: 50%"))
            with page.expect_download() as d:
                page.evaluate("() => { window.__dlGo = true; }")
            assert Path(d.value.path()).stat().st_size == 6 * MB
            expect(btn).to_have_text("Скачать STL")
            expect(card(page).get_by_role("alert")).to_have_count(0)
            assert not errors, errors
            page.context.close()
        page, errors = new_page(browser, HoldMock(PRO), slow=True)
        page.evaluate(f"() => {{ window.__dl = {{ size: {MB}, chunks: 3, delay: 30, length: {MB}, fileSize: {6 * MB} }}; }}")
        btn = stl_button(page)
        btn.click()
        expect(card(page).get_by_role("alert")).to_contain_text("Связь прервалась, файл не скачан.", timeout=10000)
        assert not errors, errors
        page.context.close()
        print("OK 10: X-File-Size — процент от размера после распаковки, короткое тело — обрыв")

        browser.close()
    print("OK site_cad_download")


if __name__ == "__main__":
    main()
