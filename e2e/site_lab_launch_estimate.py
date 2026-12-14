"""C4 Лаборатории (zapusk #226, docs/contracts/lab_launch_estimate.md): оценка перед «Подтвердить и запустить».

    BASE=http://localhost:4173 python3 -u e2e/site_lab_launch_estimate.py [OUT_DIR]

Бэкенда на test ещё нет — мок по контракту (GET …/launch/estimate, GET …/dna/draft, features.credits_estimate_visible).
Карточка «Как я понял» и панель «Спецификация» — мок site_confirm_card.py (T80). Сценарии:
  legacy   — /capabilities без поля credits_estimate_visible (сервер до C4): оценку не запрашиваем, интерфейс прежний;
  hidden   — флаг выкл. (по умолчанию): кредитов нет; «Сейчас: 1 генерация из лимита тарифа (останется 16 из 20)»,
             «Срок: ~1,5 мин, до 4 мин; перед вами 1 задача», МКЭ уровня 2; ?draft_revision = ревизия черновика,
             после правки в чате — новый запрос с новой ревизией; ДНК черновика: сумма и скачивание dna_draft_r{N}.json;
  credits  — флаг вкл.: «Оценка: 3 000–15 000 кредитов (будет зарезервировано до 15 000) · Пока не списываются»;
  limit    — quota.allowed = false (generation_limit_reached): текст словарём по reason и ссылка на тариф, «Запустить» и
             «Подтвердить и запустить» неактивны (кредиты кнопку не блокируют никогда);
  grey     — ready = false: оценка серая; мало замеров (basis = default) — «ориентир»;
  notowner — 404 (участник проекта, аудитор): оценки нет, ошибок нет;
  i18n     — en/zh без кириллицы в оценке; тёмная тема и 390 px без горизонтальной прокрутки.
Скриншоты: 1440 светлая/тёмная, 390 тёмная; en и zh.
"""
import copy
import json
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_confirm_card as cc  # noqa: E402

BASE = cc.BASE
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/lab_launch_estimate")
OUT.mkdir(parents=True, exist_ok=True)
CONV = cc.CONV
SHA = "5d41402abc4b2a76b9719d911017c592aa7d4e3f1b2c3d4e5f60718293a4b5c6"


def estimate(revision, ready=True, allowed=True, basis="measured_7d", visible=False):
    return {
        "schema": "zapusk.launch_estimate/1", "draft_revision": revision, "dna_checksum": SHA, "ready": ready,
        "blockers": [] if allowed else [{"code": "quota", "severity": "block", "reason": "generation_limit_reached",
                                         "text": "Генерации на тарифе закончились"}],
        "operation": {"key": "generation.assembly", "label": "Генерация узла группы ЖРД"},
        "credits": {"min": 3000, "max": 15000, "reserve": 15000, "unit": "credit",
                    "price_list": {"version": "tz-9.2.2-draft", "status": "draft"},
                    "billing_enabled": False, "charged": False, "reserved": 0, "visible": visible,
                    "note": "Ориентир ТЗ 9.2.2. Кредиты пока не списываются."},
        "quota": {"enforced": True, "allowed": allowed, "source": "plan" if allowed else None, "used": 3 if allowed else 20, "limit": 20,
                  "after": 4 if allowed else 20, "period_end": "2027-01-01T00:00:00Z", "welcome_left": 0, "extra_left": 0,
                  "reason": None if allowed else "generation_limit_reached",
                  "message": None if allowed else "Генерации на тарифе FREE закончились. Перейдите на тариф PRO."},
        "duration": {"p50_s": 95, "p95_s": 240, "basis": basis, "samples": 41 if basis != "default" else 2,
                     "queue": {"ahead": 1, "wait_s": 95},
                     "level2": {"enabled": True, "p50_s": 180, "p95_s": 420, "basis": "measured_7d", "samples": 9}},
        "computed_at": "2026-12-15T09:00:00Z",
    }


class Mock(cc.CardMock):
    def __init__(self, features=None, **est):
        super().__init__()
        self.features = features
        self.est = est
        self.calls = []
        self.status = 200

    def handle(self, route):
        req = route.request
        url = urlparse(req.url)
        path = re.sub(r"^/api", "", url.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        if path == "/capabilities":
            return self.ok(route, {**cc.CAPS, **({"features": self.features} if self.features is not None else {})})
        if path == f"/conversations/{CONV}/launch/estimate":
            self.calls.append(("estimate", q))
            if self.status != 200:
                return self.err(route, self.status, "conversation_not_found", "Диалог не найден")
            rev = int(q.get("draft_revision", self.state["revision"]))
            if rev != self.state["revision"]:
                return self.err(route, 409, "stale", "draft_revision is stale")
            visible = bool((self.features or {}).get("credits_estimate_visible"))
            return self.ok(route, estimate(rev, visible=visible, **self.est))
        if path == f"/conversations/{CONV}/dna/draft":
            self.calls.append(("dna", q))
            body = {"schema": "zapusk.dna/1", "checksum": {"algorithm": "sha256", "value": SHA},
                    "spec": {"draft_revision": self.state["revision"], "provenance": "draft"}}
            headers = {"Content-Type": "application/json", "ETag": f'"{SHA}-r{self.state["revision"]}"'}
            if q.get("download"):
                headers["Content-Disposition"] = f'attachment; filename="dna_draft_r{self.state["revision"]}.json"'
            return route.fulfill(status=200, body=json.dumps(body), headers=headers)
        return super().handle(route)


def open_page(browser, mock, lang="ru", theme="light", width=1440):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale={"ru": "ru-RU", "en": "en-US", "zh": "zh-CN"}[lang], timezone_id="Europe/Moscow",
                              device_scale_factor=2 if mobile else 1, accept_downloads=True)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(cc.USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=" + CONV)
    expect(cc.cc(page)).to_be_visible(timeout=15000)
    return page, errors


def card_est(page):
    return cc.cc(page).locator("[data-launch-estimate]")


def spec(page):
    return page.locator("aside").filter(has=page.locator("footer")).last


def open_spec(page, width):
    if width < 600:
        page.get_by_role("tab", name=re.compile("Спецификация|Specification|规格")).click()
    return spec(page)


def no_hscroll(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "горизонтальная прокрутка"


def ok_unmatched(mock):
    return [u for u in mock.unmatched if not u[1].startswith(("/ideas", "/listings", "/notifications", "/knowledge", "/trial"))]


def run_ru(browser):
    # legacy: сервер до C4 — запросов нет, блока нет
    mock = Mock(features=None)
    page, errors = open_page(browser, mock)
    page.wait_for_timeout(1200)
    expect(page.locator("[data-launch-estimate]")).to_have_count(0)
    expect(page.locator("[data-draft-dna]")).to_have_count(0)
    assert not mock.calls, mock.calls
    assert not errors and not ok_unmatched(mock), (errors, mock.unmatched)
    page.context.close()
    print("OK legacy")

    # hidden: флаг выкл. — кредитов нет; расход генерации, срок, очередь, МКЭ уровня 2
    mock = Mock(features={"credits_estimate_visible": False})
    page, errors = open_page(browser, mock)
    box = card_est(page)
    expect(box).to_be_visible(timeout=10000)
    expect(box).to_have_attribute("data-revision", "3")
    assert ("estimate", {"draft_revision": "3"}) in mock.calls, mock.calls
    expect(box.locator("[data-launch-credits]")).to_have_count(0)
    expect(box.locator("[data-launch-quota='plan']")).to_have_text("Сейчас: 1 генерация из лимита тарифа (останется 16 из 20)")
    expect(box.locator("[data-launch-duration]")).to_contain_text("Срок: ~1,5 мин, до 4 мин; перед вами 1 задача")
    expect(box.locator("[data-launch-level2]")).to_have_text("Затем расчёт МКЭ уровня 2: ~3 мин, до 7 мин")
    expect(box).to_have_attribute("data-ready", "true")
    side = spec(page)
    expect(side.locator("[data-launch-estimate]")).to_be_visible()
    expect(side.locator("[data-draft-dna]")).to_contain_text("ДНК черновика 5d41402a")
    with page.expect_download() as d:
        side.locator("[data-draft-dna]").get_by_role("button", name="Скачать ДНК (JSON)").click()
    assert d.value.suggested_filename == "dna_draft_r3.json", d.value.suggested_filename
    cc.cc(page).evaluate("e => e.scrollIntoView({block: 'start'})")
    page.mouse.move(1, 1)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / "c4-hidden-ru-1440-light.png"))
    # правка в чате — новая ревизия, новый запрос оценки
    cc.send(page, "тяга 0,5 МН, давление 6 МПа")
    expect(card_est(page)).to_have_attribute("data-revision", "6", timeout=10000)
    assert ("estimate", {"draft_revision": "6"}) in mock.calls, mock.calls
    assert not errors and not ok_unmatched(mock), (errors, mock.unmatched)
    page.context.close()
    print("OK hidden: без кредитов, ревизия 3 → 6, ДНК черновика")

    # credits: флаг вкл.
    mock = Mock(features={"credits_estimate_visible": True})
    page, errors = open_page(browser, mock)
    credits = card_est(page).locator("[data-launch-credits]")
    expect(credits).to_contain_text("Оценка: 3 000–15 000 кредитов (будет зарезервировано до 15 000) · Пока не списываются")
    expect(credits).to_contain_text("Цены предварительные")
    assert "ТЗ" not in credits.inner_text(), credits.inner_text()  # ссылка на ТЗ пользователю не нужна
    expect(spec(page).locator("[data-launch-credits]")).to_be_visible()
    expect(cc.cc(page).get_by_role("button", name="Запустить")).to_be_enabled()
    cc.cc(page).evaluate("e => e.scrollIntoView({block: 'start'})")
    page.mouse.move(1, 1)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / "c4-credits-ru-1440-light.png"))
    page.context.close()
    print("OK credits")

    # limit: лимит тарифа исчерпан — кнопки неактивны, текст сервера и ссылка на тариф
    mock = Mock(features={"credits_estimate_visible": True}, allowed=False)
    page, errors = open_page(browser, mock)
    alert = card_est(page).locator("[data-launch-quota-blocked='generation_limit_reached']")
    # текст — словарём по коду reason, а не quota.message сервера (ревью #271)
    expect(alert).to_contain_text("Генерации на текущем тарифе закончились. Расширьте тариф, чтобы запустить генерацию.")
    assert "FREE" not in alert.inner_text(), alert.inner_text()
    expect(alert.get_by_role("link", name="Тарифный план")).to_have_attribute("href", "/account/plan")
    expect(cc.cc(page).get_by_role("button", name="Запустить")).to_be_disabled()
    expect(spec(page).get_by_role("button", name="Подтвердить и запустить")).to_be_disabled()
    expect(card_est(page).locator("[data-launch-credits]")).to_be_visible()  # кредиты видны, но кнопку блокирует лимит
    cc.cc(page).evaluate("e => e.scrollIntoView({block: 'start'})")
    page.mouse.move(1, 1)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / "c4-limit-ru-1440-light.png"))
    assert not errors, errors
    page.context.close()
    print("OK limit")

    # grey: ready = false и мало замеров
    mock = Mock(features={"credits_estimate_visible": False}, ready=False, basis="default")
    page, errors = open_page(browser, mock)
    expect(card_est(page)).to_have_attribute("data-ready", "false")
    expect(card_est(page).locator("[data-launch-duration='default']")).to_contain_text("· ориентир")
    page.context.close()
    print("OK grey")

    # notowner: 404 — оценки нет
    mock = Mock(features={"credits_estimate_visible": True})
    mock.status = 404
    page, errors = open_page(browser, mock)
    page.wait_for_timeout(1500)
    assert mock.calls, "запрос оценки ушёл"
    expect(page.locator("[data-launch-estimate]")).to_have_count(0)
    expect(cc.cc(page).get_by_role("button", name="Запустить")).to_be_enabled()
    assert not errors, errors
    page.context.close()
    print("OK notowner")


PRICES = {"en": "Preliminary prices", "zh": "价格为初步参考"}
TEXT = {
    "en": ("Now: 1 generation from your plan limit (16 of 20 left)", "Time: ~1.5 min, up to 4 min; 1 job ahead of you",
           "Estimate: 3,000–15,000 credits (up to 15,000 will be reserved) · Not charged yet"),
    "zh": ("本次：从套餐限额中使用 1 次生成 （剩余 16/20）", "用时：约 1.5 分钟，最长 4 分钟; 前面有 1 个任务",
           "估算：3,000–15,000 积分（将预留最多 15,000） · 暂不扣除"),
}


def run_theme(browser, lang, theme, width):
    mock = Mock(features={"credits_estimate_visible": True})
    page, errors = open_page(browser, mock, lang=lang, theme=theme, width=width)
    box = card_est(page)
    expect(box).to_be_visible(timeout=10000)
    if lang in TEXT:
        quota, duration, credits = TEXT[lang]
        expect(box.locator("[data-launch-quota]")).to_have_text(quota)
        expect(box.locator("[data-launch-duration]")).to_contain_text(duration)
        expect(box.locator("[data-launch-credits]")).to_contain_text(credits)
        expect(box.locator("[data-launch-credits]")).to_contain_text(PRICES[lang])
        assert not re.search("[А-Яа-яЁё]", box.inner_text()), box.inner_text()
    no_hscroll(page)
    b, c = box.bounding_box(), cc.cc(page).bounding_box()
    assert b["x"] >= c["x"] - 0.5 and b["x"] + b["width"] <= c["x"] + c["width"] + 0.5, (b, c)
    cc.cc(page).evaluate("(e, m) => e.scrollIntoView({block: m ? 'end' : 'start'})", width < 600)
    page.mouse.move(1, 1)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"c4-card-{lang}-{width}-{theme}.png"))
    side = open_spec(page, width)
    footer = side.locator("footer")
    expect(footer.locator("[data-launch-estimate]")).to_be_visible()
    expect(footer.locator("[data-draft-dna]")).to_be_visible()
    if lang != "ru":
        assert not re.search("[А-Яа-яЁё]", footer.inner_text()), footer.inner_text()
    no_hscroll(page)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"c4-spec-{lang}-{width}-{theme}.png"))
    assert not errors, errors
    page.context.close()
    print("OK", lang, theme, width)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(args=cc.ARGS)
        run_ru(browser)
        run_theme(browser, "ru", "dark", 1440)
        run_theme(browser, "ru", "dark", 390)
        run_theme(browser, "en", "light", 1440)
        run_theme(browser, "zh", "light", 1440)
        run_theme(browser, "en", "dark", 390)
        browser.close()
    print("OK site_lab_launch_estimate")
