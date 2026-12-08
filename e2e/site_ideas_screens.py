"""Основной сайт, «Лампочка»: отправка идеи, лимит, ответ платформы, этап, объединение, точка статуса, уведомления — на мок-API.

    npm run build
    npx vite preview --port 4173 &
    python3 e2e/site_ideas_screens.py [OUT_DIR]

    SITE_E2E_URL can override the local preview URL.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import NOW, USER, SiteMock, iso  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL", "http://localhost:4173").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/site_ideas_out")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
DEMO_USER = {**USER, "name": "Демо-профиль", "email": "demo@example.test"}


def shot(page, name, full=True, max_h=4200):
    page.wait_for_timeout(500)
    size = page.viewport_size
    if full:
        h = page.evaluate("Math.max(...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
        page.set_viewport_size({"width": size["width"], "height": min(max(h + 48, size["height"]), max_h)})
        page.wait_for_timeout(800)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"))
    if full:
        page.set_viewport_size(size)
    print("saved", OUT / f"{name}.png")


def no_clip(page):
    """Текст не должен обрезаться: у элементов с текстом и overflow:hidden содержимое влезает."""
    bad = page.evaluate("""() => [...document.querySelectorAll('p, span, h1, h2, h3, a, button, label, li')].filter(e => {
        const s = getComputedStyle(e);
        if (!e.offsetParent || !e.textContent.trim() || e.closest('[aria-hidden=true], .sr-only')) return false;
        const clip = s.overflow !== 'visible' || s.textOverflow === 'ellipsis';
        return clip && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && e.clientWidth > 0;
      }).map(e => e.textContent.trim().slice(0, 60))""")
    assert not bad, f"обрезанный текст: {bad}"


def new_page(browser, mock, width=1440, height=900, dark=False, lang="ru", seen=None, authenticated=True):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ru-RU", timezone_id="Europe/Moscow", service_workers="block")
    # Мок API устанавливается на page и имеет приоритет; всё остальное вне тестового сайта запрещено.
    ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE + "/") else route.abort())
    init = f"localStorage.setItem('zapusk.lang','{lang}');"
    if authenticated:
        init += "localStorage.setItem('zapusk.authToken','site-token');localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(DEMO_USER, ensure_ascii=False)
    if dark:
        init += "localStorage.setItem('zapusk.theme','dark');"
    if seen is not None:
        init += "if(!sessionStorage.getItem('seeded')){localStorage.setItem('zapusk.ideas.seen',JSON.stringify(%s));sessionStorage.setItem('seeded','1')}" % json.dumps(seen)
    ctx.add_init_script(init)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    if authenticated:
        page.route("https://zapusk.io/api/users/me", lambda route: mock.ok(route, DEMO_USER))
    return page, errors


def idea(n, title, status="submitted", hours=48, **kw):
    d = {"id": f"idea-{n}", "number": n, "title": title, "description": "Описание идеи " + title.lower(), "section": "lab", "type": "feature", "status": status,
         "contact_allowed": True, "reply": None, "reply_at": None, "planned_stage": None, "done_link": None, "merged_into_number": None, "has_attachment": False,
         "submitted_by_agent": False, "lang": "ru", "created_at": iso(NOW.replace(microsecond=0) - __import__("datetime").timedelta(hours=hours)), "updated_at": iso(NOW)}
    d.update(kw)
    return d


def seeds():
    return [
        idea(41, "Расчёт теплового потока в сопле по сечениям", hours=16 * 24),
        idea(38, "Сравнение двух версий модели", "done", hours=40 * 24, reply="Готово: различия подсвечиваются цветом в Студии.", reply_at=iso(NOW), done_link="https://zapusk.io/changelog#diff"),
        idea(46, "Тепловой поток в сопле — экспорт", hours=10 * 24),
    ]


SEEN0 = {"idea-41": "submitted", "idea-46": "submitted", "idea-38": f"done|{iso(NOW)}"}


def lamp(page):
    return page.locator("header button:has(.lamp-bulb)")


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    # В этих сценариях запросов STL нет.
    mock = SiteMock(os.devnull, listings=[], notifications=[], ideas=seeds())

    # 1. Отправка идеи из Лаборатории: форма, POST /ideas с lang, подтверждение и горящая лампочка
    page, errors = new_page(browser, mock, seen=SEEN0)
    page.goto(BASE + "/lab")
    expect(lamp(page)).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("idea-status-dot")).to_have_count(0)
    lamp(page).click()
    dlg = page.get_by_role("dialog", name="Предложить идею")
    expect(dlg).to_be_visible()
    expect(dlg.get_by_label("Раздел платформы")).to_have_value("lab")
    # Одно поле «Описание идеи»: первая строка уходит на сервер как title
    dlg.get_by_label("Описание идеи").fill("Пресеты сетки для камер сгорания\nХочу сохранять настройки сетки для типовых камер и применять их в один клик.")
    shot(page, "s01_lamp_form", full=False)
    dlg.get_by_role("button", name="Отправить идею").click()
    expect(page.get_by_role("status").filter(has_text="Идея отправлена. Спасибо")).to_be_visible()
    expect(page.get_by_role("button", name="Идеи и предложения: идея отправлена")).to_be_visible()
    post = mock.idea_posts[-1]
    assert post["lang"] == "ru" and post["section"] == "lab" and post["title"] == "Пресеты сетки для камер сгорания", post
    assert post["description"].replace("\r\n", "\n").startswith("Пресеты сетки для камер сгорания\nХочу сохранять"), post
    shot(page, "s02_lamp_sent", full=False)

    # 2. Лимит 10 идей в сутки — 429 ideas_daily_limit
    mock.ideas_today = 10
    page.wait_for_timeout(5200)  # всплывашка «Идея отправлена» гаснет
    lamp(page).click()
    dlg = page.get_by_role("dialog", name="Предложить идею")
    dlg.get_by_label("Описание идеи").fill("Ещё одна идея: проверка лимита отправки идей.")
    dlg.get_by_role("button", name="Отправить идею").click()
    expect(dlg.get_by_role("alert")).to_have_text("Лимит — 10 идей в сутки. Попробуйте завтра.")
    shot(page, "s03_limit_429", full=False)
    dlg.get_by_role("button", name="Закрыть").click()
    assert not errors, errors

    # 3. Админка приняла №41 в план с ответом, №46 объединила с №41 — на лампочке точка
    mock.set_idea_status("idea-41", "planned", reply="Спасибо! Сделаем выгрузку по сечениям с шагом от 1 мм.", stage="этап 2, I квартал 2027")
    mock.set_idea_status("idea-46", "merged", reply="Похожая идея уже есть — следите за №41.", into=41)
    page.goto(BASE + "/studio")
    expect(page.get_by_test_id("idea-status-dot")).to_be_visible(timeout=15000)
    updates = page.get_by_role("button", name="Посмотреть обновления идей")
    updates.hover()
    expect(page.get_by_role("tooltip", name="Посмотреть обновления идей")).to_be_visible()
    shot(page, "s04_lamp_dot", full=False)

    # 4. «Мои идеи»: ответ, ориентировочный этап, «Объединена с №41», «Где посмотреть»
    updates.click()
    expect(page).to_have_url(BASE + "/account/ideas")
    expect(page.get_by_role("dialog", name="Предложить идею")).to_have_count(0)
    items = page.locator("main li")
    expect(items.nth(0)).to_contain_text("Тепловой поток в сопле — экспорт")
    expect(items.nth(1)).to_contain_text("Расчёт теплового потока в сопле по сечениям")
    i41 = items.filter(has_text="Расчёт теплового потока в сопле по сечениям")
    expect(i41).to_be_visible(timeout=15000)
    expect(i41).to_contain_text("Принята в план")
    expect(i41).to_contain_text("Спасибо! Сделаем выгрузку по сечениям с шагом от 1 мм.")
    expect(i41).to_contain_text("Ориентировочный этап")
    expect(i41).to_contain_text("этап 2, I квартал 2027")
    expect(i41).to_contain_text("Новый статус")
    i46 = items.filter(has_text="Тепловой поток в сопле — экспорт")
    expect(i46).to_contain_text("Объединена с №41")
    expect(i46).to_contain_text("Похожая идея уже есть")
    i38 = items.filter(has_text="Сравнение двух версий модели")
    expect(i38.get_by_role("link", name="Где посмотреть")).to_have_attribute("href", "https://zapusk.io/changelog#diff")
    expect(i38).not_to_contain_text("Новый статус")
    expect(page.get_by_test_id("idea-status-dot")).to_have_count(0)
    shot(page, "s05_my_ideas")
    lamp(page).click()
    dlg = page.get_by_role("dialog", name="Предложить идею")
    expect(dlg).to_be_visible()
    expect(dlg.get_by_label("Раздел платформы")).to_have_value("cabinet")
    dlg.get_by_role("button", name="Закрыть").click()

    # 5. Ответ без смены статуса (idea_reply) снова зажигает точку
    page.goto(BASE + "/lab")
    expect(lamp(page)).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("idea-status-dot")).to_have_count(0)
    mock.reply_idea("idea-38", "Добавили ещё и сравнение по массе.")
    page.reload()
    expect(page.get_by_test_id("idea-status-dot")).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Посмотреть обновления идей").click()
    expect(page).to_have_url(BASE + "/account/ideas")
    expect(page.locator("main li").first).to_contain_text("Новый ответ")
    expect(page.locator("main li").first).to_contain_text("Добавили ещё и сравнение по массе.")
    expect(page.get_by_test_id("idea-status-dot")).to_have_count(0)

    # 6. Кабинет → «Уведомления» (ru): idea_status и idea_reply, переход в «Мои идеи» (T157: блок профиля стал ссылкой)
    mock.reply_idea("idea-38", "Новый ответ для проверки перехода из профиля.")
    page.goto(BASE + "/profile")
    expect(page.get_by_test_id("profile-notifications-link")).to_be_visible(timeout=15000)
    page.get_by_test_id("profile-notifications-link").click()
    expect(page).to_have_url(BASE + "/account/notifications")
    notes = page.get_by_test_id("notif-page-list")
    expect(notes.get_by_text("Идея №41: Принята в план")).to_be_visible(timeout=15000)
    profile_reply = notes.get_by_role("button", name=re.compile("Ответ по идее №38.*Новый ответ для проверки"))
    expect(profile_reply).to_be_visible()
    expect(notes.get_by_text("Идея №46: Объединена")).to_be_visible()
    expect(notes).to_contain_text("Объединена с идеей №41.")
    notes.scroll_into_view_if_needed()
    shot(page, "s06_notifications_ru")
    profile_reply.click()
    expect(page).to_have_url(BASE + "/account/ideas")
    expect(page.get_by_test_id("notif-page-list")).to_have_count(0)
    i38 = page.locator("main li").filter(has_text="Сравнение двух версий модели")
    expect(i38).to_contain_text("Новый ответ для проверки перехода из профиля.")
    expect(i38).to_contain_text("Новый ответ")
    assert not errors, errors
    page.context.close()

    # 7. Английский интерфейс: уведомление idea_status на en, «Мои идеи» на en, отправка с lang=en
    page, errors = new_page(browser, mock, lang="en", seen=SEEN0)
    page.goto(BASE + "/account/notifications")
    notes = page.get_by_test_id("notif-page-list")
    expect(notes.get_by_text("Idea #41: Planned")).to_be_visible(timeout=15000)
    expect(notes).to_contain_text("Estimated stage: этап 2, I квартал 2027")
    expect(notes).to_contain_text("Merged into idea #41.")
    expect(notes.get_by_text("Reply to idea #38").first).to_be_visible()
    assert mock.lang == "en", "GET /notifications?lang=en"
    shot(page, "s07_notifications_en")
    page.get_by_role("button", name="View idea updates").click()
    expect(page).to_have_url(BASE + "/account/ideas")
    expect(page.locator("main li").filter(has_text="Расчёт теплового потока")).to_contain_text("Estimated stage")
    expect(page.locator("main li").filter(has_text="Тепловой поток в сопле — экспорт")).to_contain_text("Merged with #41")
    shot(page, "s08_my_ideas_en")
    mock.ideas_today = 0
    lamp(page).click()
    dlg = page.get_by_role("dialog")
    expect(dlg.get_by_label("Idea description")).to_be_visible()
    dlg.locator("#idea-description").fill("Export mesh presets\nShare mesh presets between projects.")
    dlg.locator("button[type=submit]").click()
    expect(page.get_by_role("status")).to_be_visible()
    assert mock.idea_posts[-1]["lang"] == "en" and mock.idea_posts[-1]["title"] == "Export mesh presets", mock.idea_posts[-1]
    assert not errors, errors
    page.context.close()

    # 8. Тёмная тема и телефон
    page, errors = new_page(browser, mock, dark=True)
    page.goto(BASE + "/account/ideas")
    expect(page.locator("main li").first).to_be_visible(timeout=15000)
    shot(page, "s09_dark_my_ideas")
    page.context.close()
    page, errors = new_page(browser, mock, width=390, height=844, seen=SEEN0)
    page.goto(BASE + "/lab")
    expect(page.get_by_test_id("idea-status-dot")).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Посмотреть обновления идей").click()
    expect(page).to_have_url(BASE + "/account/ideas")
    expect(page.locator("main li").first.get_by_text("Новый статус", exact=True)).to_be_in_viewport()
    expect(page.get_by_test_id("idea-status-dot")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth === window.innerWidth")
    shot(page, "s10_phone_my_ideas")
    page.goto(BASE + "/lab")
    lamp(page).click()
    expect(page.get_by_role("dialog")).to_be_visible()
    shot(page, "s11_phone_lamp_form", full=False)
    page.goto(BASE + "/account/notifications")
    expect(page.get_by_test_id("notif-page-list").get_by_text("Идея №41: Принята в план")).to_be_visible(timeout=15000)
    page.get_by_test_id("notif-page-list").scroll_into_view_if_needed()
    shot(page, "s12_phone_notifications")
    assert not errors, errors
    page.context.close()

    # 9. Успешный GET в кэше, затем ошибка очередного опроса: переход не гасит точку.
    page, errors = new_page(browser, mock, seen=SEEN0)
    page.clock.install()
    page.goto(BASE + "/lab")
    expect(page.get_by_test_id("idea-status-dot")).to_be_visible(timeout=15000)
    ideas_endpoint = re.compile(r"^https://zapusk\.io/api/ideas\?")
    page.route(ideas_endpoint, lambda route: mock.err(route, 503, "ideas_unavailable"))
    with page.expect_response(lambda response: ideas_endpoint.match(response.url) and response.status == 503):
        page.clock.fast_forward(120_001)
    updates = page.get_by_role("button", name="Посмотреть обновления идей")
    updates.click()
    expect(page).to_have_url(BASE + "/account/ideas")
    expect(page.get_by_role("alert")).to_contain_text("Не удалось загрузить идеи.")
    expect(page.get_by_test_id("idea-status-dot")).to_be_visible()
    page.unroute(ideas_endpoint)
    updates.click()
    expect(page.get_by_role("alert")).to_have_count(0)
    expect(page.locator("main li").first).to_contain_text("Новый статус")
    expect(page.get_by_test_id("idea-status-dot")).to_have_count(0)
    expect(page.get_by_role("dialog", name="Предложить идею")).to_have_count(0)
    assert not errors, errors
    page.context.close()

    # 10. У гостя клик без точки по-прежнему открывает форму и не запрашивает «Мои идеи».
    page, errors = new_page(browser, mock, authenticated=False)
    mock.log.clear()
    page.goto(BASE + "/lab")
    page.get_by_role("button", name="Идеи и предложения", exact=True).click()
    expect(page.get_by_role("dialog", name="Предложить идею")).to_be_visible()
    expect(page).to_have_url(BASE + "/lab")
    expect(page.get_by_test_id("idea-status-dot")).to_have_count(0)
    assert not any(path == "/ideas" for _, path, _, _ in mock.log)
    assert not errors, errors
    page.context.close()
    browser.close()
print("OK")
