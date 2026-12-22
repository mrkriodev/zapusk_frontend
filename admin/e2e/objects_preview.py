"""Превью объектов в списке «Объекты» админки, мок-API.

npm run build:admin && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/objects_preview.py [OUT_DIR]

Контракт (modelplace_backend): у элемента GET /v1/admin/conversations поле
preview {status: ready|pending|none|failed, version, url}; url = /v1/admin/conversations/{id}/thumbnail?v=N&k=hex.
Ручка: 200 image/png 192×192; 202 thumbnail_pending + Retry-After; 404 thumbnail_none; 422 thumbnail_failed;
503 thumbnail_unavailable + Retry-After (не запоминается).

Проверяется:
- старый сервер без поля preview — ни места под превью, ни запросов миниатюр;
- картинка грузится через api-клиент с Bearer, только для видимых строк, не больше 4 запросов сразу;
- 202 → мягкий повтор по Retry-After, не больше 5 запросов; pending → потом картинка;
- none/failed из списка — заглушка без запроса; 404 thumbnail_none / 422 / 500 от ручки — заглушка с подсказкой;
- смена страницы отменяет незавершённые запросы и освобождает blob;
- высота строки не меняется от загрузки к готовой картинке; превью 48×48, aria-hidden, tabIndex −1;
- клик по превью открывает карточку объекта;
- 503 thumbnail_unavailable — заглушка без повтора;
- нет pageerror. Снимки: 1440 и 390, светлая и тёмная.
"""
import io
import json
import math
import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import CONVS, ME, install_mocks, ok
from ideas2_screens_helpers import ARGS, no_clip

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/objects_preview")
OUT.mkdir(parents=True, exist_ok=True)


def png(seed):
    """Миниатюра 192×192, прозрачный фон, серо-голубая «деталь» в изометрии — как у сервера."""
    im = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy, r = 96, 100, 46 + (seed % 3) * 8
    h = 30 + (seed % 4) * 12
    top = [(cx + r * math.cos(a), cy - h + r * 0.5 * math.sin(a)) for a in [i * math.pi / 3 for i in range(6)]]
    bot = [(x, y + 2 * h) for x, y in top]
    d.polygon(top[0:4] + bot[3::-1], fill=(110, 128, 150, 255))
    d.polygon(top, fill=(168, 186, 206, 255), outline=(90, 108, 130, 255))
    d.ellipse((cx - r * 0.35, cy - h - r * 0.18, cx + r * 0.35, cy - h + r * 0.18), fill=(70, 86, 106, 255))
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


TITLES = ["Камера сгорания ЖРД 2 кН", "Сопло Лаваля для стенда", "Кронштейн крепления насоса", "Форсуночная головка", "Теплообменник SLM",
          "Корпус турбонасоса", "Фланец Ду50", "Решётка охлаждения", "Крыльчатка насоса окислителя", "Втулка подшипника"]
# Сценарии строк: ready, pending→ready, pending навсегда, none, failed (из списка), 404 none, 422, 500 от ручки
KINDS = ["ready", "ready", "pending2", "ready", "none", "ready", "failed", "ready", "pending_forever", "ready",
         "h404", "ready", "h422", "ready", "h500", "h503"]


def items():
    out = []
    base = CONVS[0]
    for i in range(40):
        kind = KINDS[i % len(KINDS)] if i < 32 else "ready"
        cid = CONVS[i]["id"] if i < len(CONVS) else f"c-{i:04d}aa{i:02x}-obj{i}"
        st = {"pending2": "pending", "pending_forever": "pending", "h404": "pending", "h422": "pending", "h500": "ready", "h503": "ready"}.get(kind, kind)
        url = None if st in ("none", "failed") else f"/v1/admin/conversations/{cid}/thumbnail?v={i % 5 + 1}&k={i:08x}"
        it = {**base, "id": cid, "title": CONVS[i]["title"] if i < len(CONVS) else f"{TITLES[i % len(TITLES)]}, вариант {i}",
              "version_count": 0 if st == "none" else i % 5 + 1,
              "preview": {"status": st, "version": None if st == "none" else i % 5 + 1, "url": url}}
        it["_kind"] = kind
        out.append(it)
    return out


ITEMS = items()
KIND_BY_ID = {it["id"]: it["_kind"] for it in ITEMS}

# Счётчики в браузере: одновременные запросы миниатюр, отмены, blob
PROBE = """
(() => {
  const P = window.__thumb = {inflight: 0, max: 0, started: 0, aborted: 0, created: 0, revoked: 0, delay: 250, auth: []};
  const orig = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (!/\\/thumbnail\\?/.test(url)) return orig(input, init);
    P.inflight++; P.started++; P.max = Math.max(P.max, P.inflight);
    try {
      const h = new Headers(init && init.headers); P.auth.push(h.get('Authorization'));
      const res = await orig(input, init);
      await new Promise((ok, no) => {
        const t = setTimeout(ok, P.delay);
        const s = init && init.signal;
        if (s) s.addEventListener('abort', () => { clearTimeout(t); P.aborted++; no(new DOMException('aborted', 'AbortError')); }, {once: true});
      });
      return res;
    } finally { P.inflight--; }
  };
  const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (b) => { P.created++; return c(b); };
  URL.revokeObjectURL = (u) => { P.revoked++; return r(u); };
})();
"""


def admin_page(browser, width, theme="light", with_preview=True):
    mobile = width < 600
    opts = {"viewport": {"width": width, "height": 844 if mobile else 900}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if mobile:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));"
                        % json.dumps(ME, ensure_ascii=False))
    ctx.add_init_script(f"localStorage.setItem('zapusk.theme','{theme}')")
    ctx.add_init_script(PROBE)
    page = ctx.new_page()
    errors, hits = [], {}
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, "/tmp/test_chamber.stl", me=ME)

    def conv_list(route):
        q = parse_qs(urlparse(route.request.url).query)
        rows = [{k: v for k, v in it.items() if k != "_kind"} for it in ITEMS]
        if q.get("q"):
            s = q["q"][0].lower()
            rows = [r for r in rows if s in (r["title"] or "").lower()]
        lim, off = int(q.get("limit", ["50"])[0]), int(q.get("offset", ["0"])[0])
        ok(route, {"total": len(rows), "items": rows[off: off + lim]})

    def thumb(route):
        cid = re.search(r"/conversations/([^/]+)/thumbnail", route.request.url).group(1)
        n = hits[cid] = hits.get(cid, 0) + 1
        kind = KIND_BY_ID.get(cid, "ready")
        pending = lambda: route.fulfill(status=202, content_type="application/json", headers={"Retry-After": "1"},  # noqa: E731
                                        body=json.dumps({"detail": {"code": "thumbnail_pending", "message": "Миниатюра строится"}}, ensure_ascii=False))
        if kind == "pending_forever" or (kind == "pending2" and n <= 2):
            return pending()
        if kind == "h404":
            return route.fulfill(status=404, content_type="application/json", body=json.dumps({"detail": {"code": "thumbnail_none", "message": "Нет модели"}}))
        if kind == "h422":
            return route.fulfill(status=422, content_type="application/json", body=json.dumps({"detail": {"code": "thumbnail_failed", "message": "Сборка не удалась"}}))
        if kind == "h503":
            return route.fulfill(status=503, content_type="application/json", headers={"Retry-After": "30"},
                                 body=json.dumps({"detail": {"code": "thumbnail_unavailable", "message": "Мало памяти"}}))
        if kind == "h500":
            return route.fulfill(status=500, content_type="text/plain", body="boom")
        route.fulfill(status=200, body=png(sum(map(ord, cid))), headers={"Content-Type": "image/png", "Cache-Control": "private, max-age=86400"})

    if with_preview:
        page.route(re.compile(r".*/admin/conversations(\?.*)?$"), conv_list)
    page.route(re.compile(r".*/admin/conversations/[^/]+/thumbnail\?.*"), thumb)
    return page, errors, hits


def probe(page):
    return page.evaluate("() => ({...window.__thumb, auth: [...new Set(window.__thumb.auth)]})")


def shot(page, name):
    page.mouse.move(2, 2)
    page.wait_for_timeout(300)
    no_clip(page)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=False)
    print("saved", name)


def table_fits(page, label):
    """Таблица на 1440 помещается в карточку без горизонтальной прокрутки."""
    w = page.evaluate("""() => { const t = document.querySelector('table'), b = t.parentElement;
      return {scroll: b.scrollWidth, client: b.clientWidth, cols: [...t.querySelectorAll('thead th')].map(th => Math.round(th.getBoundingClientRect().width))}; }""")
    print("table", label, w)
    assert w["scroll"] <= w["client"], f"{label}: таблица шире карточки {w}"


def thumb_of(page, i):
    return page.locator("tbody tr").nth(i).get_by_test_id("obj-thumb")


all_errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Старый сервер: поля preview нет — список как раньше
    page, errs, hits = admin_page(browser, 1440, with_preview=False)
    page.goto(BASE + "/objects")
    expect(page.locator("tbody tr").first).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("obj-thumb")).to_have_count(0)
    old_h = page.locator("tbody tr").first.bounding_box()["height"]
    table_fits(page, "old")
    page.wait_for_timeout(800)
    assert probe(page)["started"] == 0 and not hits, (probe(page), hits)
    all_errors += errs
    page.context.close()
    print("old server ok")

    # 2. Основной сценарий, компьютер, светлая тема
    page, errs, hits = admin_page(browser, 1440)
    page.goto(BASE + "/objects")
    expect(page.get_by_test_id("obj-thumb")).to_have_count(25, timeout=15000)
    row0 = page.locator("tbody tr").first
    h_loading = row0.bounding_box()["height"]
    box = thumb_of(page, 0).bounding_box()
    assert round(box["width"]) == 48 and round(box["height"]) == 48, box
    assert thumb_of(page, 0).get_attribute("aria-hidden") == "true" and thumb_of(page, 0).get_attribute("tabindex") == "-1"
    expect(thumb_of(page, 0)).to_have_attribute("data-state", "ready", timeout=10000)
    assert abs(row0.bounding_box()["height"] - h_loading) < 0.5, (h_loading, row0.bounding_box())
    assert row0.bounding_box()["height"] <= old_h + 4, (old_h, row0.bounding_box())
    expect(thumb_of(page, 0).locator("img")).to_have_attribute("alt", "")
    table_fits(page, "preview")
    # статусы из списка без запроса
    expect(thumb_of(page, 4)).to_have_attribute("data-state", "none")
    expect(thumb_of(page, 6)).to_have_attribute("data-state", "failed")
    expect(thumb_of(page, 6)).to_have_attribute("title", "Превью недоступно")
    expect(thumb_of(page, 4)).to_have_attribute("title", "У объекта пока нет модели")
    assert ITEMS[4]["id"] not in hits and ITEMS[6]["id"] not in hits, hits
    # ленивая загрузка: нижние строки ещё не запрошены
    page.wait_for_timeout(1500)
    seen_before = set(hits)
    assert ITEMS[24]["id"] not in seen_before, sorted(seen_before)
    shot(page, "objects_preview_1440_light")
    page.mouse.wheel(0, 4000)
    expect(thumb_of(page, 23)).to_have_attribute("data-state", "ready", timeout=15000)
    # 202 → повтор → картинка; вечный 202 — не больше 5 запросов
    expect(thumb_of(page, 2)).to_have_attribute("data-state", "ready", timeout=15000)
    assert hits[ITEMS[2]["id"]] == 3, hits
    expect(thumb_of(page, 8)).to_have_attribute("data-state", "pending", timeout=5000)
    page.wait_for_timeout(5500)
    assert hits[ITEMS[8]["id"]] == 5, hits
    expect(thumb_of(page, 8)).to_have_attribute("title", "Превью готовится — обновите страницу позже")
    # ошибки ручки
    expect(thumb_of(page, 10)).to_have_attribute("data-state", "none")
    expect(thumb_of(page, 12)).to_have_attribute("data-state", "failed")
    expect(thumb_of(page, 14)).to_have_attribute("data-state", "failed")
    expect(thumb_of(page, 15)).to_have_attribute("data-state", "unavailable")
    expect(thumb_of(page, 15)).to_have_attribute("title", "Превью временно недоступно — откройте список позже")
    page.wait_for_timeout(1500)
    assert hits[ITEMS[15]["id"]] == 1, hits  # 503 — без повтора до следующего открытия
    pr = probe(page)
    assert pr["max"] <= 4, pr
    assert pr["auth"] == ["Bearer adm-token"], pr
    print("probe", {k: pr[k] for k in ("max", "started", "created", "revoked")})
    page.mouse.wheel(0, -4000)
    page.wait_for_timeout(300)
    shot(page, "objects_preview_states_1440_light")

    # 3. Смена страницы: незавершённые запросы отменяются, blob освобождается
    page.evaluate("window.__thumb.delay = 4000")
    created_before = probe(page)["created"]
    page.get_by_role("button", name="Следующая страница").click()
    expect(page).to_have_url(re.compile(r"offset=25"))
    page.wait_for_timeout(700)
    page.get_by_role("button", name="Предыдущая страница").click()
    page.wait_for_timeout(500)
    pr = probe(page)
    assert pr["aborted"] >= 1, pr
    assert pr["revoked"] >= created_before, pr
    page.evaluate("window.__thumb.delay = 250")
    # после пагинации внизу верхние строки вне экрана — они ещё не запрошены (ленивая загрузка)
    expect(thumb_of(page, 0)).to_have_attribute("data-state", "loading")
    page.mouse.wheel(0, -4000)
    expect(thumb_of(page, 0)).to_have_attribute("data-state", "ready", timeout=15000)

    # 4. Клик по превью — карточка объекта
    thumb_of(page, 0).click()
    expect(page).to_have_url(re.compile(r"/objects/" + re.escape(ITEMS[0]["id"]) + "$"))
    all_errors += errs
    page.context.close()
    print("desktop ok")

    # 5. Тёмная тема и телефон
    for width, theme in ((1440, "dark"), (390, "light"), (390, "dark")):
        page, errs, hits = admin_page(browser, width, theme)
        page.goto(BASE + "/objects")
        expect(thumb_of(page, 0)).to_have_attribute("data-state", "ready", timeout=15000)
        expect(thumb_of(page, 2)).to_have_attribute("data-state", "ready", timeout=15000)
        page.wait_for_timeout(600)
        assert probe(page)["max"] <= 4
        sw = page.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
        assert sw[0] <= sw[1], sw
        shot(page, f"objects_preview_{width}_{theme}")
        all_errors += errs
        page.context.close()
        print("ok", width, theme)

    browser.close()
assert not all_errors, all_errors
print("PASS objects_preview")
