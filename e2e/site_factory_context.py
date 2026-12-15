"""T151-11: Фабрика открывается с объектом, а не пустой страницей; путь — из «Моих объектов».

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_factory_context.py [OUT_DIR]

Было: ссылка вела на /factory без параметров — на странице только объявление. Стало: /factory?object=<диалог>&version=<v>,
карточка «Объект для заказа» с названием, версией и превью.
Кнопки «Изготовить деталь» в шапке Лаборатории больше нет (Игорь, 15.12) — проверяем, что её нет, а заказ идёт из Профиля:
  pro          — «Разместить заказ на производство «…»» в «Моих объектах» → Фабрика с объектом (1440/390, светлая/тёмная);
  publish-only — тариф закрывает только публикацию: в шапке Лаборатории ни Фабрики, ни ссылок на тариф; заказ из Профиля.
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER  # noqa: E402
from site_trial_free import BASE, CONV, TrialMock, context, trial  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/factory_context")
OUT.mkdir(parents=True, exist_ok=True)
TITLE = "Камера сгорания ЖРД 2 кН"


class Mock(TrialMock):
    def __init__(self, publish_locked=False):
        super().__init__("pro")
        self.publish_locked = publish_locked

    def handle(self, route):
        path = re.sub(r"^/api", "", route.request.url.split("zapusk.io", 1)[1].split("?")[0])
        if path == "/trial" and self.publish_locked:
            data = trial("pro")
            data.update({"plan": "FREE", "features": {**data["features"], "publish": False}, "enforce": {"guest": True, "free": True, "limits": True}})
            return self.ok(route, data)
        return super().handle(route)


def run(p, theme, width, publish_locked=False):
    browser, page, mobile, errors = context(p, theme, width, user={**USER, "plan": "FREE" if publish_locked else "PRO"})
    mock = Mock(publish_locked)
    mock.install(page)
    page.goto(BASE + "/lab?conversation=c-chamber")
    version = next(c for c in mock.convs() if c["id"] == CONV)["current_version"]
    href = f"/factory?object={CONV}&version={version}"
    # В шапке чата с моделью кнопок Фабрики и публикации нет ни на одной ширине
    expect(page.locator("#lab-chat-input")).to_be_visible(timeout=20000)
    expect(page.locator("header [data-header-title]").first).not_to_have_text("Лаборатория", timeout=15000)
    header = page.locator("header").first
    expect(header.locator("a[href^='/factory'], a[href='/modelplace'], [data-plan-locked]")).to_have_count(0)
    expect(page.get_by_role("link", name="Изготовить деталь")).to_have_count(0)
    # Заказ — из «Моих объектов»
    page.goto(BASE + "/profile")
    order = page.get_by_role("button", name=f"Разместить заказ на производство «{TITLE}»")
    expect(order).to_be_visible(timeout=20000)
    order.click()
    expect(page).to_have_url(BASE + href)
    card = page.get_by_role("region", name="Объект для заказа")
    expect(card).to_be_visible(timeout=15000)
    expect(card).to_contain_text(TITLE)
    expect(card).to_contain_text(f"Версия модели v{version}")
    page.wait_for_timeout(800)
    page.screenshot(path=str(OUT / f"T151-11-factory_context_{'publish_locked_' if publish_locked else ''}{width}_{theme}.png"))
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run(p, theme, width)
        run(p, "light", 1440, publish_locked=True)
    print("ok", OUT)
