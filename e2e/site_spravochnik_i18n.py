"""Справочник на en/zh (10.12, Игорь: «статьи переводи»): главная, 4 раздела и 15 статей на ru/en/zh.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_spravochnik_i18n.py [OUT_DIR]

Язык задаётся ?lang=ru|en|zh (так же его видят поисковики по hreflang) и, отдельно, сохранённым zapusk.lang.
Проверяет: <html lang>, h1 и <title> на языке страницы; в видимом тексте en (и zh, когда есть content-zh) нет кириллицы,
кроме имён собственных (ЗАПУСК); нет плашки «доступны на русском»; BreadcrumbList на языке, последний элемент = h1;
Article.inLanguage и @id с ?lang=; hreflang ru/en/zh/x-default, canonical и og:url с ?lang=; robots noindex не изменился;
запрос в Лабораторию из калькулятора без кириллицы. Скриншоты en: 1440 и 390, светлая и тёмная.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/spravochnik_i18n")
OUT.mkdir(parents=True, exist_ok=True)
ROOT = Path(__file__).resolve().parent.parent / "src/spravochnik"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]

PAGES = {
    "raschety": ["progib-balki", "raschet-balki-na-prochnost", "poteri-davleniya-v-truboprovode", "moment-inercii-secheniya"],
    "svoystva": ["modul-yunga", "koefficient-puassona", "predel-tekuchesti", "plotnost-stali", "chislo-reynoldsa"],
    "formuly": ["uravnenie-bernulli", "uravnenie-sostoyaniya-idealnogo-gaza"],
    "materialy": ["stal-09g2s", "stal-40h", "stal-12h18n10t", "splav-d16t"],
}
ARTICLES = [f"/spravochnik/{s}/{slug}" for s, slugs in PAGES.items() for slug in slugs]
HUBS = ["/spravochnik"] + [f"/spravochnik/{s}" for s in PAGES]
# Язык проверяется строго (ни одной русской строки), когда переведены все 15 статей
STRICT = [lang for lang in ("en", "zh") if all((ROOT / f"content-{lang}" / s / f"{slug}.md").exists() for s, slugs in PAGES.items() for slug in slugs)]
CYR = re.compile(r"[А-Яа-яЁё]")
PROPER = re.compile(r"АО\s«ЗАПУСК»|ЗАПУСК")


def cyrillic(text):
    """Русские фрагменты текста без имён собственных"""
    return sorted({m.strip() for m in re.findall(r"[^\n]{0,25}[А-Яа-яЁё][^\n]{0,25}", PROPER.sub("", text)) if CYR.search(m)})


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


def url(path, lang):
    return path if lang == "ru" else f"{path}?lang={lang}"


def check(page, path, lang, article):
    page.goto(BASE + url(path, lang))
    # Ждём приложение, а не пререндер: статический HTML может быть другой страницы (адрес без слэша)
    expect(page.get_by_test_id("sprav-page" if article else "sprav-index")).to_be_visible(timeout=15000)
    h1 = page.get_by_role("heading", level=1)
    expect(h1).to_be_visible()
    expect(page.locator("html")).to_have_attribute("lang", re.compile(f"^{lang}"))
    strict = lang in STRICT
    if strict:
        expect(h1).not_to_have_text(CYR, timeout=15000)
    elif lang != "ru" and article:
        expect(page.get_by_test_id("sprav-russian-only")).to_be_visible(timeout=15000)
    title = h1.inner_text().strip()
    # Текст на экране, включая пункты выпадающих списков калькуляторов
    text = page.locator("body").inner_text() + "\n" + "\n".join(page.locator("option").all_text_contents())
    if strict:
        bad = cyrillic(text) + cyrillic(page.title())
        assert not bad, f"{lang} {path}: русские строки {bad[:10]}"
        assert page.get_by_test_id("sprav-russian-only").count() == 0, f"{lang} {path}: плашка «доступны на русском»"
    elif lang == "ru":
        assert CYR.search(title), f"ru {path}: h1 {title!r}"
    # hreflang: ru без параметра, en/zh с ?lang=, x-default = ru; canonical — сама страница
    alt = {el.get_attribute("hreflang"): el.get_attribute("href") for el in page.locator('link[rel="alternate"][hreflang]').all()}
    assert set(alt) == {"ru", "en", "zh", "x-default"}, f"{path}: hreflang {alt}"
    for code in ("ru", "en", "zh"):
        assert alt[code].endswith(url(path, code)), f"{path}: hreflang {code} {alt[code]}"
    assert alt["x-default"] == alt["ru"], alt
    # canonical есть только у индексируемых страниц (noindex — без canonical, как в Seo.tsx)
    canonical = page.locator('link[rel="canonical"]')
    if canonical.count():
        assert canonical.get_attribute("href").endswith(url(path, lang)), f"{lang} {path}: canonical {canonical.get_attribute('href')}"
    og = page.locator('meta[property="og:url"]')
    if og.count():
        assert og.get_attribute("content").endswith(url(path, lang)), f"{lang} {path}: og:url {og.get_attribute('content')}"
    if article:
        expect(page.locator('meta[name="robots"]')).to_have_attribute("content", re.compile("noindex"))
        crumbs = ld(page, "BreadcrumbList")["itemListElement"]
        assert crumbs[-1]["name"] == title, f"{lang} {path}: последняя крошка {crumbs[-1]['name']!r} ≠ h1 {title!r}"
        if strict:
            assert not any(CYR.search(c["name"]) for c in crumbs), f"{lang} {path}: крошки {crumbs}"
            art = ld(page, "Article")
            assert art["inLanguage"] == lang and art["headline"] == title, art
            assert art["mainEntityOfPage"]["@id"].endswith(url(path, lang)), art
            faq = json.dumps(ld(page, "FAQPage"), ensure_ascii=False)
            assert not cyrillic(faq), f"{lang} {path}: FAQPage {cyrillic(faq)[:5]}"
            prompt = page.get_by_test_id("sprav-lab-prompt")
            if prompt.count():
                assert not cyrillic(prompt.input_value()), f"{lang} {path}: запрос в Лабораторию {prompt.input_value()!r}"
    return title


def main():
    print("strict:", STRICT)
    titles = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        try:
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
            ctx.add_init_script("localStorage.setItem('zapusk.theme','light');")
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            SiteMock("/tmp/test_chamber.stl").install(page)
            for lang in ("ru", "en", "zh"):
                for path in HUBS + ARTICLES:
                    titles[(lang, path)] = check(page, path, lang, path in ARTICLES)
                print(lang, "ok:", len(HUBS) + len(ARTICLES), "страниц")
            for lang in STRICT:
                for path in ARTICLES:
                    assert titles[(lang, path)] != titles[("ru", path)], f"{lang} {path}: h1 не переведён"
            # Сохранённый язык без ?lang= тоже переключает статью
            ctx.add_init_script("localStorage.setItem('zapusk.lang','en');")
            page2 = ctx.new_page()
            SiteMock("/tmp/test_chamber.stl").install(page2)
            page2.goto(BASE + ARTICLES[0])
            expect(page2.get_by_role("heading", level=1)).to_have_text(titles[("en", ARTICLES[0])], timeout=15000)
            assert not errors, errors
            ctx.close()
            # Скриншоты en
            for width in (1440, 390):
                for theme in ("light", "dark"):
                    mobile = width < 600
                    c = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="en-US",
                                            has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
                    c.add_init_script(f"localStorage.setItem('zapusk.theme','{theme}');")
                    pg = c.new_page()
                    SiteMock("/tmp/test_chamber.stl").install(pg)
                    for name, path in (("index", "/spravochnik"), ("strength", "/spravochnik/raschety/raschet-balki-na-prochnost"), ("d16t", "/spravochnik/materialy/splav-d16t")):
                        pg.goto(BASE + url(path, "en"))
                        expect(pg.get_by_role("heading", level=1)).to_be_visible(timeout=15000)
                        pg.wait_for_timeout(400)
                        overflow = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                        assert overflow <= 0, f"{path} {width}: горизонтальная прокрутка {overflow}px"
                        pg.screenshot(path=str(OUT / f"en_{name}_{width}_{theme}.png"), full_page=name != "strength")
                    c.close()
        finally:
            browser.close()
    print("site_spravochnik_i18n: OK")


if __name__ == "__main__":
    main()
