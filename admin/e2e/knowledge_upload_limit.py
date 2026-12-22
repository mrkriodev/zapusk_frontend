"""Лимит источника ядра 500 МБ: Ядро знаний → Загрузка, админка на мок-API.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/knowledge_upload_limit.py [OUT_DIR]

Проверяется:
- лимит берётся из GET /admin/knowledge/overview → disk.upload_max_mb; нет поля или ошибка — 500 МБ (MAX_MB);
  подписи «Не больше N МБ» и в форме «по ссылке» «Сервер сам скачает файл до N МБ»;
- файл больше лимита — понятная ошибка без запроса на сервер;
- файл 480 МБ: прогресс отправки «N % из 480 МБ», у XHR нет клиентского таймаута (timeout = 0);
- 413 от API (detail) и от nginx (HTML) — «Файл слишком большой», текст с пределом; 507 — «На сервере мало места»;
- нет pageerror, нет горизонтальной прокрутки на телефоне.
Большие файлы не создаются: у File подменяется size, отправка придерживается в XHR (как SLOW_XHR в knowledge_screens).
Скриншоты: компьютер 1440 и телефон 390 — форма, по ссылке, отправка 480 МБ, 413, 507.
"""
import copy
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import mock_knowledge
from mock_api import ME, install_mocks
from ideas2_screens_helpers import ARGS, no_clip

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/knowledge_upload_limit")
OUT.mkdir(parents=True, exist_ok=True)
MB = 1024 * 1024

# Держим отправку на /admin/knowledge/sources и шлём прогресс от «настоящего» размера window.__fakeTotal
HOLD_XHR = """
(() => {
  const send = XMLHttpRequest.prototype.send, open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this.__url = u; return open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    if (!String(this.__url).endsWith('/admin/knowledge/sources')) return send.call(this, body);
    window.__xhrTimeout = this.timeout;
    if (!window.__hold) return send.call(this, body);
    const total = window.__fakeTotal, xhr = this;
    let loaded = 0;
    const tick = () => {
      if (window.__release) { xhr.upload.dispatchEvent(new ProgressEvent('progress', {lengthComputable: true, loaded: total, total})); return send.call(xhr, body); }
      loaded = Math.min(total * 0.47, loaded + total * 0.08);
      xhr.upload.dispatchEvent(new ProgressEvent('progress', {lengthComputable: true, loaded, total}));
      setTimeout(tick, 120);
    };
    tick();
  };
})();
"""

# Файл с подменённым размером — через drop, как перетаскивание в зону загрузки
DROP_FAKE = """([name, size]) => {
  const f = new File([new Uint8Array(2048)], name, {type: 'application/pdf'});
  Object.defineProperty(f, 'size', {get: () => size});
  const zone = document.querySelector('[aria-label="Файл источника"]').parentElement;
  const ev = new DragEvent('drop', {bubbles: true, cancelable: true});
  Object.defineProperty(ev, 'dataTransfer', {value: {files: [f], types: ['Files']}});
  zone.dispatchEvent(ev);
}"""


def admin_page(browser, width, overview="500"):
    mobile = width < 600
    opts = {"viewport": {"width": width, "height": 844 if mobile else 950}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if mobile:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
                        % json.dumps(ME, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','light')")
    ctx.add_init_script(HOLD_XHR)
    page = ctx.new_page()
    errors, posts = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, "/tmp/test_chamber.stl", me=ME)

    def ov(route):
        if overview == "fail":
            return route.fulfill(status=503, content_type="application/json", body=json.dumps({"detail": {"code": "x", "message": "недоступно"}}))
        data = copy.deepcopy(mock_knowledge._overview())
        if overview == "none":
            data["disk"].pop("upload_max_mb", None)
        else:
            data["disk"]["upload_max_mb"] = float(overview)
        route.fulfill(status=200, content_type="application/json", body=json.dumps(data, ensure_ascii=False))

    def src(route):
        req = route.request
        if req.method != "POST":
            return route.fallback()
        posts.append(req.url)
        raw = req.post_data_buffer or b""
        if b"too_big_api" in raw:
            return route.fulfill(status=413, content_type="application/json",
                                 body=json.dumps({"detail": {"code": "file_too_large", "message": "Файл больше 500 МБ"}}, ensure_ascii=False))
        if b"too_big_plain" in raw:
            return route.fulfill(status=413, content_type="application/json",
                                 body=json.dumps({"detail": {"code": "file_too_large", "message": "Слишком большой запрос"}}, ensure_ascii=False))
        if b"too_big_nginx" in raw:
            return route.fulfill(status=413, content_type="text/html", body="<html><body><h1>413 Request Entity Too Large</h1></body></html>")
        if b"nospace" in raw:
            return route.fulfill(status=507, content_type="application/json",
                                 body=json.dumps({"detail": {"code": "low_disk", "message": "На сервере мало места: свободно 4,2 ГБ при пороге 10 ГБ"}}, ensure_ascii=False))
        route.fallback()

    page.route(re.compile(r".*/api/admin/knowledge/overview$"), ov)
    page.route(re.compile(r".*/api/admin/knowledge/sources$"), src)
    return page, errors, posts


def shot(page, name):
    page.mouse.move(2, 2)
    page.wait_for_timeout(300)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
    print("saved", name)


def no_hscroll(page, label):
    sw = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    assert sw[0] <= sw[1], f"{label}: горизонтальная прокрутка {sw}"


def meta(page, title):
    page.get_by_label("Название *").fill(title)
    page.get_by_label("Основание прав *").select_option(label="Собственный материал")


def open_upload(page, limit):
    page.goto(BASE + "/knowledge/upload")
    expect(page.get_by_text(f"Не больше {limit} МБ.", exact=False)).to_be_visible(timeout=15000)


def drop(page, name, size):
    page.evaluate(DROP_FAKE, [name, size])


all_errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    mock_knowledge.reset()

    # 1. Лимит из ответа сервера; запасной 500 МБ при ошибке и без поля
    for ov, limit in (("200", "200"), ("fail", "500"), ("none", "500")):
        page, errs, _ = admin_page(browser, 1440, overview=ov)
        open_upload(page, limit)
        drop(page, "spravochnik.pdf", 300 * MB)
        if limit == "200":
            expect(page.get_by_role("alert")).to_contain_text("больше 200 МБ")
        else:
            expect(page.get_by_text("spravochnik.pdf")).to_be_visible()
        all_errors += errs
        page.context.close()
        print("limit ok", ov)

    for width, tag in ((1440, "1440"), (390, "390")):
        page, errs, posts = admin_page(browser, width)
        open_upload(page, "500")
        shot(page, f"limit_form_{tag}")

        # 2. «По ссылке» — подпись с тем же лимитом
        page.get_by_role("button", name="По ссылке").click()
        expect(page.get_by_text("Сервер сам скачает файл до 500 МБ — подходит для больших файлов")).to_be_visible()
        expect(page.get_by_text("200 МБ", exact=False)).to_have_count(0)
        if width == 1440:
            shot(page, f"limit_url_{tag}")
        page.get_by_role("button", name="Файл", exact=True).click()

        # 3. Больше лимита — ошибка до отправки
        drop(page, "atlas_konstrukcij.pdf", 520 * MB)
        expect(page.get_by_role("alert")).to_contain_text("Файл 520 МБ — больше 500 МБ. Разделите его на части или сожмите.")
        assert not posts, posts

        # 4. 480 МБ: прогресс, без клиентского таймаута
        drop(page, "gost_sbornik_480.pdf", 480 * MB)
        expect(page.get_by_text("480 МБ · PDF")).to_be_visible()
        meta(page, "Сборник ГОСТ, 480 МБ")
        page.evaluate(f"window.__hold = true; window.__fakeTotal = {480 * MB}")
        page.get_by_role("button", name="Загрузить в ядро").click()
        page.wait_for_function("""() => { const b = document.querySelector('[aria-label="Отправка файла"]'); return b && +b.getAttribute('aria-valuenow') >= 40; }""")
        expect(page.get_by_text(re.compile(r"^4\d % из 480 МБ$"))).to_be_visible(timeout=5000)
        assert page.evaluate("window.__xhrTimeout") == 0, page.evaluate("window.__xhrTimeout")
        no_hscroll(page, f"sending {width}")
        shot(page, f"limit_sending_480mb_{tag}")
        page.evaluate("window.__release = true")
        expect(page.get_by_text(re.compile(r"^4\d % из 480 МБ$"))).to_have_count(0, timeout=15000)
        assert len(posts) == 1, posts

        # 5. 413 от API
        page.goto(BASE + "/knowledge/upload")
        page.evaluate("window.__hold = false")
        page.get_by_label("Файл источника").set_input_files({"name": "too_big_api.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 too_big_api"})
        meta(page, "Слишком большой")
        page.get_by_role("button", name="Загрузить в ядро").click()
        alert = page.get_by_role("alert")
        expect(alert).to_contain_text("Файл слишком большой")
        expect(alert).to_contain_text("Файл больше 500 МБ")
        expect(alert).to_contain_text("Разделите файл на части или сожмите.")
        expect(alert).not_to_contain_text("Предел")  # число уже в сообщении сервера — без повтора
        no_hscroll(page, f"413 {width}")
        shot(page, f"limit_413_{tag}")

        # 6. 413 от nginx (HTML без detail) — тот же понятный текст
        page.goto(BASE + "/knowledge/upload")
        page.get_by_label("Файл источника").set_input_files({"name": "too_big_nginx.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 too_big_nginx"})
        meta(page, "Слишком большой, nginx")
        page.get_by_role("button", name="Загрузить в ядро").click()
        expect(alert).to_contain_text("Файл слишком большой")
        expect(alert).to_contain_text("Файл больше 500 МБ")
        expect(alert).not_to_contain_text("Request Entity")

        # 6б. 413 без числа в сообщении — предел подсказываем сами
        page.goto(BASE + "/knowledge/upload")
        page.get_by_label("Файл источника").set_input_files({"name": "too_big_plain.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 too_big_plain"})
        meta(page, "Слишком большой, без числа")
        page.get_by_role("button", name="Загрузить в ядро").click()
        expect(alert).to_contain_text("Слишком большой запрос")
        expect(alert).to_contain_text("Предел — 500 МБ на файл. Разделите файл на части или сожмите.")

        # 7. 507 — мало места
        page.goto(BASE + "/knowledge/upload")
        page.get_by_label("Файл источника").set_input_files({"name": "nospace.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 nospace"})
        meta(page, "Мало места")
        page.get_by_role("button", name="Загрузить в ядро").click()
        expect(alert).to_contain_text("На сервере мало места")
        expect(alert).to_contain_text("Загрузка новых файлов временно невозможна. Сообщите инженеру ядра.")
        shot(page, f"limit_507_{tag}")
        all_errors += errs
        page.context.close()
        print("ok", tag)

    browser.close()
assert not all_errors, all_errors
print("PASS knowledge_upload_limit")
