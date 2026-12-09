"""Основные и свёрнутые карточки «Как я понял» (T194, zapusk #176: card main | folded у значения, cards у документа).

    VITE_USER_FILES_ENABLED=1 npx vite build --outDir dist-user-files && npx vite preview --outDir dist-user-files --port 4174 &
    SITE_E2E_URL_USER_FILES=http://localhost:4174 BASE=http://localhost:4174 python3 e2e/site_doc_cards.py [OUT_DIR]

Сценарии:
  чат (1440 светлая: ru, en, zh; 390 тёмная: ru, en)
    K01.pdf — 3 основных, 3 свёрнутых: видны только основные, строка «Ещё 3 значения — проверьте» (en/zh — на языке сайта);
              по нажатию — свёрнутые с пояснением, не отмечены, «Применить» их не включает; «Скрыть значения для проверки»;
    K02.pdf — тот же документ без card и cards (старый сервер): все значения сразу, строки нет;
    K03.pdf — один свёрнутый: «Ещё 1 значение — проверьте».
  «Мои файлы» (1440 светлая, 390 тёмная, ru)
    записка: Км (0,62) и «Расход охладителя» (0,45) — folded → «Ещё 2 значения — проверьте», «Ждут ручного подтверждения» нет;
    Км уже подтверждён на сервере → он среди основных и отмечен, строка «Ещё 1 значение — проверьте».

DOC_CARDS_BEFORE=1 — только снимки экрана (для сравнения «до»), без проверок.
"""
import copy
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/doc_cards")
import site_chat_attach as attach  # noqa: E402
import site_user_files as files  # noqa: E402

BEFORE = os.environ.get("DOC_CARDS_BEFORE") == "1"
FOLDED = {
    3: {"ru": "Ещё 3 значения — проверьте", "en": "3 more values to check", "zh": "还有 3 个数值待检查"},
    1: {"ru": "Ещё 1 значение — проверьте", "en": "1 more value to check", "zh": "还有 1 个数值待检查"},
}
HIDE = {"ru": "Скрыть значения для проверки", "en": "Hide values to check", "zh": "收起待检查的数值"}
APPLY = {"ru": "Применить к объекту ({n})", "en": "Apply to object ({n})", "zh": "应用到对象（{n}）"}


def param(i, key, label, value, unit, conf, card):
    item = attach.param(i, key, label, value, unit, value, {"page": 2 + i}, conf)
    if card:
        item["card"] = card
    return item


def article(fid, cards=True, n_folded=3):
    params = [
        param(0, "thrust_N", "Тяга", 5000, "Н", 0.97, "main"),
        param(1, "Pc_MPa", "Давление в камере", 7.0, "МПа", 0.93, "main"),
        param(2, None, "Толщина стенки", 1.2, "мм", 0.9, "main"),
        param(3, None, "The registered company address is", 152, None, 0.9, "folded"),
        param(4, None, "Расход охладителя", 0.31, "кг/с", 0.6, "folded"),
        param(5, "OF_ratio", "Км", 2.6, None, 0.62, "folded"),
    ][: 3 + n_folded]
    d = attach.doc(fid, "note", params)
    if cards:
        d["cards"] = {"main": 3, "folded": n_folded}
    else:
        for p in d["params"]:
            p.pop("card", None)
    return d


for name, d in (("K01.pdf", article("f-k01")), ("K02.pdf", article("f-k02", cards=False)), ("K03.pdf", article("f-k03", n_folded=1))):
    attach.DOCS[name] = d
    attach.EXT_KIND[name] = "note"
    attach.SCHEDULE[name] = [("reading", 50, False), ("ready", 100, False)]


def shot(page, name):
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"{name}.png"))


def main_rows(card):
    return card.locator("ul:not([data-folded-list]) > li[data-level]")


def run_chat(p, theme, width, lang):
    mock = attach.AttachMock()
    browser, ctx = attach.context(p, theme, width)
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(attach.BASE + "/lab?conversation=c-chamber")
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=15000)
    attach.pick(page, ["K01.pdf"])
    card = page.locator("[data-understood]").filter(has_text="K01.pdf")
    expect(card).to_be_visible(timeout=30000)
    card.scroll_into_view_if_needed()
    tag = f"{width}_{theme}_{lang}"
    shot(page, f"{'before' if BEFORE else 'after'}_cards_chat_{tag}")
    if BEFORE:
        browser.close()
        return
    # Основные — видны, свёрнутые — нет
    expect(main_rows(card)).to_have_count(3)
    expect(card).not_to_contain_text("The registered company address is")
    toggle = card.locator("[data-folded-toggle]")
    expect(toggle).to_have_text(FOLDED[3][lang])
    expect(toggle).to_have_attribute("aria-expanded", "false")
    expect(card.locator("[data-apply]")).to_contain_text(APPLY[lang].format(n=2))
    # Раскрыли — свёрнутые видны и не отмечены
    toggle.click()
    expect(toggle).to_have_text(HIDE[lang])
    expect(toggle).to_have_attribute("aria-expanded", "true")
    folded = card.locator("[data-folded-list] > li[data-level]")
    expect(folded).to_have_count(3)
    expect(folded.first).to_contain_text("The registered company address is")
    for i in range(3):
        expect(folded.nth(i).locator("input[type=checkbox]")).not_to_be_checked()
    expect(card.locator("[data-apply]")).to_contain_text(APPLY[lang].format(n=2))
    card.scroll_into_view_if_needed()
    if width < 600:
        attach.no_overflow(page)
    shot(page, f"after_cards_chat_open_{tag}")
    card.locator("[data-apply]").click()
    expect(card.locator("[data-applied]")).to_be_visible(timeout=10000)
    sent = mock.to_lab[-1]["value_ids"]
    assert sent == ["params/0", "params/1", "params/2"], sent  # основные отмеченные; свёрнутые без отметки не уходят
    toggle.click()
    expect(card.locator("[data-folded-list]")).to_have_count(0)

    if lang == "ru":
        # Старый сервер: card нет — все значения сразу, строки нет
        attach.pick(page, ["K02.pdf"])
        legacy = page.locator("[data-understood]").filter(has_text="K02.pdf")
        expect(legacy).to_be_visible(timeout=30000)
        expect(main_rows(legacy)).to_have_count(6)
        expect(legacy.locator("[data-folded-toggle]")).to_have_count(0)
        # Один свёрнутый — «значение»
        attach.pick(page, ["K03.pdf"])
        one = page.locator("[data-understood]").filter(has_text="K03.pdf")
        expect(one).to_be_visible(timeout=30000)
        expect(one.locator("[data-folded-toggle]")).to_have_text(FOLDED[1]["ru"])
        legacy.scroll_into_view_if_needed()
        shot(page, f"after_cards_chat_legacy_{tag}")
    assert not errors, errors
    browser.close()


def note_with_cards():
    doc = copy.deepcopy(files.DOC_NOTE)
    for p in doc["params"]:
        p["card"] = "main" if p["confidence"] >= 0.75 and (p.get("unit") or p.get("key")) else "folded"
    doc["cards"] = {"main": 4, "folded": 2}
    return doc


def run_files(p, theme, width):
    doc = note_with_cards()
    files.DOC_NOTE.clear()
    files.DOC_NOTE.update(doc)
    mock = files.FilesMock()
    browser, ctx = files.context(p, "ru", theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(files.BASE + "/account/knowledge")
    expect(page.locator("li[data-file]")).to_have_count(4)
    page.locator(f"li[data-file='{files.F_NOTE}'] [data-open-card]").click()
    card = files.card(page)
    expect(card).to_be_visible()
    card.scroll_into_view_if_needed()
    tag = f"{width}_{theme}"
    shot(page, f"{'before' if BEFORE else 'after'}_cards_files_{tag}")
    if not BEFORE:
        expect(main_rows(card)).to_have_count(4)
        expect(card.locator("[data-folded-toggle]")).to_have_text("Ещё 2 значения — проверьте")
        expect(card.locator("[data-waiting]")).to_have_count(0)
        expect(card).not_to_contain_text("Расход охладителя")
        card.locator("[data-folded-toggle]").click()
        folded = card.locator("[data-folded-list] > li[data-level]")
        expect(folded).to_have_count(2)
        expect(folded.filter(has_text="Расход охладителя").locator("input[data-confirm]")).not_to_be_checked()
        if width < 600:
            files.no_overflow(page)
        shot(page, f"after_cards_files_open_{tag}")
    browser.close()

    if BEFORE:
        return
    # Км подтверждён на сервере — среди основных и отмечен
    mock = files.FilesMock()
    mock.confirmed[files.F_NOTE] = {"params/4": {"value_id": "params/4", "key": "OF_ratio", "label_raw": "Км", "value": 2.6, "unit": None, "si_value": None,
                                                 "ref": {"table": 0, "cell": "r4c3"}, "confidence": 0.62, "source": "read", "confirmed_by": files.USER["id"],
                                                 "confirmed_at": datetime.now(timezone.utc).isoformat()}}
    browser, ctx = files.context(p, "ru", theme, width)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(files.BASE + "/account/knowledge")
    page.locator(f"li[data-file='{files.F_NOTE}'] [data-open-card]").click()
    card = files.card(page)
    expect(card).to_be_visible()
    expect(main_rows(card)).to_have_count(5)
    expect(main_rows(card).and_(card.locator("li[data-field-key='params/4']"))).to_have_count(1)
    expect(card.locator("li[data-field-key='params/4'] input[data-confirm]")).to_be_checked()
    expect(card.locator("[data-folded-toggle]")).to_have_text("Ещё 1 значение — проверьте")
    assert not errors, errors
    browser.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    original = copy.deepcopy(files.DOC_NOTE)
    with sync_playwright() as p:
        for theme, width, langs in (("light", 1440, ("ru", "en", "zh")), ("dark", 390, ("ru", "en"))):
            for lang in langs:
                run_chat(p, theme, width, lang)
            run_files(p, theme, width)
            files.DOC_NOTE.clear()
            files.DOC_NOTE.update(copy.deepcopy(original))
            print(f"ok {width} {theme}")
    print("site_doc_cards: ok")


if __name__ == "__main__":
    main()
