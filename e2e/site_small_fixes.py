"""Мелкие исправления 22.12: окно идеи по Esc, переход к цитате в Лаборатории, перехват preloadError, метки GrowthChart.

    BASE=http://localhost:4173 python3 e2e/site_small_fixes.py [OUT_DIR]

Проверки:
  — «Предложить идею»: Esc закрывает окно, фокус возвращается на кнопку-лампочку; введённое не пропадает молча — при
    закрытии и по Esc, и кнопкой «Закрыть» черновик остаётся до следующего открытия; после отправки поле пустое. Esc при
    открытом своём списке (SelectBox, 1440) закрывает только список, второй Esc — окно; после выхода из аккаунта
    черновик вместе с файлом стёрт (1440);
  — Лаборатория, 390 и 1440: после перехода «Цитата приведена в [1]» пункт с обводкой виден целиком — не срезан краем
    ленты и не под кнопками шапки (на 390 [1] до перехода выше видимой области);
  — перехват vite:preloadError в SelectBox реагирует только на свой чанк SelectPopup сайта (тот же origin, /assets/),
    а не на чужой адрес или чужой путь со строкой «/SelectPopup-» в запросе;
  — GrowthChart: две метки с одинаковой подписью в разные дни — обе на месте, не накладываются, ряды стабильны.
Снимки: OUT_DIR/<что>-<ш>x<в>-<тема>.png. CHECKS=0 — только снимки (для «до» на старой сборке).
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_chat_progress import ProgressMock  # noqa: E402
from site_mock_api import USER, V1, V2, SiteMock, knowledge_stats  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/small_fixes")
OUT.mkdir(parents=True, exist_ok=True)
CHECKS = os.environ.get("CHECKS", "1") != "0"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
STL = str(Path(__file__).parent / "fixtures" / "test_chamber.stl")
failures = []
SIZES = ((1440, 900), (390, 844))


def check(cond, msg):
    if not CHECKS:
        return
    print(("ok   " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        failures.append(msg)


def context(browser, w, h, dark=False, lang="ru"):
    mobile = w < 600
    ctx = browser.new_context(viewport={"width": w, "height": h}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
                        "localStorage.setItem('zapusk.cookieConsent','necessary');localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return ctx, page, errors


def shot(page, name):
    # почта на снимках не видна: нижний блок меню закрыт
    page.screenshot(path=str(OUT / f"{name}.png"), mask=[page.locator("[data-testid=sidebar-bottom] p, [data-testid=sidebar-bottom] span")])


# ---------- 1. «Предложить идею»: Esc и черновик ----------

def idea(browser):
    for w, h in SIZES:
        for dark in (False, True):
            theme = "dark" if dark else "light"
            ctx, page, errors = context(browser, w, h, dark)
            SiteMock(STL, listings=[], notifications=[], ideas=[]).install(page)
            posts = []
            page.on("request", lambda r: posts.append({"auth": r.headers.get("authorization", ""), "body": (r.post_data_buffer or b"").decode("utf-8", "replace")})
                    if r.method == "POST" and re.search(r"/ideas$", r.url.split("?")[0]) else None)
            page.goto(BASE + "/lab")
            lamp = page.locator("header button:has(.lamp-bulb)")
            lamp.wait_for(timeout=15000)
            page.wait_for_load_state("networkidle")
            lamp.focus()
            page.keyboard.press("Enter")
            dlg = page.get_by_role("dialog", name="Предложить идею")
            dlg.wait_for(timeout=10000)
            text = dlg.locator("#idea-description")
            text.fill("Пресеты сетки для камер сгорания")
            page.wait_for_timeout(200)
            page.keyboard.press("Escape")
            page.wait_for_timeout(400)
            shot(page, f"idea-esc-{w}x{h}-{theme}")
            if dark or not CHECKS:
                ctx.close()
                continue
            check(not dlg.is_visible(), f"идея {w}: Esc закрывает окно")
            check(page.evaluate("document.activeElement?.matches('header button:has(.lamp-bulb)')") is True, f"идея {w}: после Esc фокус на лампочке")
            if dlg.is_visible():  # старая сборка: Esc не закрывает — закрываем кнопкой, чтобы проверить остальное
                dlg.get_by_role("button", name="Закрыть").click()
            lamp.click()
            dlg.wait_for(timeout=10000)
            check(text.input_value() == "Пресеты сетки для камер сгорания", f"идея {w}: после Esc текст сохранён до следующего открытия")
            dlg.get_by_role("button", name="Закрыть").click()
            page.wait_for_timeout(300)
            check(not dlg.is_visible() and page.evaluate("document.activeElement?.matches('header button:has(.lamp-bulb)')") is True,
                  f"идея {w}: кнопка «Закрыть» — так же, фокус на лампочке")
            lamp.click()
            dlg.wait_for(timeout=10000)
            check(text.input_value() == "Пресеты сетки для камер сгорания", f"идея {w}: после «Закрыть» текст тоже сохранён")
            if w >= 1024:
                # свой список (SelectBox) открыт: первый Esc закрывает только его, второй — окно
                box = dlg.get_by_role("combobox").first
                box.click()
                lst = page.get_by_role("listbox")
                lst.first.wait_for(timeout=5000)
                page.keyboard.press("Escape")
                page.wait_for_timeout(250)
                check(lst.count() == 0 and dlg.is_visible(), f"идея {w}: Esc при открытом списке закрывает только список")
                page.keyboard.press("Escape")
                page.wait_for_timeout(300)
                check(not dlg.is_visible(), f"идея {w}: второй Esc закрывает окно")
                lamp.click()
                dlg.wait_for(timeout=10000)
            # После отправки черновик сброшен
            dlg.get_by_role("button", name=re.compile("Отправить")).click()
            page.wait_for_timeout(800)
            check(not dlg.is_visible(), f"идея {w}: идея отправлена, окно закрыто")
            lamp.click()
            dlg.wait_for(timeout=10000)
            check(text.input_value() == "", f"идея {w}: после отправки поле пустое")
            if w < 1024:
                # Автоматический выход по 401 во время отправки: окно закрыто, черновик и файл стёрты
                text.fill("Черновик до 401")
                dlg.locator("input[type=file]").set_input_files({"name": "a401.png", "mimeType": "image/png", "buffer": b"\x89PNG\r\n\x1a\n"})
                page.route(re.compile(r".*/ideas$"), lambda route: route.fulfill(status=401, content_type="application/json",
                           body='{"error":{"code":"token_expired","message":"Сессия истекла"}}') if route.request.method == "POST" else route.fallback())
                dlg.get_by_role("button", name=re.compile("Отправить")).click()
                auth = page.locator("[aria-labelledby=auth-title]")
                auth.wait_for(timeout=10000)
                check(not dlg.is_visible(), f"идея {w}: выход по 401 — окно идеи закрыто")
                page.keyboard.press("Escape")
                page.wait_for_timeout(300)
                lamp.click()
                dlg.wait_for(timeout=10000)
                check(text.input_value() == "" and dlg.locator("text=a401.png").count() == 0, f"идея {w}: после выхода по 401 черновик и файл стёрты")
            if w >= 1024:
                # Выход из аккаунта стирает черновик вместе с файлом (смена пользователя идёт через выход)
                text.fill("Черновик до выхода")
                dlg.locator("input[type=file]").set_input_files({"name": "idea.png", "mimeType": "image/png", "buffer": b"\x89PNG\r\n\x1a\n"})
                page.wait_for_timeout(200)
                dlg.get_by_role("button", name="Закрыть").click()
                page.get_by_test_id("sidebar-profile").locator("visible=true").click()
                page.wait_for_url(BASE + "/profile", timeout=10000)
                page.get_by_role("button", name="Выйти").click()
                page.wait_for_function("!document.querySelector('[data-testid=sidebar-profile]')", timeout=10000)
                page.keyboard.press("Escape")  # гостю на /profile открывается окно входа
                page.wait_for_timeout(300)
                if lamp.count() and lamp.is_visible():
                    lamp.click()
                    dlg.wait_for(timeout=10000)
                    check(text.input_value() == "" and dlg.locator("text=idea.png").count() == 0, f"идея {w}: после выхода черновик и файл стёрты")
                    # Гость отправляет — поверх окно регистрации; фокус в окне идеи (Tab) — Esc закрывает только верхнее окно
                    text.fill("Идея гостя")
                    dlg.get_by_role("button", name=re.compile("Отправить")).click()
                    auth = page.locator("[aria-labelledby=auth-title]")
                    auth.wait_for(timeout=10000)
                    text.focus()
                    page.keyboard.press("Escape")
                    page.wait_for_timeout(300)
                    check(auth.count() == 0 and dlg.is_visible(), f"идея {w}: Esc под окном регистрации закрывает только его")
                    # Сценарий A → выход → гость → вход B: идея гостя продолжается по T180, текста и файла A нет
                    user_b = dict(USER, id="u-other", email="b.petrov@example.org", name="Борис Петров")
                    page.route(re.compile(r".*/auth/login$"), lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(
                        {"token": "site-token-b", "expires_at": "2030-01-01T00:00:00Z", "user": user_b, "claimed_conversations": 0}, ensure_ascii=False)))
                    page.route(re.compile(r".*/users/me$"), lambda route: route.fulfill(status=200, content_type="application/json",
                                                                         body=json.dumps(user_b, ensure_ascii=False)) if route.request.method == "GET" else route.fallback())
                    n0 = len(posts)
                    dlg.get_by_role("button", name=re.compile("Отправить")).click()
                    auth.wait_for(timeout=10000)
                    if auth.locator("#auth-name").count():
                        auth.get_by_role("button", name="Войти", exact=True).last.click()
                    auth.locator("#auth-email").fill("b.petrov@example.org")
                    auth.locator("#auth-password").fill("secret123")
                    auth.locator("button[type=submit]").click()
                    page.wait_for_function("!document.querySelector('[aria-labelledby=auth-title]')", timeout=10000)
                    # T180: окно с начатой идеей гостя на месте; файла A нет; «Отправить» — уже от B
                    dlg.wait_for(timeout=10000)
                    check(text.input_value() == "Идея гостя" and dlg.locator("text=idea.png").count() == 0, f"идея {w}: после входа B — идея гостя, без файла A")
                    dlg.get_by_role("button", name=re.compile("Отправить")).click()
                    for _ in range(50):
                        if len(posts) > n0:
                            break
                        page.wait_for_timeout(200)
                    last = posts[-1] if posts else {}
                    check(len(posts) == n0 + 1 and last["auth"] == "Bearer site-token-b" and "Идея гостя" in last["body"] and "idea.png" not in last["body"]
                          and "Черновик до выхода" not in last["body"], f"идея {w}: после входа B уходит идея гостя от B, без текста и файла A ({len(posts) - n0} отправок, {last.get('auth')!r})")
                else:
                    check(False, f"идея {w}: у гостя нет лампочки — проверить черновик после выхода нечем")
            check(not errors, f"идея {w}: без ошибок {errors}")
            ctx.close()


# ---------- 2. Лаборатория: переход к цитате не под шапкой ----------

QUESTION = "Где тепловой поток в сопле максимален?"
ANSWER = "Тепловой поток максимален вблизи критического сечения [1], это же отмечено в открытых заметках [2]."
SOURCES = [
    {"citation_id": 1, "chunk_id": "general:1", "source": "lre_book.pdf", "page": 1, "chapter": "Сопло",
     "excerpt": "[…] Тепловой поток максимален вблизи критического сечения. […]", "title": "Основы теории ЖРД",
     "authors": "Иванов И. И.", "source_url": "https://example.org/book", "display_mode": "quote"},
    {"citation_id": 2, "chunk_id": "general:2", "source": "open.pdf", "page": 2, "chapter": "Сопло",
     "excerpt": "Heat flux peaks near the throat. " * 60, "title": "Open nozzle notes", "source_url": "https://arxiv.org/abs/1",
     "license": "CC BY 4.0", "license_url": "https://creativecommons.org/licenses/by/4.0/", "display_mode": "full"},
    {"citation_id": 3, "chunk_id": "general:3", "source": "lre_book.pdf", "page": 7, "chapter": "Охлаждение",
     "excerpt": "", "title": "Основы теории ЖРД", "authors": "Иванов И. И.", "source_url": "https://example.org/book", "display_mode": "quote"},
]


class LabMock(ProgressMock):
    def __init__(self):
        super().__init__("knowledge")

    def handle(self, route):
        req = route.request
        if req.url.split("?")[0].endswith("/chat") and req.method == "POST":
            body = json.loads(req.post_data or "{}")
            if body.get("text") == QUESTION:
                self.chats.append(body)
                return self.knowledge(route, QUESTION, "grounded", ANSWER, SOURCES, [])
        return super().handle(route)


def lab_cite(browser):
    for w, h in SIZES:
        for dark in (False, True):
            theme = "dark" if dark else "light"
            ctx, page, errors = context(browser, w, h, dark)
            LabMock().install(page)
            page.goto(BASE + "/lab?conversation=c-chamber")
            page.locator("[data-confirm-card]").wait_for(timeout=15000)
            box = page.locator("#lab-chat-input")
            box.wait_for(timeout=15000)
            page.wait_for_function("!document.querySelector('#lab-chat-input').disabled", timeout=15000)
            box.fill(QUESTION)
            box.press("Enter")
            summary = page.locator("summary", has_text="Источники из ядра знаний (3)").last
            summary.wait_for(timeout=15000)
            summary.click()
            details = summary.locator("xpath=..")
            items = details.locator("ol > li")
            one, three = items.nth(0), items.nth(2)
            # [3] — у нижнего края, [1] — выше экрана (или под шапкой)
            three.evaluate("e => e.scrollIntoView({block: 'end'})")
            page.evaluate("""() => { const li = document.querySelector('details[open] ol > li'); let s = li.parentElement;
              while (s && !(s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
              if (s) s.scrollTop += Math.max(0, li.getBoundingClientRect().bottom + 20); }""")
            page.wait_for_timeout(300)
            three.evaluate("e => e.scrollIntoView({block: 'end'})")
            page.wait_for_timeout(300)
            pre = one.bounding_box()
            three.get_by_test_id("source-quoted-in").locator("a").click()
            page.wait_for_timeout(900)
            shot(page, f"lab-cite-{w}x{h}-{theme}")
            if dark or not CHECKS:
                ctx.close()
                continue
            # Видимый верх области прокрутки: край списка чата или низ кнопок шапки, если они над целью
            geo = one.evaluate("""(li) => { let s = li.parentElement;
              while (s && !(s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
              const r = li.getBoundingClientRect(), c = getComputedStyle(li), a = document.querySelector('[data-header-actions]').getBoundingClientRect();
              const ring = parseFloat(c.outlineOffset) + parseFloat(c.outlineWidth);
              const under = a.left < r.right && a.right > r.left && a.bottom > s.getBoundingClientRect().top;
              return {top: r.top, ring, port: s.getBoundingClientRect().top, hdr: under ? a.bottom : null}; }""")
            edge = max(geo["port"], geo["hdr"] or 0)
            # На 1440 список часто помещается целиком — тогда [1] и так виден, проверяется только итог
            if w < 600:
                check(pre["y"] < edge, f"Лаборатория {w}: до перехода [1] выше видимой области (верх {pre['y']:.0f}, край {edge:.0f})")
            check(geo["top"] - geo["ring"] >= edge + 2, f"Лаборатория {w}: после перехода [1] с обводкой целиком виден "
                  f"(верх обводки {geo['top'] - geo['ring']:.0f}, край области {geo['port']:.0f}, кнопки шапки {geo['hdr']})")
            check(page.evaluate("document.activeElement?.hasAttribute('data-cite-target')") is True, f"Лаборатория {w}: фокус на цели")
            check(not errors, f"Лаборатория {w}: без ошибок {errors}")
            ctx.close()


# ---------- 3. Перехват vite:preloadError только для своего чанка ----------

# Перезагрузку общий обработчик не делает: недавняя перезагрузка уже «была» — вместо неё плашка (на проверку не влияет)
GUARD = "sessionStorage.setItem('zapusk.preloadReloadAt', String(Date.now() + 3600e3));"
# После загрузки сайта (позже перехвата SelectBox): записываем, что дошло дальше перехвата
PROBE = "window.__preloadSeen = []; window.addEventListener('vite:preloadError', (e) => window.__preloadSeen.push(e.payload && e.payload.message));"


def preload(browser):
    if not CHECKS:
        return
    ctx, page, errors = context(browser, 1440, 900)
    ctx.add_init_script(GUARD)
    SiteMock(STL).install(page)
    page.goto(BASE + "/")
    page.locator("[data-testid=vendor-technology]").first.wait_for(state="attached", timeout=15000)
    page.evaluate(PROBE)
    origin = page.evaluate("location.origin")
    cases = [
        (f"Failed to fetch dynamically imported module: https://cdn.example.com/assets/SelectPopup-AbC123.js", False, "чужой адрес"),
        (f"Failed to fetch dynamically imported module: {origin}/assets/DualCompare-x1.js?v=/SelectPopup-1.js", False, "свой чанк с «/SelectPopup-» в запросе"),
        (f"Failed to fetch dynamically imported module: {origin}/vendor/SelectPopup-AbC123.js", False, "не /assets/"),
        (f"error loading dynamically imported module: {origin}/assets/Other-AbC123.js", False, "другой чанк сайта"),
        ("Failed to fetch dynamically imported module", False, "без адреса, наш чанк не грузится"),
        (f"Failed to fetch dynamically imported module: {origin}/assets/SelectPopup-AbC_12-3.js", True, "свой чанк SelectPopup"),
    ]
    for msg, ours, what in cases:
        seen = page.evaluate("""(m) => { const before = window.__preloadSeen.length; const ev = new Event('vite:preloadError', {cancelable: true});
          ev.payload = new Error(m); window.dispatchEvent(ev); return window.__preloadSeen.length > before; }""", msg)
        check(seen == (not ours), f"preloadError: {what} — {'перехвачен' if ours else 'не перехвачен'}")
    # Своя CSS-предзагрузка с относительным адресом (Vite: «Unable to preload CSS for /assets/…»)
    ctx.close()
    ctx, page, errors = context(browser, 1440, 900)
    ctx.add_init_script(GUARD)
    SiteMock(STL).install(page)
    page.goto(BASE + "/")
    page.locator("[data-testid=vendor-technology]").first.wait_for(state="attached", timeout=15000)
    page.evaluate(PROBE)
    seen = page.evaluate("""() => { const ev = new Event('vite:preloadError'); ev.payload = new Error('Unable to preload CSS for /assets/SelectPopup-AbC123.css');
      window.dispatchEvent(ev); return window.__preloadSeen.length; }""")
    check(seen == 0, "preloadError: своя CSS SelectPopup (относительный адрес) — перехвачена")
    check(not errors, f"preloadError: без ошибок {errors}")
    ctx.close()


# ---------- 4. GrowthChart: метки с одинаковой подписью ----------

def same_label_stats():
    """Набор меняется 16 → 90 → 16 → 90 вопросов (третья версия): две метки «новый контрольный набор (90 вопросов)» в разные дни."""
    st = knowledge_stats()
    for i, p in enumerate(st["quality"]["series"]):
        if not p["dataset_version"]:
            continue
        v, q = ((V1, 16) if i < 30 else (V2, 90) if i < 55 else (V1, 16) if i < 75 else ("eval_dataset_v3.json:90:0c1d", 90))
        p["dataset_version"], p["queries"] = v, q
    return st


def chart(browser):
    if not CHECKS:
        return
    st = same_label_stats()
    for w in (1440, 390):
        ctx, page, errors = context(browser, w, 900 if w > 600 else 844)
        SiteMock(STL).install(page)
        page.route(re.compile(r".*/knowledge/stats(\?.*)?$"), lambda route: route.fulfill(status=200, content_type="application/json",
                                                                                       body=json.dumps(st, ensure_ascii=False)))
        page.goto(BASE + "/knowledge")
        page.locator("span[data-lane]").first.wait_for(timeout=15000)
        page.wait_for_timeout(600)
        read = """() => [...document.querySelectorAll('span[data-lane]')].map(e => { const r = e.getBoundingClientRect();
          const c = e.parentElement.getBoundingClientRect(); return {t: e.textContent, lane: e.dataset.lane, l: r.left, r: r.right, top: r.top, b: r.bottom, cl: c.left, cr: c.right}; })"""
        labels = page.evaluate(read)
        texts = [q["t"] for q in labels]
        check(len(labels) >= 2 and len(set(texts)) < len(texts), f"график {w}: есть метки с одинаковой подписью {texts}")
        over = any(a["l"] < b["r"] and b["l"] < a["r"] and a["top"] < b["b"] and b["top"] < a["b"] for i, a in enumerate(labels) for b in labels[i + 1:])
        out = any(q["l"] < q["cl"] - 0.5 or q["r"] > q["cr"] + 0.5 for q in labels)
        check(not over and not out, f"график {w}: подписи не накладываются и не выходят за график")
        page.wait_for_timeout(800)
        again = page.evaluate(read)
        check([(q["lane"], round(q["l"])) for q in again] == [(q["lane"], round(q["l"])) for q in labels], f"график {w}: положение подписей стабильно")
        check(not errors, f"график {w}: без ошибок {errors}")
        ctx.close()


def main():
    only = os.environ.get("ONLY", "").split(",") if os.environ.get("ONLY") else None
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        for fn in (idea, lab_cite, preload, chart):
            if only is None or fn.__name__ in only:
                fn(browser)
        browser.close()
    if failures:
        print(f"\n{len(failures)} FAIL")
        sys.exit(1)
    print("\nвсё ок")


if __name__ == "__main__":
    main()
