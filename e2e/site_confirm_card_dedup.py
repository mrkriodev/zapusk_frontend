"""Карточка «Как я понял» без текстового дубля в ответе ассистента.

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_confirm_card_dedup.py [OUT_DIR]          # проверка
    MODE=before python3 e2e/site_confirm_card_dedup.py [OUT]  # только скриншот (сборка без правки)

Бэкенд (api/confirm_card.card_text, PR mrkriodev/zapusk#38) дублирует карточку текстом в ответе /chat:
строка «Как я понял:», строки «✓ / ! / ✗ поле: значение ← «как написали»» и строка card.message.
Текст ответа ниже взят с живого test.zapusk.io (2026-12-03). Пока карточка на экране, блок из последнего ответа
убран, остальной текст («Черновик обновлён…», «Доступные материалы…», FEM) остаётся. После запуска карточка
уходит, и в истории снова видна текстовая версия (что подтвердили).
"""
import copy
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import ARGS, BASE, CARD_ATYPICAL, CONV, OUT, CardMock, cc, draft  # noqa: E402
from site_mock_api import USER  # noqa: E402

MODE = os.environ.get("MODE", "check")
CARD_TEXT = "\n".join([
    "Как я понял:",
    "✓ Тяга: 5000 Н ← «5 кН»",
    "✓ Давление в камере: 6 МПа ← «60 бар»",
    "✓ Топливо: керосин",
    "✓ Окислитель: жидкий кислород",
    "✓ Соотношение компонентов: 2,6",
    "! Степень расширения сопла: 300 ← «степень расширения 300» — Вне типичного диапазона 5–200. Проверьте значение и единицы.",
    "✓ Материал: Inconel718",
    CARD_ATYPICAL["message"],
])
ANSWER = ("Черновик обновлён: тяга: 5 кН; давление в камере: 6 МПа; степень расширения сопла: 300. Остальные параметры сохранены.\n\n"
          "Черновик готов. Подтвердите запуск генерации.\n\n" + CARD_TEXT + "\n\n"
          "Доступные материалы для генерации: CuCrZr, Inconel718, SS316L, Ti6Al4V.")
# Ответ, в котором есть только карточка (api/dialogue: повторный запрос подтверждения)
ONLY_CARD = CARD_TEXT


class DedupMock(CardMock):
    def __init__(self):
        super().__init__()
        self.stale_once = False
        self.messages[1] = {**self.messages[1], "content": ANSWER}

    def handle(self, route):
        req = route.request
        if req.method == "POST" and req.url.endswith(f"/conversations/{CONV}/chat"):
            text = json.loads(req.post_data or "{}").get("text", "")
            if text.startswith("подтверди"):
                self.chats.append({"text": text})
                state = draft(4, {**copy.deepcopy(CARD_ATYPICAL), "revision": 4})
                state["_answer"] = ONLY_CARD
                return self.reply(route, text, state)
        return super().handle(route)


def run(p, theme, width):
    mobile = width < 600
    mock = DedupMock()
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    tag = f"{width}_{theme}"
    chat = page.locator("ul.thin-scroll").first

    expect(cc(page)).to_be_visible(timeout=15000)
    page.wait_for_timeout(300)
    chat.evaluate("e => e.scrollTop = e.scrollHeight")
    page.wait_for_timeout(250)
    page.screenshot(path=str(OUT / f"dedup_{tag}_{MODE}.png"))
    if MODE == "before":
        expect(chat.get_by_text("← «5 кН»")).to_have_count(1)
        browser.close()
        print("before", tag)
        return

    # 1. Карточка на экране: текстовой копии нет, остальной ответ на месте
    expect(chat.get_by_text("Как я понял")).to_have_count(1)  # только заголовок карточки
    expect(chat.get_by_text("← «5 кН»")).to_have_count(0)
    expect(chat.get_by_text("Ответьте «да» или нажмите «Запустить»")).to_have_count(1)  # card.message в карточке
    expect(chat.get_by_text("Черновик готов. Подтвердите запуск генерации.")).to_be_visible()
    expect(chat.get_by_text("Доступные материалы для генерации")).to_be_visible()

    # 2. Ответ только из карточки: пустой пузырь не показываем
    box = page.get_by_placeholder("Опишите нужную вам деталь")
    box.fill("подтверди ещё раз")
    box.press("Enter")
    expect(cc(page)).to_contain_text("Ревизия 4", timeout=10000)
    expect(chat.get_by_text("подтверди ещё раз")).to_be_visible()
    expect(cc(page)).to_have_count(1)
    expect(chat.get_by_text("← «5 кН»")).to_have_count(1)  # прежний ответ снова полный: он уже не последний
    # пузырь ассистента после «подтверди ещё раз» не рисуется: сразу за сообщением пользователя идёт карточка
    expect(chat.locator("li:has-text('подтверди ещё раз') + li [data-confirm-card]")).to_have_count(1)

    # 3. Запуск: карточка уходит, текстовая версия в истории видна
    cc(page).get_by_role("button", name="Запустить").click()
    expect(page.get_by_text("Запускаю расчёт сборки.")).to_be_visible(timeout=10000)
    expect(cc(page)).to_have_count(0)
    expect(chat.get_by_text("← «5 кН»")).to_have_count(2)

    assert not errors, errors
    browser.close()
    print("ok", tag)


with sync_playwright() as p:
    for theme in ("light", "dark"):
        for width in (1440, 390):
            run(p, theme, width)
print("OK")
