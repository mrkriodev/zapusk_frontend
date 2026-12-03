"""T83: ранняя проверка пары «топливо + материал + Pc» под карточкой «Как я понял».

    npm run build && npx vite preview --port 4173 &  # другой порт: BASE=http://localhost:4791
    python3 e2e/site_pair_check.py [OUT_DIR]

draft.pair_check — примеры бэкенда из PR mrkriodev/zapusk#42 (drafts/pair-precheck/: RP-1 + CuCrZr + 6 МПа → fail,
этанол → unknown), остальные статусы собраны по контракту. Сценарии:
1. fail: красный блок, причина, шесть альтернатив в порядке ответа со статусами, «Запустить» доступна;
   «Применить» у метана → POST /chat «поменяй топливо на метан» → пара проходит (ok, тихая отметка).
2. unknown: серый «Пару не удалось проверить», альтернативы, справка по паре.
3. pending → «Проверяю пару…», через GET /conversations/{id} приходит warn (жёлтый, без альтернатив).
4. pair_check = null — блока нет.
Скриншоты: компьютер (1440) и телефон (390), светлая и тёмная тема.
"""
import copy
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_confirm_card import ARGS, BASE, CONV, OUT, CardMock, card, cc, draft, field  # noqa: E402
from site_mock_api import USER  # noqa: E402

DRAFTS = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("/home/user/workspace/dev-manager/drafts/pair-precheck")
FAIL = json.loads((DRAFTS / "example-rp1-cucrzr-6mpa.json").read_text(encoding="utf-8"))
UNKNOWN = json.loads((DRAFTS / "example-ethanol-unknown.json").read_text(encoding="utf-8"))
OK = {"status": "ok", "reason": "проходит: Twg 695 K ≤ 773 K, с завесой не больше 20 % (долю подберёт полный расчёт)", "fails": [], "flags": [],
      "alternatives": [], "reference": None, "method": "pair_precheck", "estimate": True, "elapsed_s": 0.2}
WARN = {"status": "warn", "reason": "проходит с оговорками: Twg 767 K ≤ 773 K, завеса 20 %; Twg 767 K выше цели 723 K (запас до 773 K меньше 50 K)",
        "fails": [], "flags": ["twg_above_target"], "alternatives": [], "reference": None, "method": "pair_precheck", "estimate": True, "elapsed_s": 0.3}
PENDING = {"status": "pending", "reason": "проверяю пару…", "fails": [], "flags": [], "alternatives": [], "reference": None,
           "method": "pair_precheck", "estimate": True, "elapsed_s": None}


def fields(fuel="Kerosene", fuel_ru="керосин", material="CuCrZr", pc=(6.0, "6 МПа", "6 МПа"), thrust=(20000.0, "20 000 Н", "20 кН")):
    return [
        field("thrust_N", "Тяга", thrust[0], "Н", thrust[0], "Н", thrust[1], thrust[2], "user"),
        field("Pc_MPa", "Давление в камере", pc[0], "МПа", pc[0] * 1e6, "Па", pc[1], pc[2], "user"),
        field("fuel", "Топливо", fuel, None, None, None, fuel_ru, fuel_ru, "user"),
        field("oxidizer", "Окислитель", "LOX", None, None, None, "жидкий кислород", None, "previous"),
        field("OF_ratio", "Соотношение компонентов", 2.4, None, 2.4, None, "2,4", None, "default"),
        field("expansion_ratio", "Степень расширения сопла", 8.0, None, 8.0, None, "8", None, "default"),
        field("material", "Материал", material, None, None, None, material, material, "user"),
    ]


def with_pair(state, pair):
    state["pair_check"] = copy.deepcopy(pair)
    return state


class PairMock(CardMock):
    def __init__(self, initial, later=None):
        super().__init__()
        self.stale_once = False
        self.state = with_pair(draft(3, card(3, fields())), initial)
        self.later = later  # pair_check для повторных GET (pending → результат)
        self.gets = 0
        self.messages[0] = {**self.messages[0], "content": "ЖРД в сборе: тяга 20 кН, давление 6 МПа, керосин и кислород, материал CuCrZr"}
        self.messages[1] = {**self.messages[1], "content": "Черновик готов. Подтвердите запуск генерации."}

    def handle(self, route):
        req = route.request
        if req.method == "GET" and req.url.split("?")[0].endswith(f"/conversations/{CONV}"):
            self.gets += 1
            if self.later and self.gets > 1:
                self.state = with_pair(self.state, self.later)
        if req.method == "POST" and req.url.endswith(f"/conversations/{CONV}/chat"):
            text = json.loads(req.post_data or "{}").get("text", "")
            if text.startswith("поменяй топливо"):
                self.chats.append({"text": text})
                state = with_pair(draft(4, card(4, fields(fuel="Methane", fuel_ru="метан"))), OK)
                state["_answer"] = "Черновик обновлён: топливо: метан. Подтвердите запуск генерации."
                return self.reply(route, text, state)
        return super().handle(route)


def open_page(p, theme, width, mock):
    mobile = width < 600
    browser = p.chromium.launch(args=ARGS)
    ctx = browser.new_context(viewport={"width": width, "height": 844 if mobile else 960}, locale="ru-RU", timezone_id="Europe/Moscow",
                              has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script("localStorage.setItem('zapusk.lang','ru');localStorage.setItem('zapusk.authToken','site-token');"
                        f"localStorage.setItem('zapusk.theme','{theme}');"
                        "localStorage.setItem('zapusk.authUser',JSON.stringify(%s));" % json.dumps(USER, ensure_ascii=False))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    mock.install(page)
    page.goto(BASE + "/")
    expect(cc(page)).to_be_visible(timeout=15000)
    return browser, page, errors


def pc(page):
    return page.locator("[data-pair-check]")


def shot(page, name, mobile):
    page.mouse.move(1, 1)
    target = pc(page) if pc(page).count() else cc(page)
    target.evaluate("(e, m) => e.scrollIntoView({block: m ? 'start' : 'end'})", mobile)
    page.wait_for_timeout(300)
    page.screenshot(path=str(OUT / name))


def run(p, theme, width):
    mobile = width < 600
    tag = f"{width}_{theme}"

    # 1. fail → «Применить» (метан) → ok
    mock = PairMock(FAIL)
    browser, page, errors = open_page(p, theme, width, mock)
    expect(pc(page)).to_have_attribute("data-status", "fail")
    expect(pc(page)).to_contain_text("Пара не проходит (оценка)")
    expect(pc(page)).to_contain_text("коксование RP-1")
    alts = pc(page).locator("li[data-alt-kind]")
    expect(alts).to_have_count(6)
    labels = [alts.nth(i).locator("p").first.inner_text() for i in range(6)]
    expected = [a["label"] for a in FAIL["alternatives"]]
    assert [lbl.split(" ·")[0].strip() for lbl in labels] == expected, labels
    kinds = [alts.nth(i).get_attribute("data-alt-kind") for i in range(6)]
    assert kinds == ["fuel", "fuel", "fuel", "film", "material", "material"], kinds
    expect(alts.nth(0)).to_contain_text("проходит")
    expect(alts.nth(2)).to_contain_text("не проверено")
    expect(alts.nth(3)).to_contain_text("не проходит")
    launch = cc(page).get_by_role("button", name="Запустить")
    expect(launch).to_be_enabled()  # предупреждение, а не блокировка
    shot(page, f"pair_{tag}_fail.png", mobile)
    apply = alts.nth(0).get_by_role("button", name="Применить")
    apply.tap() if mobile else apply.click()
    expect(cc(page)).to_contain_text("Ревизия 4", timeout=10000)
    assert mock.chats[-1]["text"] == "поменяй топливо на метан", mock.chats[-1]
    expect(pc(page)).to_have_attribute("data-status", "ok")
    expect(pc(page)).to_contain_text("Пара проходит (оценка)")
    expect(pc(page).locator("li[data-alt-kind]")).to_have_count(0)
    assert not errors, errors
    browser.close()

    # 2. unknown: серый блок, альтернативы, справка
    mock = PairMock(UNKNOWN)
    browser, page, errors = open_page(p, theme, width, mock)
    expect(pc(page)).to_have_attribute("data-status", "unknown")
    expect(pc(page)).to_contain_text("Пару не удалось проверить")
    expect(pc(page)).not_to_contain_text("Пара проходит")
    expect(pc(page).locator("li[data-alt-kind]")).to_have_count(3)
    expect(pc(page).locator("li[data-alt-kind]").nth(1)).to_contain_text("с оговорками")
    summary = pc(page).get_by_text("Справка по паре")
    summary.click()
    expect(pc(page)).to_contain_text("Huzel–Huang")
    expect(cc(page).get_by_role("button", name="Запустить")).to_be_enabled()
    shot(page, f"pair_{tag}_unknown.png", mobile)
    assert not errors, errors
    browser.close()

    # 3. pending → warn через GET /conversations/{id}
    mock = PairMock(PENDING, later=WARN)
    browser, page, errors = open_page(p, theme, width, mock)
    expect(pc(page)).to_contain_text("Проверяю пару", timeout=3000)
    expect(pc(page)).to_have_attribute("data-status", "warn", timeout=10000)
    expect(pc(page)).to_contain_text("Пара проходит с оговорками")
    expect(pc(page)).to_contain_text("выше цели 723 K")
    expect(pc(page).locator("li[data-alt-kind]")).to_have_count(0)
    assert mock.gets >= 2, mock.gets
    shot(page, f"pair_{tag}_warn.png", mobile)
    assert not errors, errors
    browser.close()

    # 4. null — блока нет
    mock = PairMock(None)
    mock.state["pair_check"] = None
    browser, page, errors = open_page(p, theme, width, mock)
    page.wait_for_timeout(500)
    expect(pc(page)).to_have_count(0)
    assert not errors, errors
    browser.close()
    print("ok", tag)


with sync_playwright() as p:
    for theme in ("light", "dark"):
        for width in (1440, 390):
            run(p, theme, width)
print("OK")
