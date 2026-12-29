"""Инженерный справочник (/spravochnik): главная, разделы, 15 страниц, 4 калькулятора, CTA в Лабораторию.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_spravochnik.py [OUT_DIR]

Проверяет: формулы отрисованы KaTeX (и в пререндере), пометок [проверить] на странице нет,
плашка «Материал проходит инженерную проверку» есть (reviewed — только плашка), индексация по indexable (sprav_seo.py):
статьи и главная без noindex с canonical/og:url/hreflang, разделы «noindex, follow»; sitemap — главная и indexable-статьи;
JSON-LD Article/FAQPage/BreadcrumbList валидны, адреса = canonical, даты = updated (в сыром HTML и в браузере),
значения калькуляторов по умолчанию (примеры из материалов), запрос из CTA попадает в строку ввода Лаборатории,
нет горизонтальной прокрутки на 390. Скриншоты страницы и калькулятора: 1440 и 390, светлая и тёмная.
"""
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from selectbox_pick import pick as sb_pick  # noqa: E402
from site_mock_api import USER, SiteMock  # noqa: E402
import sprav_seo  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/spravochnik")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]

PAGES = {
    "raschety": ["progib-balki", "raschet-balki-na-prochnost", "poteri-davleniya-v-truboprovode", "moment-inercii-secheniya"],
    "svoystva": ["modul-yunga", "koefficient-puassona", "predel-tekuchesti", "plotnost-stali", "chislo-reynoldsa"],
    "formuly": ["uravnenie-bernulli", "uravnenie-sostoyaniya-idealnogo-gaza"],
    "materialy": ["stal-09g2s", "stal-40h", "stal-12h18n10t", "splav-d16t"],
}
NUM = r"[\s\u00a0\u202f]"


def lds(page):
    out = []
    for raw in page.locator('script[type="application/ld+json"]').all_text_contents():
        data = json.loads(raw)
        out.extend(data if isinstance(data, list) else [data])
    return out


def ld(page, kind):
    hits = [x for x in lds(page) if x.get("@type") == kind]
    assert hits, f"нет JSON-LD {kind}: {[x.get('@type') for x in lds(page)]}"
    return hits[0]


def no_overflow(page):
    overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert overflow <= 0, f"горизонтальная прокрутка {overflow}px"


def static_checks():
    """Пререндер (сырой HTML без JS): KaTeX, плашка, правила индексации и JSON-LD; пометок нет; sitemap — главная и indexable"""
    for path in ["/spravochnik"] + [f"/spravochnik/{s}" for s in PAGES]:
        html = urllib.request.urlopen(f"{BASE}{path}/").read().decode()
        sprav_seo.check_head(sprav_seo.head_of_html(html), path, "ru", f"{path} HTML")
        sprav_seo.check_ld(sprav_seo.lds_of_html(html), path, "ru", f"{path} HTML")
    for section, slugs in PAGES.items():
        for slug in slugs:
            path = f"/spravochnik/{section}/{slug}"
            html = urllib.request.urlopen(f"{BASE}{path}/").read().decode()
            assert 'class="katex"' in html, f"{slug}: нет KaTeX в пререндере"
            assert "katex-error" not in html, f"{slug}: ошибка KaTeX"
            assert "[проверить" not in html, f"{slug}: пометка [проверить] в HTML"
            assert "Проверка расчёта" not in html, f"{slug}: блок «Проверка расчёта» в HTML"
            if sprav_seo.front(path).get("reviewed") != "true":
                assert 'data-testid="sprav-review-banner"' in html, f"{slug}: нет плашки"
            sprav_seo.check_head(sprav_seo.head_of_html(html), path, "ru", f"{slug} HTML")
            sprav_seo.check_ld(sprav_seo.lds_of_html(html), path, "ru", f"{slug} HTML")
    sitemap = urllib.request.urlopen(f"{BASE}/sitemap.xml").read().decode()
    locs = set(re.findall(r"<loc>([^<]+)</loc>", sitemap))
    sprav = {u for u in locs if "/spravochnik" in u}
    want = {sprav_seo.ORIGIN + "/spravochnik"} | {sprav_seo.ORIGIN + p for p in sprav_seo.all_articles() if sprav_seo.indexable(p)}
    assert sprav == want, f"sitemap справочника: лишние {sorted(sprav - want)}, нет {sorted(want - sprav)}"
    for block in re.findall(r"<url>([\s\S]*?)</url>", sitemap):
        loc = re.search(r"<loc>([^<]+)</loc>", block).group(1)
        if "/spravochnik/" in loc:
            path = loc[len(sprav_seo.ORIGIN):]
            lastmod = re.search(r"<lastmod>([^<]+)</lastmod>", block).group(1)
            assert lastmod == sprav_seo.front(path)["updated"], f"{path}: lastmod {lastmod}"
    print("сырой HTML и sitemap ok:", len(sprav), "адресов справочника")


def context(p, width, theme, signed_in=True):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    init = f"localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','{theme}');"
    if signed_in:
        init += ("localStorage.setItem('zapusk.authToken','site-token');"
                 "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock("/tmp/test_chamber.stl").install(page)
    return browser, page, errors


def shot_el(page, loc, path):
    """Скриншот блока целиком: окно временно вытягивается на всю высоту прокрутки <main>, чтобы шапка не перекрывала блок"""
    # Формулы отрисованы KaTeX: исходный TeX на экран не попадает
    assert "\\begin{" not in loc.inner_text() and "\\dfrac" not in loc.inner_text(), loc.inner_text()
    vp = page.viewport_size
    full = page.evaluate("() => { const m = document.querySelector('main'); return Math.ceil((m ? m.scrollHeight + m.getBoundingClientRect().top : document.documentElement.scrollHeight)); }")
    page.set_viewport_size({"width": vp["width"], "height": max(vp["height"], full)})
    page.wait_for_timeout(300)
    loc.screenshot(path=path)
    page.set_viewport_size(vp)


def open_page(page, path):
    page.goto(BASE + path)
    expect(page.get_by_role("heading", level=1)).to_be_visible(timeout=15000)


def check_article(page, path, mobile):
    open_page(page, path)
    expect(page.get_by_test_id("sprav-review-banner")).to_contain_text("Материал проходит инженерную проверку")
    expect(page.locator(".katex").first).to_be_visible()
    assert page.locator(".katex-error").count() == 0
    body = page.locator("main").inner_text()
    assert "[проверить" not in body and "Проверка расчёта" not in body and "{{" not in body, body[:400]
    sprav_seo.check_head(sprav_seo.head_of_page(page), path, "ru", f"{path} браузер")
    sprav_seo.check_ld(lds(page), path, "ru", f"{path} браузер")
    article = ld(page, "Article")
    assert article["inLanguage"] == "ru", article
    faq = ld(page, "FAQPage")
    assert len(faq["mainEntity"]) >= 2 and all("\\(" not in q["acceptedAnswer"]["text"] for q in faq["mainEntity"]), faq
    crumbs = ld(page, "BreadcrumbList")["itemListElement"]
    assert [c["position"] for c in crumbs] == [1, 2, 3] and crumbs[0]["item"].endswith("/spravochnik"), crumbs
    expect(page.get_by_test_id("sprav-lab")).to_be_visible()
    if mobile:
        no_overflow(page)


def run(p, theme, width):
    mobile = width < 600
    tag = f"{width}_{theme}"
    browser, page, errors = context(p, width, theme)

    # главная справочника: 4 раздела, 15 материалов, индексируется (canonical на себя)
    open_page(page, "/spravochnik")
    expect(page.get_by_role("heading", level=1)).to_have_text("Инженерный справочник")
    expect(page.get_by_test_id("sprav-review-banner")).to_be_visible()
    sprav_seo.check_head(sprav_seo.head_of_page(page), "/spravochnik", "ru", "/spravochnik браузер")
    for section, slugs in PAGES.items():
        for slug in slugs:
            expect(page.locator(f'a[href="/spravochnik/{section}/{slug}"]').first).to_be_visible()
    if mobile:
        no_overflow(page)
    page.screenshot(path=str(OUT / f"hub_{tag}.png"), full_page=not mobile)

    # прогиб: страница, калькулятор со значениями из примера (двутавр 20, q = 10 кН/м, L = 4 м)
    check_article(page, "/spravochnik/raschety/progib-balki", mobile)
    page.screenshot(path=str(OUT / f"page_progib_{tag}.png"), full_page=False)
    calc = page.get_by_test_id("calc-deflection")
    calc.scroll_into_view_if_needed()
    expect(calc.get_by_test_id("calc-f")).to_have_text("8,79")
    expect(calc.get_by_test_id("calc-fu")).to_have_text(re.compile(r"^23,3"))
    expect(calc.get_by_test_id("calc-verdict")).to_have_attribute("data-ok", "true")
    shot_el(page, calc, str(OUT / f"calc_progib_{tag}.png"))
    if mobile:
        no_overflow(page)
    # недопустимое значение: поле с ошибкой, результат скрыт
    calc.get_by_test_id("calc-L").fill("0")
    expect(calc.get_by_test_id("calc-invalid")).to_be_visible()
    calc.get_by_test_id("calc-L").fill("4")
    expect(calc.get_by_test_id("calc-f")).to_have_text("8,79")
    if not mobile:
        # свой выпадающий список мышью (T74, PR B): длинный список двутавров, выбор и возврат
        sb_pick(page, calc.get_by_test_id("calc-beam"), "24")
        expect(calc.get_by_test_id("calc-f")).not_to_have_text("8,79")
        sb_pick(page, calc.get_by_test_id("calc-beam"), "20")
        expect(calc.get_by_test_id("calc-f")).to_have_text("8,79")

    # прочность: σ = 108,7 МПа, τ = 21,7 МПа
    check_article(page, "/spravochnik/raschety/raschet-balki-na-prochnost", mobile)
    calc = page.get_by_test_id("calc-strength")
    expect(calc.get_by_test_id("calc-sigma")).to_have_text(re.compile(r"^108,7"))
    expect(calc.get_by_test_id("calc-tau")).to_have_text(re.compile(r"^21,7"))
    expect(calc.get_by_test_id("calc-verdict")).to_have_attribute("data-ok", "true")
    shot_el(page, calc, str(OUT / f"calc_strength_{tag}.png"))

    # трубопровод: d 50, L 100, Q 5 → Re 35 248, Δp 12,63 кПа
    check_article(page, "/spravochnik/raschety/poteri-davleniya-v-truboprovode", mobile)
    calc = page.get_by_test_id("calc-pipe")
    expect(calc.get_by_test_id("calc-Re")).to_have_text(re.compile(rf"^35{NUM}248"))
    expect(calc.get_by_test_id("calc-dp-fr")).to_have_text(re.compile(r"^12,63"))
    shot_el(page, calc, str(OUT / f"calc_pipe_{tag}.png"))

    # момент инерции: прямоугольник 100×200 → Ix 6 667 см⁴; ссылка в калькулятор прогиба несёт I
    check_article(page, "/spravochnik/raschety/moment-inercii-secheniya", mobile)
    calc = page.get_by_test_id("calc-section")
    expect(calc.get_by_test_id("calc-I")).to_have_text(re.compile(rf"^6{NUM}66[67]"))
    expect(calc.get_by_test_id("calc-sketch")).to_be_visible()
    shot_el(page, calc, str(OUT / f"calc_section_{tag}.png"))
    calc.get_by_test_id("calc-to-deflection").click()
    expect(page).to_have_url(re.compile(r"/spravochnik/raschety/progib-balki\?"), timeout=10000)
    expect(page.get_by_test_id("calc-deflection").get_by_test_id("calc-section-mode")).to_have_value("section")

    # страницы без калькулятора: плашка, формулы, JSON-LD
    if not mobile and theme == "light":
        for section, slugs in PAGES.items():
            for slug in slugs:
                if section != "raschety":
                    check_article(page, f"/spravochnik/{section}/{slug}", mobile)
    else:
        check_article(page, "/spravochnik/materialy/stal-09g2s", mobile)
    page.screenshot(path=str(OUT / f"page_material_{tag}.png"), full_page=False)

    # CTA «Посчитать в Лаборатории»: готовый запрос попадает в строку ввода Лаборатории
    open_page(page, "/spravochnik/raschety/progib-balki")
    prompt = page.get_by_test_id("sprav-lab-prompt")
    prompt.scroll_into_view_if_needed()
    text = prompt.input_value()
    assert "\\(" not in text and "{" not in text, text
    page.get_by_test_id("sprav-lab-go").click()
    expect(page).to_have_url(BASE + "/lab", timeout=15000)
    expect(page.locator("#lab-chat-input")).to_have_value(text.strip(), timeout=15000)

    assert not errors, errors
    browser.close()


def main():
    static_checks()
    with sync_playwright() as p:
        for theme, width in (("light", 1440), ("dark", 1440), ("light", 390), ("dark", 390)):
            run(p, theme, width)
        # en: статья и калькулятор переведены (10.12); подробно — e2e/site_spravochnik_i18n.py
        browser, page, errors = context(p, 1440, "light")
        page.add_init_script("localStorage.setItem('zapusk.lang','en');")
        open_page(page, "/spravochnik/raschety/progib-balki")
        expect(page.get_by_role("heading", level=1)).to_contain_text("Beam deflection")
        expect(page.get_by_test_id("sprav-russian-only")).to_have_count(0)
        expect(page.get_by_test_id("calc-deflection")).to_contain_text("Deflection f")
        assert not errors, errors
        browser.close()
    print("site_spravochnik: ok")


if __name__ == "__main__":
    main()
