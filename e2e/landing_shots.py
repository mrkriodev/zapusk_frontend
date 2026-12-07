"""Кадры интерфейса для лендинга «/» (public/landing/*.webp). Не тест: в CI не входит, запускается вручную при смене UI.

    npm run build && npx vite preview --port 4173 &
    python3 e2e/landing_shots.py [OUT_DIR]          # сырые PNG в OUT_DIR (по умолчанию e2e/out/landing_shots)
    python3 e2e/landing_compose.py OUT_DIR          # webp в public/landing

Мок-API из site_lab_p2.py: диалог c-chamber «Камера сгорания ЖРД 2 кН» с сообщениями, CAD v1 и спецификацией.
Кадры: lab_<theme> — Лаборатория с диалогом; describe_<theme> — новый объект: поле ввода с описанием детали;
viewer_<theme> — 3D-модель в Студии (вкладка «Свойства»).
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_lab_p2 as lab  # noqa: E402
from site_mock_api import ago  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/landing_shots")
OUT.mkdir(parents=True, exist_ok=True)
CONV = lab.CONV
MESSAGES = [
    {"id": "m-1", "conversation_id": CONV, "role": "user", "content": "Головка форсуночная для камеры ЖРД: тяга 5 кН, керосин и жидкий кислород, давление в камере 3 МПа, материал Inconel 718",
     "cad_state_id": None, "has_model_params": False, "created_at": ago(hours=4)},
    {"id": "m-2", "conversation_id": CONV, "role": "assistant", "content": "Собрал спецификацию: 12 форсунок на радиусе 20 мм, наружный диаметр 60 мм, днище 6 мм. Построил CAD v1 и проверил тепловой режим огневой стенки.",
     "cad_state_id": "cad-1", "has_model_params": False, "created_at": ago(hours=3)},
]


class Mock(lab.Mock):
    empty = False  # describe: тот же объект до первого сообщения

    def handle(self, route):
        import re
        from urllib.parse import urlparse
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if self.empty and path.startswith(f"/conversations/{CONV}") and route.request.method == "GET":
            conv = next(c for c in self.convs() if c["id"] == CONV)
            if path == f"/conversations/{CONV}":
                return self.ok(route, {**conv, "title": "Новый объект", "messages": [], "current_cad": None, "dialog_state": None})
            if path == f"/conversations/{CONV}/cad":
                return self.ok(route, {"items": [], "current_version": 0})
        if path == f"/conversations/{CONV}" and route.request.method == "GET":
            conv = next(c for c in self.convs() if c["id"] == CONV)
            return self.ok(route, {**conv, "current_version": 1, "messages": MESSAGES, "current_cad": lab.STATE["cad"],
                                   "dialog_state": {"draft": lab.DRAFT, "generation": {"launched_draft_revision": 3}}})
        return super().handle(route)


def run(p, theme):
    browser, page, _, errors = lab.context(p, theme, 1440)
    mock = Mock(stl_path="/tmp/test_chamber.stl")
    page.unroute_all()
    mock.install(page)
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(lab.BASE + f"/lab?conversation={CONV}")
    expect(page.get_by_text("Создана, не проходит проверку").first).to_be_visible(timeout=20000)
    page.wait_for_timeout(1500)
    page.mouse.move(1, 1)
    page.screenshot(path=str(OUT / f"lab_{theme}.png"))
    page.get_by_role("button", name="Просмотр 3D").first.click()
    dialog = page.get_by_role("dialog").last
    expect(dialog.locator("canvas")).to_be_visible(timeout=20000)
    page.wait_for_timeout(800)
    dialog.locator("[data-studio-tool='props']").click()
    page.wait_for_timeout(3500)
    page.mouse.move(1, 1)
    page.screenshot(path=str(OUT / f"viewer_{theme}.png"))
    mock.empty = True
    page.goto(lab.BASE + f"/lab?conversation={CONV}", wait_until="networkidle")
    page.get_by_role("button", name="Головка форсуночная").click()
    page.locator("#lab-chat-input").fill("12 форсунок, тяга 5 кН, керосин и ЖК, давление 3 МПа")
    page.wait_for_timeout(600)
    page.mouse.move(1, 1)
    page.screenshot(path=str(OUT / f"describe_{theme}.png"))
    assert not errors, errors
    browser.close()
    print("ok", theme)


if __name__ == "__main__":
    with sync_playwright() as p:
        for theme in ("light", "dark"):
            run(p, theme)
