"""Юридические документы (/legal/*): текст выровнен по ширине листа, с переносами.

    npm run build && npx vite preview --port 4173 &
    SITE_E2E_URL=http://localhost:4173 python3 e2e/site_legal_justify.py [OUT_DIR] [--shots-only PREFIX]

Сценарии:
1. Абзацы документа (.legal-doc > p, li): text-align: justify, последняя строка — влево (text-align-last: left),
   hyphens: auto; у <article> lang="ru" (тексты только на русском, на en — тоже ru).
2. По левому краю остаются: заголовки (абзац целиком из <strong>), шапка («Редакция от», «г. Москва …»), реквизиты (абзацы после «Реквизиты»),
   ячейки таблиц, плашка «Проект документа» (вне текста документа).
3. Все документы из src/constants/legal.ts: без горизонтальной прокрутки на 390, без ошибок на странице.
4. Скриншоты /legal/offer: 1440 светлая, 390 светлая, 390 тёмная.
   --shots-only PREFIX — только скриншоты (для «до» на сборке без правки).
"""
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock  # noqa: E402

STL = os.environ.get("STL", str(Path(__file__).parent / "fixtures" / "test_chamber.stl"))
BASE = os.environ.get("SITE_E2E_URL", os.environ.get("BASE", "http://localhost:4173")).rstrip("/")
args = [a for a in sys.argv[1:]]
PREFIX = None
if "--shots-only" in args:
    i = args.index("--shots-only")
    PREFIX = args[i + 1]
    del args[i:i + 2]
OUT = Path(args[0] if args else "e2e/out")
OUT.mkdir(parents=True, exist_ok=True)
DOCS = ["terms", "license", "aup", "privacy", "consent", "consent-modelplace", "offer", "refund"]
# документы со строкой шапки «г. Москва Дата …» (v1: город и даты — отдельными строками)
CITY_DOCS = {"offer", "refund"}
# редакция 2 (16.12.2026): шапка одной фразой «г. Москва. Редакция № 2 от 16.12.2026. Вступает в силу …»
CITY_V2_DOCS = {"terms", "license", "aup"}


def new_page(browser, width=1440, height=900, dark=False, lang="ru"):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow",
                              service_workers="block", device_scale_factor=1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock(STL).install(page)
    return page, errors


def open_doc(page, slug):
    page.goto(f"{BASE}/legal/{slug}")
    art = page.locator("article.legal-doc")
    expect(art).to_be_visible()
    expect(art.locator("p").first).to_be_visible()
    return art


def shot(page, name):
    # Текст начала оферты: преамбула и раздел 1 — абзацы в несколько строк
    page.locator("article.legal-doc > p").nth(5).scroll_into_view_if_needed()
    page.evaluate("() => { const m = document.querySelector('main'); m.scrollTop = Math.max(0, m.scrollTop - 120); }")
    page.wait_for_timeout(200)
    page.screenshot(path=str(OUT / f"{name}.png"))
    print("saved", OUT / f"{name}.png")


STYLE_JS = """(art) => {
  const st = (e) => { const s = getComputedStyle(e); return { align: s.textAlign, last: s.textAlignLast, hyph: s.hyphens || s.webkitHyphens }; };
  const ps = [...art.querySelectorAll(':scope > p')];
  return {
    lang: art.getAttribute('lang'),
    body: ps.filter((p) => !p.classList.contains('legal-heading') && !p.classList.contains('legal-requisites')).map((p) => ({ t: p.textContent.slice(0, 40), ...st(p) })),
    headings: ps.filter((p) => p.classList.contains('legal-heading')).map((p) => ({ t: p.textContent.slice(0, 40), ...st(p) })),
    requisites: ps.filter((p) => p.classList.contains('legal-requisites')).map((p) => ({ t: p.textContent.slice(0, 40), ...st(p) })),
    cells: [...art.querySelectorAll('td, th')].map((c) => st(c).align),
    li: [...art.querySelectorAll('li')].map((l) => st(l).align),
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1 || art.scrollWidth > art.clientWidth + 1,
  };
}"""


def check_doc(page, slug, width):
    art = open_doc(page, slug)
    r = art.evaluate(STYLE_JS)
    assert r["lang"] == "ru", (slug, r["lang"])
    assert r["body"], slug
    for p in r["body"]:
        assert p["align"] == "justify" and p["last"] == "left" and p["hyph"] == "auto", (slug, p)
    assert r["headings"], f"{slug}: заголовки не найдены"
    for p in r["headings"]:
        assert p["align"] in ("left", "start"), (slug, p)
    for a in r["cells"]:
        assert a in ("left", "start"), (slug, a)
    for a in r["li"]:
        assert a == "justify", (slug, a)
    assert not r["overflow"], f"{slug}: горизонтальная прокрутка на {width}"
    return r


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        if PREFIX:
            for width, dark in ((1440, False), (390, False), (390, True)):
                page, _ = new_page(browser, width=width, height=844 if width == 390 else 900, dark=dark)
                open_doc(page, "offer")
                shot(page, f"{PREFIX}_offer_{width}_{'dark' if dark else 'light'}")
                page.context.close()
            browser.close()
            return

        # 1–3: все документы на 1440 и 390
        for width in (1440, 390):
            page, errors = new_page(browser, width=width, height=844 if width == 390 else 900)
            for slug in DOCS:
                r = check_doc(page, slug, width)
                if slug == "offer":
                    # реквизиты Платформы (раздел 16) — по левому краю, без переносов
                    assert r["requisites"] and all(x["align"] in ("left", "start") and x["hyph"] == "manual" for x in r["requisites"]), r["requisites"]
                    assert any(h["t"].startswith("ПУБЛИЧНАЯ ОФЕРТА") for h in r["headings"]), r["headings"]
                    # шапка: «Редакция от …», «г. Москва …» — по левому краю
                    assert any(x["t"].startswith("г. Москва") for x in r["requisites"]), r["requisites"]
                    assert any(x["t"].startswith("Редакция от") for x in r["requisites"]), r["requisites"]
                if slug == "consent-modelplace":
                    # шапка «Редакция № 1 от … Адрес публикации: …» — по левому краю, адрес не растягивается
                    head = [x for x in r["requisites"] if x["t"].startswith("Редакция № 1 от")]
                    assert head and all(x["align"] in ("left", "start") for x in head), r["requisites"]
                # шапка «г. Москва Дата …»: город и каждая дата — с новой строки (в DOCX там табуляция)
                city = page.locator("article.legal-doc > p.legal-requisites").filter(has_text=re.compile(r"^\s*г\. Москва"))
                if slug in CITY_DOCS:
                    expect(city).to_have_count(1)
                    lines = city.first.evaluate("(e) => e.innerText.split('\\n').map((s) => s.trim())")
                    assert lines[0] == "г. Москва", (slug, lines)
                    assert all(x.startswith("Дата ") for x in lines[1:]) and len(lines) >= 2, (slug, lines)
                if slug in CITY_V2_DOCS:
                    expect(city).to_have_count(1)
                    lines = city.first.evaluate("(e) => e.innerText.split('\\n').map((s) => s.trim()).filter(Boolean)")
                    assert len(lines) == 1 and re.match(r"^г\. Москва\. Редакция № 2 от \d{2}\.\d{2}\.\d{4}\. Вступает в силу", lines[0]), (slug, lines)
                    assert city.first.evaluate("(e) => getComputedStyle(e).textAlign") in ("left", "start"), slug
            # плашка «Проект документа» (если включена) — вне текста и не по ширине
            note = page.get_by_role("note").filter(has_text="Проект документа")
            if note.count():
                assert note.first.evaluate("(e) => getComputedStyle(e).textAlign") in ("left", "start")
            assert not errors, errors
            page.context.close()

        # абзац основного текста, начинающийся с «г. », — по ширине (строкой шапки считается только короткий абзац в начале)
        page, errors = new_page(browser, width=1440)
        body_city = ("г. Москва является местом заключения Оферты; споры, не урегулированные в претензионном порядке, "
                     "рассматриваются судом по месту нахождения Платформы, если иное не предусмотрено законодательством "
                     "о защите прав потребителей.")

        def inject(route):
            res = route.fetch()
            html = res.text()
            at = html.find("<p><strong>2.")
            assert at > 0, "в оферте нет раздела 2"
            route.fulfill(response=res, body=html[:at] + f"<p>{body_city}</p>" + html[at:])
        page.route("**/legal-docs/offer.html", inject)
        r = check_doc(page, "offer", 1440)
        assert any(x["t"] == body_city[:40] for x in r["body"]), "абзац «г. …» в тексте не выровнен по ширине"
        assert not any(x["t"] == body_city[:40] for x in r["requisites"]), r["requisites"]
        assert any(x["t"].startswith("г. МоскваДата") for x in r["requisites"]), r["requisites"]
        assert not errors, errors
        page.context.close()

        # en-интерфейс: текст документа на русском, lang="ru" и выравнивание те же
        page, errors = new_page(browser, width=390, height=844, lang="en")
        check_doc(page, "offer", 390)
        assert not errors, errors
        page.context.close()

        # 4: скриншоты, тёмная тема — фон карточки тёмный, текст светлый
        for width, dark in ((1440, False), (390, False), (390, True)):
            page, errors = new_page(browser, width=width, height=844 if width == 390 else 900, dark=dark)
            art = open_doc(page, "offer")
            if dark:
                lum = art.evaluate("""(e) => { const c = getComputedStyle(e.querySelector(':scope > p:nth-of-type(6)')).color.match(/\\d+/g).map(Number);
                                               return (c[0] + c[1] + c[2]) / 3; }""")
                assert lum > 150, f"тёмная тема: текст не светлый ({lum})"
            shot(page, f"after_offer_{width}_{'dark' if dark else 'light'}")
            assert not errors, errors
            page.context.close()
        browser.close()
    print("OK site_legal_justify")


if __name__ == "__main__":
    main()
