"""Админка после выкатки (ревью #295): installPreloadRecovery защищает и ленивые страницы, и голые import().

    BASE=http://localhost:4240 python3 admin/e2e/chunk_reload.py [OUT_DIR]

Деплой имитируется ответом 404 на чанк. Проверяется:
- /infra, чанк страницы удалён насовсем: одна перезагрузка, затем плашка «Вышло обновление, обновите
  страницу», цикла нет, меню админки на месте;
- import() вне React: одна перезагрузка (отметка в sessionStorage), повтор в пределах минуты — плашка;
- нет pageerror.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, install_mocks  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/admin_chunk_reload")
OUT.mkdir(parents=True, exist_ok=True)
BANNER = "#zapusk-update-banner"


class Tab:
    def __init__(self, browser):
        self.ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
        self.ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');"
                                 "sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(ME, ensure_ascii=False))
        self.page = self.ctx.new_page()
        self.errors, self.loads, self.missing = [], 0, []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("load", lambda: setattr(self, "loads", self.loads + 1))
        install_mocks(self.page, "/tmp/test_chamber.stl")

    def gone(self, pattern):
        def handle(route):
            self.missing.append(route.request.url.rsplit("/", 1)[-1])
            return route.fulfill(status=404, content_type="text/plain", body="Not Found")
        self.page.route(pattern, handle)

    def settle(self, loads, ms=2500):
        for _ in range(60):
            if self.loads >= loads:
                break
            self.page.wait_for_timeout(250)
        self.page.wait_for_timeout(ms)
        assert self.loads == loads, (self.loads, loads, self.missing)

    def banner(self):
        banner = self.page.locator(BANNER)
        expect(banner).to_be_visible(timeout=15000)
        expect(banner).to_contain_text("Вышло обновление, обновите страницу")
        expect(banner.get_by_role("button", name="Обновить")).to_be_visible()

    def close(self):
        assert not self.errors, self.errors
        self.ctx.close()


def infra_stale(browser):
    tab = Tab(browser)
    tab.gone("**/assets/Summary-*.js")
    tab.page.goto(BASE + "/infra")
    tab.banner()
    tab.settle(2)
    expect(tab.page.locator("nav").first).to_be_visible()
    tab.page.screenshot(path=str(OUT / "admin-chunk-banner-infra-1440-light.png"))
    print("infra: reload, then banner", tab.missing)
    tab.close()


def raw_import(browser):
    tab = Tab(browser)
    tab.gone("**/assets/gone-e2e-*.js")
    tab.page.goto(BASE + "/")
    expect(tab.page.locator("nav").first).to_be_visible(timeout=15000)
    tab.settle(1, ms=300)
    load = "setTimeout(() => import('/assets/gone-e2e-' + Date.now() + '.js'))"
    tab.page.evaluate(load)
    tab.settle(2)
    assert tab.page.evaluate("sessionStorage.getItem('zapusk.preloadReloadAt')")
    expect(tab.page.locator(BANNER)).to_have_count(0)
    expect(tab.page.locator("nav").first).to_be_visible(timeout=15000)
    tab.page.evaluate(load)
    tab.banner()
    tab.settle(2)
    print("raw import: reload, then banner", tab.missing)
    tab.close()


with sync_playwright() as p:
    browser = p.chromium.launch()
    infra_stale(browser)
    raw_import(browser)
    browser.close()
print("ALL OK")
