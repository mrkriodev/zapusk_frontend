"""Сбор покрытия без правки сценариев: Python подхватывает этот файл через PYTHONPATH (e2e/coverage/run.sh).

Счётчики window.__coverage__ живут до ухода со страницы, поэтому снимаются перед переходом, перезагрузкой и закрытием.
Переход по обычной ссылке с полной загрузкой страницы не перехватывается — итог может быть чуть занижен, но не завышен.
"""
import json
import os
import uuid

OUT = os.environ.get("UI_COVERAGE_DIR")
if OUT:
    try:
        from playwright.sync_api import Browser, BrowserContext, Page
    except ImportError:
        Page = None
    if Page is not None:
        os.makedirs(OUT, exist_ok=True)

        def dump(page):
            try:
                data = None if page.is_closed() else page.evaluate("() => window.__coverage__ ? JSON.stringify(window.__coverage__) : null")
            except Exception:
                return
            if data:
                # Только сработавшие счётчики: карта кода одинаковая у всех, она берётся из одного полного файла
                full = json.loads(data)
                slim = {f: {"s": {k: v for k, v in c["s"].items() if v}, "f": {k: v for k, v in c["f"].items() if v},
                            "b": {k: v for k, v in c["b"].items() if any(v)}, "hash": c.get("hash")} for f, c in full.items()}
                script = os.path.basename(__import__("sys").argv[0])
                with open(os.path.join(OUT, f"{script}.{uuid.uuid4().hex}.json"), "w") as fh:
                    json.dump(slim, fh)

        def wrap(cls, name, pages):
            orig = getattr(cls, name)

            def inner(self, *a, **kw):
                for p in pages(self):
                    dump(p)
                return orig(self, *a, **kw)
            setattr(cls, name, inner)

        for method in ("goto", "reload", "close", "go_back", "go_forward"):
            wrap(Page, method, lambda s: [s])
        wrap(BrowserContext, "close", lambda s: list(s.pages))
        wrap(Browser, "close", lambda s: [p for c in s.contexts for p in c.pages])
