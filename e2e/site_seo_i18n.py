"""SEO на en/zh: description и заголовок вкладки каждой публичной страницы переведены (08.12).

    npm run build && npx vite preview --port 4173 --strictPort &
    BASE=http://localhost:4173 python3 e2e/site_seo_i18n.py OUT_DIR

Обходит все страницы из src/seo/pages.json, главную и разделы /spravochnik на en и zh. Ключ перевода —
дословно русский description, поэтому любая правка текста в pages.json без правки ключа в src/i18n/dict/shell.ts
(или landing.ts) оставляет на en/zh русское описание — здесь это ловится: в meta description и title нет кириллицы.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/seo-i18n")
OUT.mkdir(parents=True, exist_ok=True)
SEO = json.loads((Path(__file__).parent.parent / "src/seo/pages.json").read_text(encoding="utf-8"))
# Справочник: главная и разделы (title и description ставит сама страница, статьи — только на русском и не проверяются)
PATHS = [p["path"] for p in SEO["pages"]] + ["/spravochnik", "/spravochnik/raschety", "/spravochnik/svoystva", "/spravochnik/formuly", "/spravochnik/materialy"]
CYR = re.compile(r"[А-Яа-яЁё]")

READ = """() => ({ title: document.title, description: document.querySelector('meta[name=description]')?.content || '' })"""

STABLE_MS = 300
STABLE = """(ms) => {
  const s = document.title + '|' + (document.querySelector('meta[name=description]')?.content || '');
  if (window.__seoLast !== s) { window.__seoLast = s; window.__seoAt = performance.now(); return false; }
  return performance.now() - window.__seoAt >= ms;
}"""

bad = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    for lang in ("en", "zh"):
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}')")
        # API на этих страницах не нужно: запросы к бэкенду отвечают пустым 404, страницы остаются на месте
        ctx.route(re.compile(r"/api/"), lambda route: route.fulfill(status=404, body="{}", content_type="application/json"))
        page = ctx.new_page()
        for path in PATHS:
            page.goto(BASE + path)
            try:
                # словари en/zh грузятся отдельным чанком: ждём, пока описание перестанет быть русским
                page.wait_for_function(f"() => {{ const m = document.querySelector('meta[name=description]'); return m && !/[А-Яа-яЁё]/.test(m.content) && !/[А-Яа-яЁё]/.test(document.title); }}", timeout=6000)
            except Exception:
                pass
            # страница может поставить свои title/description после PageMeta (Справочник) — читаем, когда всё улеглось:
            # title и description не менялись STABLE_MS
            try:
                page.wait_for_function(STABLE, arg=STABLE_MS, polling=50, timeout=4000)
            except Exception:
                pass
            meta = page.evaluate(READ)
            ok = not CYR.search(meta["description"]) and not CYR.search(meta["title"])
            print("ok " if ok else "BAD", lang, path, "|", meta["title"], "|", meta["description"][:90])
            if not ok:
                bad.append((lang, path, meta))
        ctx.close()
    browser.close()

(OUT / "report.json").write_text(json.dumps(bad, ensure_ascii=False, indent=1), encoding="utf-8")
assert not bad, f"русский текст в SEO на en/zh: {[(l, p) for l, p, _ in bad]}"
print("OK", len(PATHS) * 2)
