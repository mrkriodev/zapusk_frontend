"""SEO без ссылок в интерфейсе (09.12, одобрено Игорем): sitemap, хлебные крошки с BreadcrumbList, перелинковка.

    npm run build && npx vite preview --port 4173 --strictPort &
    BASE=http://localhost:4173 python3 e2e/site_seo_links.py OUT_DIR

Нужна полная сборка (npm run build): sitemap.xml пишет scripts/sitemap.mjs, JSON-LD и robots в статическом HTML — пререндер
(файлы читаются из DIST_DIR, по умолчанию dist/: vite preview отдаёт на любой адрес SPA-index.html).
Проверки:
  1. robots.txt: строка «Sitemap: https://zapusk.io/sitemap.xml».
  2. sitemap.xml: валидный XML в пространстве имён sitemaps.org, адреса абсолютные https://zapusk.io, без повторов, lastmod — дата.
     Есть /, /lab, /pricing, /about, /knowledge, /legal, /help, все документы со страницы /legal и все статьи со страницы /help.
     Страница справочника в карте тогда и только тогда, когда у неё нет robots=noindex; списки разделов — «noindex, follow»
     и в карту не попадают. xhtml:link hreflang: у «/» и страниц справочника — ru, x-default и те en/zh, для которых
     в сборке есть index.<lang>.html (у статьи — только языки с переводом); у остальных адресов alternates нет.
  1а. Файл подтверждения Яндекс Вебмастера /yandex_c9ce53a71b41cf6d.html: 200, код в теле, не в sitemap, не закрыт в robots.txt.
  3. Хлебные крошки на /help/<статья>, /legal/<документ>, /spravochnik/<раздел>/<страница> (ru и en): видимая цепочка и ровно
     один BreadcrumbList — @context schema.org, позиции 1..n, абсолютные item, названия совпадают с видимыми, последний —
     текущая страница = canonical страницы. В статическом HTML (пререндер) BreadcrumbList тоже есть.
  4. «См. также»: статьи «Инструкции» laboratory, knowledge, factory ссылаются на страницы справочника, каждая ссылка
     открывает страницу справочника, а на ней есть обратная ссылка на статью. Блок — внутри статьи, не в меню и не в футере.
Скриншоты: OUT_DIR/seo-<страница>-<width>.png
"""
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/seo-links")
OUT.mkdir(parents=True, exist_ok=True)
STL = str(Path(__file__).parent / "fixtures/test_chamber.stl")
DIST = Path(os.environ.get("DIST_DIR", Path(__file__).parent.parent / "dist"))
ORIGIN = "https://zapusk.io"
NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
XHTML = "{http://www.w3.org/1999/xhtml}"
YANDEX = "/yandex_c9ce53a71b41cf6d.html"
CRUMB_PAGES = ["/help/laboratory", "/help/getting-started", "/legal/privacy", "/legal/offer", "/spravochnik/raschety/progib-balki", "/spravochnik/materialy/stal-40h"]
SEE_ALSO = ["laboratory", "knowledge", "factory"]

failures = []


def check(ok, msg):
    print(("ok  " if ok else "BAD ") + msg, flush=True)
    if not ok:
        failures.append(msg)


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=20) as r:
        return r.read().decode("utf-8")


def static(path):
    """Статический HTML пререндера: vite preview отдаёт на любой адрес SPA-index.html, поэтому читаем файл сборки"""
    f = DIST / path.strip("/") / "index.html"
    return f.read_text(encoding="utf-8") if f.exists() else None


def ld_crumbs(html):
    out = []
    for raw in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S):
        data = json.loads(raw)
        if data.get("@type") == "BreadcrumbList":
            out.append(data)
    return out


def valid_crumbs(ld, canon, visible, tag):
    items = ld.get("itemListElement") or []
    check(ld.get("@context") == "https://schema.org", f"{tag}: @context schema.org")
    check([i.get("position") for i in items] == list(range(1, len(items) + 1)) and len(items) >= 2, f"{tag}: позиции 1..{len(items)}")
    check(all(i.get("@type") == "ListItem" and str(i.get("item", "")).startswith(ORIGIN + "/") and (i.get("name") or "").strip() for i in items), f"{tag}: ListItem с абсолютным item и названием")
    check(items and items[-1]["item"] == canon, f"{tag}: последний пункт {items[-1]['item'] if items else None} = canonical {canon}")
    if visible is not None:
        check([i["name"] for i in items] == visible, f"{tag}: названия как в видимой цепочке {visible}")


# 1. robots.txt
robots = get("/robots.txt")
check(re.search(r"^Sitemap: https://zapusk\.io/sitemap\.xml\s*$", robots, re.M) is not None, "robots.txt: Sitemap")

# 2. sitemap.xml
root = ET.fromstring(get("/sitemap.xml").encode("utf-8"))
check(root.tag == NS + "urlset", "sitemap: urlset sitemaps.org")
locs = [u.findtext(NS + "loc") for u in root.findall(NS + "url")]
check(all(u.findtext(NS + "loc") and re.fullmatch(r"\d{4}-\d{2}-\d{2}", u.findtext(NS + "lastmod") or "") for u in root.findall(NS + "url")), "sitemap: у каждого url есть loc и lastmod YYYY-MM-DD")
check(len(locs) == len(set(locs)), "sitemap: без повторов")
check(all(loc.startswith(ORIGIN + "/") for loc in locs), "sitemap: адреса абсолютные https://zapusk.io")
paths = {loc[len(ORIGIN):] for loc in locs}
for need in ["/", "/lab", "/pricing", "/about", "/knowledge", "/legal", "/help"]:
    check(need in paths, f"sitemap: {need}")
check(not any(p.startswith(("/account", "/profile", "/studio", "/factory/vendor", "/admin")) for p in paths), "sitemap: без закрытых в robots.txt разделов")
check(not any(re.fullmatch(r"/spravochnik/[^/]+", p) for p in paths), "sitemap: без списков разделов справочника (noindex, follow)")

# xhtml:link hreflang: у «/» и справочника — по пререндерам index.<lang>.html, у остальных — нет
for u in root.findall(NS + "url"):
    loc = u.findtext(NS + "loc")
    path = loc[len(ORIGIN):] or "/"
    alt = {x.get("hreflang"): x.get("href") for x in u.findall(XHTML + "link") if x.get("rel") == "alternate"}
    if path == "/" or path.startswith("/spravochnik"):
        folder = DIST / path.strip("/")
        langs = [lang for lang in ("en", "zh") if (folder / f"index.{lang}.html").exists()]
        base = ORIGIN + ("/" if path == "/" else path)
        want = {"ru": base, "x-default": base} | {lang: f"{base}?lang={lang}" for lang in langs}
        check(alt == want, f"sitemap: hreflang {path} {sorted(alt)} = {sorted(want)}")
        check(loc == base, f"sitemap: loc {loc} без параметров")
    else:
        check(not alt, f"sitemap: у {path} нет hreflang")
check(any(loc == ORIGIN + "/" for loc in locs), "sitemap: главная /")

# 1а. подтверждение Яндекс Вебмастера
with urllib.request.urlopen(BASE + YANDEX, timeout=20) as r:
    body = r.read().decode("utf-8")
    check(r.status == 200 and "Verification: c9ce53a71b41cf6d" in body, f"{YANDEX}: 200 и код подтверждения")
check(YANDEX not in paths, f"{YANDEX}: не в sitemap")
disallow = [line.split(":", 1)[1].strip() for line in robots.splitlines() if line.lower().startswith("disallow:")]
check(not any(d and YANDEX.startswith(d) for d in disallow), f"{YANDEX}: не закрыт в robots.txt ({disallow})")

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_init_script("localStorage.setItem('zapusk.cookieConsent','all');localStorage.setItem('zapusk.lang','ru');")
    page = ctx.new_page()
    SiteMock(STL).install(page)

    def links_on(path, prefix):
        page.goto(BASE + path)
        page.wait_for_selector("main a", timeout=10000)
        hrefs = page.eval_on_selector_all("main a[href]", "els => els.map(a => new URL(a.href).pathname)")
        return sorted({h for h in hrefs if h.startswith(prefix) and h != path.rstrip("/")})

    legal = links_on("/legal", "/legal/")
    help_ = links_on("/help", "/help/")
    check(len(legal) >= 5 and all(x in paths for x in legal), f"sitemap: все документы /legal ({len(legal)})")
    check(len(help_) >= 10 and all(x in paths for x in help_), f"sitemap: все статьи /help ({len(help_)}); нет: {[x for x in help_ if x not in paths]}")

    # справочник: в карте ⇔ без noindex
    sprav = set()
    for section in ("raschety", "svoystva", "formuly", "materialy"):
        sprav |= set(links_on(f"/spravochnik/{section}", f"/spravochnik/{section}/"))
    check(len(sprav) >= 10, f"справочник: страниц {len(sprav)}")
    for sp in sorted(sprav) + ["/spravochnik"]:
        html = static(sp)
        check(html is not None, f"{sp}: пререндер есть")
        if html is None:
            continue
        noindex = re.search(r'<meta name="robots" content="[^"]*noindex', html) is not None
        check((sp in paths) == (not noindex), f"sitemap: {sp} {'нет (noindex)' if noindex else 'есть (индексируется)'}")
    for section in ("raschety", "svoystva", "formuly", "materialy"):
        html = static(f"/spravochnik/{section}") or ""
        check('<meta name="robots" content="noindex, follow"' in html and 'rel="canonical"' not in html, f"/spravochnik/{section}: «noindex, follow» без canonical")

    # 3. хлебные крошки: статический HTML и живая страница, ru и en
    for path in CRUMB_PAGES:
        html = static(path)
        pre = ld_crumbs(html or "")
        check(len(pre) == 1, f"{path}: BreadcrumbList в статическом HTML")
        m = re.search(r'<link rel="canonical" href="([^"]+)"', html or "")
        if pre:
            valid_crumbs(pre[0], m.group(1) if m else ORIGIN + path, None, f"{path} статический")
        for lang in ("ru", "en"):
            page.evaluate(f"localStorage.setItem('zapusk.lang','{lang}')")
            page.goto(BASE + path)
            page.wait_for_selector("[data-testid=breadcrumbs]", timeout=10000)
            page.wait_for_timeout(300)
            visible = page.eval_on_selector_all("[data-testid=breadcrumbs] li", "els => els.map(e => e.textContent.trim())")
            current = page.eval_on_selector("[data-testid=breadcrumbs] [aria-current=page]", "e => e.textContent.trim()")
            in_header = page.evaluate("() => !!document.querySelector('header [data-testid=breadcrumbs], footer [data-testid=breadcrumbs], aside [data-testid=breadcrumbs]')")
            check(not in_header and current == visible[-1], f"{path} {lang}: цепочка в контенте, последний пункт — текущая страница")
            lds = [json.loads(x) for x in page.eval_on_selector_all("script[type='application/ld+json']", "els => els.map(e => e.textContent)")]
            crumbs = [d for d in lds if d.get("@type") == "BreadcrumbList"]
            check(len(crumbs) == 1, f"{path} {lang}: ровно один BreadcrumbList ({len(crumbs)})")
            # и в справочнике (smoke #229): JSON-LD совпадает с видимой цепочкой на языке страницы
            canon = page.eval_on_selector('link[rel="canonical"]', "e => e.href") if page.locator('link[rel="canonical"]').count() else ORIGIN + path
            if path.startswith("/spravochnik/"):
                # язык из localStorage, адрес без ?lang= — canonical и крошки на этот же чистый адрес (?lang=en — site_spravochnik_i18n)
                check(canon == ORIGIN + path, f"{path} {lang}: canonical {canon}")
            if crumbs:
                valid_crumbs(crumbs[0], canon, visible, f"{path} {lang}")
        page.evaluate("localStorage.setItem('zapusk.lang','ru')")

    # 4. «См. также»: статья → справочник → обратно
    for slug in SEE_ALSO:
        page.goto(f"{BASE}/help/{slug}")
        page.wait_for_selector("[data-testid=help-article] [data-testid=see-also]", timeout=10000)
        targets = page.eval_on_selector_all("[data-testid=help-article] [data-testid=see-also-link]", "els => els.map(a => new URL(a.href).pathname)")
        check(len(targets) >= 3 and all(t.startswith("/spravochnik/") for t in targets), f"/help/{slug}: «См. также» — {len(targets)} страниц справочника")
        for target in targets:
            page.goto(BASE + target)
            ok = page.wait_for_selector("[data-testid=sprav-page]", timeout=10000) is not None
            back = page.eval_on_selector_all("[data-testid=sprav-page] [data-testid=see-also-link]", "els => els.map(a => new URL(a.href).pathname)")
            check(ok and f"/help/{slug}" in back, f"{target}: открылась, обратная ссылка на /help/{slug}")
    menu = page.evaluate("() => !!document.querySelector('aside [data-testid=see-also], footer [data-testid=see-also], header [data-testid=see-also]')")
    check(not menu, "«См. также» не в меню, шапке и футере")
    ctx.close()

    # скриншоты 390 и 1440
    for width in (390, 1440):
        for theme in ("light", "dark"):
            c = browser.new_context(viewport={"width": width, "height": 900})
            c.add_init_script(f"localStorage.setItem('zapusk.cookieConsent','all');localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.theme','{theme}');")
            pg = c.new_page()
            SiteMock(STL).install(pg)
            for path, sel in [("/help/laboratory", "[data-testid=breadcrumbs]"), ("/help/laboratory", "#help-see-also"),
                              ("/spravochnik/raschety/progib-balki", "#sprav-see-also"), ("/legal/privacy", "[data-testid=breadcrumbs]")]:
                pg.goto(BASE + path)
                pg.wait_for_selector(sel, timeout=10000)
                pg.locator(sel).scroll_into_view_if_needed()
                pg.wait_for_timeout(300)
                name = path.strip("/").replace("/", "-") + ("-see-also" if "see-also" in sel else "-crumbs")
                pg.screenshot(path=str(OUT / f"seo-{name}-{width}-{theme}.png"))
            c.close()
    browser.close()

(OUT / "report.json").write_text(json.dumps(failures, ensure_ascii=False, indent=1), encoding="utf-8")
assert not failures, f"SEO: {failures}"
print("ALL OK")
