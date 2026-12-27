"""Лента обновлений: причины задержки автопубликации в карточке записи. Мок-API, preview админки.

npx vite build -c admin/vite.config.ts && npx vite preview -c admin/vite.config.ts --port 4240 --strictPort &
BASE=http://localhost:4240 python3 admin/e2e/updates_hold_screens.py [OUT_DIR]

Контракт (mrkriodev/zapusk, docs/contracts/platform_updates_deploylog.md): ревизия autopublish_hold
(агент «автопубликация»), diff {problems: [null, [коды]]}. Коды #358 и f4ab565 (domain, mixed_script, surname,
surnames_unset, check_failed) на prod может не быть — страница работает и со старыми, и с незнакомыми кодами.

1. Черновик с задержкой: плашка над карточкой, причины словами и кодом (повтор кода — один раз); незнакомый код —
   как есть; в истории «Задержано автопубликацией».
1а. После задержки запись правил человек или чужой агент — плашка «После задержки … запись правили», без «Текст не менялся».
2. Сервер без #358: только старые коды; diff без problems или другого вида — плашки нет, в истории «Причина не указана».
3. Опубликованная запись с прошлой задержкой — плашки нет, история на месте.
4. Ошибок страницы нет; тёмная тема и 390 без горизонтальной прокрутки.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from mock_api import ME, install_mocks  # noqa: E402
from ideas2_screens_helpers import ARGS  # noqa: E402
from mock_updates import ago, initial_state, install_updates, rec, rev  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4240").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/updates_hold_shots")
OUT.mkdir(parents=True, exist_ok=True)
STL = "/tmp/test_chamber.stl"
if not Path(STL).exists():
    Path(STL).write_bytes(b"solid t\nendsolid t\n")
AUTO = "автопубликация"
BODY = "## Что нового\n- Отчёт о прогоне открывается сразу после расчёта.\n"


def hold(i, at, problems):
    return rev(i, "autopublish_hold", at, {"problems": [None, problems]} if problems is not None else {}, actor=None, agent=AUTO)


def state():
    st = initial_state(ME)
    ups = st["updates"]
    new = rec("u-h1", "Отчёт о прогоне: открывается сразу", "Отчёт о прогоне открывается сразу после расчёта.", BODY,
              "improve", ["Лаборатория"], "users", "draft", "prod", "2026.12.26-1", None, author=None, agent="журнал выкаток",
              revisions=[hold("h12", ago(minutes=5), ["domain", "mixed_script", "surname", "no_media", "future_code", "domain"]),
                         hold("h11", ago(hours=1), ["surnames_unset"]),
                         rev("h10", "create", ago(hours=1, minutes=5), actor=None, agent="журнал выкаток")])
    old = rec("u-h2", "Сопло: подсказка по степени расширения", "Подсказка по степени расширения в карточке сопла.", BODY,
              "fix", ["Лаборатория"], "users", "draft", "prod", "2026.12.20-1", None, author=None, agent="журнал выкаток",
              revisions=[hold("h22", ago(minutes=9), ["flag", "person"]), rev("h20", "create", ago(hours=2), actor=None, agent="журнал выкаток")])
    odd = rec("u-h3", "Справочник: единицы давления", "Единицы давления в справочнике.", BODY,
              "fix", ["Справочник"], "internal", "draft", "prod", None, None, author=None, agent="журнал выкаток",
              revisions=[rev("h32", "autopublish_hold", ago(minutes=3), {"problems": "flag"}, actor=None, agent=AUTO),
                         hold("h31", ago(minutes=4), None)])
    pub = rec("u-h4", "Фабрика: статус заказа в списке", "Статус заказа виден прямо в списке.", BODY,
              "fix", ["Фабрика"], "users", "published", "prod", "2026.12.25-2", ago(hours=1), author=None, agent="журнал выкаток",
              revisions=[rev("h42", "publish", ago(hours=1), actor=None, agent=AUTO), hold("h41", ago(hours=2), ["domain"])])
    # после задержки запись правил человек: автопубликация её больше не проверяет
    edited = rec("u-h5", "Кредиты: история списаний", "История списаний кредитов в кабинете.", BODY,
                 "fix", ["Тарифы"], "users", "draft", "prod", "2026.12.24-1", None, author=None, agent="журнал выкаток",
                 revisions=[rev("h52", "edit", ago(minutes=2), {"summary": ["Старое", "История списаний кредитов в кабинете."]}),
                            hold("h51", ago(minutes=30), ["domain"]), rev("h50", "create", ago(hours=1), actor=None, agent="журнал выкаток")])
    for u in (new, old, odd, pub, edited):
        ups[u["id"]] = u
    return st


def admin_page(browser, width=1440, dark=False):
    opts = {"viewport": {"width": width, "height": 950 if width > 600 else 844}, "locale": "ru-RU", "timezone_id": "Europe/Moscow"}
    if width < 600:
        opts.update({"is_mobile": True, "has_touch": True, "device_scale_factor": 2})
    ctx = browser.new_context(**opts)
    ctx.add_init_script("sessionStorage.setItem('zapusk.admin.token','adm-token');sessionStorage.setItem('zapusk.admin.me',JSON.stringify(%s));" % json.dumps(ME, ensure_ascii=False))
    ctx.add_init_script("localStorage.setItem('zapusk.theme','%s')" % ("dark" if dark else "light"))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install_mocks(page, STL, me=ME)
    st = state()
    st["me"] = ME
    install_updates(page, st)
    return page, errors


def no_hscroll(page, label):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), f"горизонтальная прокрутка: {label}"


def shot(page, name, full=True):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print("saved", OUT / f"{name}.png")


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)

    # 1. Черновик с задержкой: последняя ревизия autopublish_hold
    page, errors = admin_page(browser)
    page.goto(BASE + "/updates/u-h1")
    note = page.get_by_test_id("update-hold")
    expect(note).to_be_visible(timeout=15000)
    expect(note).to_contain_text("Автопубликация оставила запись черновиком")
    expect(note).to_contain_text("Задержано")
    expect(note).to_contain_text("Если запись поправит человек")
    expect(note).not_to_have_attribute("data-edited", "true")
    expect(note.locator('[data-hold-reason="domain"]')).to_have_count(1)              # повтор кода — один раз
    for code, label in (("domain", "домен, кроме zapusk.io"), ("mixed_script", "смешанные алфавиты в слове"),
                        ("surname", "запрещённая фамилия"), ("no_media", "нет картинки")):
        expect(note.locator(f'[data-hold-reason="{code}"]')).to_contain_text(label)
    expect(note.locator('[data-hold-reason="future_code"]')).to_have_text("future_code")
    expect(note.locator('[data-hold-reason="surnames_unset"]')).to_have_count(0)   # прошлый набор — только в истории
    hist = page.locator('[data-revision="autopublish_hold"]')
    expect(hist).to_have_count(2)
    expect(hist.first).to_contain_text("Задержано автопубликацией")
    expect(hist.first).to_contain_text("агент автопубликация")
    expect(hist.nth(1)).to_contain_text("не задан список фамилий, проверка неполная")
    shot(page, "hold_card_light")
    assert not errors, errors

    # 2. Сервер без #358: старые коды; diff другого вида
    page.goto(BASE + "/updates/u-h2")
    expect(note).to_be_visible(timeout=15000)
    expect(note.locator("[data-hold-reason]")).to_have_count(2)
    expect(note).to_contain_text("имя флага или настройки")
    expect(note).to_contain_text("имя человека")
    page.goto(BASE + "/updates/u-h3")
    expect(page.get_by_text("История правок")).to_be_visible(timeout=15000)
    expect(note).to_have_count(0)
    expect(page.locator('[data-revision="autopublish_hold"]')).to_have_count(2)
    expect(page.locator('[data-revision="autopublish_hold"]').first).to_contain_text("Причина не указана")

    # 2а. После задержки запись правил человек — плашка говорит об этом
    page.goto(BASE + "/updates/u-h5")
    expect(note).to_be_visible(timeout=15000)
    expect(note).to_have_attribute("data-edited", "true")
    expect(note).to_contain_text("После задержки автопубликацией запись правили")
    expect(note).to_contain_text("проверьте и опубликуйте вручную")
    expect(note).not_to_contain_text("Текст не менялся")
    expect(note.locator('[data-hold-reason="domain"]')).to_be_visible()
    shot(page, "hold_card_edited_light", full=False)

    # 3. Опубликованная запись: плашки нет, прошлая задержка в истории
    page.goto(BASE + "/updates/u-h4")
    expect(page.get_by_text("История правок")).to_be_visible(timeout=15000)
    expect(note).to_have_count(0)
    expect(page.locator('[data-revision="autopublish_hold"]')).to_contain_text("домен, кроме zapusk.io")
    assert not errors, errors
    page.context.close()

    # 4. Тёмная тема и телефон
    page, errors = admin_page(browser, dark=True)
    page.goto(BASE + "/updates/u-h1")
    expect(page.get_by_test_id("update-hold")).to_be_visible(timeout=15000)
    shot(page, "hold_card_dark")
    assert not errors, errors
    page.context.close()

    page, errors = admin_page(browser, width=390)
    page.goto(BASE + "/updates/u-h1")
    expect(page.get_by_test_id("update-hold")).to_be_visible(timeout=15000)
    no_hscroll(page, "карточка 390")
    shot(page, "hold_card_390", full=False)
    assert not errors, errors
    page.context.close()

    browser.close()
print("OK")
