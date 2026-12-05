"""T151-10: разделы без API не показывают текст разработчика «Backend API для этого раздела пока нет».

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_hidden_sections.py [OUT_DIR]

  /studio          → /profile («Мои объекты»: Студия открывается у модели);
  /account/orders  → /factory (заказы на производство — следующий шаг Фабрики); пункта «Заказы» в меню аккаунта нет;
  заглушка раздела (Личное ядро знаний без флага «Мои файлы») — «Раздел скоро откроется», без «Backend API».
Скриншоты 1440 и 390, светлая и тёмная.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

BASE = os.environ.get("BASE", "http://localhost:4173")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/hidden_sections")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
DEV_TEXT = ("Backend API", "Интерфейс подготовлен по дизайну")


def run(p, theme, width):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 900}, locale="ru-RU",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock("/tmp/test_chamber.stl").install(page)
    tag = f"{width}_{theme}"

    page.goto(BASE + "/studio")
    expect(page).to_have_url(BASE + "/profile", timeout=15000)
    page.goto(BASE + "/account/orders")
    expect(page).to_have_url(BASE + "/factory", timeout=15000)
    expect(page.get_by_role("heading", level=1)).to_be_visible(timeout=15000)
    page.goto(BASE + "/account/knowledge")
    expect(page.get_by_text("Раздел скоро откроется")).to_be_visible(timeout=15000)
    for text in DEV_TEXT:
        expect(page.get_by_text(text, exact=False)).to_have_count(0)
    if mobile:
        page.get_by_role("button", name="Открыть панель").click()
        page.wait_for_timeout(400)
    expect(page.get_by_role("link", name="Мои объекты").first).to_be_visible()
    expect(page.get_by_role("link", name="Заказы", exact=True)).to_have_count(0)
    page.screenshot(path=str(OUT / f"T151-10-stub_menu_{tag}.png"))
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            for width in (1440, 390):
                run(p, theme, width)
    print("ok", OUT)
