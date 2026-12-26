"""Пара «.cdw + PDF» в режиме «Лист» Студии, на мок-API (контракт zapusk docs/contracts/cdw_pdf_pair.md, флаг сервера
USER_FILES_CDW_PDF_PAIR): лист и рамки из PDF, значения из .cdw.

    VITE_USER_FILES_ENABLED=1 VITE_PART_PASSPORT_ENABLED=1 VITE_STUDIO_SHEETS_ENABLED=1 npx vite build --outDir dist-part-passport
    npx vite preview --outDir dist-part-passport --port 4178 &
    python3 e2e/site_studio_pair.py [OUT_DIR]

Лист PDF — растр синтетического чертежа фланца (e2e/fixtures/studio), его делает сам тест: SVG листа рисуется в браузере
в PNG, размеры листа и рамки пересчитываются в пункты, как у листа PDF на сервере.

Сценарии:
  A. Два кандидата: «Нашлось несколько PDF», миниатюра .cdw. PDF, который уже не подходит, — 422 pair_not_candidate и текст;
     выбор подходящего — POST /pair {pdf_file_id}; лист из PDF вместо миниатюры, подпись «Лист из PDF · имя · выбран вручную».
  B. Рамки только у найденных в PDF значений; остальные — «Без рамки на листе» с пометкой «взято из .cdw».
     Расхождение .cdw и PDF — «проверьте» в списке и в карточке (текст из PDF), значение не подменяется.
  C. «Это другой чертёж» — DELETE /pair: снова миниатюра и список кандидатов, «Пара с PDF разорвана».
  D. Автопара (390, тёмная): «подобран по обозначению». Только чтение (viewer): ни выбора, ни разрыва.
  E. Флаг сервера выключен: полей пары нет — панели нет; ручка ответила 404 feature_disabled — текст «не включена».
  F. en и zh — без кириллицы, кроме содержимого файла.
"""
import base64
import copy
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_part_passport as pp  # noqa: E402
import site_studio_sheets as ss  # noqa: E402
from site_user_files import PROJECT, context, ufile  # noqa: E402

BASE = ss.BASE
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/studio_pair")
OUT.mkdir(parents=True, exist_ok=True)
F_CDW = ss.F_CDW
F_PDF1, F_PDF2 = "f-pdf1", "f-pdf2"
PDF1, PDF2 = "АБВГ.123456.001 Фланец.pdf", "АБВГ.123456.001 (старая версия).pdf"
CANDIDATES = [{"file_id": F_PDF1, "name": PDF1, "designation": "АБВГ.123456.001", "sheets": 1},
              {"file_id": F_PDF2, "name": PDF2, "designation": "АБВГ.123456.001", "sheets": 1}]
PT = 72 / 25.4
# В PDF не нашлись однозначно: шероховатость и масса — остаются из .cdw без рамки
NOT_IN_PDF = ("roughness", "mass")
MISMATCH_TEXT = "30 ±0,1"
FILE_TEXT = ss.FILE_TEXT + [PDF1, PDF2, MISMATCH_TEXT, ".cdw", "PDF"]


def mismatch_id():
    return next(i["value_id"] for i in ss.DRAWING["groups"]["dimensions"] if (i.get("shown") or "").startswith("30"))


def rasterize(p):
    """Лист PDF так, как его отдаёт сервер: PNG страницы; размеры и рамки — в пунктах"""
    w, h = ss.DRAWING["sheets"][0]["width"], ss.DRAWING["sheets"][0]["height"]
    px = 1684 / (w * PT)  # растр ~144 dpi, как у листов PDF
    browser = p.chromium.launch(args=["--disable-gpu"])
    page = browser.new_page(viewport={"width": round(w * PT * px), "height": round(h * PT * px)})
    page.set_content("<style>html,body{margin:0;background:#fff}</style><img id=s style='display:block;width:100vw;height:100vh'>")
    page.evaluate("svg => new Promise(r => { const i = document.getElementById('s'); i.onload = r; i.src = 'data:image/svg+xml;base64,' + svg; })",
                  base64.b64encode(ss.DRAWING_SVG).decode())
    png = page.screenshot(type="png")
    browser.close()
    return png


def unpaired(candidates=CANDIDATES, broken=False):
    p = ss.kompas_passport(F_CDW, ".cdw", True)
    p.update(pair=None, pair_candidates=copy.deepcopy(candidates), pair_broken=broken, can_download=True)
    return p


def paired(pdf_id, status):
    """Паспорт .cdw при паре: значения .cdw, лист и рамки PDF, source_cdw — прежний источник"""
    p = copy.deepcopy(ss.DRAWING)
    name = next(c["name"] for c in CANDIDATES if c["file_id"] == pdf_id)
    p["file_id"] = F_CDW
    p["version"]["source_format"] = "cdw"
    sh = p["sheets"][0]
    sh.update(kind="png", unit="pt", page=1, width=round(sh["width"] * PT, 2), height=round(sh["height"] * PT, 2))
    sh.pop("layout", None)
    for g, items in p["groups"].items():
        for i in items:
            i["method"] = "kompas_reader"
            cdw = {"file_id": F_CDW, "block": "Чертёж"}
            if g in NOT_IN_PDF or not i["source"].get("bbox"):
                i["source"] = cdw
                continue
            i["source_cdw"] = cdw
            i["source"] = {"file_id": pdf_id, "page": 1, "sheet_n": 1, "sheet_source": "pdf", "bbox": [round(v * PT, 2) for v in i["source"]["bbox"]]}
    next(i for i in p["groups"]["dimensions"] if i["value_id"] == mismatch_id())["pdf_mismatch"] = {"pdf_text": MISMATCH_TEXT}
    p.update(pair={"pdf_file_id": pdf_id, "pdf_name": name, "status": status, "sheets_from": "pdf", "label": "лист из PDF"},
             pair_candidates=[], pair_broken=False, can_download=True, sheets_from="pdf", pdf_file_id=pdf_id,
             sheets_hint=None, sheets_reason=None, has_thumbnail=True, read={"parsed": 15, "unparsed": 0, "reasons": []})
    return p


class PairMock(ss.StudioMock):
    def __init__(self, png, role="owner", start=None, flag=True):
        super().__init__(role=role)
        self.png = png
        self.flag_pair = flag
        self.files.insert(5, ufile(F_PDF1, PDF1, ".pdf", 820_000, "ready", "drawing", total=12, confirm=12, chunks=2))
        self.files.insert(6, ufile(F_PDF2, PDF2, ".pdf", 790_000, "ready", "drawing", total=12, confirm=12, chunks=2))
        self.docs[F_CDW] = start if start is not None else (unpaired() if flag else ss.kompas_passport(F_CDW, ".cdw", True))
        self.recount(F_CDW)
        self.pair_calls = []
        self.sheet_png_gets = 0

    def handle(self, route):
        req = route.request
        path = re.sub(r"^/api", "", urlparse(req.url).path)
        if path == f"/user-files/{F_CDW}/sheets/1" and self.docs[F_CDW].get("pair"):
            self.sheet_png_gets += 1
            return route.fulfill(status=200, content_type="image/png", body=self.png, headers={"Cache-Control": "private, no-store"})
        if path == f"/user-files/{F_CDW}/pair":
            body = json.loads(req.post_data) if req.method == "POST" else None
            self.pair_calls.append((req.method, body))
            if not self.flag_pair:
                return self.err(route, 404, "feature_disabled", "Пара .cdw + PDF выключена")
            if req.method == "POST":
                if body["pdf_file_id"] == F_PDF2:
                    return self.err(route, 422, "pair_not_candidate", "PDF не подходит к чертежу")
                self.docs[F_CDW] = paired(body["pdf_file_id"], "chosen")
            elif req.method == "DELETE":
                self.docs[F_CDW] = unpaired(broken=True)
            self.recount(F_CDW)
            d = self.docs[F_CDW]
            return self.ok(route, {k: d[k] for k in ("pair", "pair_candidates", "pair_broken", "can_download")})
        return super().handle(route)


win = ss.win


def shot(page, name):
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"{name}.png"))


def open_cdw(page):
    page.goto(f"{BASE}/account/knowledge")
    ss.open_studio(page, F_CDW)
    expect(win(page).locator("[data-studio-list]")).to_be_visible()


def run_choose(p, png, theme, width):
    """A + B + C"""
    mock = PairMock(png)
    browser, ctx = context(p, "ru", theme, width)
    page = ctx.new_page()
    mock.install(page)
    tag = f"{theme}_{width}"
    open_cdw(page)
    bar = win(page).locator("[data-pdf-pair]")
    expect(bar).to_have_attribute("data-pdf-pair", "choose")
    expect(bar.locator("[data-pdf-pair-prompt]")).to_contain_text("Нашлось несколько PDF")
    expect(bar.locator("button[data-pdf-candidate]")).to_have_count(2)
    expect(win(page).locator("[data-kompas-thumb='ok'] img")).to_be_visible()
    ss.no_overflow(page)
    shot(page, f"01_pair_choose_{tag}")

    bar.locator(f"[data-pdf-candidate='{F_PDF2}']").click()
    expect(bar.locator("[data-pdf-pair-error]")).to_contain_text("больше не подходит")
    assert mock.pair_calls[-1] == ("POST", {"pdf_file_id": F_PDF2}), mock.pair_calls

    bar.locator(f"[data-pdf-candidate='{F_PDF1}']").click()
    assert ("POST", {"pdf_file_id": F_PDF1}) in mock.pair_calls, mock.pair_calls
    expect(bar).to_have_attribute("data-pdf-pair", "chosen")
    expect(bar.locator("[data-pdf-pair-label]")).to_have_text("Лист из PDF")
    expect(bar.locator("[data-pdf-pair-name]")).to_have_text(PDF1)
    expect(bar).to_contain_text("выбран вручную")
    expect(win(page).locator("[data-kompas-thumb]")).to_have_count(0)
    expect(win(page).locator("[data-sheet-viewport] img")).to_be_visible()
    assert mock.sheet_png_gets == 1, mock.sheet_png_gets
    framed = [i["source"]["bbox"] for items in mock.docs[F_CDW]["groups"].values() for i in items if i["source"].get("bbox")]
    framed_n = len(framed)
    # графы основной надписи с общей рамкой штампа — одна рамка на листе (как у DXF)
    expect(page.locator("[data-box]")).to_have_count(len({tuple(b) for b in framed}))
    off = win(page).locator("[data-value-list='off-sheet']")
    expect(off).to_contain_text("взято из .cdw")
    expect(off.locator("[data-row]")).to_have_count(15 - framed_n)
    fr = ss.fill_ratio(page)
    assert fr[2] and max(fr[0], fr[1]) > 0.75, f"лист PDF не вписан: {fr}"

    mid = mismatch_id()
    row = win(page).locator(f"[data-row='{mid}']")
    expect(row.locator("[data-row-mismatch]")).to_have_text("проверьте")
    page.locator(f"[data-box='{mid}']").dispatch_event("click")
    card = win(page).locator(f"[data-value-card='{mid}']")
    expect(card.locator("[data-card-mismatch]")).to_contain_text(f"в PDF записано «{MISMATCH_TEXT}»")
    expect(card.locator("[data-card-field='Номинал']")).not_to_contain_text("±")
    expect(card.locator("[data-card-field='Рамка']")).to_contain_text("лист из PDF, с. 1")
    expect(card.locator("[data-card-field='Источник']")).to_contain_text("чтение КОМПАС")
    win(page).locator("[data-zoom-fit]").click()
    ss.no_overflow(page)
    shot(page, f"02_pair_chosen_{tag}")

    bar.locator("[data-pdf-unpair]").click()
    assert mock.pair_calls[-1] == ("DELETE", None), mock.pair_calls
    expect(bar).to_have_attribute("data-pdf-pair", "broken")
    expect(bar.locator("[data-pdf-pair-prompt]")).to_contain_text("Пара с PDF разорвана")
    expect(bar.locator("button[data-pdf-candidate]")).to_have_count(2)
    expect(win(page).locator("[data-kompas-thumb='ok'] img")).to_be_visible()
    expect(page.locator("[data-box]")).to_have_count(0)
    shot(page, f"03_pair_broken_{tag}")
    browser.close()


def run_auto(p, png, theme, width, role="owner"):
    """D: автопара; у viewer — без кнопок"""
    mock = PairMock(png, role=role, start=paired(F_PDF1, "auto"))
    browser, ctx = context(p, "ru", theme, width)
    page = ctx.new_page()
    mock.install(page)
    if role != "owner":
        page.goto(f"{BASE}/account/knowledge")
        page.locator("select").first.select_option(PROJECT["id"])
        ss.open_studio(page, F_CDW)
    else:
        open_cdw(page)
    bar = win(page).locator("[data-pdf-pair]")
    expect(bar).to_have_attribute("data-pdf-pair", "auto")
    expect(bar).to_contain_text("подобран по обозначению")
    expect(win(page).locator("[data-sheet-viewport] img")).to_be_visible()
    expect(bar.locator("[data-pdf-unpair]")).to_have_count(0 if role != "owner" else 1)
    if role == "owner":
        ss.no_overflow(page)
        shot(page, f"04_pair_auto_{theme}_{width}")
    browser.close()


def run_viewer_choose(p, png):
    mock = PairMock(png, role="viewer")
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    page.goto(f"{BASE}/account/knowledge")
    page.locator("select").first.select_option(PROJECT["id"])
    ss.open_studio(page, F_CDW)
    bar = win(page).locator("[data-pdf-pair]")
    expect(bar.locator("[data-pdf-candidate]")).to_have_count(2)
    expect(bar.locator("button")).to_have_count(0)
    browser.close()


def run_flag_off(p, png):
    """E: полей нет — панели нет; ручка 404 feature_disabled — понятный текст"""
    mock = PairMock(png, flag=False)
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    mock.install(page)
    open_cdw(page)
    expect(win(page).locator("[data-kompas-thumb='ok'] img")).to_be_visible()
    expect(win(page).locator("[data-pdf-pair]")).to_have_count(0)
    page.keyboard.press("Escape")
    mock.docs[F_CDW] = unpaired()
    mock.recount(F_CDW)
    page.reload()
    ss.open_studio(page, F_CDW)
    win(page).locator(f"[data-pdf-candidate='{F_PDF1}']").click()
    expect(win(page).locator("[data-pdf-pair-error]")).to_have_text("Пара с PDF на сервере пока не включена")
    browser.close()


def run_lang(p, png, lang):
    for start in (unpaired(), paired(F_PDF1, "chosen")):
        mock = PairMock(png, start=start)
        browser, ctx = context(p, lang, "light", 1440)
        page = ctx.new_page()
        mock.install(page)
        open_cdw(page)
        expect(win(page).locator("[data-pdf-pair]")).to_be_visible()
        if start.get("pair"):
            page.locator(f"[data-box='{mismatch_id()}']").dispatch_event("click")
            expect(win(page).locator("[data-card-mismatch]")).to_be_visible()
        text = win(page).inner_text().replace("ШТАМП_ГОСТ", "")
        for s in sorted(FILE_TEXT, key=len, reverse=True):
            text = text.replace(s, "")
        left = sorted(set(re.findall(r"[А-Яа-яЁё][А-Яа-яЁё\s.,«»:-]*", text)))
        assert not left, f"{lang}: кириллица {left}"
        ss.no_overflow(page)
        shot(page, f"05_pair_{'chosen' if start.get('pair') else 'choose'}_{lang}")
        browser.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        png = rasterize(p)
        run_choose(p, png, "light", 1440)
        run_choose(p, png, "dark", 390)
        run_choose(p, png, "light", 1024)
        run_auto(p, png, "dark", 390)
        run_auto(p, png, "light", 1440)
        run_auto(p, png, "light", 1440, role="viewer")
        run_viewer_choose(p, png)
        run_flag_off(p, png)
        run_lang(p, png, "en")
        run_lang(p, png, "zh")
    print("site_studio_pair: ok", OUT)
