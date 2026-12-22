"""Название раздела в шапке на телефоне не обрезается (08.12).

    npm run build && npx vite preview --port 4173 --strictPort &
    BASE=http://localhost:4173 python3 e2e/site_header_title_fit.py OUT_DIR

360 и 390 px, гость и вошедший, ru/en/zh. Название раздела (как пункт меню) в шапке либо видно целиком
(18 или 15 px, без многоточия), либо скрыто — и тогда на его месте значок раздела с той же подписью
в aria-label. Значок не заходит под кнопки шапки. /legal/*: своё название документа, скрытое — значок «Документы». Название объекта — так же (smoke #226), см. site_lab_empty_account.py.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/header-title-fit")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures/test_chamber.stl")
PATHS = ["/lab", "/modelplace", "/knowledge", "/factory", "/account/activity", "/account/plan", "/account/notifications", "/legal/privacy", "/legal/offer"]
# Кабинет: в шапке названия нет (22.12), проверяется только это
ACCOUNT_PATHS = {"/account/activity", "/account/plan", "/account/notifications"}
CONV = re.compile(r"/api/conversations(\?.*)?$")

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
    // Две строки: правый отступ блока (pe-1.5) держит подложку строки, перенесённой по символам, — строка в нём видна целиком,
    // но scrollWidth его учитывает (CI #234: строка 242 при правом крае 246, scrollWidth 196 > 194). Поэтому, как в
    // site_header_long_title, — каждая строка внутри блока; в одну строку — по scrollWidth (многоточие)
    cut: box.dataset.fit === 'two'
      ? [...span.getClientRects()].some((l) => l.right > r(box).right + 0.5 || l.left < r(box).left - 0.5) || box.scrollHeight > box.clientHeight + 1
      : box.scrollWidth > box.clientWidth + 1 || r(span).right > r(box).right + 1,
    icon: icon ? { label: icon.getAttribute('aria-label'), visible: getComputedStyle(icon).visibility === 'visible' && r(icon).width > 0, right: r(icon).right } : null,
    actionsLeft: actions.left,
    // для разбора падений: размеры блока и строк названия
    dbg: { sw: box.scrollWidth, cw: box.clientWidth, sh: box.scrollHeight, ch: box.clientHeight, box: [r(box).left, r(box).right],
           lines: [...span.getClientRects()].map((x) => [Math.round(x.left * 10) / 10, Math.round(x.right * 10) / 10, Math.round(x.top), Math.round(x.bottom)]),
           cls: box.className.replace(/.*truncate/, '').trim(), font: document.fonts.status, spans: span.textContent.length },
  };
}"""


def no_chats(route):
    # Лаборатория без чатов: в шапке название раздела, а не чата
    if route.request.method != "GET":
        return route.fallback()
    return route.fulfill(status=200, content_type="application/json", body=json.dumps({"items": [], "total": 0}))


bad, icons = [], 0
with sync_playwright() as p:
    browser = p.chromium.launch()
    for lang in ("ru", "en", "zh"):
        for mode in ("guest", "user"):
            for width in (360, 390):
                ctx = browser.new_context(viewport={"width": width, "height": 800})
                init = f"localStorage.setItem('zapusk.cookieConsent','all');localStorage.setItem('zapusk.lang','{lang}');"
                if mode == "user":
                    init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',%s);" % json.dumps(json.dumps(USER, ensure_ascii=False))
                ctx.add_init_script(init)
                page = ctx.new_page()
                SiteMock(STL).install(page)
                page.route(CONV, no_chats)
                for path in PATHS:
                    page.goto(BASE + path)
                    if path in ACCOUNT_PATHS:
                        # 22.12 (дизайнер): у страниц кабинета названия в шапке нет — большой h1 на странице (не ждём 6 с).
                        # Проверяем и гостя, и пользователя (ревью #314): у гостя эти страницы открываются с тем же h1
                        try:
                            page.get_by_role("heading", level=1).first.wait_for(state="visible", timeout=10000)
                        except Exception:
                            bad.append(("нет видимого h1 в кабинете", lang, mode, width, path))
                        if page.locator("header [data-header-title] > span").count():
                            bad.append(("название в шапке кабинета", lang, mode, width, path))
                        print("ok  h1 кабинета", lang, mode, width, path, flush=True)
                        continue
                    try:
                        page.wait_for_selector("header [data-header-title] > span", state="attached", timeout=6000)
                    except Exception:
                        continue  # у гостя часть разделов кабинета уводит на вход — там нет названия
                    page.wait_for_timeout(400)
                    info = page.evaluate(READ)
                    if not info:
                        continue
                    where = (lang, mode, width, path, info["text"], info["fit"])
                    if info["fit"] == "none":
                        icons += 1
                        ic = info["icon"]
                        if not ic or not ic["visible"] or ic["label"] != info["text"] or ic["right"] > info["actionsLeft"] - 4:
                            bad.append(("значок", *where, ic))
                        if lang == "ru" and mode == "user":
                            page.screenshot(path=str(OUT / f"{path.strip('/').replace('/', '-')}-{width}.png"), clip={"x": 0, "y": 0, "width": width, "height": 72})
                    elif info["visible"] and info["cut"]:
                        bad.append(("обрезано", *where, info["dbg"]))
                        page.screenshot(path=str(OUT / f"cut-{lang}-{mode}-{width}-{path.strip('/').replace('/', '-')}.png"), clip={"x": 0, "y": 0, "width": width, "height": 72})
                    print("BAD" if bad and bad[-1][1:7] == where else "ok ", *where, flush=True)
                ctx.close()
    browser.close()

(OUT / "report.json").write_text(json.dumps(bad, ensure_ascii=False, indent=1), encoding="utf-8")
assert not bad, f"название раздела в шапке: {bad}"
assert icons > 0, "ни разу не понадобился значок вместо названия — проверка ничего не проверила"
print("OK, значков вместо названия:", icons)
