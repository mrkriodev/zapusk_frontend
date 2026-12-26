"""Сводка покрытия по снимкам e2e/coverage/sitecustomize.py: доля выполненных операторов и функций, по разделам и файлам.

    python e2e/coverage/report.py RAW_DIR DIST_DIR     # предпросмотр шести сборок уже поднят (run.sh)

Полный состав кода берётся из сборок: страница загружает все чанки, поэтому ни разу не открытые экраны считаются нулём.
"""
import json
import os
import sys
from collections import defaultdict
from pathlib import Path

os.environ.pop("UI_COVERAGE_DIR", None)
from playwright.sync_api import sync_playwright  # noqa: E402

RAW, DIST = Path(sys.argv[1]), Path(sys.argv[2])
PORTS = {"main": 4173, "uf": 4174, "ym": 4175, "bill": 4176, "proj": 4177, "pp": 4178}
ALL = """async (files) => { for (const f of files) { try { await import('/assets/' + f); } catch { /* воркеры и чанки без экспорта */ } }
  return JSON.stringify(window.__coverage__ || {}); }"""



def rel(path):
    """Путь от корня репозитория: снимки могли прийти с другой машины."""
    return path[path.rindex("/src/") + 1:]


total = {}
with sync_playwright() as p:
    browser = p.chromium.launch()
    for name, port in PORTS.items():
        page = browser.new_page()
        page.route("https://**", lambda r: r.abort())
        page.goto(f"http://localhost:{port}/404-coverage")
        files = sorted(f.name for f in (DIST / name / "assets").glob("*.js") if "worker" not in f.name.lower())
        for path, c in json.loads(page.evaluate(ALL, files)).items():
            total.setdefault(rel(path), {"s": set(c["statementMap"]), "f": {k: v for k, v in c["fnMap"].items()}, "b": {f"{k}.{i}" for k, v in c["branchMap"].items() for i in range(len(v["locations"]))}})
        page.close()
    browser.close()

hit = defaultdict(lambda: {"s": set(), "f": set(), "b": set()})
for raw in RAW.glob("*.json"):
    for path, c in json.loads(raw.read_text()).items():
        h = hit[rel(path)]
        h["s"] |= set(c["s"])
        h["f"] |= set(c["f"])
        h["b"] |= {f"{k}.{i}" for k, v in c["b"].items() for i, n in enumerate(v) if n}

rows = []
for path, t in total.items():
    h = hit[path]
    rows.append((path, len(h["s"] & t["s"]), len(t["s"]), len(h["f"] & set(t["f"])), len(t["f"]), len(h["b"] & t["b"]), len(t["b"]),
                 [v["name"] for k, v in t["f"].items() if k not in h["f"] and not v["name"].startswith("(anonymous")]))


def pct(a, b):
    return f"{100 * a / b:5.1f}%" if b else "    —"


def line(name, rs):
    s = [sum(r[i] for r in rs) for i in range(1, 7)]
    return f"{name:<62} операторы {pct(s[0], s[1])}  функции {pct(s[2], s[3])}  ветви {pct(s[4], s[5])}  ({s[1]} оп.)"


print(line("ВЕСЬ САЙТ", rows))
print(line("ЭКРАНЫ И КОМПОНЕНТЫ (.tsx)", [r for r in rows if r[0].endswith(".tsx")]))
print("\nПо разделам")
groups = defaultdict(list)
for r in rows:
    parts = r[0].split("/")
    groups["/".join(parts[:3] if parts[1] == "pages" else parts[:2])].append(r)
for g, rs in sorted(groups.items(), key=lambda kv: sum(r[1] for r in kv[1]) / max(1, sum(r[2] for r in kv[1]))):
    print(line(g, rs))
print("\nФайлы: больше всего невыполненных операторов")
for r in sorted(rows, key=lambda r: r[1] - r[2])[:120]:
    if r[2] > r[1]:
        print(line(r[0], [r]), "не вызваны:", ", ".join(r[7][:14]) or "—")
