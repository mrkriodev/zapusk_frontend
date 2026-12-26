"""Скачивание файлов модели (STL, STEP, 3MF): «Готовим файл…», затем «Скачиваем…» с ходом, защита от второго нажатия, обрыв и «Повторить».

    npx vite build && npx vite preview --port 4173 &
    BASE=http://localhost:4173 python3 e2e/site_cad_download.py [OUT_DIR]

Сценарии (только моки, без сервера):
1. Медленный ответ (сервер держит запрос): «Скачать STL» в «Моих объектах» → «Готовим файл…», aria-busy, повторные
   нажатия не шлют второй запрос; в окне 3D кнопка того же файла тоже занята; после ответа — один файл, кнопка прежняя.
2. Медленная отдача с Content-Length: процент и полоска хода; без Content-Length — мегабайты. Снимки 1440 и 390.
3. Обрыв на середине: «Связь прервалась, файл не скачан.» и «Повторить»; повтор скачивает файл.
4. Ответы 404 и 403: понятный текст, кнопка снова доступна.
5. en и zh: «Preparing file…» → «Downloading… 50%», «正在准备文件…» → «正在下载… 50%».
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
    if (cfg.length) headers['Content-Length'] = String(cfg.size * cfg.chunks);
    return new Response(stream, { status: 200, headers });
  };
})();
"""


class HoldMock(PlanMock):
    """первый download?format=… держится до release() — как сервер, который долго не отвечает;
    остальные (например, загрузка модели в окно 3D) отдаются сразу"""

    def __init__(self, user, status=200):
        super().__init__(user)
        self.hold = False
        self.held = []
        self.status = status
        self.downloads = 0

    def handle(self, route):
        url = route.request.url
        if re.search(r"/cad/\d+/download\?format=(stl|step|3mf)", url):
            self.downloads += 1
            if self.status != 200:
                return self.err(route, self.status, "not_found", "stl file not found")
            if self.hold and not self.held:
                self.held.append(route)
                return None
        return super().handle(route)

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
        page.evaluate("() => { window.__dl = { size: 524288, chunks: 4, delay: 20, length: true }; }")
        with page.expect_download() as d:
            alert.get_by_role("button", name="Повторить").click()
        assert Path(d.value.path()).stat().st_size == 4 * 524288
        expect(alert).to_have_count(0)
        assert page.evaluate("() => window.__dlCalls") == 2
        assert not errors, errors
        page.context.close()
        print("OK 3: обрыв — «Связь прервалась», «Повторить» скачивает файл")

        # 4. 404 и 403 — понятный текст, кнопка снова доступна
        for status, text in ((404, "Файла этой версии нет на сервере."), (403, "Скачивание недоступно на тарифе FREE")):
            mock = HoldMock(PRO, status=status)
            page, errors = new_page(browser, mock)
            btn = stl_button(page)
            btn.click()
            expect(card(page).get_by_role("alert")).to_contain_text(text)
            expect(btn).to_be_enabled()
            expect(btn).not_to_have_attribute("aria-busy", "true")
            assert not errors, errors
            page.context.close()
        print("OK 4: 404 и 403 — понятный текст")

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

        browser.close()
    print("OK site_cad_download")


if __name__ == "__main__":
    main()
