"""Сканы и фото чертежей (JPG, PNG, TIFF) в «Моих файлах»: приём по признаку scan, «чертёж / просто фото», вырезки, отказы.

    SITE_E2E_URL_USER_FILES=http://localhost:4174 python3 e2e/site_user_files_scan.py [OUT_DIR]

Все имена, обозначения и числа вымышлены.
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_user_files import OUT, FilesMock, drop, no_overflow, ufile  # noqa: E402
from site_user_files_kompas3d import open_page  # noqa: E402

IMAGES = [".jpg", ".jpeg", ".png", ".tif", ".tiff"]
W, H = 2000, 1400
CELLS = {"designation": ("ТЕСТ.000001.001", [1200, 1000, 1900, 1080]), "name": ("Втулка учебная", [1200, 1100, 1600, 1200]), "mass_kg": (0.42, [1650, 1100, 1900, 1200])}
CHECK = {"ru": "Распознано со скана — проверьте", "en": "Recognised from a scan — please check", "zh": "由扫描件识别，请核对"}
SCANS = {"ru": "JPG, PNG, TIFF; в TIFF до 100 стр., распознаются первые 20", "en": "JPG, PNG, TIFF; up to 100 pages per TIFF, the first 20 are recognised", "zh": "JPG、PNG、TIFF"}
LOW = "Разрешение страницы 1 около 90 dpi"


def ref(box):
    return {"page": 1, "bbox": box, "origin": "ocr"}


def doc(fid, kind, tb, errors):
    return {"schema": "zapusk.doc/1", "file_id": fid, "kind": kind, "reader": {"name": "image-scan", "version": "1"}, "status": "partial", "errors": errors,
            "title_block": tb, "geometry": None, "dimensions": [], "params": [], "tables": [], "formulas": [], "text_chunks": []}


# Уверенность надписи целиком — высокая нарочно: подтверждения всё равно требует каждая графа со скана
TB = {**{k: v for k, (v, _) in CELLS.items()}, "ref": ref([1200, 1000, 1900, 1200]), "confidence": 0.95, "needs_confirm": False,
      "cells": {k: {"ref": ref(b), "confidence": 0.7} for k, (_, b) in CELLS.items()}}
DOCS = {"f-tif": doc("f-tif", "drawing", TB, [{"code": "scan_low_resolution", "message": LOW}]),
        "f-note": doc("f-note", "note", None, [{"code": "scan_not_drawing", "message": "Не похоже на чертёж"}])}
PASSPORT = {"schema": "zapusk.part_passport/1", "groups": {"identification": [
    {"value_id": f"title_block/{k}", "value": v, "unit": None, "source": {"file_id": "f-tif", "sheet_n": 1, **ref(b)}} for k, (v, b) in CELLS.items()]},
    "sheets": [{"n": 1, "kind": "png", "width": W, "height": H, "unit": "unit", "page": 1}]}


def sheet_png(p):
    """Страница «скана»: графы с подписями ровно в рамках CELLS"""
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": W, "height": H})
    page.set_content("<body style='margin:0;background:#fff'>" + "".join(
        f"<div style='position:absolute;box-sizing:border-box;border:3px solid #111;font:44px serif;left:{b[0]}px;top:{b[1]}px;width:{b[2] - b[0]}px;height:{b[3] - b[1]}px'>{v}</div>"
        for v, b in CELLS.values()))
    png = page.screenshot()
    browser.close()
    return png


class ScanMock(FilesMock):
    def __init__(self, png, scan=True, passport=True, attach=True):
        super().__init__()
        self.png, self.scan, self.passport, self.attach = png, scan, passport, attach
        self.sheets = 0
        self.forms = []
        self.files = [ufile("f-tif", "Втулка.tif", ".tif", 900_000, "partial", "drawing", total=3, confirm=3, chunks=1),
                      ufile("f-note", "Снимок.jpg", ".jpg", 90_000, "partial", "note", chunks=0)]
        self.files[0]["has_thumbnail"] = True

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        if path == "/user-files/formats":
            items = [{"ext": ".pdf", "enabled": True, "max_bytes": 10 ** 8}]
            for e in IMAGES:
                tif = e.startswith(".tif")
                items.append({"ext": e, "enabled": self.scan or not tif, "stored_only": not self.scan, "max_bytes": 10 ** 8,
                              **({"scan": True, "max_pixels": 150_000_000, "max_pages": 20 if tif else 1, "ocr_max_pages": 20, "accept_max_pages": 100 if tif else 1, "attachment_allowed": self.attach and not tif} if self.scan else {})})
            return self.ok(route, {"items": items, "enabled": [i["ext"] for i in items if i["enabled"]], "max_bytes": 10 ** 8})
        if path == "/user-files" and req.method == "POST":
            body = (req.post_data_buffer or b"").decode("utf-8", "replace")
            self.forms.append((re.search(r'filename="([^"]+)"', body)[1], bool(re.search(r'name="as_attachment"\r\n\r\n1\r\n', body))))
        m = re.fullmatch(r"/user-files/([^/]+)/(document|passport|thumbnail|sheets/1)", path)
        if not m:
            return super().handle(route)
        if m[2] == "document":
            return self.ok(route, DOCS[m[1]])
        if m[2] == "passport":
            return self.ok(route, PASSPORT) if self.passport else self.err(route, 404, "feature_disabled")
        assert req.headers.get("authorization", "").startswith("Bearer "), "картинка запрошена без авторизации"
        self.sheets += m[2] == "sheets/1"
        return route.fulfill(status=200, content_type="image/png", body=self.png)


def open_card(page, fid):
    row = page.locator(f"[data-file='{fid}']")
    row.locator("[data-open-card]").click()
    expect(row.locator("[data-file-card]")).to_be_visible()
    return row


def run_card(p, png, lang, theme, width):
    mock = ScanMock(png)
    browser, page = open_page(p, mock, lang, theme, width)
    expect(page.locator("[data-scan-images]")).to_contain_text(SCANS[lang].replace("、", ", ") if lang == "zh" else SCANS[lang])
    row = open_card(page, "f-tif")
    expect(row.locator("[data-scan-note]")).to_be_visible()
    expect(row.get_by_text(CHECK[lang], exact=True)).to_have_count(3)
    boxes = row.locator("[data-confirm]")
    expect(boxes).to_have_count(3)
    for i in range(3):
        expect(boxes.nth(i)).not_to_be_checked()
    crops = row.locator("[data-scan-crop]")
    expect(crops).to_have_count(3)
    # Вырезка показывает свою графу: положение картинки пересчитано обратно в единицы листа
    page.wait_for_function("() => [...document.querySelectorAll('[data-scan-crop] img')].every((i) => i.complete && i.naturalWidth)")
    for i, (_, box) in enumerate(CELLS.values()):
        x0, y0, x1, y1 = crops.nth(i).evaluate(f"""(el) => {{ const a = el.getBoundingClientRect(), b = el.querySelector('img').getBoundingClientRect();
            const kx = {W} / b.width, ky = {H} / b.height; return [(a.left - b.left) * kx, (a.top - b.top) * ky, (a.right - b.left) * kx, (a.bottom - b.top) * ky]; }}""")
        assert x0 <= box[0] and y0 <= box[1] and x1 >= box[2] and y1 >= box[3], (i, box, x0, y0, x1, y1)
        assert x1 - x0 < (box[2] - box[0]) + 60 and y1 - y0 < (box[3] - box[1]) + 60, "вырезка шире графы"
    assert mock.sheets == 1, f"лист загружен {mock.sheets} раз"
    if lang == "ru":
        expect(row.locator("[data-doc-warning='scan_low_resolution']")).to_have_text(LOW)
    no_overflow(page)
    page.screenshot(path=str(OUT / f"scan-{lang}-{width}-{theme}.png"), full_page=True)
    row.locator("[data-file-card]").screenshot(path=str(OUT / f"scan-card-{lang}-{width}-{theme}.png"))
    row = open_card(page, "f-note")
    expect(row.locator("[data-doc-warning='scan_not_drawing']")).to_be_visible()
    expect(row.locator("[data-scan-note], [data-scan-crop], [data-confirm]")).to_have_count(0)
    browser.close()
    print("ok card", lang, width, theme, flush=True)


def run_no_passport(p, png):
    browser, page = open_page(p, ScanMock(png, passport=False), "ru", "light", 1440)
    row = open_card(page, "f-tif")
    expect(row.locator("[data-confirm]")).to_have_count(3)
    expect(row.locator("[data-scan-crop]")).to_have_count(0)
    browser.close()
    print("ok no passport", flush=True)


def wait_forms(page, mock, n):
    for _ in range(100):
        if len(mock.forms) >= n:
            break
        page.wait_for_timeout(50)
    mock.release()


def run_upload(p, png):
    mock = ScanMock(png)
    browser, page = open_page(p, mock, "ru", "light", 1440)
    accept = page.locator("[data-file-input]").get_attribute("accept").split(",")
    assert {"image/jpeg", "image/png", "image/tiff", *IMAGES} <= set(accept), accept
    choice = page.locator("[data-scan-as] input")
    expect(choice.first).to_be_checked()  # по умолчанию — чертёж
    drop(page, ["Лист.png"])
    wait_forms(page, mock, 1)
    page.get_by_label("просто фото").check()
    drop(page, ["Стенд.jpg", "Записка.pdf"])
    wait_forms(page, mock, 3)
    assert sorted(mock.forms) == sorted([("Лист.png", False), ("Стенд.jpg", True), ("Записка.pdf", False)]), mock.forms
    # TIFF вложением сервер не хранит: отказ до отправки
    drop(page, ["Стенд.tif"])
    expect(page.locator("li[data-upload='error']")).to_contain_text("Для фото пришлите JPG или PNG")
    assert len(mock.forms) == 3, mock.forms
    browser.close()
    print("ok upload", flush=True)


def run_no_attachment(p, png):
    """Вложения-картинки сервер не хранит: «просто фото» не предлагается, картинка уходит на чтение"""
    mock = ScanMock(png, attach=False)
    browser, page = open_page(p, mock, "ru", "light", 1440)
    expect(page.locator("[data-scan-images]")).to_be_visible()
    expect(page.locator("[data-scan-as]")).to_have_count(0)
    drop(page, ["Стенд.jpg"])
    wait_forms(page, mock, 1)
    assert mock.forms == [("Стенд.jpg", False)], mock.forms
    browser.close()
    print("ok no attachment", flush=True)


def run_off(p, png):
    """Чтение выключено: картинки не принимаются, про TIFF — подсказка, выбора нет"""
    mock = ScanMock(png, scan=False)
    browser, page = open_page(p, mock, "ru", "light", 1440)
    expect(page.locator("[data-scan-images], [data-scan-as]")).to_have_count(0)
    accept = page.locator("[data-file-input]").get_attribute("accept").split(",")
    assert not {"image/png", *IMAGES} & set(accept), accept
    drop(page, ["Лист.tif", "Лист.png"])
    errors = page.locator("li[data-upload='error']")
    expect(errors).to_have_count(2)
    expect(errors.filter(has_text="Лист.tif")).to_contain_text("TIFF пока не принимается: пришлите PDF")
    expect(errors.filter(has_text="Лист.png")).to_contain_text("Формат .png не читается")
    assert not mock.forms, mock.forms
    browser.close()
    print("ok off", flush=True)


def rejecter(items):
    answers = iter(items)

    def reject(route):
        if route.request.method != "POST":
            return route.fallback()
        code, message = next(answers)
        return route.fulfill(status=422, content_type="application/json", body=json.dumps({"detail": {"code": code, "message": message}}))

    return reject


def run_rejected(p, png):
    for lang, wants in {"ru": ["Страниц 140, можно до 100", "Сжатие JBIG не поддерживается"], "en": ["The TIFF has too many pages", "This kind of TIFF cannot be read"]}.items():
        browser, page = open_page(p, ScanMock(png), lang, "light", 1440)
        page.route("**/api/user-files", rejecter([("tiff_pages_too_many", "Страниц 140, можно до 100"), ("tiff_unsupported", "Сжатие JBIG не поддерживается")]))
        errors = page.locator("li[data-upload='error']")
        for i, want in enumerate(wants):
            drop(page, [f"Том {i}.tif"])
            expect(errors).to_have_count(i + 1)
            expect(errors.first).to_contain_text(want)
        browser.close()
    print("ok rejected", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        image = sheet_png(p)
        run_card(p, image, "ru", "light", 1440)
        run_card(p, image, "ru", "dark", 390)
        run_card(p, image, "en", "dark", 1440)
        run_card(p, image, "zh", "light", 390)
        run_no_passport(p, image)
        run_upload(p, image)
        run_no_attachment(p, image)
        run_off(p, image)
        run_rejected(p, image)
    print("OK site_user_files_scan")
