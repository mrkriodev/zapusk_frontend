"""C6: токен передачи на Фабрику (#handoff=<токен> во фрагменте factory_url, zapusk #253) не попадает в Метрику и в контекст идеи.

    VITE_YM_ID=114907777 npx vite build --outDir dist-ym && npx vite preview --outDir dist-ym --port 4175 --strictPort &
    SITE_E2E_URL_YM=http://localhost:4175 python3 e2e/site_c6_handoff_metrika.py OUT_DIR

Согласие «Принять», запросы к mc.yandex.ru перехватываются, tag.js подменён (site_metrica_consent.new_page): что ушло бы
в Метрику — видно по очереди window.ym.a. Проверки:
  1) прямая загрузка /factory?object=…&version=…#handoff=<токен>: в location.hash токена нет уже к init, init/hit без
     «handoff=», передача принята («Модель передана на Фабрику…»), после перезагрузки — тоже;
  2) «Отправить на Фабрику» в «Моих объектах»: переход на /factory без фрагмента, hit без «handoff=»;
  3) страховка: переход внутри SPA на /factory#handoff=… и на /lab#handoff=… — hit без «handoff=», /factory снимает фрагмент;
  3а) прямая загрузка /lab#handoff=<токен> (чужая страница): токен удаляется из адреса до init, но не принимается —
     на /factory?object=…&version=… отметки о передаче нет; /lab#x&handoff=… → #x, #a=1&handoff=…&b → #a=1&b
     (остальной фрагмент без изменений), в том числе при смене фрагмента без перезагрузки;
  4) идея с «Приложить адрес страницы…» на /lab#handoff=…: в теле POST /ideas нет «handoff=»;
  ни в одном запросе к mc.yandex.ru нет токена.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import site_c6_export as c6  # noqa: E402
import site_trial_free as tf  # noqa: E402
from site_metrica_consent import new_page, queue  # noqa: E402

BASE_YM = os.environ.get("SITE_E2E_URL_YM", "http://localhost:4175").rstrip("/")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e/out/c6_handoff_metrika")
OUT.mkdir(parents=True, exist_ok=True)
tf.OUT = OUT
CONV, TOKEN = c6.CONV, c6.TOKEN
LEAK = "leakTok_7d1e"


def no_handoff(page, tags, other, where):
    q = [json.dumps(a, ensure_ascii=False) for a in queue(page)]
    assert any('"init"' in a for a in q), (where, "нет init", q)
    bad = [a for a in q if "handoff=" in a or TOKEN in a or LEAK in a]
    assert not bad, (where, bad)
    bad = [u for u in tags + other if "handoff" in u or TOKEN in u or LEAK in u]
    assert not bad, (where, bad)
    return q


def open_ctx(browser, **kw):
    mock = c6.Mock(**kw)
    ctx, page, tags, other = new_page(browser, BASE_YM, consent="all", authed=True, mock=mock)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return ctx, page, tags, other, mock, errors


def run_direct(browser):
    ctx, page, tags, other, mock, errors = open_ctx(browser, handoff="ok")
    v = mock.version()
    stored = {"export": {"export_class_hint": "lrd", "export_review_required": True, "reasons": [], "message": None}, "token": TOKEN}
    # ответ handoff этой вкладке — как после «Отправить на Фабрику» (Profile.rememberHandoff)
    ctx.add_init_script(f"if (!sessionStorage.getItem('__c6')) {{ sessionStorage.setItem('__c6', '1'); "
                        f"sessionStorage.setItem('zapusk.handoff.{CONV}.{v}', {json.dumps(json.dumps(stored))}); }}")
    page.goto(f"/factory?object={CONV}&version={v}#handoff={TOKEN}", wait_until="domcontentloaded")
    expect(page.get_by_test_id("handoff-done")).to_be_visible(timeout=20000)
    expect(page.get_by_test_id("export-review")).to_be_visible()
    assert page.evaluate("() => location.hash") == "", page.url
    assert page.url == BASE_YM + f"/factory?object={CONV}&version={v}", page.url
    page.wait_for_timeout(800)
    assert len(tags) == 1, tags
    q = no_handoff(page, tags, other, "прямая загрузка")
    assert any(f"/factory?object={CONV}" in a for a in q), q
    tf.shot(page, "c6-handoff-direct-1440-light.png")
    page.reload(wait_until="domcontentloaded")
    expect(page.get_by_test_id("handoff-done")).to_be_visible(timeout=20000)
    page.wait_for_timeout(800)
    no_handoff(page, tags, other, "перезагрузка")
    # чужой токен (не тот, что вернул сервер этой вкладке): адрес очищается, передача не показывается
    page.goto(f"/factory?object={CONV}&version={v + 1}#handoff={LEAK}", wait_until="domcontentloaded")
    expect(page.get_by_role("region", name="Объект для заказа")).to_be_visible(timeout=20000)
    expect(page.get_by_test_id("handoff-done")).to_have_count(0)
    assert page.evaluate("() => location.hash") == "", page.url
    page.wait_for_timeout(800)
    no_handoff(page, tags, other, "чужой токен")
    assert not errors, errors
    ctx.close()
    print("ok direct")


def run_lab(browser):
    """#handoff на чужой странице: удалить из адреса, не принимать; остальной фрагмент — как был"""
    ctx, page, tags, other, mock, errors = open_ctx(browser, handoff="ok")
    v = mock.version()
    stored = {"export": {"export_class_hint": None, "export_review_required": False, "reasons": [], "message": None}, "token": TOKEN}
    ctx.add_init_script(f"if (!sessionStorage.getItem('__c6')) {{ sessionStorage.setItem('__c6', '1'); "
                        f"sessionStorage.setItem('zapusk.handoff.{CONV}.{v}', {json.dumps(json.dumps(stored))}); }}")
    page.goto(f"/lab#handoff={TOKEN}", wait_until="domcontentloaded")
    page.wait_for_selector("#root *", timeout=20000)
    page.wait_for_timeout(1200)
    assert page.evaluate("() => location.hash") == "", page.url
    assert page.evaluate("() => location.pathname") == "/lab", page.url
    assert len(tags) == 1, tags
    q = no_handoff(page, tags, other, "/lab#handoff")
    assert any('"init"' in a and "/lab" in a for a in q), q
    accepted = page.evaluate(f"() => JSON.parse(sessionStorage.getItem('zapusk.handoff.{CONV}.{v}') || 'null')")
    assert accepted and not accepted.get("accepted"), accepted
    tf.shot(page, "c6-handoff-lab-1440-light.png")
    # тот же токен с чужой страницы не открывает отметку на Фабрике
    page.goto(f"/factory?object={CONV}&version={v}", wait_until="domcontentloaded")
    expect(page.get_by_role("region", name="Объект для заказа")).to_be_visible(timeout=20000)
    expect(page.get_by_test_id("handoff-done")).to_have_count(0)
    # остальной фрагмент сохраняется как был
    for frag, want in (("x&handoff=" + LEAK, "#x"), ("a=1&handoff=" + LEAK + "&b", "#a=1&b"), ("handoff=" + LEAK + "&sec%20tion", "#sec%20tion")):
        page.goto("/", wait_until="domcontentloaded")  # другой путь: следующий goto — полная загрузка, а не смена фрагмента
        page.goto(f"/lab#{frag}", wait_until="domcontentloaded")
        page.wait_for_selector("#root *", timeout=20000)
        page.wait_for_timeout(800)
        got = page.evaluate("() => location.hash")
        assert got == want, (frag, got, want)
        no_handoff(page, tags, other, f"/lab#{frag}")
    # смена только фрагмента в открытом документе (без перезагрузки) — тоже удаляется, остальное как было
    page.evaluate(f"() => {{ location.hash = 'x&handoff={LEAK}'; }}")
    page.wait_for_timeout(800)
    assert page.evaluate("() => location.hash") == "#x", page.url
    no_handoff(page, tags, other, "hashchange")
    assert not errors, errors
    ctx.close()
    print("ok lab")


def run_spa(browser):
    ctx, page, tags, other, mock, errors = open_ctx(browser, handoff="ok")
    v = mock.version()
    page.goto("/profile", wait_until="domcontentloaded")
    card = page.locator("div.group").filter(has=page.get_by_role("button", name=f"Открыть объект «{c6.TITLE}» в Лаборатории")).first
    expect(card).to_be_visible(timeout=20000)
    c6.send_button(card).click()
    expect(page).to_have_url(BASE_YM + f"/factory?object={CONV}&version={v}", timeout=10000)
    expect(page.get_by_test_id("handoff-done")).to_be_visible(timeout=15000)
    page.wait_for_timeout(800)
    q = no_handoff(page, tags, other, "из «Моих объектов»")
    assert any('"hit"' in a and "/factory?object=" in a for a in q), q

    # страховка: переход внутри SPA с #handoff= на Фабрику — фрагмент снимается, hit без него
    page.evaluate(f"() => {{ history.pushState({{}}, '', '/factory?object={CONV}&version={v}&from=x#handoff={LEAK}'); dispatchEvent(new PopStateEvent('popstate')); }}")
    page.wait_for_timeout(1000)
    assert "handoff" not in page.evaluate("() => location.href"), page.url
    no_handoff(page, tags, other, "SPA /factory#handoff")

    # страховка в hitPage: страница, которая фрагмент не снимает (/lab)
    page.evaluate(f"() => {{ history.pushState({{}}, '', '/lab#handoff={LEAK}'); dispatchEvent(new PopStateEvent('popstate')); }}")
    page.wait_for_timeout(1500)
    assert LEAK in page.evaluate("() => location.href"), page.url
    q = no_handoff(page, tags, other, "SPA /lab#handoff")
    assert any('"hit"' in a and "/lab" in a for a in q), q

    # контекст идеи: адрес страницы без handoff=
    lamp = page.locator("header button:has(.lamp-bulb)")
    expect(lamp).to_be_visible(timeout=15000)
    lamp.click()
    dlg = page.get_by_role("dialog", name="Предложить идею")
    expect(dlg).to_be_visible()
    dlg.get_by_label("Описание идеи").fill("Проверка контекста страницы")
    dlg.get_by_text("Приложить адрес страницы, браузер и версию интерфейса").click()
    with page.expect_request(lambda r: "/ideas" in r.url and r.method == "POST") as req:
        dlg.get_by_role("button", name="Отправить идею").click()
    body = (req.value.post_data_buffer or b"").decode("utf-8", "replace")
    assert "page_context" in body and "/lab" in body, body[:600]
    assert "handoff=" not in body and LEAK not in body, body[:600]
    assert not errors, errors
    ctx.close()
    print("ok spa, idea")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(args=tf.ARGS)
        run_direct(browser)
        run_lab(browser)
        run_spa(browser)
        browser.close()
    print("OK site_c6_handoff_metrika")
