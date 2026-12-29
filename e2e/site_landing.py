"""Лендинг «/» и Лаборатория на /lab (07.12, docs/tz/routing-landing.md).

    BASE=http://localhost:4173 SITE_E2E_URL_YM=http://localhost:4175 python3 e2e/site_landing.py [OUT_DIR]

Проверки:
  1. «/» — лендинг гостю и пользователю: один H1, title / description / canonical из src/seo/pages.json, JSON-LD Organization
     и SoftwareApplication; гостю «Попробовать бесплатно», после входа — «Перейти в Лабораторию»; 375/768/1440, светлая и
     тёмная тема, без горизонтальной прокрутки; графика — сгенерированный ЖРД из Inconel 718 на первом экране (AVIF/WebP, eager,
     fetchpriority=high, до 120 КБ; до 1024 px — кадр разреза engine-crop-*) и макро решётки (lazy), у обеих alt, кадров
     интерфейса нет; блоков «Тарифы», финального призыва и ссылки «Открыть Лабораторию» нет (правки Игоря 08.12);
     надзаголовок «…ИИ‑агентов» не рвётся по дефису;
     баннер cookie один (общий CookieBanner);
  2. редиректы: /?conversation=…&version=…#h → /lab с теми же query и hash; /?lang=en и /?utm_source=… остаются на «/»;
     /lab гостю — Лаборатория с окном входа по действию (T180), без перехода на «/»;
  3. «Опишите деталь» → гостю окно регистрации; после входа — /lab, текст в поле ввода Лаборатории;
     вошедшему — сразу /lab с текстом (новый объект и компактное поле — e2e/site_landing_prompt.py);
  4. форма «Производителям»: без компании, с неверной почтой и без согласия — ошибки; заполненная → окно регистрации, после
     входа /factory/join с подставленными компанией, почтой и технологией; на сервер до заявки ничего не уходит;
  4а. FAQ: «Оставьте заявку» — ссылка на /factory (ru/en/zh); бренд в сайдбаре на en/zh — ZAPUSK;
  4б. футер главной: ссылки из сайдбара по колонкам, © АО «ЗАПУСК», без дублей в сайдбаре на «/»; на /pricing сайдбар прежний;
  4в. индексация «/» по языкам: hreflang ru/en/zh/x-default, canonical и og:url на свой язык по ?lang= (ru — https://zapusk.io/,
     en/zh — /?lang=en|zh), неизвестный язык и utm_* — canonical на https://zapusk.io/; в сыром HTML сборки (DIST_DIR)
     index.html, index.en.html и index.zh.html — html lang, переведённые title/description, canonical, og:url и hreflang;
  5. цели Метрики (сборка с VITE_YM_ID, :4175): «Попробовать бесплатно» → signup_start; форма «Производителям» →
     factory_join_click.
Скриншоты: OUT_DIR/landing-<width>-<theme>.png (полная страница), lab-guest-1440.png, factory-join-prefill.png.
"""
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from selectbox_pick import pick as sb_pick  # noqa: E402
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
BASE_YM = os.environ.get("SITE_E2E_URL_YM", "")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/landing")
DIST = Path(os.environ.get("DIST_DIR", Path(__file__).resolve().parent.parent / "dist"))
HOME = "https://zapusk.io/"
HOME_ALT = {"ru": HOME, "en": HOME + "?lang=en", "zh": HOME + "?lang=zh", "x-default": HOME}
CYR = re.compile(r"[А-Яа-яЁё]")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl" if Path("/tmp/test_chamber.stl").exists() else str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
PAGES = json.loads((Path(__file__).parent.parent / "src" / "seo" / "pages.json").read_text(encoding="utf-8"))
SEO = next(p for p in (PAGES if isinstance(PAGES, list) else PAGES.get("pages", [])) if p.get("path") == "/")
HUMAN = "Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });"
PROMPT = "Кронштейн из Д16Т под нагрузку 2 кН, габарит 120 × 60 мм"

failures: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        failures.append(msg)


class Mock(SiteMock):
    made = None

    def convs(self):
        return ([self.made] if self.made else []) + super().convs()

    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == "/auth/register" and route.request.method == "POST":
            return self.ok(route, {"token": "site-token", "expires_at": "2099-01-01T00:00:00Z", "user": USER, "claimed_conversations": 0})
        # Переход с «Опишите деталь» создаёт новый объект (подробно — site_landing_prompt.py)
        if path == "/conversations" and route.request.method == "POST":
            self.made = {**SiteMock.convs(self)[0], "id": "c-new", "title": "Новый объект", "current_version": 0, "message_count": 0}
            return self.ok(route, self.made)
        if path == "/conversations/c-new" and route.request.method == "GET":
            return self.ok(route, {**self.made, "messages": [], "current_cad": None, "dialog_state": None})
        if path == "/conversations/c-new/cad":
            return self.ok(route, {"items": [], "current_version": 0})
        if path == "/factory/my/orgs":
            return self.ok(route, [])
        if path == "/factory/catalog":
            return self.ok(route, {"technologies": [], "materials": [], "equipment": [], "certificates": []})
        return super().handle(route)


def new_page(browser, base=BASE, *, width=1440, theme="light", lang="ru", authed=False, consent="necessary", human=False):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU", base_url=base,
                              is_mobile=mobile, has_touch=mobile)
    if human:
        ctx.add_init_script(HUMAN)
    init = {"zapusk.lang": lang, "zapusk.theme": theme}
    if consent:
        init["zapusk.cookieConsent"] = consent
    if authed:
        init["zapusk.authToken"] = "site-token"
        init["zapusk.authUser"] = json.dumps(USER, ensure_ascii=False)
    ctx.add_init_script(f"if (!sessionStorage.getItem('__e2e_init')) {{ sessionStorage.setItem('__e2e_init', '1'); "
                        f"for (const [k, v] of Object.entries({json.dumps(init)})) localStorage.setItem(k, v); }}")
    ctx.route("**/mc.yandex.*/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body="")
              if "tag.js" in r.request.url else r.fulfill(status=204, body=""))
    page = ctx.new_page()
    page.errors = []
    page.on("pageerror", lambda e: page.errors.append(str(e)))
    page.mock = Mock(stl_path=STL)
    page.mock.install(page)
    return ctx, page


def home_head(page):
    return page.evaluate("""() => {
        const a = (s, n) => document.head.querySelector(s)?.getAttribute(n) ?? null;
        const alt = {};
        document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((e) => { alt[e.getAttribute('hreflang')] = e.getAttribute('href'); });
        return { robots: a('meta[name="robots"]', 'content'), canonical: a('link[rel="canonical"]', 'href'), og: a('meta[property="og:url"]', 'content'),
                 alt, n: document.head.querySelectorAll('link[rel="canonical"]').length };
    }""")


def home_i18n(browser):
    """4в. «/» на ru/en/zh: canonical на свой язык, hreflang, чистый canonical для неизвестного языка и utm_*"""
    for q, lang in (("", "ru"), ("?lang=en", "en"), ("?lang=zh", "zh"), ("?lang=de&utm_source=x", "ru"), ("?utm_source=x&yclid=1", "ru"),
                    ("?lang=en&utm_source=x", "en")):
        ctx, page = new_page(browser)
        page.goto("/" + q)
        expect(page.get_by_test_id("landing-page")).to_be_visible(timeout=20000)
        expect(page.locator("html")).to_have_attribute("lang", re.compile(f"^{lang}"))
        page.wait_for_timeout(300)
        h = home_head(page)
        check(h["robots"] is None and h["n"] == 1 and h["canonical"] == HOME_ALT[lang] and h["og"] == HOME_ALT[lang],
              f"/{q}: canonical и og:url {HOME_ALT[lang]} ({h['canonical']}, {h['og']}, robots {h['robots']})")
        check(h["alt"] == HOME_ALT, f"/{q}: hreflang ru/en/zh/x-default ({h['alt']})")
        if lang != "ru":
            check(not CYR.search(page.title()), f"/{q}: title переведён ({page.title()})")
        ctx.close()
    # Сырой HTML без JS: пререндер «/» на трёх языках
    for lang, name in (("ru", "index.html"), ("en", "index.en.html"), ("zh", "index.zh.html")):
        f = DIST / name
        check(f.exists(), f"сборка: {name} есть")
        if not f.exists():
            continue
        html = f.read_text(encoding="utf-8")
        canon = re.findall(r'<link rel="canonical" href="([^"]+)"', html)
        og = re.search(r'<meta property="og:url" content="([^"]+)"', html)
        alt = {m.group(2): m.group(1) for m in re.finditer(r'<link rel="alternate" href="([^"]+)" hreflang="([^"]+)"', html)}
        title = re.search(r"<title>(.*?)</title>", html, re.S).group(1)
        desc = re.search(r'<meta name="description" content="([^"]*)"', html).group(1)
        check(re.search(rf'<html[^>]*\blang="{lang}"', html) is not None, f"{name}: html lang={lang}")
        check(canon == [HOME_ALT[lang]] and og and og.group(1) == HOME_ALT[lang], f"{name}: canonical/og:url {HOME_ALT[lang]} ({canon}, {og and og.group(1)})")
        check(alt == HOME_ALT, f"{name}: hreflang ({alt})")
        check('name="robots"' not in html, f"{name}: без robots noindex")
        check((lang == "ru") == bool(CYR.search(title + desc)), f"{name}: title/description на языке ({title!r})")


def login_in_dialog(page):
    """Окно регистрации открыто — переключаемся на «Войти» (у мока один и тот же ответ) и входим"""
    dialog = page.get_by_role("dialog")
    expect(dialog.locator("#auth-email")).to_be_visible(timeout=5000)
    dialog.locator("#auth-email").fill("a.smirnov@rocketlab.ru")
    if dialog.locator("#auth-name").count():
        dialog.get_by_role("button", name="Войти", exact=True).last.click()
        dialog.locator("#auth-email").fill("a.smirnov@rocketlab.ru")
    dialog.locator("#auth-password").fill("Secret-12345")
    dialog.locator("button[type=submit]").click()


def page_checks(page, width, theme):
    tag = f"{width} {theme}"
    page.goto("/")
    expect(page.get_by_test_id("landing-page")).to_be_visible(timeout=20000)
    check(urlparse(page.url).path == "/", f"{tag}: остаёмся на «/»")
    check(page.locator("h1").count() == 1, f"{tag}: один H1 ({page.locator('h1').all_inner_texts()})")
    check(page.title() == SEO["title"], f"{tag}: title из pages.json ({page.title()})")
    desc = page.locator("meta[name=description]").get_attribute("content")
    check(desc == SEO["description"], f"{tag}: description из pages.json")
    check(page.locator("link[rel=canonical]").get_attribute("href") == "https://zapusk.io/", f"{tag}: canonical https://zapusk.io/")
    check(home_head(page)["alt"] == HOME_ALT, f"{tag}: hreflang ru/en/zh/x-default")
    types = page.evaluate("""() => [...document.querySelectorAll('script[type="application/ld+json"]')]
        .flatMap((s) => { try { const j = JSON.parse(s.textContent); return (Array.isArray(j) ? j : j['@graph'] || [j]).map((x) => x['@type']); } catch { return []; } })""")
    check("Organization" in types and "SoftwareApplication" in types, f"{tag}: JSON-LD Organization и SoftwareApplication ({types})")
    for tid in ("landing-hero", "landing-hero-art", "landing-benefits", "landing-how", "landing-audience",
                "landing-modules", "landing-vendors", "landing-faq"):
        check(page.get_by_test_id(tid).count() == 1, f"{tag}: секция {tid}")
    # Правки Игоря 08.12: блоки «Тарифы» и «Начните с описания детали», ссылки «Открыть Лабораторию» и «Станьте фабрикантом» убраны
    for tid in ("landing-pricing", "landing-final", "landing-open-lab", "landing-start-final", "landing-join-audience", "landing-how-link"):
        check(page.get_by_test_id(tid).count() == 0, f"{tag}: {tid} нет")
    # В поле ввода — только кнопка, справа; блок «Как это работает» ниже остаётся
    form = page.get_by_test_id("landing-prompt-form")
    check(form.locator("a").count() == 0 and page.get_by_test_id("landing-how").count() == 1, f"{tag}: в поле ввода нет ссылок, блок #how есть")
    fb, bb = form.bounding_box(), page.get_by_test_id("landing-start").bounding_box()
    check(abs((fb["x"] + fb["width"]) - (bb["x"] + bb["width"])) < 20, f"{tag}: кнопка справа ({fb}, {bb})")
    check("Ранний доступ" not in page.get_by_test_id("landing-page").inner_text(), f"{tag}: метки «Ранний доступ» нет")
    # Надзаголовок не рвётся на «ИИ-» / «агентов»: в тексте неразрывный дефис U+2011
    eb = page.get_by_test_id("landing-eyebrow").inner_text()
    check("ИИ\u2011агентов" in eb or "ИИ\u2011АГЕНТОВ" in eb.upper(), f"{tag}: «ИИ‑агентов» с неразрывным дефисом ({eb!r})")
    check(page.get_by_test_id("landing-start").inner_text().strip() == "Попробовать бесплатно", f"{tag}: гостю «Попробовать бесплатно»")
    # Редизайн 07.12 (вечер): кадров интерфейса нет; графика — сгенерированный ЖРД из Inconel 718 (первый экран) и макро решётки,
    # AVIF + WebP через <picture>, одна версия на обе темы (у двигателя прозрачный фон)
    imgs = page.evaluate("""() => [...document.querySelectorAll('[data-testid=landing-page] img')]
        .map((i) => ({ src: i.getAttribute('src'), cur: i.currentSrc, alt: i.getAttribute('alt'), loading: i.getAttribute('loading'),
                       prio: i.getAttribute('fetchpriority'), avif: !!i.parentElement.querySelector('source[type="image/avif"]') }))""")
    art = [i for i in imgs if "logo" not in (i["src"] or "")]
    check(sorted(i["src"] for i in art) == ["/landing/engine-700.webp", "/landing/lattice-1440.webp"], f"{tag}: графика — двигатель и решётка ({[i['src'] for i in art]})")
    check(all((i["alt"] or "").strip() for i in art), f"{tag}: у иллюстраций есть alt")
    check(all(i["avif"] for i in art), f"{tag}: у иллюстраций есть AVIF")
    check(all("/landing/screens" not in (i["src"] or "") and "lab-" not in (i["src"] or "") for i in imgs), f"{tag}: кадров интерфейса нет")
    check(all((i["src"] or "").startswith("/") for i in imgs), f"{tag}: изображения только со своего домена")
    hero = page.evaluate("""() => [...document.querySelectorAll('[data-testid=landing-hero] img')].map((i) => i.getAttribute('src'))""")
    check(hero == ["/landing/engine-700.webp"], f"{tag}: на первом экране — только двигатель ({hero})")
    eng = next((i for i in art if "engine" in i["src"]), {})
    # Двигатель F (четвертной разрез): до 1024 px — кадр головки и камеры engine-crop-*, на десктопе — двигатель целиком
    want = "engine-crop-" if width < 1024 else "engine-"
    cur = (eng.get("cur") or "").split("/")[-1]
    check(cur.startswith(want) and (width < 1024 or "crop" not in cur), f"{tag}: кадр двигателя {want}* ({cur})")
    check(eng.get("loading") == "eager" and eng.get("prio") == "high", f"{tag}: двигатель грузится сразу, fetchpriority=high")
    check(all(i["loading"] == "lazy" for i in imgs if "engine" not in (i["src"] or "")), f"{tag}: остальные изображения — лениво")
    weight = page.evaluate("""() => performance.getEntriesByType('resource').filter((r) => r.name.includes('/landing/engine'))
        .map((r) => [r.name.split('/').pop(), r.encodedBodySize || r.transferSize])""")
    check(weight and all(w < 120_000 for _, w in weight), f"{tag}: вес двигателя до 120 КБ ({weight})")
    # Верх первого экрана (08.12, прозрачная шапка; 22.12 — дизайнер): с 1024 px первый экран по центру высоты видимой
    # области, не выше 30 px (отступ над заголовками разделов) — центровку проверяет site_designer_pages.py; двигатель на
    # 40 px ниже текста — под кнопками (с 1820 px по верху колонки); 640–1023 — под кнопками (76 px, +16 px 22.12)
    top = page.evaluate("""() => { const r = (q) => document.querySelector(q).getBoundingClientRect().top;
        return { text: r('[data-testid=landing-eyebrow]'), art: r('[data-testid=landing-hero-art] img') }; }""")
    if width >= 1024:
        shift = 0 if width >= 1820 else 40
        check(top["text"] >= 28 and abs(top["art"] - top["text"] - shift) <= 2, f"{tag}: текст не выше 30 px, двигатель на {shift} px ниже ({top})")
    elif width >= 640:
        check(abs(top["text"] - 76) <= 2, f"{tag}: текст с самого верха ({top})")
    if width < 600:
        # Телефон: надзаголовок и H1 первыми у верха экрана (надзаголовок 22 px — до четырёх строк), двигатель — под формой
        pos = page.evaluate("""() => { const r = (q) => document.querySelector(q).getBoundingClientRect();
            return { h1: r('[data-testid=landing-hero] h1').top, form: r('[data-testid=landing-prompt-form]').bottom,
                     art: r('[data-testid=landing-hero-art]').top }; }""")
        check(pos["h1"] < 280 and pos["art"] >= pos["form"], f"{tag}: H1 первым, двигатель под формой ({pos})")
    # «Стать фабрикантом» — синяя основная кнопка, как «Попробовать бесплатно» (08.12)
    bgs = page.evaluate("""() => ['landing-start', 'landing-join'].map((id) => getComputedStyle(document.querySelector(`[data-testid=${id}]`)).backgroundColor)""")
    check(bgs[0] == bgs[1] and bgs[0] != "rgba(0, 0, 0, 0)", f"{tag}: «Стать фабрикантом» в стиле основной кнопки ({bgs})")
    # Футер главной (08.12): ссылки из сайдбара по колонкам, © АО «ЗАПУСК»; в сайдбаре на «/» их нет, без тёмной плашки
    foot = page.get_by_test_id("site-footer")
    check(foot.count() == 1, f"{tag}: футер есть")
    hrefs = foot.evaluate("(f) => [...f.querySelectorAll('a')].map((a) => a.getAttribute('href'))")
    check(all(h in hrefs for h in ("/help", "/pricing", "/spravochnik", "/about", "/legal")), f"{tag}: ссылки в футере ({hrefs})")
    check(page.locator("[data-testid=footer-help]").count() == 1, f"{tag}: «Инструкция» без дубля в сайдбаре")
    # 09.12: вне футера главной ссылки на /help нет (ни в «Как это работает», ни в меню)
    n_help = page.locator("a[href='/help']").count()
    check(n_help == 1, f"{tag}: /help только в футере ({n_help})")
    check(re.match(r"^© 20\d\d АО «ЗАПУСК»$", page.get_by_test_id("footer-copyright").inner_text().strip()) is not None, f"{tag}: © АО «ЗАПУСК»")
    bg = foot.evaluate("(e) => getComputedStyle(e).backgroundColor + ' ' + getComputedStyle(e).borderTopWidth")
    check(bg.startswith("rgba(0, 0, 0, 0)") and bg.endswith("1px"), f"{tag}: футер без плашки, линия сверху ({bg})")
    w = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    check(w[0] <= w[1], f"{tag}: без горизонтальной прокрутки ({w})")
    page.evaluate("() => Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); }))")
    full_shot(page, OUT / f"landing-{width}-{theme}.png")


def full_shot(page, path):
    """Страница прокручивается во внутреннем контейнере, а не в document — снимок во всю высоту через высокое окно"""
    vp = page.viewport_size
    h = page.evaluate("""() => { let e = document.querySelector('[data-testid=landing-page]');
        while (e && !(e.scrollHeight > e.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
        return e ? e.scrollHeight + e.getBoundingClientRect().top + 40 : document.documentElement.scrollHeight; }""")
    page.set_viewport_size({"width": vp["width"], "height": int(min(h, 16000))})
    page.wait_for_timeout(600)
    page.screenshot(path=str(path))
    page.set_viewport_size(vp)


def run(p):
    browser = p.chromium.launch()

    # 1. Внешний вид и SEO
    for width in (1440, 768, 375):
        for theme in ("light", "dark"):
            ctx, page = new_page(browser, width=width, theme=theme)
            page_checks(page, width, theme)
            check(not page.errors, f"{width} {theme}: без ошибок JS ({page.errors[:2]})")
            ctx.close()

    home_i18n(browser)

    # 09.12: на других страницах этих ссылок нет ни в меню, ни в футере — только в футере главной
    ctx, page = new_page(browser)
    page.goto("/pricing")
    expect(page.get_by_role("heading", level=1).first).to_be_visible(timeout=15000)
    page.wait_for_timeout(800)
    check(page.locator("[data-testid^=footer-]:not([data-testid=footer-open-source])").count() == 0, "/pricing: ссылок футера главной в меню нет")
    check(page.get_by_test_id("site-footer").count() == 0, "/pricing: футера главной нет")
    ctx.close()
    # Футер на en/zh
    for lang, legal, copy in (("en", "Legal", "© {} ZAPUSK JSC"), ("zh", "法律信息", "© {} ZAPUSK 股份公司")):
        ctx, page = new_page(browser, lang=lang)
        page.goto("/")
        expect(page.get_by_test_id("site-footer")).to_contain_text(legal, timeout=20000)
        txt = page.get_by_test_id("footer-copyright").inner_text().strip()
        check(re.match(r"^© 20\d\d ", txt) is not None and txt == copy.format(txt[2:6]), f"{lang}: © в футере ({txt})")
        ctx.close()

    # FAQ «Можно ли заказать изготовление?»: «Оставьте заявку» — ссылка на /factory (заявка заказчика) на всех языках;
    # бренд в сайдбаре на en/zh — ZAPUSK, как в текстах
    for lang, label in (("ru", "Оставьте заявку"), ("en", "Leave a request"), ("zh", "提交申请")):
        ctx, page = new_page(browser, lang=lang)
        page.goto("/")
        expect(page.get_by_test_id("landing-page")).to_be_visible(timeout=20000)
        link = page.get_by_test_id("landing-faq-factory")
        # FAQ — раскрывающийся список (<details>, 22.12): ответ в HTML и до раскрытия; раскрываем с клавиатуры (Enter на вопросе)
        check(link.count() == 1 and link.evaluate("(a) => !a.closest('details').open"), f"{lang}: FAQ свёрнут, ответ в HTML")
        summary = page.locator("[data-testid=landing-faq-item]:has([data-testid=landing-faq-factory]) summary")
        summary.focus()
        page.keyboard.press("Enter")
        check(link.evaluate("(a) => a.closest('details').open") and link.is_visible(), f"{lang}: Enter раскрывает вопрос FAQ")
        # словари грузятся лениво (import("./dict")): ждём текст на языке сайта, а не читаем его сразу (ревью #275)
        try:
            expect(link).to_have_text(label, timeout=20000)
        except AssertionError:
            pass  # итог — в check ниже, с фактическим текстом
        check(link.count() == 1 and link.get_attribute("href") == "/factory" and link.inner_text().strip() == label,
              f"{lang}: FAQ «{label}» → /factory ({link.count() and link.get_attribute('href')}, {link.count() and link.inner_text()!r})")
        check(link.evaluate("(a) => a.closest('[data-testid=landing-faq] [data-testid=landing-faq-answer]') !== null"), f"{lang}: ссылка внутри ответа FAQ")
        logo = page.locator("a[href='/'] > span")
        want = "ЗАПУСК" if lang == "ru" else "ZAPUSK"
        try:
            expect(logo.first).to_have_text(want, timeout=10000)
        except AssertionError:
            pass
        brand = logo.first.inner_text().strip() if logo.count() else ""
        check(brand == want, f"{lang}: бренд в сайдбаре «{want}» ({brand!r})")
        if lang == "en":
            link.click()
            page.wait_for_url(re.compile(r"/factory$"), timeout=10000)
            check(True, "en: клик по ссылке FAQ ведёт на /factory")
        ctx.close()

    # prefers-reduced-motion: на лендинге нет анимаций (графика статичная)
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, base_url=BASE, reduced_motion="reduce")
    page = ctx.new_page()
    SiteMock(stl_path=STL).install(page)
    page.goto("/")
    expect(page.get_by_test_id("landing-hero-art")).to_be_visible(timeout=20000)
    anim = page.evaluate("""() => [...document.querySelectorAll('[data-testid=landing-page] *')].filter((e) => getComputedStyle(e).animationName !== 'none').length""")
    check(anim == 0, f"prefers-reduced-motion: без анимаций ({anim})")
    ctx.close()

    # Вошедшему — тот же лендинг, кнопки ведут в Лабораторию
    ctx, page = new_page(browser, authed=True)
    page.goto("/")
    expect(page.get_by_test_id("landing-page")).to_be_visible(timeout=20000)
    check(page.get_by_test_id("landing-start").inner_text().strip() == "Перейти в Лабораторию", "вошедшему — «Перейти в Лабораторию»")
    page.get_by_test_id("landing-prompt").fill(PROMPT)
    page.get_by_test_id("landing-start").click()
    page.wait_for_url(re.compile(r"/lab(\?|$)"), timeout=10000)
    expect(page.locator("#lab-chat-input")).to_have_value(PROMPT, timeout=15000)
    check(True, "вошедшему: «Опишите деталь» → /lab, текст в поле ввода")
    page.goto("/")
    page.get_by_role("link", name="Лаборатория").first.click()
    page.wait_for_url(re.compile(r"/lab$"), timeout=10000)
    check(True, "пункт меню «Лаборатория» → /lab")
    ctx.close()

    # Баннер cookie без выбора — один, общий (CookieBanner в AppRouter); показывается в сборке со счётчиком
    ctx, page = new_page(browser, BASE_YM or BASE, consent=None, human=True)
    page.goto("/")
    expect(page.get_by_test_id("landing-page")).to_be_visible(timeout=20000)
    page.wait_for_timeout(800)
    n = page.get_by_test_id("cookie-banner").count()
    check(n == (1 if BASE_YM else 0) or (not BASE_YM and n <= 1), f"баннер cookie на лендинге один ({n})")
    if BASE_YM:
        page.screenshot(path=str(OUT / "landing-cookie-1440.png"))
    ctx.close()

    # 2. Редиректы
    ctx, page = new_page(browser, authed=True)
    page.goto("/?conversation=c-chamber&version=2#cad")
    page.wait_for_url(re.compile(r"/lab\?"), timeout=10000)
    u = urlparse(page.url)
    check(u.path == "/lab" and "conversation=c-chamber" in u.query, f"/?conversation → /lab с тем же объектом ({page.url})")
    ctx.close()
    for q in ("?lang=en", "?utm_source=test&yclid=1", "#how"):
        ctx, page = new_page(browser)
        page.goto("/" + q)
        expect(page.get_by_test_id("landing-page")).to_be_visible(timeout=20000)
        check(urlparse(page.url).path == "/", f"/{q} остаётся на лендинге")
        ctx.close()
    # Гость на /lab: Лаборатория, без ухода на «/» (старое правило T183 убрано)
    ctx, page = new_page(browser)
    page.goto("/lab")
    expect(page.get_by_role("heading", level=1, name="Генеративное проектирование сложных систем")).to_be_visible(timeout=20000)
    page.wait_for_timeout(800)
    check(urlparse(page.url).path == "/lab", f"гость на /lab остаётся в Лаборатории ({page.url})")
    page.screenshot(path=str(OUT / "lab-guest-1440.png"))
    ctx.close()

    # 3. Гость: «Опишите деталь» → регистрация → /lab с текстом
    ctx, page = new_page(browser)
    page.goto("/")
    page.get_by_test_id("landing-prompt").fill(PROMPT)
    page.get_by_test_id("landing-start").click()
    login_in_dialog(page)
    page.wait_for_url(re.compile(r"/lab(\?|$)"), timeout=15000)
    expect(page.locator("#lab-chat-input")).to_have_value(PROMPT, timeout=15000)
    check(True, "гость: «Попробовать бесплатно» → вход → /lab с текстом из поля")
    check(not page.errors, f"без ошибок JS ({page.errors[:2]})")
    ctx.close()

    # 4. Форма «Производителям»
    ctx, page = new_page(browser)
    page.goto("/")
    form = page.get_by_test_id("landing-vendor-form")
    form.scroll_into_view_if_needed()
    check(page.get_by_test_id("vendor-technology").input_value() == "SLM", "технология по умолчанию — SLM")
    consent_link = form.locator("a[href^='/legal']")
    check(consent_link.count() >= 1, "ссылка на документы /legal у согласия")
    page.get_by_test_id("landing-join").click()
    expect(page.get_by_test_id("vendor-error")).to_be_visible()
    check(page.get_by_role("dialog").count() == 0, "пустая форма: ошибка, окно входа не открыто")
    page.get_by_test_id("vendor-company").fill("ООО «Тест-Печать»")
    page.get_by_test_id("vendor-email").fill("bad-mail")
    page.get_by_test_id("landing-join").click()
    expect(page.get_by_test_id("vendor-error")).to_be_visible()
    page.get_by_test_id("vendor-email").fill("sales@test-print.ru")
    page.get_by_test_id("landing-join").click()
    expect(page.get_by_test_id("vendor-error")).to_contain_text("согласие")
    sb_pick(page, page.get_by_test_id("vendor-technology"), "EBM")  # свой список мышью
    page.get_by_test_id("vendor-consent").check()
    posts = [x for x in page.mock.log if x[0] != "GET"]
    page.get_by_test_id("landing-join").click()
    check([x for x in page.mock.log if x[0] != "GET"] == posts, "до регистрации данные формы на сервер не уходят")
    login_in_dialog(page)
    page.wait_for_url(re.compile(r"/factory/join"), timeout=15000)
    expect(page.get_by_text("Подставили компанию, почту и технологию из заявки на главной.")).to_be_visible(timeout=15000)
    values = page.evaluate("() => [...document.querySelectorAll('input, textarea')].map((e) => e.value)")
    check("ООО «Тест-Печать»" in values and "sales@test-print.ru" in values and any("EBM" in v for v in values),
          f"/factory/join: компания, почта и технология подставлены ({[v for v in values if v][:5]})")
    page.screenshot(path=str(OUT / "factory-join-prefill.png"), full_page=True)
    ctx.close()

    # 5. Цели Метрики — на сборке со счётчиком
    if BASE_YM:
        ctx, page = new_page(browser, BASE_YM, consent="all", human=True)
        page.goto("/")
        expect(page.get_by_test_id("landing-page")).to_be_visible(timeout=20000)
        goals = lambda: [a[2] for a in page.evaluate("() => (window.ym && window.ym.a || []).map((a) => JSON.parse(JSON.stringify(a)))")
                         if a[1] == "reachGoal"]
        page.get_by_test_id("vendor-company").fill("ООО «Тест-Печать»")
        page.get_by_test_id("vendor-email").fill("sales@test-print.ru")
        page.get_by_test_id("vendor-consent").check()
        page.get_by_test_id("landing-join").click()
        check(goals().count("factory_join_click") == 1, f"форма «Производителям» → factory_join_click ({goals()})")
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        before = goals().count("signup_start")
        page.get_by_test_id("landing-start").click()
        expect(page.get_by_role("dialog").locator("#auth-email")).to_be_visible(timeout=5000)
        check(goals().count("signup_start") == before + 1, f"«Попробовать бесплатно» → signup_start ({goals()})")
        check("generation_start" not in goals(), "на лендинге нет generation_start")
        page.keyboard.press("Escape")
        bare = page.evaluate("""() => [...document.querySelectorAll('[data-testid=landing-page] input, [data-testid=landing-page] textarea, [data-testid=landing-page] select')]
            .filter((e) => !e.classList.contains('ym-disable-keys')).map((e) => e.outerHTML.slice(0, 80))""")
        check(not bare, f"поля лендинга не пишутся Вебвизором (ym-disable-keys): {bare[:2]}")
        ctx.close()
    else:
        print("skip цели Метрики: нет SITE_E2E_URL_YM")

    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        run(p)
    if failures:
        print(f"\n{len(failures)} FAIL")
        sys.exit(1)
    print("\nALL OK")
