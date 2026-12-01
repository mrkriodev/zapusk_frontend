"""Сайт /statistics против настоящего стенда ядра знаний (после admin/e2e/knowledge_real_backend.py).

GET /knowledge/stats кешируется на сервере 5 минут — ждём, пока кеш обновится после загрузок.
python3 e2e/site_knowledge_real.py [OUT_DIR]   (сайт собран с VITE_API_URL=http://localhost:8089/v1 на :4195)
"""
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "admin" / "e2e"))
from ideas2_screens_helpers import ARGS, no_clip  # noqa: E402

API = "http://localhost:8089/v1"
SITE = "http://localhost:4195"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/home/user/workspace/dev-manager/drafts/knowledge/real")
OUT.mkdir(parents=True, exist_ok=True)


def fresh_stats(timeout=330):
    end = time.monotonic() + timeout
    while True:
        st = requests.get(API + "/knowledge/stats", timeout=10).json()
        if st["sources_total"] > 0 or time.monotonic() > end:
            return st
        time.sleep(10)


def shot(page, name, max_h=4200):
    page.wait_for_timeout(500)
    size = page.viewport_size
    h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
    page.set_viewport_size({"width": size["width"], "height": min(max(h + 48, size["height"]), max_h)})
    page.wait_for_timeout(800)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"))
    page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


stats = fresh_stats()
assert stats["sources_total"] > 0, stats
print("stats", stats["updated_at"], stats["sources_total"], stats["points_total"], datetime.now(timezone.utc).isoformat())
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    for name, opts, theme, lang in [
        ("s01_statistics_light", {"viewport": {"width": 1440, "height": 950}}, "light", "ru"),
        ("s02_statistics_dark", {"viewport": {"width": 1440, "height": 950}}, "dark", "ru"),
        ("s03_statistics_phone", {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True, "device_scale_factor": 2}, "light", "ru"),
        ("s04_statistics_en", {"viewport": {"width": 1440, "height": 950}}, "light", "en"),
    ]:
        ctx = browser.new_context(locale="ru-RU", timezone_id="Europe/Moscow", **opts)
        ctx.add_init_script("localStorage.setItem('zapusk.theme','%s');localStorage.setItem('zapusk.lang','%s');" % (theme, lang))
        sp = ctx.new_page()
        errs = []
        sp.on("pageerror", lambda e: errs.append(str(e)))
        sp.goto(SITE + "/statistics")
        sp.locator("#core-growth").wait_for(timeout=15000)
        expect(sp.get_by_text(re.compile("Сервер статистики недоступен|Statistics server"))).to_have_count(0)
        expect(sp.get_by_text(f"{stats['sources_total']}", exact=True).first).to_be_visible()
        for s in stats["recent_public_sources"][:1]:
            expect(sp.get_by_text(s["title"]).first).to_be_visible()
        shot(sp, name)
        assert not errs, errs
        ctx.close()
    browser.close()
print("OK — сайт /statistics, настоящий стенд")
