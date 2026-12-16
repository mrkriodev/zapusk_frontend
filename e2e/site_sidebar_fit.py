"""Нижний блок боковой панели (аватар и имя) — в пределах видимой области на планшетах и с нижней панелью браузера.

    VITE_PROJECTS_ENABLED=1 VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-projects
    npx vite preview --outDir dist-projects --port 4177 --strictPort &
    SITE_E2E_URL_PROJECTS=http://localhost:4177 python3 e2e/site_sidebar_fit.py OUT_DIR

Баг (15.12, Игорь): Яндекс Браузер на планшете, альбомная ориентация, экран 1424×808, /projects — блок профиля внизу
панели обрезан на ~40 px. Адресная строка и вкладки сверху: 100dvh в этом браузере — полная высота, а видно меньше.
Эмуляция: окно (и 100dvh) — полный размер, innerHeight и visualViewport.height меньше на BAR px (с событием resize),
внизу — серая полоса той же высоты (на снимках видно, что ушло бы за край). UA — Яндекс Браузер для планшета.
BAR = 100 при 1424×808 — видимая область 1424×708, как у Игоря.
Проверки для 1424×808, 1280×800, 1024×768 (панель слева) и 768×1024, 800×1280 (мобильное меню), BAR = 0, 56 и 100 px:
  — /lab, /projects (подпункты «Проектов» и «Недавние объекты» раскрыты), /profile, /modelplace, /factory:
    блок профиля целиком выше нижней строки, середина панели прокручивается и не залезает под блок профиля;
  — свёрнутая панель (SidebarRail) на /projects — то же для кнопки профиля;
  — каркас страницы (Layout) по высоте равен видимой области.
Снимки: OUT_DIR/<страница>-<ш>x<в>-bar<px>.png; SHOTS=0 — без снимков.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_projects as sp  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL_PROJECTS", "http://localhost:4177")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/sidebar_fit")
OUT.mkdir(parents=True, exist_ok=True)
SHOTS = os.environ.get("SHOTS", "1") != "0"
YA_TABLET = ("Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) "
             "Chrome/124.0.0.0 YaBrowser/24.6.2.88.01 Safari/537.36")
SIZES = [(1424, 808), (1280, 800), (1024, 768), (768, 1024), (800, 1280)]
PAGES = ["/projects", "/lab", "/profile", "/modelplace", "/factory"]

# Адресная строка / панели браузера: окно (и 100dvh) — полная высота, а видно на BAR px меньше: innerHeight и
# visualViewport.height меньше на BAR. Серая полоса внизу — то, что за краем видимой области
BAR_JS = """(bar) => {
  const vv = window.visualViewport;
  if (vv && !window.__barInstalled) {
    window.__barInstalled = true;
    const proto = Object.getPrototypeOf(vv);
    const h = Object.getOwnPropertyDescriptor(proto, 'height');
    Object.defineProperty(vv, 'height', { configurable: true, get: () => h.get.call(vv) - (window.__bar || 0) });
    const ih = Object.getOwnPropertyDescriptor(window, 'innerHeight') || Object.getOwnPropertyDescriptor(Window.prototype, 'innerHeight');
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => ih.get.call(window) - (window.__bar || 0) });
  }
  window.__bar = bar;
  window.dispatchEvent(new Event('resize'));
  window.visualViewport && window.visualViewport.dispatchEvent(new Event('resize'));
  let el = document.getElementById('__e2e_bar');
  if (!el) {
    el = document.createElement('div');
    el.id = '__e2e_bar';
    el.style.cssText = 'position:fixed;left:0;right:0;bottom:0;background:rgba(90,90,90,.85);z-index:2147483647;pointer-events:none';
    document.documentElement.appendChild(el);
  }
  el.style.height = bar + 'px';
}"""

PROBE = """(sel) => {
  const els = [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > 0 && r.left < innerWidth; });
  if (!els.length) return null;
  const el = els[0];
  const r = el.getBoundingClientRect();
  const col = el.closest('aside') || el.parentElement;
  const mid = [...col.querySelectorAll('.overflow-y-auto')].find((m) => m.clientHeight > 0 && !m.contains(el)) || null;
  const layout = document.querySelector('#root .relative.flex.w-full.overflow-hidden');
  return {
    bottom: r.bottom, top: r.top, visible: Math.round(window.visualViewport.height), inner: innerHeight,
    midBottom: mid ? mid.getBoundingClientRect().bottom : null, midScroll: mid ? mid.scrollHeight - mid.clientHeight : null,
    layoutH: layout ? Math.round(layout.getBoundingClientRect().height) : null,
  };
}"""

failures: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)


def measure(page, sel, where, bar):
    page.evaluate(BAR_JS, bar)
    page.wait_for_timeout(250)
    m = page.evaluate(PROBE, sel)
    if m is None:
        check(False, f"{where}: {sel} не найден")
        return
    limit = m["visible"] + 0.5
    check(m["bottom"] <= limit and m["top"] >= 0,
          f"{where}: блок профиля в видимой области (низ {m['bottom']:.0f} ≤ {m['visible']}, innerHeight {m['inner']})")
    if m["midBottom"] is not None:
        check(m["midBottom"] <= m["top"] + 1, f"{where}: середина панели кончается над блоком профиля ({m['midBottom']:.0f} ≤ {m['top']:.0f})")
    if m["layoutH"] is not None:
        check(abs(m["layoutH"] - m["visible"]) <= 1, f"{where}: высота каркаса = видимой области ({m['layoutH']} / {m['visible']})")
    return m


def shot(page, name):
    if SHOTS:
        page.screenshot(path=str(OUT / f"{name}.png"))


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for w, h in SIZES:
            wide = w >= 1024
            mock = sp.ProjectsMock("owner")
            page, errors = sp.new_page(browser, mock, width=w, height=h)
            page.context.close()
            ctx = browser.new_context(viewport={"width": w, "height": h}, user_agent=YA_TABLET, has_touch=True,
                                      locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block")
            ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','light');"
                                "localStorage.setItem('zapusk.authToken','site-token');"
                                f"localStorage.setItem('zapusk.authUser',JSON.stringify({sp.json.dumps(sp.ME, ensure_ascii=False)}));")
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            mock.install(page)
            for path in PAGES:
                page.goto(BASE + path)
                page.wait_for_selector("#root *", timeout=20000)
                page.wait_for_timeout(700)
                if not wide:
                    page.get_by_role("button", name="Открыть панель").click()
                    page.wait_for_timeout(450)
                if path == "/projects":
                    expect(page.get_by_test_id("projects-subnav").locator("visible=true")).to_have_count(1)
                for bar in (0, 56, 100):
                    where = f"{path} {w}×{h} bar {bar}"
                    measure(page, "[data-testid=sidebar-profile]", where, bar)
                    if bar in (0, 100):
                        shot(page, f"{path.strip('/')}-{w}x{h}-bar{bar}")
                page.evaluate(BAR_JS, 0)
            if wide:
                page.goto(BASE + "/projects")
                page.wait_for_selector("#root *", timeout=20000)
                page.get_by_role("button", name="Свернуть панель").click()
                expect(page.get_by_test_id("rail-profile")).to_be_visible()
                for bar in (0, 100):
                    measure(page, "[data-testid=rail-profile]", f"rail /projects {w}×{h} bar {bar}", bar)
                shot(page, f"rail-{w}x{h}-bar100")
                page.get_by_role("button", name="Развернуть панель").click()
            assert not errors, errors
            ctx.close()
        browser.close()
    print(f"\n{len(failures)} FAIL" if failures else "\nвсё ок")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
