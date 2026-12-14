"""FingerprintJS без запроса статистики (monitoring: false) и согласие на cookie без изменений.

    VITE_YM_ID=114907777 npx vite build --outDir dist-ym && npx vite preview --outDir dist-ym --port 4175 --strictPort &
    SITE_E2E_URL_YM=http://localhost:4175 python3 e2e/site_fp_monitoring.py OUT_DIR

Библиотека отправляет запрос на m1.openfpcdn.io с вероятностью 0,1 % (Math.random() < 0.001) — в проверке
Math.random всегда 0, так что без monitoring: false запрос ушёл бы каждый раз. Проверки для выбора «нет», «Только необходимые» и «Принять»:
  — FingerprintJS отработал (localStorage.userId появился), запросов к openfpcdn.io нет;
  — баннер и Метрика ведут себя как раньше: нет выбора — баннер, tag.js нет; necessary — без баннера и tag.js; all — tag.js один раз.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_metrica_consent import new_page  # noqa: E402

BASE_YM = os.environ.get("SITE_E2E_URL_YM", "http://localhost:4175")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/fp_monitoring")
OUT.mkdir(parents=True, exist_ok=True)
failures: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for consent in (None, "necessary", "all"):
            ctx, page, tags, other = new_page(browser, BASE_YM, consent=consent)
            ctx.add_init_script("Math.random = () => 0;")
            fp: list[str] = []
            ctx.route("**/*openfpcdn.io/**", lambda route: (fp.append(route.request.url), route.fulfill(status=204, body=""))[1])
            page.goto("/lab", wait_until="domcontentloaded")
            page.wait_for_selector("#root *", timeout=20000)
            page.wait_for_function("() => !!localStorage.getItem('userId')", timeout=20000)
            page.wait_for_timeout(1500)
            name = consent or "нет выбора"
            check(not fp, f"{name}: FingerprintJS отработал, запросов к openfpcdn.io нет ({fp})")
            banner = page.get_by_test_id("cookie-banner")
            if consent is None:
                expect(banner).to_be_visible()
                check(not tags, f"{name}: баннер виден, tag.js нет")
            elif consent == "necessary":
                expect(banner).to_have_count(0)
                check(not tags, f"{name}: баннера нет, tag.js нет")
            else:
                expect(banner).to_have_count(0)
                check(len(tags) == 1, f"{name}: баннера нет, tag.js запрошен один раз ({len(tags)})")
            ctx.close()
        browser.close()
    print(f"\n{len(failures)} FAIL" if failures else "\nвсё ок")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
