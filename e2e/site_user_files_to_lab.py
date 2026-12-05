"""T151 (zapusk #100): перенос значений файла в Лабораторию.

    SITE_E2E_URL_USER_FILES=http://localhost:4794 python3 e2e/site_user_files_to_lab.py [OUT_DIR] [PREFIX]

1) «Новый диалог» + 422 от to-lab → созданный диалог удаляется (DELETE /conversations/{id}), пустого диалога не остаётся;
   в существующий диалог при 422 ничего не удаляется.
2) Тексты nothing_confirmed / nothing_applied — по коду на ru/en/zh, причины пропуска — на языке сайта, а не message бэкенда.
3) Перечисления fuel/oxidizer (Kerosene, LOX) — подписью словаря Лаборатории, исходный текст файла value_raw — в подсказке и под значением.
PREFIX — префикс скриншотов (t151_5 / t151_6); с CHECK=0 только снимает экраны (для «до» на старой сборке).
"""
import copy
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_user_files as uf  # noqa: E402
from site_confirm_card import CONV  # noqa: E402

BASE = os.environ.get("SITE_E2E_URL_USER_FILES", "http://localhost:4174").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/user_files_to_lab")
OUT.mkdir(parents=True, exist_ok=True)
PREFIX = sys.argv[2] if len(sys.argv) > 2 else "t151"
CHECK = os.environ.get("CHECK", "1") != "0"
SUFFIX = os.environ.get("SHOT_SUFFIX", "")

DOC = copy.deepcopy(uf.DOC_NOTE)
for p in DOC["params"]:
    if p["key"] == "fuel":
        p.update(value="Kerosene", value_raw="Керосин РГ-1")
    if p["key"] == "oxidizer":
        p.update(value="LOX", value_raw="O2 жидкий")

SERVER_MSG = {
    "nothing_confirmed": "Нет подтверждённых значений: отметьте значения из файла и подтвердите их, затем перенесите",
    "nothing_applied": "Ни одно подтверждённое значение не перенесено: нет поля Лаборатории, пара компонентов не поддерживается",
}


class Mock(uf.FilesMock):
    def __init__(self, fail=None):
        super().__init__()
        self.fail = fail
        self.created = []
        self.removed = []

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        if path == f"/user-files/{uf.F_NOTE}/document":
            return self.ok(route, DOC)
        if path == "/conversations" and req.method == "POST":
            cid = f"c-new-{len(self.created) + 1}"
            self.created.append(cid)
            return self.ok(route, {"id": cid, "user_id": uf.USER["id"], "title": "x", "current_version": 0, "message_count": 0,
                                   "created_at": uf.ago(minutes=0), "updated_at": uf.ago(minutes=0)}, 201)
        m = re.fullmatch(r"/conversations/([^/]+)", path)
        if m and req.method == "DELETE":
            self.removed.append(m.group(1))
            return self.ok(route, None)
        if path == f"/user-files/{uf.F_NOTE}/to-lab" and self.fail == "server":
            self.to_lab.append(req.post_data)
            return route.fulfill(status=503, content_type="application/json", body='{"detail":"Service Unavailable"}')
        if path == f"/user-files/{uf.F_NOTE}/to-lab" and self.fail == "gateway":
            # nginx 502 отдаёт HTML — RTK Query видит PARSING_ERROR с originalStatus 502
            self.to_lab.append(req.post_data)
            return route.fulfill(status=502, content_type="text/html", body="<html><body><h1>502 Bad Gateway</h1></body></html>")
        if path == f"/user-files/{uf.F_NOTE}/to-lab" and self.fail:
            self.to_lab.append(req.post_data)
            extra = {"skipped": [{"value_id": "params/5", "reason": "no_key"}, {"value_id": "params/2", "reason": "pair_not_supported"}]} \
                if self.fail == "nothing_applied" else {}
            return route.fulfill(status=422, content_type="application/json",
                                 body=uf.json.dumps({"detail": {"code": self.fail, "message": SERVER_MSG[self.fail], **extra}}, ensure_ascii=False))
        return super().handle(route)


def open_card(p, lang, theme, width, mock):
    browser, ctx = uf.context(p, lang, theme, width)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    note = page.locator(f"li[data-file='{uf.F_NOTE}']")
    expect(note).to_be_visible(timeout=20000)
    note.locator("[data-open-card]").click()
    card = page.locator(f"[data-file-card='{uf.F_NOTE}']")
    expect(card).to_be_visible()
    return browser, page, card, errors


def shot(page, name):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}{SUFFIX}.png"))
    print("saved", OUT / f"{name}{SUFFIX}.png")


TEXTS = {
    "ru": {"nothing_confirmed": "Нет подтверждённых значений: отметьте значения из файла, затем перенесите",
           "nothing_applied": "Ни одно подтверждённое значение не подошло полям Лаборатории: нет поля Лаборатории, пара компонентов не поддерживается",
           "fuel": "керосин", "ox": "жидкий кислород"},
    "en": {"nothing_confirmed": "No confirmed values: tick values from the file, then send them to the Laboratory",
           "nothing_applied": "None of the confirmed values fit Laboratory fields: no Laboratory field, propellant pair not supported",
           "fuel": "kerosene", "ox": "liquid oxygen"},
    "zh": {"nothing_confirmed": "没有已确认的数值：请先勾选文件中的数值，再进行转移",
           "nothing_applied": "已确认的数值均不适用于实验室字段：无对应实验室字段、不支持该推进剂组合",
           "fuel": "煤油", "ox": "液氧"},
}


def scenario(p, lang, theme, width, fail, target, shot_name=None):
    mock = Mock(fail=fail)
    browser, page, card, errors = open_card(p, lang, theme, width, mock)
    fuel = card.locator("li[data-field-key='params/2']")
    ox = card.locator("li[data-field-key='params/3']")
    if CHECK:
        expect(fuel).to_contain_text(TEXTS[lang]["fuel"])
        expect(ox).to_contain_text(TEXTS[lang]["ox"])
        assert "Kerosene" not in fuel.locator("span[title]").first.inner_text(), fuel.inner_text()
        expect(fuel.locator("span[title]").first).to_have_attribute("title", re.compile("Керосин РГ-1"))
        expect(ox.locator("span[title]").first).to_have_attribute("title", re.compile("O2 жидкий[\\s\\S]*LOX"))
        expect(ox).to_contain_text("O2 жидкий")
    if target != "new":
        card.get_by_role("combobox").select_option(target)
    card.locator("[data-to-lab]").click()
    alert = card.get_by_role("alert")
    expect(alert).to_be_visible(timeout=10000)
    text = alert.inner_text()
    print(lang, fail, target, "→", text, "| created", mock.created, "removed", mock.removed)
    if CHECK:
        if fail in ("server", "gateway"):
            # 5xx: значения могли уже перенестись — созданный диалог не удаляем, рядом ссылка на него
            page.wait_for_timeout(300)
            assert len(mock.created) == 1 and not mock.removed, (mock.created, mock.removed)
            assert "Сервер не подтвердил перенос" in text, text
            if shot_name:
                shot(page, shot_name)
            alert.get_by_role("button", name="Открыть диалог").click()
            page.wait_for_url(lambda u: urlparse(u).path == "/", timeout=10000)
            assert not errors, errors
            browser.close()
            return mock
        assert TEXTS[lang][fail] in text, (lang, text)
        if lang != "ru":
            assert SERVER_MSG[fail] not in text and not re.search("[А-Яа-я]{4}", text), text
        page.wait_for_timeout(300)
        if target == "new":
            assert len(mock.created) == 1 and mock.removed == mock.created, (mock.created, mock.removed)
        else:
            assert not mock.created and not mock.removed, (mock.created, mock.removed)
        assert not errors, errors
    if shot_name:
        alert.scroll_into_view_if_needed()
        shot(page, shot_name)
    browser.close()
    return mock


with sync_playwright() as p:
    # T151-5: перечисления и value_raw; T151-6: пустой диалог и тексты ошибок
    scenario(p, "ru", "light", 1440, "nothing_applied", "new", f"{PREFIX}_6_nothing_applied-ru-1440-light")
    scenario(p, "en", "dark", 390, "nothing_confirmed", "new", f"{PREFIX}_6_nothing_confirmed-en-390-dark")
    scenario(p, "zh", "light", 1440, "nothing_applied", CONV, f"{PREFIX}_5_enums-zh-1440-light")
    scenario(p, "ru", "dark", 390, "nothing_confirmed", CONV, f"{PREFIX}_5_enums-ru-390-dark")
    scenario(p, "ru", "light", 1440, "server", "new")
    scenario(p, "ru", "light", 1440, "gateway", "new", shot_name=os.environ.get("GATEWAY_SHOT"))
print("OK site_user_files_to_lab")
