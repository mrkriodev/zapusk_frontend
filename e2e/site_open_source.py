"""«Открытое ПО» (/open-source): контракт GET /v1/open-source (backend PR #134), ссылка в подвале меню.

    npm run build && npx vite preview --port 4173 &
    SITE_E2E_URL=http://localhost:4173 python3 e2e/site_open_source.py [OUT_DIR]

Сценарии:
1. Ссылка «Открытое ПО» внизу меню (рядом с «Документы») ведёт на /open-source; гость, без входа.
   Раздел временно скрыт флагом SHOW_OPEN_SOURCE (src/config/features.json): ссылки в меню нет,
   страница /open-source по прямой ссылке работает (уведомления о лицензиях).
2. Данные с сервера: строки юриста дословно (lines.occt, lines.picogk), счётчик лицензий, группы
   «Используются» / «Подключаются», примечания, ссылка на /open-source/notices; на странице нет картинок (логотипов).
3. Ручка недоступна (500) — запасной список: OCCT и PicoGK, те же строки.
4. en и zh, тёмная тема, телефон 390 (ссылка из выдвижного меню) — скриншоты, без обрезанного текста.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
SHOW = json.loads((Path(__file__).parent.parent / "src/config/features.json").read_text(encoding="utf-8"))["SHOW_OPEN_SOURCE"]
from site_mock_api import SiteMock  # noqa: E402

STL = os.environ.get("STL", str(Path(__file__).parent / "fixtures" / "test_chamber.stl"))
BASE = os.environ.get("SITE_E2E_URL", os.environ.get("BASE", "http://localhost:4173")).rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)


def comp(cid, name, version, lic, url, status, linking, role, note=""):
    return {"id": cid, "name": name, "version": version, "license": lic, "url": url, "used_in": ["worker"],
            "status": status, "linking": linking, "role": role, "note": note}


# Выборка из third_party/components.json ветки chore/sbom-third-party
COMPONENTS = [
    comp("occt", "Open CASCADE Technology (OCCT)", "7.9.3", "LGPL-2.1-only WITH OCCT-exception-1.0", "https://github.com/Open-Cascade-SAS/OCCT",
         "in_product", "dynamic", "Геометрическое ядро (B-rep, STEP/IGES/STL) для построения моделей",
         "Разделяемые библиотеки libTK*.so в составе колеса cadquery-ocp; отдельная копия OCCT — в сборке FreeCAD."),
    comp("cadquery", "CadQuery", "2.x (requirements-worker.txt: cadquery>=2.4.0)", "Apache-2.0", "https://github.com/CadQuery/cadquery",
         "in_product", "python", "Параметрическое построение геометрии"),
    comp("freecad", "FreeCAD", "1.1.4 (официальный AppImage)", "LGPL-2.1-or-later", "https://github.com/FreeCAD/FreeCAD",
         "in_product", "separate-process", "Прочностной расчёт (freecadcmd)", "Запускается отдельным процессом."),
    comp("gmsh", "Gmsh", "в составе FreeCAD 1.1.4", "GPL-2.0-or-later WITH Gmsh-exception", "https://gmsh.info/",
         "in_product", "separate-process", "Построение расчётной сетки"),
    comp("picogk", "PicoGK", "в составе PicoPie", "Apache-2.0", "https://github.com/leap71/PicoGK",
         "integrating", "python", "Открытое геометрическое ядро", "Copyright (c) LEAP 71."),
    comp("openvdb", "OpenVDB", "12+ (в составе PicoGK Runtime)", "Apache-2.0", "https://github.com/AcademySoftwareFoundation/openvdb",
         "integrating", "static-in-runtime", "Разреженные воксельные сетки PicoGK"),
]
BAD = comp("bad", "Bad link", "", "MIT", "javascript:alert(1)", "in_product", "python", "")
PAYLOAD = {
    "updated": "2026-12-05",
    "attribution": ["Платформа ЗАПУСК использует Open CASCADE Technology (OCCT) — геометрическое ядро, LGPL-2.1 с исключением Open CASCADE.",
                    "Платформа ЗАПУСК использует открытое ядро PicoGK (Apache-2.0)."],
    "lines": {"occt": "использует Open CASCADE Technology", "picogk": "использует открытое ядро PicoGK (Apache-2.0)"},
    "notes": ["OCCT подключается только динамически, в код ЗАПУСК не встраивается и не изменяется.",
              "Знаки LEAP 71, PicoGK, Noyron и ShapeKernel не используются для обозначения продукта ЗАПУСК; ЗАПУСК не связан с LEAP 71 и не одобрен ею."],
    "licenses": [{"license": "Apache-2.0", "count": 3}, {"license": "GPL-2.0-or-later WITH Gmsh-exception", "count": 1},
                 {"license": "LGPL-2.1-only WITH OCCT-exception-1.0", "count": 1}, {"license": "LGPL-2.1-or-later", "count": 1}],
    "components": COMPONENTS,
    "notices_url": "/v1/open-source/notices",
}
OCCT_RU = "Продукт использует Open CASCADE Technology."
PICO_RU = "ЗАПУСК использует открытое ядро PicoGK (Apache-2.0)."


class OssMock(SiteMock):
    def __init__(self, fail=False, bad=False):
        super().__init__(STL, listings=[], notifications=[])
        self.fail = fail
        self.payload = {**PAYLOAD, "components": COMPONENTS + [BAD]} if bad else PAYLOAD
        self.calls = 0

    def handle(self, route):
        path = re.sub(r"^/api", "", route.request.url.split("zapusk.io", 1)[1].split("?")[0])
        if path == "/open-source":
            self.calls += 1
            if route.request.headers.get("authorization"):
                raise AssertionError("гостю токен не нужен")
            return self.err(route, 500, "internal") if self.fail else self.ok(route, self.payload)
        return super().handle(route)


def new_page(browser, mock, width=1440, height=900, dark=False, lang="ru"):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block")
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return page, errors


def no_clip(page):
    bad = page.evaluate("""() => [...document.querySelectorAll('p, span, h1, h2, h3, a, li')].filter(e => {
        const s = getComputedStyle(e);
        if (!e.offsetParent || !e.textContent.trim() || e.closest('[aria-hidden=true], .sr-only, nav, aside')) return false;
        const clip = s.overflow !== 'visible';
        return clip && !s.textOverflow.includes('ellipsis') && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && e.clientWidth > 0;
      }).map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, f"обрезанный текст: {bad}"
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 1, f"горизонтальная прокрутка: {overflow}px"


def shot(page, name):
    page.wait_for_timeout(500)
    no_clip(page)
    main = page.locator("main").first
    # Полная высота: прокручивается main, а не документ
    h = page.evaluate("Math.max(window.innerHeight, document.querySelector('main').scrollHeight + 80)")
    page.set_viewport_size({"width": page.viewport_size["width"], "height": int(min(h, 4000))})
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
    print("saved", OUT / f"{name}.png")
    return main


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # 1. Ссылка внизу меню
        mock = OssMock()
        page, errors = new_page(browser, mock)
        page.goto(BASE + "/legal")
        link = page.locator("[data-testid=footer-open-source]:visible")
        expect(page.get_by_role("heading", level=1)).to_be_visible(timeout=15000)
        # 09.12: «Документы» и др. в меню нет — только в футере главной
        expect(page.locator("[data-testid=footer-legal]")).to_have_count(0)
        if SHOW:
            expect(link).to_have_text("Открытое ПО")
            link.click()
        else:
            expect(page.locator("[data-testid=footer-open-source]")).to_have_count(0)
            # Прямая ссылка: пререндеренная страница с кодом 200 (на prod nginx отдаёт /open-source/index.html), не в индексе
            resp = page.goto(BASE + "/open-source")
            assert resp is not None and resp.status == 200, f"/open-source: HTTP {resp and resp.status}"
            # vite preview отдаёт на /open-source SPA-оболочку, поэтому файл пререндера проверяем напрямую
            pre = page.request.get(BASE + "/open-source/index.html")
            assert pre.status == 200 and "<title>Открытое ПО | ЗАПУСК</title>" in pre.text(), "/open-source не пререндерен"
            expect(page.locator('meta[name="robots"]')).to_have_attribute("content", re.compile("noindex"))
        expect(page).to_have_url(re.compile(r"/open-source$"))
        expect(page.get_by_role("heading", level=1)).to_have_text("Открытое ПО")
        if SHOW:
            expect(link).to_have_class(re.compile("font-medium"))
        print("OK 1: ссылка в подвале меню" if SHOW else "OK 1: ссылки нет (SHOW_OPEN_SOURCE=false), страница по прямой ссылке")

        # 2. Данные с сервера
        body = page.get_by_test_id("oss-body")
        expect(body).to_have_attribute("data-source", "api", timeout=15000)
        expect(page.get_by_test_id("oss-occt")).to_have_text(OCCT_RU)
        expect(page.get_by_test_id("oss-picogk")).to_have_text(PICO_RU)
        expect(page.get_by_test_id("oss-component")).to_have_count(len(COMPONENTS))
        expect(page.get_by_test_id("oss-used").get_by_test_id("oss-component")).to_have_count(4)
        expect(page.get_by_test_id("oss-integrating").get_by_test_id("oss-component")).to_have_count(2)
        expect(page.get_by_test_id("oss-licenses").locator("li")).to_have_count(4)
        expect(page.get_by_test_id("oss-licenses")).to_contain_text("Apache-2.0 · 3")
        occt = page.locator("[data-testid=oss-component][data-id=occt]")
        expect(occt).to_contain_text("7.9.3")
        expect(occt).to_contain_text("LGPL-2.1-only WITH OCCT-exception-1.0")
        expect(occt).to_contain_text("Динамическая библиотека")
        expect(occt.get_by_role("link", name="Сайт проекта")).to_have_attribute("href", "https://github.com/Open-Cascade-SAS/OCCT")
        expect(page.locator("[data-testid=oss-component][data-id=freecad]")).to_contain_text("Отдельный процесс")
        expect(page.get_by_test_id("oss-updated")).to_have_text("Обновлено 5 декабря 2026 г.")
        expect(page.get_by_test_id("oss-notes").locator("li")).to_have_count(2)
        expect(page.get_by_test_id("oss-notices")).to_have_attribute("href", re.compile(r"/open-source/notices$"))
        assert page.locator("main img, main svg image, main picture").count() == 0, "на странице не должно быть изображений"
        assert "leap71" not in page.locator("main").inner_html().lower().replace("github.com/leap71", ""), "лишние ссылки LEAP 71"
        assert not errors, errors
        shot(page, "opensource-ru-1440-light")
        page.context.close()
        print("OK 2: данные с сервера")

        # 3. Запасной список
        page, errors = new_page(browser, OssMock(fail=True))
        page.goto(BASE + "/open-source")
        expect(page.get_by_test_id("oss-body")).to_have_attribute("data-source", "fallback", timeout=15000)
        expect(page.get_by_test_id("oss-occt")).to_have_text(OCCT_RU)
        expect(page.get_by_test_id("oss-picogk")).to_have_text(PICO_RU)
        expect(page.get_by_test_id("oss-component")).to_have_count(2)
        expect(page.get_by_test_id("oss-notes")).to_have_count(0)
        assert not errors, errors
        shot(page, "opensource-fallback-ru-1440-light")
        page.context.close()
        page, errors = new_page(browser, OssMock(bad=True))
        page.goto(BASE + "/open-source")
        bad = page.locator("[data-testid=oss-component][data-id=bad]")
        expect(bad).to_be_visible(timeout=15000)
        expect(bad.get_by_role("link")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 3: запасной список; ссылки не http(s) не выводятся")

        # 4. Языки, темы, телефон
        texts = {
            "en": ("The product uses Open CASCADE Technology.", "ZAPUSK uses the open-source PicoGK kernel (Apache-2.0).", "Open source"),
            "zh": ("本产品使用 Open CASCADE Technology。", "ZAPUSK 使用开源内核 PicoGK（Apache-2.0）。", "开源软件"),
        }
        for lang, (occt_t, pico_t, title) in texts.items():
            for width, dark in ((1440, True), (390, False)):
                page, errors = new_page(browser, OssMock(), width=width, height=844 if width == 390 else 900, dark=dark, lang=lang)
                page.goto(BASE + "/open-source")
                expect(page.get_by_test_id("oss-body")).to_have_attribute("data-source", "api", timeout=15000)
                expect(page.get_by_test_id("oss-occt")).to_have_text(occt_t)
                expect(page.get_by_test_id("oss-picogk")).to_have_text(pico_t)
                expect(page.get_by_role("heading", level=1)).to_have_text(title)
                shot(page, f"opensource-{lang}-{width}-{'dark' if dark else 'light'}")
                assert not errors, errors
                page.context.close()
        for dark in (False, True):
            page, errors = new_page(browser, OssMock(), width=390, height=844, dark=dark)
            # 08.12: в разделах (Лаборатория и др.) ссылок внизу меню нет — проверяем на «О компании»
            page.goto(BASE + "/about")
            page.get_by_role("button", name="Открыть панель").click()
            link = page.locator("[data-testid=footer-open-source]:visible")
            if SHOW:
                expect(link).to_be_visible(timeout=15000)
                link.click()
            else:
                expect(page.get_by_role("link", name="Фабрика").locator("visible=true").first).to_be_visible(timeout=15000)
                expect(page.get_by_test_id("footer-help")).to_have_count(0)
                expect(page.locator("[data-testid=footer-open-source]")).to_have_count(0)
                page.goto(BASE + "/open-source")
            expect(page).to_have_url(re.compile(r"/open-source$"))
            expect(page.get_by_test_id("oss-body")).to_be_visible(timeout=15000)
            shot(page, f"opensource-ru-390-{'dark' if dark else 'light'}")
            assert not errors, errors
            page.context.close()
        print("OK 4: en/zh, темы, 390")

        browser.close()
        print("OK site_open_source")


if __name__ == "__main__":
    main()
