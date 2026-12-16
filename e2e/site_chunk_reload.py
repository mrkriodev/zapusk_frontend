"""S7 / smoke d48: вкладка со старым фронтом после выкатки — 404 на ленивые чанки.

    BASE=http://localhost:4173 python3 e2e/site_chunk_reload.py [OUT_DIR]

Деплой имитируется ответом 404 на чанк (/assets/ViolationText-*.js, HelpIndex-*.js, произвольный import()).
Проверяется src/utils/preloadRecovery.ts:
- чанк не загрузился → ровно одна автоматическая перезагрузка (отметка времени в sessionStorage);
- перезагрузка помогла → страница работает, плашки нет;
- не помогла → вторая перезагрузка не происходит (нет цикла), видна плашка «Вышло обновление, обновите
  страницу» с кнопкой «Обновить» (ru/en/zh), остальная страница жива;
- нет pageerror, в том числе «Cannot read properties of undefined (reading 'default')» из React.lazy.
Сценарии: карточка CAD в Лаборатории (lazyChunk), чанк ограничений тарифа FREE (AccessSlot — нейтральная
замена вместо исходной кнопки запуска), переход на /help со старой вкладки (lazyRoute),
import() вне React (unhandledrejection). Скриншоты плашки: ru 1440 светлая, ru 390 тёмная, en, zh.
"""
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock, USER, ago  # noqa: E402
from site_trial_free import TrialMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/chunk_reload")
OUT.mkdir(parents=True, exist_ok=True)
KEY = "zapusk.preloadReloadAt"
BANNER = "#zapusk-update-banner"
TEXT = {"ru": ("Вышло обновление, обновите страницу", "Обновить"),
        "en": ("An update is available — please refresh the page", "Refresh"),
        "zh": ("已发布更新，请刷新页面", "刷新")}
# Диалог с CAD v1 и замечаниями харнесса: карточка грузит ViolationText ленивым чанком (как в smoke d48)
PARAMS = {"product_id": "engine_assembly", "thrust_N": 5000, "Pc_MPa": 3, "fuel": "kerosene", "oxidizer": "lox", "material": "CuCrZr"}
CAD = {"id": "cad-1", "conversation_id": "c-chamber", "message_id": None, "version": 1, "base_version": None, "params": PARAMS, "physics": None,
       "generation_report": {"warnings": ["[warn] WALL_OVERHEATED @ chamber: стенка 3346 K выше допустимой 657 K"],
                             "requested_params": PARAMS, "applied_params": PARAMS},
       "files": {"stl": "v1.stl", "step": None, "model_params": None}, "created_at": ago(hours=3)}


class Mock(SiteMock):
    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/conversations/c-chamber/cad":
            return self.ok(route, {"items": [CAD], "current_version": 1})
        if path == "/conversations/c-chamber":
            return self.ok(route, {"id": "c-chamber", "user_id": USER["id"], "title": "ЖРД в сборе", "current_version": 1, "message_count": 0,
                                   "created_at": ago(days=1), "updated_at": ago(hours=3), "messages": [], "current_cad": CAD})
        return super().handle(route)


class Tab:
    """Вкладка: счётчик загрузок документа, ошибки страницы и чанки, отвечающие 404."""

    def __init__(self, browser, lang="ru", theme="light", width=1440, mock=None, user=None):
        mobile = width < 600
        self.ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, color_scheme=theme,
                                       has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
        self.ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{theme}');"
                                 "localStorage.setItem('zapusk.authToken','site-token');"
                                 + ("localStorage.setItem('zapusk.authUser',%s);" % json.dumps(json.dumps(user, ensure_ascii=False)) if user else ""))
        self.page = self.ctx.new_page()
        self.errors, self.loads, self.missing = [], 0, []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("load", lambda: setattr(self, "loads", self.loads + 1))
        (mock or Mock(stl_path="/tmp/test_chamber.stl")).install(self.page)

    def gone(self, pattern, times=None):
        """Чанк «удалён деплоем»: 404 всегда или первые `times` запросов."""
        left = [times]

        def handle(route):
            if left[0] is None or left[0] > 0:
                if left[0] is not None:
                    left[0] -= 1
                self.missing.append(route.request.url.rsplit("/", 1)[-1])
                return route.fulfill(status=404, content_type="text/plain", body="Not Found")
            return route.continue_()
        self.page.route(pattern, handle)

    def reload_at(self):
        return self.page.evaluate(f"sessionStorage.getItem('{KEY}')")

    def settle(self, loads, ms=2500):
        """Число загрузок документа дошло до `loads` и больше не растёт (нет цикла перезагрузок)."""
        for _ in range(60):
            if self.loads >= loads:
                break
            self.page.wait_for_timeout(250)
        self.page.wait_for_timeout(ms)
        assert self.loads == loads, (self.loads, loads, self.missing)

    def banner(self, lang):
        text, action = TEXT[lang]
        banner = self.page.locator(BANNER)
        expect(banner).to_be_visible(timeout=15000)
        expect(banner).to_have_attribute("role", "alert")
        expect(banner).to_contain_text(text)
        expect(banner.get_by_role("button", name=action)).to_be_visible()
        box = banner.bounding_box()
        width = self.page.viewport_size["width"]
        assert box["x"] >= 0 and box["x"] + box["width"] <= width, (box, width)
        return banner

    def close(self):
        assert not self.errors, self.errors
        self.ctx.close()


def lab_reload_helps(browser):
    """Первый запрос ViolationText — 404, после перезагрузки чанк есть: замечания на месте, плашки нет."""
    tab = Tab(browser)
    tab.gone("**/assets/ViolationText-*.js", times=1)
    tab.page.goto(BASE + "/lab?conversation=c-chamber")
    expect(tab.page.locator("[data-violation]").first).to_be_visible(timeout=20000)
    tab.settle(2)
    assert tab.reload_at(), "нет отметки перезагрузки"
    assert len(tab.missing) == 1, tab.missing
    expect(tab.page.locator(BANNER)).to_have_count(0)
    print("lab: reload helped", tab.missing)
    tab.close()


def lab_stale(browser, lang, theme, width):
    """ViolationText удалён насовсем: одна перезагрузка, затем плашка; Лаборатория не упала."""
    tab = Tab(browser, lang, theme, width)
    tab.gone("**/assets/ViolationText-*.js")
    tab.page.goto(BASE + "/lab?conversation=c-chamber")
    banner = tab.banner(lang)
    tab.settle(2)
    expect(tab.page.locator("[data-violation]")).to_have_count(0)
    # дерево React живо: карточка модели и чат на месте
    assert tab.page.locator("#root section").count() > 0
    name = f"chunk-banner-lab-{lang}-{width}-{theme}"
    tab.page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", name, tab.missing)
    if lang == "ru" and width == 1440:
        # «Обновить» перезагружает страницу; чанка всё ещё нет — снова плашка, без автоматического цикла
        banner.get_by_role("button", name=TEXT[lang][1]).click()
        tab.banner(lang)
        tab.settle(3)
    tab.close()


def access_slot_stale(browser):
    """Тариф FREE, чанк ограничений (AccessUI) удалён: под плашкой нет исходной кнопки запуска без проверки тарифа.

    Ревью #295: Suspense-fallback AccessSlot — исходная кнопка, и пока висит плашка, FREE мог бы запустить
    генерацию в обход «Доступно на платном тарифе». Теперь кнопка приглушена и недоступна (inert).
    """
    tab = Tab(browser, mock=TrialMock("free"), user={**USER, "plan": "FREE"})
    tab.gone("**/assets/AccessUI-*.js")
    tab.page.goto(BASE + "/lab?conversation=c-chamber")
    tab.banner("ru")
    tab.settle(2)
    spec = tab.page.get_by_role("complementary", name="Спецификация")
    slot = spec.get_by_test_id("access-slot-unavailable")
    expect(slot).to_have_count(1, timeout=15000)
    expect(slot.locator("button")).to_have_count(1)
    state = slot.evaluate("el => ({inert: el.inert, pe: getComputedStyle(el).pointerEvents, op: getComputedStyle(el).opacity,"
                          " hit: el.contains(document.elementFromPoint(...(r => [r.x + r.width / 2, r.y + r.height / 2])(el.getBoundingClientRect())))})")
    assert state["inert"] and state["pe"] == "none" and float(state["op"]) < 1 and not state["hit"], state
    # кнопка недоступна и с клавиатуры: inert не даёт ей фокус
    focused = slot.locator("button").evaluate("b => { b.focus(); return document.activeElement === b }")
    assert not focused, "кнопка под inert получила фокус"
    expect(tab.page.get_by_test_id("plan-bar")).to_have_count(0)
    tab.page.screenshot(path=str(OUT / "chunk-banner-access-ru-1440-light.png"))
    print("access slot: neutral under banner", tab.missing)
    tab.close()


def help_stale_tab(browser):
    """Старая вкладка: главная загружена, чанк /help удалён деплоем; переход по ссылке в подвале."""
    tab = Tab(browser)
    tab.page.goto(BASE + "/")
    expect(tab.page.get_by_test_id("site-footer")).to_be_visible(timeout=15000)
    tab.settle(1, ms=300)
    tab.gone("**/assets/HelpIndex-*.js")
    tab.page.get_by_test_id("site-footer").get_by_test_id("footer-help").click()
    tab.banner("ru")
    tab.settle(2)
    assert tab.page.url.rstrip("/").endswith("/help"), tab.page.url
    print("help: reload, then banner", tab.missing)
    tab.close()


def raw_import(browser, lang):
    """import() вне React.lazy: перезагрузка, при повторе в пределах минуты — плашка; ошибок страницы нет."""
    tab = Tab(browser, lang)
    tab.gone("**/assets/gone-e2e-*.js")
    tab.page.goto(BASE + "/")
    expect(tab.page.get_by_test_id("site-footer")).to_be_visible(timeout=15000)
    tab.settle(1, ms=300)
    load = "setTimeout(() => import('/assets/gone-e2e-' + Date.now() + '.js'))"
    tab.page.evaluate(load)
    tab.settle(2)
    assert tab.reload_at()
    expect(tab.page.locator(BANNER)).to_have_count(0)
    expect(tab.page.get_by_test_id("site-footer")).to_be_visible(timeout=15000)
    tab.page.evaluate(load)
    tab.banner(lang)
    tab.settle(2)
    if lang != "ru":
        tab.page.screenshot(path=str(OUT / f"chunk-banner-home-{lang}-1440-light.png"))
    print("raw import", lang, tab.missing)
    tab.close()


with sync_playwright() as p:
    browser = p.chromium.launch()
    lab_reload_helps(browser)
    lab_stale(browser, "ru", "light", 1440)
    lab_stale(browser, "ru", "dark", 390)
    access_slot_stale(browser)
    help_stale_tab(browser)
    for lang in ("ru", "en", "zh"):
        raw_import(browser, lang)
    browser.close()
print("ALL OK")
