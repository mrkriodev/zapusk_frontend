"""T173: в блоке графа ядра знаний на /knowledge — «кластер» вместо «концепт» (ru/en/zh), на мок-API.

    npm run build && npx vite preview --port 4173 --strictPort &
    python3 e2e/site_kb_cluster_graph.py [OUT_DIR]   # BASE=http://localhost:4173

1440 светлая (ru): заголовок «Выберите кластер, чтобы изучить его роль», пустая карточка «Кластер»;
после клика по узлу — «Связанные кластеры». Подсказка чата — «…формулам и кластерам ядра знаний».
en/zh: Cluster / Related clusters, 知识簇 / 相关知识簇. Пустая карточка: «Кластеров», «где кластер встречается», легенда «…хотя бы с одним кластером из словаря»;
aria-label графа «Граф кластеров ядра знаний». Слов «концепт» / «понятие» / concept / 概念 в блоке нет.
Скриншоты: t173-graph-1440-light.png, t173-graph-selected-1440-light.png.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_mock_api import USER, SiteMock  # noqa: E402

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/kb_cluster_graph")
BASE = os.environ.get("BASE", "http://localhost:4173")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]

N = [  # id, ru, en, type, domain, fragments
    ("thrust", "тяга", "thrust", "parameter", "propulsion", 420),
    ("chamber_pressure", "давление в камере", "chamber pressure", "parameter", "propulsion", 380),
    ("nozzle", "сопло Лаваля", "de Laval nozzle", "law", "gasdynamics", 350),
    ("isentropic", "изоэнтропическое течение", "isentropic flow", "law", "gasdynamics", 260),
    ("bartz", "формула Бартца", "Bartz equation", "law", "heat_transfer", 140),
    ("regen", "регенеративное охлаждение", "regenerative cooling", "method", "heat_transfer", 210),
    ("inconel", "Inconel 718", "Inconel 718", "material", "materials", 300),
    ("cucrzr", "CuCrZr", "CuCrZr", "material", "materials", 180),
    ("slm", "селективное лазерное плавление", "selective laser melting", "method", "additive", 330),
    ("fem", "метод конечных элементов", "finite element method", "method", "numerical", 240),
    ("von_mises", "напряжение по Мизесу", "von Mises stress", "parameter", "structural", 190),
    ("of_ratio", "соотношение компонентов", "mixture ratio", "parameter", "thermochemistry", 160),
]
E = [("thrust", "chamber_pressure", 120), ("chamber_pressure", "nozzle", 90), ("nozzle", "isentropic", 110),
     ("bartz", "regen", 70), ("regen", "cucrzr", 60), ("inconel", "slm", 140), ("cucrzr", "slm", 80),
     ("fem", "von_mises", 95), ("von_mises", "inconel", 50), ("of_ratio", "chamber_pressure", 45), ("bartz", "chamber_pressure", 40),
     ("thrust", "nozzle", 65), ("slm", "fem", 35)]
GRAPH = {
    "status": "ok",
    "meta": {"snapshot": "2026-12-05", "built_at": "2026-12-05T03:00:00+03:00", "dictionary_version": "1", "dictionary_size": 240,
             "fragments_scanned": 18400, "fragments_with_concept": 12900, "coverage": 0.70, "sources": 412,
             "coverage_by_collection": {"general": 0.66, "structural": 0.72, "thermodynamics": 0.75, "hydraulics": 0.61, "geometry": 0.58},
             "min_node_fragments": 30, "rare_min_fragments": 3},
    "nodes": [{"id": i, "name_ru": ru, "name_en": en, "name_zh": None, "type": ty, "domain": d, "fragments": f, "sources": max(3, f // 12),
               "collections": {"general": f // 2, "thermodynamics": f - f // 2}} for i, ru, en, ty, d, f in N],
    "edges": [{"source": a, "target": b, "fragments": f, "pmi": 2.1, "npmi": 0.42, "jaccard": 0.18} for a, b, f in E],
}
TEXT = {
    "ru": ("Выберите кластер, чтобы изучить его роль", "Кластер", "Связанные кластеры", ["концепт", "поняти"]),
    "en": ("Select a cluster to explore its role", "Cluster", "Related clusters", ["concept"]),
    "zh": ("选择一个知识簇以了解其作用", "知识簇", "相关知识簇", ["概念"]),
}


def open_page(browser, lang, dark=False):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU", timezone_id="Europe/Moscow")
    ctx.add_init_script(f"localStorage.setItem('zapusk.lang','{lang}');localStorage.setItem('zapusk.theme','{'dark' if dark else 'light'}');"
                        "localStorage.setItem('zapusk.authToken','site-token');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    SiteMock(str(Path(__file__).parent / "fixtures" / "test_chamber.stl")).install(page)
    page.route("**/api/knowledge/graph*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(GRAPH, ensure_ascii=False)))
    page.goto(BASE + "/knowledge")
    section = page.locator("section[aria-labelledby='concept-graph']")
    expect(section.locator("g[data-id]").first).to_be_attached(timeout=15000)
    return ctx, page, section, errors


def check(browser, lang, shots=False):
    head, card, related, banned = TEXT[lang]
    ctx, page, section, errors = open_page(browser, lang)
    expect(page.locator("#concept-graph")).to_have_text(head)
    expect(section.get_by_text(card, exact=True).first).to_be_visible()
    if lang == "ru":
        expect(section.get_by_text("Кластеров", exact=True)).to_be_visible()
        expect(section.get_by_text("где кластер встречается", exact=False)).to_be_visible()
        expect(section.get_by_text("хотя бы с одним кластером из словаря", exact=False)).to_be_visible()
        expect(section.get_by_role("img", name="Граф кластеров ядра знаний")).to_be_attached()
    elif lang == "en":
        expect(section.get_by_text("Clusters", exact=True)).to_be_visible()
        expect(section.get_by_role("img", name="Knowledge core cluster graph")).to_be_attached()
    assert not any(b.lower() in section.inner_text().lower() for b in banned), section.inner_text()
    if shots:
        page.evaluate("document.getElementById('concept-graph').scrollIntoView({ block: 'start' })")
        page.wait_for_timeout(800)
        section.screenshot(path=str(OUT / "t173-graph-1440-light.png"))
    section.locator("g[data-id='chamber_pressure']").dispatch_event("click")
    expect(section.get_by_text(related)).to_be_visible()
    assert not any(b.lower() in section.inner_text().lower() for b in banned), section.inner_text()
    if shots:
        page.mouse.move(1, 1)
        page.wait_for_timeout(500)
        section.screenshot(path=str(OUT / "t173-graph-selected-1440-light.png"))
    # Подсказку под поиском убрали: её нет ни на одном языке
    for gone in ("Поиск идёт по документам, формулам и кластерам ядра знаний", "Ask in your own words", "用您自己的话提问"):
        assert page.get_by_text(gone, exact=False).count() == 0, gone
    assert not errors, errors
    ctx.close()
    print("ok", lang, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        check(browser, "ru", shots=True)
        check(browser, "en")
        check(browser, "zh")
        browser.close()
    print("OK")
