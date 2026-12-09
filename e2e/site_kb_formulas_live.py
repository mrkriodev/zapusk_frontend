"""Живая проверка формул ядра знаний: собранный фронт против api test (https://test.zapusk.io/api).

    VITE_API_URL=/api npx vite build --outDir /tmp/kb_dist
    npx vite preview --outDir /tmp/kb_dist --port 4793 --strictPort &
    BASE=http://localhost:4793 timeout 600 python3 e2e/site_kb_formulas_live.py OUT_DIR

CORS test-бэкенда не пускает localhost, поэтому запросы /api/** страница отдаёт Playwright, а он
пересылает их на test как есть (тело и заголовки X-User-Id/Accept-Language). На сервере одна LLM с одним слотом,
поэтому «Ядро знаний» показывает уже полученные с test ответы /rag/ask (PRELOAD), а новые запросы к /rag/ask
без ALLOW_RAG=1 не уходят. В Лабораторию — не больше двух вопросов, по одному; тёмная тема и 390 px открывают
ту же беседу из истории без LLM. Сторож RSS: если дерево процессов Chromium больше 3 ГБ, закрываем только свой браузер.
"""

import json
import os
import re
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:4793")
API = os.environ.get("API", "https://test.zapusk.io/api")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/kb-formulas")
OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
RSS_LIMIT = 3 * 1024 ** 3
QUESTIONS = ["Что такое коэффициент Пуассона?", "формула Бартца"]
LAB_QUESTIONS = QUESTIONS  # не больше двух вопросов к LLM, строго по одному
# Ответы /rag/ask, уже полученные с test (через ту же публичную ручку): раздел «Ядро знаний» переигрывает их,
# чтобы не занимать единственный слот LLM на сервере. PRELOAD=путь1.json,путь2.json
PRELOAD = [x for x in os.environ.get("PRELOAD", "").split(",") if x]
CACHE: dict[str, dict] = {}
for _path in PRELOAD:
    _data = json.loads(Path(_path).read_text())
    CACHE[_data.get("query") or QUESTIONS[PRELOAD.index(_path)]] = _data
REPORT: dict = {"runs": []}


def tree_rss(root: int) -> int:
    """RSS дерева процессов от root (только наши потомки), байт."""
    children: dict[int, list[int]] = {}
    for d in os.listdir("/proc"):
        if not d.isdigit():
            continue
        try:
            with open(f"/proc/{d}/stat") as f:
                ppid = int(f.read().rsplit(")", 1)[1].split()[1])
            children.setdefault(ppid, []).append(int(d))
        except (OSError, ValueError, IndexError):
            pass
    total, stack = 0, [root]
    while stack:
        pid = stack.pop()
        try:
            with open(f"/proc/{pid}/statm") as f:
                total += int(f.read().split()[1]) * os.sysconf("SC_PAGE_SIZE")
        except OSError:
            pass
        stack.extend(children.get(pid, []))
    return total


def watchdog(stop: threading.Event):
    me = os.getpid()
    peak = 0
    while not stop.wait(1.0):
        rss = tree_rss(me)
        peak = max(peak, rss)
        if rss > RSS_LIMIT:
            print(f"RSS {rss / 2**30:.2f} ГБ > 3 ГБ, останавливаю свой браузер", flush=True)
            for pid in os.listdir("/proc"):
                if pid.isdigit():
                    try:
                        with open(f"/proc/{pid}/stat") as f:
                            if int(f.read().rsplit(")", 1)[1].split()[1]) == me:
                                os.kill(int(pid), 9)
                    except (OSError, ValueError):
                        pass
            os._exit(3)
    REPORT["rss_peak_gb"] = round(peak / 2**30, 2)


def proxy(route):
    req = route.request
    path = req.url.split("/api", 1)[1]
    if path.startswith("/rag/ask") and req.method == "POST":
        key = json.loads(req.post_data or "{}").get("query", "")
        if key in CACHE:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(CACHE[key], ensure_ascii=False))
        if os.environ.get("ALLOW_RAG") != "1":
            return route.fulfill(status=503, content_type="application/json", body='{"detail":"rag/ask disabled in this check"}')
    headers = {k: v for k, v in req.headers.items() if k.lower() in ("content-type", "x-user-id", "accept-language", "authorization", "accept")}
    for attempt in range(3):
        try:
            resp = route.fetch(url=API + path, method=req.method, headers=headers, post_data=req.post_data_buffer, timeout=300_000)
        except Exception as error:  # noqa: BLE001 — страница закрылась или сеть
            print("proxy error", path, error, flush=True)
            return
        if resp.status != 503 or attempt == 2:
            break
        time.sleep(5)
    body = resp.body()
    if path.startswith("/rag/ask") and resp.status == 200:
        CACHE[json.loads(req.post_data or "{}").get("query", "")] = json.loads(body)
    route.fulfill(status=resp.status, headers={"content-type": resp.headers.get("content-type", "application/json")}, body=body)


CHECK_JS = r"""
(root) => {
  const scope = root || document;
  const blocks = [...scope.querySelectorAll('[data-has-math]')];
  const leftovers = [];
  for (const b of blocks) {
    const c = b.cloneNode(true);
    c.querySelectorAll('.katex, [data-math-error], code').forEach((e) => e.remove());
    const m = c.textContent.match(/\$[^$\s]|\\\(|\\\[|\\begin\{|\\(frac|mu|rho|cdot|sqrt)\b/);
    if (m) leftovers.push(c.textContent.slice(Math.max(0, m.index - 30), m.index + 40));
  }
  const errors = [...scope.querySelectorAll('[data-math-error]')].map((e) => ({ tex: e.textContent, why: e.getAttribute('title') }));
  const displays = [...scope.querySelectorAll('.kb-math-display')];
  let copied = null;
  const target = blocks.find((b) => b.querySelector('.katex'));
  if (target) {
    const range = document.createRange();
    range.selectNodeContents(target);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
    const dt = new DataTransfer();
    target.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true }));
    copied = dt.getData('text/plain');
    sel.removeAllRanges();
  }
  return {
    katex: scope.querySelectorAll('.katex').length,
    display: displays.length,
    displayScrollable: displays.filter((d) => d.scrollWidth > d.clientWidth + 1).length,
    displayOverflowY: displays.filter((d) => getComputedStyle(d).overflowX !== 'auto' && getComputedStyle(d).overflowX !== 'scroll').length,
    errors, leftovers,
    copiedHasTex: copied ? /\\|\$|\^|_/.test(copied) : null,
    copiedSample: copied ? copied.slice(0, 300) : null,
    pageOverflowX: document.documentElement.scrollWidth > innerWidth + 1,
  };
}
"""


def ask_knowledge(page, question):
    box = page.get_by_label("Поиск по ядру знаний")
    box.fill(question)
    with page.expect_response(lambda r: "/rag/ask" in r.url, timeout=320_000) as info:
        box.press("Enter")
    status = info.value.status
    page.wait_for_timeout(1500)
    return status


def open_sources(page):
    for d in page.locator("details").all():
        if "Источники из ядра знаний" in (d.inner_text() or ""):
            d.evaluate("e => e.open = true")


def run(p, theme, width, tag_note=""):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');" f"localStorage.setItem('zapusk.theme','{theme}');")
    page = ctx.new_page()
    page_errors: list[str] = []
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    csp: list[str] = []
    page.on("console", lambda m: csp.append(m.text) if "Content Security Policy" in m.text or "Refused" in m.text else None)
    page.route("**/api/**", proxy)
    tag = f"{width}_{theme}"
    run_report = {"tag": tag, "asks": []}

    page.goto(BASE + "/knowledge")
    page.get_by_label("Поиск по ядру знаний").wait_for(timeout=30_000)
    for question in QUESTIONS:
        started = time.time()
        status = ask_knowledge(page, question)
        run_report["asks"].append({"q": question, "status": status, "sec": round(time.time() - started, 1)})
    open_sources(page)
    page.wait_for_timeout(800)
    fonts = page.evaluate("() => [...document.fonts].filter(f => f.family.includes('KaTeX') && f.status === 'loaded').map(f => f.family)")
    run_report["katex_fonts_loaded"] = sorted(set(fonts))
    run_report["check"] = page.evaluate(CHECK_JS, None)
    # Первая формула ответа на экране
    first = page.locator("[data-has-math] .katex").first
    if first.count():
        first.scroll_into_view_if_needed()
        page.evaluate("() => window.scrollBy(0, -120)")
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"knowledge_{tag}.png"))
    # Ответ про формулу Бартца и выносные формулы из фрагментов
    page.evaluate("""() => {
      document.querySelectorAll('details [data-has-math]').forEach((e) => { e.scrollTop = 0; });
      const all = document.querySelectorAll('details');
      const last = [...all].filter((d) => d.textContent.includes('Источники из ядра знаний')).pop();
      last?.scrollIntoView({ block: 'end' });
    }""")
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / f"knowledge_{tag}_bartz.png"))

    # Граф кластеров: карточка узла
    graph = page.locator("svg[aria-label='Граф кластеров ядра знаний'] g:has(> circle)")
    try:
        graph.first.wait_for(timeout=30_000)
        node = graph.nth(min(3, graph.count() - 1))
        node.scroll_into_view_if_needed()
        node.dispatch_event("click")
        page.wait_for_timeout(500)
        page.evaluate("() => document.getElementById('concept-graph').scrollIntoView({ block: 'start' })")
        page.evaluate("() => window.scrollBy(0, -80)")
        page.screenshot(path=str(OUT / f"graph_{tag}.png"))
        run_report["graph"] = {"nodes": graph.count(), "card_math": page.locator("section[aria-labelledby='concept-graph'] .katex").count(),
                               "card_errors": page.locator("section[aria-labelledby='concept-graph'] [data-math-error]").count()}
    except Exception as error:  # noqa: BLE001
        run_report["graph"] = {"error": str(error)[:200]}

    run_report["page_errors"] = page_errors
    run_report["csp"] = csp[:5]
    REPORT["runs"].append(run_report)
    print(json.dumps(run_report, ensure_ascii=False)[:1500], flush=True)
    browser.close()


def lab_context(p, theme, width):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    state = OUT / "lab-state.json"
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1,
                              storage_state=str(state) if state.exists() else None)
    # Гость без входа: беседа живёт в этом браузере (storage_state переносит её между прогонами)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');" f"localStorage.setItem('zapusk.theme','{theme}');")
    page = ctx.new_page()
    page.route("**/api/**", proxy)
    return browser, ctx, page


LAB_REPLIES: list[dict] = []
LAB_FAKE: list[dict] = []


def build_lab_fake():
    """Ответы /chat для повторного прогона: форма из lab-answer-N.json, содержимое из ответов /rag/ask (PRELOAD)."""
    for i, question in enumerate(LAB_QUESTIONS, 1):
        path = OUT / f"lab-answer-{i}.json"
        if not path.exists() or question not in CACHE:
            continue
        base = json.loads(path.read_text())
        rag = CACHE[question]
        base["user_message"] = {**base["user_message"], "id": f"kb-u-{i}", "content": question}
        base["assistant_message"] = {**base["assistant_message"], "id": f"kb-a-{i}", "content": rag["answer"]}
        base["knowledge_status"] = rag.get("knowledge_status", "grounded")
        base["sources"] = rag.get("sources", [])
        LAB_FAKE.append(base)


def run_lab(p, theme="light", width=1440, ask=True):
    """Лаборатория (/): ask=True — два вопроса по одному через POST /conversations/{id}/chat test-бэкенда;
    ask=False — та же беседа открывается из истории (GET), без вызова LLM."""
    browser, ctx, page = lab_context(p, theme, width)
    lab = {"tag": f"lab_{width}_{theme}" + ("" if ask else "_replay"), "asks": []}
    try:
        page.goto(BASE + "/lab")
        box = page.get_by_placeholder("Опишите нужную вам деталь")
        box.wait_for(timeout=30_000)
        if ask:
            if page.get_by_text("У вас пока нет объектов").count():
                page.get_by_role("button", name="Новый объект").last.click()
                page.get_by_placeholder("Введите название").fill("Формулы ядра")
                page.get_by_role("button", name="Создать").click()
            product = page.get_by_role("button", name="Рубашка охлаждения")
            product.wait_for(timeout=30_000)
            product.click()
            for question in LAB_QUESTIONS:
                page.wait_for_function("(el) => !el.disabled", arg=box.element_handle(), timeout=60_000)
                box.fill(question)
                started = time.time()
                with page.expect_response(lambda r: r.url.endswith("/chat") and r.request.method == "POST", timeout=320_000) as info:
                    box.press("Enter")
                body = info.value.json() if info.value.status == 200 else {}
                LAB_REPLIES.append(body)
                lab["asks"].append({"q": question, "status": info.value.status, "sec": round(time.time() - started, 1),
                                    "knowledge_status": body.get("knowledge_status"), "sources": len(body.get("sources") or []),
                                    "answer_head": ((body.get("assistant_message") or {}).get("content") or "")[:200]})
                page.wait_for_timeout(1500)
            ctx.storage_state(path=str(OUT / "lab-state.json"))
        else:
            # Без LLM: тот же диалог Лаборатории на test, но ответ POST /chat собран из настоящего ответа /chat
            # (форма DialogChatOut) и записанного ответа ядра /rag/ask на тот же вопрос (текст, knowledge_status, sources).
            # Так проверяется отрисовка формул в MessageItem на реальных данных ядра.
            replies = iter(LAB_FAKE)
            sent: list[dict] = []

            def fake_chat(route):
                reply = next(replies)
                sent.extend([reply["user_message"], reply["assistant_message"]])
                route.fulfill(status=200, content_type="application/json", body=json.dumps(reply, ensure_ascii=False))

            def history(route):
                # История беседы с test плюс подменённые реплики: после ответа /chat фронт перечитывает беседу
                if route.request.method != "GET":
                    return proxy(route)
                path = route.request.url.split("/api", 1)[1]
                resp = route.fetch(url=API + path, headers={k: v for k, v in route.request.headers.items() if k.lower() in ("x-user-id", "accept-language", "accept")})
                data = resp.json()
                if isinstance(data, dict) and isinstance(data.get("messages"), list):
                    data["messages"] = data["messages"] + sent
                route.fulfill(status=resp.status, content_type="application/json", body=json.dumps(data, ensure_ascii=False))

            page.route(re.compile(r".*/api/conversations/[^/?]+(\?.*)?$"), history)
            page.route("**/api/conversations/*/chat", fake_chat)
            page.reload()
            box.wait_for(timeout=30_000)
            if page.get_by_role("button", name="Рубашка охлаждения").count():
                page.get_by_role("button", name="Рубашка охлаждения").click()
            for question in LAB_QUESTIONS:
                page.wait_for_function("(el) => !el.disabled", arg=box.element_handle(), timeout=60_000)
                box.fill(question)
                box.press("Enter")
                page.wait_for_timeout(1500)
            lab["replayed"] = True
        page.wait_for_timeout(800)
        lab["check"] = page.evaluate(CHECK_JS, None)
        first = page.locator("[data-has-math] .katex").first
        if first.count():
            first.scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"lab_{width}_{theme}{'' if ask else '_formulas'}.png"))
    except Exception as error:  # noqa: BLE001
        lab["error"] = str(error)[:300]
        page.screenshot(path=str(OUT / f"lab_{width}_{theme}_error.png"))
    REPORT["runs"].append(lab)
    print(json.dumps(lab, ensure_ascii=False)[:1500], flush=True)
    browser.close()


def main():
    stop = threading.Event()
    threading.Thread(target=watchdog, args=(stop,), daemon=True).start()
    only = os.environ.get("ONLY", "")
    with sync_playwright() as p:
        if only in ("", "knowledge"):
            run(p, "light", 1440)
            run(p, "dark", 1440)
            run(p, "light", 390)
        if only in ("", "lab"):
            if os.environ.get("LAB_ASK", "1") == "1":
                run_lab(p, "light", 1440, ask=True)
            build_lab_fake()
            for theme, width in (("light", 1440), ("dark", 1440), ("light", 390)):
                if LAB_FAKE:
                    run_lab(p, theme, width, ask=False)
    stop.set()
    time.sleep(1.2)
    (OUT / "live-report.json").write_text(json.dumps(REPORT, ensure_ascii=False, indent=1))
    if LAB_REPLIES:
        for i, reply in enumerate(LAB_REPLIES, 1):
            (OUT / f"lab-answer-{i}.json").write_text(json.dumps(reply, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
