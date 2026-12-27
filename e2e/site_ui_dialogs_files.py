"""Окна «Моих файлов» на общем хуке useDialogFocus: «Перечитать файл?», «Удалить проект?», «Технический паспорт»
и Студия, режим «Лист».

Для каждого окна четыре пункта, как в site_ui_a11y.py: фокус уходит внутрь, Tab и Shift+Tab не выходят из окна,
Escape закрывает, фокус возвращается на кнопку, которой окно открыли. Для паспорта и «Листа» ещё один:
фокус ушёл со страницы (нажатая кнопка пропала после действия), а Escape всё равно закрывает окно.

    VITE_USER_FILES_ENABLED=1 VITE_PART_PASSPORT_ENABLED=1 VITE_STUDIO_SHEETS_ENABLED=1 npx vite build --outDir dist-studio-sheets
    npx vite preview --outDir dist-studio-sheets --port 4179 &
    SITE_E2E_URL_USER_FILES=http://localhost:4179 SITE_E2E_URL_PART_PASSPORT=http://localhost:4179 \\
      SITE_E2E_URL_STUDIO_SHEETS=http://localhost:4179 python3 e2e/site_ui_dialogs_files.py

Все имена и числа вымышлены.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

# Все четыре окна — на одной сборке со Студией: в CI у «Моих файлов» и паспорта свои сборки без «Листа»
_SS = os.environ.get("SITE_E2E_URL_STUDIO_SHEETS", "http://localhost:4179")
os.environ["SITE_E2E_URL_USER_FILES"] = _SS
os.environ["SITE_E2E_URL_PART_PASSPORT"] = _SS
sys.path.insert(0, str(Path(__file__).parent))
import site_part_passport as pp  # noqa: E402
import site_studio_sheets as ss  # noqa: E402
from site_user_files import BASE, F_NOTE, PROJECT, context  # noqa: E402
from site_user_files_project_delete import CHATS, ProjectDeleteMock  # noqa: E402
from site_user_files_reread import RereadMock  # noqa: E402

INSIDE = """() => { const d = [...document.querySelectorAll('[role=dialog][aria-modal=true],[role=alertdialog],dialog[open]')].filter(x => x.getClientRects().length).pop();
  return { open: !!d, inside: !!d && d.contains(document.activeElement) }; }"""

WINDOWS = [
    ("Перечитать файл?", RereadMock, lambda p: p.locator(f"li[data-file='{F_NOTE}'] [data-reread]")),
    ("Удалить проект?", lambda: ProjectDeleteMock(projects=[dict(PROJECT), dict(CHATS)]), lambda p: p.locator("[data-delete-project]")),
    ("Технический паспорт", pp.PassportMock, lambda p: p.locator(f"li[data-file='{pp.F_DXF}'] [data-open-passport]")),
    ("Студия, «Лист»", ss.StudioMock, lambda p: p.locator(f"li[data-file='{ss.F_DXF}'] [data-open-studio-sheet]")),
]


def measure(p, title, make_mock, opener):
    browser, ctx = context(p, "ru", "light", 1440)
    page = ctx.new_page()
    make_mock().install(page)
    page.goto(BASE + "/account/knowledge")
    btn = opener(page)
    expect(btn).to_be_visible(timeout=20_000)
    btn.focus()
    page.keyboard.press("Enter")
    page.wait_for_function("() => [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].some(x => x.getClientRects().length)", timeout=10_000)
    page.wait_for_timeout(500)
    r = {"focus": page.evaluate(INSIDE)["inside"]}
    trapped = True
    for key in ["Tab"] * 25 + ["Shift+Tab"] * 25:
        page.keyboard.press(key)
        if not page.evaluate(INSIDE)["inside"]:
            trapped = False
            break
    r["trap"] = trapped
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    r["escape"] = not page.evaluate(INSIDE)["open"]
    r["back"] = r["escape"] and btn.evaluate("(b) => b === document.activeElement")
    if title in ("Технический паспорт", "Студия, «Лист»"):
        # Фокус ушёл со страницы (как после исчезнувшей кнопки): Tab возвращает его в окно, Escape закрывает
        btn.click()
        page.wait_for_timeout(500)
        page.evaluate("() => document.activeElement && document.activeElement.blur()")
        page.keyboard.press("Tab")
        lost_tab = page.evaluate(INSIDE)["inside"]
        page.evaluate("() => document.activeElement && document.activeElement.blur()")
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)
        r["lost"] = lost_tab and not page.evaluate(INSIDE)["open"]
    browser.close()
    return r


def main():
    mark = {True: "да", False: "нет"}
    rows = ["| Окно | Фокус внутрь | Ловушка Tab | Escape | Возврат фокуса | Escape без фокуса |", "|---|---|---|---|---|---|"]
    bad = []
    with sync_playwright() as p:
        for title, make_mock, opener in WINDOWS:
            r = measure(p, title, make_mock, opener)
            rows.append(f"| {title} | " + " | ".join(mark[r[k]] for k in ("focus", "trap", "escape", "back")) + f" | {mark[r['lost']] if 'lost' in r else '—'} |")
            if not all(r.values()):
                bad.append((title, r))
    print("\n".join(rows), flush=True)
    assert not bad, bad
    print("OK site_ui_dialogs_files")


if __name__ == "__main__":
    main()
