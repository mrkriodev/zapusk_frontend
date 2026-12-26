"""Карточка «Как я понял»: подписи габаритов (size_*_mm) и допусков (tolerance_kind) на ru, en и zh.

Нет поля, незнакомый код или обычный параметр с null — подпись файла (label_raw) без изменений.

    SITE_E2E_URL_USER_FILES=http://localhost:4174 python3 e2e/site_user_files_labels.py [OUT_DIR]
"""
import copy
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_user_files import BASE, DOC_STL, F_STL, OUT, FilesMock, context, no_overflow  # noqa: E402

NO_FIELD = object()
PARAMS = [
    ("Flatness", "допуск плоскостности: ▱ | 0.2"),
    ("Position", "позиционный допуск: ⌖ | ⌀0.5Ⓜ | A | B (по контуру, общая зона)"),
    (None, "допуск формы или расположения: 0.1 (базы не разобраны)"),
    (None, "Параметр 7Б"),
    ("NewKind", "допуск новый: 0.3"),
    (NO_FIELD, "допуск круглости: ○ | 0.4"),
]
SAME = ["Параметр 7Б", "допуск новый: 0.3", "допуск круглости: ○ | 0.4"]
TEXT = {
    "ru": ["Габарит X", "Габарит Y", "Габарит Z", "Допуск плоскостности: ▱ | 0.2",
           "Позиционный допуск: ⌖ | ⌀0.5Ⓜ | A | B (по контуру, общая зона)", "Допуск формы или расположения: 0.1 (базы не разобраны)"],
    "en": ["Size X", "Size Y", "Size Z", "Flatness: ▱ | 0.2",
           "Position: ⌖ | ⌀0.5Ⓜ | A | B (all around, common zone)", "Geometric tolerance: 0.1 (datums not parsed)"],
    "zh": ["X 向尺寸", "Y 向尺寸", "Z 向尺寸", "平面度: ▱ | 0.2",
           "位置度: ⌖ | ⌀0.5Ⓜ | A | B (全周, 公共公差带)", "几何公差: 0.1 (基准未解析)"],
}


def document():
    doc = copy.deepcopy(DOC_STL)
    for axis, size in zip("xyz", (62.0, 62.0, 148.5)):
        doc["geometry"]["values"][f"size_{axis}_mm"] = {"value": size, "unit": "mm", "ref": {"face": "all"}, "confidence": 0.99,
                                                       "value_id": f"geometry/size_{axis}_mm", "needs_confirm": False}
    doc["params"] = [{"key": None, "label_raw": raw, "value": 0.2, "unit": "mm", "si_value": 0.0002, "ref": {"block": f"pmi:{i}"},
                      "confidence": 0.95, "value_id": f"params/{i}", "needs_confirm": False,
                      **({} if kind is NO_FIELD else {"tolerance_kind": kind})} for i, (kind, raw) in enumerate(PARAMS)]
    return doc


class LabelsMock(FilesMock):
    def handle(self, route):
        path = re.sub(r"^/api", "", urlparse(route.request.url).path)
        if path == f"/user-files/{F_STL}/document":
            return self.ok(route, document())
        return super().handle(route)


def run(p, lang, theme, width):
    browser, ctx = context(p, lang, theme, width)
    page = ctx.new_page()
    LabelsMock().install(page)
    page.goto(BASE + "/account/knowledge")
    page.locator(f"li[data-file='{F_STL}'] [data-open-card]").click()
    card = page.locator(f"[data-file-card='{F_STL}']")
    for text in TEXT[lang] + SAME:
        expect(card.get_by_text(text, exact=True)).to_have_count(1)
    expect(card).not_to_contain_text("size_")
    no_overflow(page)
    card.screenshot(path=str(OUT / f"labels-{lang}-{width}-{theme}.png"))
    browser.close()
    print("ok labels", lang, width, theme, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run(p, "ru", "light", 1440)
        run(p, "en", "dark", 390)
        run(p, "zh", "light", 390)
