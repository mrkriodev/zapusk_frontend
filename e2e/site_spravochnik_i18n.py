"""Справочник на en/zh (10.12, Игорь: «статьи переводи»): главная, 4 раздела и 15 статей на ru/en/zh.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/site_spravochnik_i18n.py [OUT_DIR]

Язык задаётся ?lang=ru|en|zh (так же его видят поисковики по hreflang) и, отдельно, сохранённым zapusk.lang.
Проверяет: <html lang>, h1 и <title> на языке страницы; в видимом тексте en (и zh, когда есть content-zh) нет кириллицы,
кроме имён собственных (ЗАПУСК); нет плашки «доступны на русском»; BreadcrumbList на языке, последний элемент = h1;
Article.inLanguage и @id с ?lang=; индексация по sprav_seo.py: hreflang ru/en/zh/x-default, canonical и og:url с ?lang=,
разделы «noindex, follow» без canonical/hreflang; ?lang=de и utm_* — canonical на чистый адрес;
запрос в Лабораторию из калькулятора без кириллицы. Скриншоты en и zh: 1440 и 390, светлая и тёмная.
Ревью #236: hreflang статьи — только на языки, где есть перевод; сбой загрузки перевода — повторы и русский текст
с плашкой, а не пустая статья; пререндер ?lang=en|zh (dist/…/index.<lang>.html) — canonical, hreflang и html lang на языке.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock  # noqa: E402
import sprav_seo  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
DIST = Path(os.environ.get("DIST_DIR", Path(__file__).resolve().parent.parent / "dist"))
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


def langs_of(path):
    """Языки страницы: главная и разделы — все; статья — ru и те, у которых есть файл перевода"""
    parts = path.strip("/").split("/")
    if len(parts) < 3:
        return {"ru", "en", "zh"}
    return {"ru"} | {lang for lang in ("en", "zh") if (ROOT / f"content-{lang}" / parts[1] / f"{parts[2]}.md").exists()}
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
    # индексация и JSON-LD: canonical/og:url/hreflang, разделы «noindex, follow» (sprav_seo.py)
    sprav_seo.check_head(sprav_seo.head_of_page(page), path, lang, f"{lang} {path}")
    sprav_seo.check_ld(lds(page), path, lang, f"{lang} {path}")
    if article:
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


def check_clean_canonical(browser):
    """Неизвестный язык и utm_* не создают дублей: canonical — чистый адрес, ?lang=en с utm — адрес с ?lang=en"""
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
    page = ctx.new_page()
    SiteMock("/tmp/test_chamber.stl").install(page)
    cases = [("/spravochnik?lang=de&utm_source=x", "/spravochnik", "ru"), (ARTICLES[0] + "?utm_source=x&utm_medium=y", ARTICLES[0], "ru"),
             (ARTICLES[0] + "?lang=en&utm_source=x", ARTICLES[0], "en"), ("/spravochnik/raschety?lang=zh&utm_campaign=z", "/spravochnik/raschety", "zh")]
    for addr, path, lang in cases:
        page.goto(BASE + addr)
        expect(page.get_by_test_id("sprav-page" if sprav_seo.kind(path) == "article" else "sprav-index")).to_be_visible(timeout=15000)
        expect(page.locator("html")).to_have_attribute("lang", re.compile(f"^{lang}"))
        sprav_seo.check_head(sprav_seo.head_of_page(page), path, lang, addr)
    ctx.close()
    print("чистый canonical ok:", len(cases), "адреса")


def check_fonts():
    """CSP font-src 'self': шрифты KaTeX — файлами, без data:font в CSS (smoke #237)"""
    css = list((DIST / "assets").glob("*.css"))
    bad = [f.name for f in css if "data:font" in f.read_text(encoding="utf-8", errors="ignore")]
    assert css and not bad, f"data:font в CSS: {bad}"
    print("шрифты ok: без data:font,", len(list((DIST / "assets").glob("*.woff2"))), "woff2")


def check_prerender():
    """Пререндер en/zh: dist/<путь>/index.<lang>.html — html lang, title, canonical/og:url и hreflang на языке страницы"""
    if not (DIST / "spravochnik" / "index.html").exists():
        print("пререндер: нет dist/spravochnik/index.html — пропуск (сборка без пререндера)")
        return
    count = 0
    for path in HUBS + ARTICLES:
        for lang in ("en", "zh"):
            f = DIST / path.lstrip("/") / f"index.{lang}.html"
            if lang not in langs_of(path):
                assert not f.exists(), f"{f}: перевода нет, а пререндер есть"
                continue
            assert f.exists(), f"нет пререндера {f}"
            html = f.read_text(encoding="utf-8")
            assert re.search(rf'<html[^>]*\blang="{lang}"', html), f"{f}: html lang"
            title = re.search(r"<title>(.*?)</title>", html, re.S).group(1)
            h1 = re.sub(r"<[^>]+>", "", re.search(r"<h1[^>]*>(.*?)</h1>", html, re.S).group(1))
            assert not cyrillic(title + "\n" + h1), f"{f}: русский title/h1 {title!r} {h1!r}"
            sprav_seo.check_head(sprav_seo.head_of_html(html), path, lang, str(f))
            # Голые адреса в «Источниках»: ссылка ровно на адрес, «；», «，», «;» и текст за ним в неё не попадают
            for href, text in re.findall(r'<a href="(https?://[^"]+)"[^>]*>(https?://[^<]*)</a>', html):
                assert href == text and href.isascii() and href[-1] not in ";,.", f"{f}: автоссылка {href!r} / {text!r}"
            sprav_seo.check_ld(sprav_seo.lds_of_html(html), path, lang, str(f))
            count += 1
    print("пререндер en/zh ok:", count, "файлов")


def check_lazy(browser):
    """Статья грузит только свой .md; пока он грузится — русская статья с индикатором, не пустая; zh-таблица не обрезана"""
    md = list((DIST / "assets").glob("*.md"))
    if not md:
        print("ленивая загрузка: нет файлов .md — пропуск")
        return
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
    page = ctx.new_page()
    SiteMock("/tmp/test_chamber.stl").install(page)
    pattern = re.compile(r"/assets/[^/?]+\.md(\?|$)")
    hits, held = [], []
    page.route(pattern, lambda route: (hits.append(route.request.url), held.append(route)))
    page.goto(BASE + url(ARTICLES[0], "zh"))
    expect(page.get_by_test_id("sprav-loading")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("sprav-page")).to_have_attribute("aria-busy", "true")
    expect(page.get_by_role("heading", level=1)).to_have_text(CYR)
    body = page.get_by_test_id("sprav-body").inner_text()
    assert len(body) > 500, f"во время загрузки область статьи пуста: {len(body)} символов"
    assert page.get_by_test_id("sprav-russian-only").count() == 0
    page.wait_for_timeout(400)
    assert len(hits) == 1 and "progib-balki" in hits[0], f"запросы .md: {hits}"
    page.unroute(pattern)
    for r in held:
        r.continue_()
    expect(page.get_by_role("heading", level=1)).not_to_have_text(CYR, timeout=15000)
    expect(page.get_by_test_id("sprav-loading")).to_have_count(0)
    expect(page.get_by_test_id("sprav-page")).to_have_attribute("aria-busy", "false")
    print(f"ленивая загрузка ok: 1 запрос .md на статью, во время загрузки русский текст ({len(body)} символов) с индикатором")
    # zh: таблица «poteri-davleniya» помещается (ячейки переносятся), колонка «来源» не обрезана
    pipe = next(a for a in ARTICLES if "poteri-davleniya" in a)
    for width in (1440, 390):
        page.set_viewport_size({"width": width, "height": 900})
        page.goto(BASE + url(pipe, "zh"))
        expect(page.get_by_role("heading", level=1)).not_to_have_text(CYR, timeout=15000)
        wrap = page.get_by_test_id("sprav-body").locator("table").first.locator("xpath=..")
        sw, cw = wrap.evaluate("e => [e.scrollWidth, e.clientWidth]")
        if width == 1440:
            assert sw <= cw + 1, f"zh {pipe} 1440: таблица шире области {sw} > {cw}"
        else:
            assert wrap.evaluate("e => getComputedStyle(e).overflowX") == "auto", "390: у таблицы нет горизонтального скролла"
    print("таблица zh ok: на 1440 помещается, на 390 — горизонтальный скролл")
    ctx.close()


def check_layout(browser):
    """smoke #245: на 360/390 страница не прокручивается вбок (длинные строчные формулы — внутри себя), на 1440 таблицы
    помещаются целиком (широкие — на ширину статьи); все статьи, ru/en/zh"""
    js = """() => { const m = document.querySelector('main');
      const t = [...document.querySelectorAll('[data-testid=sprav-body] table')].map((x) => [x.rows[0].cells.length, x.parentElement.scrollWidth, x.parentElement.clientWidth]);
      return { sw: m.scrollWidth, cw: m.clientWidth, t }; }"""
    bad, n = [], 0
    for width in (360, 390, 1440):
        ctx = browser.new_context(viewport={"width": width, "height": 800}, locale="ru-RU")
        page = ctx.new_page()
        SiteMock("/tmp/test_chamber.stl").install(page)
        for lang in ("ru", "en", "zh"):
            for path in ARTICLES:
                page.goto(BASE + url(path, lang))
                expect(page.get_by_test_id("sprav-page")).to_have_attribute("aria-busy", "false", timeout=15000)
                d = page.evaluate(js)
                n += 1
                if d["sw"] > d["cw"]:
                    bad.append(f"{width} {lang} {path}: main {d['sw']} > {d['cw']}")
                if width == 1440:
                    bad += [f"1440 {lang} {path}: таблица {c} столбцов {sw} > {cw}" for c, sw, cw in d["t"] if sw > cw + 1]
        ctx.close()
    assert not bad, "\n".join(bad[:10])
    print(f"вёрстка ok: {n} страниц (360/390/1440 × ru/en/zh), без прокрутки вбок, таблицы на 1440 целиком")


def check_no_blank_frame(browser):
    """smoke #245: прямое открытие на медленной сети — пререндер сменяется страницей без кадра без h1 (чанк предзагружен)"""
    # Сборка без пререндера (CI): документ подменяется снимком DOM готовой русской страницы — как статический HTML
    snapshots = {}
    if not (DIST / "spravochnik" / "index.html").exists():
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
        page = ctx.new_page()
        SiteMock("/tmp/test_chamber.stl").install(page)
        for path in (ARTICLES[0], "/spravochnik"):
            page.goto(BASE + path)
            expect(page.get_by_role("heading", level=1)).to_be_visible(timeout=15000)
            page.wait_for_timeout(300)
            snapshots[path] = "<!doctype html>" + page.evaluate("document.documentElement.outerHTML")
        ctx.close()
    init = "window.__fr=[];(function f(){window.__fr.push(document.querySelector('h1')?1:0);if(window.__fr.length<400)requestAnimationFrame(f)})();"
    for path in (url(ARTICLES[0], "zh"), "/spravochnik?lang=en"):
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
        ctx.add_init_script(init)
        page = ctx.new_page()
        SiteMock("/tmp/test_chamber.stl").install(page)
        cdp = ctx.new_cdp_session(page)
        cdp.send("Network.enable")
        cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 300, "downloadThroughput": 400 * 1024, "uploadThroughput": 400 * 1024})
        doc = snapshots.get(path.split("?")[0])
        if doc:
            page.route(re.compile(re.escape(BASE + path.split("?")[0]) + r"(\?.*)?$"),
                       (lambda body: lambda route: route.fulfill(status=200, content_type="text/html; charset=utf-8", body=body))(doc))
        page.goto(BASE + path, wait_until="commit")
        expect(page.get_by_role("heading", level=1)).not_to_have_text(CYR, timeout=30000)
        page.wait_for_timeout(500)
        fr = page.evaluate("window.__fr")
        first = fr.index(1) if 1 in fr else len(fr)
        blank = fr[first:].count(0)
        assert first < len(fr) and blank == 0, f"{path}: {blank} кадров без h1 после пререндера"
        ctx.close()
    print("пустой кадр ok: пререндер" + (" (снимок DOM)" if snapshots else "") + " сменяется страницей без пустой области")


def check_chunk_failure(browser):
    """Тексты перевода не грузятся: повторы, затем статья по-русски с плашкой, а не пустая страница"""
    md = list((DIST / "assets").glob("*.md"))
    if not md:
        print("сбой загрузки: нет файлов переводов .md в", DIST / "assets", "— пропуск")
        return
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
    page = ctx.new_page()
    SiteMock("/tmp/test_chamber.stl").install(page)
    hits = []

    def fail(route):
        hits.append(route.request.url)
        route.abort()
    pattern = re.compile(r"/assets/[^/?]+\.md(\?|$)")
    page.route(pattern, fail)
    page.goto(BASE + url(ARTICLES[0], "zh"))
    expect(page.get_by_test_id("sprav-russian-only")).to_be_visible(timeout=20000)
    expect(page.get_by_test_id("sprav-page")).to_be_visible()
    expect(page.get_by_role("heading", level=1)).to_have_text(CYR)
    assert page.get_by_test_id("sprav-loading").count() == 0
    tried = {}
    for h in hits:
        base = h.split("?")[0]  # повторы — с ?r=n (cache-busting)
        tried[base] = tried.get(base, 0) + 1
    assert tried and max(tried.values()) >= 3, f"повторов загрузки нет: {tried}"
    assert any("?r=" in h for h in hits), f"повторы без ?r=: {hits[:3]}"
    print(f"сбой загрузки ok: {len(hits)} запросов, по {max(tried.values())} на файл, статья по-русски с плашкой")
    # Сеть вернулась: переход на соседнюю статью внутри приложения (тот же компонент) снова грузит перевод
    page.unroute(pattern)
    nxt = page.locator(f'main a[href^="{ARTICLES[1]}"]').first
    expect(nxt).to_be_visible()
    nxt.click()
    expect(page).to_have_url(re.compile(re.escape(ARTICLES[1])))
    expect(page.get_by_role("heading", level=1)).not_to_have_text(CYR, timeout=20000)
    expect(page.get_by_test_id("sprav-russian-only")).to_have_count(0)
    print("повтор после сбоя ok: соседняя статья на zh")
    ctx.close()

    # Не загрузился один файл: по-русски только эта статья, соседняя — на zh; потом файл догружается
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
    page = ctx.new_page()
    SiteMock("/tmp/test_chamber.stl").install(page)
    one = re.compile(r"/assets/progib-balki[^/?]*\.md(\?|$)")
    page.route(one, lambda route: route.abort())
    page.goto(BASE + url(ARTICLES[0], "zh"))
    expect(page.get_by_test_id("sprav-russian-only")).to_be_visible(timeout=20000)
    page.locator(f'main a[href^="{ARTICLES[1]}"]').first.click()
    expect(page.get_by_role("heading", level=1)).not_to_have_text(CYR, timeout=20000)
    expect(page.get_by_test_id("sprav-russian-only")).to_have_count(0)
    page.unroute(one)
    page.locator(f'main a[href^="{ARTICLES[0]}"]').first.click()
    expect(page).to_have_url(re.compile(re.escape(ARTICLES[0])))
    expect(page.get_by_role("heading", level=1)).not_to_have_text(CYR, timeout=20000)
    print("частичный сбой ok: одна статья по-русски, соседняя на zh, затем догрузилась")
    ctx.close()


def main():
    check_fonts()
    check_prerender()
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
            check_clean_canonical(browser)
            check_lazy(browser)
            check_layout(browser)
            check_no_blank_frame(browser)
            check_chunk_failure(browser)
            # Скриншоты en и zh
            for lang, width in [(lang, w) for lang in ("en", "zh") for w in (1440, 390)]:
                for theme in ("light", "dark"):
                    mobile = width < 600
                    c = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="en-US" if lang == "en" else "zh-CN",
                                            has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
                    c.add_init_script(f"localStorage.setItem('zapusk.theme','{theme}');")
                    pg = c.new_page()
                    SiteMock("/tmp/test_chamber.stl").install(pg)
                    for name, path in (("index", "/spravochnik"), ("strength", "/spravochnik/raschety/raschet-balki-na-prochnost"), ("d16t", "/spravochnik/materialy/splav-d16t")):
                        pg.goto(BASE + url(path, lang))
                        expect(pg.get_by_role("heading", level=1)).to_be_visible(timeout=15000)
                        pg.wait_for_timeout(400)
                        overflow = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                        assert overflow <= 0, f"{path} {width}: горизонтальная прокрутка {overflow}px"
                        pg.screenshot(path=str(OUT / f"{lang}_{name}_{width}_{theme}.png"), full_page=name != "strength")
                        # Прокрутили статью — у шапки подложка (smoke #237: на 390 кнопки лежали поверх текста без фона)
                        header = pg.locator("header").first
                        assert header.get_attribute("data-scrolled") is None, f"{path}: подложка шапки без прокрутки"
                        pg.locator("main").first.evaluate("m => m.scrollTo(0, 600)")
                        expect(header).to_have_attribute("data-scrolled", "", timeout=3000)
                        bg = header.evaluate("h => getComputedStyle(h).backgroundColor")
                        assert bg not in ("rgba(0, 0, 0, 0)", "transparent"), f"{path}: фон шапки {bg}"
                        if mobile and name == "d16t":
                            pg.wait_for_timeout(300)
                            pg.screenshot(path=str(OUT / f"{lang}_{name}_{width}_{theme}_scrolled.png"))
                    c.close()
        finally:
            browser.close()
    print("site_spravochnik_i18n: OK")


if __name__ == "__main__":
    main()
