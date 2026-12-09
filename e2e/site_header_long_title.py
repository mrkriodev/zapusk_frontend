"""Длинное название объекта в шапке на телефоне — без многоточия посреди слова (ревью #227).

    npm run build && npx vite preview --port 4173 --strictPort &
    BASE=http://localhost:4173 python3 e2e/site_header_long_title.py OUT_DIR

Название объекта (своё, не раздела) в шапке: целиком в 18 или 15 px, иначе в две строки 15 px — перенос по словам,
а слово длиннее строки («Корпус_насоса_v3.step») переносится по символам, иначе скрыто — на месте значок раздела
с полным названием в aria-label. Проверки:
  1. 360 и 390 px, светлая и тёмная тема, ru/en/zh: в каждом режиме ничего не обрезано (ни вбок, ни третьей строкой
     под clamp), значок не заходит под кнопки шапки.
  2. Ширины 340–620 px через 12 px (ru, светлая): то же. Названия без пробелов не скрыты там, где входят в две строки:
     «Корпус_насоса_v3.step» на 360 и 390 (с кнопкой «Локальный файл», как в проде), «Турбонасоснаяустановкадвигателя» на 390.
  3. В покое режим не мигает: data-fit не меняется 1 с.
Скриншоты шапки: OUT_DIR/long-<n>-<width>-<theme>.png
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock, ago  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/header-long-title")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures/test_chamber.stl")
CID = "c-long"
TITLES = [
    ("file", "Корпус_насоса_v3.step", (360, 390)),
    ("word", "Турбонасоснаяустановкадвигателя", (390,)),
    ("file-long", "Корпус_насоса_окислителя_ступень_2_rev14_final.step", ()),
    ("words", "Кислородно-метановый газогенератор", ()),
]

READ = """() => {
  const box = document.querySelector('header [data-header-title]');
  const span = box && box.querySelector(':scope > span:not([data-header-title-icon])');
  if (!span) return null;
  const icon = box.querySelector('[data-header-title-icon]');
  const actions = document.querySelector('[data-header-actions]').getBoundingClientRect();
  const r = (e) => e.getBoundingClientRect();
  return {
    text: span.textContent, fit: box.dataset.fit || 'full',
    visible: getComputedStyle(box).visibility !== 'hidden',
    lines: span.getClientRects().length,
    // подложка каждой строки span — внутри блока (у него overflow hidden: вылезшее обрезалось бы)
    cutX: [...span.getClientRects()].some(l => l.right > r(box).right + 0.5 || l.left < r(box).left - 0.5),
    cutY: [...span.getClientRects()].some(l => l.bottom > r(box).bottom + 0.5 || l.top < r(box).top - 0.5)
      || (box.dataset.fit === 'two' && box.scrollHeight > box.clientHeight + 1),
    icon: icon ? { label: icon.getAttribute('aria-label'), visible: getComputedStyle(icon).visibility === 'visible' && r(icon).width > 0, right: r(icon).right } : null,
    actionsLeft: actions.left, boxRight: r(box).right,
  };
}"""


class LongMock(SiteMock):
    title = ""

    def convs(self):
        return [{"id": CID, "user_id": USER["id"], "title": self.title, "current_version": 0, "message_count": 0,
                 "created_at": ago(days=1), "updated_at": ago(hours=1)}]


bad, seen = [], {}


def verdict(info, where, need_visible):
    fit = info["fit"]
    seen.setdefault(fit, 0)
    seen[fit] += 1
    if fit == "none":
        ic = info["icon"]
        if info["visible"] or not ic or not ic["visible"] or ic["label"] != info["text"] or ic["right"] > info["actionsLeft"] - 4:
            bad.append(("значок", *where, info))
        if need_visible:
            bad.append(("скрыто, хотя входит в две строки", *where))
        return
    if not info["visible"]:
        bad.append(("невидимо", *where, info))
    elif info["cutX"] or info["cutY"] or info["lines"] > (2 if fit == "two" else 1) or info["boxRight"] > info["actionsLeft"]:
        bad.append(("обрезано", *where, info))


def session(browser, lang, theme, width):
    ctx = browser.new_context(viewport={"width": width, "height": 800})
    ctx.add_init_script(f"localStorage.setItem('zapusk.cookieConsent','all');localStorage.setItem('zapusk.lang','{lang}');"
                        f"localStorage.setItem('zapusk.theme','{theme}');localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',%s);" % json.dumps(json.dumps(USER, ensure_ascii=False)))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "ResizeObserver" in m.text and errors.append(m.text))
    mock = LongMock(STL)
    mock.install(page)
    return ctx, page, mock, errors


def open_title(page, mock, title):
    mock.title = title
    page.goto(f"{BASE}/lab?conversation={CID}")
    page.wait_for_function("t => document.querySelector('header [data-header-title] > span')?.textContent === t", arg=title, timeout=10000)
    # Как в проде (smoke #229): у вошедшего в Лаборатории есть «Локальный файл» 44 px — в сборке CI без VITE_ENABLE_KOMPAS_LAB
    # его нет, тогда ставим заглушку того же размера, иначе 360 px проверялись с запасом, которого в проде нет
    page.evaluate("""() => { const a = document.querySelector('[data-header-actions]');
      if (a.querySelector('.lucide-folder-open, [data-e2e-local-file]')) return;
      const s = document.createElement('span'); s.dataset.e2eLocalFile = ''; s.style.cssText = 'width:44px;height:44px;flex:none';
      a.prepend(s); }""")
    page.wait_for_timeout(300)


with sync_playwright() as p:
    browser = p.chromium.launch()
    # 1. 360 и 390, обе темы, три языка
    for lang in ("ru", "en", "zh"):
        for theme in ("light", "dark"):
            for width in (360, 390):
                ctx, page, mock, errors = session(browser, lang, theme, width)
                for n, title, must in TITLES:
                    open_title(page, mock, title)
                    info = page.evaluate(READ)
                    where = (lang, theme, width, title, info["fit"], info["lines"])
                    verdict(info, where, width in must)
                    # 3. в покое режим не меняется
                    fits = page.evaluate("""() => new Promise(res => { const box = document.querySelector('header [data-header-title]');
                        const seen = []; const mo = new MutationObserver(() => seen.push(box.dataset.fit || 'full'));
                        mo.observe(box, { attributes: true, attributeFilter: ['data-fit'] }); setTimeout(() => { mo.disconnect(); res(seen); }, 1000); })""")
                    if fits:
                        bad.append(("мигает", *where, fits))
                    if lang == "ru":
                        page.screenshot(path=str(OUT / f"long-{n}-{width}-{theme}.png"), clip={"x": 0, "y": 0, "width": width, "height": 72})
                    print("BAD" if bad and bad[-1][1:4] == where[:3] and bad[-1][4] == title else "ok ", *where, flush=True)
                if errors:
                    bad.append(("ошибки", lang, theme, width, errors))
                ctx.close()
    # 2. ширины 340–620
    ctx, page, mock, errors = session(browser, "ru", "light", 340)
    for n, title, must in TITLES:
        mock.title = title
        open_title(page, mock, title)
        for width in range(340, 621, 12):
            page.set_viewport_size({"width": width, "height": 800})
            page.wait_for_timeout(120)
            info = page.evaluate(READ)
            verdict(info, ("ru", "light", width, title, info["fit"], info["lines"]), False)
    if errors:
        bad.append(("ошибки", "ширины", errors))
    ctx.close()
    browser.close()

(OUT / "report.json").write_text(json.dumps(bad, ensure_ascii=False, indent=1), encoding="utf-8")
print("режимы:", seen)
assert not bad, f"название объекта в шапке: {bad}"
assert seen.get("two"), "ни разу не понадобились две строки — проверка ничего не проверила"
print("OK")
