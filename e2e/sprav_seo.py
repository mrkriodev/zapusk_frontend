"""Общие проверки индексации справочника и главной для e2e (site_spravochnik*, site_seo_links, site_landing).

Правила (src/seo/Seo.tsx, src/pages/Spravochnik/*):
  - главная справочника и статьи с indexable (по умолчанию true, только в русском оригинале) — без robots noindex,
    canonical и og:url на саму страницу (на en/zh — с ?lang=, если у статьи есть перевод; иначе — русский адрес),
    hreflang ru/en/zh/x-default только на языки с переводом;
  - indexable: false — robots noindex, без canonical, og:url и hreflang;
  - списки разделов /spravochnik/<раздел> — robots «noindex, follow», без canonical, og:url и hreflang;
  - reviewed — служебная отметка проверки, на странице не показывается, к индексации не относится.
JSON-LD: Article (url и mainEntityOfPage.@id = canonical, datePublished = dateModified = updated из frontmatter),
FAQPage (вопросы и ответы — непустые строки), BreadcrumbList (позиции 1..n, абсолютные item, последний = canonical).
"""
import json
import re
from pathlib import Path

ORIGIN = "https://zapusk.io"
ROOT = Path(__file__).resolve().parent.parent / "src/spravochnik"
LANGS = ("en", "zh")


def front(path):
    """frontmatter русского оригинала статьи /spravochnik/<раздел>/<slug> (строки «ключ: значение»)"""
    _, _, section, slug = path.split("/")
    raw = (ROOT / "content" / section / f"{slug}.md").read_text(encoding="utf-8")
    head = re.match(r"^---\n([\s\S]*?)\n---", raw).group(1)
    out = {}
    for line in head.split("\n"):
        if ":" in line and not line.lstrip().startswith("#"):
            k, v = line.split(":", 1)
            v = v.strip()
            out[k.strip()] = json.loads(v) if v.startswith('"') else v
    return out


def kind(path):
    parts = path.strip("/").split("/")
    return "hub" if len(parts) == 1 else "section" if len(parts) == 2 else "article"


def langs_of(path):
    """Языки страницы: главная и разделы — все; статья — ru и те, у которых есть файл перевода"""
    if kind(path) != "article":
        return {"ru", *LANGS}
    _, _, section, slug = path.split("/")
    return {"ru"} | {lang for lang in LANGS if (ROOT / f"content-{lang}" / section / f"{slug}.md").exists()}


def indexable(path):
    k = kind(path)
    return k == "hub" or (k == "article" and front(path).get("indexable", "true") != "false")


def all_articles():
    return sorted(f"/spravochnik/{f.parent.name}/{f.stem}" for f in (ROOT / "content").glob("*/*.md"))


def own_url(path, lang):
    """canonical версии на языке lang: ?lang= только если страница есть на этом языке"""
    return ORIGIN + path + (f"?lang={lang}" if lang != "ru" and lang in langs_of(path) else "")


def head_of_html(html):
    """robots, canonical, og:url и hreflang из статического HTML"""
    def attr(tag_re, name):
        m = re.search(tag_re, html)
        if not m:
            return None
        v = re.search(rf'\b{name}="([^"]*)"', m.group(0))
        return v.group(1) if v else None
    alt = {}
    for m in re.finditer(r'<link rel="alternate"[^>]*>', html):
        h, l = re.search(r'href="([^"]+)"', m.group(0)), re.search(r'hreflang="([^"]+)"', m.group(0))
        if h and l:
            alt[l.group(1)] = h.group(1)
    return {"robots": attr(r'<meta name="robots"[^>]*>', "content"), "canonical": attr(r'<link rel="canonical"[^>]*>', "href"),
            "og": attr(r'<meta property="og:url"[^>]*>', "content"), "alt": alt,
            "canonical_count": len(re.findall(r'<link rel="canonical"', html))}


def head_of_page(page):
    """То же с живой страницы (после <Seo> в браузере)"""
    return page.evaluate("""() => {
        const a = (s, n) => document.head.querySelector(s)?.getAttribute(n) ?? null;
        const alt = {};
        document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((e) => { alt[e.getAttribute('hreflang')] = e.getAttribute('href'); });
        return { robots: a('meta[name="robots"]', 'content'), canonical: a('link[rel="canonical"]', 'href'), og: a('meta[property="og:url"]', 'content'),
                 alt, canonical_count: document.head.querySelectorAll('link[rel="canonical"]').length };
    }""")


def check_head(head, path, lang, tag):
    """Правила индексации для страницы справочника (path без параметров, lang — язык показа)"""
    k = kind(path)
    if k == "section":
        assert head["robots"] == "noindex, follow", f"{tag}: robots {head['robots']!r}, нужен «noindex, follow»"
    if not indexable(path):
        assert head["robots"] and "noindex" in head["robots"], f"{tag}: нет noindex"
        assert head["canonical"] is None and head["og"] is None and not head["alt"], f"{tag}: у закрытой страницы canonical/og:url/hreflang {head}"
        return
    own = own_url(path, lang)
    assert head["robots"] is None, f"{tag}: robots {head['robots']!r} у индексируемой страницы"
    assert head["canonical"] == own and head["canonical_count"] == 1, f"{tag}: canonical {head['canonical']!r} ({head['canonical_count']}), нужен {own}"
    assert head["og"] == own, f"{tag}: og:url {head['og']!r}, нужен {own}"
    want = {code: ORIGIN + path + ("" if code == "ru" else f"?lang={code}") for code in langs_of(path)} | {"x-default": ORIGIN + path}
    assert head["alt"] == want, f"{tag}: hreflang {head['alt']} ≠ {want}"


def lds_of_html(html):
    out = []
    for raw in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S):
        data = json.loads(raw)
        out.extend(data if isinstance(data, list) else [data])
    return out


def check_ld(lds, path, lang, tag):
    """JSON-LD статьи / главной справочника: типы, адреса = canonical, даты = updated"""
    canon = own_url(path, lang)
    by = {}
    for d in lds:
        assert d.get("@context") == "https://schema.org", f"{tag}: @context {d.get('@context')!r}"
        by.setdefault(d.get("@type"), []).append(d)
    if kind(path) == "hub":
        coll = by.get("CollectionPage") or []
        assert len(coll) == 1 and coll[0]["url"] == canon, f"{tag}: CollectionPage {coll}"
        parts = coll[0].get("hasPart") or []
        assert parts and all(p["url"].startswith(ORIGIN + "/spravochnik/") and p.get("headline") for p in parts), f"{tag}: hasPart"
        assert all(indexable(p["url"][len(ORIGIN):].split("?")[0]) for p in parts), f"{tag}: в hasPart закрытая статья"
        return
    if kind(path) != "article":
        return
    for t in ("Article", "FAQPage", "BreadcrumbList"):
        assert len(by.get(t) or []) == 1, f"{tag}: {t} — {len(by.get(t) or [])} шт."
    art, faq, crumbs = by["Article"][0], by["FAQPage"][0], by["BreadcrumbList"][0]
    updated = front(path)["updated"]
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", updated), f"{tag}: updated {updated!r}"
    assert art["datePublished"] == updated and art["dateModified"] == updated, f"{tag}: даты Article {art['datePublished']}/{art['dateModified']} ≠ {updated}"
    assert art.get("url") == canon and art["mainEntityOfPage"]["@id"] == canon, f"{tag}: Article url/@id {art.get('url')} {art['mainEntityOfPage']} ≠ {canon}"
    assert art["inLanguage"] == (lang if lang in langs_of(path) else "ru"), f"{tag}: inLanguage {art['inLanguage']}"
    assert art.get("headline") and art.get("description") and art["author"].get("name") and art["publisher"].get("name"), f"{tag}: поля Article"
    qs = faq.get("mainEntity") or []
    assert qs and all(q["@type"] == "Question" and q["name"].strip() and q["acceptedAnswer"]["@type"] == "Answer" and q["acceptedAnswer"]["text"].strip() for q in qs), f"{tag}: FAQPage"
    items = crumbs.get("itemListElement") or []
    assert [i["position"] for i in items] == [1, 2, 3], f"{tag}: позиции крошек"
    assert all(i["@type"] == "ListItem" and i["item"].startswith(ORIGIN + "/") and i["name"].strip() for i in items), f"{tag}: ListItem"
    assert items[-1]["item"] == canon, f"{tag}: последняя крошка {items[-1]['item']} ≠ canonical {canon}"
    assert items[0]["item"].split("?")[0] == ORIGIN + "/spravochnik", f"{tag}: первая крошка {items[0]['item']}"
