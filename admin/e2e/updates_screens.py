"""T145: «Обновления платформы» — лента, карточка, редактор. Мок-API (контракт v1), preview админки.

npx vite build -c admin/vite.config.ts && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/updates_screens.py [OUT_DIR]

Приёмка этапа 1: запись с 3 картинками (одна из буфера) → на проверку → публикация, видна в ленте с превью;
support без кнопок правки; файл > 5 МБ и неверный формат; фильтр T142; ширина 360 без горизонтальной прокрутки.
Скриншоты: лента, карточка, редактор — 1440 и 390, светлая и тёмная.
"""
import base64
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, SUPPORT, install_mocks
from ideas2_screens_helpers import ARGS
from mock_updates import diagram_png, initial_state, install_updates, screen_png

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/updates_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
CORE = {"user_id": "u-1007", "email": "core@zapusk.io", "name": "Павел Орлов", "roles": ["core_engineer"], "is_bootstrap": False}


def admin_page(browser, me=ME, width=1440, dark=False, state=None):
    opts = {"viewport": {"width": width, "height": 950 if width > 600 else 844}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if width < 600:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(me, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=me)
    state = state or initial_state(me)
    state["me"] = me
    install_updates(page, state)
    return page, errors, state


def no_clip(page):
    """Как ideas2_screens_helpers.no_clip, но без KaTeX: его скрытый MathML-слой обрезан намеренно."""
    bad = page.evaluate("""() => [...document.querySelectorAll('p,span,h1,h2,h3,a,button,label,li,td,dd,dt')].filter(e => {
      const s=getComputedStyle(e);
      if(!e.offsetParent || !e.textContent.trim() || e.closest('.sr-only,[aria-hidden=true],.katex'))return false;
      return (s.overflow==='hidden'||s.overflowX==='hidden'||s.textOverflow==='ellipsis') && e.clientWidth>0 && (e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+2);
    }).map(e=>e.textContent.trim().slice(0,100))""")
    assert not bad, f"Обрезан текст: {bad}"


def no_hscroll(page, label):
    sw = page.evaluate("() => [document.documentElement.scrollWidth, document.body.scrollWidth, window.innerWidth]")
    assert sw[0] <= sw[2] and sw[1] <= sw[2], f"{label}: горизонтальная прокрутка {sw}"


def wait_images(page):
    js = "() => [...document.querySelectorAll('main img')].every(i => i.complete && i.naturalWidth > 0) && !document.querySelector('main')?.textContent.includes('Загрузка…')"
    try:
        page.wait_for_function(js, timeout=15000)
    except Exception:
        info = page.evaluate("() => [location.pathname, [...document.querySelectorAll('main img')].map(i => [i.src.slice(0, 48), i.complete, i.naturalWidth])]")
        raise AssertionError(f"картинки не загрузились: {info}")


def shot(page, name, full=True):
    page.mouse.move(2, 2)
    page.wait_for_timeout(300)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", name)


def paste_image(page, data, name="", mime="image/png"):
    """Ctrl+V с картинкой: синтетический ClipboardEvent с DataTransfer (как в браузере при вставке скриншота)."""
    page.evaluate(
        """([b64, name, mime]) => {
          const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
          const dt = new DataTransfer();
          dt.items.add(new File([bin], name || 'image.png', { type: mime }));
          const ta = document.querySelector('textarea[aria-label="Текст записи"]');
          ta.focus();
          ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        }""",
        [base64.b64encode(data).decode(), name, mime],
    )


IMG1 = OUT / "_before.png"
IMG2 = OUT / "_after.png"
IMG1.write_bytes(screen_png((239, 68, 68), white_strip=True))
IMG2.write_bytes(screen_png((16, 185, 129)))

with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Скриншоты: лента, карточка, редактор × 1440/390 × светлая/тёмная
    for width in (1440, 390):
        for dark in (False, True):
            tag = f"{width}_{'dark' if dark else 'light'}"
            page, errors, state = admin_page(browser, width=width, dark=dark)
            page.goto(BASE + "/updates")
            expect(page.get_by_role("heading", name="Обновления платформы", exact=True)).to_be_visible()
            expect(page.get_by_text("Ядро знаний: ответ ждёт до 200 с и страница без белой полосы")).to_be_visible()
            expect(page.get_by_text("Черновики и на проверке")).to_be_visible()
            expect(page.get_by_text("Создано агентом · импорт PR").first).to_be_visible()
            wait_images(page)
            no_hscroll(page, f"лента {tag}")
            shot(page, f"list_{tag}")

            page.goto(BASE + "/updates/u-142")
            expect(page.get_by_test_id("before-after")).to_be_visible()
            expect(page.locator(".katex").first).to_be_visible()
            expect(page.get_by_role("link", name=re.compile("zapusk_frontend #91"))).to_be_visible()
            expect(page.get_by_text("История правок")).to_be_visible()
            wait_images(page)
            no_hscroll(page, f"карточка {tag}")
            shot(page, f"card_{tag}")

            page.goto(BASE + "/updates/u-132/edit")
            expect(page.get_by_label("Заголовок")).to_have_value("Тарифы: пробный период и предупреждения о лимитах")
            expect(page.get_by_test_id("media-item")).to_have_count(2)
            if width < 600:
                page.get_by_role("tab", name="Предпросмотр").click()
                expect(page.get_by_test_id("editor-preview").locator(".katex").first).to_be_visible()
                page.get_by_role("tab", name="Текст").click()
            else:
                expect(page.get_by_test_id("editor-preview").locator(".katex").first).to_be_visible()
            wait_images(page)
            no_hscroll(page, f"редактор {tag}")
            shot(page, f"editor_{tag}")
            assert not errors, errors
            page.context.close()

    # 2. superadmin: запись с 3 картинками (одна из буфера) → на проверку → публикация
    page, errors, state = admin_page(browser)
    page.goto(BASE + "/updates")
    page.get_by_role("link", name="Новое обновление").click()
    expect(page).to_have_url(re.compile(r"/updates/new$"))
    expect(page.get_by_label("Текст записи")).to_have_value(re.compile("## Что нового"))
    page.get_by_label("Заголовок").fill("Лаборатория: сравнение версий модели рядом")
    page.get_by_label("Вид").select_option("new")
    expect(page.get_by_test_id("no-media-warning")).to_be_visible()
    # проверки перед отправкой: нет summary и раздела
    page.get_by_role("button", name="На проверку").click()
    expect(page.get_by_test_id("editor-problems")).to_contain_text("Заполните краткое описание.")
    expect(page.get_by_test_id("editor-problems")).to_contain_text("Выберите хотя бы один раздел.")
    page.get_by_label("Краткое описание").fill("Две версии модели в Лаборатории теперь открываются рядом, с подсветкой отличий.")
    page.get_by_role("button", name="Лаборатория", exact=True).click()
    page.get_by_label("Задачи").fill("T150")
    page.get_by_label("Связи").fill("https://github.com/mrkriodev/zapusk_frontend/pull/95")
    # файлы буфером: тело multipart с файлом с диска Chromium в перехват запроса не отдаёт
    page.get_by_label("Файлы картинок").set_input_files([
        {"name": "before.png", "mimeType": "image/png", "buffer": IMG1.read_bytes()},
        {"name": "after.png", "mimeType": "image/png", "buffer": IMG2.read_bytes()},
    ])
    paste_image(page, diagram_png())
    expect(page.get_by_test_id("media-item")).to_have_count(3)
    expect(page.get_by_test_id("no-media-warning")).to_have_count(0)
    expect(page.get_by_text(re.compile(r"buffer-\d+-1\.png · загрузится при сохранении"))).to_be_visible()
    page.get_by_label("Подпись картинки 1").fill("До: версии открывались по очереди")
    page.get_by_label("Роль картинки 1").select_option("before")
    page.get_by_label("Подпись картинки 2").fill("После: две версии рядом")
    page.get_by_label("Роль картинки 2").select_option("after")
    page.get_by_label("Подпись картинки 3").fill("Схема сравнения")
    page.get_by_label("Роль картинки 3").select_option("diagram")
    ta = page.get_by_label("Текст записи")
    ta.fill(ta.input_value().replace("## Как пользоваться\n", "## Как пользоваться\nОткройте задачу → «Версии» → «Сравнить». Разница объёма $\\Delta V = V_2 - V_1$.\n", 1))
    shot(page, "flow_01_editor_filled")
    page.get_by_role("button", name="На проверку").click()
    expect(page).to_have_url(re.compile(r"/updates/u-new\d+$"))
    expect(page.get_by_test_id("update-meta")).to_contain_text("На проверке")
    rec = next(u for u in state["updates"].values() if u["title"].startswith("Лаборатория: сравнение"))
    assert len(rec["media"]) == 3, rec["media"]
    names = [m.get("_name") for m in rec["media"]]
    assert any(n and n.startswith("buffer-") for n in names), names
    assert [m["role"] for m in sorted(rec["media"], key=lambda m: m["sort"])] == ["before", "after", "diagram"], rec["media"]
    assert rec["tasks"] == ["T150"] and rec["links"][0]["ref"] == "95", (rec["tasks"], rec["links"])
    expect(page.get_by_test_id("before-after")).to_be_visible()
    page.get_by_role("button", name="Опубликовать").click()
    expect(page.get_by_test_id("update-meta")).to_contain_text("Опубликовано")
    assert rec["status"] == "published" and rec["published_by"]["id"] == "u-root"
    wait_images(page)
    shot(page, "flow_02_card_published")
    # полноэкранный просмотр
    page.get_by_role("button", name="Открыть: После: две версии рядом").click()
    dlg = page.get_by_role("dialog", name="Просмотр картинки")
    expect(dlg).to_be_visible()
    expect(dlg).to_contain_text("После: две версии рядом")
    page.keyboard.press("ArrowRight")
    expect(dlg).to_contain_text("Схема сравнения")
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / "flow_03_lightbox.png"))
    page.keyboard.press("Escape")
    expect(dlg).to_have_count(0)
    page.goto(BASE + "/updates")
    card = page.get_by_test_id("update-card").filter(has_text="Лаборатория: сравнение версий модели рядом")
    expect(card).to_be_visible()
    expect(card.locator("img")).to_be_visible()
    expect(page.get_by_text("Черновики и на проверке").locator("xpath=..").get_by_text("Лаборатория: сравнение версий модели рядом")).to_have_count(0)
    shot(page, "flow_04_list_with_new")

    # 3. Файл больше 5 МБ и неверный формат — понятные сообщения, в список не попадают
    page.goto(BASE + "/updates/new")
    page.get_by_label("Файлы картинок").set_input_files([
        {"name": "big.png", "mimeType": "image/png", "buffer": b"\x89PNG" + b"0" * (5 * 1024 * 1024 + 10)},
        {"name": "report.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"},
    ])
    errs = page.get_by_test_id("media-errors")
    expect(errs).to_contain_text("«big.png»: файл больше 5 МБ")
    expect(errs).to_contain_text("«report.pdf»: формат не поддерживается. Можно PNG, JPEG, WEBP или GIF.")
    expect(page.get_by_test_id("media-item")).to_have_count(0)
    # ошибка сервера при загрузке (422 invalid_media) — тоже понятным текстом
    page.get_by_label("Заголовок").fill("Проверка ошибки сервера")
    page.get_by_label("Файлы картинок").set_input_files([{"name": "broken.png", "mimeType": "image/png", "buffer": IMG2.read_bytes()}])
    page.get_by_role("button", name="Сохранить черновик").click()
    expect(page.get_by_role("alert").filter(has_text="«broken.png»: формат не поддерживается")).to_be_visible()
    expect(page).to_have_url(re.compile(r"/updates/u-new\d+/edit$"))
    shot(page, "flow_05_media_errors", full=False)

    # 4. Фильтр T142 — находит запись про /knowledge; фильтры в адресе
    page.goto(BASE + "/updates")
    page.get_by_placeholder("Текст или номер задачи (T142)").fill("T142")
    expect(page).to_have_url(re.compile(r"q=T142"))
    expect(page.get_by_test_id("update-card")).to_have_count(1)
    expect(page.get_by_test_id("update-card")).to_contain_text("Ядро знаний: ответ ждёт до 200 с")
    assert any(m == "GET" and pth == "/admin/updates" and q.get("task") == "T142" for m, pth, q, _ in state["log"]), state["log"][-3:]
    shot(page, "flow_06_filter_t142")
    page.goto(BASE + "/updates?kind=fix&area=%D0%90%D0%B4%D0%BC%D0%B8%D0%BD%D0%BA%D0%B0")
    expect(page.get_by_label("Вид")).to_have_value("fix")
    expect(page.get_by_test_id("update-card")).to_have_count(1)
    expect(page.get_by_test_id("update-card")).to_contain_text("кольца вкладок")
    page.get_by_role("button", name="По версиям").click()
    expect(page).to_have_url(re.compile(r"group=version"))

    # 5. «Черновики из PR»: 503 — понятное сообщение; затем успешный импорт
    page.goto(BASE + "/updates")
    state["import"] = "503"
    page.get_by_role("button", name="Черновики из PR").click()
    expect(page.get_by_test_id("import-notice")).to_contain_text("Импорт PR сейчас недоступен: на сервере не настроен доступ к GitHub")
    shot(page, "flow_07_import_503", full=False)
    state["import"] = "ok"
    page.get_by_role("button", name="Черновики из PR").click()
    expect(page.get_by_test_id("import-notice")).to_contain_text("Импорт выполнен")
    expect(page.get_by_text("Админка: кольца вкладок (PR #93)")).to_be_visible()
    page.get_by_role("button", name="Черновики из PR").click()
    expect(page.get_by_test_id("import-notice")).to_contain_text("Новых PR нет")
    assert not errors, errors
    page.context.close()

    # 6. support: лента и карточка без кнопок правки; редактор закрыт
    page, errors, state = admin_page(browser, me=SUPPORT)
    page.goto(BASE + "/updates")
    expect(page.get_by_text("Ядро знаний: ответ ждёт до 200 с и страница без белой полосы")).to_be_visible()
    expect(page.get_by_role("link", name="Обновления платформы", exact=True)).to_be_visible()
    expect(page.get_by_role("link", name="Новое обновление")).to_have_count(0)
    expect(page.get_by_role("button", name="Черновики из PR")).to_have_count(0)
    shot(page, "support_list")
    page.goto(BASE + "/updates/u-142")
    expect(page.get_by_test_id("before-after")).to_be_visible()
    expect(page.get_by_test_id("update-actions")).to_have_count(0)
    for name in ("Править", "На проверку", "Опубликовать", "В архив", "Удалить"):
        expect(page.get_by_role("button", name=name)).to_have_count(0)
        expect(page.get_by_role("link", name=name)).to_have_count(0)
    shot(page, "support_card")
    page.goto(BASE + "/updates/u-142/edit")
    expect(page.get_by_text("Нет доступа")).to_be_visible()
    page.goto(BASE + "/updates/new")
    expect(page.get_by_text("Нет доступа")).to_be_visible()
    assert not errors, errors
    page.context.close()

    # 7. core_engineer: свою запись на проверке правит, чужую опубликованную — нет, «Опубликовать» не видит
    page, errors, state = admin_page(browser, me=CORE)
    page.goto(BASE + "/updates/u-r145")
    expect(page.get_by_role("link", name="Править")).to_be_visible()
    expect(page.get_by_role("button", name="Опубликовать")).to_have_count(0)
    page.goto(BASE + "/updates/u-142")
    expect(page.get_by_test_id("update-actions")).to_have_count(0)
    assert not errors, errors
    page.context.close()

    # 8. Ширина 360: лента, карточка, редактор без горизонтальной прокрутки, тёмная и светлая
    for dark in (False, True):
        page, errors, state = admin_page(browser, width=360, dark=dark)
        for url, probe in (("/updates", "update-card"), ("/updates/u-142", "before-after"), ("/updates/u-142/edit", "media-item"), ("/updates/new", "media-drop")):
            page.goto(BASE + url)
            expect(page.get_by_test_id(probe).first).to_be_visible()
            wait_images(page)
            page.wait_for_timeout(200)
            no_hscroll(page, f"360 {url} {'dark' if dark else 'light'}")
            no_clip(page)
        page.goto(BASE + "/updates")
        expect(page.get_by_test_id("update-card").first).to_be_visible()
        wait_images(page)
        shot(page, f"w360_list_{'dark' if dark else 'light'}")
        assert not errors, errors
        page.context.close()

    browser.close()

IMG1.unlink(missing_ok=True)
IMG2.unlink(missing_ok=True)
print("OK updates_screens")
