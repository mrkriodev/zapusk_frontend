"""Кредиты на сайте (zapusk docs/contracts/credits_ledger.md, разделы 5–5.4, 7): профиль «Кредиты» и 402 при запуске.

    BASE=http://localhost:4173 python3 -u e2e/site_credits.py [OUT_DIR]

Бэкенд кредитов ещё не влит — мок e2e/site_credits_mock.py по контракту. Сценарии:
  legacy   — /capabilities без credits_visible (старый сервер): раздела нет, /credits/* не запрашивается;
  hidden   — credits_visible = false (CREDITS_ESTIMATE_VISIBLE выкл.): раздела нет, запросов нет;
  profile  — credits_visible: «Доступно 46 000», «В резерве 15 000», по видам (бонус со сроком),
             «Пока не списываются», «Цены предварительные»; журнал по кнопке: записи live (теневых нет), запуск одной строкой «−3 000, из резерва 15 000»,
             «Показать ещё» → before_id = next_before_id; «Скачать CSV» → credits_ledger.csv; «Открыть диалог»;
  team     — участник «Бюро»: «Общий счёт команды «Бюро»»;
  enforced — features.credits_enforced: «Запустить» → 402 credits_insufficient → «Не хватает кредитов: для запуска нужно
             15 000, доступно 1 200…» без кнопки покупки; без ENFORCE тот же ответ — прежний общий текст;
  i18n     — en/zh без кириллицы в разделе; тёмная тема и 390 px без горизонтальной прокрутки.
Скриншоты: профиль ru 1440 светлая/тёмная, 390 тёмная, en, zh; 402 в чате.
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_confirm_card as cc  # noqa: E402
import site_lab_launch_estimate as le  # noqa: E402
from site_credits_mock import CreditsState, credits_features, entry, generation, handle_credits, insufficient  # noqa: E402

BASE = cc.BASE
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/credits")
OUT.mkdir(parents=True, exist_ok=True)


class Mock(le.Mock):
    """Мок C4 + /credits/*; launch_402 — ответ на «Запустить»"""

    def __init__(self, features=None, state=None, launch_402=False):
        super().__init__(features=features)
        self.credits = state or CreditsState()
        self.launch_402 = launch_402

    def handle(self, route):
        if handle_credits(self, route, self.credits):
            return None
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        if self.launch_402 and path == f"/conversations/{cc.CONV}/chat" and "expected_draft_revision" in (req.post_data or ""):
            return route.fulfill(status=402, content_type="application/json", body=json.dumps(insufficient(), ensure_ascii=False))
        return super().handle(route)


def credit_calls(mock):
    return [c for c in mock.credits.calls if c[1].startswith("/credits/")]


def open_profile(browser, mock, lang="ru", theme="light", width=1440):
    page, errors = open_ctx(browser, mock, lang, theme, width)
    page.goto(BASE + "/profile")
    expect(page.get_by_test_id("password-block")).to_be_visible(timeout=15000)
    return page, errors


def open_ctx(browser, mock, lang, theme, width):
    mobile = width < 600
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale={"ru": "ru-RU", "en": "en-US", "zh": "zh-CN"}[lang],
                              timezone_id="Europe/Moscow", device_scale_factor=2 if mobile else 1, accept_downloads=True)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(cc.USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    return page, errors


def no_hscroll(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "горизонтальная прокрутка"


def to_section(box):
    """Раздел — под плавающей шапкой: прокрутка с отступом"""
    box.evaluate("e => { e.scrollIntoView({block: 'start'}); const s = e.closest('.overflow-y-auto'); if (s) s.scrollTop -= 96; }")


def shot(page, name):
    page.mouse.move(1, 1)
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / name))


def run_ru(browser):
    # legacy и hidden: раздела нет, /credits/* не запрашивается
    for name, features in (("legacy", {"credits_estimate_visible": True}), ("hidden", credits_features(ledger=True, estimate_visible=False))):
        mock = Mock(features=features)
        page, errors = open_profile(browser, mock)
        page.wait_for_timeout(1200)
        expect(page.get_by_test_id("profile-credits")).to_have_count(0)
        assert not credit_calls(mock), (name, mock.credits.calls)
        assert not errors, errors
        page.context.close()
        print("OK", name)

    # balance.visible = false при флаге (рассинхрон) — раздела тоже нет
    state = CreditsState()
    state.estimate_visible = False
    mock = Mock(features=credits_features(), state=state)
    page, errors = open_profile(browser, mock)
    page.wait_for_timeout(1200)
    expect(page.get_by_test_id("profile-credits")).to_have_count(0)
    page.context.close()
    print("OK balance.visible = false")

    # profile: баланс, виды, журнал, CSV, пагинация (22 записи live > страницы 20)
    state = CreditsState()
    for i, job in enumerate(("job-4", "job-5", "job-6", "job-7")):
        state.entries[:0] = generation(100 + 10 * i, job, "c-chamber", 1.5 - 0.3 * i, 3000)
    # ещё два начисления сверху: первая страница (20) обрывается на возврате job-1 — его списание и резерв на второй (ревью #273)
    state.entries[:0] = [entry(201, "grant", 500, 0.2, "live", "bonus", note="пилот"), entry(200, "grant", 700, 0.3, "live", "bonus", note="акция")]
    state.lots[0]["held"] = 15000
    mock = Mock(features=credits_features(), state=state)
    page, errors = open_profile(browser, mock)
    box = page.get_by_test_id("profile-credits")
    expect(box).to_be_visible(timeout=10000)
    expect(box.get_by_role("heading", name="Кредиты")).to_be_visible()
    expect(box).to_contain_text("Личный счёт")
    expect(page.get_by_test_id("credits-available")).to_have_text(re.compile(r"^46\s000$"))
    expect(page.get_by_test_id("credits-held")).to_have_text(re.compile(r"^15\s000$"))
    expect(box).to_contain_text("Резерв ставится на время генерации")
    expect(page.get_by_test_id("credits-not-enforced")).to_have_text("Пока не списываются")
    expect(box).to_contain_text("Цены предварительные")
    expect(box.get_by_role("list", name="По видам")).to_contain_text("Бонус")
    assert [c[1] for c in credit_calls(mock)] == ["/credits/balance"], mock.credits.calls  # журнал — только по кнопке
    page.get_by_test_id("credits-ledger-toggle").click()
    ledger = page.get_by_test_id("credits-ledger")
    expect(ledger).to_be_visible()
    rows = ledger.locator(":scope > li")
    # запуск одной строкой: резерв, списание и возврат одного job_id → «−3 000, из резерва 15 000»
    run = ledger.locator("li[data-entry=run][data-state=charged]").first
    expect(run).to_contain_text("Генерация сборки")
    expect(run).to_contain_text("из резерва 15 000")
    expect(run.get_by_test_id("credits-run-amount")).to_have_text("−3 000")
    expect(ledger.locator("li[data-entry=charge], li[data-entry=reserve]")).to_have_count(0)  # пара резерв/возврат — только в записях запуска
    failed = ledger.locator("li[data-entry=run][data-state=released]")
    expect(failed).to_have_count(1)
    expect(failed).to_contain_text("задание упало — резерв возвращён")
    expect(failed.get_by_test_id("credits-run-amount")).to_have_text("0")
    run.get_by_role("button", name="Записи запуска").click()
    details = run.get_by_test_id("credits-run-details")
    expect(details.locator("li")).to_have_count(3)
    expect(details.locator("li[data-entry=reserve]")).to_contain_text("−15 000")
    expect(details.locator("li[data-entry=charge]")).to_contain_text("по факту 3 000")
    expect(details.locator("li[data-entry=release]")).to_contain_text("12 000")
    expect(details.locator("li[data-entry=release]")).not_to_contain_text("+")
    run.get_by_role("button", name="Скрыть записи").click()
    # обрыв страницы между charge и release: вывода «резерв возвращён» нет — «неполные данные, загрузите ещё»
    partial = ledger.locator("li[data-entry=run][data-state=partial]")
    expect(partial).to_have_count(1)
    expect(partial).to_contain_text("неполные данные — загрузите ещё")
    expect(partial).not_to_contain_text("резерв возвращён")
    expect(partial.get_by_test_id("credits-run-amount")).to_have_text("—")
    first = rows.count()
    live = [e for e in mock.credits.entries if e["mode"] == "live"]
    live_total = len({e["job_id"] for e in live if e["job_id"]}) + len([e for e in live if not e["job_id"]])  # строк: запуски + одиночные
    to_section(box)
    shot(page, "credits-profile-ru-1440-light.png")
    assert first == 9, first  # 20 записей первой страницы = 2 начисления + 7 запусков (последний — неполный)
    page.get_by_test_id("credits-more").click()
    expect(rows).not_to_have_count(first)
    assert any(c[2].get("before_id") for c in credit_calls(mock)), mock.credits.calls
    expect(page.get_by_test_id("credits-more")).to_have_count(0)
    expect(rows).to_have_count(live_total)
    expect(partial).to_have_count(0)  # после «Показать ещё» запуск job-1 склеился: списано 3 000
    expect(ledger.locator("li[data-entry=run][data-state=charged]")).to_have_count(6)  # теневых записей пользователь не видит
    with page.expect_download() as d:
        page.get_by_test_id("credits-csv").click()
    assert d.value.suggested_filename == "credits_ledger.csv", d.value.suggested_filename
    assert any(c[2].get("format") == "csv" for c in credit_calls(mock)), mock.credits.calls
    # «Открыть диалог» — в Лабораторию
    ledger.get_by_role("button", name="Открыть диалог").first.click()
    page.wait_for_url(re.compile(r"/lab"), timeout=10000)
    assert not errors, errors
    page.context.close()
    print("OK profile: баланс, журнал live, пагинация, CSV")

    # team: участник «Бюро» — общий счёт
    state = CreditsState()
    state.account = {"kind": "team", "team_id": "team-1"}
    mock = Mock(features=credits_features(), state=state)
    page, errors = open_profile(browser, mock)
    expect(page.get_by_test_id("profile-credits")).to_contain_text("Общий счёт команды «Бюро»")
    page.context.close()
    print("OK team")

    # enforced: 402 credits_insufficient → «Не хватает кредитов», без кнопки покупки
    for enforced in (True, False):
        mock = Mock(features={**credits_features(enforced=enforced), "credits_estimate_visible": True}, launch_402=True)
        page, errors = open_ctx(browser, mock, "ru", "light", 1440)
        page.goto(BASE + "/lab?conversation=" + cc.CONV)
        expect(cc.cc(page)).to_be_visible(timeout=15000)
        cc.cc(page).get_by_role("button", name="Запустить").click()
        if enforced:
            alert = page.get_by_text(re.compile("Не хватает кредитов: для запуска нужно 15.000, доступно 1.200"))
            expect(alert.first).to_be_visible(timeout=10000)
            expect(alert.first).to_contain_text("лимит тарифа не израсходован")
            assert not page.get_by_role("link", name=re.compile("Купить|Пополнить")).count()
            shot(page, "credits-402-ru-1440-light.png")
        else:
            page.wait_for_timeout(1500)
            expect(page.get_by_text("Не хватает кредитов: для запуска")).to_have_count(0)
        assert not errors, errors
        page.context.close()
        print("OK 402, enforced =", enforced)


TEXT = {"en": ("Credits", "Available", "Reserved", "Not charged yet", "Credit history"),
        "zh": ("积分", "可用", "已预留", "暂不扣除", "积分记录")}


def run_theme(browser, lang, theme, width):
    mock = Mock(features=credits_features())
    page, errors = open_profile(browser, mock, lang=lang, theme=theme, width=width)
    box = page.get_by_test_id("profile-credits")
    expect(box).to_be_visible(timeout=10000)
    page.get_by_test_id("credits-ledger-toggle").click()
    expect(page.get_by_test_id("credits-ledger")).to_be_visible()
    for text in TEXT.get(lang, ()):
        expect(box).to_contain_text(text)
    ledger = page.get_by_test_id("credits-ledger")
    ledger.locator("li[data-entry=run][data-state=charged]").first.locator("button[aria-expanded]").click()
    expect(ledger.get_by_test_id("credits-run-details")).to_be_visible()
    if lang != "ru":
        # заметки (note) — данные сервера, их не переводим
        text = box.inner_text()
        for e in mock.credits.entries:
            if e.get("note"):
                text = text.replace(e["note"], "")
        assert not re.search("[А-Яа-яЁё]", text), text
    no_hscroll(page)
    to_section(box)
    # прокрученный профиль: у шапки подложка, кнопки и название не лежат на тексте раздела
    expect(page.locator("header[data-scrolled]")).to_have_count(1)
    shot(page, f"credits-profile-{lang}-{width}-{theme}.png")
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
        run_theme(browser, "zh", "dark", 390)
        browser.close()
    print("OK site_credits")
