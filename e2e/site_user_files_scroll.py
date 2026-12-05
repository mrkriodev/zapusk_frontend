"""T171: «Мои файлы» прокручиваются колесом / пальцем до конца длинного списка и до низа раскрытой карточки «Как я понял».

Layout — h-dvh overflow-hidden, поэтому прокрутку даёт только <main class="… overflow-y-auto"> страницы.
scroll_into_view_if_needed прокручивает и overflow-hidden программно, поэтому здесь — колесо мыши (как пользователь).

    VITE_USER_FILES_ENABLED=1 npm run build && npx vite preview --port 4174 &
    SITE_E2E_URL_USER_FILES=http://localhost:4174 python3 e2e/site_user_files_scroll.py [OUT_DIR]
"""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from site_user_files import BASE, F_NOTE, OUT, FilesMock, ago, card, context, no_overflow, ufile  # noqa: E402

LAYOUT_SCROLL = """() => {
  const m = document.querySelector('[data-user-files-scroll]');
  return {doc: document.scrollingElement.scrollHeight <= window.innerHeight + 1,
          main: m ? {top: m.scrollTop, max: m.scrollHeight - m.clientHeight} : null};
}"""


def wheel_until(page, cond, limit=60):
    """Крутим колесо над страницей, пока cond() не станет истинным; True — дошли"""
    for _ in range(limit):
        if cond():
            return True
        page.mouse.wheel(0, 300)
        page.wait_for_timeout(60)
    return cond()


def bottom_visible(page, loc):
    box = loc.bounding_box()
    return box is not None and box["y"] + box["height"] <= page.viewport_size["height"] + 1


def run(p, theme, width):
    mock = FilesMock()
    # Длинный список: 30 готовых файлов после четырёх стандартных
    mock.files += [ufile(f"f-extra-{i:02d}", f"Протокол испытаний №{i}.pdf", ".pdf", 120_000 + i, "ready", "note", total=0, chunks=3, created=ago(days=2 + i))
                   for i in range(1, 31)]
    browser, ctx = context(p, "ru", theme, width)
    page = ctx.new_page()
    mock.install(page)
    page.goto(BASE + "/account/knowledge")
    rows = page.locator("li[data-file]")
    expect(rows).to_have_count(34, timeout=15000)
    st = page.evaluate(LAYOUT_SCROLL)
    assert st["main"] and st["main"]["max"] > 0, ("у страницы нет своей прокрутки", st)
    assert st["doc"], ("прокручивается документ, а не страница", st)

    # Раскрытая карточка «Как я понял»: колесом доходим до её низа
    page.locator(f"li[data-file='{F_NOTE}'] [data-open-card]").click()
    c = card(page)
    expect(c).to_be_visible()
    expect(c.locator("li[data-level]").first).to_be_visible(timeout=15000)
    page.mouse.move(width / 2, page.viewport_size["height"] / 2)
    assert wheel_until(page, lambda: bottom_visible(page, c)), ("низ карточки «Как я понял» недостижим", c.bounding_box(), page.evaluate(LAYOUT_SCROLL))
    assert page.evaluate(LAYOUT_SCROLL)["main"]["top"] > 0
    no_overflow(page)
    shot = OUT / f"t171-files-card-bottom-{width}-{theme}.png"
    page.wait_for_timeout(250)
    page.screenshot(path=str(shot))
    print("saved", shot, flush=True)

    # До конца длинного списка
    last = rows.last
    assert wheel_until(page, lambda: bottom_visible(page, last), limit=200), ("последний файл недостижим", page.evaluate(LAYOUT_SCROLL))
    expect(last).to_contain_text("Протокол испытаний №30")
    st = page.evaluate(LAYOUT_SCROLL)
    assert st["main"]["max"] - st["main"]["top"] <= 2 or bottom_visible(page, last), st
    page.screenshot(path=str(OUT / f"t171-files-list-end-{width}-{theme}.png"))
    browser.close()
    print("ok scroll", width, theme, flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        run(p, "light", 1440)
        run(p, "dark", 390)
    print("OK site_user_files_scroll")
